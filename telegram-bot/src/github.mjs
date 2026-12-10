import { createHash } from "node:crypto";
import { isRecipePath } from "../../.github/skills/valida-ricetta/scripts/validate.mjs";

const api = "https://api.github.com";
const oidPattern = /^[0-9a-f]{40}$/;
const allowedFile = (file) => file === "index.json" || isRecipePath(file);

function assertConfig({ owner, repo, branch, token }) {
  if (!/^[A-Za-z0-9-]+$/.test(owner) || !/^[A-Za-z0-9_.-]+$/.test(repo)
    || !/^[A-Za-z0-9._-]+$/.test(branch) || typeof token !== "string" || !token.trim()) {
    throw new Error("Configurazione GitHub non valida.");
  }
}

async function request(config, path, options = {}, phase) {
  let response;
  try {
    response = await config.fetch.call(globalThis, `${api}${path}`, {
      ...options,
      redirect: "error",
      headers: {
        "Authorization": `Bearer ${config.token}`,
        "Accept": "application/vnd.github+json",
        "User-Agent": "ProporzionatoreRicette-TelegramBot",
        "X-GitHub-Api-Version": "2022-11-28",
        ...(options.body ? { "Content-Type": "application/json" } : {})
      }
    });
  } catch (error) {
    const type = error instanceof Error && ["Error", "TypeError", "RangeError"].includes(error.name)
      ? error.name : "Altro";
    console.error("Diagnostica GitHub.", JSON.stringify({ fase: phase, tipo: type }));
    throw error;
  }
  if (!response.ok) {
    const details = { fase: phase, http: response.status };
    if (response.headers.get("x-ratelimit-remaining") === "0") details.motivo = "limite richieste";
    console.error("Diagnostica GitHub.", JSON.stringify(details));
    throw new Error(`GitHub: richiesta non riuscita (HTTP ${response.status}).`);
  }
  const result = await response.json();
  if (!result || typeof result !== "object" || Array.isArray(result)) {
    throw new Error("GitHub: risposta non valida.");
  }
  return result;
}

async function graphql(config, query, variables, phase) {
  const result = await request(config, "/graphql", {
    method: "POST",
    body: JSON.stringify({ query, variables })
  }, phase);
  if (result.errors?.length) {
    throw new Error("GitHub: operazione rifiutata; controlla i permessi e lo stato del branch.");
  }
  if (!result.data || typeof result.data !== "object") throw new Error("GitHub: dati mancanti.");
  return result.data;
}

export class GitHubRecipeRepository {
  #config;

  constructor({ owner, repo, branch = "main", token, fetch: fetchImpl = fetch }) {
    assertConfig({ owner, repo, branch, token });
    if (typeof fetchImpl !== "function") throw new Error("Client GitHub non valido.");
    this.#config = { owner, repo, branch, token, fetch: fetchImpl };
  }

  async snapshot() {
    const config = this.#config;
    const repository = `/repos/${config.owner}/${config.repo}`;
    const ref = await request(config, `${repository}/git/ref/heads/${config.branch}`, {}, "branch");
    const head = ref.object?.sha;
    if (!oidPattern.test(head)) throw new Error("GitHub: commit del branch non valido.");
    const commit = await request(config, `${repository}/git/commits/${head}`, {}, "commit");
    const treeOid = commit.tree?.sha;
    if (!oidPattern.test(treeOid)) throw new Error("GitHub: albero del commit non valido.");
    const tree = await request(config, `${repository}/git/trees/${treeOid}?recursive=1`, {}, "albero");
    if (tree.truncated !== false || !Array.isArray(tree.tree)) {
      throw new Error("GitHub: albero incompleto o non valido.");
    }
    const files = tree.tree.filter((entry) => typeof entry.path === "string"
      && entry.path.startsWith("recipes/") && entry.type !== "tree");
    if (files.length > 400) throw new Error("GitHub: troppe ricette per leggere lo snapshot.");
    const seen = new Set();
    for (const entry of files) {
      const file = entry.path.slice("recipes/".length);
      if (!allowedFile(file) || entry.type !== "blob" || entry.mode !== "100644"
        || !oidPattern.test(entry.sha) || !Number.isSafeInteger(entry.size)
        || entry.size < 0 || entry.size > 200_000 || seen.has(file.toLowerCase())) {
        throw new Error("GitHub: file del ricettario non valido o non supportato.");
      }
      seen.add(file.toLowerCase());
    }
    if (!seen.has("index.json")) throw new Error("GitHub: catalogo non trovato.");
    if (files.reduce((total, entry) => total + entry.size, 0) > 4_000_000) {
      throw new Error("GitHub: snapshot del ricettario troppo grande.");
    }
    const fields = files.map((entry, index) =>
      `f${index}: object(oid: "${entry.sha}") { ... on Blob { text isBinary byteSize } }`).join("\n");
    const data = await graphql(config,
      `query Snapshot($owner: String!, $repo: String!) {
        repository(owner: $owner, name: $repo) { ${fields} }
      }`, { owner: config.owner, repo: config.repo }, "contenuti");
    const contents = {};
    for (const [index, entry] of files.entries()) {
      const blob = data.repository?.[`f${index}`];
      if (!blob || blob.isBinary !== false || typeof blob.text !== "string"
        || blob.byteSize !== entry.size) {
        throw new Error("GitHub: contenuto di un file non valido.");
      }
      const bytes = Buffer.from(blob.text, "utf8");
      const sha = createHash("sha1").update(`blob ${bytes.length}\0`).update(bytes).digest("hex");
      if (bytes.length !== entry.size || sha !== entry.sha) {
        throw new Error("GitHub: contenuto di un file non corrispondente all'impronta.");
      }
      contents[entry.path.slice("recipes/".length)] = blob.text;
    }
    return { head, files: contents };
  }

  async commit({ expectedHead, changes, operationId }) {
    if (!oidPattern.test(expectedHead) || !/^[a-f0-9-]{36}$/.test(operationId)
      || !Array.isArray(changes) || changes.length === 0 || changes.length > 2) {
      throw new Error("GitHub: proposta di pubblicazione non valida.");
    }
    const seen = new Set();
    const additions = [];
    const deletions = [];
    for (const change of changes) {
      if (!change || !allowedFile(change.file) || seen.has(change.file.toLowerCase())
        || (change.content !== null && typeof change.content !== "string")
        || (change.file === "index.json" && change.content === null)) {
        throw new Error("GitHub: modifica non valida.");
      }
      seen.add(change.file.toLowerCase());
      const path = `recipes/${change.file}`;
      if (change.content === null) deletions.push({ path });
      else additions.push({ path, contents: Buffer.from(change.content, "utf8").toString("base64") });
    }
    const config = this.#config;
    const data = await graphql(config,
      `mutation Publish($input: CreateCommitOnBranchInput!) {
        createCommitOnBranch(input: $input) { commit { oid } }
      }`, { input: {
        branch: { repositoryNameWithOwner: `${config.owner}/${config.repo}`, branchName: config.branch },
        expectedHeadOid: expectedHead,
        message: { headline: `Aggiorna ricettario (${operationId})` },
        fileChanges: { additions, deletions }
      } }, "pubblicazione");
    const commit = data.createCommitOnBranch?.commit?.oid;
    if (!oidPattern.test(commit)) throw new Error("GitHub: esito del commit non valido; verificare il branch.");
    return { commit };
  }
}

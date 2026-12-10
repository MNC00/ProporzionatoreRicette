import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { GitHubRecipeRepository } from "../src/github.mjs";

const head = "a".repeat(40);
const tree = "b".repeat(40);
const resultCommit = "c".repeat(40);
const content = "{\"categories\":[]}\n";
const oid = (text) => createHash("sha1")
  .update(`blob ${Buffer.byteLength(text)}\0`).update(text).digest("hex");
const config = { owner: "esempio", repo: "ricettario", branch: "main", token: "token-fittizio" };
const index = { path: "recipes/index.json", type: "blob", mode: "100644", sha: oid(content), size: Buffer.byteLength(content) };

function fakeGitHub({ entries = [index], blob = content, truncated = false, onMutation } = {}) {
  const calls = [];
  const fetch = async (url, options) => {
    calls.push({ url, options });
    if (url.endsWith("/git/ref/heads/main")) return Response.json({ object: { sha: head } });
    if (url.endsWith(`/git/commits/${head}`)) return Response.json({ tree: { sha: tree } });
    if (url.endsWith(`/git/trees/${tree}?recursive=1`)) return Response.json({ tree: entries, truncated });
    const body = JSON.parse(options.body);
    if (body.query.includes("mutation Publish")) {
      if (onMutation) return onMutation(body);
      return Response.json({ data: { createCommitOnBranch: { commit: { oid: resultCommit } } } });
    }
    return Response.json({ data: { repository: { f0: { text: blob, isBinary: false, byteSize: index.size } } } });
  };
  return { fetch, calls };
}

test("legge uno snapshot immutabile e controlla i contenuti", async () => {
  const mock = fakeGitHub();
  const repository = new GitHubRecipeRepository({ ...config, fetch: mock.fetch });
  assert.deepEqual(await repository.snapshot(), { head, files: { "index.json": content } });
  assert.equal(mock.calls.length, 4);
  assert.ok(mock.calls.every((call) => call.options.redirect === "error"));
  assert.ok(mock.calls.every((call) => call.url.startsWith("https://api.github.com/")));
  assert.ok(mock.calls.every((call) => call.options.headers["User-Agent"] === "ProporzionatoreRicette-TelegramBot"));
});

test("invoca fetch con il ricevitore globale richiesto da Workers", async () => {
  const mock = fakeGitHub();
  const strictFetch = async function (url, options) {
    if (this !== globalThis) throw new TypeError("Illegal invocation");
    return mock.fetch(url, options);
  };
  const repository = new GitHubRecipeRepository({ ...config, fetch: strictFetch });
  assert.deepEqual(await repository.snapshot(), { head, files: { "index.json": content } });
  await repository.commit({ expectedHead: head, operationId: "01234567-89ab-cdef-0123-456789abcdef",
    changes: [{ file: "index.json", content }] });
  assert.equal(mock.calls.length, 5);
  assert.ok(mock.calls.every((call) => call.options.headers["User-Agent"] === "ProporzionatoreRicette-TelegramBot"));
});

test("diagnostica un limite GitHub senza esporre credenziali", async () => {
  const logs = [];
  const originalError = console.error;
  console.error = (...args) => logs.push(args.join(" "));
  try {
    const repository = new GitHubRecipeRepository({ ...config, fetch: async () =>
      new Response("token-fittizio", { status: 403, headers: { "x-ratelimit-remaining": "0" } }) });
    await assert.rejects(() => repository.snapshot(), /HTTP 403/);
    assert.ok(logs.includes('Diagnostica GitHub. {"fase":"branch","http":403,"motivo":"limite richieste"}'));
    assert.doesNotMatch(logs.join(" "), /token-fittizio/);
  } finally {
    console.error = originalError;
  }
});

test("rifiuta alberi incompleti, collegamenti simbolici e contenuti alterati", async () => {
  for (const mock of [
    fakeGitHub({ truncated: true }),
    fakeGitHub({ entries: [{ ...index, mode: "120000" }] }),
    fakeGitHub({ blob: content.replace("[]", "{}") })
  ]) {
    const repository = new GitHubRecipeRepository({ ...config, fetch: mock.fetch });
    await assert.rejects(() => repository.snapshot(), /GitHub:/);
  }
});

test("pubblica solo i file proposti con controllo atomico del commit originale", async () => {
  let mutation;
  const mock = fakeGitHub({ onMutation: (body) => {
    mutation = body;
    return Response.json({ data: { createCommitOnBranch: { commit: { oid: resultCommit } } } });
  } });
  const repository = new GitHubRecipeRepository({ ...config, fetch: mock.fetch });
  const operationId = "01234567-89ab-cdef-0123-456789abcdef";
  assert.deepEqual(await repository.commit({ expectedHead: head, operationId, changes: [
    { file: "index.json", content },
    { file: "dolci/torta.json", content: null }
  ] }), { commit: resultCommit });
  const input = mutation.variables.input;
  assert.equal(input.expectedHeadOid, head);
  assert.deepEqual(input.branch, { repositoryNameWithOwner: "esempio/ricettario", branchName: "main" });
  assert.deepEqual(input.fileChanges, {
    additions: [{ path: "recipes/index.json", contents: Buffer.from(content).toString("base64") }],
    deletions: [{ path: "recipes/dolci/torta.json" }]
  });
  assert.ok(input.message.headline.includes(operationId));
});

test("blocca percorsi estranei e segnala conflitti GitHub senza ritentare", async () => {
  const mock = fakeGitHub({ onMutation: () => Response.json({ errors: [{ message: "head changed" }] }) });
  const repository = new GitHubRecipeRepository({ ...config, fetch: mock.fetch });
  const operationId = "01234567-89ab-cdef-0123-456789abcdef";
  await assert.rejects(() => repository.commit({ expectedHead: head, operationId,
    changes: [{ file: "../README.md", content: "x" }] }), /modifica non valida/);
  assert.equal(mock.calls.length, 0);
  await assert.rejects(() => repository.commit({ expectedHead: head, operationId,
    changes: [{ file: "index.json", content }] }), /operazione rifiutata/);
  assert.equal(mock.calls.length, 1);
});

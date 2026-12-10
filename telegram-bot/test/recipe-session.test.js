import test from "node:test";
import assert from "node:assert/strict";
import { RecipeSession } from "../src/recipe-session.mjs";

class Storage {
  data = new Map();
  async get(key) { return structuredClone(this.data.get(key)); }
  async put(key, value) { this.data.set(key, structuredClone(value)); }
  async delete(key) { this.data.delete(key); }
  async sync() {}
}

async function attemptPhoto(fakeFetch, ai) {
  const logs = [];
  const originalFetch = globalThis.fetch;
  const originalError = console.error;
  globalThis.fetch = fakeFetch;
  console.error = (...args) => logs.push(args.join(" "));
  try {
    const env = {
      TELEGRAM_ALLOWED_USER_ID: "123", TELEGRAM_BOT_TOKEN: "12345:segreto",
      GITHUB_OWNER: "esempio", GITHUB_REPO: "ricettario", GITHUB_BRANCH: "main",
      GITHUB_TOKEN: "token-personale", AI: ai
    };
    const session = new RecipeSession({ storage: new Storage() }, env);
    const send = async (id, fields) => {
      const request = new Request("https://session.test/", {
        method: "POST", body: JSON.stringify({ actor: "123", id, ...fields })
      });
      return (await session.fetch(request)).json();
    };
    await send(1, { text: "/aggiungi" });
    const result = await send(2, { photo: "file-personale" });
    return { logs, result };
  } finally {
    globalThis.fetch = originalFetch;
    console.error = originalError;
  }
}

test("distingue un errore Telegram senza registrare token o file", async () => {
  const { logs, result } = await attemptPhoto(
    async () => new Response("", { status: 401 }),
    { run: async () => { throw new Error("non deve essere chiamato"); } }
  );
  const diagnostic = logs.find((line) => line.startsWith("Diagnostica foto."));
  assert.match(diagnostic, /"fase":"telegram"/);
  assert.match(diagnostic, /"http":401/);
  assert.doesNotMatch(logs.join(" "), /segreto|token-personale|file-personale/);
  assert.match(result.text, /Non sono riuscito/);
});

test("segnala il codice Workers AI senza registrare contenuti o segreti", async () => {
  let count = 0;
  const fakeFetch = async () => {
    count += 1;
    return count === 1
      ? Response.json({ ok: true, result: { file_path: "photos/file_1.jpg", file_size: 3 } })
      : new Response(new Uint8Array([1, 2, 3]));
  };
  const ai = { run: async () => {
    const error = new Error("AiError: 5016: testo-personale token-personale");
    error.code = 5016;
    throw error;
  } };
  const { logs, result } = await attemptPhoto(fakeFetch, ai);
  const diagnostic = logs.find((line) => line.startsWith("Diagnostica foto."));
  assert.match(diagnostic, /"fase":"workersAI"/);
  assert.match(diagnostic, /"codice":5016/);
  assert.doesNotMatch(logs.join(" "), /segreto|token-personale|testo-personale|file-personale/);
  assert.match(result.text, /Non sono riuscito/);
});

test("localizza un errore di rete GitHub senza registrare dati privati e conserva la bozza", async () => {
  const logs = [];
  const originalFetch = globalThis.fetch;
  const originalError = console.error;
  globalThis.fetch = async () => { throw new TypeError("token-personale ricetta-personale"); };
  console.error = (...args) => logs.push(args.join(" "));
  try {
    const storage = new Storage();
    const session = new RecipeSession({ storage }, {
      TELEGRAM_ALLOWED_USER_ID: "123", TELEGRAM_BOT_TOKEN: "12345:segreto",
      GITHUB_OWNER: "esempio", GITHUB_REPO: "ricettario", GITHUB_BRANCH: "main",
      GITHUB_TOKEN: "token-personale", AI: { run: async () => { throw new Error("non deve essere chiamato"); } }
    });
    const send = async (id, text) => (await session.fetch(new Request("https://session.test/", {
      method: "POST", body: JSON.stringify({ actor: "123", id, text })
    }))).json();
    await send(1, "/aggiungi");
    await send(2, "ricetta-personale");
    const result = await send(3, "/prosegui");
    assert.match(result.text, /Operazione non riuscita/);
    assert.equal((await storage.get("workflow")).source, "ricetta-personale");
    assert.ok(logs.includes('Diagnostica GitHub. {"fase":"branch","tipo":"TypeError"}'));
    assert.ok(logs.includes('Diagnostica preparazione. {"fase":"github","tipo":"TypeError"}'));
    assert.doesNotMatch(logs.join(" "), /segreto|token-personale|ricetta-personale/);
  } finally {
    globalThis.fetch = originalFetch;
    console.error = originalError;
  }
});

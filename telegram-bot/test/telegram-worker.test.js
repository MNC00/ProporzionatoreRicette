import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";
import { handleTelegramWebhook } from "../src/telegram-worker.mjs";

const sessionCalls = [];
const env = {
  TELEGRAM_BOT_TOKEN: "12345:fake-token",
  TELEGRAM_WEBHOOK_SECRET: "test-secret",
  TELEGRAM_ALLOWED_USER_ID: "123",
  CONVERSATIONS: {
    idFromName: (name) => name,
    get: () => ({ fetch: async (_url, options) => {
      sessionCalls.push(JSON.parse(options.body));
      return Response.json({ text: "Scegli un'operazione", keyboard: [["➕ Aggiungi"]] });
    } })
  }
};
const update = { update_id: 1, message: { from: { id: 123, is_bot: false }, chat: { id: 123, type: "private" }, text: "/start" } };
const request = (body, secret = env.TELEGRAM_WEBHOOK_SECRET) => new Request("https://worker.test/", {
  method: "POST",
  headers: { "X-Telegram-Bot-Api-Secret-Token": secret, "Content-Type": "application/json" },
  body: JSON.stringify(body)
});

test("l'entry point risponde a GET e protegge le richieste POST", async () => {
  const health = await worker.fetch(new Request("https://worker.test/"), env);
  assert.equal(health.status, 200);
  assert.equal(await health.text(), "Telegram bot online");
  assert.equal((await worker.fetch(request(update, "sbagliato"), env)).status, 401);
});

test("risponde a /start nella chat privata dell'utente autorizzato", async () => {
  let call;
  const response = await handleTelegramWebhook(request(update), env, async (url, options) => {
    call = { url, options };
    return Response.json({ ok: true });
  });
  assert.equal(response.status, 200);
  assert.equal(call.url, "https://api.telegram.org/bot12345:fake-token/sendMessage");
  assert.equal(JSON.parse(call.options.body).chat_id, 123);
  assert.match(JSON.parse(call.options.body).text, /Scegli/);
  assert.deepEqual(sessionCalls.at(-1), { actor: "123", id: 1, text: "/start" });
});

test("non risponde senza segreto valido o a utenti e chat non autorizzati", async () => {
  const noSend = () => { throw new Error("Non deve inviare messaggi"); };
  assert.equal((await handleTelegramWebhook(request(update, "sbagliato"), env, noSend)).status, 401);
  for (const message of [
    { ...update.message, from: { id: 456, is_bot: false } },
    { ...update.message, from: { id: 123, is_bot: true } },
    { ...update.message, chat: { id: 123, type: "group" } }
  ]) {
    assert.equal((await handleTelegramWebhook(request({ message }), env, noSend)).status, 200);
  }
  assert.equal((await handleTelegramWebhook(request(update), { ...env, TELEGRAM_WEBHOOK_SECRET: "" }, noSend)).status, 503);
});

test("inoltra la foto e divide messaggi lunghi senza perdere il pulsante finale", async () => {
  const calls = [];
  const longEnv = { ...env, CONVERSATIONS: {
    idFromName: (name) => name,
    get: () => ({ fetch: async (_url, options) => {
      assert.deepEqual(JSON.parse(options.body), { actor: "123", id: 12, text: "foto", photo: "file_id" });
      return Response.json({ text: "A".repeat(6100), keyboard: [["Conferma"]] });
    } })
  } };
  const photo = { ...update, update_id: 12, message: {
    ...update.message, text: undefined, caption: "foto", photo: [{ file_id: "file_id" }]
  } };
  const result = await handleTelegramWebhook(request(photo), longEnv, async (_url, options) => {
    calls.push(JSON.parse(options.body));
    return Response.json({ ok: true });
  });
  assert.equal(result.status, 200);
  assert.deepEqual(calls.map((item) => item.text.length), [2000, 2000, 2000, 100]);
  assert.equal(calls[0].reply_markup, undefined);
  assert.equal(calls[3].reply_markup.keyboard[0][0].text, "Conferma");
});

test("segnala errore quando Telegram non conferma l'invio", async () => {
  assert.equal((await handleTelegramWebhook(request(update), env, async () => new Response("", { status: 500 }))).status, 502);
  assert.equal((await handleTelegramWebhook(request(update), env, async () => Response.json({ ok: false }))).status, 502);
  assert.equal((await handleTelegramWebhook(request(update), env, async () => { throw new Error("offline"); })).status, 502);
});

test("diagnostica la sessione senza stampare secret o messaggi", async () => {
  const logs = [];
  const original = console.error;
  console.error = (...args) => logs.push(args.join(" "));
  try {
    const failingEnv = { ...env, GITHUB_OWNER: "esempio", GITHUB_REPO: "ricettario",
      GITHUB_BRANCH: "main", GITHUB_TOKEN: "token-sensibile", AI: { run() {} },
      CONVERSATIONS: { idFromName: () => "id", get: () => ({
        fetch: async () => { throw new Error("token-sensibile testo-personale"); }
      }) } };
    const response = await handleTelegramWebhook(request(update), failingEnv);
    assert.equal(response.status, 502);
    assert.match(logs[0], /"fase":"fetch"/);
    assert.match(logs[0], /"githubToken":true/);
    assert.match(logs[0], /"workersAI":true/);
    assert.doesNotMatch(logs[0], /token-sensibile|testo-personale|test-secret|12345:fake-token/);
  } finally {
    console.error = original;
  }
});

test("registra il solo stato HTTP se la sessione rifiuta la richiesta", async () => {
  const logs = [];
  const original = console.error;
  console.error = (...args) => logs.push(args.join(" "));
  try {
    const failingEnv = { ...env, CONVERSATIONS: {
      idFromName: () => "id", get: () => ({ fetch: async () => new Response("privato", { status: 503 }) })
    } };
    assert.equal((await handleTelegramWebhook(request(update), failingEnv)).status, 502);
    assert.match(logs[0], /HTTP 503/);
    assert.doesNotMatch(logs[0], /privato/);
  } finally {
    console.error = original;
  }
});

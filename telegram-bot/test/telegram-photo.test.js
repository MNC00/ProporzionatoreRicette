import test from "node:test";
import assert from "node:assert/strict";
import { downloadTelegramPhoto } from "../src/telegram-photo.mjs";

test("scarica solo il percorso della foto restituito da Telegram", async () => {
  const calls = [];
  const fetch = async (url) => {
    calls.push(url);
    if (calls.length === 1) return Response.json({ ok: true, result: { file_path: "photos/file_1.jpg", file_size: 3 } });
    return new Response(new Uint8Array([1, 2, 3]));
  };
  assert.deepEqual(await downloadTelegramPhoto("123:fake", "file_id", fetch), new Uint8Array([1, 2, 3]));
  assert.match(calls[1], /^https:\/\/api\.telegram\.org\/file\/bot/);
});

test("rifiuta percorsi esterni e foto incomplete", async () => {
  await assert.rejects(() => downloadTelegramPhoto("123:fake", "file_id", async () =>
    Response.json({ ok: true, result: { file_path: "../private.jpg", file_size: 3 } })), /percorso/);
  let count = 0;
  await assert.rejects(() => downloadTelegramPhoto("123:fake", "file_id", async () => {
    count += 1;
    return count === 1
      ? Response.json({ ok: true, result: { file_path: "photos/file_1.jpg", file_size: 4 } })
      : new Response(new Uint8Array([1, 2, 3]));
  }), /incompleta/);
});

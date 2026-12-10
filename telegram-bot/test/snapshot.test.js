import test from "node:test";
import assert from "node:assert/strict";
import { readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { withRecipeSnapshot } from "../src/snapshot.mjs";

test("rende disponibile lo snapshot e lo rimuove anche dopo un errore", async () => {
  let temporary;
  await assert.rejects(() => withRecipeSnapshot({
    "index.json": "{\"categories\":[]}",
    "dolci/torta.json": "{\"id\":\"torta\"}"
  }, async (root) => {
    temporary = root;
    assert.equal(await readFile(join(root, "dolci", "torta.json"), "utf8"), "{\"id\":\"torta\"}");
    throw new Error("interrotto");
  }), /interrotto/);
  await assert.rejects(() => stat(temporary), { code: "ENOENT" });
});

test("rifiuta file fuori dal ricettario", async () => {
  await assert.rejects(() => withRecipeSnapshot({
    "index.json": "{}", "../esterno": "x"
  }, () => {}), /File dello snapshot non valido/);
});

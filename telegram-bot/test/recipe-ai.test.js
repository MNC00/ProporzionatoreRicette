import test from "node:test";
import assert from "node:assert/strict";
import { proposeRecipePlan, transcribeRecipeImage } from "../src/recipe-ai.mjs";

test("trascrive una foto con il modello scelto senza includere credenziali", async () => {
  let call;
  const ai = { run: async (model, input) => {
    call = { model, input };
    return { response: "Farina 100 g" };
  } };
  assert.equal(await transcribeRecipeImage(ai, new Uint8Array([1, 2]), "image/jpeg"), "Farina 100 g");
  assert.match(call.model, /vision/);
  assert.equal(call.input.image, "data:image/jpeg;base64,AQI=");
  await assert.rejects(() => transcribeRecipeImage(ai, new Uint8Array([1]), "image/svg+xml"), /Immagine non valida/);
});

test("richiede chiarimenti oppure restituisce un piano della sola operazione richiesta", async () => {
  const input = { operation: "add", source: "Una ricetta", catalog: { categories: [] } };
  const ask = { run: async () => ({ response: { status: "needs_input", question: "Qual e' la resa?", plan: {} } }) };
  assert.deepEqual(await proposeRecipePlan(ask, input), { status: "needs_input", question: "Qual e' la resa?" });
  const ready = { run: async () => ({ response: { status: "ready", question: "", plan: { operation: "add" } } }) };
  assert.deepEqual(await proposeRecipePlan(ready, input), { status: "ready", plan: { operation: "add" } });
  const wrong = { run: async () => ({ response: { status: "ready", question: "", plan: { operation: "delete" } } }) };
  await assert.rejects(() => proposeRecipePlan(wrong, input), /operazione richiesta/);
});

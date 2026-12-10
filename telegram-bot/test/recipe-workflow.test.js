import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { RecipeWorkflow } from "../src/recipe-workflow.mjs";

class Storage {
  data = new Map();
  async get(key) { return structuredClone(this.data.get(key)); }
  async put(key, value) { this.data.set(key, structuredClone(value)); }
  async delete(key) { this.data.delete(key); }
  async sync() {}
  async transaction(callback) {
    const next = structuredClone(this.data);
    const result = await callback({
      get: async (key) => structuredClone(next.get(key)),
      put: async (key, value) => next.set(key, structuredClone(value))
    });
    this.data = next;
    return result;
  }
}

const original = {
  id: "torta", name: "Torta", isExample: false,
  yield: { quantity: 1, singular: "torta", plural: "torte" },
  groups: [{ name: "Impasto", ingredients: [{ name: "farina", quantity: 100, unit: "g" }] }]
};
const json = (value) => `${JSON.stringify(value, null, 2)}\n`;
const initialFiles = {
  "index.json": json({ categories: [{ name: "Dolci",
    recipes: [{ id: "torta", name: "Torta", file: "dolci/torta.json" }] }] }),
  "dolci/torta.json": json(original)
};
const addPlan = {
  operation: "add", categoryPath: ["Dolci"], file: "dolci/crostata.json",
  recipe: { ...structuredClone(original), id: "crostata", name: "Crostata" }
};

function fixture(plan = addPlan, options = {}) {
  const storage = new Storage();
  const repository = {
    head: "a".repeat(40),
    files: structuredClone(initialFiles),
    commits: [],
    async snapshot() { return { head: this.head, files: structuredClone(this.files) }; },
    async commit(input) {
      this.commits.push(input);
      if (this.fail) throw new Error("offline");
      return { commit: "b".repeat(40) };
    }
  };
  const ai = options.ai ?? { run: async () => ({ response: { status: "ready", question: "", plan: structuredClone(plan) } }) };
  const workflow = () => new RecipeWorkflow({ storage, repository, ai, actor: "123",
    clock: options.clock ?? Date.now, readPhoto: async () => "Farina 100 g" });
  return { storage, repository, workflow };
}
const send = (workflow, id, text) => workflow.handle({ id, text });

test("aggiunge dopo anteprima e conferma univoca, anche dopo un riavvio", async () => {
  const { storage, repository, workflow } = fixture();
  await send(workflow(), 1, "➕ Aggiungi");
  await send(workflow(), 2, "Crostata, 100 g farina, una torta.");
  const preview = await send(workflow(), 3, "✅ Prosegui");
  assert.match(preview.text, /Anteprima: Aggiunta/);
  assert.equal(repository.commits.length, 0);
  assert.match((await send(workflow(), 4, "✅ Conferma")).text, /Controlla/);
  const confirmation = preview.keyboard[0][0];
  const result = await send(workflow(), 5, confirmation);
  assert.match(result.text, /salvata su GitHub/);
  assert.equal(repository.commits.length, 1);
  assert.equal(repository.commits[0].expectedHead, "a".repeat(40));
  assert.equal(repository.commits[0].changes.length, 2);
  assert.deepEqual(await send(workflow(), 5, confirmation), result);
  await send(workflow(), 6, confirmation);
  assert.equal(repository.commits.length, 1);
  assert.ok([...storage.data.keys()].every((key) => !key.startsWith("conversation:")));
});

test("rifiuta conferme di un'altra anteprima e blocca modifiche concorrenti", async () => {
  const { repository, workflow } = fixture();
  const bot = workflow();
  await send(bot, 1, "/aggiungi");
  await send(bot, 2, "Crostata");
  const first = await send(bot, 3, "/prosegui");
  await send(bot, 4, "/annulla");
  await send(bot, 5, "/aggiungi");
  await send(bot, 6, "Crostata");
  const second = await send(bot, 7, "/prosegui");
  await send(bot, 8, first.keyboard[0][0]);
  assert.equal(repository.commits.length, 0);
  repository.head = "c".repeat(40);
  assert.match((await send(bot, 9, second.keyboard[0][0])).text, /cambiato/);
  assert.equal(repository.commits.length, 0);
});

test("elimina solo la ricetta selezionata dopo la conferma", async () => {
  const { repository, workflow } = fixture();
  const bot = workflow();
  await send(bot, 1, "/elimina");
  assert.match((await send(bot, 2, "inesistente")).text, /non trovata/);
  const preview = await send(bot, 3, "torta");
  assert.match(preview.text, /Eliminazione/);
  await send(bot, 4, preview.keyboard[0][0]);
  const deletion = repository.commits[0].changes.find((change) => change.file === "dolci/torta.json");
  assert.equal(deletion.content, null);
});

test("l'aggiornamento resta vincolato alla ricetta scelta", async () => {
  const digest = createHash("sha256").update(initialFiles["dolci/torta.json"]).digest("hex");
  const plan = {
    operation: "update", categoryPath: ["Dolci"], file: "dolci/torta.json", originalSha256: digest,
    changedFields: ["steps"], recipe: { ...structuredClone(original), steps: ["Mescola."] }
  };
  const { repository, workflow } = fixture(plan);
  const bot = workflow();
  await send(bot, 1, "/modifica");
  await send(bot, 2, "Torta");
  await send(bot, 3, "Aggiungi il procedimento: Mescola.");
  const preview = await send(bot, 4, "/prosegui");
  assert.match(preview.text, /Prima:[\s\S]*Dopo:/);
  await send(bot, 5, preview.keyboard[0][0]);
  assert.equal(repository.commits[0].changes.length, 1);
});

test("se la pubblicazione ha esito incerto non ripete mai il commit automaticamente", async () => {
  const { repository, workflow } = fixture();
  const bot = workflow();
  await send(bot, 1, "/aggiungi");
  await send(bot, 2, "Crostata");
  const preview = await send(bot, 3, "/prosegui");
  repository.fail = true;
  assert.match((await send(bot, 4, preview.keyboard[0][0])).text, /Non posso stabilire/);
  assert.match((await send(workflow(), 5, preview.keyboard[0][0])).text, /Controlla il repository/);
  assert.equal(repository.commits.length, 1);
});

test("mantiene il contesto della domanda quando l'utente chiarisce una dose", async () => {
  const inputs = [];
  const ai = { run: async (_model, input) => {
    inputs.push(JSON.parse(input.messages[1].content));
    if (inputs.length === 1) return { response: { status: "needs_input", question: "Qual e' la resa?", plan: {} } };
    return { response: { status: "ready", question: "", plan: addPlan } };
  } };
  const { workflow } = fixture(addPlan, { ai });
  const bot = workflow();
  await send(bot, 1, "/aggiungi");
  await send(bot, 2, "Crostata");
  assert.match((await send(bot, 3, "/prosegui")).text, /Qual e' la resa/);
  await send(bot, 4, "Una torta");
  await send(bot, 5, "/prosegui");
  assert.match(inputs[1].source, /Domanda: Qual e' la resa\?\nRisposta: Una torta/);
});

test("un'anteprima scaduta richiede una nuova conferma", async () => {
  let now = 100;
  const { workflow, repository } = fixture(addPlan, { clock: () => now });
  const bot = workflow();
  await send(bot, 1, "/aggiungi");
  await send(bot, 2, "Crostata");
  const preview = await send(bot, 3, "/prosegui");
  now += 15 * 60 * 1000;
  assert.match((await send(bot, 4, preview.keyboard[0][0])).text, /scaduta/);
  assert.equal(repository.commits.length, 0);
  assert.match((await send(bot, 5, "/prosegui")).text, /Anteprima/);
});

test("se la scrittura non e' sincronizzata non invia il commit", async () => {
  const { workflow, storage, repository } = fixture();
  const bot = workflow();
  await send(bot, 1, "/aggiungi");
  await send(bot, 2, "Crostata");
  const preview = await send(bot, 3, "/prosegui");
  storage.sync = async () => { throw new Error("storage non disponibile"); };
  await assert.rejects(() => send(bot, 4, preview.keyboard[0][0]), /storage non disponibile/);
  assert.equal(repository.commits.length, 0);
  assert.match((await send(workflow(), 4, preview.keyboard[0][0])).text, /Non posso stabilire/);
  assert.equal(repository.commits.length, 0);
});

test("non ripete il commit se la risposta GitHub arriva ma il salvataggio finale fallisce", async () => {
  const { workflow, storage, repository } = fixture();
  const bot = workflow();
  await send(bot, 1, "/aggiungi");
  await send(bot, 2, "Crostata");
  const preview = await send(bot, 3, "/prosegui");
  const put = storage.put.bind(storage);
  storage.put = async (key, value) => {
    if (value.phase === "done") throw new Error("storage non disponibile");
    return put(key, value);
  };
  await assert.rejects(() => send(bot, 4, preview.keyboard[0][0]), /storage non disponibile/);
  storage.put = put;
  assert.match((await send(workflow(), 4, preview.keyboard[0][0])).text, /Non posso stabilire/);
  assert.equal(repository.commits.length, 1);
});

test("se Workers AI non risponde informa l'utente e conserva la bozza", async () => {
  const ai = { run: async () => { throw new Error("offline"); } };
  const { workflow, storage, repository } = fixture(addPlan, { ai });
  const bot = workflow();
  await send(bot, 1, "/aggiungi");
  await send(bot, 2, "Crostata");
  assert.match((await send(bot, 3, "/prosegui")).text, /disponibilita' di Workers AI/);
  assert.equal((await storage.get("workflow")).source, "Crostata");
  assert.equal(repository.commits.length, 0);
});

test("localizza un errore di anteprima senza registrare la proposta", async () => {
  const logs = [];
  const originalError = console.error;
  console.error = (...args) => logs.push(args.join(" "));
  try {
    const { workflow, storage, repository } = fixture({ operation: "add", ricetta: "dato-personale" });
    const bot = workflow();
    await send(bot, 1, "/aggiungi");
    await send(bot, 2, "dato-personale");
    await assert.rejects(() => send(bot, 3, "/prosegui"));
    assert.ok(logs.includes('Diagnostica preparazione. {"fase":"anteprima","tipo":"Error","motivo":"campi non supportati"}'));
    assert.doesNotMatch(logs.join(" "), /dato-personale/);
    assert.equal((await storage.get("workflow")).source, "dato-personale");
    assert.equal(repository.commits.length, 0);
  } finally {
    console.error = originalError;
  }
});

test("distingue una resa o ingredienti non validi senza esporre la ricetta", async () => {
  const logs = [];
  const originalError = console.error;
  console.error = (...args) => logs.push(args.join(" "));
  try {
    const invalidPlan = structuredClone(addPlan);
    invalidPlan.recipe.yield.quantity = 0;
    invalidPlan.recipe.name = "dato-personale";
    const { workflow } = fixture(invalidPlan);
    const bot = workflow();
    await send(bot, 1, "/aggiungi");
    await send(bot, 2, "dato-personale");
    await assert.rejects(() => send(bot, 3, "/prosegui"));
    assert.ok(logs.includes('Diagnostica preparazione. {"fase":"anteprima","tipo":"Error","motivo":"nome resa o gruppi non validi"}'));
    assert.doesNotMatch(logs.join(" "), /dato-personale/);
  } finally {
    console.error = originalError;
  }
});

test("ripropone una volta un piano con dose o unita' mancante e valida l'anteprima", async () => {
  const invalid = structuredClone(addPlan);
  delete invalid.recipe.groups[0].ingredients[0].quantity;
  delete invalid.recipe.groups[0].ingredients[0].unit;
  const inputs = [];
  const ai = { run: async (_model, input) => {
    inputs.push(JSON.parse(input.messages[1].content));
    return { response: { status: "ready", question: "", plan: inputs.length === 1 ? invalid : addPlan } };
  } };
  const { workflow, repository } = fixture(addPlan, { ai });
  const bot = workflow();
  await send(bot, 1, "/aggiungi");
  await send(bot, 2, "Crostata, 100 g farina, una torta.");
  assert.match((await send(bot, 3, "/prosegui")).text, /Anteprima: Aggiunta/);
  assert.equal(inputs.length, 2);
  assert.equal(inputs[1].source, inputs[0].source);
  assert.deepEqual(inputs[1].repair.previousPlan, invalid);
  assert.match(inputs[1].repair.problems.join(" "), /ingrediente 1: quantity/);
  assert.match(inputs[1].repair.problems.join(" "), /ingrediente 1: unit/);
  assert.equal(repository.commits.length, 0);
});

test("dopo un piano invalido accetta una richiesta di chiarimento senza inventare dosi", async () => {
  const invalid = structuredClone(addPlan);
  invalid.recipe.groups[0].ingredients[0].quantity = 0;
  let calls = 0;
  const ai = { run: async () => {
    calls += 1;
    return { response: calls === 1
      ? { status: "ready", question: "", plan: invalid }
      : { status: "needs_input", question: "Quanta farina?", plan: {} } };
  } };
  const { workflow, repository, storage } = fixture(addPlan, { ai });
  const bot = workflow();
  await send(bot, 1, "/aggiungi");
  await send(bot, 2, "Crostata con farina");
  assert.match((await send(bot, 3, "/prosegui")).text, /Quanta farina/);
  assert.equal((await storage.get("workflow")).question, "Quanta farina?");
  assert.equal(repository.commits.length, 0);
});

test("non ripete indefinitamente piani con ingredienti invalidi e conserva la bozza", async () => {
  const invalid = structuredClone(addPlan);
  invalid.recipe.groups[0].ingredients[0].quantity = 0;
  let calls = 0;
  const ai = { run: async () => {
    calls += 1;
    return { response: { status: "ready", question: "", plan: invalid } };
  } };
  const { workflow, storage, repository } = fixture(addPlan, { ai });
  const bot = workflow();
  await send(bot, 1, "/aggiungi");
  await send(bot, 2, "Crostata con farina");
  assert.match((await send(bot, 3, "/prosegui")).text, /Non sono riuscito a preparare un'anteprima valida/);
  assert.equal(calls, 2);
  assert.equal((await storage.get("workflow")).source, "Crostata con farina");
  assert.equal((await storage.get("workflow")).phase, "collecting");
  assert.equal(repository.commits.length, 0);
});

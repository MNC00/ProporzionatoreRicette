import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { RecipeConversation } from "../scripts/recipe-conversation.mjs";
import { DurableConversationStore } from "../scripts/conversation-store.mjs";
import { createRecipeChanges } from "../scripts/recipe-changes.mjs";
import { createDeletePlan, prepareRecipePreview } from "../scripts/recipe-preview.mjs";

const digest = (text) => createHash("sha256").update(text).digest("hex");
const recipe = {
  id: "torta",
  name: "Torta",
  isExample: false,
  yield: { quantity: 1, singular: "torta", plural: "torte" },
  groups: [{ name: "Impasto", ingredients: [{ name: "farina", quantity: 100, unit: "g" }] }]
};
const catalog = {
  categories: [{ name: "Dolci", recipes: [{ id: "torta", name: "Torta", file: "dolci/torta.json" }] }]
};

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), "quanto-basta-conversation-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, "dolci"));
  const original = `${JSON.stringify(recipe, null, 2)}\n`;
  const originalCatalog = `${JSON.stringify(catalog, null, 2)}\n`;
  await writeFile(join(root, "index.json"), originalCatalog);
  await writeFile(join(root, "dolci", "torta.json"), original);
  return { root, original, originalCatalog };
}

function addPlan() {
  return {
    operation: "add",
    categoryPath: ["Dolci", "Torte"],
    file: "dolci/torte/crostata.json",
    recipe: { ...structuredClone(recipe), id: "crostata", name: "Crostata" }
  };
}

function updatePlan(original) {
  return {
    operation: "update",
    categoryPath: ["Dolci"],
    file: "dolci/torta.json",
    originalSha256: digest(original),
    changedFields: ["steps"],
    recipe: { ...structuredClone(recipe), steps: ["Mescola gli ingredienti."] }
  };
}

const send = (conversation, id, type, extra = {}) =>
  conversation.handle({ id, type, actor: "mamma", ...extra });

class FakeDurableStorage {
  records = new Map();
  failNextWrite = false;

  async transaction(callback) {
    const next = structuredClone(this.records);
    const result = await callback({
      get: async (key) => structuredClone(next.get(key)),
      put: async (key, value) => {
        if (this.failNextWrite) {
          this.failNextWrite = false;
          throw new Error("Scrittura non riuscita");
        }
        next.set(key, structuredClone(value));
      }
    });
    this.records = next;
    return result;
  }
}

test("aggiunta, modifica ed eliminazione producono proposte confermate senza scrivere", async (t) => {
  const { root, original, originalCatalog } = await fixture(t);
  const plans = [addPlan(), updatePlan(original), await createDeletePlan("torta", root)];
  for (const plan of plans) {
    const conversation = new RecipeConversation({ actor: "mamma", recipesRoot: root });
    const preview = await send(conversation, "p", "preview", { plan });
    assert.equal(preview.preview.operation, plan.operation);
    assert.match(preview.message, /Categoria: Dolci/);
    assert.match(preview.message, /100 g farina/);
    assert.match(preview.message, /Procedimento:/);
    if (plan.operation === "delete") assert.match(preview.message, /categoria sara' conservata/);
    if (plan.operation === "update") assert.match(preview.message, /Prima:[\s\S]*Dopo:/);
    const result = await send(conversation, "c", "confirm", { token: preview.token });
    assert.equal(result.result.operation, plan.operation);
    assert.equal(result.result.catalogSha256, digest(originalCatalog));
    const changes = result.result.changes;
    const file = changes.find((change) => change.file === plan.file);
    assert.equal(file.expectedSha256, plan.operation === "add" ? null : digest(original));
    if (plan.operation === "delete") assert.equal(file.content, null);
    else assert.deepEqual(JSON.parse(file.content), plan.recipe);
    const index = changes.find((change) => change.file === "index.json");
    if (plan.operation === "update") assert.equal(index, undefined);
    else {
      assert.equal(index.expectedSha256, digest(originalCatalog));
      const categories = JSON.parse(index.content).categories;
      if (plan.operation === "add") {
        assert.equal(categories[0].children[0].recipes[0].id, "crostata");
        assert.deepEqual(categories[0].recipes, catalog.categories[0].recipes);
      } else {
        assert.deepEqual(categories[0].recipes, []);
        assert.equal(categories[0].name, "Dolci");
      }
    }
    assert.equal(await readFile(join(root, "index.json"), "utf8"), originalCatalog);
    assert.equal(await readFile(join(root, "dolci", "torta.json"), "utf8"), original);
  }
});

test("domande e correzioni invalidano la conferma precedente", async (t) => {
  const { root } = await fixture(t);
  const conversation = new RecipeConversation({ actor: "mamma", recipesRoot: root });
  const first = await send(conversation, "p1", "preview", { plan: addPlan() });
  await send(conversation, "q", "question", { question: "Qual e' la resa?" });
  await assert.rejects(() => send(conversation, "old", "confirm", { token: first.token }), /anteprima corrente/);
  const answered = await send(conversation, "a", "answer", { text: "Due torte" });
  assert.deepEqual(answered.answers, [{ question: "Qual e' la resa?", text: "Due torte" }]);
  const corrected = addPlan();
  corrected.recipe.yield.quantity = 2;
  const next = await send(conversation, "p2", "preview", { plan: corrected });
  await assert.rejects(() => send(conversation, "old2", "confirm", { token: first.token }), /anteprima corrente/);
  const result = await send(conversation, "c", "confirm", { token: next.token });
  assert.equal(JSON.parse(result.result.changes.at(-1).content).yield.quantity, 2);
});

test("annullamento, scadenza e modifiche concorrenti impediscono la conferma", async (t) => {
  const { root, originalCatalog } = await fixture(t);
  let now = 100;
  const expired = new RecipeConversation({ actor: "mamma", recipesRoot: root, clock: () => now, ttlMs: 10 });
  const p1 = await send(expired, "p", "preview", { plan: addPlan() });
  now = 110;
  await assert.rejects(() => send(expired, "c", "confirm", { token: p1.token }), /scaduta/);

  const cancelled = new RecipeConversation({ actor: "mamma", recipesRoot: root });
  const p2 = await send(cancelled, "p", "preview", { plan: addPlan() });
  await send(cancelled, "x", "cancel");
  await assert.rejects(() => send(cancelled, "c", "confirm", { token: p2.token }), /conclusa/);

  const concurrent = new RecipeConversation({ actor: "mamma", recipesRoot: root });
  const p3 = await send(concurrent, "p", "preview", { plan: addPlan() });
  await writeFile(join(root, "index.json"), `${originalCatalog}\n`);
  await assert.rejects(() => send(concurrent, "c", "confirm", { token: p3.token }), /nuova conferma/);
});

test("rifiuta utenti estranei e gestisce idempotenza e conferme concorrenti", async (t) => {
  const { root } = await fixture(t);
  const conversation = new RecipeConversation({ actor: "mamma", recipesRoot: root });
  await assert.rejects(() => conversation.handle({ id: "x", actor: "altro", type: "cancel" }), /autorizzato/);
  const previewEvent = { plan: addPlan() };
  const first = await send(conversation, "p", "preview", previewEvent);
  assert.deepEqual(await send(conversation, "p", "preview", previewEvent), first);
  await assert.rejects(() => send(conversation, "p", "cancel"), /gia' usato/);
  const event = { id: "c", type: "confirm", actor: "mamma", token: first.token };
  const [a, b] = await Promise.all([conversation.handle(event), conversation.handle(event)]);
  assert.deepEqual(a, b);
  await assert.rejects(() => send(conversation, "c2", "confirm", { token: first.token }), /conclusa/);
  await assert.rejects(() => send(conversation, "x2", "cancel"), /gia' confermata/);
});

test("non usa modifiche al piano effettuate durante la preparazione asincrona", async (t) => {
  const { root } = await fixture(t);
  const plan = addPlan();
  const preview = await prepareRecipePreview(plan, root);
  const pending = createRecipeChanges(plan, preview.fingerprint, root);
  plan.recipe.name = "Nome non approvato";
  const changes = await pending;
  assert.equal(JSON.parse(changes.changes.at(-1).content).name, "Crostata");

  const conversation = new RecipeConversation({ actor: "mamma", recipesRoot: root });
  const event = { id: "p", type: "preview", actor: "mamma", plan: addPlan() };
  const queued = conversation.handle(event);
  event.plan.recipe.name = "Nome non approvato";
  assert.equal((await queued).preview.after.name, "Crostata");
});

test("ripristina domande e risposte e invalida l'anteprima scaduta dopo il riavvio", async (t) => {
  const { root } = await fixture(t);
  const storage = new FakeDurableStorage();
  let now = 100;
  const conversation = () => new RecipeConversation({
    actor: "mamma", recipesRoot: root, store: new DurableConversationStore(storage),
    clock: () => now, ttlMs: 10
  });
  await send(conversation(), "q", "question", { question: "Qual e' la resa?" });
  assert.deepEqual((await send(conversation(), "a", "answer", { text: "Due torte" })).answers,
    [{ question: "Qual e' la resa?", text: "Due torte" }]);
  const preview = await send(conversation(), "p", "preview", { plan: addPlan() });
  now = 110;
  await assert.rejects(() => send(conversation(), "c", "confirm", { token: preview.token }), /scaduta/);
  now = 100;
  await assert.rejects(() => send(conversation(), "c2", "confirm", { token: preview.token }), /anteprima corrente/);
});

test("serializza conferme e ripetizioni tra istanze e consente una nuova conversazione", async (t) => {
  const { root } = await fixture(t);
  const storage = new FakeDurableStorage();
  const conversation = () => new RecipeConversation({
    actor: "mamma", recipesRoot: root, store: new DurableConversationStore(storage)
  });
  const preview = await send(conversation(), "p", "preview", { plan: addPlan() });
  const [first, repeated] = await Promise.all([
    send(conversation(), "c", "confirm", { token: preview.token }),
    send(conversation(), "c", "confirm", { token: preview.token })
  ]);
  assert.deepEqual(repeated, first);
  await assert.rejects(() => send(conversation(), "c2", "confirm", { token: preview.token }), /conclusa/);
  assert.deepEqual(await send(conversation(), "r", "restart"), { status: "collecting", answers: [] });
  await assert.rejects(() => send(conversation(), "c3", "confirm", { token: preview.token }), /anteprima corrente/);
  assert.deepEqual(await send(conversation(), "c", "confirm", { token: preview.token }), first);
  await assert.rejects(() => send(conversation(), "c", "cancel"), /gia' usato/);
});

test("un errore di persistenza non conferma ne' memorizza l'evento", async (t) => {
  const { root } = await fixture(t);
  const storage = new FakeDurableStorage();
  const conversation = () => new RecipeConversation({
    actor: "mamma", recipesRoot: root, store: new DurableConversationStore(storage)
  });
  const preview = await send(conversation(), "p", "preview", { plan: addPlan() });
  const instance = conversation();
  storage.failNextWrite = true;
  await assert.rejects(() => send(instance, "c", "confirm", { token: preview.token }), /Scrittura non riuscita/);
  const confirmed = await send(instance, "c", "confirm", { token: preview.token });
  assert.equal(confirmed.status, "confirmed");
  assert.deepEqual(await send(conversation(), "c", "confirm", { token: preview.token }), confirmed);
});

test("due conferme diverse concorrenti non producono due risultati", async (t) => {
  const { root } = await fixture(t);
  const storage = new FakeDurableStorage();
  const conversation = () => new RecipeConversation({
    actor: "mamma", recipesRoot: root, store: new DurableConversationStore(storage)
  });
  const preview = await send(conversation(), "p", "preview", { plan: addPlan() });
  const outcomes = await Promise.allSettled([
    send(conversation(), "c1", "confirm", { token: preview.token }),
    send(conversation(), "c2", "confirm", { token: preview.token })
  ]);
  assert.equal(outcomes.filter((outcome) => outcome.status === "fulfilled").length, 1);
  assert.equal(outcomes.filter((outcome) => outcome.status === "rejected").length, 1);
});

test("una modifica del catalogo invalida definitivamente la conferma ripristinata", async (t) => {
  const { root, originalCatalog } = await fixture(t);
  const storage = new FakeDurableStorage();
  const conversation = () => new RecipeConversation({
    actor: "mamma", recipesRoot: root, store: new DurableConversationStore(storage)
  });
  const preview = await send(conversation(), "p", "preview", { plan: addPlan() });
  await writeFile(join(root, "index.json"), `${originalCatalog}\n`);
  await assert.rejects(() => send(conversation(), "c", "confirm", { token: preview.token }), /nuova conferma/);
  await writeFile(join(root, "index.json"), originalCatalog);
  await assert.rejects(() => send(conversation(), "c2", "confirm", { token: preview.token }), /anteprima corrente/);
});

test("uno stato persistente non valido viene segnalato senza essere sovrascritto", async (t) => {
  const { root } = await fixture(t);
  const storage = new FakeDurableStorage();
  const corrupt = { version: 1, actor: "mamma", state: { status: "preview" }, events: [] };
  storage.records.set("conversation:mamma", structuredClone(corrupt));
  const conversation = new RecipeConversation({
    actor: "mamma", recipesRoot: root, store: new DurableConversationStore(storage)
  });
  await assert.rejects(() => send(conversation, "q", "question", { question: "Test?" }), /Stato della conversazione non valido/);
  assert.deepEqual(storage.records.get("conversation:mamma"), corrupt);
});

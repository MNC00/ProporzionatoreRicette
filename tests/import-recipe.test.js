import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { validateImportPlan } from "../.github/skills/valida-ricetta/scripts/validate.mjs";
import { createDeletePlan, prepareRecipePreview, revalidateRecipePreview } from "../scripts/recipe-preview.mjs";

const example = JSON.parse(await readFile(new URL("../recipes/dolci/grandi-lievitati/panettone/panettone.json", import.meta.url), "utf8"));
const catalog = {
  categories: [{
    name: "Dolci",
    children: [{
      name: "Grandi lievitati",
      recipes: [{ id: "panettone", name: "Panettone di casa", file: "dolci/grandi-lievitati/panettone.json" }]
    }]
  }]
};

function makePlan() {
  return {
    categoryPath: ["Dolci", "Torte"],
    file: "dolci/torte/torta-di-prova.json",
    recipe: { ...structuredClone(example), id: "torta-di-prova", name: "Torta di prova", isExample: false }
  };
}

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), "quanto-basta-import-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeFile(join(root, "index.json"), JSON.stringify(catalog));
  return root;
}

async function updateFixture(t) {
  const root = await fixture(t);
  const original = structuredClone(example);
  delete original.steps;
  const text = JSON.stringify(original, null, 2);
  const folder = join(root, "dolci", "grandi-lievitati");
  await mkdir(folder, { recursive: true });
  const path = join(folder, "panettone.json");
  await writeFile(path, text);
  return {
    root, path, text,
    plan: {
      operation: "update",
      originalSha256: createHash("sha256").update(text).digest("hex"),
      changedFields: ["steps"],
      file: "dolci/grandi-lievitati/panettone.json",
      categoryPath: ["Dolci", "Grandi lievitati"],
      recipe: { ...original, steps: ["Procedimento fornito dall'utente."] }
    }
  };
}

test("importa ingredienti senza procedimento e permette di aggiungerlo senza cambiare gli altri dati", async (t) => {
  const root = await fixture(t);
  const ingredientsOnly = makePlan();
  delete ingredientsOnly.recipe.steps;
  await validateImportPlan(ingredientsOnly, root);
  const fixtureUpdate = await updateFixture(t);
  const before = await readFile(join(fixtureUpdate.root, "index.json"), "utf8");
  const result = await validateImportPlan(fixtureUpdate.plan, fixtureUpdate.root);
  assert.equal(result.operation, "update");
  assert.equal(result.originalSha256, fixtureUpdate.plan.originalSha256);
  assert.deepEqual(result.newCategories, []);
  assert.equal(await readFile(fixtureUpdate.path, "utf8"), fixtureUpdate.text);
  assert.equal(await readFile(join(fixtureUpdate.root, "index.json"), "utf8"), before);
});

test("rifiuta modifiche basate su una versione superata, senza elenco campi o con dati persi", async (t) => {
  const { root, path, text, plan } = await updateFixture(t);
  const lostIngredients = structuredClone(plan);
  lostIngredients.recipe.groups[0].ingredients.pop();
  await assert.rejects(() => validateImportPlan(lostIngredients, root), /campi cambiati/);
  const missingFields = structuredClone(plan);
  delete missingFields.changedFields;
  await assert.rejects(() => validateImportPlan(missingFields, root), /changedFields/);
  const noHash = structuredClone(plan);
  delete noHash.originalSha256;
  await assert.rejects(() => validateImportPlan(noHash, root), /impronta originale/);
  await writeFile(path, `${text}\n`);
  await assert.rejects(() => validateImportPlan(plan, root), /impronta originale/);
});

test("una modifica non puo' cambiare identita', categoria o file ne' creare una ricetta", async (t) => {
  const { root, plan } = await updateFixture(t);
  for (const change of [
    (draft) => { draft.recipe.name = "Nome diverso"; },
    (draft) => { draft.categoryPath = ["Dolci", "Torte"]; },
    (draft) => { draft.file = "dolci/torte/panettone.json"; },
    (draft) => { draft.recipe.id = "altra"; draft.file = "dolci/torte/altra.json"; }
  ]) {
    const invalid = structuredClone(plan);
    change(invalid);
    await assert.rejects(() => validateImportPlan(invalid, root), /devono corrispondere/);
  }
  const missingFileRoot = await fixture(t);
  await assert.rejects(() => validateImportPlan(plan, missingFileRoot), /ENOENT/);
});

test("valida senza scrivere e propone soltanto i rami nuovi", async (t) => {
  const root = await fixture(t);
  const plan = makePlan();
  const original = structuredClone(plan);
  const before = await readFile(join(root, "index.json"), "utf8");
  const result = await validateImportPlan(plan, root);
  assert.deepEqual(result.newCategories, [["Dolci", "Torte"]]);
  assert.deepEqual(plan, original);
  assert.equal(await readFile(join(root, "index.json"), "utf8"), before);
  assert.deepEqual(await readdir(root), ["index.json"]);
  plan.categoryPath = ["Dolci", "Grandi lievitati"];
  assert.deepEqual((await validateImportPlan(plan, root)).newCategories, []);
});

test("le impronte cambiano se cambia il piano o il catalogo dopo l'anteprima", async (t) => {
  const root = await fixture(t);
  const plan = makePlan();
  const before = await validateImportPlan(plan, root);
  plan.recipe.groups[0].ingredients[0].quantity += 1;
  const changedPlan = await validateImportPlan(plan, root);
  assert.notEqual(changedPlan.planSha256, before.planSha256);
  assert.equal(changedPlan.catalogSha256, before.catalogSha256);
  await writeFile(join(root, "index.json"), JSON.stringify(catalog, null, 2));
  const changedCatalog = await validateImportPlan(plan, root);
  assert.notEqual(changedCatalog.catalogSha256, before.catalogSha256);
});

test("blocca dosi ignote, q.b., campi non supportati e resa assente", async (t) => {
  const root = await fixture(t);
  const changes = [
    (plan) => { plan.recipe.groups[0].ingredients[0].quantity = null; },
    (plan) => { plan.recipe.groups[0].ingredients[0].quantity = "q.b."; },
    (plan) => { plan.recipe.groups[0].ingredients[0].unit = "q. b."; },
    (plan) => { plan.recipe.groups[0].ingredients[0].quantityText = "un po'"; },
    (plan) => { delete plan.recipe.yield; },
    (plan) => { plan.recipe.yield.plural = ""; },
    (plan) => { plan.recipe.description = {}; },
    (plan) => { plan.recipe.isExample = true; },
    (plan) => { plan.approved = true; }
  ];
  for (const change of changes) {
    const plan = makePlan();
    change(plan);
    await assert.rejects(() => validateImportPlan(plan, root));
  }
});

test("blocca percorsi esterni, URL, nomi riservati e file non corrispondenti all'id", async (t) => {
  const root = await fixture(t);
  for (const file of [
    "../torta-di-prova.json", "/torta-di-prova.json", "C:\\torta-di-prova.json",
    "https://example.com/torta-di-prova.json", "dolci\\torta-di-prova.json",
    "dolci/../torta-di-prova.json", "dolci/%2e%2e/torta-di-prova.json",
    "index.json", "dolci/altra-torta.json", "con/torta-di-prova.json"
  ]) {
    await assert.rejects(() => validateImportPlan({ ...makePlan(), file }, root), /file:/);
  }
});

test("rifiuta duplicati globali anche se il titolo cambia solo accenti o punteggiatura", async (t) => {
  const root = await fixture(t);
  const sameId = makePlan();
  sameId.recipe.id = "panettone";
  sameId.file = "dolci/torte/panettone.json";
  await assert.rejects(() => validateImportPlan(sameId, root), /Identificativo gia'/);
  const sameName = makePlan();
  sameName.recipe.name = "PANETTONE DI CÀSA!";
  await assert.rejects(() => validateImportPlan(sameName, root), /Nome ricetta gia'/);
  const sameFile = makePlan();
  const conflictingCatalog = structuredClone(catalog);
  conflictingCatalog.categories[0].recipes = [
    { id: "altra", name: "Altra ricetta", file: sameFile.file }
  ];
  await writeFile(join(root, "index.json"), JSON.stringify(conflictingCatalog));
  await assert.rejects(() => validateImportPlan(sameFile, root), /Percorso gia'/);
});

test("non sovrascrive un file non registrato e rileva cartelle o cataloghi incoerenti", async (t) => {
  const root = await fixture(t);
  const plan = makePlan();
  await mkdir(join(root, "dolci", "torte"), { recursive: true });
  const destination = join(root, "dolci", "torte", "torta-di-prova.json");
  await writeFile(destination, "contenuto preesistente");
  await assert.rejects(() => validateImportPlan(plan, root), /file destinazione esiste/);
  assert.equal(await readFile(destination, "utf8"), "contenuto preesistente");
  const badCategory = makePlan();
  badCategory.file = "dolci/nuove/torta-di-prova.json";
  badCategory.categoryPath = ["DOLCI", "Nuove"];
  await assert.rejects(() => validateImportPlan(badCategory, root), /Riusa esattamente/);
  await writeFile(join(root, "index.json"), '{"categories":{}}');
  await assert.rejects(() => validateImportPlan(plan, root), /devono essere liste/);
});

test("il comando usa il repository corretto da altre cartelle e segnala gli errori con codice non zero", async (t) => {
  const root = await fixture(t);
  const script = fileURLToPath(new URL("../.github/skills/valida-ricetta/scripts/validate.mjs", import.meta.url));
  const planPath = join(root, "piano.json");
  await writeFile(planPath, JSON.stringify(makePlan()));
  const valid = spawnSync(process.execPath, [script, planPath], { cwd: root, encoding: "utf8" });
  assert.equal(valid.status, 0, valid.stderr);
  assert.equal(JSON.parse(valid.stdout).file, makePlan().file);
  const invalid = spawnSync(process.execPath, [script], { cwd: root, encoding: "utf8" });
  assert.equal(invalid.status, 1);
  assert.match(invalid.stderr, /Uso: node validate.mjs/);
  await writeFile(planPath, "{");
  const brokenJSON = spawnSync(process.execPath, [script, planPath], { cwd: root, encoding: "utf8" });
  assert.equal(brokenJSON.status, 1);
  assert.match(brokenJSON.stderr, /Validazione fallita:/);
});

test("anteprime di aggiunta e modifica rilevano modifiche al piano o al catalogo", async (t) => {
  const root = await fixture(t);
  const plan = makePlan();
  const preview = await prepareRecipePreview(plan, root);
  assert.equal(preview.operation, "add");
  assert.equal(preview.before, null);
  assert.deepEqual(preview.after, plan.recipe);
  await revalidateRecipePreview(plan, preview.fingerprint, root);
  const changed = structuredClone(plan);
  changed.recipe.groups[0].ingredients[0].quantity += 1;
  await assert.rejects(() => revalidateRecipePreview(changed, preview.fingerprint, root), /nuova conferma/);
  await writeFile(join(root, "index.json"), JSON.stringify(catalog, null, 2));
  await assert.rejects(() => revalidateRecipePreview(plan, preview.fingerprint, root), /nuova conferma/);

  const update = await updateFixture(t);
  const updatePreview = await prepareRecipePreview(update.plan, update.root);
  assert.equal(updatePreview.operation, "update");
  assert.equal(updatePreview.before.steps, undefined);
  assert.deepEqual(updatePreview.after.steps, ["Procedimento fornito dall'utente."]);
  await revalidateRecipePreview(update.plan, updatePreview.fingerprint, update.root);
  await writeFile(update.path, `${update.text}\n`);
  await assert.rejects(() => revalidateRecipePreview(update.plan, updatePreview.fingerprint, update.root), /impronta originale/);
});

test("l'anteprima di eliminazione conserva i dati e rifiuta modifiche successive", async (t) => {
  const { root, path, text } = await updateFixture(t);
  const beforeCatalog = await readFile(join(root, "index.json"), "utf8");
  const plan = await createDeletePlan("panettone", root);
  const preview = await prepareRecipePreview(plan, root);
  assert.equal(preview.operation, "delete");
  assert.equal(preview.before.id, "panettone");
  assert.equal(preview.after, null);
  assert.deepEqual(plan.categoryPath, ["Dolci", "Grandi lievitati"]);
  await revalidateRecipePreview(plan, preview.fingerprint, root);
  assert.equal(await readFile(path, "utf8"), text);
  assert.equal(await readFile(join(root, "index.json"), "utf8"), beforeCatalog);
  await writeFile(path, `${text}\n`);
  await assert.rejects(() => revalidateRecipePreview(plan, preview.fingerprint, root), /impronte/);
  await writeFile(path, text);
  await writeFile(join(root, "index.json"), JSON.stringify(catalog, null, 2));
  await assert.rejects(() => revalidateRecipePreview(plan, preview.fingerprint, root), /impronte/);
});

test("l'eliminazione rifiuta riferimenti ambigui e identita' incoerenti", async (t) => {
  const { root, path } = await updateFixture(t);
  await assert.rejects(() => createDeletePlan("../panettone", root), /identificativo non valido/);
  await assert.rejects(() => createDeletePlan("inesistente", root), /assente o non univoco/);
  const duplicate = structuredClone(catalog);
  duplicate.categories[0].recipes = [
    { id: "altra", name: "Altra", file: "dolci/grandi-lievitati/panettone.json" }
  ];
  await writeFile(join(root, "index.json"), JSON.stringify(duplicate));
  await assert.rejects(() => createDeletePlan("panettone", root), /condiviso/);
  await writeFile(join(root, "index.json"), JSON.stringify(catalog));
  const mismatched = structuredClone(example);
  mismatched.name = "Altra ricetta";
  await writeFile(path, JSON.stringify(mismatched));
  await assert.rejects(() => createDeletePlan("panettone", root), /identita'/);
});

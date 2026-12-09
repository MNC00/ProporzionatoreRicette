import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { calculateFactor, flattenCatalog, formatNumber, validateRecipe } from "../src/recipe.js";

const load = async (path) => JSON.parse(await readFile(new URL(path, import.meta.url), "utf8"));
const recipe = await load("../recipes/dolci/grandi-lievitati/panettone/panettone.json");

test("riproporziona insieme numero e peso senza arrotondare i calcoli", () => {
  assert.equal(calculateFactor(recipe.yield, 1, 1000), 1);
  assert.equal(calculateFactor(recipe.yield, 2, 750), 1.5);
  assert.equal(calculateFactor(recipe.yield, 0.5, 500), 0.25);
  assert.equal(calculateFactor({ quantity: 4 }, 6), 1.5);
  assert.ok(Math.abs(calculateFactor(recipe.yield, 3, 333) - 0.999) < 1e-12);
});

test("rifiuta valori vuoti, non finiti, negativi o fuori dai limiti", () => {
  for (const value of [NaN, Infinity, -1, 0, 0.09, 1001]) {
    assert.throws(() => calculateFactor(recipe.yield, value, 1000));
  }
  for (const value of [NaN, Infinity, -1, 0, 0.5, 100001]) {
    assert.throws(() => calculateFactor(recipe.yield, 1, value));
  }
  assert.equal(calculateFactor(recipe.yield, 0.1, 1), 0.0001);
  assert.equal(calculateFactor(recipe.yield, 1000, 100000), 100000);
});

test("formatta in italiano e non azzera le piccole quantità", () => {
  assert.equal(formatNumber(1.5), "1,5");
  assert.equal(formatNumber(1000), "1.000");
  assert.equal(formatNumber(0.125), "0,13");
  assert.equal(formatNumber(0.0002), "0,0002");
  assert.throws(() => formatNumber(NaN));
});

test("il catalogo ad albero conserva il percorso anche con ricette a livelli diversi", () => {
  assert.deepEqual(flattenCatalog([{ name: "Dolci", recipes: [{ id: "a" }], children: [{ name: "Torte", recipes: [{ id: "b" }] }] }]), [
    { id: "a", path: ["Dolci"] },
    { id: "b", path: ["Dolci", "Torte"] }
  ]);
});

test("i grandi lievitati sono organizzati per tipo e mantengono i titoli delle ricette", async () => {
  const index = await load("../recipes/index.json");
  const dolci = index.categories.find(({ name }) => name === "Dolci");
  const grandiLievitati = dolci.children.find(({ name }) => name === "Grandi lievitati");
  const panettone = grandiLievitati.children.find(({ name }) => name === "Panettone");
  const veneziana = grandiLievitati.children.find(({ name }) => name === "Veneziana");
  assert.deepEqual(panettone.recipes.map(({ id, name }) => [id, name]), [
    ["panettone", "Panettone di casa"],
    ["panettone-magnus-panis", "Magnus Panis"]
  ]);
  assert.deepEqual(veneziana.recipes.map(({ id, name }) => [id, name]), [
    ["veneziana-sierra", "Sierra"]
  ]);
});

test("tutte le ricette del catalogo sono leggibili e valide con identificativi unici", async () => {
  const index = await load("../recipes/index.json");
  const entries = flattenCatalog(index.categories);
  assert.ok(entries.length > 0);
  assert.equal(new Set(entries.map(({ id }) => id)).size, entries.length);
  for (const entry of entries) {
    const data = await load(`../recipes/${entry.file}`);
    assert.equal(validateRecipe(data).id, entry.id);
  }
});

test("l'esempio contiene esattamente il peso di impasto dichiarato", () => {
  const total = recipe.groups.flatMap((group) => group.ingredients).reduce((sum, item) => sum + item.quantity, 0);
  assert.equal(total, recipe.yield.quantity * recipe.yield.gramsPerUnit);
  assert.equal(recipe.isExample, true);
});

test("segnala ingredienti e rese non validi invece di mostrare dosi errate", () => {
  const invalidIngredient = structuredClone(recipe);
  invalidIngredient.groups[0].ingredients[0].quantity = "200";
  assert.throws(() => validateRecipe(invalidIngredient));
  const invalidYield = structuredClone(recipe);
  invalidYield.yield.gramsPerUnit = 0;
  assert.throws(() => validateRecipe(invalidYield));
  assert.throws(() => validateRecipe({ ...recipe, groups: [] }));
});

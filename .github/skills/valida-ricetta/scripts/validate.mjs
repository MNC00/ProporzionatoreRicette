import { createHash } from "node:crypto";
import { lstat, readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";
import { flattenCatalog, validateRecipe } from "../../../../src/recipe.js";

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..");
const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const filePattern = /^(?:[a-z0-9]+(?:-[a-z0-9]+)*\/)+[a-z0-9]+(?:-[a-z0-9]+)*\.json$/;
export const hash = (value) => createHash("sha256").update(value).digest("hex");
const isText = (value) => typeof value === "string" && value.trim().length > 0;
const normalizedName = (value) => value.normalize("NFD").replace(/\p{M}/gu, "")
  .toLocaleLowerCase("it").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
export const isRecipePath = (value) => typeof value === "string" && filePattern.test(value)
  && !value.split("/").some((part) => /^(?:con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/.test(part));

function assertObject(value, label, keys) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(`${label}: deve essere un oggetto.`);
  }
  const unexpected = Object.keys(value).filter((key) => !keys.includes(key));
  if (unexpected.length) throw new Error(`${label}: campi non supportati: ${unexpected.join(", ")}.`);
}

function validateImportedRecipe(recipe, updating = false) {
  assertObject(recipe, "recipe", ["id", "name", "description", "isExample", "yield", "groups", "steps", "note"]);
  validateRecipe(recipe);
  if (!isText(recipe.id) || !slugPattern.test(recipe.id)) {
    throw new Error("recipe.id: usa uno slug ASCII minuscolo con trattini.");
  }
  if ((!updating && recipe.isExample !== false) || (updating && typeof recipe.isExample !== "boolean")) {
    throw new Error("recipe.isExample: deve essere false per una nuova ricetta, booleano per una modifica.");
  }
  for (const key of ["description", "note"]) {
    if (recipe[key] !== undefined && typeof recipe[key] !== "string") {
      throw new Error(`recipe.${key}: deve essere un testo.`);
    }
  }
  assertObject(recipe.yield, "recipe.yield", ["quantity", "singular", "plural", "gramsPerUnit"]);
  if (!isText(recipe.yield.singular) || !isText(recipe.yield.plural)) {
    throw new Error("recipe.yield: specifica singolare e plurale della resa.");
  }
  for (const group of recipe.groups) {
    assertObject(group, "group", ["name", "description", "ingredients"]);
    if (!isText(group.name) || (group.description !== undefined && typeof group.description !== "string")) {
      throw new Error("group: nome o descrizione non validi.");
    }
    for (const item of group.ingredients) {
      assertObject(item, "ingredient", ["name", "quantity", "unit"]);
      if (!isText(item.name) || ["qb", "quantobasta"].includes(item.unit.toLowerCase().replace(/[\s.]/g, ""))) {
        throw new Error("ingredient: nome vuoto o dose q.b. non rappresentabile.");
      }
    }
  }
  if (recipe.steps?.some((step) => !isText(step))) {
    throw new Error("recipe.steps: i passaggi non possono essere vuoti.");
  }
}

export function validateCategories(categories) {
  if (!Array.isArray(categories)) throw new Error("Catalogo: categories e children devono essere liste.");
  const names = new Set();
  for (const category of categories) {
    assertObject(category, "Categoria", ["name", "recipes", "children"]);
    if (!isText(category.name)) throw new Error("Catalogo: categoria senza nome.");
    const key = normalizedName(category.name);
    if (names.has(key)) throw new Error(`Catalogo: categoria duplicata: ${category.name}.`);
    names.add(key);
    if (category.recipes !== undefined) {
      if (!Array.isArray(category.recipes)) throw new Error("Catalogo: recipes deve essere una lista.");
      for (const entry of category.recipes) {
        assertObject(entry, "Riferimento ricetta", ["id", "name", "file"]);
        if (!isText(entry.id) || !slugPattern.test(entry.id)
          || !isText(entry.name) || !isRecipePath(entry.file)) {
          throw new Error("Catalogo: riferimento ricetta non valido.");
        }
      }
    }
    if (category.children !== undefined) validateCategories(category.children);
  }
}

export async function checkDestination(recipesRoot, file, updating) {
  let path = recipesRoot;
  const segments = file.split("/");
  for (let index = 0; index < segments.length; index += 1) {
    path = join(path, segments[index]);
    let stats;
    try {
      stats = await lstat(path);
    } catch (error) {
      if (error.code === "ENOENT" && !updating) return;
      throw error;
    }
    if (stats.isSymbolicLink()) throw new Error(`Destinazione con collegamento simbolico non consentita: ${file}.`);
    if (index === segments.length - 1) {
      if (!updating) throw new Error(`Il file destinazione esiste gia': ${file}.`);
      if (!stats.isFile()) throw new Error(`La destinazione non e' un file: ${file}.`);
      return;
    }
    if (!stats.isDirectory()) throw new Error(`Un segmento della destinazione non e' una cartella: ${file}.`);
  }
}

export async function validateImportPlan(plan, recipesRoot = join(repositoryRoot, "recipes")) {
  assertObject(plan, "Piano", ["recipe", "categoryPath", "file", "operation", "originalSha256", "changedFields"]);
  const updating = plan.operation === "update";
  if (plan.operation !== undefined && !["add", "update"].includes(plan.operation)) {
    throw new Error("operation: usa add oppure update.");
  }
  if (!updating && (plan.originalSha256 !== undefined || plan.changedFields !== undefined)) {
    throw new Error("Le informazioni di modifica sono ammesse solo con operation: update.");
  }
  validateImportedRecipe(plan.recipe, updating);
  if (!Array.isArray(plan.categoryPath) || plan.categoryPath.length === 0
    || plan.categoryPath.some((name) => !isText(name) || name !== name.trim())) {
    throw new Error("categoryPath: specifica almeno una categoria senza spazi esterni.");
  }
  if (!isRecipePath(plan.file)
    || plan.file.split("/").at(-1) !== `${plan.recipe.id}.json`
    || plan.file === "index.json") {
    throw new Error("file: serve un percorso relativo sotto una categoria, terminante con <id>.json.");
  }

  const catalogText = await readFile(join(recipesRoot, "index.json"), "utf8");
  const catalog = JSON.parse(catalogText);
  assertObject(catalog, "Catalogo", ["categories"]);
  validateCategories(catalog.categories);
  const entries = flattenCatalog(catalog.categories);
  const ids = new Set();
  const files = new Set();
  for (const entry of entries) {
    if (ids.has(entry.id) || files.has(entry.file.toLowerCase())) {
      throw new Error("Catalogo: identificativi o percorsi duplicati.");
    }
    ids.add(entry.id);
    files.add(entry.file.toLowerCase());
  }
  const target = updating ? entries.find((entry) => entry.id === plan.recipe.id) : undefined;
  if (updating && (!target || target.file !== plan.file || target.name !== plan.recipe.name
    || !isDeepStrictEqual(target.path, plan.categoryPath))) {
    throw new Error("Modifica: id, nome, percorso e categoria devono corrispondere alla ricetta esistente.");
  }
  if (!updating && ids.has(plan.recipe.id)) throw new Error(`Identificativo gia' presente: ${plan.recipe.id}.`);
  if (!updating && files.has(plan.file.toLowerCase())) throw new Error(`Percorso gia' presente nel catalogo: ${plan.file}.`);
  if (!updating && entries.some((entry) => normalizedName(entry.name) === normalizedName(plan.recipe.name))) {
    throw new Error(`Nome ricetta gia' presente: ${plan.recipe.name}. Conferma una variante con un nome distinto.`);
  }
  await checkDestination(recipesRoot, plan.file, updating);
  let originalSha256;
  if (updating) {
    const originalText = await readFile(join(recipesRoot, ...plan.file.split("/")), "utf8");
    originalSha256 = hash(originalText);
    if (plan.originalSha256 !== originalSha256) {
      throw new Error("Modifica: impronta originale assente o non corrispondente; rileggi la ricetta e richiedi conferma.");
    }
    const original = JSON.parse(originalText);
    const allowed = ["description", "yield", "groups", "steps", "note"];
    if (!Array.isArray(plan.changedFields) || !plan.changedFields.length
      || new Set(plan.changedFields).size !== plan.changedFields.length
      || plan.changedFields.some((field) => !allowed.includes(field))) {
      throw new Error("changedFields: elenca i soli campi modificati tra description, yield, groups, steps e note.");
    }
    const actualChanges = [...new Set([...Object.keys(original), ...Object.keys(plan.recipe)])]
      .filter((key) => !isDeepStrictEqual(original[key], plan.recipe[key]));
    if (!isDeepStrictEqual([...actualChanges].sort(), [...plan.changedFields].sort())) {
      throw new Error("Modifica: i campi cambiati non corrispondono a changedFields; conserva tutti gli altri dati.");
    }
  }

  const newCategories = [];
  let siblings = catalog.categories;
  for (let index = 0; index < plan.categoryPath.length; index += 1) {
    const name = plan.categoryPath[index];
    const category = siblings.find((item) => normalizedName(item.name) === normalizedName(name));
    if (category && category.name !== name) {
      throw new Error(`Riusa esattamente il nome della categoria esistente: ${category.name}.`);
    }
    if (!category) newCategories.push(plan.categoryPath.slice(0, index + 1));
    siblings = category?.children ?? [];
  }

  return {
    operation: updating ? "update" : "add",
    file: plan.file,
    categoryPath: plan.categoryPath,
    newCategories,
    planSha256: hash(JSON.stringify(plan)),
    catalogSha256: hash(catalogText),
    ...(updating ? { originalSha256 } : {})
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    if (process.argv.length !== 3) throw new Error("Uso: node validate.mjs <piano.json>");
    const plan = JSON.parse(await readFile(resolve(process.argv[2]), "utf8"));
    console.log(JSON.stringify(await validateImportPlan(plan), null, 2));
  } catch (error) {
    console.error(`Validazione fallita: ${error.message}`);
    process.exitCode = 1;
  }
}

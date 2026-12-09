import { lstat, readFile } from "node:fs/promises";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { flattenCatalog } from "../src/recipe.js";
import {
  checkDestination, hash, isRecipePath, validateCategories, validateImportPlan
} from "../.github/skills/valida-ricetta/scripts/validate.mjs";

async function readCatalog(recipesRoot) {
  const path = join(recipesRoot, "index.json");
  const stats = await lstat(path);
  if (!stats.isFile() || stats.isSymbolicLink()) {
    throw new Error("Catalogo: serve un file regolare, non un collegamento simbolico.");
  }
  const bytes = await readFile(path);
  const catalog = JSON.parse(bytes.toString("utf8"));
  if (!catalog || typeof catalog !== "object" || Array.isArray(catalog)
    || Object.keys(catalog).some((key) => key !== "categories")) {
    throw new Error("Catalogo non valido.");
  }
  validateCategories(catalog.categories);
  return { catalog, sha256: hash(bytes) };
}

async function readDeleteTarget(id, recipesRoot) {
  if (typeof id !== "string" || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)) {
    throw new Error("Eliminazione: identificativo non valido.");
  }
  const { catalog, sha256: catalogSha256 } = await readCatalog(recipesRoot);
  const entries = flattenCatalog(catalog.categories);
  const matches = entries.filter((entry) => entry.id === id);
  if (matches.length !== 1) throw new Error("Eliminazione: identificativo assente o non univoco.");
  const target = matches[0];
  if (!isRecipePath(target.file) || target.file.split("/").at(-1) !== `${id}.json`
    || entries.filter((entry) => entry.file.toLowerCase() === target.file.toLowerCase()).length !== 1) {
    throw new Error("Eliminazione: percorso non valido o condiviso.");
  }
  await checkDestination(recipesRoot, target.file, true);
  const bytes = await readFile(join(recipesRoot, ...target.file.split("/")));
  const recipe = JSON.parse(bytes.toString("utf8"));
  if (!recipe || recipe.id !== target.id || recipe.name !== target.name) {
    throw new Error("Eliminazione: identita' della ricetta non corrispondente al catalogo.");
  }
  if ((await readCatalog(recipesRoot)).sha256 !== catalogSha256) {
    throw new Error("Il catalogo e' cambiato durante la preparazione.");
  }
  return {
    plan: {
      operation: "delete",
      id,
      name: target.name,
      categoryPath: target.path,
      file: target.file,
      originalSha256: hash(bytes),
      catalogSha256
    },
    recipe
  };
}

export async function createDeletePlan(id, recipesRoot) {
  return (await readDeleteTarget(id, recipesRoot)).plan;
}

export async function prepareRecipePreview(plan, recipesRoot) {
  if (!plan || typeof plan !== "object" || Array.isArray(plan)) {
    throw new Error("Piano non valido.");
  }
  plan = structuredClone(plan);
  if (plan.operation === "delete") {
    const target = await readDeleteTarget(plan.id, recipesRoot);
    if (!isDeepStrictEqual(target.plan, plan)) {
      throw new Error("Eliminazione: piano o impronte non corrispondenti allo stato attuale.");
    }
    return {
      operation: "delete",
      plan: structuredClone(plan),
      before: target.recipe,
      after: null,
      fingerprint: hash(JSON.stringify(plan))
    };
  }

  const checked = await validateImportPlan(plan, recipesRoot);
  let before = null;
  if (checked.operation === "update") {
    const bytes = await readFile(join(recipesRoot, ...plan.file.split("/")));
    if (hash(bytes) !== checked.originalSha256) {
      throw new Error("Modifica: la ricetta e' cambiata durante la preparazione.");
    }
    before = JSON.parse(bytes.toString("utf8"));
  }
  const currentCatalog = await readCatalog(recipesRoot);
  if (currentCatalog.sha256 !== checked.catalogSha256) {
    throw new Error("Il catalogo e' cambiato durante la preparazione.");
  }
  const snapshot = {
    operation: checked.operation,
    plan: structuredClone(plan),
    before,
    after: structuredClone(plan.recipe),
    catalogSha256: checked.catalogSha256,
    ...(checked.originalSha256 ? { originalSha256: checked.originalSha256 } : {})
  };
  return { ...snapshot, fingerprint: hash(JSON.stringify(snapshot)) };
}

export async function revalidateRecipePreview(plan, fingerprint, recipesRoot) {
  if (typeof fingerprint !== "string" || !/^[0-9a-f]{64}$/.test(fingerprint)) {
    throw new Error("Impronta dell'anteprima mancante o non valida.");
  }
  const preview = await prepareRecipePreview(plan, recipesRoot);
  if (preview.fingerprint !== fingerprint) {
    throw new Error("Anteprima cambiata: occorre una nuova conferma.");
  }
  return preview;
}

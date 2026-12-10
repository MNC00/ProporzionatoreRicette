import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { hash } from "../.github/skills/valida-ricetta/scripts/validate.mjs";
import { revalidateRecipePreview } from "./recipe-preview.mjs";

export async function createRecipeChanges(plan, fingerprint, recipesRoot) {
  const preview = await revalidateRecipePreview(plan, fingerprint, recipesRoot);
  plan = preview.plan;
  const catalogBytes = await readFile(join(recipesRoot, "index.json"));
  const catalogHash = hash(catalogBytes);
  const expectedCatalogHash = preview.catalogSha256 ?? preview.plan.catalogSha256;
  if (catalogHash !== expectedCatalogHash) {
    throw new Error("Il catalogo e' cambiato: occorre una nuova conferma.");
  }

  const changes = [];
  if (preview.operation !== "update") {
    const catalog = JSON.parse(catalogBytes.toString("utf8"));
    let siblings = catalog.categories;
    let category;
    for (const [index, name] of plan.categoryPath.entries()) {
      category = siblings.find((item) => item.name === name);
      if (!category) {
        if (preview.operation !== "add") throw new Error("Categoria della ricetta non trovata.");
        category = { name };
        siblings.push(category);
      }
      if (index < plan.categoryPath.length - 1) {
        category.children ??= [];
        siblings = category.children;
      }
    }

    if (preview.operation === "add") {
      category.recipes ??= [];
      category.recipes.push({ id: plan.recipe.id, name: plan.recipe.name, file: plan.file });
    } else {
      const entries = category.recipes ?? [];
      const index = entries.findIndex((entry) => entry.id === plan.id && entry.file === plan.file);
      if (index < 0) throw new Error("Riferimento della ricetta non trovato.");
      entries.splice(index, 1);
    }
    changes.push({
      file: "index.json",
      expectedSha256: catalogHash,
      content: `${JSON.stringify(catalog, null, 2)}\n`
    });
  }

  changes.push({
    file: plan.file,
    expectedSha256: preview.operation === "add" ? null : preview.originalSha256 ?? plan.originalSha256,
    content: preview.operation === "delete" ? null : `${JSON.stringify(plan.recipe, null, 2)}\n`
  });
  return { operation: preview.operation, fingerprint: preview.fingerprint, catalogSha256: catalogHash, changes };
}
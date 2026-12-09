const numberFormat = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 2, useGrouping: "always" });
const smallNumberFormat = new Intl.NumberFormat("it-IT", { maximumSignificantDigits: 3 });

export function formatNumber(value) {
  if (!Number.isFinite(value)) throw new Error("Il valore da mostrare non è un numero finito.");
  return value !== 0 && Math.abs(value) < 0.01
    ? smallNumberFormat.format(value)
    : numberFormat.format(value);
}

export function calculateFactor(recipeYield, quantity, gramsPerUnit) {
  if (!Number.isFinite(quantity) || quantity < 0.1 || quantity > 1000) {
    throw new Error("Inserisci una quantità tra 0,1 e 1.000.");
  }
  if (recipeYield.gramsPerUnit !== undefined) {
    if (!Number.isFinite(gramsPerUnit) || gramsPerUnit < 1 || gramsPerUnit > 100000) {
      throw new Error("Inserisci un peso per pezzo tra 1 e 100.000 grammi.");
    }
    return (quantity / recipeYield.quantity) * (gramsPerUnit / recipeYield.gramsPerUnit);
  }
  return quantity / recipeYield.quantity;
}

export function flattenCatalog(categories, parents = []) {
  return categories.flatMap((category) => {
    const path = [...parents, category.name];
    return [
      ...(category.recipes ?? []).map((recipe) => ({ ...recipe, path })),
      ...flattenCatalog(category.children ?? [], path)
    ];
  });
}

function isPositive(value) {
  return Number.isFinite(value) && value > 0;
}

export function validateRecipe(recipe) {
  if (!recipe || typeof recipe.name !== "string" || !recipe.name.trim()
    || !recipe.yield || !isPositive(recipe.yield.quantity)
    || recipe.yield.quantity < 0.1 || recipe.yield.quantity > 1000
    || typeof recipe.yield.singular !== "string" || typeof recipe.yield.plural !== "string"
    || (recipe.yield.gramsPerUnit !== undefined
      && (!isPositive(recipe.yield.gramsPerUnit) || recipe.yield.gramsPerUnit < 1 || recipe.yield.gramsPerUnit > 100000))
    || !Array.isArray(recipe.groups) || recipe.groups.length === 0) {
    throw new Error("La ricetta non contiene un nome, una resa o gruppi di ingredienti validi.");
  }
  for (const group of recipe.groups) {
    if (typeof group.name !== "string" || !Array.isArray(group.ingredients) || group.ingredients.length === 0
      || group.ingredients.some((item) => typeof item.name !== "string" || !isPositive(item.quantity) || typeof item.unit !== "string")) {
      throw new Error("Uno dei gruppi della ricetta contiene ingredienti non validi.");
    }
  }
  if (recipe.steps !== undefined && (!Array.isArray(recipe.steps) || recipe.steps.some((step) => typeof step !== "string"))) {
    throw new Error("I passaggi della ricetta devono essere una lista di testi.");
  }
  return recipe;
}

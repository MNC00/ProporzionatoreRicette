function recipeText(recipe) {
  if (!recipe.yield || !Array.isArray(recipe.groups)) return JSON.stringify(recipe, null, 2);
  const lines = [
    `Nome: ${recipe.name}`,
    `Resa: ${String(recipe.yield.quantity).replace(".", ",")} ${recipe.yield.quantity === 1 ? recipe.yield.singular : recipe.yield.plural}`
  ];
  if (recipe.isExample !== undefined) lines.push(`Ricetta di esempio: ${recipe.isExample ? "si" : "no"}`);
  if (recipe.yield.gramsPerUnit !== undefined) {
    lines.push(`Peso impasto per pezzo: ${recipe.yield.gramsPerUnit} g`);
  }
  if (recipe.description !== undefined) lines.push(`Descrizione: ${recipe.description}`);
  for (const group of recipe.groups) {
    lines.push(`\n${group.name}:`);
    if (group.description !== undefined) lines.push(group.description);
    for (const item of group.ingredients) {
      lines.push(`- ${[String(item.quantity).replace(".", ","), item.unit, item.name].filter(Boolean).join(" ")}`);
    }
  }
  lines.push("\nProcedimento:");
  if (recipe.steps?.length) recipe.steps.forEach((step, index) => lines.push(`${index + 1}. ${step}`));
  else lines.push(recipe.steps === undefined ? "Non ancora disponibile." : "Nessun passaggio.");
  if (recipe.note !== undefined) lines.push(`\nNote: ${recipe.note}`);
  const knownFields = ["id", "name", "yield", "isExample", "description", "groups", "steps", "note"];
  const otherFields = Object.fromEntries(Object.entries(recipe).filter(([key]) => !knownFields.includes(key)));
  if (Object.keys(otherFields).length) lines.push(`\nAltri dati: ${JSON.stringify(otherFields)}`);
  return lines.join("\n");
}

export function formatRecipePreview(preview) {
  const labels = { add: "Aggiunta", update: "Modifica", delete: "Eliminazione" };
  const plan = preview.plan;
  const lines = [
    `Anteprima: ${labels[preview.operation]}`,
    `ID: ${plan.id ?? plan.recipe.id}`,
    `Categoria: ${plan.categoryPath.join(" > ")}`,
    `File: ${plan.file}`
  ];
  if (preview.before) lines.push(`\nPrima:\n${recipeText(preview.before)}`);
  if (preview.after) lines.push(`\nDopo:\n${recipeText(preview.after)}`);
  if (preview.operation === "delete") {
    lines.push(`\nDati completi da eliminare:\n${JSON.stringify(preview.before, null, 2)}`);
    lines.push("\nLa categoria sara' conservata.");
  }
  lines.push("\nConferma questa anteprima oppure annulla.");
  return lines.join("\n");
}
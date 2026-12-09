import { calculateFactor, flattenCatalog, formatNumber, validateRecipe } from "./recipe.js";

const $ = (id) => document.getElementById(id);
let catalog = [];
let currentRecipe;
let selectionVersion = 0;
let ingredientAmounts = [];
const quantityInput = $("target-quantity");
const weightInput = $("target-weight");

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

async function loadJSON(path) {
  const response = await fetch(new URL(path, document.baseURI));
  if (!response.ok) throw new Error(`Impossibile caricare ${path} (HTTP ${response.status}).`);
  return response.json();
}

function showError(error) {
  console.error(error);
  $("app-status").textContent = `Non riesco ad aprire il ricettario. ${error.message} Ricarica la pagina per riprovare.`;
  $("app-status").hidden = false;
  $("recipe").hidden = true;
}

function renderTree(categories, parent, path = [], query = "") {
  for (const category of categories) {
    const categoryPath = [...path, category.name];
    const matches = catalog.filter((entry) => categoryPath.every((part, index) => entry.path[index] === part)
      && `${entry.name} ${entry.path.join(" ")}`.toLocaleLowerCase("it").includes(query));
    if (!matches.length) continue;
    const details = element("details", path.length ? "tree-branch" : "tree-category");
    details.open = true;
    const summary = element("summary");
    summary.append(element("span", "tree-arrow", "›"), element("span", "", category.name));
    if (!path.length) summary.append(element("span", "recipe-count", String(matches.length)));
    details.append(summary);
    for (const entry of category.recipes ?? []) {
      if (!matches.some((match) => match.id === entry.id)) continue;
      const link = element("a", "recipe-link", entry.name);
      link.href = `#${encodeURIComponent(entry.id)}`;
      link.dataset.recipeId = entry.id;
      if (currentRecipe?.id === entry.id) link.setAttribute("aria-current", "page");
      details.append(link);
    }
    renderTree(category.children ?? [], details, categoryPath, query);
    parent.append(details);
  }
}

let categories = [];
function updateTree() {
  $("recipe-tree").replaceChildren();
  const query = $("recipe-search").value.trim().toLocaleLowerCase("it");
  renderTree(categories, $("recipe-tree"), [], query);
  $("search-empty").hidden = $("recipe-tree").childElementCount > 0;
}

function renderIngredients(recipe) {
  ingredientAmounts = [];
  $("ingredient-groups").replaceChildren();
  recipe.groups.forEach((group, groupIndex) => {
    const card = element("section", "ingredient-card");
    const header = element("div", "ingredient-card-header");
    const title = element("div");
    title.append(element("h4", "", group.name));
    if (group.description) title.append(element("p", "", group.description));
    header.append(title, element("span", "group-index", String(groupIndex + 1).padStart(2, "0")));
    card.append(header);
    const list = element("ul", "ingredient-list");
    for (const ingredient of group.ingredients) {
      const row = element("li");
      const label = element("label", "ingredient-row");
      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      const amount = element("span", "ingredient-amount");
      label.append(checkbox, element("span", "ingredient-name", ingredient.name), amount);
      row.append(label);
      list.append(row);
      ingredientAmounts.push({ ingredient, amount });
    }
    card.append(list);
    $("ingredient-groups").append(card);
  });
}

function updateCalculation() {
  if (!currentRecipe) return;
  let factor;
  try {
    factor = calculateFactor(currentRecipe.yield, quantityInput.valueAsNumber, weightInput.valueAsNumber);
  } catch (error) {
    $("input-error").textContent = error.message;
    $("input-error").hidden = false;
    quantityInput.setAttribute("aria-invalid", String(!quantityInput.validity.valid || !Number.isFinite(quantityInput.valueAsNumber)));
    weightInput.setAttribute("aria-invalid", String(!weightInput.validity.valid || !Number.isFinite(weightInput.valueAsNumber)));
    $("scale-factor").textContent = "—";
    $("calculation-summary").textContent = "Correggi i valori per ricalcolare gli ingredienti.";
    ingredientAmounts.forEach(({ amount }) => { amount.textContent = "—"; });
    $("print").disabled = true;
    return;
  }
  $("input-error").hidden = true;
  quantityInput.removeAttribute("aria-invalid");
  weightInput.removeAttribute("aria-invalid");
  $("print").disabled = false;
  $("scale-factor").textContent = `× ${formatNumber(factor)}`;
  for (const { ingredient, amount } of ingredientAmounts) {
    amount.textContent = `${formatNumber(ingredient.quantity * factor)} ${ingredient.unit}`.trim();
  }
  const quantity = quantityInput.valueAsNumber;
  const unit = quantity === 1 ? currentRecipe.yield.singular : currentRecipe.yield.plural;
  $("quantity-unit").textContent = unit;
  const weightText = currentRecipe.yield.gramsPerUnit === undefined
    ? "" : ` da ${formatNumber(weightInput.valueAsNumber)} g · ${formatNumber(quantity * weightInput.valueAsNumber)} g di impasto totale`;
  $("calculation-summary").textContent = `Dosi per ${formatNumber(quantity)} ${unit}${weightText}.`;
}

function resetQuantities() {
  quantityInput.value = currentRecipe.yield.quantity;
  weightInput.value = currentRecipe.yield.gramsPerUnit ?? 1000;
  updateCalculation();
}

function renderRecipe(recipe, entry) {
  currentRecipe = recipe;
  document.title = `${recipe.name} — Quanto basta`;
  $("recipe-title").textContent = recipe.name;
  $("recipe-description").textContent = recipe.description ?? "";
  $("recipe-breadcrumb").textContent = entry.path.join("  /  ");
  $("example-badge").hidden = !recipe.isExample;
  const baseUnit = recipe.yield.quantity === 1 ? recipe.yield.singular : recipe.yield.plural;
  $("recipe-yield").textContent = `Ricetta base: ${formatNumber(recipe.yield.quantity)} ${baseUnit}${recipe.yield.gramsPerUnit === undefined ? "" : ` da ${formatNumber(recipe.yield.gramsPerUnit)} g`}`;
  $("recipe-group-count").textContent = `${recipe.groups.length} ${recipe.groups.length === 1 ? "fase" : "fasi"} di preparazione`;
  $("weight-field").hidden = recipe.yield.gramsPerUnit === undefined;
  $("method-steps").replaceChildren(...(recipe.steps ?? []).map((step) => element("li", "", step)));
  $("method-section").hidden = !recipe.steps?.length;
  $("recipe-note-text").textContent = recipe.note ?? "";
  $("recipe-note").hidden = !recipe.note;
  document.querySelector(".hero-art").hidden = !recipe.isExample;
  renderIngredients(recipe);
  resetQuantities();
  updateTree();
  $("app-status").hidden = true;
  $("recipe").hidden = false;
}

async function selectRecipe() {
  const version = ++selectionVersion;
  try {
    const id = decodeURIComponent(location.hash.slice(1));
    const entry = id ? catalog.find((item) => item.id === id) : catalog[0];
    if (!entry) throw new Error("La ricetta richiesta non è presente nel ricettario.");
    $("app-status").textContent = "Sto aprendo la ricetta...";
    $("app-status").hidden = false;
    $("recipe").hidden = true;
    const recipe = validateRecipe(await loadJSON(`recipes/${entry.file}`));
    if (recipe.id !== entry.id) throw new Error("L'identificativo della ricetta non corrisponde al catalogo.");
    if (version === selectionVersion) renderRecipe(recipe, entry);
  } catch (error) {
    if (version === selectionVersion) showError(error);
  }
}

$("recipe-search").addEventListener("input", updateTree);
quantityInput.addEventListener("input", updateCalculation);
weightInput.addEventListener("input", updateCalculation);
$("decrease").addEventListener("click", () => {
  if (!Number.isFinite(quantityInput.valueAsNumber)) return updateCalculation();
  quantityInput.value = Math.max(0.1, quantityInput.valueAsNumber - 1);
  updateCalculation();
});
$("increase").addEventListener("click", () => {
  if (!Number.isFinite(quantityInput.valueAsNumber)) return updateCalculation();
  quantityInput.value = Math.min(1000, quantityInput.valueAsNumber + 1);
  updateCalculation();
});
$("reset").addEventListener("click", resetQuantities);
$("print").addEventListener("click", () => window.print());
window.addEventListener("hashchange", () => { if (catalog.length) selectRecipe(); });

try {
  const index = await loadJSON("recipes/index.json");
  categories = index.categories;
  catalog = flattenCatalog(categories);
  if (!catalog.length) throw new Error("Non ci sono ancora ricette nel catalogo.");
  if (new Set(catalog.map((entry) => entry.id)).size !== catalog.length) {
    throw new Error("Il catalogo contiene identificativi di ricetta duplicati.");
  }
  updateTree();
  await selectRecipe();
} catch (error) {
  showError(error);
}

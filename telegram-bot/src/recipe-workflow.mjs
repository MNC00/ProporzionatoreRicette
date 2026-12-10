import { createHash, randomUUID } from "node:crypto";
import { flattenCatalog } from "../../src/recipe.js";
import { RecipeConversation } from "../../scripts/recipe-conversation.mjs";
import { DurableConversationStore } from "../../scripts/conversation-store.mjs";
import { createDeletePlan } from "../../scripts/recipe-preview.mjs";
import { withRecipeSnapshot } from "./snapshot.mjs";
import { proposeRecipePlan } from "./recipe-ai.mjs";

const DAY = 24 * 60 * 60 * 1000;
const buttons = {
  menu: [["➕ Aggiungi", "✏️ Modifica"], ["🗑️ Elimina", "❌ Annulla"]],
  collecting: [["✅ Prosegui", "❌ Annulla"]]
};
const previewButtons = (token) => [[`✅ Conferma ${token}`, "❌ Annulla"]];
const normal = (text) => text.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("it").trim();
const hash = (value) => createHash("sha256").update(value).digest("hex");
const reply = (text, keyboard = buttons.menu) => ({ text, keyboard });

function previewFailureReason(error) {
  if (!(error instanceof Error)) return undefined;
  const message = error.message;
  const reasons = [
    [/^(Piano|recipe|recipe\.yield|group|ingredient): campi non supportati:/, "campi non supportati"],
    [/^(Piano|recipe|recipe\.yield|group|ingredient): deve essere un oggetto\.$/, "oggetto mancante o non valido"],
    [/^La ricetta non contiene un nome, una resa o gruppi di ingredienti validi\.$/, "nome resa o gruppi non validi"],
    [/^Uno dei gruppi della ricetta contiene ingredienti non validi\.$/, "ingredienti non validi"],
    [/^I passaggi della ricetta devono essere una lista di testi\.$/, "procedimento non valido"],
    [/^Le informazioni di modifica sono ammesse solo con operation: update\.$/, "campi di modifica in aggiunta"],
    [/^recipe\.id:/, "identificativo non valido"],
    [/^recipe\.isExample:/, "indicatore esempio non valido"],
    [/^recipe\.(yield|steps|description|note):/, "campi ricetta non validi"],
    [/^(group|ingredient):/, "gruppi o ingredienti non validi"],
    [/^categoryPath:/, "categoria non valida"],
    [/^file:/, "percorso non valido"],
    [/^(Identificativo gia' presente|Percorso gia' presente nel catalogo|Nome ricetta gia' presente|Il file destinazione esiste gia'):/, "ricetta o percorso gia presenti"],
    [/^Riusa esattamente il nome della categoria esistente:/, "nome categoria non corrispondente"],
    [/^(Modifica|changedFields):/, "modifica non valida"],
    [/^Catalogo:/, "catalogo non valido"]
  ];
  return reasons.find(([pattern]) => pattern.test(message))?.[1];
}

function ingredientProblems(plan) {
  const groups = plan.recipe?.groups;
  if (!Array.isArray(groups)) return [];
  const problems = [];
  for (const [groupIndex, group] of groups.entries()) {
    const label = `Gruppo ${groupIndex + 1}`;
    if (!group || typeof group !== "object" || Array.isArray(group)) {
      problems.push(`${label}: deve essere un oggetto.`);
      continue;
    }
    if (typeof group.name !== "string") problems.push(`${label}: name deve essere un testo.`);
    if (!Array.isArray(group.ingredients) || group.ingredients.length === 0) {
      problems.push(`${label}: ingredients deve essere una lista non vuota.`);
      continue;
    }
    for (const [itemIndex, item] of group.ingredients.entries()) {
      const itemLabel = `${label}, ingrediente ${itemIndex + 1}`;
      if (!item || typeof item !== "object" || Array.isArray(item)) {
        problems.push(`${itemLabel}: deve essere un oggetto.`);
        continue;
      }
      if (typeof item.name !== "string") problems.push(`${itemLabel}: name deve essere un testo.`);
      if (!Number.isFinite(item.quantity) || item.quantity <= 0) {
        problems.push(`${itemLabel}: quantity deve essere un numero maggiore di zero.`);
      }
      if (typeof item.unit !== "string") problems.push(`${itemLabel}: unit deve essere un testo.`);
    }
  }
  return problems.slice(0, 20);
}

async function diagnosePreparation(phase, action) {
  try {
    return await action();
  } catch (error) {
    const type = error instanceof Error && ["Error", "TypeError", "RangeError", "SyntaxError"].includes(error.name)
      ? error.name : "Altro";
    const details = { fase: phase, tipo: type };
    const status = error instanceof Error
      ? /^GitHub: richiesta non riuscita \(HTTP ([1-5]\d\d)\)\.$/.exec(error.message) : null;
    if (status) details.http = Number(status[1]);
    if (phase === "anteprima") {
      const reason = previewFailureReason(error);
      if (reason) details.motivo = reason;
      if (error && typeof error === "object"
        && ["ENOENT", "EACCES", "EROFS", "ENOSPC", "ENOSYS", "ERR_METHOD_NOT_IMPLEMENTED"].includes(error.code)) {
        details.codice = error.code;
      }
    }
    console.error("Diagnostica preparazione.", JSON.stringify(details));
    throw error;
  }
}

export class RecipeWorkflow {
  #storage;
  #repo;
  #ai;
  #photo;
  #actor;
  #clock;
  #queue = Promise.resolve();

  constructor({ storage, repository, ai, readPhoto, actor, clock = Date.now }) {
    if (!storage || typeof storage.get !== "function" || typeof storage.put !== "function"
      || typeof storage.delete !== "function" || typeof storage.sync !== "function"
      || !repository || typeof repository.snapshot !== "function" || typeof repository.commit !== "function"
      || !ai || typeof ai.run !== "function" || typeof readPhoto !== "function"
      || typeof actor !== "string" || !actor || typeof clock !== "function") {
      throw new Error("Configurazione del flusso non valida.");
    }
    this.#storage = storage;
    this.#repo = repository;
    this.#ai = ai;
    this.#photo = readPhoto;
    this.#actor = actor;
    this.#clock = clock;
  }

  handle(event) {
    const snapshot = structuredClone(event);
    const task = this.#queue.then(() => this.#handle(snapshot));
    this.#queue = task.then(() => undefined, () => undefined);
    return task;
  }

  #conversation(state, root) {
    return new RecipeConversation({
      actor: `${this.#actor}:${state.session}`,
      recipesRoot: root,
      store: new DurableConversationStore(this.#storage),
      clock: this.#clock
    });
  }

  async #save(state, event, result) {
    const now = this.#clock();
    state.seen = state.seen.filter((item) => item.at > now - 2 * DAY);
    if (state.seen.length >= 1000) throw new Error("Troppi messaggi recenti: riprova piu' tardi.");
    state.seen.push({ id: event.id, signature: hash(JSON.stringify(event)), at: now });
    state.last = { id: event.id, result };
    await this.#storage.put("workflow", state);
    return result;
  }

  async #handle(event) {
    if (!event || !Number.isSafeInteger(event.id) || event.id < 0
      || (event.text !== undefined && typeof event.text !== "string")
      || (event.photo !== undefined && typeof event.photo !== "string")) {
      throw new Error("Messaggio Telegram non valido.");
    }
    const state = await this.#storage.get("workflow") ?? { phase: "idle", seen: [] };
    if (!state || !Array.isArray(state.seen)
      || !["idle", "done", "selecting", "collecting", "preview", "publishing"].includes(state.phase)) {
      throw new Error("Stato del flusso non valido.");
    }
    const old = state.seen.find((item) => item.id === event.id);
    if (old) {
      if (old.signature !== hash(JSON.stringify(event))) throw new Error("Identificativo messaggio gia' usato.");
      return state.last?.id === event.id ? state.last.result : reply("Questo messaggio era gia' stato elaborato. Usa /stato per vedere la situazione.");
    }
    state.seen = state.seen.filter((item) => item.at > this.#clock() - 2 * DAY);
    if (state.seen.length >= 1000) throw new Error("Troppi messaggi recenti: riprova piu' tardi.");

    const text = event.text?.trim() ?? "";
    if (state.phase === "publishing") {
      if (text === "/sblocca") {
        if (state.session) await this.#storage.delete(`conversation:${this.#actor}:${state.session}`);
        return this.#save({ phase: "idle", seen: state.seen }, event,
          reply("Blocco rimosso. Prima di ripetere l'operazione controlla su GitHub se e' gia' stata salvata."));
      }
      return this.#save(state, event, reply("Non posso stabilire se GitHub abbia salvato la modifica. Controlla il repository. Solo dopo il controllo, invia /sblocca; non verra' tentata una nuova pubblicazione automaticamente."));
    }
    if (text === "/start" || text === "/stato") {
      const message = state.phase === "preview" ? state.previewMessage
        : state.phase === "collecting" ? "Sto raccogliendo la ricetta. Invia altro testo o una foto, poi premi Prosegui."
          : state.phase === "selecting" ? "Scrivi il nome esatto o l'ID della ricetta."
            : state.phase === "done" ? state.doneMessage
              : "Ciao! Scegli se aggiungere, modificare o eliminare una ricetta.";
      const keyboard = state.phase === "preview" ? previewButtons(state.token)
        : buttons[state.phase] ?? buttons.menu;
      return this.#save(state, event, reply(message, keyboard));
    }
    if (text === "❌ Annulla" || text === "/annulla") {
      if (["idle", "done"].includes(state.phase)) {
        return this.#save(state, event, reply("Nessuna operazione in corso."));
      }
      if (state.session) await this.#storage.delete(`conversation:${this.#actor}:${state.session}`);
      const cleared = { phase: "idle", seen: state.seen };
      return this.#save(cleared, event, reply("Operazione annullata. Nessuna ricetta e' stata modificata."));
    }
    const operation = { "➕ Aggiungi": "add", "/aggiungi": "add",
      "✏️ Modifica": "update", "/modifica": "update",
      "🗑️ Elimina": "delete", "/elimina": "delete" }[text];
    if (operation) {
      if (!["idle", "done"].includes(state.phase)) {
        return this.#save(state, event, reply("Prima annulla o completa l'operazione corrente."));
      }
      const next = { phase: operation === "add" ? "collecting" : "selecting",
        operation, session: randomUUID(), source: "", seen: state.seen };
      const message = operation === "add"
        ? "Invia il testo o le foto della ricetta. Quando hai finito premi Prosegui."
        : "Scrivi il nome esatto o l'ID della ricetta.";
      return this.#save(next, event, reply(message, operation === "add" ? buttons.collecting : buttons.menu));
    }
    if (state.phase === "selecting") {
      if (!text || event.photo) return this.#save(state, event, reply("Scrivi il nome esatto o l'ID della ricetta."));
      const snapshot = await this.#repo.snapshot();
      const catalog = JSON.parse(snapshot.files["index.json"]);
      const matches = flattenCatalog(catalog.categories).filter((entry) =>
        normal(entry.name) === normal(text) || entry.id === text);
      if (matches.length !== 1) {
        return this.#save(state, event, reply("Ricetta non trovata o nome ambiguo. Scrivi l'ID esatto."));
      }
      state.targetId = matches[0].id;
      if (state.operation === "delete") {
        return this.#previewDelete(state, event, snapshot);
      }
      state.phase = "collecting";
      return this.#save(state, event, reply("Invia la modifica richiesta, anche con una foto. Quando hai finito premi Prosegui.", buttons.collecting));
    }
    if (state.phase === "collecting") {
      if (text === "✅ Prosegui" || text === "/prosegui") return this.#prepare(state, event);
      let addition = text;
      if (event.photo) {
        let transcript;
        try {
          transcript = await this.#photo(event.photo);
        } catch (error) {
          console.error("Lettura della foto non riuscita.", error instanceof Error ? error.name : "Errore");
          return this.#save(state, event, reply("Non sono riuscito a leggere la foto. Verifica dimensione e disponibilita' di Workers AI, poi riprova.", buttons.collecting));
        }
        addition = [text, `Trascrizione della foto (da verificare):\n${transcript}`].filter(Boolean).join("\n");
      }
      if (!addition) return this.#save(state, event, reply("Invia testo o una foto.", buttons.collecting));
      if (state.question) {
        addition = `Domanda: ${state.question}\nRisposta: ${addition}`;
      }
      const source = [state.source, addition].filter(Boolean).join("\n\n");
      if (source.length > 40_000) {
        return this.#save(state, event, reply("La bozza e' troppo lunga. Annulla e riprova con meno testo.", buttons.collecting));
      }
      state.source = source;
      delete state.question;
      return this.#save(state, event, reply(event.photo
        ? `${addition}\n\nControlla la trascrizione. Puoi inviare correzioni o altre foto; poi premi Prosegui.`
        : "Ricevuto. Invia altro testo o foto, oppure premi Prosegui.", buttons.collecting));
    }
    if (state.phase === "preview" && text === `✅ Conferma ${state.token}`) {
      return this.#confirm(state, event);
    }
    return this.#save(state, event, reply(state.phase === "preview"
      ? "Controlla l'anteprima, poi premi Conferma o Annulla."
      : "Scegli un'operazione dal menu.", state.phase === "preview" ? previewButtons(state.token) : buttons.menu));
  }

  async #previewDelete(state, event, snapshot) {
    const prepared = await withRecipeSnapshot(snapshot.files, async (root) => {
      const plan = await createDeletePlan(state.targetId, root);
      return this.#conversation(state, root).handle({
        id: `preview:${event.id}`, actor: `${this.#actor}:${state.session}`, type: "preview", plan
      });
    });
    state.phase = "preview";
    state.head = snapshot.head;
    state.token = prepared.token;
    state.expiresAt = prepared.expiresAt;
    state.previewMessage = `${prepared.message}\n\nControlla tutti i dati: la conferma pubblichera' l'eliminazione.`;
    return this.#save(state, event, reply(state.previewMessage, previewButtons(state.token)));
  }

  async #prepare(state, event) {
    if (!state.source.trim()) return this.#save(state, event, reply("Invia prima il testo o una foto.", buttons.collecting));
    const snapshot = await diagnosePreparation("github", () => this.#repo.snapshot());
    const catalog = await diagnosePreparation("catalogo", () => JSON.parse(snapshot.files["index.json"]));
    let target;
    if (state.operation === "update") {
      const entry = flattenCatalog(catalog.categories).find((item) => item.id === state.targetId);
      if (!entry || typeof snapshot.files[entry.file] !== "string") throw new Error("Ricetta selezionata non piu' disponibile.");
      const original = snapshot.files[entry.file];
      target = { id: entry.id, file: entry.file, categoryPath: entry.path,
        originalSha256: hash(original), recipe: JSON.parse(original) };
    }
    let prepared;
    let repair;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      let proposal;
      try {
        proposal = await proposeRecipePlan(this.#ai, {
          operation: state.operation, source: state.source, catalog, target, repair
        });
      } catch (error) {
        console.error("Preparazione della proposta AI non riuscita.", error instanceof Error ? error.name : "Errore");
        return this.#save(state, event, reply("Non sono riuscito a preparare la proposta. Controlla i dati e la disponibilita' di Workers AI, poi premi di nuovo Prosegui.", buttons.collecting));
      }
      if (proposal.status === "needs_input") {
        state.question = proposal.question;
        return this.#save(state, event, reply(`${proposal.question}\n\nRispondi e poi premi Prosegui.`, buttons.collecting));
      }
      if (target && proposal.plan.recipe?.id !== target.id) {
        throw new Error("La proposta AI non riguarda la ricetta selezionata.");
      }
      try {
        prepared = await diagnosePreparation("anteprima", () => withRecipeSnapshot(snapshot.files, (root) =>
          this.#conversation(state, root).handle({
            id: `preview:${event.id}`, actor: `${this.#actor}:${state.session}`,
            type: "preview", plan: proposal.plan
          })));
        break;
      } catch (error) {
        if (!(error instanceof Error)
          || error.message !== "Uno dei gruppi della ricetta contiene ingredienti non validi.") throw error;
        const problems = ingredientProblems(proposal.plan);
        if (!problems.length) throw error;
        if (attempt === 1) {
          return this.#save(state, event, reply("Non sono riuscito a preparare un'anteprima valida: controlla che ogni ingrediente abbia nome, dose e unita', poi premi di nuovo Prosegui.", buttons.collecting));
        }
        repair = { previousPlan: proposal.plan, problems };
      }
    }
    state.phase = "preview";
    state.head = snapshot.head;
    state.token = prepared.token;
    state.expiresAt = prepared.expiresAt;
    state.previewMessage = `${prepared.message}\n\nControlla dosi, resa e procedimento confrontandoli con la fonte. La conferma pubblichera' la modifica.`;
    return this.#save(state, event, reply(state.previewMessage, previewButtons(state.token)));
  }

  async #confirm(state, event) {
    if (!Number.isFinite(state.expiresAt) || this.#clock() >= state.expiresAt) {
      await this.#storage.delete(`conversation:${this.#actor}:${state.session}`);
      state.phase = state.operation === "delete" ? "selecting" : "collecting";
      delete state.token;
      delete state.head;
      delete state.previewMessage;
      delete state.expiresAt;
      return this.#save(state, event, reply("L'anteprima e' scaduta. Preparane una nuova prima di confermare.",
        state.phase === "collecting" ? buttons.collecting : buttons.menu));
    }
    const snapshot = await this.#repo.snapshot();
    if (snapshot.head !== state.head) {
      return this.#save(state, event, reply("Il ricettario e' cambiato. Annulla e prepara una nuova anteprima.", previewButtons(state.token)));
    }
    const confirmed = await withRecipeSnapshot(snapshot.files, (root) =>
      this.#conversation(state, root).handle({
        id: `confirm:${event.id}`, actor: `${this.#actor}:${state.session}`,
        type: "confirm", token: state.token
      }));
    state.phase = "publishing";
    state.pending = { head: state.head, changes: confirmed.result.changes, id: randomUUID() };
    await this.#storage.put("workflow", state);
    await this.#storage.sync();
    let result;
    try {
      result = await this.#repo.commit({ expectedHead: state.pending.head,
        changes: state.pending.changes, operationId: state.pending.id });
    } catch (error) {
      console.error("Pubblicazione GitHub non confermata.", error instanceof Error ? error.name : "Errore sconosciuto.");
      return this.#save(state, event, reply("Non posso stabilire se GitHub abbia salvato la modifica. Controlla il repository. Solo dopo il controllo, invia /sblocca; non verra' tentata una nuova pubblicazione automaticamente."));
    }
    await this.#storage.delete(`conversation:${this.#actor}:${state.session}`);
    const done = { phase: "done", seen: state.seen,
      doneMessage: `Modifica salvata su GitHub (${result.commit.slice(0, 7)}). La pubblicazione del sito segue il workflow GitHub Actions.` };
    return this.#save(done, event, reply(done.doneMessage));
  }
}

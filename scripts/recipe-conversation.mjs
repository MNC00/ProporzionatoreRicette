import { randomUUID } from "node:crypto";
import { MemoryConversationStore } from "./conversation-store.mjs";
import { createRecipeChanges } from "./recipe-changes.mjs";
import { formatRecipePreview } from "./recipe-message.mjs";
import { prepareRecipePreview } from "./recipe-preview.mjs";

export class RecipeConversation {
  #actor;
  #recipesRoot;
  #ttlMs;
  #clock;
  #store;
  #state = { status: "collecting", answers: [] };
  #events = new Map();
  #queue = Promise.resolve();

  constructor({ actor, recipesRoot, ttlMs = 15 * 60 * 1000, clock = Date.now, store = new MemoryConversationStore() }) {
    if (typeof actor !== "string" || !actor.trim() || typeof recipesRoot !== "string" || !recipesRoot
      || !Number.isFinite(ttlMs) || ttlMs <= 0 || typeof clock !== "function"
      || !store || typeof store.transaction !== "function") {
      throw new Error("Configurazione della conversazione non valida.");
    }
    this.#actor = actor;
    this.#recipesRoot = recipesRoot;
    this.#ttlMs = ttlMs;
    this.#clock = clock;
    this.#store = store;
  }

  handle(event) {
    const snapshot = structuredClone(event);
    const task = this.#queue.then(() => this.#handle(snapshot));
    this.#queue = task.then(() => undefined, () => undefined);
    return task;
  }

  async #handle(event) {
    if (!event || typeof event !== "object" || Array.isArray(event)
      || typeof event.id !== "string" || !event.id.trim() || event.actor !== this.#actor) {
      throw new Error("Evento non valido o utente non autorizzato.");
    }
    const outcome = await this.#store.transaction(this.#actor, async (stored) => {
      if (stored === undefined) {
        this.#state = { status: "collecting", answers: [] };
        this.#events = new Map();
      } else {
        if (!stored || stored.version !== 1 || stored.actor !== this.#actor
          || !stored.state || !["collecting", "waiting", "preview", "confirmed", "cancelled"].includes(stored.state.status)
          || !Array.isArray(stored.state.answers)
          || (stored.state.status === "waiting" && typeof stored.state.question !== "string")
          || (stored.state.status === "preview" && (!stored.state.preview
            || typeof stored.state.token !== "string" || !Number.isFinite(stored.state.expiresAt)))
          || !Array.isArray(stored.events)
          || stored.events.some((entry) => !Array.isArray(entry) || entry.length !== 2
            || typeof entry[0] !== "string" || !entry[1] || typeof entry[1].signature !== "string")
          || new Set(stored.events.map(([id]) => id)).size !== stored.events.length) {
          throw new Error("Stato della conversazione non valido.");
        }
        this.#state = structuredClone(stored.state);
        this.#events = new Map(stored.events);
      }

      const signature = JSON.stringify(event);
      const previous = this.#events.get(event.id);
      let result;
      let error;
      let failed = false;
      if (previous) {
        if (previous.signature !== signature) {
          failed = true;
          error = new Error("Identificativo evento gia' usato.");
        }
        else result = structuredClone(previous.result);
      } else {
        try {
          result = await this.#process(event);
          this.#events.set(event.id, { signature, result: structuredClone(result) });
        } catch (caught) {
          failed = true;
          error = caught;
        }
      }
      return {
        record: { version: 1, actor: this.#actor, state: this.#state, events: [...this.#events] },
        result: { result, error, failed }
      };
    });
    if (outcome.failed) throw outcome.error;
    return structuredClone(outcome.result);
  }

  async #process(event) {
    if (event.type === "restart") {
      if (this.#state.status !== "cancelled" && this.#state.status !== "confirmed") {
        throw new Error("La conversazione attuale non e' conclusa.");
      }
      this.#state = { status: "collecting", answers: [] };
      return { status: "collecting", answers: [] };
    }
    if (event.type === "cancel") {
      if (this.#state.status === "confirmed") {
        throw new Error("Operazione gia' confermata: avviane una nuova per modificarla.");
      }
      this.#state = { status: "cancelled", answers: [] };
      return { status: "cancelled" };
    }
    if (this.#state.status === "cancelled" || this.#state.status === "confirmed") {
      throw new Error("Conversazione conclusa: avviane una nuova.");
    }
    if (event.type === "question") {
      if (typeof event.question !== "string" || !event.question.trim()) {
        throw new Error("Domanda non valida.");
      }
      this.#state = { status: "waiting", answers: this.#state.answers, question: event.question };
      return { status: "waiting", question: event.question };
    }
    if (event.type === "answer") {
      if (this.#state.status !== "waiting" || typeof event.text !== "string" || !event.text.trim()) {
        throw new Error("Nessuna domanda in attesa o risposta non valida.");
      }
      const answers = [...this.#state.answers, { question: this.#state.question, text: event.text }];
      this.#state = { status: "collecting", answers };
      return { status: "collecting", answers };
    }
    if (event.type === "preview") {
      const answers = this.#state.answers;
      this.#state = { status: "collecting", answers };
      const preview = await prepareRecipePreview(event.plan, this.#recipesRoot);
      const token = randomUUID();
      const expiresAt = this.#clock() + this.#ttlMs;
      this.#state = { status: "preview", answers, preview, token, expiresAt };
      return { status: "preview", preview, message: formatRecipePreview(preview), token, expiresAt };
    }
    if (event.type === "confirm") {
      if (this.#state.status !== "preview" || event.token !== this.#state.token) {
        throw new Error("Conferma non valida: occorre l'anteprima corrente.");
      }
      const { preview, expiresAt, answers } = this.#state;
      this.#state = { status: "collecting", answers };
      if (this.#clock() >= expiresAt) throw new Error("Anteprima scaduta: occorre una nuova conferma.");
      const result = await createRecipeChanges(preview.plan, preview.fingerprint, this.#recipesRoot);
      this.#state = { status: "confirmed", answers };
      return { status: "confirmed", result };
    }
    throw new Error("Tipo di evento non supportato.");
  }
}
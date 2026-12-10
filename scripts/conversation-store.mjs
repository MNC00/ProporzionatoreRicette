export class MemoryConversationStore {
  #records = new Map();
  #queues = new Map();

  async transaction(actor, transition) {
    const previous = this.#queues.get(actor) ?? Promise.resolve();
    const task = previous.then(async () => {
      const current = this.#records.get(actor);
      const { record, result } = await transition(structuredClone(current));
      this.#records.set(actor, structuredClone(record));
      return result;
    });
    const tail = task.then(() => undefined, () => undefined);
    this.#queues.set(actor, tail);
    try {
      return await task;
    } finally {
      if (this.#queues.get(actor) === tail) this.#queues.delete(actor);
    }
  }
}

const durableQueues = new WeakMap();

export class DurableConversationStore {
  #storage;

  constructor(storage) {
    if (!storage || typeof storage.transaction !== "function") {
      throw new Error("Archivio transazionale non valido.");
    }
    this.#storage = storage;
  }

  async transaction(actor, transition) {
    const previous = durableQueues.get(this.#storage) ?? Promise.resolve();
    const task = previous.then(() => this.#storage.transaction(async (txn) => {
      const current = await txn.get(`conversation:${actor}`);
      const { record, result } = await transition(current);
      await txn.put(`conversation:${actor}`, record);
      return result;
    }));
    const tail = task.then(() => undefined, () => undefined);
    durableQueues.set(this.#storage, tail);
    try {
      return await task;
    } finally {
      if (durableQueues.get(this.#storage) === tail) durableQueues.delete(this.#storage);
    }
  }
}

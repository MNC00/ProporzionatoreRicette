import { GitHubRecipeRepository } from "./github.mjs";
import { RecipeWorkflow } from "./recipe-workflow.mjs";
import { transcribeRecipeImage } from "./recipe-ai.mjs";
import { downloadTelegramPhoto } from "./telegram-photo.mjs";

const aiErrorCodes = new Set([5007, 5004, 3039, 3003, 5018, 5016, 3023, 3041, 5035,
  5019, 5005, 3042, 5028, 3006, 3007, 3008, 3036, 3040]);

function logPhotoError(stage, error) {
  const type = error instanceof Error && ["Error", "TypeError", "RangeError", "AiError"].includes(error.name)
    ? error.name : "Altro";
  const details = { fase: stage, tipo: type };
  const message = error instanceof Error ? error.message : "";
  if (stage === "telegram") {
    const status = /^Telegram: impossibile recuperare la foto \(HTTP ([1-5]\d\d)\)\.$/.exec(message);
    if (status) details.http = Number(status[1]);
    else if (message === "Foto Telegram non valida.") details.motivo = "identificativo non valido";
    else if (message === "Telegram: percorso o dimensione della foto non validi.") details.motivo = "metadati non validi";
    else if (message === "Telegram: download della foto non riuscito.") details.motivo = "download non riuscito";
    else if (message === "Foto troppo grande.") details.motivo = "foto troppo grande";
    else if (message === "Telegram: foto incompleta.") details.motivo = "foto incompleta";
  } else {
    const directCode = error && typeof error === "object" ? Number(error.code) : NaN;
    const messageCode = /(?:^|[^\d])(5007|5004|3039|3003|5018|5016|3023|3041|5035|5019|5005|3042|5028|3006|3007|3008|3036|3040)(?:[^\d]|$)/.exec(message);
    const code = aiErrorCodes.has(directCode) ? directCode : Number(messageCode?.[1]);
    if (aiErrorCodes.has(code)) details.codice = code;
    if (message === "Workers AI non ha restituito una trascrizione valida.") details.motivo = "risposta non valida";
    else if (message === "Immagine non valida o troppo grande.") details.motivo = "immagine non valida o troppo grande";
  }
  console.error("Diagnostica foto.", JSON.stringify(details));
}

async function readPhoto(env, id) {
  let bytes;
  try {
    bytes = await downloadTelegramPhoto(env.TELEGRAM_BOT_TOKEN, id);
  } catch (error) {
    logPhotoError("telegram", error);
    throw error;
  }
  try {
    return await transcribeRecipeImage(env.AI, bytes, "image/jpeg");
  } catch (error) {
    logPhotoError("workersAI", error);
    throw error;
  }
}

export class RecipeSession {
  #workflow;
  #allowed;

  constructor(ctx, env) {
    this.#allowed = env.TELEGRAM_ALLOWED_USER_ID;
    const repository = new GitHubRecipeRepository({
      owner: env.GITHUB_OWNER, repo: env.GITHUB_REPO,
      branch: env.GITHUB_BRANCH, token: env.GITHUB_TOKEN
    });
    this.#workflow = new RecipeWorkflow({
      storage: ctx.storage, repository, ai: env.AI, actor: this.#allowed,
      readPhoto: (id) => readPhoto(env, id)
    });
  }

  async fetch(request) {
    if (request.method !== "POST") return new Response("Metodo non consentito", { status: 405 });
    let event;
    try {
      event = await request.json();
    } catch (error) {
      if (!(error instanceof SyntaxError)) throw error;
      return new Response("Richiesta non valida", { status: 400 });
    }
    if (event.actor !== this.#allowed) return new Response("Non autorizzato", { status: 401 });
    try {
      const { actor, ...message } = event;
      return Response.json(await this.#workflow.handle(message));
    } catch (error) {
      console.error("Operazione del ricettario non riuscita.", error instanceof Error ? error.name : "Errore");
      return Response.json({
        text: "Operazione non riuscita. Usa /stato per controllare; se avevi confermato, verifica GitHub prima di riprovare.",
        keyboard: [["/stato", "❌ Annulla"]]
      });
    }
  }
}

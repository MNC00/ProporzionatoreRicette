function configured(env) {
  return typeof env.TELEGRAM_BOT_TOKEN === "string"
    && /^\d+:[A-Za-z0-9_-]+$/.test(env.TELEGRAM_BOT_TOKEN)
    && typeof env.TELEGRAM_WEBHOOK_SECRET === "string"
    && /^[A-Za-z0-9_-]{1,256}$/.test(env.TELEGRAM_WEBHOOK_SECRET)
    && typeof env.TELEGRAM_ALLOWED_USER_ID === "string"
    && /^[1-9]\d*$/.test(env.TELEGRAM_ALLOWED_USER_ID)
    && env.CONVERSATIONS && typeof env.CONVERSATIONS.idFromName === "function"
    && typeof env.CONVERSATIONS.get === "function";
}

function sessionDiagnostics(env, stage, error) {
  const type = error instanceof Error && ["Error", "TypeError", "RangeError"].includes(error.name)
    ? error.name : "Altro";
  const message = error instanceof Error ? error.message : "";
  let cause = "non identificata";
  if (message.includes("Configurazione GitHub non valida.")) cause = "configurazione GitHub non valida";
  else if (message.includes("Configurazione del flusso non valida.")) cause = "configurazione sessione non valida";
  else if (/quota|limit|overload/i.test(message)) cause = "possibile limite o sovraccarico";
  else if (/migration|class not found|no such class/i.test(message)) cause = "possibile problema della classe Durable Object";
  return {
    fase: stage,
    tipo: type,
    causa: cause,
    githubOwner: typeof env.GITHUB_OWNER === "string" && !!env.GITHUB_OWNER.trim(),
    githubRepo: typeof env.GITHUB_REPO === "string" && !!env.GITHUB_REPO.trim(),
    githubBranch: typeof env.GITHUB_BRANCH === "string" && !!env.GITHUB_BRANCH.trim(),
    githubToken: typeof env.GITHUB_TOKEN === "string" && !!env.GITHUB_TOKEN.trim(),
    workersAI: !!env.AI && typeof env.AI.run === "function"
  };
}

export async function handleTelegramWebhook(request, env, send = fetch) {
  if (!configured(env)) {
    console.error("Configurazione Telegram mancante o non valida.");
    return new Response("Servizio non configurato", { status: 503 });
  }
  if (request.method !== "POST") return new Response("Metodo non consentito", { status: 405 });
  if (request.headers.get("X-Telegram-Bot-Api-Secret-Token") !== env.TELEGRAM_WEBHOOK_SECRET) {
    return new Response("Non autorizzato", { status: 401 });
  }

  let update;
  try {
    update = await request.json();
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    return new Response("Richiesta non valida", { status: 400 });
  }
  const message = update?.message;
  if (!Number.isSafeInteger(message?.from?.id) || message.from.is_bot !== false
    || String(message.from.id) !== env.TELEGRAM_ALLOWED_USER_ID
    || message.chat?.type !== "private" || message.chat.id !== message.from.id) {
    return new Response("OK");
  }
  if (!Number.isSafeInteger(update.update_id) || update.update_id < 0) {
    return new Response("Richiesta non valida", { status: 400 });
  }
  const text = message.text ?? message.caption;
  const photo = Array.isArray(message.photo) ? message.photo.at(-1)?.file_id : undefined;
  if (typeof text !== "string" && typeof photo !== "string") return new Response("OK");
  let result;
  let stage = "idFromName";
  try {
    const id = env.CONVERSATIONS.idFromName(String(message.from.id));
    stage = "get";
    const session = env.CONVERSATIONS.get(id);
    stage = "fetch";
    const response = await session.fetch("https://session.internal/", {
      method: "POST",
      redirect: "error",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ actor: String(message.from.id), id: update.update_id,
        ...(typeof text === "string" ? { text } : {}), ...(typeof photo === "string" ? { photo } : {}) })
    });
    if (!response.ok) {
      console.error(`Sessione del ricettario non disponibile: HTTP ${response.status}.`);
      return new Response("Sessione non disponibile", { status: 502 });
    }
    stage = "lettura risposta";
    result = await response.json();
  } catch (error) {
    console.error("Sessione del ricettario non disponibile.", JSON.stringify(sessionDiagnostics(env, stage, error)));
    return new Response("Sessione non disponibile", { status: 502 });
  }
  if (typeof result?.text !== "string" || !result.text || !Array.isArray(result.keyboard)
    || result.keyboard.length > 10 || result.keyboard.some((row) => !Array.isArray(row)
      || row.length > 4 || row.some((item) => typeof item !== "string" || !item || [...item].length > 64))) {
    console.error("Risposta della sessione non valida.");
    return new Response("Risposta non valida", { status: 502 });
  }

  const characters = [...result.text];
  for (let offset = 0; offset < characters.length; offset += 2000) {
    let response;
    try {
      response = await send(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
        method: "POST",
        redirect: "error",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: message.chat.id,
          text: characters.slice(offset, offset + 2000).join(""),
          ...(offset + 2000 >= characters.length ? { reply_markup: {
            keyboard: result.keyboard.map((row) => row.map((text) => ({ text }))), resize_keyboard: true
          } } : {})
        })
      });
    } catch {
      console.error("Invio del messaggio a Telegram non riuscito.");
      return new Response("Invio non riuscito", { status: 502 });
    }
    if (!response.ok) {
      console.error(`Telegram ha rifiutato il messaggio: HTTP ${response.status}.`);
      return new Response("Invio non riuscito", { status: 502 });
    }
    let sent;
    try {
      sent = await response.json();
    } catch (error) {
      if (!(error instanceof SyntaxError)) throw error;
      console.error("Risposta Telegram non valida.");
      return new Response("Invio non riuscito", { status: 502 });
    }
    if (sent?.ok !== true) {
      console.error("Telegram non ha confermato l'invio del messaggio.");
      return new Response("Invio non riuscito", { status: 502 });
    }
  }
  return new Response("OK");
}

export default {
  fetch(request, env) {
    return handleTelegramWebhook(request, env);
  }
};

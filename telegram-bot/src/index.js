import { handleTelegramWebhook } from "./telegram-worker.mjs";
export { RecipeSession } from "./recipe-session.mjs";

export default {
  async fetch(request, env) {
    if (request.method === "GET") {
      return new Response("Telegram bot online", { status: 200 });
    }
    return handleTelegramWebhook(request, env);
  }
};

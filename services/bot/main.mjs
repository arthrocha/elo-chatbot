import { setTimeout as delay } from "node:timers/promises";
import { ChatClient } from "../../lib/socket-client.mjs";
import { envelope } from "../../lib/protocol.mjs";
import { Assistant } from "./assistant.mjs";
if (!process.env.OPENAI_API_KEY) {
  console.error(
    "Configure OPENAI_API_KEY em .env. O bot não simula respostas.",
  );
  process.exit(1);
}
const assistant = new Assistant({
  apiKey: process.env.OPENAI_API_KEY,
  model: process.env.OPENAI_MODEL || "gpt-4.1-mini",
});
let stopped = false,
  activeClient,
  active = 0;
const busy = new Set();
for (const signal of ["SIGINT", "SIGTERM"])
  process.on(signal, () => {
    stopped = true;
    activeClient?.close();
  });
while (!stopped) {
  const client = new ChatClient();
  activeClient = client;
  const closed = new Promise((resolve) => client.once("close", resolve));
  client.on("frame", async (frame) => {
    if (frame.type !== "bot_request") return;
    const send = (type, content) => {
      try {
        client.send(
          envelope(type, "bot", frame.sender, content, frame.requestId),
        );
      } catch {
        /* disconnected: server expires pending request */
      }
    };
    if (busy.has(frame.sender) || active >= 8) {
      send("bot_error", "O bot está ocupado. Tente novamente em instantes.");
      return;
    }
    busy.add(frame.sender);
    active++;
    try {
      send("bot_response", await assistant.answer(frame.sender, frame.content));
    } catch (err) {
      if (err.name === "OpenAIAPIError") {
        console.error(
          "Falha da API OpenAI:",
          JSON.stringify({
            status: err.status,
            code: err.code,
            type: err.type,
            requestId: err.providerRequestId,
          }),
        );
      }
      send(
        "bot_error",
        err.name === "TimeoutError"
          ? "Tempo limite da API excedido."
          : err.message,
      );
    } finally {
      busy.delete(frame.sender);
      active--;
    }
  });
  try {
    await client.connect({ kind: "bot", secret: process.env.BOT_SECRET });
    console.log(`Ada conectada via TLS. Modelo: ${assistant.model}`);
    await closed;
  } catch (err) {
    console.error("Conexão do bot:", err.message);
    client.close();
  }
  if (!stopped) await delay(3000);
}

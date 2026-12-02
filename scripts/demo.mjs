import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { authRequest } from "../lib/http-client.mjs";
import { ChatClient } from "../lib/socket-client.mjs";
import { envelope } from "../lib/protocol.mjs";
const plain = process.argv.includes("--plain"),
  clients = [],
  frames = [[], [], []];
const runId = Date.now().toString(36);
const waitFor = async (check, timeout = 70000) => {
  const end = Date.now() + timeout;
  while (!check()) {
    if (Date.now() > end)
      throw new Error("Tempo limite. Confira os logs e OPENAI_API_KEY.");
    await new Promise((r) => setTimeout(r, 100));
  }
};
try {
  for (let i = 0; i < 3; i++) {
    const name = ["Ana", "Bruno", "Carla"][i];
    const auth = await authRequest("register", {
      name: `${name} · demo ${runId}`,
      email: `${name.toLowerCase()}.${runId}@demo.local`,
      password: randomBytes(18).toString("hex"),
    });
    const client = new ChatClient({ secure: !plain });
    clients.push(client);
    client.on("frame", (f) => frames[i].push(f));
    await client.connect({ token: auth.token });
    console.log(`${name} conectado: ${auth.user.id}`);
  }
  await waitFor(
    () =>
      frames.every((list) =>
        list.some(
          (f) =>
            f.type === "presence" &&
            f.content.some((p) => p.id === "bot") &&
            f.content.filter((p) => p.role !== "bot").length >= 3,
        ),
      ),
    15000,
  );
  console.log("Comprovado: três humanos e um bot conectados simultaneamente.");
  const publicMessages = clients.map((c, i) =>
    envelope(
      "message",
      c.user.id,
      "room",
      `ELO-WIRESHARK-2026 · ${i + 1} · ${runId}`,
    ),
  );
  clients.forEach((c, i) => c.send(publicMessages[i]));
  await waitFor(
    () =>
      frames.every((list) =>
        publicMessages.every((m) =>
          list.some((f) => f.requestId === m.requestId),
        ),
      ),
    10000,
  );
  const dm = envelope(
    "message",
    clients[0].user.id,
    clients[1].user.id,
    "Mensagem privada de demonstração.",
  );
  clients[0].send(dm);
  await waitFor(
    () => frames[1].some((f) => f.requestId === dm.requestId),
    10000,
  );
  assert(!frames[2].some((f) => f.requestId === dm.requestId));
  const requests = clients.map((c, i) =>
    envelope(
      "bot_request",
      c.user.id,
      "bot",
      `Meu nome nesta atividade é ${["Ana", "Bruno", "Carla"][i]}. Explique TCP em duas frases.`,
    ),
  );
  clients.forEach((c, i) => c.send(requests[i]));
  await waitFor(() =>
    frames.every((list, i) =>
      list.some(
        (f) =>
          f.type === "bot_response" && f.requestId === requests[i].requestId,
      ),
    ),
  );
  frames.forEach((list, i) => {
    const reply = list.find(
      (f) => f.type === "bot_response" && f.requestId === requests[i].requestId,
    );
    console.log(`Resposta real para ${clients[i].user.name}: ${reply.content}`);
    for (let j = 0; j < 3; j++)
      if (i !== j)
        assert(!list.some((f) => f.requestId === requests[j].requestId));
  });
  const followup = envelope(
    "bot_request",
    clients[0].user.id,
    "bot",
    "Qual nome eu informei na pergunta anterior?",
  );
  clients[0].send(followup);
  await waitFor(() =>
    frames[0].some(
      (f) => f.type === "bot_response" && f.requestId === followup.requestId,
    ),
  );
  console.log(
    "Continuação:",
    frames[0].find(
      (f) => f.type === "bot_response" && f.requestId === followup.requestId,
    ).content,
  );
  console.log(
    "Demonstração concluída: entrega pública, isolamento privado, três solicitações reais e continuação.",
  );
} finally {
  for (const client of clients) client.close();
}

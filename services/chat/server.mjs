import { Worker } from "node:worker_threads";
import { envelope, MAX_CONTENT } from "../../lib/protocol.mjs";
export async function startChatServer(config, store) {
  const connections = new Map(),
    pending = new Map(),
    seen = new Map();
  const workers = [],
    events = [],
    recent = [];
  let queue = Promise.resolve(),
    queued = 0,
    stopping = false,
    messageCount = 0;
  const started = Date.now();
  const send = (connection, frame) =>
    connection.worker.postMessage({ kind: "send", id: connection.id, frame });
  const error = (connection, content, requestId) =>
    send(
      connection,
      envelope("error", "server", connection.user.id, content, requestId),
    );
  const humans = () =>
    [...connections.values()].filter((c) => c.user.id !== "bot");
  function event(type, description) {
    events.push({ type, description, timestamp: new Date().toISOString() });
    if (events.length > 100) events.shift();
  }
  function participants() {
    const users = new Map();
    for (const c of connections.values()) {
      const entry = users.get(c.user.id) || {
        ...c.user,
        secure: true,
        connections: 0,
        threads: [],
      };
      entry.secure &&= c.secure;
      entry.connections++;
      entry.threads.push(c.threadId);
      users.set(c.user.id, entry);
    }
    return [...users.values()];
  }
  function presence() {
    const frame = envelope("presence", "server", "room", participants());
    for (const c of humans()) send(c, frame);
  }
  const userConnections = (id) =>
    [...connections.values()].filter((c) => c.user.id === id);
  function finishPending(requestId, reason) {
    const request = pending.get(requestId);
    if (!request) return;
    for (const c of userConnections(request.userId))
      error(c, reason, requestId);
    pending.delete(requestId);
  }
  async function processEvent(worker, msg) {
    if (msg.kind === "connected") {
      if (connections.size >= 64) {
        worker.postMessage({ kind: "close", id: msg.id });
        return;
      }
      const user =
        msg.userId === "bot"
          ? { id: "bot", name: "Ada · assistente de redes", role: "bot" }
          : await store.user(msg.userId);
      if (!user || (user.id === "bot" && userConnections("bot").length)) {
        worker.postMessage({ kind: "close", id: msg.id });
        return;
      }
      const history = user.id === "bot" ? [] : await store.history(user.id);
      const connection = {
        id: msg.id,
        worker,
        user,
        secure: msg.secure,
        threadId: msg.threadId,
      };
      connections.set(msg.id, connection);
      worker.postMessage({ kind: "accept", id: msg.id });
      send(
        connection,
        envelope("welcome", "server", user.id, {
          user,
          participants: participants(),
          threadId: msg.threadId,
          secure: msg.secure,
        }),
      );
      // Individual frames keep history bounded by the same 64 KiB framing limit.
      for (const frame of history)
        send(connection, { ...frame, historical: true });
      send(connection, envelope("history_end", "server", user.id, null));
      event(
        "entrada",
        `${user.name} conectado à thread ${msg.threadId} (${msg.secure ? "TLS" : "TCP sem TLS"}).`,
      );
      presence();
      return;
    }
    const c = connections.get(msg.id);
    if (!c) return;
    if (msg.kind === "disconnected") {
      connections.delete(msg.id);
      event("saída", `${c.user.name} desconectou.`);
      if (c.user.id === "bot")
        for (const id of pending.keys())
          finishPending(id, "O bot desconectou. Tente novamente.");
      presence();
      return;
    }
    const frame = msg.frame;
    if (!frame) return;
    if (frame.type === "ping") {
      send(c, envelope("pong", "server", c.user.id, null, frame.requestId));
      return;
    }
    if (frame.type === "admin_snapshot") {
      if (c.user.role !== "admin") {
        error(c, "Acesso restrito ao administrador.", frame.requestId);
        return;
      }
      send(
        c,
        envelope(
          "admin_snapshot",
          "server",
          c.user.id,
          {
            participants: participants(),
            threads: workers.map((w) => ({
              id: w.threadId,
              alive: w.threadId !== -1,
            })),
            connections: connections.size,
            messages: messageCount,
            pending: pending.size,
            uptime: Math.floor((Date.now() - started) / 1000),
            events: events.slice(-30),
            recent: recent
              .slice(-5)
              .map((m) => ({ ...m, content: m.content.slice(0, 200) })),
          },
          frame.requestId,
        ),
      );
      return;
    }
    if (c.user.id === "bot") {
      if (!["bot_response", "bot_error"].includes(frame.type)) {
        error(c, "Tipo não permitido ao bot.", frame.requestId);
        return;
      }
      const request = pending.get(frame.requestId);
      if (!request || frame.recipient !== request.userId) {
        error(
          c,
          "Solicitação do bot não corresponde ao destinatário.",
          frame.requestId,
        );
        return;
      }
      if (
        typeof frame.content !== "string" ||
        !frame.content.trim() ||
        frame.content.length > 12000
      ) {
        finishPending(frame.requestId, "Resposta inválida do bot.");
        return;
      }
      if (frame.type === "bot_error") {
        finishPending(frame.requestId, frame.content);
        return;
      }
      const response = envelope(
        "bot_response",
        "bot",
        request.userId,
        frame.content,
        frame.requestId,
      );
      await store.save(response);
      pending.delete(frame.requestId);
      messageCount++;
      for (const target of userConnections(request.userId))
        send(target, response);
      event("bot", `Resposta entregue à solicitação ${frame.requestId}.`);
      return;
    }
    if (
      !["message", "bot_request"].includes(frame.type) ||
      typeof frame.content !== "string" ||
      !frame.content.trim() ||
      frame.content.length > MAX_CONTENT ||
      typeof frame.recipient !== "string"
    ) {
      error(
        c,
        "Mensagem inválida; limite de 4.000 caracteres.",
        frame.requestId,
      );
      return;
    }
    if (seen.has(frame.requestId)) {
      error(c, "Identificador de solicitação repetido.", frame.requestId);
      return;
    }
    let type = frame.type,
      recipient = frame.recipient,
      content = frame.content.trim();
    if (
      type === "bot_request" ||
      recipient === "bot" ||
      /^@bot\b/i.test(content)
    ) {
      type = "bot_request";
      recipient = "bot";
      content = content.replace(/^@bot\s*/i, "").trim();
    }
    if (!content) {
      error(c, "Escreva uma pergunta para o bot.", frame.requestId);
      return;
    }
    const targets = userConnections(recipient);
    if (recipient !== "room" && !targets.length) {
      error(
        c,
        recipient === "bot"
          ? "Bot indisponível. Verifique a configuração da API."
          : "O destinatário está offline.",
        frame.requestId,
      );
      return;
    }
    if (
      type === "bot_request" &&
      (pending.size >= 100 ||
        [...pending.values()].some((p) => p.userId === c.user.id))
    ) {
      error(c, "Aguarde a resposta anterior do bot.", frame.requestId);
      return;
    }
    const message = envelope(
      type,
      c.user.id,
      recipient,
      content,
      frame.requestId,
    );
    await store.save(message);
    seen.set(frame.requestId, Date.now());
    if (seen.size > 10000) seen.delete(seen.keys().next().value);
    messageCount++;
    if (type === "bot_request")
      pending.set(frame.requestId, {
        userId: c.user.id,
        expires: Date.now() + 75000,
      });
    if (recipient === "room") {
      recent.push(message);
      if (recent.length > 10) recent.shift();
      for (const target of humans()) send(target, message);
    } else {
      const recipients = new Map(
        [...targets, ...userConnections(c.user.id)].map((target) => [
          target.id,
          target,
        ]),
      );
      for (const target of recipients.values()) send(target, message);
    }
    event(
      "mensagem",
      `${c.user.name}: ${type === "bot_request" ? "pergunta ao bot" : recipient === "room" ? "mensagem na sala" : "mensagem privada"} · ${frame.requestId}`,
    );
  }
  function enqueue(worker, msg) {
    if (queued >= 2048 && msg.kind === "frame") {
      worker.postMessage({ kind: "close", id: msg.id });
      return;
    }
    queued++;
    queue = queue
      .then(() => processEvent(worker, msg))
      .catch((err) => {
        event("erro", "Falha ao processar evento.");
        console.error("chat event:", err.code || err.message);
        const c = connections.get(msg.id);
        if (c)
          error(
            c,
            "Não foi possível concluir a operação.",
            msg.frame?.requestId,
          );
        else if (msg.kind === "connected")
          worker.postMessage({ kind: "close", id: msg.id });
      })
      .finally(() => queued--);
  }
  async function launch(port, secure) {
    const worker = new Worker(new URL("./worker.mjs", import.meta.url), {
      workerData: { ...config, port, secure },
    });
    workers.push(worker);
    const ready = new Promise((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error("Timeout ao iniciar thread.")),
        10000,
      );
      worker.once("error", (err) => {
        clearTimeout(timer);
        reject(err);
      });
      worker.on("message", (msg) => {
        if (msg.kind === "ready") {
          clearTimeout(timer);
          resolve(msg.port);
        } else if (msg.kind === "fatal") {
          clearTimeout(timer);
          reject(new Error(msg.error));
        } else enqueue(worker, msg);
      });
    });
    worker.on("error", (err) => event("erro", `Thread falhou: ${err.message}`));
    worker.on("exit", () => {
      if (stopping) return;
      event(
        "erro",
        `Thread encerrada; reinicie o serviço para restaurar sua capacidade.`,
      );
      for (const c of connections.values())
        if (c.worker === worker)
          enqueue(worker, { kind: "disconnected", id: c.id });
    });
    return ready;
  }
  let tlsPort = config.port,
    plainPort = config.plainPort;
  try {
    for (let i = 0; i < config.workers; i++)
      tlsPort = await launch(tlsPort, true);
    if (config.enablePlain) plainPort = await launch(plainPort, false);
  } catch (err) {
    stopping = true;
    await Promise.all(workers.map((w) => w.terminate()));
    throw err;
  }
  const sweep = setInterval(() => {
    // All shared-state mutations are serialized on the coordinator's queue.
    queue = queue.then(() => {
      for (const [id, request] of pending)
        if (request.expires < Date.now())
          finishPending(id, "O bot demorou demais. Tente novamente.");
      for (const [id, time] of seen)
        if (Date.now() - time > 600000) seen.delete(id);
    });
  }, 1000);
  return {
    tlsPort,
    plainPort,
    async close() {
      stopping = true;
      clearInterval(sweep);
      await Promise.all(workers.map((w) => w.terminate()));
      await queue;
      await store.close?.();
    },
  };
}

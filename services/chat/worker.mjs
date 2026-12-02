import net from "node:net";
import tls from "node:tls";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { parentPort, workerData, threadId } from "node:worker_threads";
import { Decoder, encode, envelope } from "../../lib/protocol.mjs";
import { verifyToken, equalSecret } from "../../lib/auth.mjs";
const sockets = new Map();
function accept(socket) {
  if (sockets.size >= 128) {
    socket.destroy();
    return;
  }
  const id = randomUUID();
  const state = {
    socket,
    authenticated: false,
    waiting: false,
    expires: 0,
    count: 0,
    window: Date.now(),
  };
  sockets.set(id, state);
  socket.setNoDelay(true);
  socket.setKeepAlive(true, 15000);
  socket.setTimeout(10000);
  const fail = () => socket.destroy();
  const decoder = new Decoder((frame) => {
    if (Date.now() - state.window > 1000) {
      state.window = Date.now();
      state.count = 0;
    }
    if (++state.count > 25) throw new Error("Limite de mensagens excedido.");
    if (!state.authenticated) {
      if (state.waiting || frame.type !== "auth")
        throw new Error("Autenticação necessária.");
      let claims;
      if (frame.content?.kind === "bot") {
        if (!equalSecret(frame.content.secret, workerData.botSecret))
          throw new Error("Bot não autorizado.");
        claims = { sub: "bot", exp: Date.now() / 1000 + 86400 };
      } else {
        claims = verifyToken(frame.content?.token, workerData.sessionSecret);
      }
      state.expires = claims.exp;
      state.waiting = true;
      parentPort.postMessage({
        kind: "connected",
        id,
        userId: claims.sub,
        secure: !!socket.encrypted,
        threadId,
      });
      return;
    }
    if (Date.now() / 1000 >= state.expires) throw new Error("Sessão expirada.");
    parentPort.postMessage({ kind: "frame", id, frame });
  });
  socket.on("data", (chunk) => {
    try {
      decoder.push(chunk);
    } catch {
      socket.end(
        encode(
          envelope(
            "error",
            "server",
            "self",
            "Protocolo, sessão ou limite inválido.",
          ),
        ),
      );
      setTimeout(fail, 200).unref();
    }
  });
  socket.on("timeout", fail);
  socket.on("error", () => {});
  socket.on("close", () => {
    sockets.delete(id);
    parentPort.postMessage({ kind: "disconnected", id });
  });
}
const server = workerData.secure
  ? tls.createServer(
      {
        key: readFileSync(workerData.key),
        cert: readFileSync(workerData.cert),
        minVersion: "TLSv1.2",
        handshakeTimeout: 10000,
      },
      accept,
    )
  : net.createServer(accept);
server.on("tlsClientError", (_error, socket) => socket.destroy());
server.on("error", (error) =>
  parentPort.postMessage({ kind: "fatal", error: error.message }),
);
server.listen(
  { host: workerData.host, port: workerData.port, reusePort: true },
  () =>
    parentPort.postMessage({
      kind: "ready",
      port: server.address().port,
      threadId,
    }),
);
parentPort.on("message", (message) => {
  const state = sockets.get(message.id);
  if (message.kind === "stop") {
    for (const { socket } of sockets.values()) socket.destroy();
    server.close(() => process.exit(0));
  }
  if (!state) return;
  if (message.kind === "accept") {
    state.authenticated = true;
    state.socket.setTimeout(90000);
  }
  if (message.kind === "close") state.socket.destroy();
  if (message.kind === "send") {
    if (state.socket.writableLength > 1024 * 1024) {
      state.socket.destroy();
      return;
    }
    state.socket.write(encode(message.frame));
  }
});
setInterval(() => {
  for (const state of sockets.values())
    if (state.expires && Date.now() / 1000 >= state.expires)
      state.socket.destroy();
}, 10000).unref();

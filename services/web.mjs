import http from "node:http";
import next from "next";
import { WebSocketServer, WebSocket } from "ws";
import { ChatClient } from "../lib/socket-client.mjs";
import { cookieToken, verifyToken } from "../lib/auth.mjs";
const dev = !process.argv.includes("--production");
const app = next({
  dev,
  hostname: "0.0.0.0",
  port: Number(process.env.PORT || 3000),
});
await app.prepare();
const server = http.createServer(app.getRequestHandler());
const wss = new WebSocketServer({ noServer: true, maxPayload: 65536 });
server.on("upgrade", (request, socket, head) => {
  if (new URL(request.url, "http://localhost").pathname !== "/socket") {
    app.getUpgradeHandler()(request, socket, head);
    return;
  }
  try {
    const origin = request.headers.origin;
    if (!origin || new URL(origin).host !== request.headers.host)
      throw new Error("Origem inválida.");
    const token = cookieToken(request.headers.cookie);
    verifyToken(token);
    wss.handleUpgrade(request, socket, head, (ws) => {
      const client = new ChatClient();
      let ready = false,
        closed = false;
      const send = (frame) => {
        if (ws.readyState === WebSocket.OPEN) {
          if (ws.bufferedAmount > 1024 * 1024) ws.close(1013, "Cliente lento");
          else ws.send(JSON.stringify(frame));
        }
      };
      client.on("frame", (frame) => {
        if (frame.type === "welcome") ready = true;
        send(frame);
      });
      client.on("error", () => ws.close(1011, "Falha na conexão TCP/TLS"));
      client.on("close", () => ws.close(1011, "Conexão TCP encerrada"));
      ws.on("close", () => {
        closed = true;
        client.close();
      });
      ws.on("error", () => client.close());
      ws.on("message", (data) => {
        try {
          if (!ready) throw new Error("Aguarde conexão.");
          const frame = JSON.parse(data.toString());
          if (
            !["message", "bot_request", "admin_snapshot", "ping"].includes(
              frame.type,
            )
          )
            throw new Error("Tipo inválido.");
          client.send(frame);
        } catch {
          ws.close(1008, "Mensagem inválida");
        }
      });
      client
        .connect({ token })
        .then(() => {
          if (closed) client.close();
        })
        .catch(() => {
          client.close();
          ws.close(1011, "Não foi possível autenticar o socket");
        });
    });
  } catch {
    socket.write("HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n");
    socket.destroy();
  }
});
server.listen(Number(process.env.PORT || 3000), "0.0.0.0", () =>
  console.log("Next.js e ponte WebSocket em :3000"),
);
for (const signal of ["SIGINT", "SIGTERM"])
  process.on(signal, () => {
    for (const ws of wss.clients) ws.close(1001);
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 3000).unref();
  });

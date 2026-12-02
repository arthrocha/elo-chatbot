import net from "node:net";
import tls from "node:tls";
import { readFileSync } from "node:fs";
import { EventEmitter } from "node:events";
import { Decoder, envelope, encode } from "./protocol.mjs";
export class ChatClient extends EventEmitter {
  constructor(options = {}) {
    super();
    this.options = options;
    this.on("error", () => {});
  }
  async connect(credentials) {
    const opts = this.options;
    const secure = opts.secure !== false;
    const host = opts.host || process.env.CHAT_HOST || "localhost";
    const port =
      opts.port ||
      Number(
        secure
          ? process.env.CHAT_PORT || 5443
          : process.env.CHAT_PLAIN_PORT || 5000,
      );
    const socket = secure
      ? tls.connect({
          host,
          port,
          servername:
            opts.servername || process.env.CHAT_TLS_SERVERNAME || "localhost",
          ca: readFileSync(opts.ca || process.env.CHAT_CA || "./certs/ca.crt"),
          rejectUnauthorized: true,
          minVersion: "TLSv1.2",
        })
      : net.connect({ host, port });
    this.socket = socket;
    socket.setNoDelay(true);
    socket.setKeepAlive(true, 15000);
    const decoder = new Decoder((frame) => this.emit("frame", frame));
    socket.on("data", (data) => {
      try {
        decoder.push(data);
      } catch (err) {
        this.emit("error", err);
        socket.destroy();
      }
    });
    socket.on("error", (err) => this.emit("error", err));
    socket.on("close", () => {
      clearInterval(this.heartbeat);
      this.emit("close");
    });
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        cleanup();
        reject(new Error("Timeout na conexão."));
        socket.destroy();
      }, 10000);
      const onError = (err) => {
        cleanup();
        reject(err);
      };
      const onClose = () => {
        cleanup();
        reject(new Error("Conexão encerrada durante autenticação."));
      };
      const onFrame = (frame) => {
        if (frame.type === "welcome") {
          cleanup();
          this.user = frame.content.user;
          resolve();
        } else if (frame.type === "error") {
          cleanup();
          reject(new Error(frame.content));
          socket.destroy();
        }
      };
      const cleanup = () => {
        clearTimeout(timer);
        this.off("frame", onFrame);
        socket.off("error", onError);
        socket.off("close", onClose);
      };
      this.on("frame", onFrame);
      socket.once("error", onError);
      socket.once("close", onClose);
      socket.once(secure ? "secureConnect" : "connect", () =>
        this.send(envelope("auth", "anonymous", "server", credentials)),
      );
    });
    this.heartbeat = setInterval(() => {
      try {
        this.send(envelope("ping", this.user.id, "server", null));
      } catch {
        this.close();
      }
    }, 25000);
    this.heartbeat.unref();
    return this;
  }
  send(frame) {
    if (!this.socket?.writable) throw new Error("Socket desconectado.");
    if (this.socket.writableLength > 1024 * 1024)
      throw new Error("Fila de envio cheia.");
    this.socket.write(encode(frame));
  }
  close() {
    clearInterval(this.heartbeat);
    this.socket?.destroy();
  }
}

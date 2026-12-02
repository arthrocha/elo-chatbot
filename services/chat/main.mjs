import { resolve } from "node:path";
import { startChatServer } from "./server.mjs";
import { PostgresStore } from "../../lib/db.mjs";
import { secret } from "../../lib/auth.mjs";
const certDir = process.env.CERT_DIR || "./certs";
if (!process.env.BOT_SECRET || process.env.BOT_SECRET.length < 32)
  throw new Error("Configure BOT_SECRET com pelo menos 32 caracteres.");
const server = await startChatServer(
  {
    host: "0.0.0.0",
    port: Number(process.env.CHAT_PORT || 5443),
    plainPort: Number(process.env.CHAT_PLAIN_PORT || 5000),
    workers: Math.max(2, Math.min(8, Number(process.env.CHAT_WORKERS || 4))),
    enablePlain: process.env.ENABLE_PLAIN_TCP === "true",
    sessionSecret: secret(),
    botSecret: process.env.BOT_SECRET,
    key: resolve(certDir, "server.key"),
    cert: resolve(certDir, "server.crt"),
  },
  new PostgresStore(),
);
console.log(
  `Chat TLS :${server.tlsPort}; threads=${process.env.CHAT_WORKERS || 4}; TCP sem TLS=${process.env.ENABLE_PLAIN_TCP === "true"}`,
);
for (const signal of ["SIGINT", "SIGTERM"])
  process.on(signal, async () => {
    await server.close();
    process.exit(0);
  });

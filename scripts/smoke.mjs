import assert from "node:assert/strict";
import https from "node:https";
import { readFileSync } from "node:fs";
import { randomBytes, createHash } from "node:crypto";
import { WebSocket } from "ws";
import { database } from "../lib/db.mjs";
import { authRequest } from "../lib/http-client.mjs";
import { ChatClient } from "../lib/socket-client.mjs";
import { envelope } from "../lib/protocol.mjs";
const base = process.env.APP_URL || "https://localhost:8443";
const ca = readFileSync(process.env.CHAT_CA || "./certs/ca.crt");
const run = Date.now().toString(36);
const accounts = [],
  clients = [],
  sockets = [];
const waitFor = async (check) => {
  const until = Date.now() + 10000;
  while (!check()) {
    if (Date.now() > until)
      throw new Error("Timeout na verificação integrada.");
    await new Promise((r) => setTimeout(r, 20));
  }
};
const request = (path, token) =>
  new Promise((resolve, reject) => {
    https
      .get(
        new URL(path, base),
        { ca, headers: token ? { Cookie: `elo_session=${token}` } : {} },
        (response) => {
          const chunks = [];
          response.on("data", (chunk) => chunks.push(chunk));
          response.on("end", () =>
            resolve({
              status: response.statusCode,
              text: Buffer.concat(chunks).toString(),
            }),
          );
        },
      )
      .on("error", reject);
  });
function connectWeb(token, origin = base) {
  const socket = new WebSocket(
    new URL("/socket", base).href.replace(/^https:/, "wss:"),
    { ca, headers: { Cookie: `elo_session=${token}`, Origin: origin } },
  );
  sockets.push(socket);
  const frames = [];
  socket.on("message", (value) => frames.push(JSON.parse(value.toString())));
  return { socket, frames };
}
try {
  assert.equal((await request("/login")).status, 200);
  assert.equal((await request("/api/auth/me")).status, 401);
  for (let i = 0; i < 3; i++) {
    const values = {
      name: `Teste integrado ${i + 1}`,
      email: `smoke.${run}.${i}@demo.local`,
      password: randomBytes(18).toString("hex"),
    };
    const account = {
      ...(await authRequest("register", values, base)),
      values,
    };
    accounts.push(account);
    const client = new ChatClient();
    clients.push(client);
    account.frames = [];
    client.on("frame", (f) => account.frames.push(f));
    await client.connect({ token: account.token });
    account.client = client;
  }
  await assert.rejects(
    () => authRequest("register", accounts[0].values, base),
    /cadastrado/,
  );
  await assert.rejects(
    () =>
      authRequest(
        "login",
        { ...accounts[0].values, password: "senha-errada-123" },
        base,
      ),
    /incorretos/,
  );
  const login = await authRequest("login", accounts[0].values, base);
  assert.equal(login.user.id, accounts[0].user.id);
  const me = await request("/api/auth/me", login.token);
  assert.equal(me.status, 200);
  assert.equal(JSON.parse(me.text).user.id, login.user.id);
  console.log(
    "Cadastro, unicidade, login, senha incorreta e cookie HTTPS: OK.",
  );
  const evil = connectWeb(login.token, "https://other.invalid");
  await new Promise((resolve, reject) => {
    evil.socket.once("error", (error) => {
      try {
        assert.match(error.message, /401/);
        resolve();
      } catch (err) {
        reject(err);
      }
    });
    evil.socket.once("open", () =>
      reject(new Error("Origem indevida aceita.")),
    );
  });
  const browser = connectWeb(login.token);
  await waitFor(() => browser.frames.some((f) => f.type === "welcome"));
  const publicMessage = envelope(
    "message",
    "forged",
    "room",
    `Verificação real PostgreSQL + WSS + TLS ${run}`,
  );
  browser.socket.send(JSON.stringify(publicMessage));
  await waitFor(() =>
    accounts.every((a) =>
      a.frames.some((f) => f.requestId === publicMessage.requestId),
    ),
  );
  assert.equal(
    accounts[1].frames.find((f) => f.requestId === publicMessage.requestId)
      .sender,
    login.user.id,
  );
  const direct = envelope(
    "message",
    "forged",
    accounts[1].user.id,
    `Privada ${run}`,
  );
  accounts[0].client.send(direct);
  await waitFor(() =>
    accounts[1].frames.some((f) => f.requestId === direct.requestId),
  );
  assert(!accounts[2].frames.some((f) => f.requestId === direct.requestId));
  const saved = await database().query(
    "SELECT request_id FROM messages WHERE request_id = ANY($1::uuid[])",
    [[publicMessage.requestId, direct.requestId]],
  );
  assert.equal(saved.rowCount, 2);
  console.log(
    "Três humanos, ponte WSS/TLS, remetente autenticado, mensagens públicas/privadas e persistência PostgreSQL: OK.",
  );
  const denied = envelope("admin_snapshot", "admin", "server", null);
  accounts[0].client.send(denied);
  await waitFor(() =>
    accounts[0].frames.some(
      (f) => f.type === "error" && f.requestId === denied.requestId,
    ),
  );
  await database().query("UPDATE users SET role='admin' WHERE id=$1", [
    accounts[0].user.id,
  ]);
  const admin = new ChatClient();
  clients.push(admin);
  const adminFrames = [];
  admin.on("frame", (f) => adminFrames.push(f));
  await admin.connect({ token: login.token });
  admin.send(envelope("admin_snapshot", login.user.id, "server", null));
  await waitFor(() => adminFrames.some((f) => f.type === "admin_snapshot"));
  const snapshot = adminFrames.find((f) => f.type === "admin_snapshot").content;
  assert(snapshot.threads.length >= 2);
  assert(snapshot.participants.every((p) => p.secure));
  console.log("Permissão administrativa, threads e TLS no painel: OK.");
  accounts[2].client.close();
  const reconnected = new ChatClient();
  clients.push(reconnected);
  const history = [];
  reconnected.on("frame", (f) => history.push(f));
  await reconnected.connect({ token: accounts[2].token });
  await waitFor(() => history.some((f) => f.type === "history_end"));
  assert(
    history.some(
      (f) => f.historical && f.requestId === publicMessage.requestId,
    ),
  );
  assert(!history.some((f) => f.requestId === direct.requestId));
  console.log("Recuperação persistida com filtro de privacidade: OK.");
  console.log(
    "Verificação integrada concluída. Nenhuma chamada à OpenAI foi feita.",
  );
} finally {
  for (const socket of sockets) socket.close();
  for (const client of clients) client.close();
  const ids = accounts.map((a) => a.user.id);
  if (ids.length) {
    await database().query(
      "DELETE FROM messages WHERE sender = ANY($1::text[]) OR recipient = ANY($1::text[])",
      [ids],
    );
    await database().query("DELETE FROM users WHERE id = ANY($1::uuid[])", [
      ids,
    ]);
    for (const a of accounts) {
      const hash = createHash("sha256").update(a.values.email).digest("hex");
      await database().query(
        "DELETE FROM auth_limits WHERE key = ANY($1::text[])",
        [[`login:${hash}`, `register:${hash}`]],
      );
    }
  }
  await database().end();
}

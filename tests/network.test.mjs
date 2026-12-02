import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { startChatServer } from "../services/chat/server.mjs";
import { ChatClient } from "../lib/socket-client.mjs";
import { signToken } from "../lib/auth.mjs";
import { envelope } from "../lib/protocol.mjs";
const key = "test-session-secret-32-characters-long";
const botSecret = "test-bot-secret-32-characters-long";
const waitFor = async (check, ms = 5000) => {
  const end = Date.now() + ms;
  while (!check()) {
    if (Date.now() > end) throw new Error("Timeout esperando evento.");
    await new Promise((r) => setTimeout(r, 15));
  }
};
class MemoryStore {
  messages = [];
  async user(id) {
    return { id, name: id, role: id === "admin" ? "admin" : "human" };
  }
  async save(frame) {
    if (
      this.messages.some(
        (m) => m.requestId === frame.requestId && m.type === frame.type,
      )
    )
      throw new Error("Duplicate");
    this.messages.push(frame);
  }
  async history(id) {
    return this.messages
      .filter(
        (m) => m.recipient === "room" || m.sender === id || m.recipient === id,
      )
      .slice(-100);
  }
}
test(
  "sockets reais: 3 humanos + bot, threads, TLS, roteamento, isolamento, falhas e controle administrativo",
  { timeout: 30000 },
  async (t) => {
    const dir = mkdtempSync(join(tmpdir(), "elo-test-"));
    const run = (args) =>
      execFileSync("openssl", args, { cwd: dir, stdio: "ignore" });
    run([
      "req",
      "-x509",
      "-newkey",
      "rsa:2048",
      "-nodes",
      "-keyout",
      "ca.key",
      "-out",
      "ca.crt",
      "-days",
      "1",
      "-subj",
      "/CN=Elo Test CA",
      "-addext",
      "basicConstraints=critical,CA:TRUE",
    ]);
    run([
      "req",
      "-newkey",
      "rsa:2048",
      "-nodes",
      "-keyout",
      "server.key",
      "-out",
      "server.csr",
      "-subj",
      "/CN=localhost",
    ]);
    writeFileSync(
      join(dir, "ext.cnf"),
      "subjectAltName=DNS:localhost\nextendedKeyUsage=serverAuth\n",
    );
    run([
      "x509",
      "-req",
      "-in",
      "server.csr",
      "-CA",
      "ca.crt",
      "-CAkey",
      "ca.key",
      "-CAcreateserial",
      "-out",
      "server.crt",
      "-days",
      "1",
      "-extfile",
      "ext.cnf",
    ]);
    run([
      "req",
      "-x509",
      "-newkey",
      "rsa:2048",
      "-nodes",
      "-keyout",
      "wrong.key",
      "-out",
      "wrong.crt",
      "-days",
      "1",
      "-subj",
      "/CN=Wrong CA",
    ]);
    let server;
    const clients = [];
    const store = new MemoryStore();
    t.after(async () => {
      for (const client of clients) client.close();
      await server?.close();
      rmSync(dir, { recursive: true, force: true });
    });
    server = await startChatServer(
      {
        host: "127.0.0.1",
        port: 0,
        plainPort: 0,
        workers: 3,
        enablePlain: true,
        sessionSecret: key,
        botSecret,
        key: join(dir, "server.key"),
        cert: join(dir, "server.crt"),
      },
      store,
    );
    async function connect(id, options = {}) {
      const client = new ChatClient({
        host: "127.0.0.1",
        port: server.tlsPort,
        ca: join(dir, "ca.crt"),
        ...options,
      });
      const frames = [];
      clients.push(client);
      client.on("frame", (f) => frames.push(f));
      await client.connect(
        id === "bot"
          ? { kind: "bot", secret: botSecret }
          : { token: signToken({ id }, key) },
      );
      return { client, frames };
    }
    const a = await connect("ana"),
      b = await connect("bruno"),
      c = await connect("carla"),
      bot = await connect("bot"),
      admin = await connect("admin");
    await waitFor(() =>
      a.frames.some((f) => f.type === "presence" && f.content.length === 5),
    );
    assert(a.frames.find((f) => f.type === "welcome").content.secure);
    const requests = [a, b, c].map((user, i) => {
      const f = envelope("message", "forged", "room", `Olá simultâneo ${i}`);
      user.client.send(f);
      return f;
    });
    await waitFor(() =>
      [a, b, c].every((u) =>
        requests.every((r) =>
          u.frames.some((f) => f.requestId === r.requestId),
        ),
      ),
    );
    assert.equal(
      b.frames.find((f) => f.requestId === requests[0].requestId).sender,
      "ana",
    );
    assert(!bot.frames.some((f) => f.type === "message"));
    const privateMessage = envelope(
      "message",
      "ana",
      "bruno",
      "segredo entre Ana e Bruno",
    );
    a.client.send(privateMessage);
    await waitFor(() =>
      b.frames.some((f) => f.requestId === privateMessage.requestId),
    );
    assert(!c.frames.some((f) => f.requestId === privateMessage.requestId));
    a.client.send(privateMessage);
    await waitFor(() =>
      a.frames.some(
        (f) => f.type === "error" && f.requestId === privateMessage.requestId,
      ),
    );
    const question = envelope("message", "ana", "room", "@bot Explique TLS");
    a.client.send(question);
    await waitFor(() =>
      bot.frames.some((f) => f.requestId === question.requestId),
    );
    assert(!b.frames.some((f) => f.requestId === question.requestId));
    bot.client.send(
      envelope(
        "bot_response",
        "bot",
        "bruno",
        "destinatário incorreto",
        question.requestId,
      ),
    );
    await waitFor(() =>
      bot.frames.some(
        (f) => f.type === "error" && f.requestId === question.requestId,
      ),
    );
    bot.client.send(
      envelope(
        "bot_response",
        "bot",
        "ana",
        "Resposta de teste do cliente socket, sem simular a API em produção.",
        question.requestId,
      ),
    );
    await waitFor(() =>
      a.frames.some(
        (f) => f.type === "bot_response" && f.requestId === question.requestId,
      ),
    );
    assert(!b.frames.some((f) => f.requestId === question.requestId));
    a.client.send(envelope("admin_snapshot", "admin", "server", null));
    await waitFor(() =>
      a.frames.some(
        (f) => f.type === "error" && /administrador/.test(f.content),
      ),
    );
    admin.client.send(envelope("admin_snapshot", "admin", "server", null));
    await waitFor(() => admin.frames.some((f) => f.type === "admin_snapshot"));
    const snapshot = admin.frames.find(
      (f) => f.type === "admin_snapshot",
    ).content;
    assert.equal(snapshot.threads.length, 4);
    assert(snapshot.threads.every((w) => w.alive));
    const wrong = new ChatClient({
      host: "127.0.0.1",
      port: server.tlsPort,
      ca: join(dir, "wrong.crt"),
    });
    clients.push(wrong);
    await assert.rejects(() =>
      wrong.connect({ token: signToken({ id: "bad" }, key) }),
    );
    const wrongHost = new ChatClient({
      host: "127.0.0.1",
      port: server.tlsPort,
      ca: join(dir, "ca.crt"),
      servername: "wrong.local",
    });
    clients.push(wrongHost);
    await assert.rejects(() =>
      wrongHost.connect({ token: signToken({ id: "bad" }, key) }),
    );
    const plain = await connect("plain", {
      secure: false,
      port: server.plainPort,
    });
    assert.equal(
      plain.frames.find((f) => f.type === "welcome").content.secure,
      false,
    );
    const marker = envelope("message", "plain", "room", "ELO-WIRESHARK-2026");
    plain.client.send(marker);
    await waitFor(() => c.frames.some((f) => f.requestId === marker.requestId));
    c.client.close();
    await waitFor(
      () =>
        a.frames.at(-1)?.type === "presence" &&
        !a.frames.at(-1).content.some((p) => p.id === "carla"),
    );
    const c2 = await connect("carla");
    await waitFor(() => c2.frames.some((f) => f.type === "history_end"));
    assert(
      c2.frames.some((f) => f.historical && f.requestId === marker.requestId),
    );
    assert(!c2.frames.some((f) => f.requestId === privateMessage.requestId));
    const outstanding = envelope(
      "bot_request",
      "ana",
      "bot",
      "Vai desconectar",
    );
    a.client.send(outstanding);
    await waitFor(() =>
      bot.frames.some((f) => f.requestId === outstanding.requestId),
    );
    bot.client.close();
    await waitFor(() =>
      a.frames.some(
        (f) => f.type === "error" && f.requestId === outstanding.requestId,
      ),
    );
  },
);

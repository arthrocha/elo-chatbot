import test from "node:test";
import assert from "node:assert/strict";
import { Decoder, encode, envelope, MAX_FRAME } from "../lib/protocol.mjs";
import {
  signToken,
  verifyToken,
  hashPassword,
  checkPassword,
} from "../lib/auth.mjs";
test("TCP: fragmentação de bytes UTF-8 e múltiplos quadros no mesmo pacote", () => {
  const frame = envelope("message", "a", "room", "Olá, conexão 🔒");
  const data = Buffer.from(encode(frame) + encode(frame));
  const frames = [];
  const decoder = new Decoder((f) => frames.push(f));
  for (const byte of data) decoder.push(Buffer.from([byte]));
  assert.deepEqual(frames, [frame, frame]);
  const combined = [];
  new Decoder((f) => combined.push(f)).push(data);
  assert.equal(combined.length, 2);
});
test("protocolo rejeita limites, JSON inválido e envelope inválido", () => {
  assert.throws(() =>
    new Decoder(() => {}).push(Buffer.alloc(MAX_FRAME + 1, 65)),
  );
  assert.throws(() => new Decoder(() => {}).push("{bad}\n"));
  assert.throws(() => new Decoder(() => {}).push("{}\n"));
});
test("sessões: integridade, expiração e assinatura; senhas scrypt", async () => {
  const key = "s".repeat(32),
    user = { id: "test" };
  const token = signToken(user, key);
  assert.equal(verifyToken(token, key).sub, user.id);
  assert.throws(() => verifyToken(token + "corrupt", key));
  assert.throws(() => verifyToken(signToken(user, key, -1), key));
  assert.throws(() => verifyToken(token, "other"));
  const hash = await hashPassword("a-password-long");
  assert(await checkPassword("a-password-long", hash));
  assert(!(await checkPassword("incorrect", hash)));
});

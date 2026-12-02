import {
  createHmac,
  randomBytes,
  scrypt as scryptCallback,
  timingSafeEqual,
} from "node:crypto";
import { promisify } from "node:util";
const scrypt = promisify(scryptCallback);
export function secret() {
  const key = process.env.SESSION_SECRET;
  if (!key || key.length < 32)
    throw new Error("Configure SESSION_SECRET com pelo menos 32 caracteres.");
  return key;
}
export function signToken(user, key = secret(), ttl = 28800) {
  const body = Buffer.from(
    JSON.stringify({ sub: user.id, exp: Math.floor(Date.now() / 1000) + ttl }),
  ).toString("base64url");
  return (
    body + "." + createHmac("sha256", key).update(body).digest("base64url")
  );
}
export function verifyToken(token, key = secret()) {
  if (typeof token !== "string" || token.length > 2048)
    throw new Error("Sessão inválida.");
  const [body, signature, extra] = token.split(".");
  const expected = createHmac("sha256", key)
    .update(body || "")
    .digest();
  const actual = Buffer.from(signature || "", "base64url");
  if (
    extra ||
    actual.length !== expected.length ||
    !timingSafeEqual(actual, expected)
  )
    throw new Error("Sessão inválida.");
  const claims = JSON.parse(Buffer.from(body, "base64url").toString());
  if (
    typeof claims.sub !== "string" ||
    !Number.isFinite(claims.exp) ||
    claims.exp <= Date.now() / 1000
  )
    throw new Error("Sessão expirada.");
  return claims;
}
export function equalSecret(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || !b) return false;
  const left = Buffer.from(a),
    right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}
export async function hashPassword(password) {
  const salt = randomBytes(16).toString("hex");
  const hash = await scrypt(password, salt, 64);
  return `scrypt:${salt}:${hash.toString("hex")}`;
}
export async function checkPassword(password, stored) {
  const [, salt, hash] = stored.split(":");
  const actual = await scrypt(password, salt, 64);
  return timingSafeEqual(actual, Buffer.from(hash, "hex"));
}
export function cookieToken(cookie = "") {
  return cookie
    .split(";")
    .map((x) => x.trim())
    .find((x) => x.startsWith("elo_session="))
    ?.slice(12);
}

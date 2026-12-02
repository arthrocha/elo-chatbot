import { randomUUID, createHash } from "node:crypto";
import { database } from "./db.mjs";
import {
  hashPassword,
  checkPassword,
  signToken,
  verifyToken,
  cookieToken,
} from "./auth.mjs";
const json = (body, status = 200, cookie) =>
  Response.json(body, {
    status,
    headers: {
      "Cache-Control": "no-store",
      ...(cookie ? { "Set-Cookie": cookie } : {}),
    },
  });
const sessionCookie = (token, age) =>
  `elo_session=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${age}${process.env.COOKIE_SECURE === "true" ? "; Secure" : ""}`;
async function limit(key, maximum) {
  await database().query("DELETE FROM auth_limits WHERE expires_at < now()");
  const { rows } = await database().query(
    "INSERT INTO auth_limits (key, attempts, expires_at) VALUES ($1,1,now() + interval '15 minutes') ON CONFLICT (key) DO UPDATE SET attempts = auth_limits.attempts + 1 RETURNING attempts",
    [key],
  );
  return rows[0].attempts <= maximum;
}
export async function handleAuth(request, context) {
  const { action } = await context.params;
  try {
    if (request.method === "GET" && action === "me") {
      try {
        const claims = verifyToken(
          cookieToken(request.headers.get("cookie") || ""),
        );
        const { rows } = await database().query(
          "SELECT id, name, email, role FROM users WHERE id = $1",
          [claims.sub],
        );
        return rows[0]
          ? json({ user: rows[0] })
          : json({ error: "Sessão inválida." }, 401);
      } catch {
        return json({ error: "Entre para continuar." }, 401);
      }
    }
    if (
      request.method !== "POST" ||
      !["login", "register", "logout"].includes(action)
    )
      return json({ error: "Não encontrado." }, 404);
    const origin = request.headers.get("origin");
    if (origin && new URL(origin).host !== request.headers.get("host"))
      return json({ error: "Origem não permitida." }, 403);
    if (action === "logout")
      return json({ ok: true }, 200, sessionCookie("", 0));
    // Bound even chunked bodies before parsing JSON.
    const reader = request.body?.getReader();
    if (!reader) return json({ error: "Corpo inválido." }, 400);
    let size = 0;
    const chunks = [];
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > 8192) {
        await reader.cancel();
        return json({ error: "Requisição muito grande." }, 413);
      }
      chunks.push(Buffer.from(value));
    }
    let body;
    try {
      body = JSON.parse(Buffer.concat(chunks).toString());
    } catch {
      return json({ error: "JSON inválido." }, 400);
    }
    const email =
      typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = body?.password;
    if (
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      email.length > 254 ||
      typeof password !== "string" ||
      password.length < 10 ||
      password.length > 128
    )
      return json(
        {
          error:
            "Informe um e-mail válido e uma senha entre 10 e 128 caracteres.",
        },
        400,
      );
    const key = createHash("sha256").update(email).digest("hex");
    if (!(await limit(`${action}:${key}`, 10)))
      return json({ error: "Muitas tentativas. Aguarde 15 minutos." }, 429);
    let user;
    if (action === "register") {
      if (!(await limit("register:global", 100)))
        return json({ error: "Limite temporário de cadastros atingido." }, 429);
      const name = typeof body.name === "string" ? body.name.trim() : "";
      if (name.length < 2 || name.length > 50)
        return json({ error: "O nome deve ter entre 2 e 50 caracteres." }, 400);
      const hash = await hashPassword(password);
      const { rows } = await database().query(
        "INSERT INTO users (id,name,email,password_hash) VALUES ($1,$2,$3,$4) RETURNING id,name,email,role",
        [randomUUID(), name, email, hash],
      );
      user = rows[0];
    } else {
      const { rows } = await database().query(
        "SELECT * FROM users WHERE email=$1",
        [email],
      );
      if (!rows[0]) {
        await hashPassword(password);
        return json({ error: "E-mail ou senha incorretos." }, 401);
      }
      if (!(await checkPassword(password, rows[0].password_hash)))
        return json({ error: "E-mail ou senha incorretos." }, 401);
      const { id, name, role } = rows[0];
      user = { id, name, role, email };
    }
    return json(
      { user },
      action === "register" ? 201 : 200,
      sessionCookie(signToken(user), 28800),
    );
  } catch (err) {
    if (err.code === "23505")
      return json({ error: "Este e-mail já está cadastrado." }, 409);
    console.error("auth:", err.code || err.message);
    return json(
      { error: "Serviço indisponível. Verifique o banco de dados." },
      503,
    );
  }
}

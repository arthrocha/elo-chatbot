import { database } from "../lib/db.mjs";
const email = process.argv[2]?.trim().toLowerCase();
if (!email) throw new Error("Uso: npm run admin -- email@exemplo.com");
const result = await database().query(
  "UPDATE users SET role='admin' WHERE email=$1 RETURNING name",
  [email],
);
console.log(
  result.rowCount
    ? `Administrador: ${result.rows[0].name}. Reconecte o chat.`
    : "Usuário não encontrado; faça o cadastro primeiro.",
);
await database().end();
if (!result.rowCount) process.exitCode = 1;

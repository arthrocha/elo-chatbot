import { readFile } from "node:fs/promises";
import { database } from "../lib/db.mjs";
await database().query(
  await readFile(new URL("../infra/schema.sql", import.meta.url), "utf8"),
);
await database().end();
console.log("Schema PostgreSQL pronto.");

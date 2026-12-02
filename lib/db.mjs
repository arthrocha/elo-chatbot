import pg from "pg";
const globalDb = globalThis;
export function database() {
  if (!process.env.DATABASE_URL) throw new Error("Configure DATABASE_URL.");
  globalDb.__eloPool ??= new pg.Pool({
    connectionString: process.env.DATABASE_URL,
    max: 10,
    connectionTimeoutMillis: 5000,
  });
  return globalDb.__eloPool;
}
export class PostgresStore {
  async user(id) {
    return (
      await database().query("SELECT id, name, role FROM users WHERE id = $1", [
        id,
      ])
    ).rows[0];
  }
  async save(frame) {
    await database().query(
      "INSERT INTO messages (request_id, type, sender, recipient, content, created_at) VALUES ($1,$2,$3,$4,$5,$6)",
      [
        frame.requestId,
        frame.type,
        frame.sender,
        frame.recipient,
        frame.content,
        frame.timestamp,
      ],
    );
  }
  async history(id) {
    const { rows } = await database().query(
      "SELECT request_id AS \"requestId\", type, sender, recipient, content, created_at AS timestamp FROM messages WHERE recipient = 'room' OR sender = $1 OR recipient = $1 ORDER BY id DESC LIMIT 100",
      [id],
    );
    return rows
      .reverse()
      .map((row) => ({
        ...row,
        version: 1,
        timestamp: row.timestamp.toISOString(),
      }));
  }
  async close() {
    await database().end();
  }
}

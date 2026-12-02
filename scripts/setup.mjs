import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
const destination = resolve(process.env.CERT_DIR || "./certs");
mkdirSync(destination, { recursive: true, mode: 0o700 });
if (!existsSync(".env")) {
  const password = randomBytes(24).toString("hex");
  writeFileSync(
    ".env",
    readFileSync(".env.example", "utf8")
      .replaceAll("CHANGE_ME", password)
      .replace(
        "SESSION_SECRET=GENERATED_BY_SETUP",
        `SESSION_SECRET=${randomBytes(32).toString("hex")}`,
      )
      .replace(
        "BOT_SECRET=GENERATED_BY_SETUP",
        `BOT_SECRET=${randomBytes(32).toString("hex")}`,
      ),
    { mode: 0o600 },
  );
  console.log(".env criado com segredos aleatórios.");
}
if (
  !existsSync(resolve(destination, "server.crt")) ||
  process.argv.includes("--renew-cert")
) {
  const run = (args) =>
    execFileSync("openssl", args, { cwd: destination, stdio: "ignore" });
  if (!existsSync(resolve(destination, "ca.crt"))) {
    run([
      "req",
      "-x509",
      "-newkey",
      "rsa:3072",
      "-nodes",
      "-keyout",
      "ca.key",
      "-out",
      "ca.crt",
      "-days",
      "365",
      "-sha256",
      "-subj",
      "/CN=Elo Local Test CA",
      "-addext",
      "basicConstraints=critical,CA:TRUE",
      "-addext",
      "keyUsage=critical,keyCertSign,cRLSign",
    ]);
  }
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
    resolve(destination, "extensions.cnf"),
    "subjectAltName=DNS:localhost,DNS:chat-server,DNS:proxy,IP:127.0.0.1\nbasicConstraints=critical,CA:FALSE\nkeyUsage=critical,digitalSignature,keyEncipherment\nextendedKeyUsage=serverAuth\n",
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
    "90",
    "-sha256",
    "-extfile",
    "extensions.cnf",
  ]);
  console.log(
    `Certificados gerados em ${destination}. Servidor: validade de 90 dias.`,
  );
}
console.log(
  "Preencha OPENAI_API_KEY no .env e execute docker compose up --build -d.",
);

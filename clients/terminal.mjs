import readline from "node:readline/promises";
import { Writable } from "node:stream";
import { ChatClient } from "../lib/socket-client.mjs";
import { authRequest } from "../lib/http-client.mjs";
import { envelope } from "../lib/protocol.mjs";
let mute = false;
const output = new Writable({
  write(chunk, _encoding, done) {
    if (!mute) process.stdout.write(chunk);
    done();
  },
});
const prompt = readline.createInterface({
  input: process.stdin,
  output,
  terminal: true,
});
const email = await prompt.question("E-mail: ");
process.stdout.write("Senha: ");
mute = true;
const password = await prompt.question("");
mute = false;
process.stdout.write("\n");
prompt.close();
const { token, user } = await authRequest("login", { email, password });
const plain = process.argv.includes("--plain");
if (plain)
  console.log(
    "MODO DE LABORATÓRIO: TCP sem criptografia. Use apenas contas descartáveis.",
  );
const client = new ChatClient({ secure: !plain });
client.on("frame", (frame) => {
  if (["message", "bot_request", "bot_response", "error"].includes(frame.type))
    console.log(
      `\n[${frame.type}] ${frame.sender} → ${frame.recipient} [${frame.requestId.slice(0, 8)}]: ${frame.content}`,
    );
  if (frame.type === "presence")
    console.log(
      "\nOnline:",
      frame.content.map((p) => `${p.name} (${p.id})`).join(", "),
    );
});
client.on("error", (err) => console.error(err.message));
await client.connect({ token });
console.log(
  `Conectado como ${user.name}. Envie texto à sala, @bot pergunta, /dm UUID texto ou /sair.`,
);
const terminal = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
  prompt: "> ",
});
client.once("close", () => {
  console.log("\nConexão encerrada. Execute npm run client para reconectar.");
  terminal.close();
});
terminal.prompt();
terminal.on("line", (line) => {
  const content = line.trim();
  if (content === "/sair") {
    terminal.close();
    client.close();
    return;
  }
  if (!content) {
    terminal.prompt();
    return;
  }
  const direct = /^\/dm\s+(\S+)\s+([\s\S]+)/.exec(content);
  try {
    client.send(
      envelope(
        "message",
        user.id,
        direct?.[1] || "room",
        direct?.[2] || content,
      ),
    );
  } catch (err) {
    console.error(err.message);
  }
  terminal.prompt();
});
terminal.on("close", () => client.close());

import test from "node:test";
import assert from "node:assert/strict";
import { Assistant, INSTRUCTIONS } from "../services/bot/assistant.mjs";
test("contrato HTTP, histórico limitado e contexto isolado por usuário (HTTP substituído apenas neste teste)", async () => {
  const calls = [];
  const assistant = new Assistant({
    apiKey: "test-only",
    fetchFn: async (url, options) => {
      calls.push({ url, options, body: JSON.parse(options.body) });
      return {
        ok: true,
        json: async () => ({
          output: [
            { content: [{ type: "output_text", text: "resposta de teste" }] },
          ],
        }),
      };
    },
  });
  for (let i = 0; i < 7; i++) await assistant.answer("ana", `Pergunta ${i}`);
  await assistant.answer("bruno", "Primeira pergunta");
  assert.equal(assistant.histories.get("ana").length, 8);
  assert.equal(calls.at(-1).body.input.length, 1);
  assert.equal(calls[0].body.instructions, INSTRUCTIONS);
  assert.equal(calls[0].body.store, false);
  assert.equal(calls[0].url, "https://api.openai.com/v1/responses");
  assert.equal(calls[0].options.headers.Authorization, "Bearer test-only");
  assert.equal(calls[0].body.model, "gpt-4.1-mini");
});
test("erros da API não viram respostas falsas e não contaminam o histórico", async () => {
  const assistant = new Assistant({
    apiKey: "test",
    fetchFn: async () => ({ ok: false, status: 429 }),
  });
  await assert.rejects(() => assistant.answer("ana", "Olá"), /limite/);
  assert.equal(assistant.histories.size, 0);
});

test("429 distingue saldo, cota e limites de gastos sem sugerir repetição imediata", async () => {
  const cases = [
    ["credit_balance_exhausted", /saldo.*acabou/i],
    ["insufficient_quota", /sem cota disponível/i],
    ["project_spend_limit_exceeded", /projeto.*limite de gastos/i],
    ["organization_spend_limit_exceeded", /organização.*limite de gastos/i],
    ["organization_usage_limit_exceeded", /cota de uso/i],
    ["unknown_code", /sem cota disponível/i],
  ];
  for (const [code, expected] of cases) {
    const assistant = new Assistant({
      apiKey: "test",
      fetchFn: async () => ({
        ok: false,
        status: 429,
        json: async () => ({
          error: {
            code,
            type: "insufficient_quota",
            message: "RAW_SENSITIVE_VALUE",
          },
        }),
      }),
    });
    await assert.rejects(
      () => assistant.answer("ana", "Pergunta"),
      (error) => {
        assert.match(error.message, expected);
        assert.equal(error.code, code);
        assert(!error.message.includes("RAW_SENSITIVE_VALUE"));
        assert.equal(error.name, "OpenAIAPIError");
        return true;
      },
    );
    assert.equal(assistant.histories.size, 0);
  }
});

test("429 temporário informa Retry-After e preserva o contexto anterior", async () => {
  const assistant = new Assistant({
    apiKey: "test",
    fetchFn: async () => ({
      ok: false,
      status: 429,
      headers: new Headers({ "retry-after": "30", "x-request-id": "req_test" }),
      json: async () => ({
        error: { code: "rate_limit_exceeded", type: "rate_limit_error" },
      }),
    }),
  });
  const history = [
    { role: "user", content: "Anterior" },
    { role: "assistant", content: "Resposta" },
  ];
  assistant.histories.set("ana", history);
  await assert.rejects(
    () => assistant.answer("ana", "Continuação"),
    (error) => {
      assert.match(error.message, /30 segundos/);
      assert.equal(error.providerRequestId, "req_test");
      return true;
    },
  );
  assert.deepEqual(assistant.histories.get("ana"), history);
});

test("respostas sem JSON e erros de autenticação não expõem a mensagem bruta", async () => {
  for (const status of [401, 429, 503]) {
    const assistant = new Assistant({
      apiKey: "test",
      fetchFn: async () => ({
        ok: false,
        status,
        json: async () => {
          if (status === 429) throw new SyntaxError("HTML_SENSITIVE_VALUE");
          return { error: { message: "API_KEY_SENSITIVE_VALUE" } };
        },
      }),
    });
    await assert.rejects(
      () => assistant.answer("ana", "Oi"),
      (error) => {
        assert(!error.message.includes("SENSITIVE_VALUE"));
        assert.equal(error.status, status);
        if (status === 429)
          assert.match(error.message, /Não foi possível identificar/);
        if (status === 401) assert.match(error.message, /chave configurada/);
        if (status === 503)
          assert.match(error.message, /temporariamente indisponível/);
        return true;
      },
    );
  }
});

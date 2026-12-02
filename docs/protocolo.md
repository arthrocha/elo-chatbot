# Protocolo Elo v1

## Transporte e enquadramento

TCP via `node:net`, protegido por TLS via `node:tls` na porta 5443. A porta 5000 é opcional e serve somente à execução de referência sem TLS. O formato é **JSON Lines**: cada quadro é um objeto JSON UTF-8 seguido pelo byte LF (`0x0a`). Quebras de linha no conteúdo são escapadas por `JSON.stringify`.

TCP não preserva fronteiras de mensagens. O `Decoder` acumula **bytes**, preserva caracteres UTF-8 fragmentados, extrai vários quadros por leitura e limita cada quadro a 65.536 bytes. JSON ou envelope inválido encerra a conexão. A entrada humana contém no máximo 4.000 caracteres; a resposta do bot, 12.000. O cliente não pode enviar tipos arbitrários para obter privilégios.

## Envelope

```json
{
  "version": 1,
  "type": "message",
  "sender": "uuid-do-usuario",
  "recipient": "room",
  "content": "Olá, turma!",
  "requestId": "d4a44c36-873d-4dba-b59a-996e62394b34",
  "timestamp": "2026-12-02T13:00:00.000Z"
}
```

| Campo       | Contrato                                                                                                               |
| ----------- | ---------------------------------------------------------------------------------------------------------------------- |
| `version`   | Número `1`; validado pelo decodificador.                                                                               |
| `type`      | Tipo da operação, validado conforme identidade e estado da conexão.                                                    |
| `sender`    | Identificador lógico. **O servidor substitui o remetente pela identidade autenticada**, sem confiar no valor recebido. |
| `recipient` | `room`, `server`, `bot` ou UUID do usuário.                                                                            |
| `content`   | Texto de mensagem; objeto estruturado em autenticação/presença/monitoramento.                                          |
| `requestId` | UUID gerado pelo cliente; obrigatório. Respostas e erros reutilizam o ID da solicitação.                               |
| `timestamp` | ISO 8601 UTC; o servidor define o horário nas mensagens roteadas.                                                      |

## Autenticação e ciclo de vida

1. O humano se cadastra/entra por HTTPS e recebe cookie `elo_session`, HttpOnly, SameSite=Strict, Secure no Compose, válido por oito horas. A senha usa scrypt com salt aleatório.
2. O cliente abre um socket TLS e valida CA, validade e nome do servidor.
3. O primeiro quadro, em até dez segundos, deve ser `auth`, com `content: {"token":"..."}`. A sessão tem payload `{sub,exp}` assinado com HMAC-SHA256; **não é JWT**. O worker verifica assinatura e expiração; o coordenador consulta o usuário e seu papel no PostgreSQL.
4. O bot usa `auth` com `content: {"kind":"bot","secret":"..."}`. Só o segredo específico do bot concede a identidade reservada `bot`; sua conexão é renovada em até 24 horas.
5. O servidor envia `welcome`, até 100 quadros históricos visíveis ao usuário (marcados `historical:true`) e `history_end`, seguido de atualizações `presence`.
6. Clientes enviam `ping` a cada 25 segundos; recebem `pong`. Conexão sem atividade por 90 segundos é encerrada. Expiração da sessão também encerra o socket.
7. Em saída ou falha, o worker notifica o coordenador; o participante é removido e a presença atualizada. Várias conexões do mesmo usuário são agrupadas na lista, mas recebem individualmente as mensagens.

O identificador exposto no frontend é informativo; a ponte usa o cookie e nunca aceita uma identidade enviada pelo navegador como credencial.

## Tipos

| Tipo             | Direção                      | Conteúdo / comportamento                                                                            |
| ---------------- | ---------------------------- | --------------------------------------------------------------------------------------------------- |
| `auth`           | Cliente → servidor           | Credencial humana ou segredo do bot; só antes da autenticação.                                      |
| `welcome`        | Servidor → cliente           | Usuário, participantes, ID real da thread e estado TLS.                                             |
| `history_end`    | Servidor → humano            | Final da carga inicial; conteúdo nulo.                                                              |
| `presence`       | Servidor → humanos           | Lista de participantes, papel, proteção, número de conexões e threads.                              |
| `message`        | Humano → servidor → humanos  | Público para `room` ou privado para um usuário online, com eco para todas as conexões do remetente. |
| `bot_request`    | Humano → servidor → bot      | Pergunta privada; também enviada ao próprio solicitante como confirmação.                           |
| `bot_response`   | Bot → servidor → solicitante | Exige `requestId` pendente e destinatário correspondente. Persistida antes da entrega.              |
| `bot_error`      | Bot → servidor               | Erro de serviço, convertido em `error` para o solicitante.                                          |
| `admin_snapshot` | Admin ↔ servidor             | Solicitação com conteúdo nulo; resposta com métricas, threads, eventos e trechos públicos.          |
| `ping` / `pong`  | Cliente ↔ servidor           | Sinal de atividade.                                                                                 |
| `error`          | Servidor → cliente           | Texto legível; mantém o `requestId` quando relacionado a uma solicitação.                           |

`@bot pergunta`, `recipient:"bot"` ou `type:"bot_request"` são normalizados para uma solicitação privada ao bot. A menção não publica a pergunta na sala.

## Correlação, entrega e concorrência

O coordenador guarda `requestId → usuário, prazo` das solicitações ao bot. Só o cliente autenticado como bot pode responder. A resposta só é encaminhada quando o ID existe e o destinatário coincide. Um humano tem no máximo uma solicitação pendente; o prazo é 75 segundos. Queda do bot libera os pendentes com erro.

O servidor grava uma mensagem antes de encaminhá-la. O eco do servidor funciona como confirmação de recebimento/persistência; **não é confirmação de leitura pelo destinatário**. IDs repetidos são rejeitados em memória e pela restrição PostgreSQL `UNIQUE(request_id,type)`. Não há promessa de entrega exatamente uma vez: uma falha entre persistir e enviar pode exigir reconexão para recuperar o histórico. A interface não reenvia mensagens automaticamente.

Histórico de recuperação: as últimas 100 mensagens visíveis, públicas ou privadas envolvendo o usuário; até 500 são mantidas na tela. O cliente deduplica por `(requestId,type)`. Esse histórico do chat é independente do contexto curto da LLM.

## Limites e erros

- Até 64 conexões autenticadas; até 128 sockets por worker durante admissão/autenticação.
- Até 25 quadros/segundo por conexão, incluindo controle.
- Fila do coordenador limitada a 2.048 quadros; eventos de desconexão continuam sendo processados para não deixar participantes fantasmas.
- Mais de 1 MiB pendente de escrita encerra clientes lentos.
- Bot: até oito chamadas HTTP simultâneas, uma por usuário; timeout HTTP de 45 segundos.
- `admin_snapshot` revela somente trechos de 200 caracteres das últimas cinco mensagens públicas e os últimos 30 eventos. Eventos não armazenam conteúdo privado.
- Offline, erro de API, duplicidade, falta de permissão e banco indisponível produzem erro explícito.

Os metadados de eventos e as métricas são mantidos em memória, limitados, e reiniciam com o serviço. Usuários e mensagens persistem no PostgreSQL.

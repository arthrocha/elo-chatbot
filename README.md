# Elo — chat acadêmico com Next.js, TCP, threads e ChatGPT

Aplicação cliente-servidor implementada em **JavaScript/TypeScript no ecossistema Node.js**. Next.js cuida da interface, cadastro e login; o servidor de mensagens usa diretamente `node:net`, `node:tls` e `node:worker_threads`. O bot é outro cliente TCP/TLS e consulta a API da OpenAI de verdade.

## Executar com Docker Compose

Pré-requisitos: Node.js 24+, npm, OpenSSL e Docker Compose v2 com Docker Desktop/Engine **em execução**, usando contêineres Linux.

```bash
npm ci
npm run setup
```

O setup cria `.env` com senhas e segredos aleatórios e gera uma autoridade certificadora de teste em `certs/`. Não sobrescreve um `.env` existente. Edite **apenas no seu ambiente** a configuração:

```dotenv
OPENAI_API_KEY=sua_chave_da_api_openai
OPENAI_MODEL=gpt-4.1-mini
```

A chave é usada exclusivamente pelo serviço `bot`. Uma assinatura do aplicativo ChatGPT não substitui uma chave e créditos de API. Sem a chave, o chat humano funciona e o bot informa a configuração ausente nos logs, sem simular respostas.

```bash
docker compose up --build -d
docker compose ps
docker compose logs -f chat-server bot
```

Importe `certs/ca.crt` como autoridade confiável **no navegador de teste** e abra **https://localhost:8443**. Não desative a validação de certificados. Os clientes Node já confiam explicitamente nesse arquivo. Veja [TLS e Wireshark](docs/tls-wireshark.md).

Serviços:

| Serviço       | Função                                        | Acesso local                   |
| ------------- | --------------------------------------------- | ------------------------------ |
| `postgres`    | Usuários, mensagens e limites de autenticação | `127.0.0.1:5432`               |
| `chat-server` | Threads com sockets TCP/TLS                   | `127.0.0.1:5443`               |
| `web`         | Next.js + ponte WebSocket/TCP                 | Apenas rede interna do Compose |
| `bot`         | Cliente TLS + API OpenAI                      | Conexão de saída               |
| `proxy`       | HTTPS e WSS do navegador                      | `https://localhost:8443`       |

A porta `5000` fica sem listener na configuração padrão. É habilitada apenas para a demonstração sem criptografia. Os mapeamentos publicados estão limitados ao próprio computador; a rede interna do Compose não representa criptografia de ponta a ponta: nginx termina o HTTPS e encaminha HTTP ao Next.js.

## Usar a aplicação

1. Abra `/cadastro`, cadastre nome, e-mail e senha de 10 a 128 caracteres. O login está em `/login`.
2. Em `/chat`, envie mensagens à **Sala da turma** ou selecione um participante online para conversar em particular.
3. Selecione **Ada**, ou escreva `@bot Como o TCP funciona?`. Pergunta e resposta do bot ficam privadas para o solicitante, mesmo quando o comando parte da sala.

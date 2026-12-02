# TLS, certificados e comparação no Wireshark

## Configuração

`npm run setup` usa OpenSSL para gerar uma CA local RSA de 3072 bits, válida por 365 dias, e um certificado RSA de 2048 bits para o servidor, válido por 90 dias. Os SANs incluem `localhost`, `chat-server`, `proxy` e `127.0.0.1`. O certificado tem uso `serverAuth`; a CA tem `keyCertSign`. TLS 1.2 é o mínimo permitido.

Arquivos em `certs/`, ignorados pelo Git e pelo build Docker:

| Arquivo      | Uso                                                                             |
| ------------ | ------------------------------------------------------------------------------- |
| `ca.crt`     | Autoridade pública explicitamente confiada pelos clientes.                      |
| `ca.key`     | Chave privada da CA; permanece no host e nunca é montada nos serviços.          |
| `server.crt` | Certificado público do chat/proxy, assinado pela CA.                            |
| `server.key` | Chave privada; montada somente no chat-server e nginx, em modo somente leitura. |

Os clientes humanos Node, bot e ponte usam `tls.connect({ca,servername,rejectUnauthorized:true,minVersion:'TLSv1.2'})`. Não existe opção que desative a verificação no modo TLS. Dentro do Compose o nome verificado é `chat-server`; no host é `localhost`.

Para o navegador, importe **apenas `ca.crt`** nas autoridades confiáveis do navegador/perfil de teste (ou no repositório de certificados do sistema usado pelo navegador). No Windows, a importação manual pode ser feita com:

```powershell
certutil -user -addstore Root certs\ca.crt
```

Use uma autoridade exclusivamente de laboratório e remova essa confiança ao encerrar a atividade. Não avance por uma exceção de segurança nem use `NODE_TLS_REJECT_UNAUTHORIZED=0`, `rejectUnauthorized:false` ou `curl -k` como procedimento de validação.

## Validar explicitamente

```bash
openssl verify -CAfile certs/ca.crt -verify_hostname localhost certs/server.crt
openssl x509 -in certs/server.crt -noout -subject -issuer -dates -ext subjectAltName
openssl s_client -connect localhost:5443 -servername localhost \
  -CAfile certs/ca.crt -verify_return_error -verify_hostname localhost
curl --cacert certs/ca.crt https://localhost:8443/login
```

O resultado do `verify` deve ser `OK`. Nos testes automatizados, uma CA diferente e um nome de servidor diferente são rejeitados. Isso demonstra validação de confiança **e** de identidade, além da existência de criptografia.

Se o certificado de servidor expirar, execute `npm run setup -- --renew-cert` e reinicie o servidor e o proxy. Esse procedimento preserva a CA existente. Se a própria CA estiver expirada, gere uma nova autoridade em um diretório separado, substitua os arquivos e atualize explicitamente a confiança nos clientes; não desative a validação.

## Captura de referência sem TLS

Este modo é desligado por padrão. Use somente contas descartáveis: além do conteúdo, o token de autenticação trafega em texto claro nessa execução.

1. Defina `ENABLE_PLAIN_TCP=true` no `.env`.
2. Recrie o serviço:

```bash
docker compose up -d --force-recreate chat-server
```

3. No Wireshark, capture na interface que carrega o tráfego local. Em Linux, normalmente `lo` ao acessar portas publicadas em localhost; no Windows, o adaptador de captura de loopback do Npcap. Em WSL/Docker Desktop a interface pode variar: confirme pela presença dos pacotes SYN das portas escolhidas. Não assuma que `eth0` terá o tráfego publicado no host.
4. Use o filtro de captura `tcp port 5000 or tcp port 5443`.
5. Faça login com uma conta de teste:

```bash
npm run client -- --plain
```

6. Envie exatamente:

```text
ELO-WIRESHARK-2026
```

7. Aplique o filtro de exibição `tcp.port == 5000`. Selecione um pacote dessa conexão e use **Follow → TCP Stream**. O JSON, os campos `sender`, `recipient`, `requestId` e o conteúdo conhecido ficam legíveis.
8. Anote o número real de `tcp.stream` da sua captura e salve como `referencia-tcp.pcapng`. Números de fluxo dependem da captura e não são fixos.

## Captura correspondente com TLS

1. Encerre o cliente anterior com `/sair`.
2. Inicie uma nova captura ou mantenha a mesma com ambas as portas.
3. Execute `npm run client` (sem `--plain`) e envie **a mesma mensagem** `ELO-WIRESHARK-2026`.
4. Use `tcp.port == 5443` e encontre o novo `tcp.stream`. Se necessário, use **Decode As → TLS** para a porta 5443.
5. Identifique o handshake e os registros TLS Application Data. O acompanhamento do TCP Stream mostrará dados cifrados; não revelará o JSON nem a mensagem conhecida.
6. Salve como `protegido-tls.pcapng`. Registre o número do fluxo e tire capturas de tela das duas comparações.

TLS autentica o servidor e protege confidencialidade e integridade dos registros com criptografia autenticada negociada no handshake. IPs, portas, tamanhos e tempos ainda são observáveis; a ausência do texto legível não oculta esses metadados. O projeto não configura exportação das chaves de sessão. Se alguém exportar e fornecer essas chaves ao Wireshark, a ferramenta poderá descriptografar tráfego correspondente; isso não é o cenário da demonstração.

O canal medido aqui é **cliente Node ↔ servidor de chat**. No navegador, há WSS até o nginx, HTTP/WS na rede interna até Next.js e um socket TLS da ponte até o servidor. Portanto não se trata de criptografia ponta a ponta entre usuários.

## Evidência a incluir no relatório

| Execução   | Mensagem enviada     | Filtro             | Fluxo observado      | Resultado esperado                                  |
| ---------- | -------------------- | ------------------ | -------------------- | --------------------------------------------------- |
| Referência | `ELO-WIRESHARK-2026` | `tcp.port == 5000` | Preencher com o real | JSON legível no TCP Stream                          |
| Protegida  | `ELO-WIRESHARK-2026` | `tcp.port == 5443` | Preencher com o real | Handshake + TLS Application Data, sem texto legível |

As capturas não foram produzidas automaticamente na implementação. Preencha os campos e anexe as imagens **após executar a demonstração**; não invente números de fluxo.

Ao terminar, restaure `ENABLE_PLAIN_TCP=false` e recrie `chat-server`. Capturas sem TLS podem conter credenciais descartáveis e não devem ser publicadas junto ao código.

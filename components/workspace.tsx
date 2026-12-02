"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import {
  Activity,
  ArrowUp,
  CheckCheck,
  ChevronRight,
  CircleHelp,
  Cpu,
  Hash,
  LockKeyhole,
  LogOut,
  Menu,
  MessagesSquare,
  Search,
  Server,
  ShieldCheck,
  Sparkles,
  Users,
  Wifi,
  X,
} from "lucide-react";
import { useChat } from "@/lib/use-chat";
import MessageBody from "@/components/message-body";
import type { Participant, Snapshot } from "@/lib/types";
const time = (date: string) =>
  new Date(date).toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
  });
const initials = (name: string) =>
  name
    .split(" ")
    .slice(0, 2)
    .map((s) => s[0])
    .join("")
    .toUpperCase();
function Avatar({
  name,
  bot = false,
  small = false,
}: {
  name: string;
  bot?: boolean;
  small?: boolean;
}) {
  return (
    <span
      className={`avatar ${bot ? "bot-avatar" : ""} ${small ? "small" : ""}`}
    >
      {bot ? <Sparkles size={small ? 17 : 21} /> : initials(name)}
    </span>
  );
}
export default function Workspace({ admin = false }: { admin?: boolean }) {
  const chat = useChat(admin);
  const [target, setTarget] = useState("room"),
    [draft, setDraft] = useState(""),
    [search, setSearch] = useState(""),
    [mobile, setMobile] = useState(false),
    [help, setHelp] = useState(false);
  const end = useRef<HTMLDivElement>(null),
    input = useRef<HTMLTextAreaElement>(null);
  const humans = chat.participants.filter((p) => p.role !== "bot");
  const bot = target === "bot";
  const participant = chat.participants.find((p) => p.id === target);
  const title =
    target === "room"
      ? "Sala da turma"
      : bot
        ? "Ada"
        : participant?.name || "Conversa privada";
  const visible = chat.messages
    .filter((m) =>
      target === "room"
        ? m.recipient === "room"
        : bot
          ? m.type === "bot_request" || m.type === "bot_response"
          : m.type === "message" &&
            ((m.sender === chat.user?.id && m.recipient === target) ||
              (m.sender === target && m.recipient === chat.user?.id)),
    )
    .filter(
      (m) =>
        !search ||
        String(m.content).toLowerCase().includes(search.toLowerCase()),
    );
  useEffect(() => {
    end.current?.scrollIntoView({ behavior: "smooth" });
  }, [visible.length, target, chat.pending]);
  function select(id: string) {
    setTarget(id);
    setSearch("");
    setMobile(false);
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!draft.trim()) return;
    const id = chat.send(bot ? "bot_request" : "message", target, draft.trim());
    if (id) {
      if (/^@bot\b/i.test(draft)) setTarget("bot");
      setDraft("");
      input.current?.focus();
    }
  }
  return (
    <main className="workspace">
      <aside className="rail">
        <Link href="/chat" className="rail-brand" aria-label="Elo, início">
          <MessagesSquare size={26} />
        </Link>
        <div className="rail-links">
          <Link
            href="/chat"
            className={!admin ? "rail-link active" : "rail-link"}
            aria-label="Conversas"
            title="Conversas"
          >
            <MessagesSquare size={22} />
          </Link>
          {chat.user?.role === "admin" && (
            <Link
              href="/servidor"
              className={admin ? "rail-link active" : "rail-link"}
              aria-label="Painel do servidor"
              title="Painel do servidor"
            >
              <Server size={22} />
            </Link>
          )}
        </div>
        <button
          className="rail-link"
          onClick={() => setHelp(true)}
          aria-label="Ajuda"
          title="Ajuda"
        >
          <CircleHelp size={22} />
        </button>
        <button
          className="rail-link"
          onClick={chat.logout}
          aria-label="Sair"
          title="Sair"
        >
          <LogOut size={21} />
        </button>
        <span className="rail-user" title={chat.user?.name}>
          {chat.user ? initials(chat.user.name) : "…"}
        </span>
      </aside>
      <aside className={`sidebar ${mobile ? "mobile-open" : ""}`}>
        <div className="sidebar-heading">
          <Link className="brand dark-brand" href="/chat">
            elo<span className="brand-dot">.</span>
          </Link>
          <span className="workspace-badge">CAMPUS</span>
          <button
            className="icon-button mobile-only"
            onClick={() => setMobile(false)}
            aria-label="Fechar menu"
          >
            <X size={20} />
          </button>
        </div>
        <div className="space-title">
          Seu espaço de conexão<span>Aprender começa com uma conversa.</span>
        </div>
        <div className="sidebar-section-label">
          CONVERSAS<span>{humans.length} online</span>
        </div>
        <button
          className={`channel ${!admin && target === "room" ? "selected" : ""}`}
          onClick={() =>
            admin ? window.location.assign("/chat") : select("room")
          }
        >
          <span className="channel-symbol">
            <Hash size={22} />
          </span>
          <span>
            <strong>Sala da turma</strong>
            <small>Todo mundo na mesma conversa</small>
          </span>
        </button>
        <div className="sidebar-section-label section-gap">
          SUA ASSISTENTE<span className="ai-label">IA</span>
        </div>
        <button
          className={`channel ${!admin && bot ? "selected" : ""}`}
          onClick={() => {
            if (admin) window.location.assign("/chat");
            else select("bot");
          }}
        >
          <Avatar name="Ada" bot />
          <span>
            <strong>
              Ada{" "}
              <span
                className={`online-dot ${chat.participants.some((p) => p.id === "bot") ? "is-online" : ""}`}
              />
            </strong>
            <small>Redes, código e boas perguntas</small>
          </span>
        </button>
        <div className="sidebar-section-label section-gap">
          PESSOAS
          <Users size={15} />
        </div>
        <div className="people-list">
          {humans
            .filter((p) => p.id !== chat.user?.id)
            .map((p) => (
              <button
                key={p.id}
                className={`channel person ${target === p.id && !admin ? "selected" : ""}`}
                onClick={() =>
                  admin ? window.location.assign("/chat") : select(p.id)
                }
              >
                <Avatar name={p.name} small />
                <span>
                  <strong>{p.name}</strong>
                  <small>Disponível para conversar</small>
                </span>
                <span className="online-dot is-online" />
              </button>
            ))}
          {humans.filter((p) => p.id !== chat.user?.id).length === 0 && (
            <p className="sidebar-empty">
              As pessoas conectadas aparecem por aqui.
            </p>
          )}
        </div>
        <div className="sidebar-bottom">
          <div className="connection-line">
            <Wifi size={16} />
            <strong>{chat.status}</strong>
            <span
              className={`online-dot ${chat.status === "Conectado" ? "is-online" : ""}`}
            />
          </div>
          <small>
            {chat.secure
              ? "Conexão protegida de ponta a servidor"
              : "Aguardando canal seguro HTTPS + TLS"}
          </small>
        </div>
      </aside>
      <section className="main-panel">
        <header className="workspace-header">
          <div className="header-title">
            <button
              className="icon-button mobile-only"
              onClick={() => setMobile(true)}
              aria-label="Abrir menu"
            >
              <Menu size={22} />
            </button>
            <span className="header-icon">
              {admin ? (
                <Server size={23} />
              ) : bot ? (
                <Sparkles size={23} />
              ) : target === "room" ? (
                <Hash size={25} />
              ) : (
                <MessagesSquare size={23} />
              )}
            </span>
            <div>
              <h1>
                {admin ? "Visão do servidor" : title}
                {bot && !admin && (
                  <span className="ai-label">ASSISTENTE IA</span>
                )}
              </h1>
              <p>
                {admin
                  ? "Acompanhe as conexões e a atividade da sua rede"
                  : bot
                    ? "Sua tutora de redes e programação concorrente"
                    : target === "room"
                      ? `${humans.length} participantes online · espaço compartilhado`
                      : "Uma conversa só de vocês"}
              </p>
            </div>
          </div>
          <div className="header-actions">
            {chat.secure && (
              <span className="secure-pill">
                <ShieldCheck size={14} />
                Canal seguro
              </span>
            )}
            {!admin && (
              <label className="search-box">
                <Search size={17} />
                <input
                  aria-label="Buscar nesta conversa"
                  placeholder="Buscar na conversa"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </label>
            )}
          </div>
        </header>
        {chat.error && (
          <div className="error-banner" role="alert">
            {chat.error}
            <button
              className="icon-button"
              aria-label="Dispensar aviso"
              onClick={() => chat.setError("")}
            >
              <X size={16} />
            </button>
          </div>
        )}
        {admin ? (
          chat.user && chat.user.role !== "admin" ? (
            <div className="empty-state">
              <LockKeyhole size={35} />
              <h2>Acesso ao servidor</h2>
              <p>Esta área está disponível apenas para administradores.</p>
              <Link className="primary-button" href="/chat">
                Voltar para as conversas
              </Link>
            </div>
          ) : (
            <Dashboard data={chat.snapshot} />
          )
        ) : (
          <>
            <div className="chat-body">
              <div className="conversation-intro">
                <div className={`intro-icon ${bot ? "intro-bot" : ""}`}>
                  {bot ? (
                    <Sparkles size={29} />
                  ) : target === "room" ? (
                    <Hash size={32} />
                  ) : (
                    <MessagesSquare size={29} />
                  )}
                </div>
                <h2>
                  {bot
                    ? "Uma boa pergunta muda tudo."
                    : target === "room"
                      ? "A conversa começa aqui."
                      : `Converse com ${title}.`}
                </h2>
                <p>
                  {bot
                    ? "Da primeira conexão à programação com threads, vamos aprender juntos."
                    : target === "room"
                      ? "Compartilhe uma ideia, tire uma dúvida ou simplesmente diga oi."
                      : "Troquem ideias em um espaço privado."}
                </p>
                {target === "room" && (
                  <span className="intro-tip">
                    <Sparkles size={14} /> Use <strong>@bot</strong> para fazer
                    uma pergunta à Ada.
                  </span>
                )}
                {bot && (
                  <div className="suggestions">
                    {[
                      "Como funciona um socket TCP?",
                      "Qual a diferença entre threads e processos?",
                      "Como o TLS protege as mensagens?",
                    ].map((s) => (
                      <button
                        key={s}
                        onClick={() => {
                          setDraft(s);
                          input.current?.focus();
                        }}
                      >
                        {s}
                        <ChevronRight size={15} />
                      </button>
                    ))}
                  </div>
                )}
              </div>
              {visible.length > 0 && (
                <div className="day-divider">
                  <span>HISTÓRICO DA CONVERSA</span>
                </div>
              )}
              <div className="message-list" role="log" aria-label="Mensagens">
                {visible.map((message) => {
                  const own = message.sender === chat.user?.id,
                    isBot = message.sender === "bot";
                  const name = own
                    ? "Você"
                    : isBot
                      ? "Ada"
                      : chat.participants.find((p) => p.id === message.sender)
                          ?.name ||
                        `Participante ${message.sender.slice(0, 6)}`;
                  return (
                    <article
                      key={`${message.requestId}:${message.type}`}
                      className={`message ${own ? "own" : ""}`}
                    >
                      <Avatar name={name} bot={isBot} small />
                      <div className="message-content">
                        <div className="message-meta">
                          <strong>{name}</strong>
                          {isBot && <span className="ai-label">BOT</span>}
                          <time
                            dateTime={message.timestamp}
                            title={new Date(message.timestamp).toLocaleString(
                              "pt-BR",
                            )}
                          >
                            {time(message.timestamp)}
                          </time>
                        </div>
                        <MessageBody
                          content={message.content}
                          markdown={isBot}
                        />
                        <div className="message-foot">
                          {message.type.startsWith("bot_") && (
                            <span title={message.requestId}>
                              Solicitação {message.requestId.slice(0, 8)}
                            </span>
                          )}
                          {own && (
                            <CheckCheck
                              size={14}
                              aria-label="Recebida pelo servidor"
                            />
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })}
                {search && !visible.length && (
                  <p className="no-results">
                    Nenhuma mensagem encontrada para “{search}”.
                  </p>
                )}
                {bot && chat.pending && (
                  <div className="typing">
                    <Sparkles size={17} /> Ada está preparando uma resposta…
                  </div>
                )}
                <div ref={end} />
              </div>
            </div>
            <div className="composer-area">
              <form className="composer" onSubmit={submit}>
                <textarea
                  ref={input}
                  aria-label="Sua mensagem"
                  placeholder={
                    bot
                      ? "O que você quer aprender hoje?"
                      : `Mensagem para ${target === "room" ? "a sala da turma" : title}…`
                  }
                  value={draft}
                  maxLength={4000}
                  rows={2}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (
                      e.key === "Enter" &&
                      !e.shiftKey &&
                      !e.nativeEvent.isComposing
                    ) {
                      e.preventDefault();
                      if (!(bot && chat.pending))
                        e.currentTarget.form?.requestSubmit();
                    }
                  }}
                />
                <div className="composer-toolbar">
                  <span>
                    <span className="composer-ada">
                      <Sparkles size={14} /> Ada está por aqui
                    </span>
                    <span className="character-count">{draft.length}/4000</span>
                  </span>
                  <button
                    type="submit"
                    className="send-button"
                    aria-label="Enviar mensagem"
                    disabled={
                      !draft.trim() ||
                      chat.status !== "Conectado" ||
                      (bot && chat.pending)
                    }
                  >
                    <ArrowUp size={21} />
                  </button>
                </div>
              </form>
              <div className="composer-hint">
                <span>
                  <kbd>Enter</kbd> para enviar · <kbd>Shift + Enter</kbd> para
                  nova linha
                </span>
                <span>
                  {bot
                    ? "A Ada pode cometer erros. Confira informações importantes."
                    : "Um espaço para aprender em conjunto."}
                </span>
              </div>
            </div>
          </>
        )}
      </section>
      {help && (
        <div className="modal-backdrop" onClick={() => setHelp(false)}>
          <section
            className="help-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="help-title"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              className="icon-button modal-close"
              aria-label="Fechar ajuda"
              onClick={() => setHelp(false)}
              autoFocus
            >
              <X size={22} />
            </button>
            <Sparkles className="purple-text" size={30} />
            <h2 id="help-title">Faça parte da conversa.</h2>
            <p>
              Na Sala da turma, todos os participantes humanos recebem suas
              mensagens. Clique em uma pessoa para conversar em particular.
            </p>
            <p>
              Escolha a Ada ou comece uma mensagem com <strong>@bot</strong>. A
              resposta fica disponível apenas para você. Ela lembra as últimas
              quatro trocas de cada pessoa enquanto o bot está em execução.
            </p>
            <p>
              Após uma queda de conexão, o Elo tenta reconectar automaticamente.
              Mensagens só aparecem após serem confirmadas pelo servidor.
            </p>
            <button className="primary-button" onClick={() => setHelp(false)}>
              Entendi
            </button>
          </section>
        </div>
      )}
    </main>
  );
}
function Dashboard({ data }: { data: Snapshot | null }) {
  if (!data)
    return (
      <div className="empty-state">
        <Activity size={32} />
        <h2>Conectando ao servidor…</h2>
        <p>Os dados serão exibidos assim que a conexão for estabelecida.</p>
      </div>
    );
  const humans = data.participants.filter((p) => p.role !== "bot").length;
  return (
    <div className="dashboard">
      <div className="dashboard-heading">
        <div>
          <span className="mini-label">EM TEMPO REAL</span>
          <h2>Uma rede de boas conversas.</h2>
          <p>Conexões, mensagens e eventos em um só lugar.</p>
        </div>
        <span className="live-label">
          <span className="online-dot is-online" /> Atualização a cada 3 s
        </span>
      </div>
      <div className="stats-grid">
        {[
          {
            icon: Users,
            label: "Pessoas conectadas",
            value: humans,
            sub: `${data.connections} conexões de socket`,
          },
          {
            icon: MessagesSquare,
            label: "Mensagens",
            value: data.messages,
            sub: "Desde o início do servidor",
          },
          {
            icon: Cpu,
            label: "Threads ativas",
            value: data.threads.filter((t) => t.alive).length,
            sub: "Atendimento TCP em paralelo",
          },
          {
            icon: Sparkles,
            label: "Solicitações à Ada",
            value: data.pending,
            sub: "Aguardando resposta",
          },
        ].map((item) => (
          <div className="stat-card" key={item.label}>
            <div>
              <span>{item.label}</span>
              <item.icon size={19} />
            </div>
            <strong>{item.value}</strong>
            <small>{item.sub}</small>
          </div>
        ))}
      </div>
      <div className="dashboard-grid">
        <section className="dashboard-card">
          <div className="card-heading">
            <h3>Participantes conectados</h3>
            <span className="count-pill">{data.participants.length}</span>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>PARTICIPANTE</th>
                  <th>CANAL</th>
                  <th>THREADS</th>
                </tr>
              </thead>
              <tbody>
                {data.participants.map((p: Participant) => (
                  <tr key={p.id}>
                    <td>
                      <div className="table-person">
                        <Avatar name={p.name} bot={p.role === "bot"} small />
                        <span>
                          <strong>{p.name}</strong>
                          <small>
                            {p.role === "bot"
                              ? "Bot"
                              : p.role === "admin"
                                ? "Administrador"
                                : "Humano"}
                          </small>
                        </span>
                      </div>
                    </td>
                    <td>
                      <span className={p.secure ? "tls-tag" : "plain-tag"}>
                        {p.secure ? "TLS" : "TCP aberto"}
                      </span>
                    </td>
                    <td>
                      <code>{[...new Set(p.threads)].join(", ")}</code>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
        <section className="dashboard-card server-card">
          <div className="card-heading">
            <h3>Estado do servidor</h3>
            <Server size={20} />
          </div>
          <div className="server-illustration">
            <NetworkGraphic />
          </div>
          <dl>
            <div>
              <dt>Tempo em execução</dt>
              <dd>
                {Math.floor(data.uptime / 3600)}h{" "}
                {Math.floor(data.uptime / 60) % 60}min {data.uptime % 60}s
              </dd>
            </div>
            <div>
              <dt>Protocolo</dt>
              <dd>JSON Lines · v1</dd>
            </div>
            <div>
              <dt>Modelo de concorrência</dt>
              <dd>Worker threads</dd>
            </div>
            <div>
              <dt>Bot</dt>
              <dd>
                {data.participants.some((p) => p.id === "bot")
                  ? "Conectado"
                  : "Offline"}
              </dd>
            </div>
          </dl>
        </section>
      </div>
      <section className="dashboard-card">
        <div className="card-heading">
          <h3>Eventos da rede</h3>
          <span className="muted">Últimos {data.events.length} eventos</span>
        </div>
        <div className="event-list">
          {[...data.events].reverse().map((event, i) => (
            <div className="event-row" key={`${event.timestamp}:${i}`}>
              <Activity size={15} />
              <time>{time(event.timestamp)}</time>
              <span className="event-type">{event.type}</span>
              <p>{event.description}</p>
            </div>
          ))}
        </div>
      </section>
      <section className="dashboard-card">
        <div className="card-heading">
          <h3>Mensagens recentes da sala</h3>
          <Hash size={18} />
        </div>
        {data.recent.length ? (
          data.recent.map((m) => (
            <div className="recent-message" key={m.requestId}>
              <time>{time(m.timestamp)}</time>
              <strong>
                {data.participants.find((p) => p.id === m.sender)?.name ||
                  m.sender.slice(0, 8)}
              </strong>
              <p>{m.content}</p>
            </div>
          ))
        ) : (
          <p className="card-empty">
            As próximas mensagens da sala aparecerão aqui.
          </p>
        )}
      </section>
    </div>
  );
}
function NetworkGraphic() {
  return (
    <div className="network-graphic" aria-hidden="true">
      <span>
        <Users size={19} />
      </span>
      <i />
      <span className="network-center">
        <Server size={29} />
      </span>
      <i />
      <span>
        <Sparkles size={19} />
      </span>
    </div>
  );
}

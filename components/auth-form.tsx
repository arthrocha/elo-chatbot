"use client";
import { useState, type FormEvent } from "react";
import Link from "next/link";
import {
  MessagesSquare,
  ShieldCheck,
  Network,
  Sparkles,
  Eye,
  EyeOff,
} from "lucide-react";
export default function AuthForm({ register = false }: { register?: boolean }) {
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [visible, setVisible] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const values = Object.fromEntries(new FormData(event.currentTarget));
    try {
      const result = await fetch(
        `/api/auth/${register ? "register" : "login"}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(values),
        },
      );
      const data = await result.json();
      if (!result.ok) throw new Error(data.error);
      window.location.assign("/chat");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Não foi possível conectar.",
      );
      setBusy(false);
    }
  }
  return (
    <main className="auth-layout">
      <section className="auth-story">
        <Link href="/" className="brand">
          <span className="brand-mark">
            <MessagesSquare size={25} />
          </span>
          elo<span className="brand-dot">.</span>
        </Link>
        <div className="story-content">
          <span className="eyebrow">CONEXÕES QUE APROXIMAM</span>
          <h1>
            Boas conversas.
            <br />
            Novas ideias.
            <br />
            <em>Um só lugar.</em>
          </h1>
          <p>
            Conecte-se com a sua turma, compartilhe conhecimento e tire suas
            dúvidas com a Ada.
          </p>
          <div className="conversation-art" aria-hidden="true">
            <div className="art-bubble">
              Como o TCP mantém as mensagens em ordem?
            </div>
            <div className="art-answer">
              <span className="ada-icon">
                <Sparkles size={20} />
              </span>
              <span>
                Vamos entender isso juntos.
                <br />
                <small>Ada · sua assistente de redes</small>
              </span>
            </div>
            <span className="art-orbit" />
          </div>
        </div>
        <div className="story-footer">
          <ShieldCheck size={17} /> Conversas protegidas. Conhecimento
          compartilhado.
        </div>
      </section>
      <section className="auth-panel">
        <div className="auth-top">
          <span>Seu espaço de conexão</span>
          <Network size={20} />
        </div>
        <div className="auth-card">
          <span className="mini-label">BEM-VINDO AO ELO</span>
          <h2>{register ? "Vamos nos conhecer?" : "Que bom ter você aqui."}</h2>
          <p>
            {register
              ? "Crie sua conta e faça parte da conversa."
              : "Entre na sua conta para continuar a conversa."}
          </p>
          <form onSubmit={submit}>
            {register && (
              <label>
                Seu nome
                <input
                  name="name"
                  placeholder="Como você quer ser chamado?"
                  autoComplete="name"
                  minLength={2}
                  maxLength={50}
                  required
                />
              </label>
            )}
            <label>
              E-mail
              <input
                name="email"
                type="email"
                placeholder="voce@exemplo.com"
                autoComplete="email"
                maxLength={254}
                required
              />
            </label>
            <label>
              Senha
              <div className="password-field">
                <input
                  name="password"
                  type={visible ? "text" : "password"}
                  placeholder="Pelo menos 10 caracteres"
                  autoComplete={register ? "new-password" : "current-password"}
                  minLength={10}
                  maxLength={128}
                  required
                />
                <button
                  type="button"
                  className="icon-button"
                  aria-label={visible ? "Ocultar senha" : "Mostrar senha"}
                  onClick={() => setVisible(!visible)}
                >
                  {visible ? <EyeOff size={19} /> : <Eye size={19} />}
                </button>
              </div>
            </label>
            {error && (
              <p role="alert" className="form-error">
                {error}
              </p>
            )}
            <button className="primary-button" disabled={busy}>
              {busy
                ? "Só um instante…"
                : register
                  ? "Criar minha conta"
                  : "Entrar no Elo"}
            </button>
          </form>
          <p className="auth-switch">
            {register ? "Já faz parte?" : "Primeira vez por aqui?"}{" "}
            <Link href={register ? "/login" : "/cadastro"}>
              {register ? "Entrar na conta" : "Criar uma conta"}
            </Link>
          </p>
          <div className="auth-note">
            <ShieldCheck size={18} />
            <span>
              Sua senha é protegida e suas conversas trafegam por um canal
              seguro na configuração padrão.
            </span>
          </div>
        </div>
        <div className="auth-bottom">
          FEITO PARA CONVERSAR, CONSTRUIR E APRENDER.
        </div>
      </section>
    </main>
  );
}

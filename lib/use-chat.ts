"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Frame, Participant, Snapshot } from "./types";
export function useChat(admin: boolean) {
  const [user, setUser] = useState<Participant | null>(null),
    [participants, setParticipants] = useState<Participant[]>([]);
  const [messages, setMessages] = useState<Frame[]>([]),
    [status, setStatus] = useState("Conectando"),
    [error, setError] = useState("");
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null),
    [pending, setPending] = useState(false),
    [secure, setSecure] = useState(false);
  const socket = useRef<WebSocket | null>(null),
    ready = useRef(false),
    pendingId = useRef<string | null>(null);
  const send = useCallback(
    (type: string, recipient: string, content: unknown) => {
      if (!ready.current || socket.current?.readyState !== WebSocket.OPEN) {
        setError("Aguarde a conexão ser restabelecida.");
        return null;
      }
      const requestId = crypto.randomUUID();
      socket.current.send(
        JSON.stringify({
          version: 1,
          type,
          sender: "self",
          recipient,
          content,
          requestId,
          timestamp: new Date().toISOString(),
        }),
      );
      if (
        type === "bot_request" ||
        recipient === "bot" ||
        (typeof content === "string" && /^@bot\b/i.test(content))
      ) {
        pendingId.current = requestId;
        setPending(true);
      }
      return requestId;
    },
    [],
  );
  useEffect(() => {
    let cancelled = false,
      reconnect: ReturnType<typeof setTimeout>,
      refresh: ReturnType<typeof setInterval>,
      retries = 0;
    async function connect() {
      if (cancelled) return;
      try {
        const response = await fetch("/api/auth/me");
        if (response.status === 401) {
          window.location.assign("/login");
          return;
        }
        if (!response.ok) throw new Error("Falha ao consultar sessão");
        const data = await response.json();
        if (cancelled) return;
        setUser(data.user);
        if (admin && data.user.role !== "admin") {
          setStatus("Sem permissão");
          return;
        }
        const ws = new WebSocket(
          `${location.protocol === "https:" ? "wss:" : "ws:"}//${location.host}/socket`,
        );
        socket.current = ws;
        ws.onmessage = (event) => {
          const frame: Frame = JSON.parse(event.data);
          if (frame.type === "welcome") {
            ready.current = true;
            retries = 0;
            setStatus("Conectado");
            setSecure(frame.content.secure && location.protocol === "https:");
            setParticipants(frame.content.participants);
            setError("");
            if (admin) send("admin_snapshot", "server", null);
          } else if (frame.type === "presence") setParticipants(frame.content);
          else if (
            ["message", "bot_request", "bot_response"].includes(frame.type)
          ) {
            setMessages((previous) =>
              previous.some(
                (m) => m.requestId === frame.requestId && m.type === frame.type,
              )
                ? previous
                : [...previous, frame]
                    .sort((a, b) => a.timestamp.localeCompare(b.timestamp))
                    .slice(-500),
            );
            if (
              frame.type === "bot_response" &&
              frame.requestId === pendingId.current
            ) {
              setPending(false);
              pendingId.current = null;
            }
          } else if (frame.type === "error") {
            setError(String(frame.content));
            if (frame.requestId === pendingId.current) {
              setPending(false);
              pendingId.current = null;
            }
          } else if (frame.type === "admin_snapshot")
            setSnapshot(frame.content);
        };
        ws.onclose = () => {
          ready.current = false;
          if (cancelled) return;
          setStatus("Reconectando");
          setPending(false);
          pendingId.current = null;
          reconnect = setTimeout(
            connect,
            Math.min(1000 * 2 ** retries++, 15000),
          );
        };
        ws.onerror = () => ws.close();
      } catch {
        if (!cancelled) {
          setStatus("Reconectando");
          setError("Não foi possível conectar ao servidor.");
          reconnect = setTimeout(connect, 5000);
        }
      }
    }
    connect();
    refresh = setInterval(() => {
      if (admin && ready.current) send("admin_snapshot", "server", null);
    }, 3000);
    return () => {
      cancelled = true;
      clearTimeout(reconnect);
      clearInterval(refresh);
      socket.current?.close();
      ready.current = false;
    };
  }, [admin, send]);
  async function logout() {
    socket.current?.close();
    await fetch("/api/auth/logout", { method: "POST" });
    window.location.assign("/login");
  }
  return {
    user,
    participants,
    messages,
    status,
    error,
    setError,
    snapshot,
    pending,
    secure,
    send,
    logout,
  };
}

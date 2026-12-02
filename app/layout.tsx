import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = {
  title: "Elo · conversas conectadas",
  description:
    "Chat acadêmico em tempo real, com sockets TCP, threads e uma assistente de redes.",
};
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="pt-BR">
      <body>{children}</body>
    </html>
  );
}

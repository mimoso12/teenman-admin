import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = {
  title: "Teenman Control Center",
  description: "Central exclusiva de administração e moderação do Teenman.",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <body>{children}</body>
    </html>
  );
}

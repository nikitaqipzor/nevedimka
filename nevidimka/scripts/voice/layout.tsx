import type { Viewport } from "next";
import Script from "next/script";
import { AuthProvider } from "@/components/AuthProvider";
import "./globals.css";

export const metadata = { title: "Диктовка · Невидимка", robots: { index: false, follow: false } };
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#111316" };

export default function VoiceLayout({ children }: { children: React.ReactNode }) {
  return <html lang="ru" suppressHydrationWarning>
    <body className="font-sans antialiased">
      <Script src="https://telegram.org/js/telegram-web-app.js" strategy="beforeInteractive" />
      <AuthProvider><main className="mx-auto min-h-dvh max-w-md pb-10">{children}</main></AuthProvider>
    </body>
  </html>;
}

import type { Metadata, Viewport } from "next";
import Script from "next/script";
import { AuthProvider } from "@/components/AuthProvider";
import { BottomNav } from "@/components/BottomNav";
import { NorthAppearance } from "@/components/NorthAppearance";
import "./globals.css";
import "./north.css";

export const metadata: Metadata = {
  title: "Невидимка",
  description: "Личный штаб дисциплины: план, действие, доказательство, разбор.",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Невидимка",
  },
  icons: {
    icon: "/icons/icon-192.png",
    apple: "/icons/apple-touch-icon.png",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  themeColor: "#111316",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    /*
     * suppressHydrationWarning on <html> only: telegram-web-app.js (loaded
     * below with strategy="beforeInteractive") sets --tg-viewport-height and
     * --tg-viewport-stable-height as inline styles on this element before
     * React hydrates. The server never renders those, so React reports a
     * mismatch on every page load — noise in dev, and it says nothing about
     * our own markup. Scoped to this one element, so a genuine mismatch
     * anywhere inside the app is still reported.
     */
    <html lang="ru" suppressHydrationWarning>
      <body className="font-sans antialiased">
        {!process.env.REELS_LOCAL_ONLY && <Script src="https://telegram.org/js/telegram-web-app.js" strategy="beforeInteractive" />}
        {!process.env.REELS_PILOT_ORIGIN && <Script id="sw-register" strategy="afterInteractive">
          {`
            if ('serviceWorker' in navigator) {
              navigator.serviceWorker.register('/sw.js').catch(() => {});
            }
          `}
        </Script>}
        <AuthProvider>
          {process.env.REELS_PILOT_ORIGIN ? (
            <main className="mx-auto min-h-dvh max-w-md pb-20">{children}</main>
          ) : (
            <NorthAppearance>
              <main className="mx-auto max-w-md">{children}</main>
              <BottomNav />
            </NorthAppearance>
          )}
        </AuthProvider>
      </body>
    </html>
  );
}

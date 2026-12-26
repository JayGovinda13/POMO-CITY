import type { Metadata, Viewport } from "next";
import Script from "next/script";
import { ADSENSE_CLIENT, adsEnabled } from "@/lib/ads";
import { SITE_URL } from "@/lib/site";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: "POMO-CITY: construa uma cidade enquanto você foca", template: "%s · POMO-CITY" },
  description:
    "Jogo gratuito de construção de cidades em pixel art com cronômetro Pomodoro. Cada ciclo de foco faz a sua cidade crescer.",
  openGraph: { siteName: "POMO-CITY", locale: "pt_BR", type: "website", images: ["/icons/icon-512.png"] },
  // Verificação do site no AdSense (só com o ID de editor configurado).
  ...(adsEnabled ? { other: { "google-adsense-account": ADSENSE_CLIENT } } : {}),
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#1b1f3a" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <body>
        {children}
        {adsEnabled && (
          <Script
            id="adsense"
            async
            strategy="afterInteractive"
            crossOrigin="anonymous"
            src={`https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${ADSENSE_CLIENT}`}
          />
        )}
      </body>
    </html>
  );
}

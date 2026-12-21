import type { Metadata, Viewport } from "next";
import { GeistMono } from "geist/font/mono";
import { GeistSans } from "geist/font/sans";
import "./globals.css";
import Providers from "./providers";

export const metadata: Metadata = {
  title: "Nearby Services — find hospitals, ATMs and shops near you",
  description: "Discover nearby hospitals, ATMs, shops and more on a map. No sign-up needed.",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: [{ media: "(prefers-color-scheme: light)", color: "#fafaf7" }, { media: "(prefers-color-scheme: dark)", color: "#111110" }] };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning className={`${GeistSans.variable} ${GeistMono.variable}`}>
      <body>
        <noscript>
          <div style={{ padding: 24, fontFamily: "system-ui" }}>
            Enable JavaScript to use the map. Service pages remain readable without it.
          </div>
        </noscript>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}

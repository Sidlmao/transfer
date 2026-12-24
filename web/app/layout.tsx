import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { Analytics } from "@vercel/analytics/next";
import "./globals.css";
import Disclaimer, { OFFICIAL_URL } from "@/components/Disclaimer";
import SearchShortcut from "@/components/SearchShortcut";
import { SITE_URL } from "@/lib/site";

const DESCRIPTION =
  "Unofficial search over Northeastern University's public transfer-credit evaluations: find outside courses already approved as equivalent to a Northeastern course, cheapest school first.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: "Reverse Transfer Credit Search (unofficial)", template: "%s · Reverse Transfer Credit Search" },
  description: DESCRIPTION,
  openGraph: { type: "website", siteName: "Reverse Transfer Credit Search (unofficial)", title: "Reverse Transfer Credit Search (unofficial)", description: DESCRIPTION },
  twitter: { card: "summary", title: "Reverse Transfer Credit Search (unofficial)", description: DESCRIPTION },
  robots: { index: true, follow: true },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1 };

const REPO_URL = "https://github.com/Sidlmao/transfer";

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <a href="#main" className="skip">Skip to content</a>
        <header className="site">
          <div className="inner">
            <Link href="/" className="brand">Reverse Transfer Credit Search</Link>
            <nav aria-label="Site">
              <span className="tagline">Unofficial. Not affiliated with Northeastern University.</span>
              <Link href="/about">About</Link>
            </nav>
          </div>
        </header>
        <main id="main">{children}</main>
        <footer className="site">
          <nav className="footlinks" aria-label="Footer">
            <Link href="/">Search</Link>
            <Link href="/about">About and how to read results</Link>
            <a href={OFFICIAL_URL} target="_blank" rel="noopener noreferrer">Official Northeastern database</a>
            <a href={REPO_URL} target="_blank" rel="noopener noreferrer">Source code</a>
          </nav>
          <Disclaimer />
        </footer>
        <SearchShortcut />
        <Analytics />
      </body>
    </html>
  );
}

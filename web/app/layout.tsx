import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { Analytics } from "@vercel/analytics/next";
import "./globals.css";
import Disclaimer from "@/components/Disclaimer";

export const metadata: Metadata = {
  title: { default: "Reverse Transfer Credit Search (unofficial)", template: "%s · Reverse Transfer Credit Search" },
  description:
    "Unofficial search over Northeastern University's public transfer-credit evaluations: find outside courses already approved as equivalent to a Northeastern course, cheapest school first.",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <header className="site">
          <div className="inner">
            <Link href="/" className="brand">Reverse Transfer Credit Search</Link>
            <nav>
              <span className="tagline">Unofficial. Not affiliated with Northeastern University.</span>
              <Link href="/about">About</Link>
            </nav>
          </div>
        </header>
        <main>{children}</main>
        <footer className="site">
          <Disclaimer />
        </footer>
        <Analytics />
      </body>
    </html>
  );
}

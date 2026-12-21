import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";
import Disclaimer from "@/components/Disclaimer";

export const metadata: Metadata = {
  title: { default: "Reverse Transfer Credit Search (unofficial)", template: "%s · Reverse Transfer Credit Search" },
  description:
    "Unofficial search over Northeastern University's public transfer-credit evaluations: find outside courses already approved as equivalent to a Northeastern course.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <header className="site">
          <div className="inner">
            <Link href="/" className="brand">Reverse Transfer Credit Search</Link>
            <span className="tagline">Unofficial. Not affiliated with Northeastern University.</span>
          </div>
        </header>
        <main>{children}</main>
        <footer className="site">
          <Disclaimer />
        </footer>
      </body>
    </html>
  );
}

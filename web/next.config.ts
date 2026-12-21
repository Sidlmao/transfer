import type { NextConfig } from "next";
import fs from "node:fs";
import path from "node:path";

// Local dev: share the repo-root .env with the scraper. On Vercel, DATABASE_URL comes from project settings.
if (!process.env.DATABASE_URL) {
  const rootEnv = path.join(__dirname, "..", ".env");
  if (fs.existsSync(rootEnv)) {
    for (const line of fs.readFileSync(rootEnv, "utf8").split("\n")) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
    }
  }
}

const nextConfig: NextConfig = {
  reactStrictMode: true,
  serverExternalPackages: ["pg"],
};

export default nextConfig;

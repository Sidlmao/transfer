import { NextResponse } from "next/server";
import { lastScrapedAt, siteStats } from "@/lib/queries";
import { STALE_AFTER_DAYS } from "@/lib/site";

export const dynamic = "force-dynamic";

/**
 * GET /api/health: for uptime monitors. 200 when the database answers; `stale: true` (still 200) when the last scrape
 * is older than STALE_AFTER_DAYS, which means the weekly job has been failing; 503 when the database is unreachable.
 */
export async function GET() {
  const t0 = performance.now();
  const [at, stats] = await Promise.all([lastScrapedAt(), siteStats()]);
  if (!at || !stats) {
    return NextResponse.json({ ok: false, error: "database unreachable" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
  const days = Math.floor((Date.now() - at.getTime()) / 86_400_000);
  return NextResponse.json(
    { ok: true, stale: days > STALE_AFTER_DAYS, last_scraped: at.toISOString(), days_since_scrape: days, ...stats,
      took_ms: Math.round(performance.now() - t0) },
    { headers: { "Cache-Control": "no-store" } },
  );
}

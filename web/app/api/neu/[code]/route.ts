import { NextResponse } from "next/server";
import { parseFilters } from "@/lib/filters";
import { normalizeCode } from "@/lib/normalize";
import { rulesForNeuCode } from "@/lib/queries";

export const dynamic = "force-dynamic";

/** GET /api/neu/CS3200?state=MA&sector=2-year&control=public&sort=tuition|name */
export async function GET(req: Request, ctx: { params: Promise<{ code: string }> }) {
  const { code } = await ctx.params;
  const sp = Object.fromEntries(new URL(req.url).searchParams.entries());
  const filters = parseFilters(sp);
  const t0 = performance.now();
  try {
    const { matched, rules, facets, total } = await rulesForNeuCode(normalizeCode(code), filters);
    return NextResponse.json(
      { query: normalizeCode(code), filters, matched, total, facets, rules, took_ms: Math.round(performance.now() - t0) },
      { headers: { "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400" } },
    );
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: "lookup failed" }, { status: 500 });
  }
}

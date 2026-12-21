import { NextResponse } from "next/server";
import { getInstitution, rulesForSchool } from "@/lib/queries";

export const dynamic = "force-dynamic";

export async function GET(req: Request, ctx: { params: Promise<{ fice: string }> }) {
  const { fice } = await ctx.params;
  const course = new URL(req.url).searchParams.get("course") ?? "";
  const t0 = performance.now();
  try {
    const institution = await getInstitution(fice);
    if (!institution) return NextResponse.json({ error: "unknown school" }, { status: 404 });
    const rules = await rulesForSchool(fice, course);
    return NextResponse.json({ institution, course, rules, took_ms: Math.round(performance.now() - t0) },
      { headers: { "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400" } });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: "lookup failed" }, { status: 500 });
  }
}

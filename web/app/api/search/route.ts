import { NextResponse } from "next/server";
import { findInstitutions, findNeuCourses, findTransferCourses } from "@/lib/queries";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const mode = url.searchParams.get("mode") ?? "neu";
  const q = (url.searchParams.get("q") ?? "").slice(0, 80);
  const fice = url.searchParams.get("fice") ?? "";
  const t0 = performance.now();
  try {
    const results =
      mode === "school" ? await findInstitutions(q)
      : mode === "course" ? (fice ? await findTransferCourses(fice, q) : [])
      : await findNeuCourses(q);
    return NextResponse.json({ mode, q, results, took_ms: Math.round(performance.now() - t0) },
      { headers: { "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400" } });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: "search failed" }, { status: 500 });
  }
}

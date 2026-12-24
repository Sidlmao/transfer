import type { MetadataRoute } from "next";
import { allNeuCodes } from "@/lib/queries";
import { SITE_URL } from "@/lib/site";

export const revalidate = 86400;

/** Home, About and one URL per searchable Northeastern course (about 3,500). Rebuilt daily. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const codes = await allNeuCodes();
  return [
    { url: `${SITE_URL}/`, changeFrequency: "weekly", priority: 1 },
    { url: `${SITE_URL}/about`, changeFrequency: "monthly", priority: 0.5 },
    ...codes.map((c) => ({ url: `${SITE_URL}/neu/${c}`, changeFrequency: "weekly" as const, priority: 0.7 })),
  ];
}

/** Public origin of the deployed site, for absolute URLs in metadata, robots and the sitemap. */
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL ?? "https://transfer-kohl-pi.vercel.app").replace(/\/$/, "");

/** Data older than this is flagged on every page and by /api/health: the weekly job has probably failed. */
export const STALE_AFTER_DAYS = 10;

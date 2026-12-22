import { purgeCache } from "@netlify/cache";

const TAG = "site";

/** Public pages stay on Netlify's CDN until something is saved in the admin. */
export function cacheOnCdn(headers: Headers, seconds: number) {
  headers.set("Cache-Control", "public, max-age=0, must-revalidate");
  headers.set("Netlify-CDN-Cache-Control", `public, durable, s-maxage=${seconds}, stale-while-revalidate=86400`);
  headers.set("Netlify-Cache-Tag", TAG);
}

/** Call after any change that visitors can see. */
export async function refreshPublicPages(context: string | undefined) {
  if (context !== "production") return;
  try {
    await purgeCache({ tags: [TAG] });
  } catch (error) {
    // The change is saved; pages catch up by themselves when the cache expires.
    console.error("Cache purge failed", error);
  }
}

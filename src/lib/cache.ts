import { purgeCache } from "@netlify/cache";
import { dangerouslyDeleteByTag } from "@vercel/functions";

const TAG = "site";

/** False on previews and on a developer's computer. */
export function isProduction(locals: App.Locals): boolean {
  return process.env.VERCEL ? process.env.VERCEL_ENV === "production" : locals.netlify?.context.deploy?.context === "production";
}

/** Public pages stay on the host's CDN until something is saved in the admin. */
export function cacheOnCdn(headers: Headers, seconds: number) {
  headers.set("Cache-Control", "public, max-age=0, must-revalidate");
  if (process.env.VERCEL) {
    headers.set("Vercel-CDN-Cache-Control", `public, s-maxage=${seconds}, stale-while-revalidate=86400`);
    headers.set("Vercel-Cache-Tag", TAG);
  } else {
    headers.set("Netlify-CDN-Cache-Control", `public, durable, s-maxage=${seconds}, stale-while-revalidate=86400`);
    headers.set("Netlify-Cache-Tag", TAG);
  }
}

/** Call after any change that visitors can see. */
export async function refreshPublicPages(locals: App.Locals) {
  if (!isProduction(locals)) return;
  try {
    // Deleting rather than invalidating, so that the first view after saving is already the new page.
    if (process.env.VERCEL) await dangerouslyDeleteByTag(TAG);
    else await purgeCache({ tags: [TAG] });
  } catch (error) {
    // The change is saved; pages catch up by themselves when the cache expires.
    console.error("Cache purge failed", error);
  }
}

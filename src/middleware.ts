import { defineMiddleware } from "astro:middleware";
import { sessionUser } from "./lib/auth";
import { cacheOnCdn } from "./lib/cache";
import { query } from "./lib/db";
import { entryUrl, visibleEntryAnyType } from "./lib/entries";

export const onRequest = defineMiddleware(async (context, next) => {
  const { url, request, locals, cookies } = context;
  const path = url.pathname.replace(/(.)\/+$/, "$1");

  if (/^\/(admin|api\/admin)(\/|$)/.test(path)) {
    locals.user = await sessionUser(cookies);
    if (!locals.user && path !== "/admin/dang-nhap") {
      return path.startsWith("/api/") ? new Response(null, { status: 401 }) : context.redirect("/admin/dang-nhap");
    }
    const response = await next();
    response.headers.set("Cache-Control", "private, no-store");
    response.headers.set("X-Robots-Tag", "noindex");
    response.headers.set("X-Frame-Options", "DENY");
    return response;
  }
  if (path.startsWith("/api/") || path.startsWith("/media/")) return next();

  // "?xem-truoc" shows drafts to a signed-in admin and is never cached.
  const preview = url.searchParams.has("xem-truoc");
  if (preview) locals.user = await sessionUser(cookies);

  const streamed = await next();
  // Pages are streamed, so a failure halfway would still look like a success and get cached. Finish the page first.
  const response = new Response(streamed.body && (await streamed.arrayBuffer()), streamed);
  if (response.status === 404 && request.method === "GET") {
    const target = await newAddress(decodePath(path));
    if (target) return context.redirect(target, 301);
  }
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("X-Frame-Options", "SAMEORIGIN");
  response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  if (preview) {
    response.headers.set("Cache-Control", "private, no-store");
  } else if (response.status === 200 && locals.netlify?.context.deploy?.context === "production") {
    cacheOnCdn(response.headers, 3600);
  }
  return response;
});

/** Where an old address leads now. The old site had no folders, so "/ten-bai" is also looked up by name. */
async function newAddress(path: string): Promise<string | undefined> {
  const [redirect] = await query<{ to_path: string }>("SELECT to_path FROM redirects WHERE from_path = $1", [path]);
  if (redirect) return redirect.to_path;
  const entry = await visibleEntryAnyType(path.slice(1));
  return entry && entryUrl(entry);
}

function decodePath(path: string): string {
  try {
    return decodeURIComponent(path);
  } catch {
    return path;
  }
}

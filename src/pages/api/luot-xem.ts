import type { APIRoute } from "astro";
import { query } from "../../lib/db";
import { allowRequest } from "../../lib/request";

const done = () => new Response(null, { status: 204 });

/** Counts page views and keeps track of who is online. */
export const POST: APIRoute = async (context) => {
  if (/bot|crawl|spider|slurp|headless|lighthouse/i.test(context.request.headers.get("user-agent") ?? "bot")) return done();
  let data: { visitor?: unknown; view?: unknown; path?: unknown };
  try {
    data = JSON.parse(await context.request.text());
  } catch {
    return new Response(null, { status: 400 });
  }
  const { visitor, view, path } = data ?? {};
  if (typeof visitor !== "string" || !/^[0-9a-f-]{36}$/.test(visitor) || typeof path !== "string" || !path.startsWith("/")) {
    return new Response(null, { status: 400 });
  }
  if (!(await allowRequest(context, "view", 200, 600))) return done();

  await query("INSERT INTO presence (visitor_id) VALUES ($1) ON CONFLICT (visitor_id) DO UPDATE SET last_seen = NOW()", [visitor]);
  if (view === true) await query("INSERT INTO pageviews (visitor_id, path) VALUES ($1, $2)", [visitor, path.slice(0, 200)]);
  return done();
};

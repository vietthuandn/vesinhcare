import type { APIRoute } from "astro";
import { query } from "../../lib/db";

/** Reports whether the site can reach its database. */
export const GET: APIRoute = async () => {
  try {
    await query("SELECT 1");
    return Response.json({ database: "ok" });
  } catch (error) {
    console.error("Database check failed", error);
    return Response.json({ database: "error" }, { status: 503 });
  }
};

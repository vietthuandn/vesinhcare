import type { Config } from "@netlify/functions";
import { getDatabase } from "@netlify/database";

// Reports whether the site can reach its Netlify Database.
export default async () => {
  try {
    await getDatabase().sql`SELECT 1`;
    return Response.json({ database: "ok" });
  } catch (error) {
    console.error("Database check failed", error);
    return Response.json({ database: "error" }, { status: 503 });
  }
};

export const config: Config = { path: "/api/health", method: "GET" };

import { query } from "./db";

export interface Contact {
  id: number;
  name: string;
  phone: string;
  email: string;
  service: string;
  message: string;
  handled: boolean;
  created_at: Date;
}

export async function dashboard() {
  await query("DELETE FROM presence WHERE last_seen < NOW() - INTERVAL '1 day'");
  const day = "(created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date";
  const today = "(NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date";
  const [[totals], days, pages, contacts, subscribers] = await Promise.all([
    query<{ online: number; today: number; visitors_today: number; month: number }>(
      `SELECT (SELECT COUNT(*)::int FROM presence WHERE last_seen > NOW() - INTERVAL '5 minutes') AS online,
         COUNT(*) FILTER (WHERE ${day} = ${today})::int AS today,
         COUNT(DISTINCT visitor_id) FILTER (WHERE ${day} = ${today})::int AS visitors_today,
         COUNT(*)::int AS month
       FROM pageviews WHERE created_at > NOW() - INTERVAL '30 days'`,
    ),
    query<{ day: string; views: number; visitors: number }>(
      `SELECT to_char(d, 'DD/MM') AS day, COUNT(p.id)::int AS views, COUNT(DISTINCT p.visitor_id)::int AS visitors
       FROM generate_series(${today} - 13, ${today}, INTERVAL '1 day') AS d
       LEFT JOIN pageviews p ON (p.created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date = d::date
         AND p.created_at > NOW() - INTERVAL '16 days'
       GROUP BY d ORDER BY d`,
    ),
    query<{ path: string; views: number }>(
      `SELECT path, COUNT(*)::int AS views FROM pageviews WHERE created_at > NOW() - INTERVAL '30 days'
       GROUP BY path ORDER BY views DESC LIMIT 8`,
    ),
    query<Contact>("SELECT * FROM contacts ORDER BY created_at DESC LIMIT 5"),
    query<{ email: string; created_at: Date }>("SELECT email, created_at FROM subscribers ORDER BY created_at DESC LIMIT 8"),
  ]);
  return { totals, days, pages, contacts, subscribers };
}

import { query, transaction } from "./db";

/** Everything the site shows or has received. Accounts and sign-ins are left out on purpose. */
const TABLES = ["entries", "redirects", "settings", "media", "contacts", "subscribers", "pageviews"] as const;
const NUMBERED = ["entries", "contacts", "subscribers", "pageviews"] as const;

export type Backup = Record<(typeof TABLES)[number], Record<string, unknown>[]>;

export async function createBackup(): Promise<Backup> {
  const tables = await Promise.all(
    TABLES.map(async (table) => {
      const rows = await query<{ row: Record<string, unknown> }>(`SELECT to_jsonb(t) AS row FROM ${table} t`);
      return [table, rows.map(({ row }) => row)] as const;
    }),
  );
  return Object.fromEntries(tables) as Backup;
}

export function isBackup(value: unknown): value is Backup {
  const data = value as Partial<Backup> | null;
  return typeof data === "object" && data !== null && TABLES.every((table) => Array.isArray(data[table])) && data.entries!.length > 0;
}

/** Replaces the current content with the backup, or changes nothing if any part of it fails. */
export async function restoreBackup(backup: Backup): Promise<void> {
  await transaction(async (run) => {
    for (const table of TABLES) {
      await run(`DELETE FROM ${table}`);
      await run(`INSERT INTO ${table} SELECT * FROM jsonb_populate_recordset(NULL::${table}, $1::jsonb)`, [JSON.stringify(backup[table])]);
    }
    // New rows must continue after the highest restored number.
    for (const table of NUMBERED) {
      await run(`SELECT setval(pg_get_serial_sequence('${table}', 'id'), (SELECT COALESCE(MAX(id), 0) + 1 FROM ${table}), false)`);
    }
  });
}

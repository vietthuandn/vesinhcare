import { query } from "./db";

export type EntryType = "post" | "service" | "product" | "project" | "job";

export interface Entry {
  id: number;
  type: EntryType;
  slug: string;
  title: string;
  excerpt: string;
  body: string;
  cover: string;
  gallery: { image: string }[];
  status: "draft" | "published";
  featured: boolean;
  sort: number;
  meta_title: string;
  meta_description: string;
  extra: Record<string, string>;
  /** YYYY-MM-DD */
  expires_on: string | null;
  published_at: Date;
  updated_at: Date;
}

interface TypeInfo {
  /** First part of the public address. */
  path: string;
  /** Address of the list in the admin. */
  admin: string;
  label: string;
  singular: string;
  /** Services and products are arranged by hand; the rest show newest first. */
  manualOrder: boolean;
  hasGallery: boolean;
  extraFields: { name: string; label: string; hint?: string; options?: string[] }[];
}

export const SERVICE_ICONS = [
  "sparkles", "graduation-cap", "hospital", "factory", "building-2", "building", "users", "app-window",
  "hard-hat", "disc-3", "layers", "sofa", "briefcase", "calendar-check", "wind", "store",
];

export const TYPES: Record<EntryType, TypeInfo> = {
  post: {
    path: "tin-tuc", admin: "bai-viet", label: "Bài viết", singular: "bài viết", manualOrder: false, hasGallery: false,
    extraFields: [{ name: "category", label: "Chuyên mục", hint: "Ví dụ: Kinh nghiệm, Bảng giá" }],
  },
  service: {
    path: "dich-vu", admin: "dich-vu", label: "Dịch vụ", singular: "dịch vụ", manualOrder: true, hasGallery: true,
    extraFields: [{ name: "icon", label: "Biểu tượng", options: SERVICE_ICONS }],
  },
  product: {
    path: "san-pham", admin: "san-pham", label: "Sản phẩm", singular: "sản phẩm", manualOrder: true, hasGallery: true,
    extraFields: [
      { name: "price", label: "Giá", hint: "Để trống sẽ hiện “Liên hệ”" },
      { name: "category", label: "Nhóm sản phẩm", hint: "Dùng để gợi ý sản phẩm liên quan" },
      { name: "origin", label: "Thương hiệu / xuất xứ" },
    ],
  },
  project: {
    path: "cong-trinh", admin: "cong-trinh", label: "Công trình", singular: "công trình", manualOrder: false, hasGallery: true,
    extraFields: [
      { name: "client", label: "Khách hàng" },
      { name: "location", label: "Địa điểm" },
      { name: "scope", label: "Hạng mục", hint: "Ví dụ: Vệ sinh kính mặt ngoài" },
      { name: "completed", label: "Thời gian thực hiện" },
    ],
  },
  job: {
    path: "tuyen-dung", admin: "tuyen-dung", label: "Tuyển dụng", singular: "tin tuyển dụng", manualOrder: false, hasGallery: false,
    extraFields: [
      { name: "location", label: "Nơi làm việc" },
      { name: "salary", label: "Mức lương", hint: "Để trống sẽ hiện “Thỏa thuận”" },
      { name: "quantity", label: "Số lượng" },
      { name: "employment", label: "Hình thức", options: ["Toàn thời gian", "Bán thời gian", "Thời vụ"] },
    ],
  },
};

export const typeFromAdminPath = (path: string | undefined) =>
  (Object.keys(TYPES) as EntryType[]).find((type) => TYPES[type].admin === path);

export const entryUrl = (entry: Pick<Entry, "type" | "slug">) => `/${TYPES[entry.type].path}/${entry.slug}`;

const COLUMNS = `id, type, slug, title, excerpt, body, cover, gallery, status, featured, sort, meta_title,
  meta_description, extra, to_char(expires_on, 'YYYY-MM-DD') AS expires_on, published_at, updated_at`;
/** Published, already due, and not past its last day in Vietnam. */
const VISIBLE = `status = 'published' AND published_at <= NOW()
  AND (expires_on IS NULL OR expires_on >= (NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date)`;
const orderBy = (type: EntryType) => (TYPES[type].manualOrder ? "sort, id" : "published_at DESC, id DESC");

export function visibleEntries(type: EntryType, limit = 500, offset = 0): Promise<Entry[]> {
  return query<Entry>(
    `SELECT ${COLUMNS} FROM entries WHERE type = $1 AND ${VISIBLE} ORDER BY ${orderBy(type)} LIMIT $2 OFFSET $3`,
    [type, limit, offset],
  );
}

/** Featured entries first, filled up with the others. */
export function highlightedEntries(type: EntryType, limit: number): Promise<Entry[]> {
  return query<Entry>(
    `SELECT ${COLUMNS} FROM entries WHERE type = $1 AND ${VISIBLE} ORDER BY featured DESC, ${orderBy(type)} LIMIT $2`,
    [type, limit],
  );
}

export async function countVisible(type: EntryType): Promise<number> {
  const [row] = await query<{ count: number }>(`SELECT COUNT(*)::int AS count FROM entries WHERE type = $1 AND ${VISIBLE}`, [type]);
  return row.count;
}

export async function entryBySlug(type: EntryType, slug: string, includeHidden = false): Promise<Entry | undefined> {
  const [entry] = await query<Entry>(
    `SELECT ${COLUMNS} FROM entries WHERE type = $1 AND slug = $2 ${includeHidden ? "" : `AND ${VISIBLE}`}`,
    [type, slug],
  );
  return entry;
}

export async function visibleEntryAnyType(slug: string): Promise<Pick<Entry, "type" | "slug"> | undefined> {
  const [entry] = await query<Pick<Entry, "type" | "slug">>(`SELECT type, slug FROM entries WHERE slug = $1 AND ${VISIBLE} LIMIT 1`, [slug]);
  return entry;
}

export function relatedEntries(entry: Entry, limit: number): Promise<Entry[]> {
  return query<Entry>(
    `SELECT ${COLUMNS} FROM entries WHERE type = $1 AND id <> $2 AND ${VISIBLE}
     ORDER BY (COALESCE(extra->>'category', '') = $3) DESC, ${orderBy(entry.type)} LIMIT $4`,
    [entry.type, entry.id, entry.extra.category ?? "", limit],
  );
}

export function serviceLinks(): Promise<Pick<Entry, "slug" | "title">[]> {
  return query(`SELECT slug, title FROM entries WHERE type = 'service' AND ${VISIBLE} ORDER BY sort, id`);
}

export function sitemapEntries(): Promise<Pick<Entry, "type" | "slug" | "updated_at">[]> {
  return query(`SELECT type, slug, updated_at FROM entries WHERE ${VISIBLE} ORDER BY type, id`);
}

/* Admin */

export function allEntries(type: EntryType, search: string, limit: number, offset: number): Promise<(Entry & { total: number })[]> {
  return query(
    `SELECT ${COLUMNS}, COUNT(*) OVER ()::int AS total FROM entries
     WHERE type = $1 AND ($2 = '' OR title ILIKE '%' || $2 || '%')
     ORDER BY ${orderBy(type)} LIMIT $3 OFFSET $4`,
    [type, search, limit, offset],
  );
}

export async function entryById(id: number): Promise<Entry | undefined> {
  const [entry] = await query<Entry>(`SELECT ${COLUMNS} FROM entries WHERE id = $1`, [id]);
  return entry;
}

export type EntryInput = Omit<Entry, "id" | "updated_at">;

/** Creates or updates an entry. Resolves to null when another entry already uses the slug. */
export async function saveEntry(id: number | null, input: EntryInput): Promise<number | null> {
  const [clash] = await query("SELECT 1 FROM entries WHERE type = $1 AND slug = $2 AND id IS DISTINCT FROM $3::int", [
    input.type, input.slug, id,
  ]);
  if (clash) return null;

  const values = [
    input.slug, input.title, input.excerpt, input.body, input.cover, JSON.stringify(input.gallery), input.status,
    input.featured, input.sort, input.meta_title, input.meta_description, JSON.stringify(input.extra), input.expires_on,
    input.published_at, input.type,
  ];
  const path = entryUrl(input);
  if (id === null) {
    const [row] = await query<{ id: number }>(
      `INSERT INTO entries (slug, title, excerpt, body, cover, gallery, status, featured, sort, meta_title,
         meta_description, extra, expires_on, published_at, type)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) RETURNING id`,
      values,
    );
    await query("DELETE FROM redirects WHERE from_path = $1", [path]);
    return row.id;
  }

  const before = await entryById(id);
  await query(
    `UPDATE entries SET slug=$1, title=$2, excerpt=$3, body=$4, cover=$5, gallery=$6, status=$7, featured=$8, sort=$9,
       meta_title=$10, meta_description=$11, extra=$12, expires_on=$13, published_at=$14, updated_at=NOW()
     WHERE type=$15 AND id=$16`,
    [...values, id],
  );
  if (before && before.slug !== input.slug) {
    const oldPath = entryUrl(before);
    await query("DELETE FROM redirects WHERE from_path = $1", [path]);
    await query("UPDATE redirects SET to_path = $2 WHERE to_path = $1", [oldPath, path]);
    await query("INSERT INTO redirects VALUES ($1, $2) ON CONFLICT (from_path) DO UPDATE SET to_path = EXCLUDED.to_path", [oldPath, path]);
  }
  return id;
}

export const deleteEntry = (type: EntryType, id: number) => query("DELETE FROM entries WHERE type = $1 AND id = $2", [type, id]);

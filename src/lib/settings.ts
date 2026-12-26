import { query } from "./db";

/** Every setting with its empty value. Saved settings are laid over these. */
export const DEFAULTS = {
  company: {
    name: "Vệ Sinh Care", legal_name: "", slogan: "", logo: "", phone: "", phone_name: "", phone2: "", phone2_name: "", zalo: "", email: "", address: "",
    hours: "", tax_code: "", facebook: "", youtube: "", map: "",
    seo_title: "", seo_description: "", google_verification: "",
  },
  home: {
    banners: [] as Banner[],
    highlights: [] as { icon: string; title: string }[],
    services_title: "", services_text: "",
    about_title: "", about_text: "", about_image: "", about_points: [] as { text: string }[],
    stats: [] as { value: string; label: string }[],
    steps_title: "", steps_text: "", steps: [] as { image: string; title: string }[],
    why_title: "", why_text: "", why_image: "", why_points: [] as { icon: string; title: string }[],
    faqs: [] as { question: string; answer: string }[],
    testimonials: [] as { quote: string; name: string; role: string; image: string }[],
    cta_title: "", cta_text: "",
  },
  about: { title: "Giới thiệu", excerpt: "", cover: "", body: "", meta_title: "", meta_description: "" },
};

export interface Banner {
  tag: string;
  title: string;
  highlight: string;
  text: string;
  button_text: string;
  button_link: string;
  image: string;
}

export type Settings = typeof DEFAULTS;

export async function getSettings(): Promise<Settings> {
  const rows = await query<{ key: keyof Settings; value: object }>("SELECT key, value FROM settings");
  const saved = Object.fromEntries(rows.map((row) => [row.key, row.value]));
  return {
    company: { ...DEFAULTS.company, ...saved.company },
    home: { ...DEFAULTS.home, ...saved.home },
    about: { ...DEFAULTS.about, ...saved.about },
  };
}

export async function saveSettings<K extends keyof Settings>(key: K, value: Settings[K]) {
  await query(
    `INSERT INTO settings (key, value) VALUES ($1, $2)
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
    [key, JSON.stringify(value)],
  );
}

/** Reads a form into the shape of a setting: text stays text, lists arrive as JSON from the list editor. */
export function settingsFromForm<K extends keyof Settings>(key: K, form: FormData): Settings[K] {
  const result: Record<string, unknown> = {};
  for (const [name, empty] of Object.entries(DEFAULTS[key])) {
    const text = String(form.get(name) ?? "").trim();
    result[name] = Array.isArray(empty) ? parseList(text) : text;
  }
  return result as Settings[K];
}

/** Parses a list of flat text records, dropping rows where every field is empty. */
export function parseList(json: string): Record<string, string>[] {
  let rows: unknown;
  try {
    rows = JSON.parse(json || "[]");
  } catch {
    return [];
  }
  if (!Array.isArray(rows)) return [];
  return rows
    .map((row) => Object.fromEntries(Object.entries(row ?? {}).map(([name, value]) => [name, String(value ?? "").trim()])))
    .filter((row) => Object.entries(row).some(([name, value]) => name !== "icon" && value !== ""));
}

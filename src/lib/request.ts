import type { APIContext } from "astro";
import { sha256 } from "./auth";
import { withinLimit } from "./db";

export const json = (status: number, message: string) => Response.json({ message }, { status });

/** Limits how often one address can call a public form. The address itself is not stored. */
export function allowRequest(context: APIContext, action: string, limit: number, windowSeconds: number): Promise<boolean> {
  const ip = context.locals.netlify?.context.ip ?? "local";
  return withinLimit(`${action}:${sha256(ip).slice(0, 24)}`, limit, windowSeconds);
}

export const field = (form: FormData, name: string, max: number) => String(form.get(name) ?? "").trim().slice(0, max);

export const isEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

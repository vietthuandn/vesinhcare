import { createHash, randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import type { AstroCookies } from "astro";
import { query } from "./db";

const scrypt = promisify(scryptCallback) as (password: string, salt: Buffer, length: number) => Promise<Buffer>;
const COOKIE = "vsc_admin";
const SESSION_DAYS = 14;

export const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  return `${salt.toString("hex")}:${(await scrypt(password, salt, 64)).toString("hex")}`;
}

async function passwordMatches(password: string, stored: string): Promise<boolean> {
  const [salt, hash] = stored.split(":").map((part) => Buffer.from(part, "hex"));
  return timingSafeEqual(hash, await scrypt(password, salt, 64));
}

/** This account also gets the tools marked as master-only. Every other account is a normal admin. */
const MASTER = "madmin";

/**
 * Creates each account the first time its password variable is found in Netlify.
 * Once an account exists its variable is ignored: the password is changed in the admin.
 */
async function createMissingAccounts() {
  const accounts = [["admin", process.env.ADMIN_PASSWORD], [MASTER, process.env.MASTER_PASSWORD]] as const;
  const existing = (await query<{ username: string }>("SELECT username FROM users")).map((user) => user.username);
  for (const [username, password] of accounts) {
    if (!password || existing.includes(username)) continue;
    await query("INSERT INTO users (username, password_hash) VALUES ($1, $2) ON CONFLICT DO NOTHING", [
      username,
      await hashPassword(password),
    ]);
  }
}

export async function checkLogin(username: string, password: string): Promise<number | null> {
  await createMissingAccounts();
  const [user] = await query<{ id: number; password_hash: string }>(
    "SELECT id, password_hash FROM users WHERE username = $1",
    [username],
  );
  if (!user) {
    // Same work as a real check, so timing does not reveal which usernames exist.
    await hashPassword(password);
    return null;
  }
  return (await passwordMatches(password, user.password_hash)) ? user.id : null;
}

export async function startSession(userId: number, cookies: AstroCookies, secure: boolean) {
  const token = randomBytes(32).toString("base64url");
  await query("DELETE FROM sessions WHERE expires_at < NOW()");
  await query("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, NOW() + make_interval(days => $3))", [
    sha256(token),
    userId,
    SESSION_DAYS,
  ]);
  cookies.set(COOKIE, token, { path: "/", httpOnly: true, sameSite: "lax", secure, maxAge: SESSION_DAYS * 86400 });
}

export async function sessionUser(cookies: AstroCookies) {
  const token = cookies.get(COOKIE)?.value;
  if (!token) return undefined;
  const [user] = await query<{ id: number; username: string }>(
    `SELECT users.id, users.username FROM sessions JOIN users ON users.id = sessions.user_id
     WHERE sessions.token_hash = $1 AND sessions.expires_at > NOW()`,
    [sha256(token)],
  );
  return user && { ...user, master: user.username === MASTER };
}

export async function endSession(cookies: AstroCookies) {
  const token = cookies.get(COOKIE)?.value;
  if (token) await query("DELETE FROM sessions WHERE token_hash = $1", [sha256(token)]);
  cookies.delete(COOKIE, { path: "/" });
}

/** Changes the password and signs out every other device. */
export async function changePassword(userId: number, current: string, next: string, cookies: AstroCookies): Promise<boolean> {
  const [user] = await query<{ password_hash: string }>("SELECT password_hash FROM users WHERE id = $1", [userId]);
  if (!user || !(await passwordMatches(current, user.password_hash))) return false;
  await query("UPDATE users SET password_hash = $1 WHERE id = $2", [await hashPassword(next), userId]);
  await query("DELETE FROM sessions WHERE user_id = $1 AND token_hash <> $2", [
    userId,
    sha256(cookies.get(COOKIE)?.value ?? ""),
  ]);
  return true;
}

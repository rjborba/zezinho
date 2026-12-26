import { createHmac, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const deriveKey = promisify(scrypt);
export const sessionCookie = "__Host-zezinho_session";
export const sessionDuration = 7 * 24 * 60 * 60;
export const sessionCookieOptions = {
  httpOnly: true,
  secure: true,
  sameSite: "lax",
  path: "/",
} as const;

export function requiresAccessPassword() {
  return Boolean(
    process.env.ZEZINHO_LOCAL_SUPABASE_URL ||
      process.env.ZEZINHO_ACCESS_PASSWORD_HASH ||
      process.env.ZEZINHO_SESSION_SECRET,
  );
}

function accessSettings() {
  const passwordHash = process.env.ZEZINHO_ACCESS_PASSWORD_HASH ?? "";
  const secret = process.env.ZEZINHO_SESSION_SECRET ?? "";
  if (!/^[0-9a-f]{32}:[0-9a-f]{128}$/.test(passwordHash) || !/^[0-9a-f]{64}$/.test(secret)) {
    return null;
  }
  return { passwordHash, secret };
}

export function hasAccessSettings() {
  return accessSettings() !== null;
}

export async function checkAccessPassword(password: string) {
  const settings = accessSettings();
  if (!settings || Buffer.byteLength(password) > 1024) return false;

  const [salt, hash] = settings.passwordHash.split(":");
  const derived = (await deriveKey(password, Buffer.from(salt, "hex"), 64)) as Buffer;
  return timingSafeEqual(derived, Buffer.from(hash, "hex"));
}

function signSession(payload: string, settings: NonNullable<ReturnType<typeof accessSettings>>) {
  // Include the password hash so rotation also revokes existing sessions.
  return createHmac("sha256", Buffer.from(settings.secret, "hex"))
    .update(settings.passwordHash)
    .update(":")
    .update(payload)
    .digest();
}

export function createAccessSession() {
  const settings = accessSettings();
  if (!settings) throw new Error("A senha de acesso não foi configurada.");

  const expiresAt = Math.floor(Date.now() / 1000) + sessionDuration;
  const payload = `${expiresAt}.${randomBytes(16).toString("hex")}`;
  return `${payload}.${signSession(payload, settings).toString("hex")}`;
}

export function hasAccessSession(session: string | undefined) {
  const settings = accessSettings();
  const match = session?.match(/^(\d{10})\.([0-9a-f]{32})\.([0-9a-f]{64})$/);
  if (!settings || !match) return false;

  const [, expiresAt, nonce, signature] = match;
  if (Number(expiresAt) <= Math.floor(Date.now() / 1000)) return false;

  return timingSafeEqual(signSession(`${expiresAt}.${nonce}`, settings), Buffer.from(signature, "hex"));
}

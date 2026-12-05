// Password check and signed session cookie, using only Web Crypto (available in Vercel Functions and Node).
const enc = new TextEncoder();
const SESSION_HOURS = 8;
export const COOKIE = "__Host-admin";

const toB64 = (bytes: ArrayLike<number>) => btoa(String.fromCharCode(...new Uint8Array(bytes)));
const fromB64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const b64url = (bytes: ArrayBuffer) =>
  toB64(new Uint8Array(bytes)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");

/** Compares without stopping at the first difference. */
function sameBytes(a: Uint8Array | string, b: Uint8Array | string) {
  const x = a instanceof Uint8Array ? a : enc.encode(String(a));
  const y = b instanceof Uint8Array ? b : enc.encode(String(b));
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

async function pbkdf2(password: string, salt: Uint8Array<ArrayBuffer>, iterations: number) {
  const key = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, [
    "deriveBits",
  ]);
  return new Uint8Array(
    await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations }, key, 256),
  );
}

/** Makes the value stored in ADMIN_PASSWORD_HASH: pbkdf2-sha256$iterations$salt$hash (base64). */
export async function hashPassword(password: string, iterations = 100000) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return `pbkdf2-sha256$${iterations}$${toB64(salt)}$${toB64(await pbkdf2(password, salt, iterations))}`;
}

/** `minIterations` is a floor: a hash made with fewer rounds is refused (tests lower it to stay fast). */
export async function checkPassword(
  password: string,
  stored: unknown,
  { minIterations = 100000 } = {},
) {
  const [scheme, iterations, salt, hash] = String(stored).split("$");
  const n = Number(iterations);
  if (
    scheme !== "pbkdf2-sha256" ||
    !Number.isInteger(n) ||
    n < minIterations ||
    n > 100000 ||
    !salt ||
    !hash
  )
    return false;
  try {
    return sameBytes(await pbkdf2(password, fromB64(salt), n), fromB64(hash));
  } catch {
    return false;
  }
}

const sign = async (secret: string, text: string) => {
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return b64url(await crypto.subtle.sign("HMAC", key, enc.encode(`admin-session.${text}`)));
};

export async function makeSession(secret: string, now = Date.now()) {
  const exp = String(now + SESSION_HOURS * 3600 * 1000);
  return `${exp}.${await sign(secret, exp)}`;
}

export async function sessionValid(secret: string, value: unknown, now = Date.now()) {
  const [exp, sig] = String(value ?? "").split(".");
  if (!exp || !sig || !/^\d+$/.test(exp) || Number(exp) < now) return false;
  return sameBytes(await sign(secret, exp), sig);
}

export const readCookie = (header: string | null | undefined, name: string) =>
  (header ?? "")
    .split(";")
    .map((p) => p.trim())
    .find((p) => p.startsWith(`${name}=`))
    ?.slice(name.length + 1);

export const sessionCookie = (value: string) =>
  `${COOKIE}=${value}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${SESSION_HOURS * 3600}`;
export const clearCookie = `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`;

// Small web-standard helpers for the admin handler (Request and Response only, so the same code runs
// in a Vercel Function, the local dev server (scripts/dev-api.mjs) and the Vitest tests).

/** Headers every dynamic response carries. API responses set their own full CSP, as the hash-based
 * policy of the static pages does not apply to them. */
export const baseHeaders: Record<string, string> = {
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  // Not "no-referrer": with that policy browsers send "Origin: null" on the login form POST, which the
  // origin check would reject.
  "Referrer-Policy": "same-origin",
  "X-Robots-Tag": "noindex, nofollow",
  "Content-Security-Policy":
    "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=()",
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Resource-Policy": "same-origin",
};

export const jsonResponse = (body: unknown, status = 200, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...baseHeaders, "Content-Type": "application/json; charset=utf-8", ...extra },
  });

export const htmlResponse = (body: string, status = 200, extra: Record<string, string> = {}) =>
  new Response(body, {
    status,
    headers: { ...baseHeaders, "Content-Type": "text/html; charset=utf-8", ...extra },
  });

/** Reads at most `max` bytes of the body, whatever the headers claim. Returns null when over. */
export async function boundedText(request: Request, max: number): Promise<string | null> {
  if (!request.body) return "";
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > max) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    all.set(c, at);
    at += c.length;
  }
  return new TextDecoder().decode(all);
}

/** Browsers send Sec-Fetch-Site; when present, a write must come from this very origin. */
const crossSite = (request: Request) => {
  const site = request.headers.get("sec-fetch-site");
  return site !== null && site !== "same-origin";
};

/** True when the Origin header names this very origin and the browser did not mark it cross-site. */
export const sameOrigin = (request: Request) =>
  request.headers.get("origin") === new URL(request.url).origin && !crossSite(request);

/** Client address: Vercel's `x-real-ip`, else the first `x-forwarded-for` entry, else "unknown". */
export function clientIp(request: Request): string {
  const real = request.headers.get("x-real-ip")?.trim();
  if (real) return real;
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || "unknown";
}

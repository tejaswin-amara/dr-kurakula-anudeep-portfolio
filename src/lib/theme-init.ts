// The script that runs in <head> before first paint: it marks the page as scripted and applies a stored
// theme choice, so a returning visitor never sees the wrong theme flash. The button itself is in theme.ts.
//
// BaseLayout renders this text as an inline script and adds its SHA-256 to the page's CSP with
// Astro.csp.insertScriptHash, so the strict script-src (no 'unsafe-inline') allows exactly this text.
// Edit the text and the hash follows at the next build. Keep it tiny; it runs on every page.
import { createHash } from "node:crypto";

export const themeInitScript = `(function(d){d.dataset.js="";try{var t=localStorage.getItem("theme");if(t==="light"||t==="dark"){d.dataset.theme=t;for(var m of document.querySelectorAll('meta[name="theme-color"]'))m.media=m.dataset.scheme===t?"all":"not all"}}catch(e){}})(document.documentElement)`;

export const themeInitHash: `sha256-${string}` = `sha256-${createHash("sha256").update(themeInitScript).digest("base64")}`;

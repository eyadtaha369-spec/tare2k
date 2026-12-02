/**
 * Pulls the pass token out of whatever a QR code contains, regardless of domain, so passes
 * printed from the old Vercel site keep scanning on the Cloudflare deployment. Handles:
 *   https://tare2k-theta.vercel.app/pass/<token>   (any domain, trailing slash, extra query)
 *   https://…/ticket/<token>  ·  …/t/<token>
 *   https://…/anything?id=<token>  (also token= / code= / pass= / t=)
 *   <token> on its own
 */
const TOKEN = /^[A-Za-z0-9_-]{20,}$/;
const PATH_KEYS = ["pass", "ticket", "tickets", "t"];
const QUERY_KEYS = ["id", "token", "code", "pass", "ticket", "t"];

export function extractPassToken(raw: string): string | null {
  let text = String(raw ?? "").trim();
  if (!text) return null;
  try {
    text = decodeURIComponent(text);
  } catch {
    /* keep as-is */
  }
  if (TOKEN.test(text)) return text;

  // Parse as a URL (add a scheme if it was printed without one, e.g. "tare2k.vercel.app/pass/…")
  let url: URL | null = null;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `https://${text}`);
  } catch {
    url = null;
  }

  if (url) {
    for (const k of QUERY_KEYS) {
      const v = url.searchParams.get(k)?.trim();
      if (v && TOKEN.test(v)) return v;
    }
    const parts = url.pathname.split("/").filter(Boolean);
    for (let i = 0; i < parts.length - 1; i++) {
      if (PATH_KEYS.includes(parts[i].toLowerCase()) && TOKEN.test(parts[i + 1])) return parts[i + 1];
    }
    const last = parts[parts.length - 1];
    if (last && TOKEN.test(last)) return last;
  }

  // Last resort: a /pass/… or /ticket/… fragment anywhere in the text
  const m = text.match(/\/(?:pass|ticket|tickets|t)\/([A-Za-z0-9_-]{20,})/i) ?? text.match(/[?&](?:id|token|code|pass|ticket|t)=([A-Za-z0-9_-]{20,})/i);
  return m ? m[1] : null;
}

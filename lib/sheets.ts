import "server-only";
import { env } from "./env";

/** Error from the Google Apps Script backend, with enough detail to diagnose it. */
export class SheetsError extends Error {
  constructor(message: string, public action: string, public status?: number, public raw?: string) {
    super(message);
    this.name = "SheetsError";
  }
}

// Some Cloudflare Workers runtimes reject the `cache` option on fetch ("not implemented").
// We try with `cache: "no-store"` first and fall back without it, remembering the result.
let cacheOptionSupported = true;

async function post(url: string, body: string) {
  const init: RequestInit = {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body,
    redirect: "follow", // Apps Script answers POST with a 302 to script.googleusercontent.com
  };
  if (cacheOptionSupported) {
    try {
      return await fetch(url, { ...init, cache: "no-store" });
    } catch (e) {
      if (!/cache/i.test(String((e as Error)?.message ?? e))) throw e;
      cacheOptionSupported = false;
      console.warn("[sheets] fetch `cache` option unsupported here — retrying without it");
    }
  }
  return fetch(url, init);
}

/** Calls the Google Apps Script backend. Server-side only (holds the secret). Never fails silently. */
export async function sheets<T = Record<string, unknown>>(action: string, payload: Record<string, unknown> = {}): Promise<T> {
  const url = env("APPS_SCRIPT_URL")?.trim();
  const secret = env("APPS_SCRIPT_SECRET")?.trim();
  const missing = [!url && "APPS_SCRIPT_URL", !secret && "APPS_SCRIPT_SECRET"].filter(Boolean);
  if (missing.length) {
    const err = new SheetsError(`Google Sheets backend is not configured: missing ${missing.join(", ")}.`, action);
    console.error("[sheets]", err.message);
    throw err;
  }

  let res: Response;
  try {
    res = await post(url!, JSON.stringify({ secret, action, payload }));
  } catch (e) {
    const err = new SheetsError(`Could not reach Apps Script (${action}): ${(e as Error)?.message ?? e}`, action);
    console.error("[sheets]", err.message);
    throw err;
  }

  const text = await res.text();
  const snippet = text.slice(0, 300).replace(/\s+/g, " ").trim();

  if (!res.ok) {
    const err = new SheetsError(`Apps Script HTTP ${res.status} on ${action}: ${snippet}`, action, res.status, snippet);
    console.error("[sheets]", err.message);
    throw err;
  }

  let data: T & { error?: string };
  try {
    data = JSON.parse(text);
  } catch {
    // A Google sign-in / "access denied" HTML page means the Web App isn't deployed for "Anyone"
    const hint = /<html|<!doctype/i.test(text)
      ? " (got an HTML page — check the Web App is deployed with access 'Anyone' and the URL ends in /exec)"
      : "";
    const err = new SheetsError(`Unexpected response from Apps Script on ${action}${hint}: ${snippet}`, action, res.status, snippet);
    console.error("[sheets]", err.message);
    throw err;
  }

  if (data.error) {
    const msg =
      data.error === "Unauthorized"
        ? "Apps Script rejected the secret (Unauthorized) — APPS_SCRIPT_SECRET must match the SECRET script property."
        : data.error === "Unknown action"
          ? `Apps Script doesn't know "${action}" — paste the latest apps-script/Code.gs and deploy a new version.`
          : data.error;
    // Business errors (e.g. duplicate booking) are expected; only log configuration problems loudly
    if (data.error === "Unauthorized" || data.error === "Unknown action") console.error("[sheets]", msg);
    throw new SheetsError(msg, action, res.status, data.error);
  }
  return data;
}

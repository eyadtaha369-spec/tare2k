/**
 * Reads a server setting. On Vercel / Node it's in process.env. On Cloudflare Workers (OpenNext)
 * the Worker's variables and secrets are bindings; OpenNext normally copies them into process.env,
 * but we also read the request's Cloudflare context directly in case it doesn't.
 */
const CF_CONTEXT = Symbol.for("__cloudflare-context__");

export function env(name: string): string | undefined {
  const fromProcess = typeof process !== "undefined" ? process.env?.[name] : undefined;
  if (fromProcess) return fromProcess;
  try {
    const ctx = (globalThis as unknown as Record<symbol, { env?: Record<string, unknown> } | undefined>)[CF_CONTEXT];
    const v = ctx?.env?.[name];
    if (typeof v === "string" && v) return v;
  } catch {
    /* not on Cloudflare */
  }
  const g = (globalThis as unknown as Record<string, unknown>)[name]; // old service-worker style globals
  return typeof g === "string" && g ? g : undefined;
}

/** Where each setting was found — for the health check (never the values). */
export function envSource(name: string): "process.env" | "cloudflare" | "missing" {
  if (typeof process !== "undefined" && process.env?.[name]) return "process.env";
  return env(name) ? "cloudflare" : "missing";
}

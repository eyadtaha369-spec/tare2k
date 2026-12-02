import { NextResponse } from "next/server";
import { sheets } from "@/lib/sheets";
import { getStaff } from "@/lib/auth";
import { env, envSource } from "@/lib/env";

export const dynamic = "force-dynamic";
export const revalidate = 0;

/**
 * Connection check for the Google Sheets backend. Shows which settings are present (never their
 * values), the Apps Script version and the exact error if a call fails — handy after a redeploy.
 */
export async function GET() {
  const settings = {
    APPS_SCRIPT_URL: envSource("APPS_SCRIPT_URL"),
    APPS_SCRIPT_URL_ends_with_exec: !!env("APPS_SCRIPT_URL")?.trim().endsWith("/exec"),
    APPS_SCRIPT_SECRET: envSource("APPS_SCRIPT_SECRET"),
    SESSION_SECRET: envSource("SESSION_SECRET"),
    ADMIN_PASSWORD: envSource("ADMIN_PASSWORD"),
    NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL || "(not set — using default)",
  };
  const out: Record<string, unknown> = { env: settings };
  try {
    const { bookings } = await sheets<{ bookings: unknown[] }>("listBookings", { status: "all", archived: "active" });
    out.sheets = "connected";
    // Booking count only for a logged-in admin
    if ((await getStaff().catch(() => null))?.role === "admin") out.activeBookings = bookings.length;
  } catch (e) {
    out.sheets = "error";
    out.message = (e as Error).message;
    return NextResponse.json(out, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
  out.appsScriptVersion = await sheets<{ version: number }>("version").then((v) => v.version).catch(() => "old (no version action)");
  return NextResponse.json(out, { headers: { "Cache-Control": "no-store" } });
}

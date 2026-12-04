import { NextResponse } from "next/server";
import { getStaff } from "@/lib/auth";
import { sheets } from "@/lib/sheets";
import { cairoToday } from "@/lib/trips";

export const dynamic = "force-dynamic";

/** Restore archived bookings: { ids: [...] } or { upcoming: true } (all un-scanned bookings for today or later). */
export async function POST(req: Request) {
  const staff = await getStaff();
  if (staff?.role !== "admin") return NextResponse.json({ error: "Admins only" }, { status: 403 });
  const body = await req.json().catch(() => ({}));
  const ids = Array.isArray(body.ids) ? body.ids.map(String).slice(0, 500) : [];
  const upcoming = body.upcoming === true;
  if (!ids.length && !upcoming) return NextResponse.json({ error: "Nothing to restore." }, { status: 400 });
  try {
    return NextResponse.json(await sheets("restoreBookings", { ids, upcoming, today: cairoToday() }));
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}

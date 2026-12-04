import { NextResponse } from "next/server";
import { getStaff } from "@/lib/auth";
import { sheets } from "@/lib/sheets";
import { cairoToday } from "@/lib/trips";

export const dynamic = "force-dynamic";

/** Apps Script v4+ is required: older versions archive EVERY active booking, including upcoming ones. */
async function requireSafeScript() {
  const v = await sheets<{ version: number }>("version").catch(() => null);
  if (!v || v.version < 4) {
    return NextResponse.json(
      {
        error:
          "Your Google Apps Script is outdated and would archive upcoming bookings too. " +
          "Paste the latest apps-script/Code.gs and deploy a new version first. | حدّث كود Apps Script الأول.",
      },
      { status: 409 },
    );
  }
  return null;
}

/**
 * "Archive completed & scanned": archives only bookings that are scanned, or whose trip date is
 * before today (Egypt time). Un-scanned bookings for today or later always stay active.
 */
export async function POST() {
  const staff = await getStaff();
  if (staff?.role !== "admin") return NextResponse.json({ error: "Admins only" }, { status: 403 });
  const blocked = await requireSafeScript();
  if (blocked) return blocked;

  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Cairo", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(new Date());
  const g = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  const batch = `${g("year")}-${g("month")}-${g("day")} ${g("hour")}:${g("minute")}`;
  try {
    return NextResponse.json(await sheets("archiveAll", { batch, today: cairoToday(), by: staff.name }));
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}

import { NextResponse } from "next/server";
import { getStaff } from "@/lib/auth";
import { sheets } from "@/lib/sheets";
import { extractPassToken } from "@/lib/qr";

export const dynamic = "force-dynamic";


export async function POST(req: Request) {
  const staff = await getStaff();
  if (!staff) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { code, trip_code, trip_date, confirm } = await req.json();
  // Works for raw codes and for links from any domain (old Vercel passes included)
  const token = extractPassToken(String(code ?? ""));
  if (!token) {
    return NextResponse.json({ result: "invalid", message: "Not a TARE2K boarding pass." });
  }
  try {
    const r = await sheets("checkin", { token, trip_code, trip_date, confirm: !!confirm, by: staff.name, staff_id: staff.uid });
    return NextResponse.json(r);
  } catch (e) {
    return NextResponse.json({ result: "invalid", message: (e as Error).message });
  }
}

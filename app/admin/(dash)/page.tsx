import { redirect } from "next/navigation";
import { getStaff } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function AdminHome() {
  const staff = await getStaff();
  redirect(staff?.role === "admin" ? "/admin/requests" : "/admin/scan");
}

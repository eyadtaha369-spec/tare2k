import { redirect } from "next/navigation";
import { getStaff } from "@/lib/auth";
import RequestsView from "./RequestsView";

export const dynamic = "force-dynamic";

export default async function RequestsPage() {
  const staff = await getStaff();
  if (staff?.role !== "admin") redirect("/admin/scan");
  return <RequestsView />;
}

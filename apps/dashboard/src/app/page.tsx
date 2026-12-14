import { identity } from "@/lib/session";
import { redirect } from "next/navigation";
export default async function Home() {
  const me = await identity();
  if (!me) redirect("/login");
  if (me.permissions.includes("operations.read")) redirect("/admin/dashboard");
  redirect("/seller/dashboard");
}

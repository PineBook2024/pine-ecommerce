import { NewCatalogBook } from "@/components/catalog-editor";
import { identity, api } from "@/lib/session";
import { redirect } from "next/navigation";
export default async function Create() {
  if (!(await identity())) redirect("/login");
  await api("seller/dashboard");
  return (
    <main className="container">
      <h1>A new story starts here.</h1>
      <NewCatalogBook />
    </main>
  );
}

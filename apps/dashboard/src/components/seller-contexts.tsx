"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { request } from "@books/api-client";
export function SellerContexts({
  sellers,
}: {
  sellers: { id: number; display_name: string }[];
}) {
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  return (
    <section className="panel">
      <h2>Seller organization</h2>
      {sellers.map((seller) => (
        <button
          key={seller.id}
          disabled={busy}
          onClick={() => {
            setBusy(true);
            setMessage("");
            void request("/api", "seller/context/select", {
              method: "POST",
              body: JSON.stringify({ seller_id: seller.id }),
            })
              .then(() => {
                router.refresh();
                setMessage("Selected " + seller.display_name);
              })
              .catch((e: Error) => setMessage(e.message))
              .finally(() => setBusy(false));
          }}
        >
          {seller.display_name}
        </button>
      ))}
      <p role="status">{message}</p>
    </section>
  );
}

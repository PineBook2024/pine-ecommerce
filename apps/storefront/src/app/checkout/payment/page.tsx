import { PaymentView } from "@/features/commerce/views";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ session_id?: string }>;
}) {
  return (
    <main className="container">
      <PaymentView sessionId={(await searchParams).session_id} payment />
    </main>
  );
}

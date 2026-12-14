import { CommerceScreen } from "@/features/commerce/screens";
import type { Currency } from "@books/api-client";
export function NativeCheckout({ currency }: { currency: Currency }) {
  void currency;
  return <CommerceScreen path={["checkout"]} />;
}

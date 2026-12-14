import { SellerReportScreen } from "@/features/content/screens";
import { SellerFinanceScreen } from "@/features/seller-finance/screens";
import { CommerceScreen } from "@/features/commerce/screens";
import { PodReadinessScreen } from "@/features/fulfillment/screens";
import {
  SellerPricing,
  ListingPricing,
} from "@/features/seller-pricing/components";
import { useLocalSearchParams } from "expo-router";
import { SellerBooks } from "@/features/seller-books";
import { Screen } from "@/features/screen";
export default function Page() {
  const { path } = useLocalSearchParams<{ path: string[] }>();
  if (path?.[0] === "analytics") return <SellerReportScreen />;
  if (
    ["earnings", "payouts", "statements", "disputes"].includes(path?.[0] ?? "")
  )
    return (
      <SellerFinanceScreen
        key={path.join("/")}
        view={path[0]}
        id={path[1] ? Number(path[1]) : undefined}
      />
    );
  if (path?.[0] === "pod-products") return <PodReadinessScreen />;
  if (path?.[0] === "pricing")
    return (
      <SellerPricing
        initialTab={path[1] === "history" ? "history" : "prices"}
      />
    );
  if (path?.[0] === "books" && path?.[2] === "pricing")
    return <ListingPricing listing={Number(path[1])} />;
  if (path?.[0] === "books") return <SellerBooks path={path.slice(1)} />;
  if (path?.[0] === "orders") return <CommerceScreen path={path} seller />;
  return <Screen area="seller" path={path ?? []} />;
}

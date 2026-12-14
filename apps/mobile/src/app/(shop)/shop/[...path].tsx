import { ContentPageScreen } from "@/features/content/screens";
import { CommerceScreen } from "@/features/commerce/screens";
import { LibraryScreen } from "@/features/fulfillment/screens";
import { useLocalSearchParams } from "expo-router";
import { Screen } from "@/features/screen";
import { HomeScreen } from "@/features/home/screen";
import { BookDetailScreen } from "@/features/catalog/book-detail";
import { CartScreen } from "@/features/commerce/cart-screen";
import { CheckoutScreen } from "@/features/commerce/checkout-screen";
export default function Page() {
  const { path } = useLocalSearchParams<{ path: string[] }>();
  if (path?.[0] === "cart") return <CartScreen />;
  if (path?.[0] === "checkout") return <CheckoutScreen />;
  if (path?.[0] === "search") return <HomeScreen explore />;
  if (path?.[0] === "books" && path[1])
    return <BookDetailScreen key={path[1]} slug={path[1]} />;
  if (path?.[0] === "pages" && path[1])
    return <ContentPageScreen slug={path[1]} />;
  if (path?.[0] === "library")
    return <LibraryScreen id={path[1] ? Number(path[1]) : undefined} />;
  if (["cart", "checkout", "orders"].includes(path?.[0]))
    return <CommerceScreen path={path} />;
  return <Screen area="shop" path={path ?? []} />;
}

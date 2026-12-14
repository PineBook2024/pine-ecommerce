import { MarketingPreferences } from "@/features/content/screens";
import { CommerceScreen } from "@/features/commerce/screens";
import { LibraryScreen } from "@/features/fulfillment/screens";
import { useLocalSearchParams } from "expo-router";
import { Screen } from "@/features/screen";
import { NotificationsScreen } from "@/features/account/notifications-screen";
import { SettingsScreen } from "@/features/account/settings-screen";
export default function Page() {
  const { path } = useLocalSearchParams<{ path: string[] }>();
  if (path?.[0] === "notifications") return <NotificationsScreen />;
  if (path?.[0] === "settings") return <SettingsScreen />;
  if (path?.[0] === "marketing-preferences") return <MarketingPreferences />;
  if (path?.[0] === "library")
    return <LibraryScreen id={path[1] ? Number(path[1]) : undefined} />;
  if (path?.[0] === "orders") return <CommerceScreen path={path} />;
  return <Screen area="account" path={path ?? []} />;
}

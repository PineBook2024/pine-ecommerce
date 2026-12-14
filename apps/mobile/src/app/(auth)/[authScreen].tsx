import { useLocalSearchParams } from "expo-router";
import { AuthScreen } from "@/features/auth";
import { ResetPassword, VerifyEmail } from "@/features/recovery";
export default function Page() {
  const params = useLocalSearchParams<{
    authScreen: string;
    token?: string;
    email?: string;
    id?: string;
    hash?: string;
    expires?: string;
    signature?: string;
  }>();
  if (params.authScreen === "reset-password")
    return <ResetPassword token={params.token} email={params.email} />;
  if (params.authScreen === "verify-email")
    return <VerifyEmail params={params} />;
  return <AuthScreen screen={params.authScreen} />;
}

import type { Metadata } from "next";
import { AuthScreen } from "@/components/auth-screen";
export const metadata: Metadata = { title: "Sign In · Pine Book Publishing" };
export default function Login() {
  return <AuthScreen mode="login" />;
}

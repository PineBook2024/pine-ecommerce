import type { Metadata } from "next";
import { AuthScreen } from "@/components/auth-screen";
export const metadata: Metadata = {
  title: "Create Account · Pine Book Publishing",
};
export default function Register() {
  return <AuthScreen mode="register" />;
}

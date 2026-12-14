import { ScrollView, Text } from "react-native";
import { Link, router } from "expo-router";
import { Form, styles } from "@/components/ui";
import { useAuth } from "@/services/api";
import { useQueryClient } from "@tanstack/react-query";
import { AuthEntryScreen } from "./auth-entry/screen";
import { ForgotPasswordScreen } from "./auth-entry/forgot-password";
export function AuthScreen({ screen }: { screen: string }) {
  if (screen === "forgot-password") return <ForgotPasswordScreen />;
  if (screen === "login" || screen === "register")
    return <AuthEntryScreen key={screen} register={screen === "register"} />;
  return <BasicAuthScreen screen={screen} />;
}
function BasicAuthScreen({ screen }: { screen: string }) {
  const setToken = useAuth((s) => s.setToken);
  const client = useQueryClient();
  const register = screen === "register";
  const forgot = screen === "forgot-password";
  return (
    <ScrollView contentContainerStyle={styles.page}>
      <Text style={styles.badge}>Your next chapter</Text>
      <Text style={styles.title}>
        {register
          ? "Make room for stories."
          : forgot
            ? "Reset your password."
            : "Welcome back."}
      </Text>
      <Form
        endpoint={
          "auth/" +
          (register ? "register" : forgot ? "forgot-password" : "login")
        }
        fields={[
          ...(register ? [{ name: "name", label: "Full name" }] : []),
          { name: "email", label: "Email" },
          ...(!forgot
            ? [{ name: "password", label: "Password", secret: true }]
            : []),
          ...(register
            ? [
                {
                  name: "password_confirmation",
                  label: "Confirm password",
                  secret: true,
                },
              ]
            : !forgot
              ? [{ name: "otp", label: "Authenticator code (if enabled)" }]
              : []),
        ]}
        values={{ channel: "native" }}
        title={
          register ? "Create account" : forgot ? "Send reset link" : "Sign in"
        }
        onSuccess={async (value) => {
          const result = value as { data: { token?: string } };
          if (result.data.token) {
            await setToken(result.data.token);
            client.clear();
            router.replace("/shop");
          }
        }}
      />
      <Link href="/login">Sign in</Link>
      <Link href="/register">Create an account</Link>
      <Link href="/forgot-password">Forgot password?</Link>
      <Link href="/shop">Explore books</Link>
    </ScrollView>
  );
}

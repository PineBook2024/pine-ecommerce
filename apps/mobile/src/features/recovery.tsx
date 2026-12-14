import { ScrollView, Text } from "react-native";
import { Link } from "expo-router";
import { Form, styles } from "@/components/ui";
export function ResetPassword({
  token,
  email,
}: {
  token?: string;
  email?: string;
}) {
  return (
    <ScrollView contentContainerStyle={styles.page}>
      <Text style={styles.title}>A fresh start.</Text>
      <Text style={styles.text}>
        Use at least 12 characters, mixed case and a number.
      </Text>
      <Form
        endpoint="auth/reset-password"
        values={{ token }}
        fields={[
          { name: "email", label: "Email", value: email },
          { name: "password", label: "New password", secret: true },
          {
            name: "password_confirmation",
            label: "Confirm password",
            secret: true,
          },
        ]}
        title="Reset password"
      />
      <Link href="/login">Sign in</Link>
    </ScrollView>
  );
}
export function VerifyEmail({
  params,
}: {
  params: Record<string, string | undefined>;
}) {
  const query = new URLSearchParams();
  for (const key of ["id", "hash", "expires", "signature"])
    if (params[key]) query.set(key, params[key]!);
  return (
    <ScrollView contentContainerStyle={styles.page}>
      <Text style={styles.title}>Verify your email.</Text>
      <Text style={styles.text}>
        Sign in to this account, then confirm the verification link.
      </Text>
      <Form
        endpoint={"auth/verify-email?" + query.toString()}
        fields={[]}
        title="Confirm email"
      />
      <Link href="/login">Sign in</Link>
    </ScrollView>
  );
}

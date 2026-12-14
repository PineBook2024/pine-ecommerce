import { ActionForm } from "@/components/forms";
export default async function Reset({
  searchParams,
}: {
  searchParams: Promise<{ token?: string; email?: string }>;
}) {
  const p = await searchParams;
  return (
    <main className="container">
      <h1>Choose a new password</h1>
      <ActionForm
        endpoint="auth/reset-password"
        values={{ token: p.token, email: p.email }}
        fields={[
          {
            name: "password",
            label: "New password",
            type: "password",
            required: true,
          },
          {
            name: "password_confirmation",
            label: "Confirm password",
            type: "password",
            required: true,
          },
        ]}
        label="Reset password"
        redirectTo="/login"
      />
    </main>
  );
}

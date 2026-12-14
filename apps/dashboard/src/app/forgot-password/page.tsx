import { ActionForm } from "@/components/forms";
export default function Forgot() {
  return (
    <main className="container">
      <h1>Reset your password</h1>
      <ActionForm
        endpoint="auth/forgot-password"
        fields={[
          { name: "email", label: "Email", type: "email", required: true },
        ]}
        label="Send reset link"
      />
    </main>
  );
}

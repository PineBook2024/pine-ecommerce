import { ActionForm } from "@/components/forms";
export default async function Verify({
  searchParams,
}: {
  searchParams: Promise<Record<string, string>>;
}) {
  const params = await searchParams;
  const url = new URLSearchParams(params);
  return (
    <main className="container">
      <h1>Verify your email</h1>
      <p>Sign in to this account, then confirm your email address.</p>
      <ActionForm
        endpoint={"auth/verify-email?" + url.toString()}
        fields={[]}
        label="Verify email"
      />
    </main>
  );
}

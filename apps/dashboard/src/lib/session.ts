import "server-only";
import { cookies } from "next/headers";
import { request } from "@books/api-client";
export const base = process.env.API_URL ?? "http://127.0.0.1:8000/api/v1";
export async function api<T>(path: string): Promise<T> {
  const jar = await cookies();
  const token = jar.get("books_session")?.value;
  return request<T>(base, path, {
    headers: {
      Cookie: jar.toString(),
      Origin: process.env.AUTH_ORIGIN ?? "http://localhost:3000",
      ...(token ? { Authorization: "Bearer " + token } : {}),
    },
  });
}
export async function identity(): Promise<{
  user: {
    id: number;
    name: string;
    email: string;
    email_verified_at: string | null;
  };
  permissions: string[];
  sellers: {
    id: number;
    display_name: string;
    status: string;
    membership_status: string;
  }[];
  mfa_confirmed: boolean;
} | null> {
  try {
    return (
      await api<{ data: Awaited<ReturnType<typeof identity>> }>("auth/me")
    ).data;
  } catch {
    return null;
  }
}

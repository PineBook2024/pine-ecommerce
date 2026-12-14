export const currencies = ["USD", "CAD"] as const;
export type Currency = (typeof currencies)[number];
export const formats = [
  "epub",
  "pdf",
  "paperback",
  "hardcover",
  "audiobook",
] as const;
export function validPrice(value: string): boolean {
  return /^\d{1,8}(\.\d{1,2})?$/.test(value);
}
export function formatMoney(
  value: string | number,
  currency: Currency,
): string {
  return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(
    Number(value),
  );
}
export { sha256 } from "./sha256";

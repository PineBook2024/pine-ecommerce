import type { CSSProperties } from "react";

const paths: Record<string, string> = {
  panel: "M3 3h18v18H3ZM9 3v18",
  refresh:
    "M20 7v5h-5M4 17v-5h5M6 7a7 7 0 0 1 12-2l2 3M4 16l2 3a7 7 0 0 0 12-2",
  download: "M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5",
  refund: "M8 3 3 8l5 5M3 8h11a7 7 0 1 1-6 11",
  home: "m3 10 9-7 9 7v11h-7v-7h-4v7H3Z",
  users:
    "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m20 0v-2a4 4 0 0 0-3-3.87M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8m8-7.87a4 4 0 0 1 0 7.75",
  book: "M12 5C8 2 4 3 2 4v15c4-2 7-1 10 1m0-15c4-3 8-2 10-1v15c-4-2-7-1-10 1V5M6 7v7m12-7v7",
  cart: "M2 3h3l3 12h12l2-9H6m3 15h.01M19 21h.01M9 18h11",
  file: "M14 2H5v20h14V7Zm0 0v6h5M8 12h8m-8 4h8",
  truck:
    "M1 5h13v13H1ZM14 10h5l4 5v3h-9M7 18a3 3 0 1 0-6 0 3 3 0 0 0 6 0m16 0a3 3 0 1 0-6 0 3 3 0 0 0 6 0",
  wallet: "M21 8H4a2 2 0 0 1 0-4h15v4M3 7v14h18V8m0 5h-6v4h6m-3-2h.01",
  chart: "M3 3v18h19M6 16l5-6 4 3 6-9m-6 0h6v6",
  megaphone: "M3 10v6h5l12 5V4L8 10Zm5 6 2 6H6l-2-6m19-6v6",
  user: "M20 21v-2a7 7 0 0 0-14 0v2ZM13 11a5 5 0 1 0 0-10 5 5 0 0 0 0 10",
  star: "m12 2 3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1Z",
  shield: "m12 2 9 4v6c0 5-5 9-9 11-4-2-9-6-9-11V6Zm-4 10 3 3 5-6",
  settings:
    "m9 2-1 4-4 1-2 5 3 3-1 4 5 3 3-3 4 1 3-5-3-3 1-4-5-3Zm6 10a3 3 0 1 0-6 0 3 3 0 0 0 6 0",
  search: "M20 20l-5-5M17 10a7 7 0 1 0-14 0 7 7 0 0 0 14 0",
  bell: "M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9m-8 12h4",
  chevron: "m7 10 5 5 5-5",
  calendar: "M4 5h16v17H4ZM8 2v6m8-6v6M4 11h16",
  plus: "M12 4v16M4 12h16",
  arrow: "M4 12h16m-6-6 6 6-6 6",
  trend: "M3 17 9 11l4 4 8-11m-6 0h6v6",
  bars: "M4 13v8h3v-8Zm7-6v14h3V7Zm7-5v19h3V2Z",
  coins:
    "M21 6c0 2-4 4-9 4S3 8 3 6s4-4 9-4 9 2 9 4ZM3 6v5c0 2 4 4 9 4s9-2 9-4V6M3 11v5c0 2 4 4 9 4s9-2 9-4v-5",
  warning: "m12 2 11 20H1Zm0 6v6m0 3v1",
  lock: "M6 11h12v11H6Zm3 0V6a3 3 0 0 1 6 0v5m-3 4v3",
  check: "m5 12 4 4L19 6",
  menu: "M3 6h18M3 12h18M3 18h18",
  tag: "M2 3h9l11 11-8 8L2 10Zm5 4h.01",
};
export function AdminIcon({
  name,
  size = 22,
  style,
}: {
  name: string;
  size?: number;
  style?: CSSProperties;
}) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
      style={style}
    >
      <path d={paths[name] ?? paths.file} />
    </svg>
  );
}

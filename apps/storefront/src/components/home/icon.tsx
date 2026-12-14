import type { SVGProps } from "react";
const paths: Record<string, string> = {
  refresh:
    "M20 7v5h-5M4 17v-5h5M6 7a7 7 0 0 1 12-2l2 3M4 16l2 3a7 7 0 0 0 12-2",
  moon: "M21 13A9 9 0 0 1 11 3a9 9 0 1 0 10 10Z",
  search: "M21 21l-6-6M17 10a7 7 0 1 0-14 0 7 7 0 0 0 14 0",
  user: "M20 21v-2a7 7 0 0 0-14 0v2M13 11a5 5 0 1 0 0-10 5 5 0 0 0 0 10",
  heart: "M20 4a5 5 0 0 0-8 2 5 5 0 0 0-8-2c-5 5 3 11 8 16 5-5 13-11 8-16Z",
  cart: "M2 3h3l3 12h12l2-9H6m3 15h.01M19 21h.01M9 18h11",
  book: "M12 5C8 2 4 3 2 4v15c4-2 7-1 10 1m0-15c4-3 8-2 10-1v15c-4-2-7-1-10 1V5",
  arrow: "M4 12h16m-6-6 6 6-6 6",
  chevron: "m7 10 5 5 5-5",
  leaf: "M20 3C7 1 2 8 5 15s15 2 15-12ZM4 21 16 8",
  gift: "M3 8h18v5H3Zm2 5v9h14v-9M12 8v14m0-14C3 8 4 1 8 3l4 5Zm0 0c9 0 8-7 4-5l-4 5Z",
  truck:
    "M1 5h13v13H1ZM14 10h5l4 5v3h-9M7 18a3 3 0 1 0-6 0 3 3 0 0 0 6 0m16 0a3 3 0 1 0-6 0 3 3 0 0 0 6 0",
  shield: "m12 2 9 4v6c0 5-5 9-9 11-4-2-9-6-9-11V6Zm-4 10 3 3 5-6",
  mail: "M2 4h20v16H2Zm0 0 10 9L22 4",
  menu: "M3 6h18M3 12h18M3 18h18",
  star: "m12 2 3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1Z",
  sun: "M12 3V1m0 22v-2M3 12H1m22 0h-2M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2M17 12a5 5 0 1 0-10 0 5 5 0 0 0 10 0",
  return: "M8 3 3 8l5 5M3 8h11a7 7 0 1 1-6 11",
  instagram:
    "M5 2h14a3 3 0 0 1 3 3v14a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3V5a3 3 0 0 1 3-3Zm11 10a4 4 0 1 0-8 0 4 4 0 0 0 8 0m2-6h.01",
};
export function ShopIcon({
  name,
  size = 20,
  ...props
}: SVGProps<SVGSVGElement> & { name: string; size?: number }) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <path d={paths[name] ?? paths.book} />
    </svg>
  );
}

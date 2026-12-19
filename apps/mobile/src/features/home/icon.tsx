import { Platform } from "react-native";
import { SvgXml } from "react-native-svg";

const paths = {
  star: "m12 2 3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1Z",
  gift: "M3 8h18v5H3Zm2 5v9h14v-9M12 8v14m0-14C3 8 4 1 8 3l4 5Zm0 0c9 0 8-7 4-5l-4 5Z",
  sun: "M12 8a4 4 0 1 1 0 8 4 4 0 0 1 0-8ZM12 1v3m0 16v3M1 12h3m16 0h3M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2",
  moon: "M21 14A9 9 0 0 1 10 3a9 9 0 1 0 11 11Z",
  monitor: "M2 3h20v14H2ZM12 17v4m-5 0h10",
  language:
    "M2 4h13M8 2v3m-4 2c2 6 5 8 9 10M12 4c-1 6-4 10-10 13m12 5 4-12 4 12m-7-4h6",
  info: "M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM12 11v7m0-12v1",
  mail: "M2 4h20v16H2Zm0 0 10 9L22 4",
  trash: "M3 6h18M9 6V3h6v3M5 6l1 16h12l1-16M10 10v8m4-8v8",
  minus: "M4 12h16",
  tag: "M2 3h9l11 11-8 8L2 10Zm5 4h.01",
  lock: "M5 10h14v12H5Zm3 0V6a4 4 0 0 1 8 0v4m-4 5v3",
  settings:
    "m9 2-1 3-3 1-3 3 2 3-1 3 3 3 3-1 3 2 3-2 3 1 3-3-1-3 2-3-3-3-3-1-1-3Zm6 10a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z",
  pin: "M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0Zm-5 0a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z",
  card: "M3 4h18v16H3ZM3 9h18M6 15h5",
  download: "M12 2v13m-5-5 5 5 5-5M3 16v6h18v-6",
  bookmark: "M5 2h14v20l-7-5-7 5Z",
  help: "M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM9 8a3 3 0 1 1 4 3c-1 1-1 2-1 3m0 3h.01",
  logout: "M9 3H3v18h6m5-14 5 5-5 5M8 12h13",
  edit: "m4 16 12-12 4 4L8 20l-5 1Zm10-10 4 4",
  crown: "M3 6 7 10l5-7 5 7 4-4-2 13H5ZM6 22h12",
  plus: "M12 4v16M4 12h16",
  back: "m15 4-8 8 8 8",
  share: "M12 16V2m-5 5 5-5 5 5M5 10H3v12h18V10h-2",
  headphones: "M3 14v-3a9 9 0 0 1 18 0v3M3 12h4v9H3Zm14 0h4v9h-4Z",
  file: "M5 2h9l5 5v15H5Zm9 0v6h5M8 12h8M8 16h8",
  truck:
    "M1 4h13v13H1Zm13 5h5l4 5v3h-9M8 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0Zm14 0a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z",
  shield: "M12 2 3 6v6c0 6 9 10 9 10s9-4 9-10V6ZM8 12l3 3 5-6",
  box: "m2 7 10-5 10 5v12l-10 4-10-4Zm0 0 10 5 10-5M12 12v11M7 4l10 5",
  home: "m2 11 10-9 10 9M5 9v12h5v-7h4v7h5V9",
  search: "M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Zm-2 5 7 7",
  bag: "M4 7h16l1 15H3L4 7Zm4 2V6a4 4 0 0 1 8 0v3m-6 4 2 2 3-3",
  book: "M12 5C8 2 4 2 2 4v17c3-2 6-2 10 0 4-2 7-2 10 0V4c-3-2-6-2-10 1Zm0 0v16",
  user: "M17 7a5 5 0 1 1-10 0 5 5 0 0 1 10 0ZM3 22v-2a9 9 0 0 1 18 0v2",
  bell: "M5 10a7 7 0 0 1 14 0c0 6 3 7 3 7H2s3-1 3-7Zm4 10a3 3 0 0 0 6 0",
  filter: "M2 5h9m5 0h6M2 12h3m5 0h12M2 19h12m5 0h3M11 2v6M5 9v6m9 1v6",
  heart: "M12 21S2 15 2 8c0-6 8-7 10-1 2-6 10-5 10 1 0 7-10 13-10 13Z",
  business: "M3 22V7h6v15m0 0V2h6v20m0 0V11h6v11M6 10v2m6-7v2m6 7v2M1 22h22",
  kids: "M20 12a8 8 0 1 1-16 0 8 8 0 0 1 16 0ZM9 2c0 4 5 4 5 0M8 11h.1m8 0h.1m-8 5c3 2 5 2 8-1",
  leaf: "M20 3C7 1 0 9 6 17c7 7 16-1 14-14ZM5 22 17 7",
  grid: "M3 3h6v6H3Zm12 0h6v6h-6ZM3 15h6v6H3Zm12 0h6v6h-6Z",
  arrow: "M3 12h18m-7-7 7 7-7 7",
  chevron: "m9 4 8 8-8 8",
  close: "m5 5 14 14M5 19 19 5",
  check: "m4 12 5 5L21 5",
  pause: "M8 5v14M16 5v14",
  play: "m8 4 12 8-12 8Z",
} as const;
export type HomeIconName = keyof typeof paths;
export function HomeIcon({
  name,
  size = 24,
  color = "#005b53",
  filled = false,
}: {
  name: HomeIconName;
  size?: number;
  color?: string;
  filled?: boolean;
}) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="${filled ? color : "none"}" stroke="${color}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name]}"/></svg>`;
  return (
    <SvgXml
      xml={svg}
      width={size}
      height={size}
      accessible={Platform.OS === "web" ? undefined : false}
      aria-hidden={true}
      focusable={false}
      testID={`home-icon-${name}`}
    />
  );
}

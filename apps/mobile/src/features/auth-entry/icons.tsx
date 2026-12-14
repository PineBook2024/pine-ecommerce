import { Platform } from "react-native";
import { SvgXml } from "react-native-svg";
const paths = {
  back: "M15 4 7 12l8 8",
  arrow: "M4 12h16m-7-7 7 7-7 7",
  mail: "M3 5h18v14H3Zm0 0 9 8 9-8",
  lock: "M6 10h12v11H6Zm3 0V6a3 3 0 0 1 6 0v4m-3 4v3",
  eye: "M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Zm13 0a3 3 0 1 0-6 0 3 3 0 0 0 6 0",
  hidden:
    "m3 3 18 18M10 5c6-1 12 7 12 7a19 19 0 0 1-4 4M6 6a21 21 0 0 0-4 6s4 7 10 7c2 0 3-.5 4-1m-6-8 4 4",
  user: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4 21v-2a8 8 0 0 1 16 0v2Z",
  store:
    "M4 10v11h16V10M3 10l2-7h14l2 7m-18 0c0 4 4 4 5 0 0 4 4 4 4 0 0 4 4 4 4 0 1 4 5 4 5 0M9 21v-7h6v7",
  check: "m4 12 5 5L20 6",
  shield: "m12 2 9 4v6c0 5-5 9-9 11-4-2-9-6-9-11V6Zm-4 10 3 3 5-6",
};
export function AuthIcon({
  name,
  size = 23,
  color = "#193e46",
}: {
  name: keyof typeof paths;
  size?: number;
  color?: string;
}) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name]}"/></svg>`;
  return (
    <SvgXml
      xml={svg}
      width={size}
      height={size}
      accessible={Platform.OS === "web" ? undefined : false}
      aria-hidden={true}
      focusable={false}
      testID={`auth-icon-${name}`}
    />
  );
}

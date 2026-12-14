import { Platform } from "react-native";
import { SvgXml } from "react-native-svg";
const paths = {
  book: 'fill="currentColor" stroke="none" d="M11 5C7 2 3 3 1 4v16c4-2 7-1 10 1V5Zm2 0c4-3 8-2 10-1v16c-4-2-7-1-10 1V5Z"',
  headphones:
    'fill="none" stroke="currentColor" stroke-width="2" d="M3 14v-3a9 9 0 0 1 18 0v3M3 12h3v9H3a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2Zm18 0h-3v9h3a2 2 0 0 0 2-2v-5a2 2 0 0 0-2-2Z"',
  file: 'fill="none" stroke="currentColor" stroke-width="1.8" d="M5 1h9l5 5v17H5V1Zm9 0v6h5M8 10h3m-3 4h8m-8 4h6"',
  bag: 'fill="none" stroke="currentColor" stroke-width="1.8" d="M4 7h16l2 15H2L4 7Zm4 2V5a4 4 0 0 1 8 0v4"',
  arrow:
    'fill="none" stroke="currentColor" stroke-width="1.8" d="M3 12h17m-7-7 7 7-7 7"',
  chevron:
    'fill="none" stroke="currentColor" stroke-width="1.8" d="m8 3 9 9-9 9"',
};
export function FeatureIcon({
  name,
  size,
  color,
}: {
  name: keyof typeof paths;
  size: number;
  color: string;
}) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" stroke-linecap="round" stroke-linejoin="round"><path ${paths[name].replaceAll("currentColor", color)}/></svg>`;
  return (
    <SvgXml
      xml={svg}
      width={size}
      height={size}
      accessible={Platform.OS === "web" ? undefined : false}
      aria-hidden={true}
      focusable={false}
      testID={`feature-icon-${name}`}
    />
  );
}

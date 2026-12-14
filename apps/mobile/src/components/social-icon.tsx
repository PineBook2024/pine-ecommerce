import { Platform } from "react-native";
import { SvgXml } from "react-native-svg";
const icons = {
  Apple:
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 28"><path fill="#050505" d="M18.3 14.7c0-2.3 1.9-3.4 2-3.5-1.1-1.6-2.8-1.8-3.4-1.8-1.5-.2-2.9.9-3.7.9-.7 0-1.9-.9-3.1-.9-1.6 0-3.1 1-3.9 2.4-1.7 2.9-.4 7.2 1.2 9.5.8 1.1 1.7 2.4 3 2.3 1.2 0 1.6-.8 3.1-.8s1.9.8 3.2.8 2.1-1.2 2.8-2.3c.9-1.3 1.3-2.6 1.3-2.7-.1 0-2.5-1-2.5-3.9ZM15.8 7.9c.6-.8 1.1-1.9 1-3-.9 0-2.1.6-2.8 1.4-.6.7-1.2 1.9-1.1 3 .9.1 2.1-.5 2.9-1.4Z"/></svg>',
  Google:
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.5 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.7 17.7 9.5 24 9.5Z"/><path fill="#4285F4" d="M46.9 24.5c0-1.6-.1-3.3-.4-4.9H24v9.3h12.9c-.6 3-2.3 5.5-4.8 7.2l7.8 6C44.5 37.9 46.9 31.8 46.9 24.5Z"/><path fill="#FBBC05" d="M10.5 28.7a14.4 14.4 0 0 1 0-9.4l-7.9-6.1a24 24 0 0 0 0 21.6Z"/><path fill="#34A853" d="M24 48c6.5 0 12-2.2 16-5.9l-7.9-6c-2.2 1.5-4.9 2.4-8.1 2.4-6.3 0-11.6-4.2-13.5-9.8l-7.9 6.1C6.5 42.6 14.6 48 24 48Z"/></svg>',
  Facebook:
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><circle cx="16" cy="16" r="16" fill="#1877F2"/><path fill="#fff" d="M18.2 31.8V19.7h4l.6-4.7h-4.6v-3c0-1.4.4-2.3 2.3-2.3H23V5.5c-.5-.1-2-.2-3.7-.2-3.6 0-6 2.2-6 6.2V15h-4v4.7h4v12.1Z"/></svg>',
} as const;
export type SocialProvider = keyof typeof icons;
export function SocialIcon({
  name,
  width = 26,
  height = width,
}: {
  name: SocialProvider;
  width?: number;
  height?: number;
}) {
  return (
    <SvgXml
      xml={icons[name]}
      width={width}
      height={height}
      accessible={Platform.OS === "web" ? undefined : false}
      aria-hidden={true}
      focusable={false}
      testID={`social-icon-${name.toLowerCase()}`}
    />
  );
}

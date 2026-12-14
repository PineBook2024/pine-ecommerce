"use client";
import { AnimateButton } from "@/components/ui/animated";

import { ThemeProvider, useTheme } from "next-themes";
import type { ReactNode } from "react";
import { ShopIcon } from "./icon";
export function StorefrontTheme({ children }: { children: ReactNode }) {
  return (
    <ThemeProvider
      attribute="data-theme"
      storageKey="pine-color-theme"
      defaultTheme="light"
      enableSystem
      disableTransitionOnChange
    >
      {children}
    </ThemeProvider>
  );
}
export function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  return (
    <AnimateButton
      type="button"
      className="pine-theme-toggle"
      aria-label="Toggle color theme"
      title="Switch light / dark theme"
      onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
    >
      <span className="pine-theme-sun">
        <ShopIcon name="sun" size={18} />
      </span>
      <span className="pine-theme-moon">
        <ShopIcon name="moon" size={18} />
      </span>
    </AnimateButton>
  );
}

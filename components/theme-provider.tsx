"use client";

import { ThemeProvider as NextThemesProvider } from "next-themes";
import type { ComponentProps } from "react";

/**
 * Wraps next-themes so the app's already-defined `.dark` token block in
 * globals.css can actually be toggled. Uses the `class` strategy (adds/removes
 * `.dark` on <html>) which matches the `@custom-variant dark (&:is(.dark *))`
 * defined in globals.css.
 */
export function ThemeProvider({ children, ...props }: ComponentProps<typeof NextThemesProvider>) {
  return <NextThemesProvider {...props}>{children}</NextThemesProvider>;
}

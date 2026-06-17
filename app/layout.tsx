import type { Metadata } from "next";
import { Roboto, Roboto_Mono } from "next/font/google";
import "./globals.css";
import { AppShell } from "@/components/app-shell";
import { ThemeProvider } from "@/components/theme-provider";
import { Toaster } from "sonner";

const roboto = Roboto({
  variable: "--font-sans",
  subsets: ["latin"],
  weight: ["300", "400", "500", "700"],
});

const robotoMono = Roboto_Mono({
  variable: "--font-mono",
  subsets: ["latin"],
  weight: ["400", "500"],
});

export const metadata: Metadata = {
  title: "FileRight",
  description: "CPA-grade compliance app for self-employed Philippine professionals under the 8% income tax regime.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${roboto.variable} ${robotoMono.variable} h-full antialiased`}
      // next-themes sets the theme class on <html> before hydration; suppress the
      // expected attribute mismatch. (Body suppression below is for Grammarly etc.)
      suppressHydrationWarning
    >
      <body
        className="min-h-full bg-background text-foreground"
        // Grammarly and similar extensions inject attributes into <body>
        // post-render. suppressHydrationWarning scopes only to body's own
        // attributes (not its descendants) so it's a precise fix.
        suppressHydrationWarning
      >
        <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
          <AppShell>{children}</AppShell>
          <Toaster richColors position="bottom-right" theme="system" />
        </ThemeProvider>
      </body>
    </html>
  );
}

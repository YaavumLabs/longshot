import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: { default: "Longshot · leveraged odds", template: "%s · Longshot" },
  description:
    "Go 2-5x long or short on the probability of a pm-AMM prediction market. Solana devnet.",
};

export const viewport: Viewport = {
  themeColor: "#07090c",
};

/** Bare shell. `(site)` is the landing page, `(app)` the trading app with its own header and styles. */
export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // The landing page sets the design kit's attributes on <html> before hydration.
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`} suppressHydrationWarning>
      <body className="min-h-full">{children}</body>
    </html>
  );
}

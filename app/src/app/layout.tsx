import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono, Sora } from "next/font/google";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

/** Headlines, on the landing page and in the app. */
const sora = Sora({ variable: "--font-sora", subsets: ["latin"] });

export const metadata: Metadata = {
  // Absolute URLs for the share card. Set NEXT_PUBLIC_SITE_URL to serve it from another domain.
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || "https://longshot-odds.vercel.app"),
  title: { default: "Longshot · leveraged odds", template: "%s · Longshot" },
  description:
    "Go 2-5x long or short on the probability of a pm-AMM prediction market. Solana devnet.",
};

export const viewport: Viewport = {
  themeColor: "#060706",
};

/** Bare shell. `(site)` is the landing page, `(app)` the trading app with its own header and styles. */
export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} ${sora.variable} h-full antialiased`}>
      <body className="min-h-full">{children}</body>
    </html>
  );
}

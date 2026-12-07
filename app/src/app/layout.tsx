import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { SiteHeader } from "@/components/site-header";
import { WalletProvider } from "@/components/wallet-provider";
import "./globals.css";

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

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col font-sans">
        <WalletProvider>
          <SiteHeader />
          <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6">{children}</main>
          <footer className="border-t border-line px-4 py-5 text-xs text-faint sm:px-6">
            <div className="mx-auto flex max-w-6xl flex-col gap-1 sm:flex-row sm:justify-between">
              <span>Longshot · Solana devnet · play money (mUSDC). Not financial advice.</span>
              <span>
                Burner wallet + pm-AMM helpers from the{" "}
                <a className="underline hover:text-dim" href="https://predict-pm-amm.dev" target="_blank" rel="noreferrer">
                  pm-AMM hackathon kit
                </a>
                .
              </span>
            </div>
          </footer>
        </WalletProvider>
      </body>
    </html>
  );
}

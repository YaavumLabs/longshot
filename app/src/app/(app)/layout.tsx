import { SiteHeader } from "@/components/site-header";
import { WalletProvider } from "@/components/wallet-provider";
import "../globals.css";

/** The trading app: burner wallet, header, footer. */
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col font-sans">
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
    </div>
  );
}

import { SiteHeader } from "@/components/site-header";
import { WalletProvider } from "@/components/wallet-provider";
import "../globals.css";

/** The trading app: burner wallet, header, footer. */
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-bg font-sans text-ink">
      <WalletProvider>
        <SiteHeader />
        <main id="top" className="mx-auto w-full max-w-[1280px] flex-1 px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
          {children}
        </main>
        <footer className="border-t border-line">
          <div className="mx-auto flex max-w-[1280px] flex-col gap-2 px-4 py-6 text-[13px] text-faint sm:flex-row sm:justify-between sm:px-6 lg:px-8">
            <span>Longshot on Solana devnet. Play money (mUSDC), not financial advice.</span>
            <span>
              Burner wallet and pm-AMM helpers from the{" "}
              <a className="link text-dim hover:text-ink" href="https://predict-pm-amm.dev" target="_blank" rel="noreferrer">
                pm-AMM hackathon kit
              </a>
            </span>
          </div>
        </footer>
      </WalletProvider>
    </div>
  );
}

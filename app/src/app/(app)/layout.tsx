import { SiteHeader } from "@/components/site-header";
import { WalletProvider } from "@/components/wallet-provider";
import "../globals.css";

/** The trading app: burner wallet, floating header, the landing page's surfaces. */
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="ls app flex min-h-screen flex-col font-sans text-ink">
      <div className="app-bg" aria-hidden="true">
        <div className="ls-grid absolute inset-0 opacity-60" />
        <div className="ls-glow absolute left-1/2 top-[-440px] h-[640px] w-[1100px] max-w-none -translate-x-1/2 opacity-70" />
      </div>
      <WalletProvider>
        <SiteHeader />
        <main id="top" className="relative mx-auto w-full max-w-[1280px] flex-1 px-4 pb-28 pt-24 sm:px-6 sm:pt-28 md:pb-14 lg:px-8">
          {children}
        </main>
        <footer className="relative border-t border-white/[0.07] pb-24 md:pb-0">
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
        {/* Fixed pieces that must sit outside the cards (a card's backdrop filter traps fixed children). */}
        <div id="app-overlays" />
      </WalletProvider>
    </div>
  );
}

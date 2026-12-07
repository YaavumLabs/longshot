/*
  Landing page markup, static. page.tsx renders it into <header>, <main> and <footer> with
  dangerouslySetInnerHTML, so the kit's scripts (public/assets: system.js, motion.js, layout.js,
  diagrams/mount.js) own this DOM and React never re-renders it.

  type: software (fintech)
  deal: hero collage; palette = the client's own colours (start.mjs brand); pairing geist; radius sharp;
        lit ground sand; effect silk-folds in the hero art (live), card grounds fluted-glass (still);
        CSS grounds bg-mist (statement) and bg-band (how); nav-mega; footer-dark; close-word;
        rhythm surface-pairs (risk on .ground-surface); buttons arrow; mark ring
  moments: liquid-type (statement), iris-opens (risk)

  Every number is real: the trade-ticket quote and the market prices were read from Solana devnet on
  Dec 7, 2026; the rest comes from the README. The Shield example ($52.00) is an example input.
*/

const GITHUB = "https://github.com/YaavumLabs/longshot";
const ARROW =
  '<svg class="m-arrow" viewBox="0 0 12 12" aria-hidden="true"><path class="m-arrow__stem" d="M1 6h8"/><path class="m-arrow__head" d="M4.5 2.5 8 6l-3.5 3.5"/></svg>';
const CHEV =
  '<svg class="chev" viewBox="0 0 12 12" aria-hidden="true"><path d="M3 4.5l3 3 3-3" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const DOTS = '<span class="lx-dots"><i></i><i></i><i></i></span>';

/* ------------------------------------------------------------------ nav (nav-mega) */
export const NAV_HTML = `
<div class="wrap nav__bar">
  <a class="skip-link" href="#top">Skip to content</a>
  <a class="nav__logo" href="#top"><span class="mark" data-mark="ring" aria-hidden="true"></span>Longshot</a>
  <nav class="nav__links" aria-label="Main">
    <div class="nav__item">
      <a class="nav__link" href="#ticket">Product ${CHEV}</a>
      <div class="nav__menu">
        <div class="wrap grid">
          <div class="menu-col span-3">
            <p class="t-label">Trade</p>
            <a href="#ticket">Trade ticket<span>Size, liquidation and fees</span></a>
            <a href="/markets">Markets<span>Six SOL markets on devnet</span></a>
          </div>
          <div class="menu-col span-3">
            <p class="t-label">How it works</p>
            <a href="#open">Open<span>Pool loan and pm-AMM swap</span></a>
            <a href="#mark">Mark<span>On-chain TWAP, anyone updates</span></a>
            <a href="#settle">Settle<span>Reads the pm-AMM resolution</span></a>
          </div>
          <a class="menu-card span-3 start-10" href="#shield">
            <div class="panel" role="img" aria-label="Shield pre-filling a short on SOL ≥ $52 for a perp liquidated at $52.00">
              <div class="stage stage--fade-br"><div class="at-corner" style="--ax:24px;--ay:24px">
                <div class="ui lx-mini" aria-hidden="true"><b>Shield</b><span>Perp liquidation <em>$52.00</em></span><span>Short <em>SOL ≥ $52</em></span><span>NO price <em>29.2%</em></span></div>
              </div></div>
            </div>
            <span class="t-card">Shield</span>
            <span class="t-small muted">A preset hedge for perp traders</span>
          </a>
        </div>
      </div>
    </div>
    <div class="nav__item"><a class="nav__link" href="#risk">Risk</a></div>
    <div class="nav__item"><a class="nav__link" href="#shield">Shield</a></div>
    <div class="nav__item"><a class="nav__link" href="#pmamm">pm-AMM</a></div>
    <div class="nav__item"><a class="nav__link" href="#faq">Questions</a></div>
  </nav>
  <div class="nav__actions">
    <a class="btn btn--primary" href="/markets">Open a position</a>
  </div>
  <button class="nav__toggle" type="button" aria-expanded="false" aria-label="Menu">
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path d="M2 5h14M2 13h14" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>
  </button>
</div>
`;

/* ------------------------------------------------------------------ the market rows of the list pane */
const MARKETS: { who: string; sub: string; yes: number; st: string; cls?: string; sel?: boolean }[] = [
  { who: "SOL ≥ $62.6908", sub: "Dec 07 10:00 UTC · YES won", yes: 100, st: "Resolved", cls: "is-done" },
  { who: "SOL > $61", sub: "Dec 07 13:00 UTC · YES 91.3%", yes: 91.3, st: "Open" },
  { who: "SOL ≥ $62.5", sub: "Dec 16 23:59 UTC · YES 28.6%", yes: 28.6, st: "On the ticket", cls: "is-you", sel: true },
  { who: "SOL ≥ $54.5", sub: "Dec 16 23:59 UTC · YES 61.1%", yes: 61.1, st: "Open" },
  { who: "SOL ≥ $52", sub: "Dec 16 23:59 UTC · YES 70.8%", yes: 70.8, st: "Open" },
  { who: "SOL ≥ $49", sub: "Dec 16 23:59 UTC · YES 82.6%", yes: 82.6, st: "Open" },
];
const ROWS = MARKETS.map(
  (m) =>
    `<li class="ui-win__row${m.sel ? " is-sel" : ""}"><span class="ui-avatar" data-tone="1">S</span><span class="ui-win__who">${m.who}</span><span class="ui-win__sub">${m.sub}</span><span class="lx-yes"><i style="--v:${m.yes}%"></i></span><span class="ui-win__st${m.cls ? " " + m.cls : ""}">${m.st}</span></li>`,
).join("\n            ");

/* ------------------------------------------------------------------ the two how-cards' diagram */
const HUB = JSON.stringify({
  layout: "hub",
  alt: "The pm-AMM market at the centre: Longshot swaps on it, reads its reserves for the TWAP, caps open interest by its pool value and redeems through it at settlement.",
  ground: "none",
  motion: { pulse: "none" },
  center: { label: "pm-AMM market", icon: "ui:chart-column" },
  spokes: [
    { label: "swap", icon: "ui:refresh-cw" },
    { label: "update_twap", icon: "ui:zap" },
    { label: "OI cap from V(P)", icon: "ui:layers" },
    { label: "claim_winnings", icon: "ui:check" },
  ],
});

/* ------------------------------------------------------------------ main */
export const MAIN_HTML = `
  <section class="hero hero--collage" data-enter aria-labelledby="hero-h">
    <div class="wrap"><div class="hero-text grid hero__grid">
      <div class="hero__text span-5">
        <h1 id="hero-h">Leveraged trading on Solana prediction markets</h1>
        <p class="hero__lead">Go 2x to 5x long or short on the odds of a pm-AMM market. Long buys YES, short buys NO, the Longshot pool lends the rest, and your collateral is the most you can lose.</p>
        <div class="btn-row"><a class="btn btn--primary" href="/markets">Open a position${ARROW}</a><a class="btn btn--secondary" href="${GITHUB}" rel="noopener">Read the code</a></div>
        <p class="hero__proof">On Solana devnet, with mock USDC (mUSDC).</p>
      </div>
      <div class="hero__art span-6 start-7" data-fx="silk-folds" data-fx-seed="7" role="img" aria-label="The Longshot market page for SOL ≥ $62.5, YES at 28.6% and NO at 71.4%, with a 3x long quote of 25.00 mUSDC that liquidates at YES 23.8%">
        <div class="ly-piece ly-piece--main ui lx lx-win" aria-hidden="true">
          <div class="lx-win__bar">${DOTS}<span class="lx-crumb">Markets <i class="faint">/</i> <b>SOL ≥ $62.5</b></span><span class="lx-win__sp"></span><span class="lx-chip lx-chip--acc">Devnet</span></div>
          <div class="lx-win__body">
            <div class="lx-side"><span class="is-on">Markets<em>6</em></span><span>Shield</span><span>Stats</span></div>
            <div class="lx-main">
              <div class="lx-main__head"><div><p class="lx-title">SOL ≥ $62.5 · Dec 16 23:59 UTC</p><p>pm-AMM market · resolves on the Phoenix SOL mark</p></div></div>
              <div class="lx-tiles">
                <div class="lx-tile lx-tile--yes"><small>YES</small><b>28.6%</b><span>Long buys YES</span></div>
                <div class="lx-tile lx-tile--no"><small>NO</small><b>71.4%</b><span>Short buys NO</span></div>
              </div>
              <div class="lx-prob" style="--v:23.8%">
                <div class="lx-prob__top"><span>YES probability</span><span class="num">28.6%</span></div>
                <div class="lx-prob__bar"><i style="width:28.6%"></i><s></s></div>
                <div class="lx-prob__axis"><span style="left:0">0%</span><span class="lx-prob__liq">Liq. 23.8% at 3x</span><span style="right:0">100%</span></div>
              </div>
              <ul class="lx-rows">
                <li><span>Mark</span><b>On-chain TWAP</b></li>
                <li><span>pm-AMM fee</span><b>2% in, 2% out</b></li>
                <li><span>Leverage</span><b>2x to 5x</b></li>
                <li><span>Collateral</span><b>mUSDC</b></li>
                <li><span>Max loss</span><b>Your collateral</b></li>
                <li><span>Settles</span><b>pm-AMM resolution, 1:1</b></li>
              </ul>
            </div>
          </div>
        </div>
        <div class="ly-piece ly-piece--note ui lx lx-note" aria-hidden="true">
          <div class="lx-note__head"><span>Long 3x · 25.00 mUSDC</span><span class="lx-chip lx-chip--long">Quote</span></div>
          <div class="lx-note__line"><i>✓</i><span><b class="num">50.00</b> mUSDC borrowed from the pool</span></div>
          <div class="lx-note__line"><i>✓</i><span><b class="num">221.48</b> YES bought on the pm-AMM</span></div>
          <div class="lx-note__line"><i class="warn">!</i><span>Liquidation at <b>YES ≤ 23.8%</b></span></div>
        </div>
      </div>
    </div></div>
  </section>

  <section class="section" id="ticket" aria-labelledby="ticket-h">
    <div class="wrap">
      <div class="grid">
        <h2 class="span-5" id="ticket-h">Liquidation and fees for each position</h2>
        <div class="span-6 start-7">
          <p>Pick a market from the SOL ladder, then a side and 2x to 5x. The ticket shows the size, the loan, the liquidation level and both pm-AMM fees before you open.</p>
          <a class="link" href="#how">See how a position works</a>
        </div>
      </div>
      <div class="ui app fill" role="img" aria-label="The Longshot markets list with six SOL markets and their YES prices, beside the trade ticket for a 3x long of 25.00 mUSDC on SOL ≥ $62.5">
        <div class="app__pane app__pane--list">
          <div class="ui ui-panel ui-win" aria-hidden="true">
            <div class="ui-win__bar">
              <span class="ui-dots" aria-hidden="true"><i></i><i></i><i></i></span>
              <span class="ui-win__crumb">Longshot <i>/</i> <b>Markets</b></span>
            </div>
            <div class="ui-win__body">
              <nav class="ui-win__side" aria-hidden="true">
                <span class="ui-win__nav is-on">Markets<em>6</em></span>
                <span class="ui-win__nav">Shield</span>
                <span class="ui-win__nav">Stats</span>
                <span class="ui-win__label">Expiry</span>
                <span class="ui-win__nav">Under 1 day<em>2</em></span>
                <span class="ui-win__nav">Over 7 days<em>4</em></span>
              </nav>
              <div class="ui-win__main">
                <ul class="ui-win__rows">
            ${ROWS}
                </ul>
              </div>
            </div>
          </div>
        </div>
        <div class="app__pane app__pane--open">
          <div class="ui lx lx-ticket" aria-hidden="true">
            <div class="lx-ticket__head"><b>Order ticket</b><span>SOL ≥ $62.5 <span class="lx-hide-s">· Dec 16 23:59 UTC</span> · <span class="is-long">YES 28.6%</span></span></div>
            <div class="lx-ticket__body">
              <div class="lx-ctrl">
                <div class="lx-sides"><span class="is-on">Long <small>· buys YES</small></span><span>Short <small>· buys NO</small></span></div>
                <div>
                  <div class="lx-field__top"><span>Collateral</span></div>
                  <div class="lx-input"><span class="num">25</span><small>mUSDC</small></div>
                  <div class="lx-quick"><span>10</span><span class="is-on">25</span><span>50</span><span>100</span></div>
                </div>
                <div>
                  <div class="lx-field__top"><span>Leverage</span><span class="lx-lev__val">3.0x</span></div>
                  <div class="lx-range" style="--v:33.33%"><i></i></div>
                  <div class="lx-quick"><span>2x</span><span class="is-on">3x</span><span>4x</span><span>5x</span></div>
                </div>
                <span class="lx-button">Long 3x · 25.00 mUSDC</span>
              </div>
              <div>
                <ul class="lx-quote">
                  <li><span>Position size</span><b>75.00 mUSDC <small>(50.00 borrowed)</small></b></li>
                  <li><span>YES tokens</span><b>221.48 <small>(held by the program)</small></b></li>
                  <li><span>Entry price</span><b>0.339 <small>vs spot 0.286</small></b></li>
                  <li><span>Liquidation at</span><b class="is-long">YES ≤ 23.8% <small>(−4.8 pts)</small></b></li>
                  <li class="lx-rule"></li>
                  <li><span>pm-AMM fee in</span><b class="is-acc">−1.50 <small>(2% of size)</small></b></li>
                  <li><span>pm-AMM fee out</span><b class="is-acc">≈ −1.26 <small>(2% on close)</small></b></li>
                  <li><span>Fees vs collateral</span><b class="is-acc">11.0%</b></li>
                  <li class="lx-rule"></li>
                  <li><span>Max loss</span><b class="is-short">25.00 mUSDC <small>(your collateral)</small></b></li>
                  <li><span>If YES wins at expiry</span><b class="is-long">+146.48</b></li>
                </ul>
                <p class="lx-notice">At 3x the round-trip pm-AMM fee is about 11.0% of your collateral. The price has to move in your favour by more than that before you are in profit.</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </section>

  <section class="section statement bg-mist" id="statement" style="--g-screen: 100svh" data-moment="liquid-type" aria-labelledby="statement-h">
    <div class="wrap">
      <h2 class="mo-lt__type" id="statement-h">Max loss is your collateral</h2>
      <div class="statement__lines">
        <p>Go long 3x with 25.00 mUSDC and the program holds 221.48 YES for you. If YES ends at zero, you lose the 25.00 and nothing more.</p>
        <p>The pool carries the rest. When a market resolves against a position, the loan beyond your collateral is the pool’s loss.</p>
      </div>
    </div>
  </section>

  <section class="section g2 bg-band bg-bleed" id="how" style="--g-screen: 200svh" aria-labelledby="how-h">
    <div class="wrap">
      <div class="group">
        <div class="section-head">
          <h2 id="how-h">How a position works. <span class="muted">Real pm-AMM tokens from open to settlement.</span></h2>
        </div>
        <div class="grid">
          <article class="card card--row card--open span-6" id="open">
            <h3>Backs each position with real tokens</h3>
            <p>Your collateral and a loan from the Longshot pool go through the pm-AMM swap; the program holds the tokens.</p>
            <div class="panel" data-fx="fluted-glass" data-fx-seed="21" role="img" aria-label="A 3x long: 25.00 mUSDC of collateral and 50.00 mUSDC borrowed from the pool buy 221.48 YES on the pm-AMM, held by the program">
              <div class="stage stage--fade-b"><div class="at-rise fit" style="--fit-max:400px;--ax:max(24px, 50% - 200px);--ay:44px;--ay-sm:16px">
                <div class="ui lx lx-card" aria-hidden="true">
                  <div class="lx-card__head"><span>Open · Long 3x</span><span class="lx-chip lx-chip--long">Quote</span></div>
                  <ul class="lx-rows">
                    <li><span>Your collateral</span><b>25.00 mUSDC</b></li>
                    <li><span>Held by the program</span><b class="is-long">221.48 YES</b></li>
                    <li><span>Borrowed from the pool</span><b>50.00 mUSDC</b></li>
                    <li><span>Swapped on the pm-AMM</span><b>75.00 mUSDC</b></li>
                  </ul>
                </div>
              </div></div>
            </div>
          </article>
          <article class="card card--row card--open span-6" id="mark">
            <h3>Marks positions at an on-chain TWAP</h3>
            <p>Anyone can call update_twap, which reads the pm-AMM reserves on-chain. No price keeper, no off-chain oracle.</p>
            <div class="panel" data-fx="fluted-glass" data-fx-seed="34" role="img" aria-label="update_twap computing P = Φ((y − x) / L_eff) from the pm-AMM reserves for SOL ≥ $62.5">
              <div class="stage stage--fade-b"><div class="at-rise fit" style="--fit-max:400px;--ax:max(24px, 50% - 200px);--ay:44px;--ay-sm:16px">
                <div class="ui lx lx-card" aria-hidden="true">
                  <div class="lx-card__head"><span>Mark · SOL ≥ $62.5</span><span class="lx-chip">update_twap</span></div>
                  <div class="lx-formula">P = Φ((y − x) / L_eff)</div>
                  <div class="lx-note__line"><i>✓</i><span>Reads the pm-AMM <b>Market</b> reserves</span></div>
                  <div class="lx-note__line"><i>✓</i><span>Folded into a <b>time-weighted average</b></span></div>
                  <div class="lx-note__line"><i>✓</i><span><b>Permissionless:</b> any wallet can call it</span></div>
                </div>
              </div></div>
            </div>
          </article>
        </div>
      </div>
      <div class="grid">
        <article class="card card--row card--open span-6" id="settle">
          <h3>Settles each position from the resolution</h3>
          <p>After a market resolves, settle_market redeems the winning tokens 1:1 and settle_position pays each position. Nobody sets the price.</p>
          <div class="panel" data-fx="fluted-glass" data-fx-seed="47" role="img" aria-label="The SOL ≥ $62.6908 market of Dec 07, resolved YES, settled through settle_market, claim_winnings and settle_position">
            <div class="stage stage--fade-b"><div class="at-rise fit" style="--fit-max:400px;--ax:max(24px, 50% - 200px);--ay:44px;--ay-sm:16px">
              <div class="ui lx lx-card" aria-hidden="true">
                <div class="lx-card__head"><span>SOL ≥ $62.6908<span class="lx-hide-s"> · Dec 07 10:00 UTC</span></span><span class="lx-chip lx-chip--long">YES won</span></div>
                <div class="lx-note__line"><i>✓</i><span><code class="lx-code">settle_market</code> redeems YES 1:1</span></div>
                <div class="lx-note__line"><i>✓</i><span><code class="lx-code">claim_winnings</code> CPI into the pm-AMM</span></div>
                <div class="lx-note__line"><i>✓</i><span><code class="lx-code">settle_position</code> pays each position</span></div>
              </div>
            </div></div>
          </div>
        </article>
        <article class="card card--row card--open span-6" id="shield">
          <h3>Hedges a perp position with Shield</h3>
          <p>Enter your perp’s liquidation price and Shield pre-fills a short on the nearest SOL market, paid if SOL ends below it.</p>
          <div class="panel" data-fx="fluted-glass" data-fx-seed="58" role="img" aria-label="Shield turning a perp liquidation price of $52.00 into a short on SOL ≥ $52 at a NO price of 29.2%">
            <div class="stage stage--fade-b"><div class="at-rise fit" style="--fit-max:400px;--ax:max(24px, 50% - 200px);--ay:44px;--ay-sm:16px">
              <div class="ui lx lx-card" aria-hidden="true">
                <div class="lx-card__head"><span>Shield</span><span class="lx-chip">Preset</span></div>
                <ul class="lx-rows">
                  <li><span>Perp liquidation price</span><b>$52.00</b></li>
                  <li><span>Pre-filled</span><b class="is-short">Short · SOL ≥ $52</b></li>
                  <li><span>NO price</span><b>29.2%</b></li>
                </ul>
                <div class="lx-note__line"><i class="warn">!</i><span>Pays only if SOL is below $52 at expiry</span></div>
              </div>
            </div></div>
          </div>
        </article>
      </div>
    </div>
  </section>

  <section class="section ground-surface" id="risk" data-moment="iris-opens" data-moment-opts='{"from": "base"}' aria-labelledby="risk-h">
    <div class="wrap">
      <div class="grid">
        <div class="span-5">
          <h2 id="risk-h">Position limits that tighten toward expiry</h2>
          <p class="t-lead">Max leverage steps from 5x to 3x to 2x, then close-only, as expiry nears, and maintenance margin rises from 5% to 20%. Open interest per side is capped to the pm-AMM pool value.</p>
          <ul class="risk__facts">
            <li>Liquidation reads the on-chain TWAP only.</li>
            <li>The sale must fill near the TWAP value.</li>
            <li>Anyone can liquidate below maintenance.</li>
          </ul>
          <p style="margin-top:var(--s-5)"><a class="link" href="#faq">Read the trust assumptions</a></p>
        </div>
        <div class="frame frame--split span-6 start-7" role="img" aria-label="The four risk bands: max leverage 5x, 3x, 2x, then close-only, with maintenance margin 5%, 8%, 12% and 20%, and the open-interest cap V(P)">
          <div class="stage stage--fade-br"><div class="at-corner to-edge">
            <div class="ui lx lx-win" aria-hidden="true">
              <div class="lx-win__bar">${DOTS}<span class="lx-crumb">Longshot <i class="faint">/</i> <b>Risk bands</b></span></div>
              <div class="lx-main">
                <ul class="lx-bands">
                  <li class="lx-bands__cols"><span>Time left</span><span>Max leverage</span><span>Maintenance</span></li>
                  <li><span>Band 1, most</span><b class="lx-lev"><i style="--w:60px"></i>5x</b><b>5%</b></li>
                  <li><span>Band 2</span><b class="lx-lev"><i style="--w:36px"></i>3x</b><b>8%</b></li>
                  <li><span>Band 3</span><b class="lx-lev"><i style="--w:24px"></i>2x</b><b>12%</b></li>
                  <li><span>Band 4, least</span><b>Close-only</b><b>20%</b></li>
                </ul>
                <div class="lx-cap"><b>OI cap per side: V(P) = L_eff · φ(u)</b>L_eff = L₀ · √(T − t) shrinks toward expiry, so the cap tightens as jump risk grows.</div>
              </div>
            </div>
          </div></div>
        </div>
      </div>
    </div>
  </section>

  <section class="section" id="faq" aria-labelledby="faq-h">
    <div class="wrap grid">
      <div class="span-5">
        <h2 id="faq-h">Questions</h2>
        <p class="t-lead">Trust assumptions and limits.</p>
      </div>
      <div class="faq span-6 start-7">
        <div class="faq__item"><h3>Is Longshot on mainnet?</h3><p>No. It runs on Solana devnet with mock USDC from the pm-AMM faucet.</p></div>
        <div class="faq__item"><h3>What does a position cost?</h3><p>2% on every pm-AMM swap: at 5x, about 10% of collateral to open and again to close.</p></div>
        <div class="faq__item"><h3>Who resolves a market?</h3><p>Its creator, after expiry, by the Phoenix SOL mark at the end time.</p></div>
        <div class="faq__item"><h3>Can a trader push a market’s mark?</h3><p>Reduced, not solved: a well-funded trader can still move a thin market.</p></div>
        <div class="faq__item"><h3>What if a position’s liquidation cannot fill?</h3><p>The sale must land near the TWAP value, so in a thin market it can revert until the price recovers.</p></div>
        <div class="faq__item"><h3>Are these positions perpetual futures?</h3><p>No. They are dated futures that settle to 0 or 1, traded like a perp.</p></div>
      </div>
    </div>
  </section>
  <section class="section" id="pmamm" aria-labelledby="pmamm-h">
    <div class="wrap">
      <div class="grid">
        <h2 class="span-5" id="pmamm-h">Why Longshot runs on the pm-AMM</h2>
        <div class="span-6 start-7">
          <p>Its price is computable on-chain from one account, and its pool depth shrinks toward expiry. The mark needs no oracle, and the open-interest cap tightens as jump risk grows.</p>
          <a class="link" href="${GITHUB}/tree/main/programs/longshot" rel="noopener">Read the Anchor program</a>
        </div>
      </div>
      <div class="frame frame--hero">
        <div class="dg" data-dg-still data-diagram='${HUB}'></div>
      </div>
      <div class="grid chapter__names">
        <div class="span-3"><p class="chapter__name">Market price from one account</p><p>P = Φ((y − x) / L_eff), no oracle</p></div>
        <div class="span-3"><p class="chapter__name">Market depth to cap against</p><p>V(P) bounds open interest per side</p></div>
        <div class="span-3"><p class="chapter__name">Market depth that shrinks</p><p>L_eff = L₀ · √(T − t) toward expiry</p></div>
        <div class="span-3"><p class="chapter__name">Every position trades on the pm-AMM</p><p>A 5x position trades 5x its collateral</p></div>
      </div>
    </div>
  </section>
`;

/* ------------------------------------------------------------------ footer.closing: close-word + footer-dark */
export const FOOTER_HTML = `
<div class="wrap">
  <div class="closing__cta close--word">
    <div class="section-head--split">
      <div><h2 id="close-h">Trade the odds, not just the outcome</h2><p class="t-lead">Devnet only: a one-tap burner wallet with mUSDC from the pm-AMM faucet.</p></div>
      <a class="btn btn--primary" href="/markets">Open a position${ARROW}</a>
    </div>
    <p class="close__word" aria-hidden="true">Longshot</p>
  </div>
  <div class="closing__links">
    <div class="grid">
      <div class="span-4 stack-4">
        <a class="nav__logo" href="#top"><span class="mark" data-mark="ring" aria-hidden="true"></span>Longshot</a>
        <p class="footer__lede">Leveraged long and short positions on pm-AMM odds, built for the Solana Perps &amp; Prediction Markets Hackathon.</p>
      </div>
      <div class="span-2 footer__col"><h3>Product</h3><ul><li><a href="#ticket">Trade ticket</a></li><li><a href="/markets">Markets</a></li></ul></div>
      <div class="span-2 footer__col"><h3>Risk</h3><ul><li><a href="#risk">Risk limits</a></li><li><a href="#faq">Questions</a></li></ul></div>
      <div class="span-2 footer__col"><h3>pm-AMM</h3><ul><li><a href="#pmamm">Why the pm-AMM</a></li><li><a href="#shield">Shield</a></li></ul></div>
      <div class="span-2 footer__col"><h3>Code</h3><ul><li><a href="${GITHUB}" rel="noopener">Read the code</a></li></ul></div>
    </div>
    <div class="footer__legal">
      <span>&copy; 2026 YaavumLabs &nbsp; Devnet only, mock USDC</span>
      <div class="socials"></div>
    </div>
  </div>
</div>
`;

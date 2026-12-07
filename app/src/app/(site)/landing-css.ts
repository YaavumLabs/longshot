/*
  Landing page styles, in two blocks after the kit's stylesheets (public/assets, loaded by page.tsx):
  ROOT_CSS is the palette exactly as `start.mjs brand` printed it, then the Geist faces the root layout
  already loads through next/font, named by family so the page never draws in next/font's metric
  fallback faces (two more font families for the speed budget).
  PAGE_CSS is only what sits inside a visual: the app's own window, quote card and trade ticket, drawn
  in the trading app's colours, and the --p-h of the card group.
*/

export const ROOT_CSS = `
:root {
  --p-bg: #07090c; --p-surface: #0c1016; --p-ink: #e7edf3; --p-muted: #8d99a6;
  --p-accent: #f5b83d; --p-accent-ink: #07090c; --p-action: #f5b83d; --p-action-ink: #07090c;
  --p-inv-bg: #e7edf3; --p-inv-surface: #d5dae0; --p-inv-ink: #07090c; --p-inv-muted: #505459;
  --p-inv-accent: #07090c; --p-inv-accent-ink: #e7edf3; --p-inv-action: #07090c; --p-inv-action-ink: #e7edf3;
  --font-display: "Geist", system-ui, sans-serif;
  --font-text: "Geist", system-ui, sans-serif;
  --font-mono: "Geist Mono", ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace;
  --display-weight: 500;
  --display-tracking: -0.035em;
  --display-tracking-xl: -0.045em;
}
:root {
  --font-display: "Geist", system-ui, sans-serif;
  --font-text: "Geist", system-ui, sans-serif;
  --font-mono: "Geist Mono", ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace;
}
body { background: var(--p-bg); }
`;

export const PAGE_CSS = `
/* ---------- the trading app's own colours, for every drawn piece of its UI */
.lx {
  --lx-bg: #07090c; --lx-panel: #0c1016; --lx-panel-2: #111720; --lx-panel-3: #161d28;
  --lx-line: #1a222c; --lx-line-2: #283340; --lx-ink: #e7edf3; --lx-dim: #8d99a6; --lx-faint: #6b7784;
  --lx-long: #2fd08a; --lx-long-deep: #0f3d2a; --lx-short: #ff5873; --lx-short-deep: #45141f;
  --lx-accent: #f5b83d; --lx-accent-deep: #3d2e0d;
  font-family: var(--font-text); color: var(--lx-ink); text-align: left; letter-spacing: 0;
}
.lx .num { font-family: var(--font-mono); font-variant-numeric: tabular-nums; }
.lx .is-long { color: var(--lx-long); } .lx .is-short { color: var(--lx-short); } .lx .is-acc { color: var(--lx-accent); }
.lx .faint { color: var(--lx-faint); }

/* ---------- hero: the market page in the app's window, the quote card over its lower left */
.hero__proof { font-size: var(--t-small); color: var(--muted); }
.hero__art > .ly-piece--note { left: var(--s-6); bottom: var(--s-6); width: 304px; z-index: 2; }
@media (max-width: 1023px) { .hero__art > .ly-piece--note { left: var(--s-4); bottom: var(--s-4); width: 280px; } }
.lx-win { background: var(--lx-panel); border: 1px solid var(--lx-line-2); border-radius: 8px 0 0 0; overflow: hidden;
  box-shadow: 0 40px 80px -40px rgb(0 0 0 / .75), 0 0 0 1px rgb(0 0 0 / .25); }
.lx-win__bar { display: flex; align-items: center; gap: 14px; height: 44px; padding: 0 var(--ly-cut-room, 16px) 0 16px; border-bottom: 1px solid var(--lx-line); font-size: 13px; color: var(--lx-dim); white-space: nowrap; }
.lx-dots { display: inline-flex; gap: 6px; } .lx-dots i { width: 10px; height: 10px; border-radius: 50%; background: var(--lx-line-2); }
.lx-crumb { display: inline-flex; gap: 8px; align-items: center; min-width: 0; overflow: hidden; }
.lx-crumb b { color: var(--lx-ink); font-weight: 500; }
.lx-chip { display: inline-flex; align-items: center; gap: 6px; height: 22px; padding: 0 8px; border-radius: 4px; font-size: 12px; font-weight: 500; white-space: nowrap;
  color: var(--lx-dim); box-shadow: inset 0 0 0 1px var(--lx-line-2); }
.lx-chip--long { color: var(--lx-long); background: color-mix(in oklab, var(--lx-long-deep) 60%, transparent); box-shadow: inset 0 0 0 1px color-mix(in oklab, var(--lx-long) 30%, transparent); }
.lx-chip--acc { color: var(--lx-accent); background: color-mix(in oklab, var(--lx-accent-deep) 70%, transparent); box-shadow: inset 0 0 0 1px color-mix(in oklab, var(--lx-accent) 30%, transparent); }
.lx-win__sp { flex: 1; }
.lx-win__body { display: grid; grid-template-columns: 148px minmax(0, 1fr); }
.lx-side { display: grid; align-content: start; gap: 2px; padding: 10px 8px; border-right: 1px solid var(--lx-line); min-height: 640px; }
.lx-side span { display: flex; align-items: center; height: 32px; padding: 0 10px; border-radius: 4px; font-size: 13px; color: var(--lx-dim); }
.lx-side span.is-on { background: var(--lx-panel-2); color: var(--lx-ink); font-weight: 500; }
.lx-side em { margin-left: auto; font-style: normal; color: var(--lx-faint); }
.lx-main { min-width: 0; padding: 22px var(--ly-cut-room, 24px) 24px 24px; }
.lx-main__head { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; }
.lx-main__head .lx-title { margin: 0; font: 600 18px/1.3 var(--font-text); color: var(--lx-ink); letter-spacing: -0.01em; }
.lx-main__head p + p { margin: 4px 0 0; font-size: 13px; line-height: 1.4; color: var(--lx-dim); }
.lx-tiles { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-top: 20px; }
.lx-tile { padding: 14px 16px 16px; border-radius: 6px; background: var(--lx-panel-2); box-shadow: inset 0 0 0 1px var(--lx-line); }
.lx-tile small { display: block; font-size: 12px; line-height: 16px; color: var(--lx-dim); }
.lx-tile b { display: block; margin-top: 6px; font: 600 34px/1 var(--font-mono); letter-spacing: -0.02em; }
.lx-tile span { display: block; margin-top: 8px; font-size: 12px; color: var(--lx-faint); }
.lx-tile--yes { background: color-mix(in oklab, var(--lx-long-deep) 45%, var(--lx-panel-2)); box-shadow: inset 0 0 0 1px color-mix(in oklab, var(--lx-long) 28%, transparent); }
.lx-tile--yes b { color: var(--lx-long); } .lx-tile--no b { color: var(--lx-short); }
.lx-prob { margin-top: 22px; }
.lx-prob__top { display: flex; justify-content: space-between; font-size: 12px; color: var(--lx-dim); }
.lx-prob__bar { position: relative; height: 10px; margin-top: 10px; border-radius: 2px; background: color-mix(in oklab, var(--lx-short) 32%, var(--lx-panel-3)); }
.lx-prob__bar > i { position: absolute; inset: 0 auto 0 0; width: var(--v); border-radius: 2px 0 0 2px; background: var(--lx-long); }
.lx-prob__bar > s { position: absolute; top: -5px; bottom: -5px; left: var(--v); width: 2px; background: var(--lx-accent); }
.lx-prob__axis { position: relative; height: 18px; margin-top: 8px; font: 12px/18px var(--font-mono); color: var(--lx-faint); }
.lx-prob__axis span { position: absolute; top: 0; }
.lx-prob__axis .lx-prob__liq { left: var(--v); transform: translateX(-50%); color: var(--lx-accent); white-space: nowrap; }
.lx-rows { margin: 20px 0 0; padding: 0; list-style: none; }
.lx-rows li { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 16px; padding: 11px 0; border-top: 1px solid var(--lx-line); font-size: 13px; line-height: 18px; color: var(--lx-dim); }
.lx-rows li b { font-weight: 500; color: var(--lx-ink); text-align: right; }
.lx-note { padding: 14px 16px 6px; border-radius: 8px; background: var(--lx-panel-2); box-shadow: 0 0 0 1px var(--lx-line-2), 0 28px 56px -24px rgb(0 0 0 / .8); }
.lx-note__head { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding-bottom: 10px; font-size: 14px; font-weight: 600; color: var(--lx-ink); }
.lx-note__line { display: flex; align-items: center; gap: 10px; padding: 9px 0; border-top: 1px solid var(--lx-line); font-size: 13px; line-height: 18px; color: var(--lx-dim); }
.lx-note__line i { flex: none; display: grid; place-items: center; width: 18px; height: 18px; border-radius: 50%; font: 700 11px/1 var(--font-text); font-style: normal;
  color: var(--lx-long); background: var(--lx-long-deep); }
.lx-note__line i.warn { color: var(--lx-accent); background: var(--lx-accent-deep); }
.lx-note__line b { font-weight: 500; color: var(--lx-ink); }
/* the kit's pause control sits on the light silk: its focus ring in the app's ink, so it reads on that ground */
.hero__art .loop-pause:focus-visible { outline-color: #07090c; }
@media (max-width: 1279px) {
  .lx-win__body { grid-template-columns: minmax(0, 1fr); }
  .lx-side { display: none; }
  .lx-win__bar .lx-chip { display: none; }
  .lx-main > .lx-rows li:nth-child(n+4) { display: none; }
}
@media (min-width: 640px) and (max-width: 1023px) {
  .lx-tiles { grid-template-columns: minmax(0, 1fr); }
  .lx-tile { display: grid; grid-template-columns: 48px minmax(0, 1fr) auto; align-items: center; gap: 12px; padding: 12px 16px; }
  .lx-tile b { margin: 0; font-size: 26px; }
  .lx-tile span { margin: 0; text-align: right; }
}
@media (max-width: 639px) {
  .lx-main { padding: 16px var(--ly-cut-room, 20px) 16px 16px; }
  .lx-main__head p + p, .lx-prob, .lx-rows { display: none; }
  .lx-main__head .lx-title { font-size: 15px; }
  .lx-tiles { margin-top: 12px; }
  .lx-tile { padding: 10px 12px; }
  .lx-tile b { font-size: 22px; margin-top: 4px; }
  .lx-tile span { display: none; }
  .lx-win__bar .lx-chip { display: none; }
}

/* ---------- ticket: the app frame (sections-library app-frame), the market list beside the trade ticket */
.app.ui { --u-bg: #07090c; display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 7fr); margin-top: var(--s-7); background: var(--u-bg); border: 1px solid var(--u-border); border-radius: var(--u-r); box-shadow: var(--u-shadow); }
.app > .app__pane { position: relative; min-width: 0; min-height: 0; overflow: hidden; }
.app > .app__pane + .app__pane { border-left: 1px solid var(--u-line); }
.app > .app__pane > .ui-panel { width: 100%; border: 0; border-radius: 0; box-shadow: none; }
.app > .app__pane::after { content: ""; position: absolute; inset: auto 0 0 0; height: 64px; background: linear-gradient(transparent, var(--u-bg)); pointer-events: none; }
@media (min-width: 1024px) and (max-width: 1279px) { .app.ui { grid-template-columns: minmax(0, 4fr) minmax(0, 8fr); } }
@media (max-width: 1023px) {
  .app.ui { grid-template-columns: minmax(0, 1fr); grid-template-rows: auto minmax(0, 1fr); }
  .app > .app__pane--list { max-height: 252px; }
  .app > .app__pane--list::after { display: none; }
  .app .ui-win__side { display: none; }
  .app .ui-win__body { grid-template-columns: minmax(0, 1fr); }
  .app > .app__pane + .app__pane { border-left: 0; border-top: 1px solid var(--u-line); }
}
@media (max-width: 639px) {
  .app.ui { grid-template-rows: minmax(0, 1fr); }
  .app > .app__pane--list { display: none; }
  .app > .app__pane + .app__pane { border-top: 0; }
}
/* the market rows: the market over its expiry and YES price, a YES bar under them, the state at the right */
.app .ui-win__row { grid-template-columns: minmax(0, 1fr) auto; grid-template-rows: 18px 16px 4px; row-gap: 5px; align-content: center; height: 86px; padding: 0 16px; }
.app .ui-win__row .ui-avatar { display: none; }
.app .ui-win__who { grid-column: 1; grid-row: 1; line-height: 18px; }
.app .ui-win__sub { grid-column: 1; grid-row: 2; font-size: 13px; }
.app .ui-win__st { grid-column: 2; grid-row: 1 / 4; align-self: center; }
.app .ui-win__age { display: none; }
.app .lx-yes { grid-column: 1; grid-row: 3; align-self: end; position: relative; height: 4px; border-radius: 2px; background: color-mix(in oklab, var(--u-ink) 10%, transparent); }
.app .lx-yes > i { position: absolute; inset: 0 auto 0 0; width: var(--v); border-radius: 2px; background: #2fd08a; }
.app .ui-win__row.is-sel .lx-yes > i { background: #2fd08a; }
.app .ui-win__row.is-sel { background: none; box-shadow: inset 2px 0 0 #f5b83d; }
.app .ui-win__row.is-sel + .ui-win__row { box-shadow: inset 0 1px 0 var(--u-line); }
.app .ui-win__st.is-you { color: #07090c; background: #f5b83d; box-shadow: none; }
.app .ui-win__st.is-you::before { background: #07090c; }

/* the trade ticket, in two columns: the controls, then the quote */
.lx-ticket { min-height: 100%; }
.lx-ticket__head { display: flex; align-items: center; justify-content: space-between; gap: 12px; height: 44px; padding: 0 18px; border-bottom: 1px solid var(--lx-line); font-size: 13px; color: var(--lx-dim); white-space: nowrap; }
.lx-ticket__head b { color: var(--lx-ink); font-weight: 600; }
.lx-ticket__body { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.1fr); gap: 20px; padding: 18px; }
.lx-ctrl { display: grid; align-content: start; gap: 18px; }
.lx-sides { display: grid; grid-template-columns: 1fr 1fr; gap: 4px; padding: 4px; border-radius: 6px; background: var(--lx-bg); box-shadow: inset 0 0 0 1px var(--lx-line); }
.lx-sides span { display: flex; align-items: center; justify-content: center; gap: 4px; height: 38px; border-radius: 4px; font-size: 14px; font-weight: 600; color: var(--lx-dim); }
.lx-sides span small { font-size: 11px; font-weight: 400; opacity: .75; }
.lx-sides .is-on { color: var(--lx-long); background: color-mix(in oklab, var(--lx-long-deep) 70%, var(--lx-panel)); box-shadow: inset 0 0 0 1px color-mix(in oklab, var(--lx-long) 40%, transparent); }
.lx-field__top { display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 6px; font-size: 12px; color: var(--lx-dim); }
.lx-field__top .num { font-size: 11px; color: var(--lx-faint); }
.lx-input { display: flex; align-items: center; height: 46px; padding: 0 12px; border-radius: 6px; background: var(--lx-bg); box-shadow: inset 0 0 0 1px var(--lx-line-2); }
.lx-input .num { flex: 1; font-size: 18px; color: var(--lx-ink); }
.lx-input small { font-size: 12px; color: var(--lx-faint); }
.lx-quick { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; margin-top: 8px; }
.lx-quick span { display: grid; place-items: center; height: 28px; border-radius: 4px; font: 12px/1 var(--font-mono); color: var(--lx-dim); box-shadow: inset 0 0 0 1px var(--lx-line); }
.lx-quick span.is-on { color: var(--lx-ink); box-shadow: inset 0 0 0 1px var(--lx-dim); background: var(--lx-panel-2); }
.lx-lev__val { font: 600 18px/1 var(--font-mono); color: var(--lx-long); }
.lx-range { position: relative; height: 6px; margin: 12px 0 0; border-radius: 3px; background: linear-gradient(to right, var(--lx-long) var(--v), var(--lx-line-2) 0); }
.lx-range > i { position: absolute; top: 50%; left: var(--v); width: 16px; height: 16px; border-radius: 50%; transform: translate(-50%, -50%); background: var(--lx-ink); box-shadow: 0 0 0 3px var(--lx-panel); }
.lx-button { display: grid; place-items: center; height: 46px; border-radius: 6px; font-size: 14px; font-weight: 600; color: var(--lx-bg); background: var(--lx-long); }
.lx-quote { margin: 0; padding: 6px 14px; border-radius: 8px; list-style: none; background: var(--lx-panel-2); box-shadow: inset 0 0 0 1px var(--lx-line); }
.lx-quote li { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 12px; align-items: baseline; padding: 6px 0; font-size: 13px; line-height: 18px; color: var(--lx-dim); }
.lx-quote li b { font: 500 13px/18px var(--font-mono); color: var(--lx-ink); text-align: right; white-space: nowrap; }
.lx-quote li b small { font: 400 12px var(--font-text); color: var(--lx-faint); }
.lx-quote li.lx-rule { padding: 0; border-top: 1px solid var(--lx-line); margin: 4px 0; }
.lx-notice { margin: 12px 0 0; padding: 10px 12px; border-radius: 6px; font-size: 12px; line-height: 1.5; color: var(--lx-dim); background: color-mix(in oklab, var(--lx-accent-deep) 55%, var(--lx-panel)); box-shadow: inset 0 0 0 1px color-mix(in oklab, var(--lx-accent) 22%, transparent); }
@media (max-width: 1279px) { .lx-ticket__body { gap: 16px; } }
/* a shorter pane (1024 to 1279, tablets): the quote without the fee notice, the entry price or the rules */
@media (max-width: 1279px) { .lx-notice, .lx-quote li.lx-rule, .lx-quote li:nth-child(3) { display: none; } .lx-quote li { padding: 5px 0; } }
/* a phone: the ticket alone, its side, its button and the quote; the inputs wait for the app */
@media (max-width: 639px) {
  .lx-ticket__body { grid-template-columns: minmax(0, 1fr); gap: 14px; padding: 14px; }
  .lx-ticket__head .lx-hide-s { display: none; }
  .lx-ctrl > div:not(.lx-sides) { display: none; }
}

/* ---------- statement: the one promise, set large */
.statement .mo-lt__type { max-width: 11ch; }
.statement__lines { display: grid; grid-template-columns: repeat(12, minmax(0, 1fr)); column-gap: var(--gutter); margin-top: var(--s-8); }
.statement__lines p { grid-column: span 5; margin: 0; font-size: var(--t-lead); line-height: 1.5; color: var(--ink); text-wrap: pretty; }
.statement__lines p + p { grid-column: 7 / -1; color: var(--muted); }
@media (max-width: 767px) { .statement__lines { display: block; margin-top: var(--s-6); } .statement__lines p + p { margin-top: var(--s-4); } }

/* ---------- how: the 2x2 card group on the band, each panel a fluted-glass ground with one card on it */
#how .panel { --p-h: 300px; }
@media (min-width: 1024px) and (max-height: 820px) { #how .panel { --p-h: 272px; } }
@media (min-width: 720px) and (max-width: 1023px) { #how .panel { --p-h: calc(100svh - 560px); } }
@media (max-width: 639px) { #how .panel { --p-h: 150px; } }
@media (max-width: 1023px) { .lx-hide-s { display: none; } }
@media (max-width: 639px) { #how .wrap > .grid:last-child .panel { --p-h: 200px; } }
.lx-card { width: 100%; padding: 14px 16px 8px; border-radius: 8px; background: var(--lx-panel); box-shadow: 0 0 0 1px var(--lx-line-2), 0 24px 48px -24px rgb(0 0 0 / .55); }
.lx-card__head { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding-bottom: 10px; font-size: 13px; font-weight: 600; color: var(--lx-ink); white-space: nowrap; }
.lx-card__head span:first-child { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.lx-card .lx-note__line code, .lx-code { font: 12px/18px var(--font-mono); color: var(--lx-ink); }
.lx-formula { margin: 2px 0 10px; padding: 10px 12px; border-radius: 6px; font: 500 14px/1.4 var(--font-mono); color: var(--lx-accent); background: var(--lx-bg); box-shadow: inset 0 0 0 1px var(--lx-line); }
#how .dg { position: absolute; inset: 0; }
@media (max-width: 639px) {
  #how .lx-card .lx-note__line:nth-of-type(n+4), #how .lx-card .lx-rows li:nth-child(n+3), #shield .lx-card .lx-note__line { display: none; }
  #how .lx-formula { margin-bottom: 4px; }
}

/* ---------- risk: the bands of one market, on the lit ground */
.lx-bands { margin: 0; padding: 0; list-style: none; }
.lx-bands li { display: grid; grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr) minmax(0, 1fr); gap: 12px; align-items: center; padding: 11px 0; border-top: 1px solid var(--lx-line); font-size: 13px; line-height: 18px; color: var(--lx-dim); }
.lx-bands li.lx-bands__cols { padding: 0 0 8px; border-top: 0; font-size: 12px; color: var(--lx-faint); }
.lx-bands b { font: 500 14px/18px var(--font-mono); color: var(--lx-ink); }
.lx-bands li:last-child b:first-of-type { color: var(--lx-short); font-family: var(--font-text); font-size: 13px; }
.lx-lev { display: inline-flex; align-items: center; gap: 8px; }
.lx-lev i { display: block; height: 6px; width: var(--w); border-radius: 3px; background: var(--lx-long); }
.lx-cap { margin-top: 14px; padding: 12px 14px; border-radius: 6px; background: var(--lx-bg); box-shadow: inset 0 0 0 1px var(--lx-line); font-size: 12px; line-height: 1.5; color: var(--lx-dim); }
.lx-cap b { display: block; margin-bottom: 2px; font: 500 14px/1.4 var(--font-mono); color: var(--lx-accent); }
.risk__facts { margin: var(--s-5) 0 0; padding: 0; list-style: none; }
.risk__facts li { padding: 10px 0; border-top: 1px solid var(--line); font-size: var(--t-body); line-height: 1.5; color: var(--ink); }
.risk__facts li:last-child { border-bottom: 1px solid var(--line); }
#risk .frame .stage > .at-corner { --ax: 48px; --ay: 48px; width: calc(100% - 48px); }
@media (min-width: 640px) and (max-width: 1023px) { #risk .frame--split { aspect-ratio: auto; height: 300px; } }
@media (max-width: 639px) { #risk .frame--split { aspect-ratio: auto; height: 260px; } #risk .frame .stage > .at-corner { --ax-sm: 16px; --ay-sm: 16px; width: auto; } #risk .lx-cap, #risk .lx-bands__cols { display: none; } }

/* ---------- pm-AMM chapter: the hub, held still, across the wrap */
#pmamm .frame--hero { aspect-ratio: auto; height: clamp(300px, 34vh, 380px); margin-top: var(--s-7); }
#pmamm .frame--hero .dg { position: absolute; inset: 0; }
.chapter__names { margin-top: var(--s-6); }
.chapter__names .chapter__name { margin: 0; font-size: var(--t-body); line-height: 1.4; font-weight: 500; color: var(--ink); }
.chapter__names p { margin: 4px 0 0; font-size: var(--t-small); line-height: 1.5; color: var(--muted); }
@media (min-width: 640px) and (max-width: 767px) { #pmamm .frame--hero { height: 320px; } }
@media (max-width: 639px) {
  #pmamm .frame--hero { height: 200px; margin-top: var(--s-6); }
  .chapter__names { grid-template-columns: repeat(2, minmax(0, 1fr)); row-gap: var(--s-5); }
  .chapter__names > * { grid-column: auto; }
  #faq .faq__item:nth-child(6) { display: none; }
}

/* ---------- the nav's menu card: Shield, drawn small at the panel's corner */
.lx-mini { width: 280px; padding: 12px 14px; border-radius: 8px; background: #0c1016; box-shadow: 0 0 0 1px #283340; font-size: 12px; line-height: 1.4; color: #8d99a6; font-family: var(--font-text); }
.lx-mini b { display: block; margin-bottom: 6px; font-size: 13px; font-weight: 600; color: #e7edf3; }
.lx-mini span { display: flex; justify-content: space-between; padding: 6px 0; border-top: 1px solid #1a222c; }
.lx-mini span em { font-style: normal; font-family: var(--font-mono); color: #e7edf3; }

/* ---------- close: the name across the wrap; Geist's ascenders rise past the kit's .86 line box */
.close__word { line-height: 1.3; overflow: visible; }
/* a 320px phone: the bar's button a little narrower, so the menu button stays on the screen */
/* the iris cover's even gutter, wide enough that it never sits on the seam with the band above */
#risk { --mo-gap: clamp(20px, 2.4vw, 32px); }
@media (max-width: 359px) {
  .nav .nav__actions .btn { padding-inline: 12px; }
  .nav .nav__actions .btn::after { display: none; }
}
`;

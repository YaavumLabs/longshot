import { ImageResponse } from "next/og";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

/** Share card for links on X, Telegram and Discord. Rendered once at build time. */

export const alt = "Longshot: go 2-5x long or short on pm-AMM prediction markets on Solana";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const ACCENT = "#c8f94b";
const BG = "#060706";
const PANEL = "#0c0e0c";
const LINE = "#2c342c";
const INK = "#e7edf3";
const DIM = "#8d99a6";
const LONG = "#2fd08a";

export default async function Image() {
  const [sora400, sora600, mark] = await Promise.all([
    readFile(join(process.cwd(), "assets/fonts/Sora-400.ttf")),
    readFile(join(process.cwd(), "assets/fonts/Sora-600.ttf")),
    readFile(join(process.cwd(), "public/brand/mark.png")),
  ]);
  const markSrc = `data:image/png;base64,${mark.toString("base64")}`;

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          background: BG,
          backgroundImage: `radial-gradient(circle at 8% 0%, rgba(200,249,75,0.16), rgba(6,7,6,0) 52%)`,
          padding: "64px 72px",
          fontFamily: "Sora",
          color: INK,
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", flex: 1 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
            {/* eslint-disable-next-line @next/next/no-img-element -- ImageResponse renders plain <img> */}
            <img src={markSrc} width={58} height={58} alt="" />
            <span style={{ fontSize: 36, fontWeight: 600, letterSpacing: -1 }}>Longshot</span>
          </div>

          <div style={{ display: "flex", flexDirection: "column" }}>
            <span style={{ fontSize: 100, fontWeight: 600, letterSpacing: -4.5, lineHeight: 1 }}>Leverage</span>
            <span style={{ fontSize: 100, fontWeight: 600, letterSpacing: -4.5, lineHeight: 1.05, color: ACCENT }}>
              the odds.
            </span>
            <span style={{ marginTop: 26, fontSize: 28, lineHeight: 1.4, color: DIM, maxWidth: 560 }}>
              Go 2-5x long or short on pm-AMM prediction markets, with the liquidation level shown first.
            </span>
          </div>

          <span style={{ fontSize: 24, color: DIM }}>Solana devnet · play money</span>
        </div>

        <div style={{ display: "flex", alignItems: "center" }}>
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              width: 400,
              padding: 34,
              borderRadius: 30,
              background: PANEL,
              border: `2px solid ${LINE}`,
              gap: 22,
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span style={{ fontSize: 30, fontWeight: 600, letterSpacing: -1 }}>SOL &gt; $58.80</span>
              <span
                style={{
                  display: "flex",
                  fontSize: 22,
                  fontWeight: 600,
                  color: BG,
                  background: LONG,
                  borderRadius: 999,
                  padding: "6px 16px",
                }}
              >
                Long 3x
              </span>
            </div>
            <Row label="YES price" value="65.4%" />
            <Row label="Collateral" value="25 mUSDC" />
            <Row label="Liquidated at YES" value="57.4%" />
            <div style={{ display: "flex", height: 2, background: LINE }} />
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
              <span style={{ fontSize: 22, color: DIM }}>If YES wins</span>
              <span style={{ fontSize: 40, fontWeight: 600, color: ACCENT, letterSpacing: -1 }}>+16.64</span>
            </div>
          </div>
        </div>
      </div>
    ),
    {
      ...size,
      fonts: [
        { name: "Sora", data: sora400, style: "normal", weight: 400 },
        { name: "Sora", data: sora600, style: "normal", weight: 600 },
      ],
    },
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between" }}>
      <span style={{ fontSize: 22, color: DIM }}>{label}</span>
      <span style={{ fontSize: 22, color: INK }}>{value}</span>
    </div>
  );
}

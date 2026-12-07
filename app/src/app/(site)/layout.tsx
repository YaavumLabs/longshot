import { Instrument_Serif } from "next/font/google";
import "../globals.css";

const display = Instrument_Serif({
  variable: "--font-instrument-serif",
  weight: "400",
  style: ["normal", "italic"],
  subsets: ["latin"],
});

/** Landing page shell: no wallet, no app header. The page brings its own nav and footer. */
export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return <div className={`${display.variable} ls font-sans`}>{children}</div>;
}

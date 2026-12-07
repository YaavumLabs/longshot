import { Sora } from "next/font/google";
import "../globals.css";

const sora = Sora({ variable: "--font-sora", subsets: ["latin"] });

/** Landing page shell: no wallet, no app header. The page brings its own nav and footer. */
export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return <div className={`${sora.variable} ls font-sans`}>{children}</div>;
}

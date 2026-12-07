import "../globals.css";

/** Landing page shell: no wallet, no app header. The page brings its own nav and footer. */
export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return <div className="ls font-sans">{children}</div>;
}

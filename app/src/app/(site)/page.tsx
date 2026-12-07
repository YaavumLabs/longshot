import Link from "next/link";

/** Placeholder landing page; replaced by the designed one. */
export default function Landing() {
  return (
    <main style={{ padding: "4rem 1.5rem", fontFamily: "var(--font-geist-sans)" }}>
      <h1>Longshot: go 2–5x long or short on prediction-market odds.</h1>
      <p>
        <Link href="/markets">Open the markets</Link>
      </p>
    </main>
  );
}

import type { Metadata } from "next";
import { TryRedirect } from "@/components/try-redirect";

export const metadata: Metadata = { title: "Try a trade" };

/** One link for posts and the README: lands on the ticket of a market that can be traded now. */
export default function TryPage() {
  return <TryRedirect />;
}

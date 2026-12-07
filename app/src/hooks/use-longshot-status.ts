"use client";
import { useEffect, useState } from "react";
import { getLongshotStatus, type LongshotStatus } from "@/lib/longshot/client";

/** null while checking; then ready, or not ready with the reason to show. */
export function useLongshotStatus(): LongshotStatus | null {
  const [status, setStatus] = useState<LongshotStatus | null>(null);
  useEffect(() => {
    let cancelled = false;
    getLongshotStatus().then((s) => {
      if (!cancelled) setStatus(s);
    });
    return () => {
      cancelled = true;
    };
  }, []);
  return status;
}

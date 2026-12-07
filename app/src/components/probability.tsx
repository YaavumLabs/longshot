"use client";
import NumberFlow from "@number-flow/react";

const format = { style: "percent", minimumFractionDigits: 1, maximumFractionDigits: 1 } as const;
export function Probability({ value }: { value?: number | null }) {
  return value == null ? <>—</> : <NumberFlow value={value} format={format} locales="en-US" />;
}

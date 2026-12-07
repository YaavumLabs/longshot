"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { NAV_ITEMS } from "@/config/nav";

export function NavLinks() {
  const pathname = usePathname();
  return (
    <>
      {NAV_ITEMS.map((i) => {
        const active = i.href === "/" ? pathname === "/" || pathname.startsWith("/market") : pathname.startsWith(i.href);
        return (
          <Link
            key={i.href}
            href={i.href}
            aria-current={active ? "page" : undefined}
            className={`rounded px-2.5 py-1.5 text-sm transition-colors ${
              active ? "bg-panel-2 text-ink" : "text-dim hover:text-ink"
            }`}
          >
            {i.label}
          </Link>
        );
      })}
    </>
  );
}

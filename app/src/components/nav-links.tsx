"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { NAV_ITEMS } from "@/config/nav";

export function NavLinks() {
  const pathname = usePathname();
  return (
    <>
      {NAV_ITEMS.map((i) => {
        const active = i.href === "/markets" ? pathname.startsWith("/market") : pathname.startsWith(i.href);
        return (
          <Link
            key={i.href}
            href={i.href}
            aria-current={active ? "page" : undefined}
            className={`nav-word flex h-full items-center text-[15px] font-medium whitespace-nowrap transition-colors duration-150 ${
              active ? "text-ink" : "text-dim hover:text-ink"
            }`}
          >
            {i.label}
          </Link>
        );
      })}
    </>
  );
}

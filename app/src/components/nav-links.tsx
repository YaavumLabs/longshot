"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion } from "motion/react";
import { NAV_ITEMS } from "@/config/nav";

/** App tabs. One highlight slides to the current page. `tab` is the phone bar's full-height variant. */
export function NavLinks({ tab }: { tab?: boolean }) {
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
            className={`relative flex items-center justify-center rounded-full text-sm font-medium whitespace-nowrap transition-colors duration-200 ${
              tab ? "h-full" : "h-10 px-4"
            } ${active ? "text-ink" : "text-dim hover:text-ink"}`}
          >
            {active && (
              <motion.span
                layoutId={tab ? "app-tab" : "app-nav"}
                className="absolute inset-0 rounded-full bg-white/[0.1]"
                transition={{ type: "spring", stiffness: 420, damping: 36 }}
              />
            )}
            <span className="relative">{i.label}</span>
          </Link>
        );
      })}
    </>
  );
}

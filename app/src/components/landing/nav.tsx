"use client";
import { useState } from "react";
import { AnimatePresence, motion, useMotionValueEvent, useScroll, useSpring } from "motion/react";
import { Cta, EASE, GITHUB, GithubIcon, LogoMark } from "./primitives";

const LINKS = [
  { href: "#how", label: "How it works" },
  { href: "#features", label: "Features" },
  { href: "#risk", label: "Risk" },
  { href: "#faq", label: "Questions" },
];

/** Floating glass pill: narrows once the page moves, with the read progress along its lower edge. */
export function LandingNav() {
  const [hover, setHover] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const { scrollY, scrollYProgress } = useScroll();
  const progress = useSpring(scrollYProgress, { stiffness: 140, damping: 28, mass: 0.4 });
  useMotionValueEvent(scrollY, "change", (v) => setScrolled(v > 32));

  return (
    <header className="fixed inset-x-0 top-0 z-50 flex justify-center px-3 pt-3 sm:pt-4">
      <motion.nav
        aria-label="Main"
        initial={{ y: -28, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ duration: 0.9, ease: EASE }}
        className={`ls-nav relative w-full ${scrolled ? "ls-nav--solid max-w-[860px]" : "max-w-[1160px]"}`}
      >
        <div className="flex h-14 items-center gap-1 pl-4 pr-2">
          <a href="#top" className="flex shrink-0 items-center gap-2.5 pr-2" aria-label="Longshot, back to top">
            <LogoMark />
            <span className="text-[17px] font-semibold tracking-tight">Longshot</span>
          </a>

          <ul className="mx-auto hidden items-center md:flex" onPointerLeave={() => setHover(null)}>
            {LINKS.map((l) => (
              <li key={l.href}>
                <a
                  href={l.href}
                  onPointerEnter={() => setHover(l.href)}
                  onFocus={() => setHover(l.href)}
                  onBlur={() => setHover(null)}
                  className="relative block rounded-full px-4 py-2 text-sm font-medium text-dim transition-colors duration-200 hover:text-ink"
                >
                  {hover === l.href && (
                    <motion.span
                      layoutId="ls-nav-hover"
                      className="absolute inset-0 rounded-full bg-white/[0.08]"
                      transition={{ type: "spring", stiffness: 420, damping: 34 }}
                    />
                  )}
                  <span className="relative">{l.label}</span>
                </a>
              </li>
            ))}
          </ul>

          <div className="ml-auto flex items-center gap-1.5 md:ml-0">
            <a
              href={GITHUB}
              target="_blank"
              rel="noreferrer"
              aria-label="Longshot on GitHub"
              className="hidden h-10 w-10 place-items-center rounded-full text-dim transition-colors duration-200 hover:bg-white/[0.08] hover:text-ink sm:grid"
            >
              <GithubIcon />
            </a>
            <Cta href="/markets" size="sm">
              Open app
            </Cta>
            <button
              type="button"
              aria-expanded={open}
              aria-controls="ls-menu"
              aria-label={open ? "Close menu" : "Open menu"}
              onClick={() => setOpen((o) => !o)}
              className="grid h-10 w-10 place-items-center rounded-full text-ink transition-colors hover:bg-white/[0.08] md:hidden"
            >
              <span className="relative block h-3 w-[18px]" aria-hidden="true">
                <span
                  className={`absolute left-0 top-0 h-[1.5px] w-full rounded-full bg-current transition-transform duration-300 ${open ? "translate-y-[5px] rotate-45" : ""}`}
                />
                <span
                  className={`absolute bottom-0 left-0 h-[1.5px] w-full rounded-full bg-current transition-transform duration-300 ${open ? "-translate-y-[5.5px] -rotate-45" : ""}`}
                />
              </span>
            </button>
          </div>
        </div>

        <motion.span aria-hidden="true" className="ls-nav-progress" style={{ scaleX: progress }} />

        <AnimatePresence initial={false}>
          {open && (
            <motion.div
              id="ls-menu"
              key="menu"
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.45, ease: EASE }}
              className="overflow-hidden md:hidden"
            >
              <ul className="px-3 pb-4 pt-2">
                {LINKS.map((l, i) => (
                  <motion.li
                    key={l.href}
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.5, delay: 0.06 * i + 0.08, ease: EASE }}
                  >
                    <a
                      href={l.href}
                      onClick={() => setOpen(false)}
                      className="ls-display flex h-14 items-center justify-between rounded-2xl px-3 text-[24px] text-ink active:bg-white/[0.06]"
                    >
                      {l.label}
                      <span className="num text-[13px] text-faint">0{i + 1}</span>
                    </a>
                  </motion.li>
                ))}
                <li className="mt-2 px-3">
                  <a href={GITHUB} target="_blank" rel="noreferrer" className="flex h-12 items-center gap-2.5 text-[15px] text-dim">
                    <GithubIcon /> Read the code on GitHub
                  </a>
                </li>
              </ul>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.nav>
    </header>
  );
}

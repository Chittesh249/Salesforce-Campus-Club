"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { useLenis } from "lenis/react";
import { ArrowRight, X } from "lucide-react";

interface NavbarProps {
  open: boolean;
  onClose: () => void;
}

const menuItems = [
  {
    number: "01",
    label: "Home",
    description: "Overview, highlights & club showcase",
    href: "/",
  },
  {
    number: "02",
    label: "About",
    description: "Our story, mission & what drives us",
    href: "/about",
  },
  {
    number: "03",
    label: "Events",
    description: "Workshops, build sessions & hackathons",
    href: "/events",
  },
  {
    number: "04",
    label: "Projects",
    description: "Community builds & experiments",
    href: "/projects",
  },
  {
    number: "05",
    label: "Team",
    description: "The people leading Salesforce Campus Club",
    href: "/team",
  },
  {
    number: "06",
    label: "Join Us",
    description: "Become part of our student community",
    href: "/join",
  },
];

export default function Navbar({ open, onClose }: NavbarProps) {
  const pathname = usePathname();
  const lenis = useLenis();

  /* =====================================================
     ESCAPE KEY
  ===================================================== */
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && open) {
        onClose();
      }
    };

    window.addEventListener("keydown", handleKeyDown);

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, onClose]);

  /* =====================================================
     PREVENT BACKGROUND SCROLL
  ===================================================== */
  useEffect(() => {
    if (!open) return;

    document.body.style.overflow = "hidden";
    lenis?.stop();

    return () => {
      document.body.style.overflow = "";
      lenis?.start();
    };
  }, [open, lenis]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Site navigation"
      data-lenis-prevent
      className={`
        fixed
        inset-0
        z-[200]
        overflow-y-auto
        bg-[#050B18]/95
        backdrop-blur-xl
        transition-all
        duration-300
        ease-out
        ${
          open
            ? "visible opacity-100"
            : "pointer-events-none invisible opacity-0"
        }
      `}
    >
      {/* =================================================
          BACKGROUND GRID
      ================================================= */}
      <div
        className="pointer-events-none fixed inset-0 opacity-[0.04]"
        style={{
          backgroundImage: `
            linear-gradient(rgba(255,255,255,0.7) 1px, transparent 1px),
            linear-gradient(90deg, rgba(255,255,255,0.7) 1px, transparent 1px)
          `,
          backgroundSize: "72px 72px",
        }}
      />

      {/* =================================================
          AMBIENT GLOWS
      ================================================= */}
      <div className="pointer-events-none fixed -right-32 -top-32 h-[520px] w-[520px] rounded-full bg-[#00A1E0]/15 blur-[140px]" />
      <div className="pointer-events-none fixed -bottom-40 -left-32 h-[480px] w-[480px] rounded-full bg-[#8B5CF6]/15 blur-[140px]" />

      {/* =================================================
          MAIN
      ================================================= */}
      <div className="relative mx-auto flex min-h-full w-full max-w-6xl flex-col justify-between px-6 py-6 sm:px-10 sm:py-8 lg:px-12 lg:py-10">
        {/* =================================================
            HEADER
        ================================================= */}
        <header className="flex items-center justify-between border-b border-white/10 pb-5">
          {/* Brand */}
          <Link href="/" onClick={onClose} className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center overflow-hidden rounded-full border border-[#69D7FF]/50 bg-[#00A1E0]/10">
              <Image
                src="/images/club logo.jpg"
                alt="Salesforce Campus Club Logo"
                width={40}
                height={40}
                className="h-full w-full object-cover"
              />
            </div>

            <p className="text-sm font-bold tracking-tight text-white">
              Salesforce <span className="text-[#69D7FF]">Campus Club</span>
            </p>
          </Link>

          {/* Close */}
          <button
            onClick={onClose}
            aria-label="Close menu"
            className="
              group
              inline-flex
              items-center
              gap-2.5
              rounded-full
              border
              border-white/15
              bg-white/[0.06]
              px-4
              py-2.5
              text-[10px]
              font-semibold
              uppercase
              tracking-[0.22em]
              text-white/80
              transition
              duration-200
              hover:border-[#69D7FF]/50
              hover:bg-[#00A1E0]/15
              hover:text-white
            "
          >
            Close
            <X className="h-4 w-4 transition-transform duration-200 group-hover:rotate-90" aria-hidden="true" />
          </button>
        </header>

        {/* =================================================
            NAVIGATION
        ================================================= */}
        <nav className="my-auto py-8 sm:py-10">
          <p className="mb-6 text-[10px] font-semibold uppercase tracking-[0.3em] text-[#69D7FF]">
            Explore Pages
          </p>

          <div className="grid gap-3 sm:grid-cols-2 lg:gap-4">
            {menuItems.map((item, index) => {
              const isActive = pathname === item.href;

              return (
                <Link
                  key={item.label}
                  href={item.href}
                  onClick={onClose}
                  className={`
                    group
                    relative
                    flex
                    items-center
                    justify-between
                    gap-4
                    overflow-hidden
                    rounded-2xl
                    border
                    px-5
                    py-4
                    transition-all
                    duration-300
                    hover:-translate-y-0.5
                    sm:px-6
                    sm:py-5
                    ${
                      isActive
                        ? "border-[#69D7FF]/50 bg-gradient-to-br from-[#0B5CAB]/35 via-[#00A1E0]/15 to-[#8B5CF6]/15 shadow-[0_12px_35px_rgba(0,161,224,0.15)]"
                        : "border-white/10 bg-white/[0.035] hover:border-[#69D7FF]/40 hover:bg-white/[0.07]"
                    }
                    ${
                      open
                        ? "translate-y-0 opacity-100"
                        : "translate-y-3 opacity-0"
                    }
                  `}
                  style={{
                    transitionDelay: open ? `${index * 40 + 40}ms` : "0ms",
                  }}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2.5">
                      <span
                        className={`text-[10px] font-bold tracking-[0.2em] ${
                          isActive
                            ? "text-[#69D7FF]"
                            : "text-[#69D7FF]/70 group-hover:text-[#69D7FF]"
                        }`}
                      >
                        {item.number}
                      </span>

                      {isActive && (
                        <span className="rounded-full bg-[#69D7FF]/15 px-2 py-0.5 text-[8px] font-semibold uppercase tracking-[0.2em] text-[#69D7FF]">
                          Current
                        </span>
                      )}
                    </div>

                    <h2 className="mt-1.5 text-xl font-bold tracking-tight text-white sm:text-2xl">
                      {item.label}
                    </h2>

                    <p className="mt-1 truncate text-xs text-white/50 transition-colors group-hover:text-white/70">
                      {item.description}
                    </p>
                  </div>

                  <span
                    className={`
                      flex
                      h-10
                      w-10
                      shrink-0
                      items-center
                      justify-center
                      rounded-full
                      border
                      transition-all
                      duration-200
                      ${
                        isActive
                          ? "border-[#69D7FF]/50 bg-[#69D7FF]/15 text-[#69D7FF]"
                          : "border-white/10 bg-white/[0.04] text-white/50 group-hover:translate-x-0.5 group-hover:border-[#69D7FF]/50 group-hover:bg-[#69D7FF]/15 group-hover:text-[#69D7FF]"
                      }
                    `}
                  >
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </span>
                </Link>
              );
            })}
          </div>
        </nav>

        {/* =================================================
            FOOTER
        ================================================= */}
        <footer className="flex items-center justify-between border-t border-white/10 pt-5 text-[10px] uppercase tracking-[0.22em] text-white/35">
          <p>Amrita Vishwa Vidyapeetham</p>
          <p className="hidden sm:block">Press ESC to close</p>
        </footer>
      </div>
    </div>
  );
}

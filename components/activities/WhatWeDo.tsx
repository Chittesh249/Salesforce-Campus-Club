/*  */"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useLenis } from "lenis/react";
import { ArrowRight } from "lucide-react";

const activities = [
  {
    number: "01",
    title: "LEARN",
    description:
      "Explore Salesforce, Agentforce, AI and emerging technologies through workshops, sessions and hands-on learning.",
    tags: ["WORKSHOPS", "TRAILHEAD", "SESSIONS"],
  },
  {
    number: "02",
    title: "BUILD",
    description:
      "Turn ideas into working projects by experimenting, developing and solving real-world problems together.",
    tags: ["PROJECTS", "AI", "AGENTFORCE"],
  },
  {
    number: "03",
    title: "COMPETE",
    description:
      "Take ideas beyond the classroom through hackathons, challenges and technical competitions.",
    tags: ["HACKATHONS", "CHALLENGES", "COMPETITIONS"],
  },
  {
    number: "04",
    title: "CONNECT",
    description:
      "Meet people who are curious about technology, exchange ideas and grow together as a community.",
    tags: ["COMMUNITY", "MENTORSHIP", "COLLABORATION"],
  },
];

export default function WhatWEDo() {
  const [active, setActive] = useState(0);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const updateActiveOnScroll = useCallback(() => {
    const focalY = window.innerHeight * 0.62;
    let closestIndex = 0;
    let closestDistance = Number.POSITIVE_INFINITY;

    itemRefs.current.forEach((el, index) => {
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const itemCenter = rect.top + rect.height / 2;
      const distance = Math.abs(itemCenter - focalY);
      if (distance < closestDistance) {
        closestDistance = distance;
        closestIndex = index;
      }
    });

    setActive((prev) => (prev === closestIndex ? prev : closestIndex));
  }, []);

  useLenis(updateActiveOnScroll, [updateActiveOnScroll]);

  useEffect(() => {
    const rafId = window.requestAnimationFrame(updateActiveOnScroll);
    window.addEventListener("resize", updateActiveOnScroll, { passive: true });

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", updateActiveOnScroll);
    };
  }, [updateActiveOnScroll]);

  return (
    <section
      id="what-we-do"
      className="relative overflow-hidden bg-[#050B18] text-white"
    >
      {/* Background glow */}
      <div className="pointer-events-none absolute -left-60 top-1/3 h-[600px] w-[600px] rounded-full bg-[#0066FF]/10 blur-[160px]" />

      <div className="pointer-events-none absolute -right-60 bottom-0 h-[500px] w-[500px] rounded-full bg-[#00A1E0]/10 blur-[150px]" />

      {/* Subtle grid */}
      <div
        className="
          pointer-events-none
          absolute inset-0
          opacity-[0.035]
          [background-image:linear-gradient(rgba(255,255,255,0.6)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.6)_1px,transparent_1px)]
          [background-size:80px_80px]
        "
      />

      <div className="relative mx-auto max-w-[1600px] px-6 py-24 sm:px-10 sm:py-32 lg:px-16 lg:py-36">

        {/* =================================================
            HEADER
        ================================================= */}

        <div className="grid gap-8 lg:grid-cols-[1fr_0.7fr]">

          <div>

            <h2 className="text-[17vw] font-black leading-[0.9] tracking-[-0.08em] sm:text-[13vw] lg:text-[9vw] pb-2">
                WHAT
                <br />

                <span className="inline-block bg-gradient-to-r from-white via-[#69D7FF] to-[#8B5CF6] bg-clip-text pb-2 pr-3 text-transparent">
                    WE DO.
                </span>
            </h2>

          </div>

          <div className="flex items-end lg:pb-5">

            <p className="max-w-md text-sm leading-7 text-white/45 sm:text-base">
              Salesforce Campus Club is built around learning through action. From
              workshops and experiments to projects and competitions, there is
              always something to explore.
            </p>

          </div>

        </div>


        {/* =================================================
            ACTIVITIES
        ================================================= */}

        <div className="mt-20 border-t border-white/10">

          {activities.map((activity, index) => {
            const isActive = active === index;

            return (
              <button
                key={activity.number}
                ref={(el) => {
                  itemRefs.current[index] = el;
                }}
                type="button"
                onFocus={() => setActive(index)}
                onClick={() => setActive(index)}
                className="group block w-full border-b border-white/10 text-left"
              >
                <div
                  className={`
                    relative
                    grid
                    gap-6
                    py-8
                    transition-all
                    duration-200
                    sm:py-10
                    lg:grid-cols-[100px_1fr_0.8fr_60px]
                    lg:items-center
                    lg:gap-10
                    lg:py-12
                    ${
                      isActive
                        ? "lg:pl-5"
                        : "lg:pl-0"
                    }
                  `}
                >

                  {/* Number */}

                  <span
                    className={`
                      text-xs font-medium tracking-[0.2em] transition-colors duration-200
                      ${
                        isActive
                          ? "text-[#69D7FF]"
                          : "text-white/20"
                      }
                    `}
                  >
                    {activity.number}
                  </span>


                  {/* Title */}

                  <h3
                    className={`
                      text-5xl font-black tracking-[-0.05em] transition-all duration-200
                      sm:text-6xl
                      lg:text-7xl
                      ${
                        isActive
                          ? "translate-x-1 text-white"
                          : "translate-x-0 text-white/30"
                      }
                    `}
                  >
                    {activity.title}
                  </h3>


                  {/* Description */}

                  <div
                    className={`
                      max-w-md transition-all duration-200
                      ${
                        isActive
                          ? "opacity-100"
                          : "opacity-40"
                      }
                    `}
                  >

                    <p className="text-sm leading-6 text-white/55">
                      {activity.description}
                    </p>

                    <div className="mt-4 flex flex-wrap gap-2">

                      {activity.tags.map((tag) => (
                        <span
                          key={tag}
                          className={`
                            rounded-full
                            border
                            px-3
                            py-1.5
                            text-[8px]
                            font-semibold
                            tracking-[0.18em]
                            transition-colors
                            ${
                              isActive
                                ? "border-[#69D7FF]/20 bg-[#69D7FF]/5 text-[#69D7FF]"
                                : "border-white/10 bg-transparent text-white/25"
                            }
                          `}
                        >
                          {tag}
                        </span>
                      ))}

                    </div>

                  </div>


                  {/* Arrow */}

                  <span
                    className={`
                      hidden
                      h-11
                      w-11
                      items-center
                      justify-center
                      rounded-full
                      border
                      text-lg
                      transition-all
                      duration-200
                      lg:flex
                      ${
                        isActive
                          ? "translate-x-0 border-[#69D7FF]/40 bg-[#69D7FF]/10 text-[#69D7FF]"
                          : "translate-x-2 border-white/10 text-white/20"
                      }
                    `}
                  >
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </span>

                </div>
              </button>
            );
          })}

        </div>

      </div>
    </section>
  );
}

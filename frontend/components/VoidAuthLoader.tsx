"use client";

import { useEffect, useRef } from "react";
import { VOID_LOGO_CENTER, VOID_LOGO_CONTOURS } from "@/lib/void-logo-contours";
import {
  catmullRomPath,
  computeVortexPhase,
  evaluateVortexFrame,
  FINAL_LOGO_PATHS,
  INITIAL_DOT_PATHS,
  type MutablePoint2D,
  VORTEX_ORB_COUNT,
} from "@/lib/void-logo-vortex";
import styles from "./VoidAuthLoader.module.css";

interface VoidAuthLoaderProps {
  label?: string;
  error?: string | null;
  onRetry?: () => void;
}

const ORB_INDICES = Array.from({ length: VORTEX_ORB_COUNT }, (_, idx) => idx);

export default function VoidAuthLoader({
  label = "Authenticating",
  error = null,
  onRetry,
}: VoidAuthLoaderProps) {
  const pathRefs = useRef<Array<SVGPathElement | null>>([]);
  const ringletRef = useRef<SVGPathElement | null>(null);
  const orbRefs = useRef<Array<SVGCircleElement | null>>([]);
  const groupRef = useRef<SVGGElement | null>(null);

  useEffect(() => {
    if (error) return;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

    const buffers: MutablePoint2D[][] = VOID_LOGO_CONTOURS.map((shape) =>
      shape.dst.map((): MutablePoint2D => [0, 0]),
    );

    const clearAuxElements = () => {
      ringletRef.current?.setAttribute("d", "");
      orbRefs.current.forEach((orb) => orb?.setAttribute("r", "0"));
    };

    const applyStaticLogo = () => {
      VOID_LOGO_CONTOURS.forEach((_, idx) => {
        pathRefs.current[idx]?.setAttribute("d", FINAL_LOGO_PATHS[idx]);
      });
      clearAuxElements();
      groupRef.current?.removeAttribute("transform");
    };

    if (reducedMotion.matches) {
      applyStaticLogo();
      return;
    }

    let frame = 0;
    let startTime = 0;
    let pausedAt = 0;
    let lastState: "dot" | "logo" | "morph" = "dot";

    const renderFrame = (elapsed: number) => {
      const phase = computeVortexPhase(elapsed);

      if (phase.mode === "dot") {
        if (lastState !== "dot") {
          VOID_LOGO_CONTOURS.forEach((_, idx) => {
            pathRefs.current[idx]?.setAttribute("d", INITIAL_DOT_PATHS[idx]);
          });
          clearAuxElements();
          groupRef.current?.removeAttribute("transform");
          lastState = "dot";
        }
        return;
      }

      if (phase.mode === "logo") {
        if (lastState !== "logo") {
          applyStaticLogo();
          lastState = "logo";
        }
        return;
      }

      lastState = "morph";
      const { innerRingletPath, orbs } = evaluateVortexFrame(phase.progress, buffers);

      for (let idx = 0; idx < VOID_LOGO_CONTOURS.length; idx++) {
        pathRefs.current[idx]?.setAttribute("d", catmullRomPath(buffers[idx]));
      }

      ringletRef.current?.setAttribute("d", innerRingletPath ?? "");

      if (orbs) {
        for (let i = 0; i < orbs.length; i++) {
          const el = orbRefs.current[i];
          if (!el) continue;
          el.setAttribute("cx", orbs[i].cx.toFixed(1));
          el.setAttribute("cy", orbs[i].cy.toFixed(1));
          el.setAttribute("r", orbs[i].r.toFixed(1));
        }
      } else {
        orbRefs.current.forEach((orb) => orb?.setAttribute("r", "0"));
      }

      groupRef.current?.setAttribute(
        "transform",
        `rotate(${phase.angleDeg.toFixed(2)} ${VOID_LOGO_CENTER} ${VOID_LOGO_CENTER})`,
      );
    };

    const tick = (now: number) => {
      if (!startTime) startTime = now;
      if (!document.hidden) {
        renderFrame(now - startTime);
      }
      frame = requestAnimationFrame(tick);
    };

    const onVisibilityChange = () => {
      if (document.hidden) {
        pausedAt = performance.now();
      } else if (pausedAt && startTime) {
        startTime += performance.now() - pausedAt;
        pausedAt = 0;
      }
    };

    const onMotionChange = () => {
      cancelAnimationFrame(frame);
      if (reducedMotion.matches) {
        applyStaticLogo();
      } else {
        lastState = "dot";
        startTime = performance.now();
        frame = requestAnimationFrame(tick);
      }
    };

    frame = requestAnimationFrame(tick);
    document.addEventListener("visibilitychange", onVisibilityChange);
    reducedMotion.addEventListener("change", onMotionChange);

    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      reducedMotion.removeEventListener("change", onMotionChange);
    };
  }, [error]);

  if (error) {
    return (
      <div
        className="flex flex-col items-center justify-center gap-5 px-6 text-center select-none"
        role="alert"
        aria-live="polite"
      >
        <div className={styles.logoStatic} aria-hidden="true">
          <svg viewBox="0 0 348 348" className={styles.svg}>
            {FINAL_LOGO_PATHS.map((d, idx) => (
              <path key={idx} d={d} fill="#ffffff" />
            ))}
          </svg>
        </div>
        <div className="flex flex-col items-center gap-3">
          <p className="max-w-sm text-sm font-medium text-neutral-300">{error}</p>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="rounded-xl border border-white/15 bg-white/[0.06] px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-white/15"
            >
              Reload
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      className="flex items-center justify-center select-none"
      role="status"
      aria-live="polite"
      aria-label={label}
    >
      <span className="sr-only">{label}</span>
      <div className={styles.stage} aria-hidden="true">
        <svg viewBox="0 0 348 348" className={styles.svg}>
          <g ref={groupRef}>
            {INITIAL_DOT_PATHS.map((d, idx) => (
              <path
                key={idx}
                ref={(el) => {
                  pathRefs.current[idx] = el;
                }}
                d={d}
                fill="#ffffff"
              />
            ))}
            <path ref={ringletRef} d="" fill="#ffffff" />
            {ORB_INDICES.map((orbIdx) => (
              <circle
                key={orbIdx}
                ref={(el) => {
                  orbRefs.current[orbIdx] = el;
                }}
                cx={VOID_LOGO_CENTER}
                cy={VOID_LOGO_CENTER}
                r={0}
                fill="#ffffff"
              />
            ))}
          </g>
        </svg>
      </div>
    </div>
  );
}

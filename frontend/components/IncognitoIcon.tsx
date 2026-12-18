"use client";

import React, { useId } from "react";
import { motion, useReducedMotion } from "framer-motion";

export type IncognitoTransition = "idle" | "entering" | "exiting";

export interface IncognitoIconProps {
  active: boolean;
  transition?: IncognitoTransition;
  pulseKey?: number;
  size?: number;
  className?: string;
}

const GHOST_BODY_PATH =
  "M12 2.75C7.86 2.75 4.5 6.11 4.5 10.25v8.35c0 .78.9 1.21 1.52.71l1.75-1.42c.36-.3.89-.29 1.24.02l1.82 1.61c.66.58 1.68.58 2.34 0l1.82-1.61c.35-.31.88-.32 1.24-.02l1.75 1.42c.62.5 1.52.07 1.52-.71v-8.35c0-4.14-3.36-7.5-7.5-7.5Z";

export default function IncognitoIcon({
  active,
  transition = "idle",
  pulseKey = 0,
  size = 16,
  className = "",
}: IncognitoIconProps) {
  const prefersReducedMotion = useReducedMotion();
  const rawMaskId = useId();
  const maskId = `incognito-eyes-${rawMaskId.replace(/:/g, "")}`;

  const bodyAnimate = prefersReducedMotion
    ? { y: 0, scale: 1, rotate: 0 }
    : transition === "entering"
      ? {
          y: [0, -2.5, 0.5, 0],
          scale: [0.92, 1.12, 0.98, 1],
          rotate: [0, -7, 4, 0],
        }
      : transition === "exiting"
        ? {
            y: [-1.5, 1.8, 0],
            scale: [1.04, 0.9, 1],
            rotate: [4, -3, 0],
          }
        : { y: 0, scale: 1, rotate: 0 };

  const eyesAnimate = prefersReducedMotion
    ? { x: 0, scaleY: 1 }
    : transition === "entering"
      ? {
          x: [0, -1.6, 1.6, 0],
          scaleY: [1, 0.14, 1, 1, 1],
        }
      : transition === "exiting"
        ? {
            x: 0,
            scaleY: [0.35, 1.1, 1],
          }
        : { x: 0, scaleY: 1 };

  const bodyTiming = prefersReducedMotion
    ? { duration: 0 }
    : { duration: transition === "entering" ? 0.48 : 0.36, ease: [0.22, 1, 0.36, 1] as const };

  const eyesTiming = prefersReducedMotion
    ? { duration: 0 }
    : { duration: transition === "entering" ? 0.52 : 0.3, ease: [0.22, 1, 0.36, 1] as const };

  return (
    <span
      className={`relative inline-flex items-center justify-center shrink-0 ${className}`}
      style={{ width: size, height: size }}
      data-incognito-active={active ? "true" : "false"}
      data-incognito-transition={transition}
    >
      {!prefersReducedMotion && pulseKey > 0 && transition !== "idle" && (
        <motion.span
          key={`halo-${pulseKey}-${transition}`}
          aria-hidden="true"
          initial={{ scale: transition === "entering" ? 0.72 : 1.15, opacity: 0.45 }}
          animate={{ scale: transition === "entering" ? 1.55 : 0.7, opacity: 0 }}
          transition={{ duration: 0.42, ease: "easeOut" }}
          className="pointer-events-none absolute inset-0 rounded-full border border-current"
        />
      )}

      <motion.svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        animate={bodyAnimate}
        transition={bodyTiming}
        className="overflow-visible"
      >
        <defs>
          <mask id={maskId}>
            <rect x="0" y="0" width="24" height="24" fill="white" />
            <motion.g
              animate={eyesAnimate}
              transition={eyesTiming}
              style={{ transformOrigin: "12px 10.5px" }}
            >
              <circle cx="9.4" cy="10.4" r="1.3" fill="black" />
              <circle cx="14.6" cy="10.4" r="1.3" fill="black" />
            </motion.g>
          </mask>
        </defs>

        {/* Solid stealth silhouette with knockout eyes when Incognito is active */}
        <motion.path
          d={GHOST_BODY_PATH}
          fill="currentColor"
          mask={`url(#${maskId})`}
          initial={false}
          animate={{ opacity: active ? 1 : 0 }}
          transition={prefersReducedMotion ? { duration: 0 } : { duration: 0.2 }}
        />

        {/* Crisp outline ghost when Incognito is off (and subtly locks edges when active) */}
        <motion.path
          d={GHOST_BODY_PATH}
          fill="none"
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={1.85}
          initial={false}
          animate={{ opacity: active ? 0 : 1 }}
          transition={prefersReducedMotion ? { duration: 0 } : { duration: 0.2 }}
        />

        {/* Resting / animating outline eyes when Incognito is off */}
        <motion.g
          initial={false}
          animate={{
            opacity: active ? 0 : 1,
            ...eyesAnimate,
          }}
          transition={eyesTiming}
          style={{ transformOrigin: "12px 10.4px" }}
        >
          <circle cx="9.4" cy="10.4" r="1.2" fill="currentColor" />
          <circle cx="14.6" cy="10.4" r="1.2" fill="currentColor" />
        </motion.g>
      </motion.svg>
    </span>
  );
}

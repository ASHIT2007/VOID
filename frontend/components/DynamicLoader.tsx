"use client";

import React, { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { BrainCircuit, Globe, Image, Network, Route, GitMerge } from "lucide-react";
import { compactProgressLabel, progressActivity, type ProgressActivity, type ProgressLog } from "../lib/chat-progress";
import styles from "./DynamicLoader.module.css";

export type TaskBucket = "text-gen" | "web-search" | "image-gen";

export interface DynamicLoaderProps {
  stage?: string;
  webSearchEnabled?: boolean;
  isGeneratingImage?: boolean;
  prompt?: string;
  customGerund?: string;
  statusLogs?: Partial<ProgressLog>[];
  sources?: unknown[];
}

const STALL_AFTER_MS = 18_000;

export function ProgressMark() {
  const reducedMotion = useReducedMotion();
  const orbitPaths = [
    { x: [0, 0, 4.4, -4.4, 0, 0], y: [0, -5, 2.5, 2.5, -5, 0] },
    { x: [0, 4.4, -4.4, 0, 4.4, 0], y: [0, 2.5, 2.5, -5, 2.5, 0] },
    { x: [0, -4.4, 0, 4.4, -4.4, 0], y: [0, 2.5, -5, 2.5, 2.5, 0] },
  ];

  return (
    <span
      className="relative flex h-4 w-4 shrink-0 items-center justify-center"
      aria-hidden="true"
    >
      {orbitPaths.map((path, index) => (
        <motion.span
          key={index}
          className="absolute h-1.5 w-1.5 rounded-full bg-neutral-500 dark:bg-neutral-400"
          style={{ left: "50%", top: "50%", marginLeft: "-3px", marginTop: "-3px" }}
          initial={{ x: path.x[2], y: path.y[2] }}
          animate={reducedMotion ? { x: path.x[2], y: path.y[2], scale: 1, opacity: 0.75 } : {
            x: path.x, y: path.y, scale: [0.74, 1, 1, 1, 1, 0.74], opacity: [0.5, 0.8, 0.95, 0.8, 0.65, 0.5],
          }}
          transition={reducedMotion ? { duration: 0 } : { duration: 2.55, repeat: Infinity, ease: "easeInOut", times: [0, 0.18, 0.4, 0.62, 0.82, 1] }}
        />
      ))}
    </span>
  );
}

function logSignature(logs?: Partial<ProgressLog>[]): string {
  const latest = logs && logs.length > 0 ? logs[logs.length - 1] : undefined;
  return [latest?.action, latest?.query, latest?.state, latest?.agentId, latest?.uiName, latest?.modelId, latest?.toModel].join("|");
}

function ActivityGlyph({ activity }: { activity: ProgressActivity }) {
  const Icon = activity.kind === "search" ? Globe
    : activity.kind === "routing" ? Route
    : activity.kind === "orchestrating" ? Network
    : activity.kind === "writing" ? GitMerge
    : activity.kind === "image" ? Image : BrainCircuit;
  const showModel = activity.brand && !["search", "image"].includes(activity.kind);

  if (showModel) {
    return (
      <span className={styles.modelGlyph}>
        <span className={styles.modelSymbol} style={{ maskImage: `url(/provider-logos/${activity.brand}.svg)` }} />
        <Icon className={styles.modelActivity} size={10} strokeWidth={1.5} />
      </span>
    );
  }
  return <Icon size={18} strokeWidth={1.5} />;
}

function ActivityIcon({ activity }: { activity: ProgressActivity }) {
  const reducedMotion = useReducedMotion();
  return (
    <span className={styles.activity} aria-hidden="true" data-activity={activity.kind}>
      <AnimatePresence initial={false}>
        <motion.span
          key={activity.key}
          className={styles.glyph}
          initial={reducedMotion ? false : { opacity: 0, y: 2, scale: 0.9 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: reducedMotion ? 0 : -2, scale: reducedMotion ? 1 : 0.9 }}
          transition={{ duration: reducedMotion ? 0 : 0.22, ease: "easeInOut" }}
        >
          <ActivityGlyph activity={activity} />
          <span className={styles.shimmer}><ActivityGlyph activity={activity} /></span>
        </motion.span>
      </AnimatePresence>
    </span>
  );
}

function DelayAwareLabel({ label }: { label: string }) {
  const [isStalled, setIsStalled] = useState(false);
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setIsStalled(true);
    }, STALL_AFTER_MS);
    return () => window.clearTimeout(timer);
  }, [label]);

  const currentLabel = isStalled
    ? `${label} · Still working`
    : label;

  return (
    <>
      <span className="sr-only" aria-live="polite" aria-atomic="true">{currentLabel}</span>
      <div className="min-w-0 flex-1 max-w-[min(34rem,calc(100vw-9rem))]" aria-hidden="true">
        <AnimatePresence mode="wait" initial={false}>
          <motion.span
            key={currentLabel}
            initial={reducedMotion ? false : { opacity: 0, y: 3 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: reducedMotion ? 0 : -3 }}
            transition={{ duration: reducedMotion ? 0 : 0.2, ease: "easeInOut" }}
            className="block whitespace-normal break-words text-[15px] font-medium leading-5 text-neutral-600 dark:text-neutral-300"
          >
            {currentLabel}
          </motion.span>
        </AnimatePresence>
      </div>
    </>
  );
}

export function ImageGenerationLoader() {
  return (
    <div className="w-full py-3">
      <span className="block w-full max-w-lg mx-auto aspect-square md:aspect-video rounded-2xl bg-gray-200 dark:bg-[#2A2A2A] border border-gray-100 dark:border-[#333]" />
    </div>
  );
}

export function DynamicLoader({
  stage = "thinking",
  isGeneratingImage = false,
  prompt = "",
  customGerund,
  statusLogs,
}: DynamicLoaderProps) {
  const reducedMotion = useReducedMotion();
  const signature = logSignature(statusLogs);
  const baseLabel = useMemo(
    () => customGerund?.trim() || compactProgressLabel({ stage, prompt, logs: statusLogs, isGeneratingImage }),
    [customGerund, isGeneratingImage, prompt, statusLogs, stage],
  );
  const activity = useMemo(
    () => progressActivity({ stage, prompt, logs: statusLogs, isGeneratingImage }, customGerund?.trim()),
    [customGerund, isGeneratingImage, prompt, statusLogs, stage],
  );
  return (
    <motion.div
      initial={reducedMotion ? false : { opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: reducedMotion ? 0 : -4 }}
      transition={{ duration: reducedMotion ? 0 : 0.18, ease: "easeOut" }}
      className="w-full mb-4 pl-1"
    >
      <div className="inline-flex max-w-full items-start gap-2.5 py-1">
        <span className="inline-flex h-5 shrink-0 items-center gap-2"><ProgressMark /><ActivityIcon activity={activity} /></span>
        <DelayAwareLabel key={`${signature}|${activity.key}|${stage}|${isGeneratingImage}|${baseLabel}`} label={baseLabel} />
      </div>
    </motion.div>
  );
}

export default DynamicLoader;

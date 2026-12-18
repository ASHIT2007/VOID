"use client";

import { memo } from "react";
import styles from "./VoidImageSkeleton.module.css";

interface VoidImageSkeletonProps {
  /** Fill an already-sized/bordered parent container without adding a second border or aspect-ratio lock. */
  fill?: boolean;
  /** Optional status label shown in the corner badge. */
  label?: string;
}

const VoidImageSkeleton = memo(function VoidImageSkeleton({ fill = false, label = "Creating" }: VoidImageSkeletonProps) {
  return (
    <span
      className={fill ? `${styles.frame} ${styles.frameFill}` : styles.frame}
      role="status"
      aria-label={label === "Creating" ? "Creating your image" : label}
      aria-live="polite"
    >
      <span className={styles.dotGrid} aria-hidden="true" />
      <span className={styles.shimmerWave} aria-hidden="true" />
      <span className={styles.badge} aria-hidden="true">
        <span className={styles.activity}><i /><i /><i /></span>
        {label}
      </span>
    </span>
  );
});

export default VoidImageSkeleton;

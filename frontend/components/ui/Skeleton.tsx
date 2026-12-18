'use client';

import type { HTMLAttributes } from 'react';

export interface SkeletonProps extends HTMLAttributes<HTMLDivElement> {
  /** Use `'dark'` on surfaces that stay dark regardless of the global theme (e.g. Provider settings, File preview). */
  tone?: 'auto' | 'dark';
}

/**
 * GPU-composited skeleton block that sweeps with `transform: translate3d`
 * without fading parent borders or overlapping sibling UI elements.
 */
export function Skeleton({ className = '', tone = 'auto', ...props }: SkeletonProps) {
  return (
    <div
      aria-hidden="true"
      className={`void-skeleton ${tone === 'dark' ? 'void-skeleton-dark ' : ''}rounded-lg ${className}`.trim()}
      {...props}
    />
  );
}

export default Skeleton;

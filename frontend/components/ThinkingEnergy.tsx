import type { CSSProperties } from "react";
import styles from "./ThinkingEnergy.module.css";

// Fixed positions keep the small starfield stable across renders.
const stars = Array.from({ length: 18 }, (_, index) => ({
  left: 5 + ((index * 37) % 88),
  top: 18 + ((index * 23) % 65),
  size: index % 6 === 0 ? 4 : index % 3 === 0 ? 2 : 1.5,
  delay: -(index * 0.73),
  duration: 4.6 + (index % 5) * 0.7,
  sparkle: index % 6 === 0,
}));

/** Purple starfield clipped by the existing Max slider fill. */
export default function ThinkingEnergy({ active }: { active: boolean }) {
  return (
    <div aria-hidden="true" data-active={active} className={styles.fill}>
      {stars.map((star, index) => (
        <span
          key={index}
          className={`${styles.star} ${star.sparkle ? styles.sparkle : ""}`}
          style={{
            left: `${star.left}%`,
            top: `${star.top}%`,
            width: star.size,
            height: star.size,
            "--star-delay": `${star.delay}s`,
            "--star-duration": `${star.duration}s`,
          } as CSSProperties}
        />
      ))}
    </div>
  );
}

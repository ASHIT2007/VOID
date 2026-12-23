"use client";

import { useEffect, useRef } from 'react';
import styles from './AuthScreen.module.css';

type Ripple = {
  x: number;
  y: number;
  start: number;
};

const DESKTOP_CELL = 48;
const MOBILE_CELL = 36;
const HOVER_RADIUS = 175;
const RIPPLE_DURATION_MS = 950;
const RIPPLE_MAX_RADIUS = 290;
const RIPPLE_RING_WIDTH = 56;
const MAX_RIPPLES = 3;

/**
 * Minimal, strictly monochrome interactive grid overlay.
 * Gently illuminates grid lines/cells near the cursor and emits a subtle
 * expanding intersection ripple on click. Zero React re-renders during motion.
 */
export default function InteractiveGrid() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d', { alpha: true });
    if (!canvas || !ctx) return;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let width = 0;
    let height = 0;
    let cell = DESKTOP_CELL;
    let offsetX = 0;
    let offsetY = 0;
    let rafId = 0;
    let pointerActive = false;
    let targetX = -9999;
    let targetY = -9999;
    let smoothX = -9999;
    let smoothY = -9999;
    let hoverStrength = 0;
    const ripples: Ripple[] = [];

    const resize = () => {
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      cell = width < 640 ? MOBILE_CELL : DESKTOP_CELL;
      // Align grid lines with CSS `background-position: center top`
      offsetX = ((width / 2) % cell + cell) % cell;
      offsetY = 0;
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    };

    const drawGridLinesInRange = (
      cx: number,
      cy: number,
      radius: number,
      alpha: number,
      lineWidth: number,
    ) => {
      if (alpha <= 0.002) return;
      ctx.strokeStyle = `rgba(255, 255, 255, ${alpha.toFixed(4)})`;
      ctx.lineWidth = lineWidth;

      const startX = Math.floor((cx - radius - offsetX) / cell) * cell + offsetX;
      const endX = cx + radius;
      const startY = Math.floor((cy - radius - offsetY) / cell) * cell + offsetY;
      const endY = cy + radius;

      ctx.beginPath();
      for (let x = startX; x <= endX; x += cell) {
        const dx = x - cx;
        if (Math.abs(dx) >= radius) continue;
        const reach = Math.sqrt(radius * radius - dx * dx);
        ctx.moveTo(x + 0.5, cy - reach);
        ctx.lineTo(x + 0.5, cy + reach);
      }
      for (let y = startY; y <= endY; y += cell) {
        const dy = y - cy;
        if (Math.abs(dy) >= radius) continue;
        const reach = Math.sqrt(radius * radius - dy * dy);
        ctx.moveTo(cx - reach, y + 0.5);
        ctx.lineTo(cx + reach, y + 0.5);
      }
      ctx.stroke();
    };

    const render = (now: number) => {
      ctx.clearRect(0, 0, width, height);

      if (reducedMotion.matches) {
        rafId = 0;
        return;
      }

      // Smoothly chase pointer for liquid feel
      const targetStrength = pointerActive ? 1 : 0;
      hoverStrength += (targetStrength - hoverStrength) * 0.1;
      if (hoverStrength > 0.005) {
        if (smoothX < -1000) {
          smoothX = targetX;
          smoothY = targetY;
        } else {
          smoothX += (targetX - smoothX) * 0.16;
          smoothY += (targetY - smoothY) * 0.16;
        }

        // Faint soft fill on the hovered grid cell
        const col = Math.floor((smoothX - offsetX) / cell) * cell + offsetX;
        const row = Math.floor((smoothY - offsetY) / cell) * cell + offsetY;
        ctx.fillStyle = `rgba(255, 255, 255, ${(0.036 * hoverStrength).toFixed(4)})`;
        ctx.fillRect(col + 1, row + 1, cell - 1, cell - 1);

        // Subtle radial cursor illumination on grid lines
        const lineGrad = ctx.createRadialGradient(smoothX, smoothY, 0, smoothX, smoothY, HOVER_RADIUS);
        lineGrad.addColorStop(0, `rgba(255, 255, 255, ${(0.22 * hoverStrength).toFixed(4)})`);
        lineGrad.addColorStop(0.55, `rgba(255, 255, 255, ${(0.075 * hoverStrength).toFixed(4)})`);
        lineGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');

        const startX = Math.floor((smoothX - HOVER_RADIUS - offsetX) / cell) * cell + offsetX;
        const endX = smoothX + HOVER_RADIUS;
        const startY = Math.floor((smoothY - HOVER_RADIUS - offsetY) / cell) * cell + offsetY;
        const endY = smoothY + HOVER_RADIUS;

        ctx.strokeStyle = lineGrad;
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let x = startX; x <= endX; x += cell) {
          const dx = x - smoothX;
          if (Math.abs(dx) >= HOVER_RADIUS) continue;
          const reach = Math.sqrt(HOVER_RADIUS * HOVER_RADIUS - dx * dx);
          ctx.moveTo(x + 0.5, smoothY - reach);
          ctx.lineTo(x + 0.5, smoothY + reach);
        }
        for (let y = startY; y <= endY; y += cell) {
          const dy = y - smoothY;
          if (Math.abs(dy) >= HOVER_RADIUS) continue;
          const reach = Math.sqrt(HOVER_RADIUS * HOVER_RADIUS - dy * dy);
          ctx.moveTo(smoothX - reach, y + 0.5);
          ctx.lineTo(smoothX + reach, y + 0.5);
        }
        ctx.stroke();

        // Crisp subtle intersection dots near cursor
        for (let x = startX; x <= endX; x += cell) {
          for (let y = startY; y <= endY; y += cell) {
            const dist = Math.hypot(x - smoothX, y - smoothY);
            if (dist >= HOVER_RADIUS) continue;
            const falloff = (1 - dist / HOVER_RADIUS) ** 2;
            const dotAlpha = falloff * 0.42 * hoverStrength;
            if (dotAlpha < 0.01) continue;
            ctx.fillStyle = `rgba(255, 255, 255, ${dotAlpha.toFixed(4)})`;
            ctx.beginPath();
            ctx.arc(x + 0.5, y + 0.5, 1.15, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      } else {
        smoothX = -9999;
        smoothY = -9999;
      }

      // Subtle expanding click ripples traveling across grid lines & intersections
      for (let i = ripples.length - 1; i >= 0; i--) {
        const ripple = ripples[i];
        const rawProgress = (now - ripple.start) / RIPPLE_DURATION_MS;
        if (rawProgress >= 1) {
          ripples.splice(i, 1);
          continue;
        }
        // rAF timestamps can precede performance.now() captured in pointerdown by a few ms.
        const progress = Math.max(0, rawProgress);
        if (progress === 0) continue;
        const eased = 1 - (1 - progress) ** 3;
        const radius = Math.max(0, eased * RIPPLE_MAX_RADIUS);
        const fade = (1 - progress) ** 1.6;

        // Soft ring glow along the wave front
        if (radius > 0.5) {
          ctx.strokeStyle = `rgba(255, 255, 255, ${(fade * 0.08).toFixed(4)})`;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.arc(ripple.x, ripple.y, radius, 0, Math.PI * 2);
          ctx.stroke();
        }

        // Light up grid intersections as the wave passes over them
        const startX = Math.floor((ripple.x - radius - RIPPLE_RING_WIDTH - offsetX) / cell) * cell + offsetX;
        const endX = ripple.x + radius + RIPPLE_RING_WIDTH;
        const startY = Math.floor((ripple.y - radius - RIPPLE_RING_WIDTH - offsetY) / cell) * cell + offsetY;
        const endY = ripple.y + radius + RIPPLE_RING_WIDTH;

        if (radius > 0.5) {
          drawGridLinesInRange(ripple.x, ripple.y, radius, fade * 0.045, 1);
        }

        for (let x = startX; x <= endX; x += cell) {
          for (let y = startY; y <= endY; y += cell) {
            const dist = Math.hypot(x - ripple.x, y - ripple.y);
            const band = 1 - Math.abs(dist - radius) / RIPPLE_RING_WIDTH;
            if (band <= 0) continue;
            const dotAlpha = band * fade * 0.55;
            const dotRadius = Math.max(0, 1 + band * 1.15);
            if (dotRadius <= 0 || dotAlpha <= 0.005) continue;
            ctx.fillStyle = `rgba(255, 255, 255, ${dotAlpha.toFixed(4)})`;
            ctx.beginPath();
            ctx.arc(x + 0.5, y + 0.5, dotRadius, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }

      if (pointerActive || hoverStrength > 0.005 || ripples.length > 0) {
        rafId = window.requestAnimationFrame(render);
      } else {
        rafId = 0;
      }
    };

    const ensureLoop = () => {
      if (!rafId && !reducedMotion.matches) {
        rafId = window.requestAnimationFrame(render);
      }
    };

    const onPointerMove = (event: PointerEvent) => {
      if (event.pointerType === 'touch') return;
      targetX = event.clientX;
      targetY = event.clientY;
      pointerActive = true;
      ensureLoop();
    };

    const onPointerLeave = () => {
      pointerActive = false;
      ensureLoop();
    };

    const onPointerDown = (event: PointerEvent) => {
      if (reducedMotion.matches) return;
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      if (ripples.length >= MAX_RIPPLES) ripples.shift();
      ripples.push({ x: event.clientX, y: event.clientY, start: performance.now() });
      ensureLoop();
    };

    const onVisibilityChange = () => {
      if (document.hidden && rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      } else if (!document.hidden && (pointerActive || ripples.length > 0)) {
        ensureLoop();
      }
    };

    const onMotionChange = () => {
      if (reducedMotion.matches) {
        ripples.length = 0;
        pointerActive = false;
        ctx.clearRect(0, 0, width, height);
      }
    };

    resize();
    window.addEventListener('resize', resize);
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    document.addEventListener('pointerleave', onPointerLeave);
    window.addEventListener('pointerdown', onPointerDown, { passive: true });
    document.addEventListener('visibilitychange', onVisibilityChange);
    reducedMotion.addEventListener('change', onMotionChange);

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', onPointerMove);
      document.removeEventListener('pointerleave', onPointerLeave);
      window.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      reducedMotion.removeEventListener('change', onMotionChange);
    };
  }, []);

  return (
    <div className={styles.gridBackdrop} aria-hidden="true">
      <canvas ref={canvasRef} className={styles.gridCanvas} />
    </div>
  );
}

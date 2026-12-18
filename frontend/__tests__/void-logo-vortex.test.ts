import { describe, expect, it } from 'vitest';
import { VOID_LOGO_CENTER, VOID_LOGO_CONTOURS } from '@/lib/void-logo-contours';
import {
  COLLAPSE_DURATION_MS,
  computeVortexPhase,
  DOT_HOLD_MS,
  evaluateVortexFrame,
  FINAL_LOGO_PATHS,
  INITIAL_DOT_PATHS,
  LOGO_HOLD_MS,
  type MutablePoint2D,
  UNFURL_DURATION_MS,
  VOID_DOT_RADIUS,
  catmullRomPath,
} from '@/lib/void-logo-vortex';

function createBuffers(): MutablePoint2D[][] {
  return VOID_LOGO_CONTOURS.map((shape) =>
    shape.dst.map((): MutablePoint2D => [0, 0]),
  );
}

describe('void-logo-vortex', () => {
  it('starts from a single centered dot with outer arms tucked inside', () => {
    const buffers = createBuffers();
    const { innerRingletPath, orbs } = evaluateVortexFrame(0, buffers);

    expect(innerRingletPath).toBeNull();
    expect(orbs).toBeNull();
    expect(buffers.map(catmullRomPath)).toEqual([...INITIAL_DOT_PATHS]);

    for (const pt of buffers[2]) {
      expect(Math.hypot(pt[0] - VOID_LOGO_CENTER, pt[1] - VOID_LOGO_CENTER)).toBeCloseTo(
        VOID_DOT_RADIUS,
        4,
      );
    }
    for (const shapeIdx of [0, 1]) {
      for (const pt of buffers[shapeIdx]) {
        expect(Math.hypot(pt[0] - VOID_LOGO_CENTER, pt[1] - VOID_LOGO_CENTER)).toBeLessThan(
          VOID_DOT_RADIUS,
        );
      }
    }
  });

  it('produces swirling spiral arcs and comet beads mid-rotation within the viewBox', () => {
    const buffers = createBuffers();
    const mid = evaluateVortexFrame(0.36, buffers);

    expect(mid.innerRingletPath).toBeTruthy();
    expect(mid.orbs).toHaveLength(3);

    for (const pts of buffers) {
      for (const [x, y] of pts) {
        expect(Number.isFinite(x)).toBe(true);
        expect(Number.isFinite(y)).toBe(true);
        expect(x).toBeGreaterThan(0);
        expect(x).toBeLessThan(348);
        expect(y).toBeGreaterThan(0);
        expect(y).toBeLessThan(348);
      }
    }
  });

  it('converges pixel-exactly onto VOID_LOGO_CONTOURS at progress = 1', () => {
    const buffers = createBuffers();
    const end = evaluateVortexFrame(1, buffers);

    expect(end.innerRingletPath).toBeNull();
    expect(end.orbs).toBeNull();
    expect(buffers.map(catmullRomPath)).toEqual([...FINAL_LOGO_PATHS]);

    VOID_LOGO_CONTOURS.forEach((shape, shapeIdx) => {
      shape.dst.forEach((expected, i) => {
        expect(buffers[shapeIdx][i][0]).toBeCloseTo(expected[0], 4);
        expect(buffers[shapeIdx][i][1]).toBeCloseTo(expected[1], 4);
      });
    });
  });

  it('rotates continuously counter-clockwise during both unfurl and collapse without pulsing reversal', () => {
    const unfurlSamples = [0.05, 0.25, 0.5, 0.75, 0.98].map((t) =>
      computeVortexPhase(DOT_HOLD_MS + UNFURL_DURATION_MS * t),
    );
    expect(unfurlSamples.every((s) => s.mode === 'unfurl')).toBe(true);
    for (let i = 1; i < unfurlSamples.length; i++) {
      expect(unfurlSamples[i].angleDeg).toBeLessThan(unfurlSamples[i - 1].angleDeg);
      expect(unfurlSamples[i].progress).toBeGreaterThan(unfurlSamples[i - 1].progress);
    }

    const logoHold = computeVortexPhase(DOT_HOLD_MS + UNFURL_DURATION_MS + LOGO_HOLD_MS * 0.5);
    expect(logoHold).toEqual({ mode: 'logo', progress: 1, angleDeg: 0 });

    const collapseStartMs = DOT_HOLD_MS + UNFURL_DURATION_MS + LOGO_HOLD_MS;
    const collapseSamples = [0.05, 0.25, 0.5, 0.75, 0.98].map((t) =>
      computeVortexPhase(collapseStartMs + COLLAPSE_DURATION_MS * t),
    );
    expect(collapseSamples.every((s) => s.mode === 'collapse')).toBe(true);
    for (let i = 1; i < collapseSamples.length; i++) {
      // Decreasing SVG angle = same counter-clockwise direction as unfurl
      expect(collapseSamples[i].angleDeg).toBeLessThan(collapseSamples[i - 1].angleDeg);
      expect(collapseSamples[i].progress).toBeLessThan(collapseSamples[i - 1].progress);
    }
  });
});

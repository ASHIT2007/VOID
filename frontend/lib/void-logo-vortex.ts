import { VOID_LOGO_CENTER, VOID_LOGO_CONTOURS } from "@/lib/void-logo-contours";

export type Point2D = readonly [number, number];
export type MutablePoint2D = [number, number];

export interface VortexOrbState {
  cx: number;
  cy: number;
  r: number;
}

export interface VortexPhaseState {
  mode: "dot" | "logo" | "unfurl" | "collapse";
  progress: number;
  angleDeg: number;
}

export const DOT_HOLD_MS = 200;
export const UNFURL_DURATION_MS = 1350;
export const LOGO_HOLD_MS = 650;
export const COLLAPSE_DURATION_MS = 950;
export const CYCLE_MS =
  DOT_HOLD_MS + UNFURL_DURATION_MS + LOGO_HOLD_MS + COLLAPSE_DURATION_MS;

export const VOID_DOT_RADIUS = 15.5;
export const VORTEX_ORB_COUNT = 3;

const CX = VOID_LOGO_CENTER;
const CY = VOID_LOGO_CENTER;
const MAJOR_AXIS_RAD = (-21.35 * Math.PI) / 180;
const UNFURL_ROTATION_DEG = 480;
const COLLAPSE_ROTATION_DEG = -360;

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Closed periodic Catmull-Rom spline converted to cubic Bezier SVG commands.
 */
export function catmullRomPath(pts: ReadonlyArray<Point2D>): string {
  const n = pts.length;
  let d = `M${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}`;
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];
    const c1x = (p1[0] + (p2[0] - p0[0]) / 6).toFixed(1);
    const c1y = (p1[1] + (p2[1] - p0[1]) / 6).toFixed(1);
    const c2x = (p2[0] - (p3[0] - p1[0]) / 6).toFixed(1);
    const c2y = (p2[1] - (p3[1] - p1[1]) / 6).toFixed(1);
    d += `C${c1x},${c1y},${c2x},${c2y},${p2[0].toFixed(1)},${p2[1].toFixed(1)}`;
  }
  return `${d}Z`;
}

function unSquashPoint(pt: Point2D, stretchMinor: number): MutablePoint2D {
  const dx = pt[0] - CX;
  const dy = pt[1] - CY;
  const cos = Math.cos(-MAJOR_AXIS_RAD);
  const sin = Math.sin(-MAJOR_AXIS_RAD);
  const lx = dx * cos - dy * sin;
  const ly = (dx * sin + dy * cos) * stretchMinor;
  return [CX + lx * cos + ly * sin, CY - lx * sin + ly * cos];
}

function laplacianSmooth(pts: ReadonlyArray<Point2D>, passes: number): MutablePoint2D[] {
  let curr: MutablePoint2D[] = pts.map(([x, y]) => [x, y]);
  const n = curr.length;
  for (let pass = 0; pass < passes; pass++) {
    curr = curr.map((p, i) => {
      const a = curr[(i - 1 + n) % n];
      const b = curr[(i + 1) % n];
      return [p[0] * 0.5 + (a[0] + b[0]) * 0.25, p[1] * 0.5 + (a[1] + b[1]) * 0.25];
    });
  }
  return curr;
}

/**
 * Thins a closed ribbon contour toward its smoothed medial spine without discrete jumps.
 */
function uniformThinContour(
  pts: ReadonlyArray<Point2D>,
  maxHalfWidth: number,
  widthRatio: number,
  smoothPasses: number,
): MutablePoint2D[] {
  const n = pts.length;
  const minPartnerOffset = Math.floor(n * 0.1);
  const med: MutablePoint2D[] = pts.map((p, i) => {
    const prev = pts[(i - 1 + n) % n];
    const next = pts[(i + 1) % n];
    const tx = next[0] - prev[0];
    const ty = next[1] - prev[1];
    let bestJ = i;
    let bestScore = Infinity;

    for (let j = 0; j < n; j++) {
      const idxDist = Math.min((j - i + n) % n, (i - j + n) % n);
      if (idxDist < minPartnerOffset) continue;
      const q = pts[j];
      const dist = Math.hypot(q[0] - p[0], q[1] - p[1]);
      const qprev = pts[(j - 1 + n) % n];
      const qnext = pts[(j + 1) % n];
      const qtx = qnext[0] - qprev[0];
      const qty = qnext[1] - qprev[1];
      const tLen = Math.hypot(tx, ty) * Math.hypot(qtx, qty) + 1e-9;
      const dirDot = (tx * qtx + ty * qty) / tLen;
      const penalty = dirDot > 0.1 ? 2.8 : 1.0;
      if (dist * penalty < bestScore) {
        bestScore = dist * penalty;
        bestJ = j;
      }
    }

    return [(p[0] + pts[bestJ][0]) * 0.5, (p[1] + pts[bestJ][1]) * 0.5];
  });

  const smMed = laplacianSmooth(med, smoothPasses);
  return pts.map((p, i) => {
    const vx = p[0] - smMed[i][0];
    const vy = p[1] - smMed[i][1];
    const dist = Math.hypot(vx, vy);
    const target = Math.min(dist * widthRatio, maxHalfWidth);
    const scale = dist > 1e-4 ? target / dist : 0;
    return [smMed[i][0] + vx * scale, smMed[i][1] + vy * scale];
  });
}

function buildSpiralCrescent(
  n: number,
  tipIdx: number,
  angStart: number,
  angEnd: number,
  rStart: number,
  rEnd: number,
  maxWidth: number,
  startIdxOffset = 0,
  taperPower = 0.85,
): MutablePoint2D[] {
  const pts: MutablePoint2D[] = new Array(n);
  for (let k = 0; k < n; k++) {
    const i = (k + startIdxOffset) % n;
    let u: number;
    let side: number;
    if (k <= tipIdx) {
      u = k / tipIdx;
      side = 1;
    } else {
      u = 1 - (k - tipIdx) / (n - tipIdx);
      side = -1;
    }
    const ang = angStart + (angEnd - angStart) * u;
    const rCenter = rStart + (rEnd - rStart) * u;
    const env = Math.sin(Math.PI * Math.pow(u, taperPower));
    const r = rCenter + side * maxWidth * 0.5 * env;
    pts[i] = [CX + Math.cos(ang) * r, CY + Math.sin(ang) * r];
  }
  return pts;
}

function buildCircleContour(n: number, rx: number, ry: number): MutablePoint2D[] {
  return Array.from({ length: n }, (_, i) => {
    const angle = (i / n) * Math.PI * 2;
    return [CX + Math.cos(angle) * rx, CY + Math.sin(angle) * ry];
  });
}

/**
 * Builds the razor-thin two-ring vortex representation of Shape 0 preserving its exact loop indexing.
 */
function buildShape0VortexKeyframe(): MutablePoint2D[] {
  const pts: MutablePoint2D[] = new Array(72);
  const rOuterAt = (ang: number) => 74 + 62 * ((ang - -2.88) / (2.06 - -2.88));

  for (let i = 32; i <= 61; i++) {
    const u = (i - 32) / 29;
    const ang = -2.88 + (2.06 - -2.88) * u;
    const r = rOuterAt(ang);
    pts[i] = [CX + Math.cos(ang) * r, CY + Math.sin(ang) * r];
  }

  const returnIndices = [62, 63, 64, 65, 66, 67, 68, 69, 70, 71, 0, 1, 2, 3];
  returnIndices.forEach((idx, k) => {
    const u = k / (returnIndices.length - 1);
    const ang = 2.02 + (-0.56 - 2.02) * u;
    const r = rOuterAt(ang) - (4 + 5 * Math.sin(Math.PI * (0.15 + 0.75 * u)));
    pts[idx] = [CX + Math.cos(ang) * r, CY + Math.sin(ang) * r];
  });

  for (let i = 4; i <= 14; i++) {
    const u = (i - 4) / 10;
    const ang = -0.56 + (2.35 - -0.56) * u;
    const rMid = (1 - u) * (rOuterAt(-0.56) - 9) + u * 54 - 10 * Math.sin(Math.PI * u);
    const halfW = 4.2 * Math.sin(Math.PI * (0.1 + 0.85 * (1 - u)));
    pts[i] = [CX + Math.cos(ang) * (rMid + halfW), CY + Math.sin(ang) * (rMid + halfW)];
  }

  for (let i = 15; i <= 22; i++) {
    const u = (i - 15) / 7;
    const uRev = 1 - u;
    const ang = 2.32 + (-0.66 - 2.32) * u;
    const rMid = (1 - uRev) * (rOuterAt(-0.56) - 9) + uRev * 54 - 10 * Math.sin(Math.PI * uRev);
    const halfW = 4.2 * Math.sin(Math.PI * (0.1 + 0.85 * (1 - uRev)));
    pts[i] = [CX + Math.cos(ang) * (rMid - halfW), CY + Math.sin(ang) * (rMid - halfW)];
  }

  for (let i = 23; i <= 31; i++) {
    const u = (i - 23) / 8;
    const ang = -0.78 + (-2.85 - -0.78) * u;
    const r = rOuterAt(ang) - (4 + 4.5 * Math.sin(Math.PI * (0.1 + 0.8 * u)));
    pts[i] = [CX + Math.cos(ang) * r, CY + Math.sin(ang) * r];
  }

  return laplacianSmooth(pts, 1);
}

const circDst = VOID_LOGO_CONTOURS.map((c) => c.dst.map((pt) => unSquashPoint(pt, 1.85)));

// Stage 0 (p = 0.00): one crisp central white dot; outer arms folded silently inside its radius
const STAGE_0: ReadonlyArray<ReadonlyArray<Point2D>> = [
  buildSpiralCrescent(72, 29, -2.76, 0.4, 5, 8, 3, 32),
  buildSpiralCrescent(72, 38, 0.22, 3.4, 5, 8, 3, 0),
  buildCircleContour(44, VOID_DOT_RADIUS, VOID_DOT_RADIUS),
];

// Stage 1 (p = 0.22): spin ignition — curved comet spirals peel tangentially off the single dot
const STAGE_1: ReadonlyArray<ReadonlyArray<Point2D>> = [
  buildSpiralCrescent(72, 29, -2.6, -0.05, 16, 82, 10, 32),
  buildSpiralCrescent(72, 38, 0.54, 3.09, 16, 82, 10, 0),
  buildCircleContour(44, 12, 10.5),
];

// Stage 2 (p = 0.48): razor-thin concentric circular swirling vortex arcs
const STAGE_2: ReadonlyArray<ReadonlyArray<Point2D>> = [
  buildShape0VortexKeyframe(),
  buildSpiralCrescent(72, 38, 0.22, 5.06, 76, 140, 10, 0),
  laplacianSmooth(
    circDst[2].map((pt) => {
      const dx = pt[0] - CX;
      const dy = pt[1] - CY;
      const r = Math.hypot(dx, dy);
      const targetR = 11 + Math.min(r, 85) * 0.12;
      const scale = r > 1e-4 ? targetR / r : 0;
      return [CX + dx * scale, CY + dy * scale];
    }),
    3,
  ),
];

// Stage 3 (p = 0.72): circularized mid-thickness bands transitioning into tilted galaxy silhouette
const STAGE_3: ReadonlyArray<ReadonlyArray<Point2D>> = [
  laplacianSmooth(uniformThinContour(circDst[0], 11.5, 0.68, 4), 1),
  laplacianSmooth(uniformThinContour(circDst[1], 12.5, 0.72, 4), 1),
  laplacianSmooth(circDst[2], 1),
];

const STAGE_4: ReadonlyArray<ReadonlyArray<Point2D>> = VOID_LOGO_CONTOURS.map((c) => c.dst);

export const INITIAL_DOT_PATHS: readonly string[] = STAGE_0.map(catmullRomPath);
export const FINAL_LOGO_PATHS: readonly string[] = STAGE_4.map(catmullRomPath);

function interpolateStagePoint(shapeIdx: number, ptIdx: number, p: number): [number, number] {
  let a: Point2D;
  let b: Point2D;
  let t: number;

  if (p <= 0.22) {
    a = STAGE_0[shapeIdx][ptIdx];
    b = STAGE_1[shapeIdx][ptIdx];
    t = smoothstep(0, 0.22, p);
  } else if (p <= 0.48) {
    a = STAGE_1[shapeIdx][ptIdx];
    b = STAGE_2[shapeIdx][ptIdx];
    t = smoothstep(0.22, 0.48, p);
  } else if (p <= 0.72) {
    a = STAGE_2[shapeIdx][ptIdx];
    b = STAGE_3[shapeIdx][ptIdx];
    t = smoothstep(0.48, 0.72, p);
  } else {
    a = STAGE_3[shapeIdx][ptIdx];
    b = STAGE_4[shapeIdx][ptIdx];
    t = smoothstep(0.72, 1.0, p);
  }

  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

export function computeVortexPhase(elapsedMs: number): VortexPhaseState {
  const cyclePos = ((elapsedMs % CYCLE_MS) + CYCLE_MS) % CYCLE_MS;

  if (cyclePos < DOT_HOLD_MS) {
    return { mode: "dot", progress: 0, angleDeg: 0 };
  }

  if (cyclePos < DOT_HOLD_MS + UNFURL_DURATION_MS) {
    const p = (cyclePos - DOT_HOLD_MS) / UNFURL_DURATION_MS;
    const u = smoothstep(0, 1, p);
    const rotProgress = 1 - Math.pow(1 - u, 1.45);
    return {
      mode: "unfurl",
      progress: p,
      angleDeg: UNFURL_ROTATION_DEG * (1 - rotProgress),
    };
  }

  if (cyclePos < DOT_HOLD_MS + UNFURL_DURATION_MS + LOGO_HOLD_MS) {
    return { mode: "logo", progress: 1, angleDeg: 0 };
  }

  const cp = (cyclePos - DOT_HOLD_MS - UNFURL_DURATION_MS - LOGO_HOLD_MS) / COLLAPSE_DURATION_MS;
  const cu = smoothstep(0, 1, cp);
  // Continues spinning in the same counter-clockwise direction (decreasing SVG angle) while collapsing inward
  return {
    mode: "collapse",
    progress: 1 - cp,
    angleDeg: COLLAPSE_ROTATION_DEG * Math.pow(cu, 1.15),
  };
}

function buildInnerRingletPath(
  angStart: number,
  angEnd: number,
  rStart: number,
  rEnd: number,
  maxWidth: number,
  steps = 28,
): string {
  const pts: MutablePoint2D[] = new Array((steps + 1) * 2);
  for (let k = 0; k <= steps; k++) {
    const u = k / steps;
    const ang = angStart + (angEnd - angStart) * u;
    const rCenter = rStart + (rEnd - rStart) * u;
    const halfW = maxWidth * 0.5 * Math.sin(Math.PI * Math.pow(u, 0.8));
    pts[k] = [CX + Math.cos(ang) * (rCenter + halfW), CY + Math.sin(ang) * (rCenter + halfW)];
    pts[pts.length - 1 - k] = [
      CX + Math.cos(ang) * (rCenter - halfW),
      CY + Math.sin(ang) * (rCenter - halfW),
    ];
  }
  return catmullRomPath(pts);
}

/**
 * Evaluates a morph frame into pre-allocated point buffers and returns auxiliary vortex elements.
 */
export function evaluateVortexFrame(
  progress: number,
  buffers: ReadonlyArray<MutablePoint2D[]>,
): {
  innerRingletPath: string | null;
  orbs: [VortexOrbState, VortexOrbState, VortexOrbState] | null;
} {
  const p = Math.max(0, Math.min(1, progress));
  const swirl = -1.2 * Math.pow(1 - smoothstep(0.12, 0.92, p), 1.4) * smoothstep(0, 0.14, p);

  for (let shapeIdx = 0; shapeIdx < STAGE_4.length; shapeIdx++) {
    const pts = buffers[shapeIdx];
    const n = STAGE_4[shapeIdx].length;
    for (let i = 0; i < n; i++) {
      let [x, y] = interpolateStagePoint(shapeIdx, i, p);
      if (shapeIdx !== 2 && swirl !== 0) {
        const dx = x - CX;
        const dy = y - CY;
        const r = Math.hypot(dx, dy);
        const theta = Math.atan2(dy, dx) + swirl * 0.35 * (1 - Math.min(1, r / 170) * 0.5);
        x = CX + Math.cos(theta) * r;
        y = CY + Math.sin(theta) * r;
      }
      pts[i][0] = x;
      pts[i][1] = y;
    }
  }

  const innerArcVis = smoothstep(0.14, 0.32, p) * (1 - smoothstep(0.44, 0.58, p));
  const innerRingletPath =
    innerArcVis > 0.02
      ? buildInnerRingletPath(
          -0.4 + swirl * 0.25,
          2.3 + swirl * 0.25,
          22 + 16 * smoothstep(0.14, 0.48, p),
          28 + 20 * smoothstep(0.14, 0.48, p),
          6.5 * innerArcVis,
        )
      : null;

  const orbScale = smoothstep(0.08, 0.24, p) * (1 - smoothstep(0.46, 0.58, p));
  const orbs: [VortexOrbState, VortexOrbState, VortexOrbState] | null =
    orbScale > 0.02
      ? [
          { cx: buffers[1][27][0], cy: buffers[1][27][1], r: 8.5 * orbScale },
          { cx: buffers[0][45][0], cy: buffers[0][45][1], r: 8.0 * orbScale },
          { cx: buffers[1][11][0], cy: buffers[1][11][1], r: 5.5 * orbScale },
        ]
      : null;

  return { innerRingletPath, orbs };
}

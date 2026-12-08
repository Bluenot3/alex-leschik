import { INDUCTEE_ROLE, INDUCTEE_TITLE } from "@/lib/inductee";

/**
 * The inductee plate as a particle field.
 *
 * The plate is set like an engraved certificate line: "50 UNDER 50" in the
 * display face, a hairline, and "INDUCTEE" letter-spaced to the same measure.
 * The type is rasterized once into a distance field and sampled into engraved
 * layers: an outline band (front), hatching inside the strokes at 62° (the
 * founder card's grating angle), and a dim ghost of the outline set back in
 * depth. The ghost parallaxes against the front as the plate sways, which
 * reads as volume. Beam motes ride from the seal into the letters.
 */

/* Particle kinds, in draw order (back to front). */
export const MOTE = 0;
export const GHOST = 1;
export const HATCH = 2;
export const RULE = 3;
export const EDGE = 4;
export const GLINT = 5;

/** x, y, z, kind, seed, order, auxA, auxB */
export const FLOATS = 8;

export const FONT_STACK = '"Bebas Neue", Impact, "Arial Narrow", sans-serif';

const HATCH_ANGLE = (62 * Math.PI) / 180;

export interface InkMetrics {
  /** Ink width of the string. */
  width: number;
  /** Ink height above the alphabetic baseline. */
  ascent: number;
  /** Distance from the drawing x to the ink's left edge (positive = left). */
  left: number;
}

export type TextMeasure = (text: string, px: number) => InkMetrics;

export interface Plate {
  title: number;
  role: number;
  titleCap: number;
  titleWidth: number;
  titleLeft: number;
  titleBaseline: number;
  ruleY: number;
  roleCap: number;
  roleBaseline: number;
  /** Ink-left x of each role letter, justified to the title's measure. */
  roleX: number[];
  roleLeft: number[];
  seal: number;
  gap: number;
  width: number;
  height: number;
}

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

/**
 * Size the plate to the space it is given: the largest title (up to
 * `maxTitle`) whose seal, gap and type fit `availW` × `availH`. Returns null
 * when the space cannot hold a legible plate.
 */
export function fitPlate(availW: number, availH: number, measure: TextMeasure, maxTitle = 104): Plate | null {
  if (!(availW > 0) || !(availH > 0)) return null;
  const ref = 100;
  const t = measure(INDUCTEE_TITLE, ref);
  const r = measure(INDUCTEE_ROLE, ref);
  if (!(t.width > 0) || !(t.ascent > 0)) return null;
  const wRatio = t.width / ref;
  // cap + gap + rule + gap + role cap, per px of title size (role ≈ 0.25 title)
  const hRatio = t.ascent / ref + 0.13 + 0.12 + (r.ascent / ref) * 0.25;

  let size = Math.min(maxTitle, (availH - 1) / hRatio);
  for (let i = 0; i < 3; i++) {
    const h = size * hRatio + 1;
    const seal = clamp(Math.round(h * 0.56), 34, 60);
    const gap = Math.round(clamp(seal * 0.3, 12, 20));
    size = Math.min(size, (availW - seal - gap) / wRatio);
  }
  size = Math.floor(size * 2) / 2; // half-px steps keep re-layouts stable
  if (size < 26) return null;

  const title = size;
  const role = Math.max(9, Math.round(title * 0.25 * 2) / 2);
  const tm = measure(INDUCTEE_TITLE, title);
  const titleBaseline = tm.ascent;
  const ruleY = Math.round(titleBaseline + title * 0.13);
  const roleCap = measure(INDUCTEE_ROLE, role).ascent;
  const roleBaseline = Math.round(ruleY + 1 + title * 0.12 + roleCap);

  const letters = INDUCTEE_ROLE.split("");
  const lm = letters.map((ch) => measure(ch, role));
  const inkSum = lm.reduce((s, m) => s + m.width, 0);
  const spacing = letters.length > 1 ? Math.max(role * 0.2, (tm.width - inkSum) / (letters.length - 1)) : 0;
  const roleX: number[] = [];
  let x = 0;
  for (const m of lm) {
    roleX.push(x);
    x += m.width + spacing;
  }

  const height = roleBaseline;
  const seal = clamp(Math.round(height * 0.56), 34, 60);
  const gap = Math.round(clamp(seal * 0.3, 12, 20));

  return {
    title,
    role,
    titleCap: tm.ascent,
    titleWidth: tm.width,
    titleLeft: tm.left,
    titleBaseline,
    ruleY,
    roleCap,
    roleBaseline,
    roleX,
    roleLeft: lm.map((m) => m.left),
    seal,
    gap,
    width: seal + gap + tm.width,
    height,
  };
}

export interface Field {
  data: Float32Array;
  count: number;
  counts: Record<"mote" | "ghost" | "hatch" | "rule" | "edge" | "glint", number>;
  /** Type block size; particle homes are relative to its centre (y down). */
  textW: number;
  textH: number;
  depth: number;
}

/** Small deterministic PRNG: the same plate always gets the same field. */
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Two-pass chamfer distance (in mask pixels) from each inked pixel to bare paper. */
function insideDistance(mask: Uint8Array, w: number, h: number) {
  const d = new Float32Array(w * h);
  const D = Math.SQRT2;
  for (let i = 0; i < d.length; i++) d[i] = mask[i] ? 1e9 : 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (d[i] === 0) continue;
      let v = d[i];
      if (x > 0) v = Math.min(v, d[i - 1] + 1);
      else v = Math.min(v, 1);
      if (y > 0) {
        v = Math.min(v, d[i - w] + 1);
        if (x > 0) v = Math.min(v, d[i - w - 1] + D);
        if (x < w - 1) v = Math.min(v, d[i - w + 1] + D);
      } else v = Math.min(v, 1);
      d[i] = v;
    }
  }
  for (let y = h - 1; y >= 0; y--) {
    for (let x = w - 1; x >= 0; x--) {
      const i = y * w + x;
      if (d[i] === 0) continue;
      let v = d[i];
      if (x < w - 1) v = Math.min(v, d[i + 1] + 1);
      else v = Math.min(v, 1);
      if (y < h - 1) {
        v = Math.min(v, d[i + w] + 1);
        if (x < w - 1) v = Math.min(v, d[i + w + 1] + D);
        if (x > 0) v = Math.min(v, d[i + w - 1] + D);
      } else v = Math.min(v, 1);
      d[i] = v;
    }
  }
  return d;
}

export interface FieldOptions {
  /** 1 = full engraving; lower values thin the field on small/low-power screens. */
  density: number;
  /** Hard cap on engraved particles (motes and glints come on top). */
  maxParticles: number;
}

/**
 * Engrave the plate's type into particles. `makeContext` supplies a 2D
 * context of the requested size for rasterizing (null when unavailable).
 */
export function buildField(
  plate: Plate,
  options: FieldOptions,
  makeContext: (w: number, h: number) => CanvasRenderingContext2D | null,
): Field | null {
  const q = 2; // supersampling for the distance field
  const textW = plate.titleWidth;
  const textH = plate.height;
  const pad = Math.ceil(plate.title * 0.06) + 4;
  const W = Math.ceil((textW + pad * 2) * q);
  const H = Math.ceil((textH + pad * 2) * q);
  const ctx = makeContext(W, H);
  if (!ctx) return null;

  ctx.setTransform(q, 0, 0, q, 0, 0);
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = "#000";
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";
  ctx.font = `400 ${plate.title}px ${FONT_STACK}`;
  ctx.fillText(INDUCTEE_TITLE, pad + plate.titleLeft, pad + plate.titleBaseline);
  ctx.font = `400 ${plate.role}px ${FONT_STACK}`;
  INDUCTEE_ROLE.split("").forEach((ch, i) => {
    ctx.fillText(ch, pad + plate.roleX[i] + plate.roleLeft[i], pad + plate.roleBaseline);
  });

  let pixels: Uint8ClampedArray;
  try {
    pixels = ctx.getImageData(0, 0, W, H).data;
  } catch {
    return null;
  }
  const mask = new Uint8Array(W * H);
  let inked = 0;
  for (let i = 0; i < mask.length; i++) {
    if (pixels[i * 4 + 3] > 127) {
      mask[i] = 1;
      inked++;
    }
  }
  if (inked === 0) return null;
  const dist = insideDistance(mask, W, H);

  const rand = mulberry32(0x50a50);
  const density = clamp(options.density, 0.4, 1);
  const step = clamp(plate.title / 125, 0.72, 1) / Math.sqrt(density);
  const edgeW = clamp(plate.title * 0.022, 1.15, 2.3);
  const hatchGap = 0.55;
  const spacing = clamp(plate.title * 0.034, 2.5, 4.2) / Math.sqrt(density);
  const depth = clamp(plate.title * 0.075, 4, 8);
  const titleBottom = pad + plate.ruleY - 0.5; // canvas y separating title from role

  const cx = textW / 2;
  const cy = textH / 2;
  const sample = (x: number, y: number) => {
    const mx = Math.round(x * q);
    const my = Math.round(y * q);
    if (mx < 0 || my < 0 || mx >= W || my >= H) return 0;
    return dist[my * W + mx] / q; // CSS px from the stroke's edge (0 = paper)
  };

  type P = [number, number, number, number, number, number, number, number];
  const edges: P[] = [];
  const roleEdges: P[] = [];
  const hatch: P[] = [];
  const rule: P[] = [];

  /* Title: the outline band, on a fine grid. */
  const fullW = textW + pad * 2;
  const fullH = textH + pad * 2;
  for (let y = 0; y < titleBottom; y += step) {
    for (let x = 0; x < fullW; x += step) {
      const d = sample(x, y);
      if (d <= 0 || d > edgeW) continue;
      const px = x - pad;
      const py = y - pad;
      edges.push([px - cx, py - cy, depth * 0.5 + (rand() - 0.5) * 0.7, EDGE, rand(), clamp(px / textW, 0, 1), d, rand()]);
    }
  }

  /* Role: strokes this thin are engraved solid, on a finer grid. */
  const roleStep = Math.min(step, clamp(plate.role / 30, 0.6, 0.9));
  for (let y = titleBottom + 1; y < fullH; y += roleStep) {
    for (let x = 0; x < fullW; x += roleStep) {
      const d = sample(x, y);
      if (d <= 0) continue;
      const px = x - pad;
      const py = y - pad;
      roleEdges.push([px - cx, py - cy, depth * 0.35 + (rand() - 0.5) * 0.5, EDGE, rand(), clamp(px / textW, 0, 1), d, rand()]);
    }
  }

  /* Hatching: evenly spaced dots marched along true 62° lines, inside the
     strokes and clear of the outline band. */
  const nx = Math.cos(HATCH_ANGLE);
  const ny = Math.sin(HATCH_ANGLE);
  const tx = -ny;
  const ty = nx;
  const bw = textW + pad * 2;
  const bh = titleBottom;
  const corners = [
    [0, 0],
    [bw, 0],
    [0, bh],
    [bw, bh],
  ];
  const us = corners.map(([x, y]) => x * nx + y * ny);
  const vs = corners.map(([x, y]) => x * tx + y * ty);
  const uMin = Math.min(...us);
  const uMax = Math.max(...us);
  const vMin = Math.min(...vs);
  const vMax = Math.max(...vs);
  const hatchStep = step * 0.9;
  for (let u = uMin + spacing * 0.5; u < uMax; u += spacing) {
    for (let v = vMin; v < vMax; v += hatchStep) {
      const x = nx * u + tx * v;
      const y = ny * u + ty * v;
      if (x < 0 || y < 0 || x >= bw || y >= bh) continue;
      const d = sample(x, y);
      if (d <= edgeW + hatchGap) continue;
      const px = x - pad;
      const py = y - pad;
      hatch.push([px - cx, py - cy, (rand() - 0.5) * 0.7, HATCH, rand(), clamp(px / textW, 0, 1), d, rand()]);
    }
  }

  /* The hairline between the lines. */
  const ruleY = plate.ruleY + 0.5 - cy;
  for (let x = 0; x <= textW; x += step) {
    rule.push([x - cx, ruleY, depth * 0.3, RULE, rand(), x / textW, 0, rand()]);
  }

  /* Budget: thin the engraved layers evenly if the plate is unusually large. */
  const thin = (list: P[], keep: number) => {
    if (list.length <= keep) return list;
    const out: P[] = [];
    const k = list.length / keep;
    for (let i = 0; i < keep; i++) out.push(list[Math.floor(i * k)]);
    return out;
  };
  const engraved = edges.length + roleEdges.length + hatch.length + rule.length;
  const ghostShare = 0.5;
  const total = engraved + edges.length * ghostShare;
  let titleEdges = edges;
  let role = roleEdges;
  let fill = hatch;
  if (total > options.maxParticles) {
    const f = options.maxParticles / total;
    titleEdges = thin(edges, Math.floor(edges.length * f));
    role = thin(roleEdges, Math.floor(roleEdges.length * f));
    fill = thin(hatch, Math.floor(hatch.length * f));
  }

  /* Ghost: every other outline particle, set back in depth. */
  const ghost: P[] = [];
  for (let i = 0; i < titleEdges.length; i += 2) {
    const e = titleEdges[i];
    ghost.push([e[0], e[1], -depth * 2.4 + (rand() - 0.5) * 1.6, GHOST, rand(), e[5], e[6], rand()]);
  }

  /* Glints ride the outline; motes carry light from the seal to the type. */
  const glints: P[] = [];
  for (const e of titleEdges) {
    if (rand() < 1 / 46) glints.push([e[0], e[1], e[2] + 0.3, GLINT, rand(), e[5], 0.8 + rand() * 1.5, rand() * 40]);
  }
  const moteCount = Math.round(clamp(textW * 0.2, 36, 96) * density);
  const motes: P[] = [];
  for (let i = 0; i < moteCount && titleEdges.length > 0; i++) {
    const e = titleEdges[Math.floor(rand() * titleEdges.length)];
    motes.push([e[0], e[1], 0, MOTE, rand(), e[5], e[0], e[1]]);
  }

  const groups = [motes, ghost, fill, rule, titleEdges, role, glints];
  const count = groups.reduce((s, g) => s + g.length, 0);
  const data = new Float32Array(count * FLOATS);
  let o = 0;
  for (const g of groups) {
    for (const p of g) {
      data.set(p, o);
      o += FLOATS;
    }
  }

  return {
    data,
    count,
    counts: {
      mote: motes.length,
      ghost: ghost.length,
      hatch: fill.length,
      rule: rule.length,
      edge: titleEdges.length + role.length,
      glint: glints.length,
    },
    textW,
    textH,
    depth,
  };
}

/* ── Palette ─────────────────────────────────────────────
   Holographic foil read against a light page: the site's foil hues (cyan,
   violet, magenta, gold, green — as on the founder card) taken down to ink
   weight, so the sweep stays legible on near-white paper. Interpolated in
   OKLab so the bands blend without muddy midpoints. */

const STOPS: [number, number, number, number][] = [
  [0.0, 208, 92, 46],
  [0.15, 191, 95, 40],
  [0.27, 168, 68, 36],
  [0.37, 199, 88, 46],
  [0.51, 247, 74, 56],
  [0.62, 280, 66, 54],
  [0.71, 322, 70, 52],
  [0.79, 26, 88, 50],
  [0.87, 43, 88, 44],
  [1.0, 208, 92, 46],
];

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  s /= 100;
  l /= 100;
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [f(0), f(8), f(4)];
}

const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toSrgb = (c: number) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);

function rgbToOklab([r, g, b]: [number, number, number]): [number, number, number] {
  const lr = toLinear(r);
  const lg = toLinear(g);
  const lb = toLinear(b);
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

function oklabToRgb([L, A, B]: [number, number, number]): [number, number, number] {
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3;
  const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3;
  const s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
  const r = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
  const g = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
  const b = -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s;
  return [toSrgb(clamp(r, 0, 1)), toSrgb(clamp(g, 0, 1)), toSrgb(clamp(b, 0, 1))];
}

/** RGBA8 strip (`size` × 1) sampled around the foil's hue cycle; wraps seamlessly. */
export function paletteLUT(size = 256): Uint8Array {
  const labs = STOPS.map(([t, h, s, l]) => [t, rgbToOklab(hslToRgb(h, s, l))] as const);
  const out = new Uint8Array(size * 4);
  for (let i = 0; i < size; i++) {
    const t = i / size;
    let j = 0;
    while (j < labs.length - 2 && t > labs[j + 1][0]) j++;
    const [t0, a] = labs[j];
    const [t1, b] = labs[j + 1];
    const f = clamp((t - t0) / (t1 - t0), 0, 1);
    const e = f * f * (3 - 2 * f);
    const rgb = oklabToRgb([a[0] + (b[0] - a[0]) * e, a[1] + (b[1] - a[1]) * e, a[2] + (b[2] - a[2]) * e]);
    out[i * 4] = Math.round(rgb[0] * 255);
    out[i * 4 + 1] = Math.round(rgb[1] * 255);
    out[i * 4 + 2] = Math.round(rgb[2] * 255);
    out[i * 4 + 3] = 255;
  }
  return out;
}

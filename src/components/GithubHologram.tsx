import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useInView } from "@/hooks/useInView";
import { prefersReducedMotion, useRafTicker } from "@/hooks/useRafTicker";
import {
  GITHUB_COPY, GITHUB_URL, agoLabel, busiestDay, contributions, currentStreak, emptyYear, formatDay, glowFor,
  layoutWeeks, toneScale, monthOf, type ActivityFeed, type Cell,
} from "@/lib/githubActivity";
import "@/github-hologram.css";

/* ── Projection ────────────────────────────────────────────────────
   A hand-rolled camera over a 53×7 board, so the piece costs one 2D canvas
   and no 3D context. Yaw stays positive, which keeps the newest week nearest
   the viewer and the painter's order constant. */
const PITCH = -0.9;
const BASE_YAW = 0.1;
const YAW_MIN = 0.03;
const YAW_MAX = 0.24;
const CAM = 78;
const SIZE = 0.74;
const MAX_H = 2.3;
const EMPTY_H = 0.1;
const PLATE = 0.6;
const NEAR = 5.3;
const FAR = 4.1;
const LEVELS = 20;
const TILE = 24;
const WEEKDAYS: Array<[number, string]> = [[1, "MON"], [3, "WED"], [5, "FRI"]];

type Hsl = [number, number, number];
const parseHsl = (s: string): Hsl => {
  const n = s.split(/\s+/).map(parseFloat);
  return [n[0] || 0, n[1] || 0, n[2] || 0];
};
const mixHsl = (a: Hsl, b: Hsl, t: number): Hsl => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const cssHsl = (c: Hsl, light = 1) => `hsl(${c[0].toFixed(1)} ${c[1].toFixed(1)}% ${Math.min(94, c[2] * light).toFixed(1)}%)`;

interface Cube extends Cell {
  x: number;
  z: number;
  glow: number;
  tone: number;
  lift: number;
  phase: number;
  month: string;
}

interface View {
  w: number;
  h: number;
  dpr: number;
  unit: number;
  ox: number;
  oy: number;
}

const hash = (n: number) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

async function loadActivity(): Promise<ActivityFeed> {
  const { data, error } = await supabase.functions.invoke("github-activity", { method: "GET" });
  if (error) throw error;
  if (!data || !Array.isArray(data.days) || data.days.length === 0) throw new Error("No activity returned");
  return data as ActivityFeed;
}

export default function GithubHologram() {
  const { ref: hostRef, inView } = useInView<HTMLElement>({ rootMargin: "120px 0px" });
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const coinRef = useRef<HTMLSpanElement>(null);
  const pearlRef = useRef<SVGLinearGradientElement>(null);
  const pearlId = `gh-pearl-${useId().replace(/:/g, "")}`;
  const [narrow, setNarrow] = useState(() => typeof window !== "undefined" && window.innerWidth < 720);
  const [hover, setHover] = useState<{ i: number; x: number; y: number } | null>(null);
  const reduced = useMemo(prefersReducedMotion, []);

  const { data: feed, isError } = useQuery({
    queryKey: ["github-activity"],
    queryFn: loadActivity,
    staleTime: 10 * 60 * 1000,
    retry: 1,
  });

  const days = useMemo(() => feed?.days ?? emptyYear(), [feed]);
  const weeks = narrow ? 22 : 53;

  const board = useMemo(() => {
    const { cells, cols } = layoutWeeks(days, weeks);
    const max = cells.reduce((m, c) => Math.max(m, c.count), 0);
    const tone = toneScale(cells);
    let lastMonth = "";
    const cubes: Cube[] = cells.map((c, i) => {
      const m = monthOf(c.date);
      const month = c.row === 0 && m !== lastMonth ? m : "";
      if (c.row === 0) lastMonth = m;
      return {
        ...c,
        x: c.col - (cols - 1) / 2,
        z: 3 - c.row,
        glow: glowFor(c.count, max),
        tone: tone(c.count),
        lift: (glowFor(c.count, max) + tone(c.count)) / 2,
        phase: hash(i + 1) * Math.PI * 2,
        month,
      };
    });
    // Far to near at the resting angle; valid for the whole clamped yaw range.
    const order = cubes
      .map((c, i) => ({ i, d: -c.x * Math.sin(BASE_YAW) + c.z * Math.cos(BASE_YAW) }))
      .sort((a, b) => b.d - a.d)
      .map((o) => o.i);
    return { cubes, order, cols, today: cubes.length - 1, padL: weeks > 30 ? 3.1 : 0 };
  }, [days, weeks]);

  const stats = useMemo(() => {
    if (!feed) return null;
    const top = busiestDay(feed.days);
    return {
      total: feed.total.toLocaleString("en-US"),
      streak: currentStreak(feed.days),
      top: top ? `${top.count} · ${monthOf(top.date)} ${parseInt(top.date.slice(8, 10), 10)}` : "—",
      updated: agoLabel(feed.fetchedAt),
    };
  }, [feed]);

  /* Mutable frame state: never triggers a render. */
  const view = useRef<View>({ w: 0, h: 0, dpr: 1, unit: 1, ox: 0, oy: 0 });
  const yaw = useRef({ now: BASE_YAW, to: BASE_YAW });
  const lift = useRef({ now: 0, to: 0 });
  const born = useRef(0);
  const tops = useRef(new Float32Array(0));
  const hoverRef = useRef(-1);
  const paint = useRef<{
    glow: HTMLCanvasElement | null; tile: HTMLCanvasElement | null; weave: CanvasPattern | null;
    top: string[]; front: string[]; side: string[]; rim: string[];
    ink: string; green: string; bright: string; slab: string; plateTop: string; plateFront: string; plateSide: string;
  }>({
    glow: null, tile: null, weave: null, top: [], front: [], side: [], rim: [],
    ink: "", green: "", bright: "", slab: "", plateTop: "", plateFront: "", plateSide: "",
  });

  /* Colours come from the design tokens, read once. Level 0 is bare carbon;
     1..LEVELS run from GitHub's darkest green to its brightest. */
  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    const cs = getComputedStyle(el);
    const read = (name: string) => cs.getPropertyValue(name).trim();
    const p = paint.current;
    p.green = read("--holo-green"); p.bright = read("--holo-green-glow"); p.ink = read("--holo-ink"); p.slab = read("--holo-slab");
    const deep = parseHsl(read("--holo-green-deep"));
    const green = parseHsl(p.green);
    const bright = parseHsl(p.bright);
    const carbon = parseHsl(read("--holo-carbon"));
    const carbonHi = parseHsl(read("--holo-carbon-hi"));
    p.top = [cssHsl(carbon, 1.18)]; p.front = [cssHsl(carbon, 0.72)]; p.side = [cssHsl(carbon, 0.46)]; p.rim = [cssHsl(carbonHi, 1.25)];
    for (let l = 1; l <= LEVELS; l++) {
      const t = l / LEVELS;
      const c = t < 0.55 ? mixHsl(deep, green, t / 0.55) : mixHsl(green, bright, (t - 0.55) / 0.45);
      p.top.push(cssHsl(c));
      p.front.push(cssHsl(c, 0.68));
      p.side.push(cssHsl(c, 0.44));
      p.rim.push(cssHsl(c, 1.38));
    }
    p.plateTop = cssHsl(carbon, 0.62);
    p.plateFront = cssHsl(carbon, 0.5);
    p.plateSide = cssHsl(carbon, 0.3);

    const sprite = document.createElement("canvas");
    sprite.width = sprite.height = 96;
    const sc = sprite.getContext("2d");
    if (sc) {
      const grad = sc.createRadialGradient(48, 48, 0, 48, 48, 48);
      grad.addColorStop(0, `hsl(${p.bright} / 0.9)`);
      grad.addColorStop(0.25, `hsl(${p.bright} / 0.36)`);
      grad.addColorStop(0.6, `hsl(${p.green} / 0.1)`);
      grad.addColorStop(1, `hsl(${p.green} / 0)`);
      sc.fillStyle = grad;
      sc.fillRect(0, 0, 96, 96);
    }
    p.glow = sprite;

    /* Carbon twill: four tows, alternating warp and weft. */
    const tile = document.createElement("canvas");
    tile.width = tile.height = TILE;
    const tc = tile.getContext("2d");
    if (tc) {
      const q = TILE / 2;
      const lo = cssHsl(carbon, 0.42), hi = cssHsl(carbonHi, 1.05);
      for (let qx = 0; qx < 2; qx++) for (let qy = 0; qy < 2; qy++) {
        const across = (qx + qy) % 2 === 0;
        const g = across ? tc.createLinearGradient(qx * q, 0, qx * q + q, 0) : tc.createLinearGradient(0, qy * q, 0, qy * q + q);
        g.addColorStop(0, lo); g.addColorStop(0.5, hi); g.addColorStop(1, lo);
        tc.fillStyle = g;
        tc.fillRect(qx * q, qy * q, q, q);
      }
    }
    p.tile = tile;
    p.weave = null;
  }, [hostRef]);

  const draw = useCallback((now: number) => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    const v = view.current;
    const p = paint.current;
    if (!canvas || !ctx || v.w === 0 || !p.glow) return;
    // The minted coin shares the board's clock: no extra loop or GPU context.
    const coinTime = reduced ? 0 : now * 0.001;
    if (coinRef.current) {
      coinRef.current.style.transform = `translateY(${(-4 + Math.sin(coinTime * 1.1) * 3).toFixed(2)}px) rotateX(${(10 + Math.sin(coinTime * 0.65) * 5).toFixed(2)}deg) rotateY(${(-19 + Math.sin(coinTime * 0.8) * 12).toFixed(2)}deg) rotateZ(-7deg)`;
    }
    pearlRef.current?.setAttribute("gradientTransform", `translate(${(Math.sin(coinTime * 0.7) * 13).toFixed(2)} 0) rotate(24 12 12)`);
    const { cubes, order, cols, today, padL } = board;
    if (tops.current.length !== cubes.length * 2) tops.current = new Float32Array(cubes.length * 2);
    const top = tops.current;

    const still = reduced;
    if (!still) {
      yaw.current.now += (yaw.current.to - yaw.current.now) * 0.07;
      lift.current.now += (lift.current.to - lift.current.now) * 0.07;
    }
    const ya = yaw.current.now;
    const pitch = PITCH + lift.current.now;
    const sy = Math.sin(ya), cy = Math.cos(ya), sp = Math.sin(pitch), cp = Math.cos(pitch);
    const { unit, ox, oy, dpr } = v;

    let px = 0, py = 0;
    const project = (x: number, y: number, z: number) => {
      const xr = x * cy + z * sy;
      const zr = -x * sy + z * cy;
      const yr = y * cp - zr * sp;
      const zc = y * sp + zr * cp;
      const s = CAM / (CAM + zc);
      px = ox + xr * s * unit;
      py = oy - yr * s * unit;
    };

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, v.w, v.h);
    ctx.lineJoin = "round";
    ctx.globalAlpha = 1;

    /* ── The carbon plate: a solid slab with a woven top. ── */
    const hx = cols / 2 + 0.6, xl = -hx - padL;
    project(xl, 0, -NEAR); const ax = px, ay = py;
    project(hx, 0, -NEAR); const bx = px, by = py;
    project(hx, 0, FAR); const cx2 = px, cy2 = py;
    project(xl, 0, FAR); const dx = px, dy = py;
    project(xl, -PLATE, -NEAR); const ex = px, ey = py;
    project(hx, -PLATE, -NEAR); const fx = px, fy = py;
    project(hx, -PLATE, FAR); const gx = px, gy = py;

    ctx.fillStyle = p.plateFront;
    ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.lineTo(fx, fy); ctx.lineTo(ex, ey); ctx.closePath(); ctx.fill();
    ctx.fillStyle = p.plateSide;
    ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(cx2, cy2); ctx.lineTo(gx, gy); ctx.lineTo(fx, fy); ctx.closePath(); ctx.fill();

    ctx.save();
    ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.lineTo(cx2, cy2); ctx.lineTo(dx, dy); ctx.closePath();
    ctx.fillStyle = p.plateTop;
    ctx.fill();
    ctx.clip();
    if (!p.weave && p.tile) p.weave = ctx.createPattern(p.tile, "repeat");
    if (p.weave) {
      project(0, 0, 0); const o0x = px, o0y = py;
      project(1, 0, 0); const ux = px - o0x, uy = py - o0y;
      project(0, 0, 1); const wx = px - o0x, wy = py - o0y;
      const k = TILE * 2; // one tile spans half a day's pitch
      ctx.setTransform(ux / k, uy / k, wx / k, wy / k, o0x, o0y);
      ctx.fillStyle = p.weave;
      ctx.globalAlpha = 0.7;
      ctx.fillRect(xl * k - k, -NEAR * k - k, (hx - xl) * k + 2 * k, (FAR + NEAR) * k + 2 * k);
      ctx.globalAlpha = 1;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
    }
    const sheen = ctx.createLinearGradient(dx, dy, bx, by);
    sheen.addColorStop(0, `hsl(${p.ink} / 0.1)`);
    sheen.addColorStop(0.4, `hsl(${p.ink} / 0)`);
    sheen.addColorStop(1, `hsl(${p.slab} / 0.45)`);
    ctx.fillStyle = sheen;
    ctx.fillRect(0, 0, v.w, v.h);
    ctx.restore();

    /* Bevel on the near edges, and one green edge light under the front lip. */
    ctx.strokeStyle = `hsl(${p.ink} / 0.3)`;
    ctx.lineWidth = dpr;
    ctx.beginPath(); ctx.moveTo(dx, dy); ctx.lineTo(ax, ay); ctx.lineTo(bx, by); ctx.lineTo(cx2, cy2); ctx.stroke();
    const led = ctx.createLinearGradient(ex, ey, fx, fy);
    led.addColorStop(0, `hsl(${p.bright} / 0)`);
    led.addColorStop(0.18, `hsl(${p.bright} / 0.85)`);
    led.addColorStop(0.82, `hsl(${p.bright} / 0.85)`);
    led.addColorStop(1, `hsl(${p.bright} / 0)`);
    ctx.strokeStyle = led;
    ctx.globalAlpha = 0.22; ctx.lineWidth = 7 * dpr;
    ctx.beginPath(); ctx.moveTo(ex, ey); ctx.lineTo(fx, fy); ctx.stroke();
    ctx.globalAlpha = 1; ctx.lineWidth = 1.5 * dpr;
    ctx.beginPath(); ctx.moveTo(ex, ey); ctx.lineTo(fx, fy); ctx.stroke();

    /* One sweep of light across the year, then a rest. */
    const cycle = still ? -1 : ((now - born.current) % 9000) / 3200;
    const sweep = cycle >= 0 && cycle <= 1 ? -6 + cycle * (cols + 12) : -999;
    const age = still ? 1e9 : now - born.current;
    const grown = Math.min(1, age / 1500);
    const hs = SIZE / 2;
    const hovered = hoverRef.current;

    /* Labels sit on the plate, where GitHub prints them. */
    const fontPx = Math.round(Math.max(8.5, Math.min(11, (unit / dpr) * 0.6)) * dpr);
    ctx.font = `500 ${fontPx}px "DM Mono", ui-monospace, monospace`;
    ctx.fillStyle = `hsl(${p.ink} / 0.62)`;
    ctx.textBaseline = "middle";
    ctx.textAlign = "center";
    for (let i = 0; i < cubes.length; i++) {
      const c = cubes[i];
      if (!c.month) continue;
      project(c.x + 0.6, 0, -NEAR + 0.62);
      ctx.fillText(c.month.toUpperCase(), px, py);
    }
    if (padL > 0) {
      ctx.textAlign = "right";
      const lx = -(cols - 1) / 2 - 1.2;
      for (const [row, name] of WEEKDAYS) {
        project(lx, 0, 3 - row);
        ctx.fillText(name, px, py);
      }
    }

    /* Busy days light the carbon around them. */
    const sprite = p.glow;
    ctx.globalCompositeOperation = "lighter";
    for (let i = 0; i < cubes.length; i++) {
      const c = cubes[i];
      if (c.glow < 0.3) continue;
      project(c.x, 0, c.z);
      const r = unit * (1.1 + 1.5 * c.glow);
      ctx.globalAlpha = 0.34 * c.glow * c.glow * grown;
      ctx.drawImage(sprite, px - r, py - r * 0.55, r * 2, r * 1.1);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";

    const seam = `hsl(${p.slab} / 0.75)`;
    const gloss = `hsl(${p.ink} / 0.13)`;
    const twill = `hsl(${p.ink} / 0.045)`;
    const hairline = dpr * 0.75;

    for (let k = 0; k < order.length; k++) {
      const i = order[k];
      const c = cubes[i];
      const active = c.tone > 0;
      const rise = Math.min(1, Math.max(0, (age - c.col * 16 - c.row * 9) / 620));
      const eased = 1 - Math.pow(1 - rise, 3);
      const ds = c.col - sweep;
      const boost = Math.exp(-(ds * ds) / 7);
      const h = active ? EMPTY_H + (0.16 + c.lift * (MAX_H - 0.16 - EMPTY_H)) * eased * (1 + boost * 0.07) : EMPTY_H;
      const lv = active ? Math.max(1, Math.round(Math.min(1, c.tone * (0.35 + 0.65 * eased) + boost * 0.14) * LEVELS)) : 0;
      const x0 = c.x - hs, x1 = c.x + hs, z0 = c.z - hs, z1 = c.z + hs;

      project(x0, h, z1); const tAx = px, tAy = py;
      project(x1, h, z1); const tBx = px, tBy = py;
      project(x1, h, z0); const tCx = px, tCy = py;
      project(x0, h, z0); const tDx = px, tDy = py;
      project(x1, 0, z1); const bBx = px, bBy = py;
      project(x1, 0, z0); const bCx = px, bCy = py;
      project(x0, 0, z0); const bDx = px, bDy = py;
      top[i * 2] = (tAx + tCx) / 2;
      top[i * 2 + 1] = (tAy + tCy) / 2;

      /* Solid walls, each its own shade, then one dark seam around them. */
      ctx.fillStyle = p.front[lv];
      ctx.beginPath(); ctx.moveTo(tDx, tDy); ctx.lineTo(tCx, tCy); ctx.lineTo(bCx, bCy); ctx.lineTo(bDx, bDy); ctx.closePath(); ctx.fill();
      ctx.fillStyle = p.side[lv];
      ctx.beginPath(); ctx.moveTo(tCx, tCy); ctx.lineTo(tBx, tBy); ctx.lineTo(bBx, bBy); ctx.lineTo(bCx, bCy); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = seam;
      ctx.lineWidth = hairline;
      ctx.beginPath();
      ctx.moveTo(tDx, tDy); ctx.lineTo(bDx, bDy); ctx.lineTo(bCx, bCy); ctx.lineTo(bBx, bBy); ctx.lineTo(tBx, tBy);
      ctx.moveTo(tCx, tCy); ctx.lineTo(bCx, bCy);
      ctx.stroke();

      /* The cap: flat colour, a gloss facet, and a lit rim. */
      ctx.fillStyle = p.top[lv];
      ctx.beginPath(); ctx.moveTo(tAx, tAy); ctx.lineTo(tBx, tBy); ctx.lineTo(tCx, tCy); ctx.lineTo(tDx, tDy); ctx.closePath(); ctx.fill();
      ctx.fillStyle = active ? gloss : twill;
      ctx.beginPath(); ctx.moveTo(tAx, tAy); ctx.lineTo(tBx, tBy); ctx.lineTo(tDx, tDy); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = i === hovered ? `hsl(${p.ink} / 0.95)` : p.rim[lv];
      ctx.lineWidth = i === hovered ? 2 * dpr : hairline;
      ctx.beginPath(); ctx.moveTo(tAx, tAy); ctx.lineTo(tBx, tBy); ctx.lineTo(tCx, tCy); ctx.lineTo(tDx, tDy); ctx.closePath(); ctx.stroke();
      // Fine inset bevel: highlight and shadow make each cap read as machined.
      if (active && unit / dpr > 8) {
        const cx = top[i * 2], cy = top[i * 2 + 1];
        const inset = 0.82;
        ctx.lineWidth = dpr * 0.5;
        ctx.strokeStyle = `hsl(${p.ink} / 0.28)`;
        ctx.beginPath();
        ctx.moveTo(cx + (tDx - cx) * inset, cy + (tDy - cy) * inset);
        ctx.lineTo(cx + (tAx - cx) * inset, cy + (tAy - cy) * inset);
        ctx.lineTo(cx + (tBx - cx) * inset, cy + (tBy - cy) * inset);
        ctx.stroke();
      }
    }

    /* Light: brighter days throw more of it. */
    ctx.globalCompositeOperation = "lighter";
    for (let i = 0; i < cubes.length; i++) {
      const c = cubes[i];
      if (c.glow <= 0) continue;
      const ds = c.col - sweep;
      const lit = Math.min(1, c.glow * (still ? 1 : 0.86 + 0.14 * Math.sin(now * 0.0013 + c.phase)) + Math.exp(-(ds * ds) / 7) * 0.25);
      const r = unit * (0.7 + 1.5 * lit * lit);
      ctx.globalAlpha = Math.min(1, (0.03 + 0.3 * lit * lit * lit) * grown);
      ctx.drawImage(sprite, top[i * 2] - r, top[i * 2 + 1] - r, r * 2, r * 2);
    }
    ctx.globalAlpha = 1;

    /* Today: a slow ring so the newest work is easy to find. */
    if (today >= 0 && feed) {
      const c = cubes[today];
      const h = c.tone > 0 ? EMPTY_H + 0.16 + c.lift * (MAX_H - 0.16 - EMPTY_H) : EMPTY_H;
      const ph = still ? 0.45 : ((now - born.current) % 2600) / 2600;
      const s = hs * (1.25 + ph * 1.9);
      ctx.strokeStyle = `hsl(${p.bright} / ${(0.85 * (1 - ph)).toFixed(3)})`;
      ctx.lineWidth = 1.25 * dpr;
      ctx.beginPath();
      project(c.x - s, h, c.z + s); ctx.moveTo(px, py);
      project(c.x + s, h, c.z + s); ctx.lineTo(px, py);
      project(c.x + s, h, c.z - s); ctx.lineTo(px, py);
      project(c.x - s, h, c.z - s); ctx.lineTo(px, py);
      ctx.closePath(); ctx.stroke();
    }
    ctx.globalCompositeOperation = "source-over";
  }, [board, feed, reduced]);

  /* Size the canvas and fit the board to it; debounced. */
  useEffect(() => {
    const stage = stageRef.current;
    const canvas = canvasRef.current;
    if (!stage || !canvas) return;
    let timer = 0;
    const fit = () => {
      const isNarrow = window.innerWidth < 720;
      setNarrow(isNarrow);
      const rect = stage.getBoundingClientRect();
      if (rect.width < 10) return;
      const dpr = Math.min(window.devicePixelRatio || 1, isNarrow ? 1.25 : 1.5);
      const w = Math.round(rect.width * dpr), h = Math.round(rect.height * dpr);
      if (canvas.width !== w) canvas.width = w;
      if (canvas.height !== h) canvas.height = h;
      const sy = Math.sin(BASE_YAW), cy = Math.cos(BASE_YAW), sp = Math.sin(PITCH), cp = Math.cos(PITCH);
      const hx = board.cols / 2 + 0.6;
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      for (const x of [-hx - board.padL, hx]) for (const z of [-NEAR, FAR]) for (const y of [-PLATE, 0, MAX_H]) {
        const xr = x * cy + z * sy, zr = -x * sy + z * cy;
        const yr = y * cp - zr * sp, zc = y * sp + zr * cp;
        const s = CAM / (CAM + zc);
        x0 = Math.min(x0, xr * s); x1 = Math.max(x1, xr * s);
        y0 = Math.min(y0, -yr * s); y1 = Math.max(y1, -yr * s);
      }
      const padX = 16 * dpr, padTop = 12 * dpr, padBottom = 16 * dpr;
      const unit = Math.min((w - padX * 2) / (x1 - x0), (h - padTop - padBottom) / (y1 - y0));
      view.current = {
        w, h, dpr, unit,
        ox: w / 2 - ((x0 + x1) / 2) * unit,
        oy: padTop + (h - padTop - padBottom) / 2 - ((y0 + y1) / 2) * unit,
      };
      draw(performance.now());
    };
    fit();
    const ro = new ResizeObserver(() => {
      window.clearTimeout(timer);
      timer = window.setTimeout(fit, 120);
    });
    ro.observe(stage);
    return () => {
      ro.disconnect();
      window.clearTimeout(timer);
    };
  }, [board.cols, board.padL, draw]);

  /* The cubes rise once, when the real activity arrives. */
  useEffect(() => {
    born.current = performance.now();
    draw(born.current);
  }, [feed, draw]);

  useRafTicker(draw, inView && !reduced, 33);

  const onMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const stage = stageRef.current;
    const v = view.current;
    if (!stage || v.w === 0) return;
    const rect = stage.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width;
    const ny = (e.clientY - rect.top) / rect.height;
    if (e.pointerType === "mouse") {
      yaw.current.to = Math.min(YAW_MAX, Math.max(YAW_MIN, BASE_YAW + (0.5 - nx) * 0.2));
      lift.current.to = (ny - 0.5) * 0.12;
    }
    const mx = (e.clientX - rect.left) * v.dpr, my = (e.clientY - rect.top) * v.dpr;
    const top = tops.current;
    let best = -1, bestD = (v.unit * 0.95) ** 2;
    for (let i = 0; i < top.length / 2; i++) {
      const d = (top[i * 2] - mx) ** 2 + (top[i * 2 + 1] - my) ** 2;
      if (d < bestD) { bestD = d; best = i; }
    }
    if (best !== hoverRef.current) {
      hoverRef.current = best;
      setHover(best < 0 ? null : { i: best, x: top[best * 2] / v.dpr, y: top[best * 2 + 1] / v.dpr });
      if (reduced) draw(performance.now());
    }
  }, [draw, reduced]);

  const onLeave = useCallback(() => {
    yaw.current.to = BASE_YAW;
    lift.current.to = 0;
    hoverRef.current = -1;
    setHover(null);
    if (reduced) draw(performance.now());
  }, [draw, reduced]);

  const hovered = hover && feed ? board.cubes[hover.i] : null;
  const summary = stats
    ? `GitHub activity for ${GITHUB_COPY.link}: ${stats.total} ${GITHUB_COPY.totalLabel}, current streak ${stats.streak} days.`
    : "GitHub activity, loading.";

  return (
    <section ref={hostRef} className="gh-holo" aria-label="GitHub activity">
      <div className="gh-holo__slab">
        <span className="gh-holo__corner gh-holo__corner--tl" aria-hidden="true" />
        <span className="gh-holo__corner gh-holo__corner--br" aria-hidden="true" />

        <header className="gh-holo__head">
          <div className="gh-holo__identity">
            <span className="gh-holo__coin-space" aria-hidden="true">
              <span className="gh-holo__coin-shadow" />
              <span ref={coinRef} className="gh-holo__coin" data-testid="gh-coin">
                {[0, 1, 2, 3, 4].map((layer) => (
                  <span key={layer} className="gh-holo__coin-edge" style={{ transform: `translateZ(${layer * 1.5}px)` }} />
                ))}
                <span className="gh-holo__coin-face">
                  <svg viewBox="-3 -3 30 30" className="gh-holo__coin-mark">
                    <defs>
                      <linearGradient ref={pearlRef} id={pearlId} gradientUnits="userSpaceOnUse" x1="-6" y1="0" x2="30" y2="0">
                        <stop offset="0" className="gh-holo__pearl-cool" />
                        <stop offset=".3" className="gh-holo__pearl-white" />
                        <stop offset=".44" className="gh-holo__pearl-warm" />
                        <stop offset=".52" className="gh-holo__pearl-white" />
                        <stop offset=".65" className="gh-holo__pearl-violet" />
                        <stop offset=".83" className="gh-holo__pearl-white" />
                        <stop offset="1" className="gh-holo__pearl-cool" />
                      </linearGradient>
                    </defs>
                    <path fill={`url(#${pearlId})`} stroke={`url(#${pearlId})`} strokeWidth=".35" strokeLinejoin="round" d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12" />
                  </svg>
                </span>
              </span>
            </span>
            <div>
            <p className="gh-holo__tag">
              <span className="gh-holo__dot" aria-hidden="true" />
              {GITHUB_COPY.tag}
            </p>
            <p className="gh-holo__total">
              <span className="gh-holo__num" data-testid="gh-total">{stats ? stats.total : "—"}</span>
              <span className="gh-holo__total-label">{GITHUB_COPY.totalLabel}</span>
            </p>
            </div>
          </div>
          <dl className="gh-holo__stats">
            <div>
              <dt>{GITHUB_COPY.streak}</dt>
              <dd>{stats ? `${stats.streak} ${stats.streak === 1 ? "day" : "days"}` : "—"}</dd>
            </div>
            <div>
              <dt>{GITHUB_COPY.busiest}</dt>
              <dd>{stats ? stats.top : "—"}</dd>
            </div>
            <div>
              <dt>{GITHUB_COPY.updated}</dt>
              <dd>{stats ? stats.updated : "—"}</dd>
            </div>
          </dl>
        </header>

        <div ref={stageRef} className="gh-holo__stage" onPointerMove={onMove} onPointerDown={onMove} onPointerLeave={onLeave}>
          <canvas ref={canvasRef} className="gh-holo__canvas" role="img" aria-label={summary} />
          {hovered && hover && (
            <div className="gh-holo__tip" style={{ left: hover.x, top: hover.y }} role="status">
              <strong>{contributions(hovered.count)}</strong>
              <span>{formatDay(hovered.date)}</span>
            </div>
          )}
          {isError && !feed && <p className="gh-holo__note">{GITHUB_COPY.unavailable}</p>}
        </div>

        <footer className="gh-holo__foot">
          <div className="gh-holo__legend" aria-hidden="true">
            <span>{GITHUB_COPY.less}</span>
            <i className="l0" />
            <i className="l1" />
            <i className="l2" />
            <i className="l3" />
            <i className="l4" />
            <span>{GITHUB_COPY.more}</span>
          </div>
          <a className="gh-holo__link" href={GITHUB_URL} target="_blank" rel="noopener noreferrer">
            {GITHUB_COPY.link}
            <ArrowUpRight size={14} strokeWidth={1.75} aria-hidden="true" />
          </a>
        </footer>
      </div>
    </section>
  );
}

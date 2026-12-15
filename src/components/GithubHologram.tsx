import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useInView } from "@/hooks/useInView";
import { prefersReducedMotion, useRafTicker } from "@/hooks/useRafTicker";
import {
  GITHUB_COPY, GITHUB_URL, agoLabel, busiestDay, contributions, currentStreak, emptyYear, formatDay, glowFor,
  layoutWeeks, monthOf, type ActivityFeed, type Cell,
} from "@/lib/githubActivity";
import "@/github-hologram.css";

/* ── Projection ────────────────────────────────────────────────────
   A hand-rolled camera over a 53×7 board, so the piece costs one 2D canvas
   and no 3D context. Yaw stays positive, which keeps the newest week nearest
   the viewer and the painter's order constant. */
const PITCH = -0.86;
const BASE_YAW = 0.2;
const YAW_MIN = 0.06;
const YAW_MAX = 0.4;
const CAM = 78;
const SIZE = 0.78;
const MAX_H = 2.5;
const LEVELS = 20;

interface Cube extends Cell {
  x: number;
  z: number;
  glow: number;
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
  const weeks = narrow ? 27 : 53;

  const board = useMemo(() => {
    const { cells, cols } = layoutWeeks(days, weeks);
    const max = cells.reduce((m, c) => Math.max(m, c.count), 0);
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
        phase: hash(i + 1) * Math.PI * 2,
        month,
      };
    });
    // Far to near at the resting angle; valid for the whole clamped yaw range.
    const order = cubes
      .map((c, i) => ({ i, d: -c.x * Math.sin(BASE_YAW) + c.z * Math.cos(BASE_YAW) }))
      .sort((a, b) => b.d - a.d)
      .map((o) => o.i);
    return { cubes, order, cols, today: cubes.length - 1 };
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
  const paint = useRef<{ glow: HTMLCanvasElement | null; top: string[]; front: string[]; side: string[]; edge: string[]; ink: string; green: string; bright: string }>({
    glow: null, top: [], front: [], side: [], edge: [], ink: "", green: "", bright: "",
  });

  /* Colours come from the design tokens, read once. */
  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    const cs = getComputedStyle(el);
    const green = cs.getPropertyValue("--holo-green").trim();
    const bright = cs.getPropertyValue("--holo-green-glow").trim();
    const ink = cs.getPropertyValue("--holo-ink").trim();
    const p = paint.current;
    p.green = green; p.bright = bright; p.ink = ink;
    p.top = []; p.front = []; p.side = []; p.edge = [];
    for (let l = 0; l <= LEVELS; l++) {
      const g = l / LEVELS;
      p.top.push(`hsl(${bright} / ${(0.1 + 0.82 * g).toFixed(3)})`);
      p.front.push(`hsl(${green} / ${(0.08 + 0.62 * g).toFixed(3)})`);
      p.side.push(`hsl(${green} / ${(0.05 + 0.4 * g).toFixed(3)})`);
      p.edge.push(`hsl(${bright} / ${(0.22 + 0.78 * g).toFixed(3)})`);
    }
    const sprite = document.createElement("canvas");
    sprite.width = sprite.height = 96;
    const sc = sprite.getContext("2d");
    if (sc) {
      const grad = sc.createRadialGradient(48, 48, 0, 48, 48, 48);
      grad.addColorStop(0, `hsl(${bright} / 0.95)`);
      grad.addColorStop(0.22, `hsl(${bright} / 0.42)`);
      grad.addColorStop(0.55, `hsl(${green} / 0.12)`);
      grad.addColorStop(1, `hsl(${green} / 0)`);
      sc.fillStyle = grad;
      sc.fillRect(0, 0, 96, 96);
    }
    p.glow = sprite;
  }, [hostRef]);

  const draw = useCallback((now: number) => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    const v = view.current;
    const p = paint.current;
    if (!canvas || !ctx || v.w === 0 || !p.glow) return;
    const { cubes, order, cols, today } = board;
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

    /* Projector: a line under the board and the light it throws up to it. */
    const hx = cols / 2 + 0.6, hz = 4.1;
    project(-hx, 0, -hz); const ax = px, ay = py;
    project(hx, 0, -hz); const bx = px, by = py;
    project(hx, 0, hz); const cx2 = px, cy2 = py;
    project(-hx, 0, hz); const dx = px, dy = py;
    const baseY = v.h - 14 * dpr;
    const mid = (ax + bx) / 2;
    const half = (bx - ax) * 0.3;
    const cone = ctx.createLinearGradient(0, baseY, 0, Math.min(ay, by));
    cone.addColorStop(0, `hsl(${p.bright} / 0.2)`);
    cone.addColorStop(1, `hsl(${p.green} / 0)`);
    ctx.fillStyle = cone;
    ctx.beginPath();
    ctx.moveTo(mid - half, baseY); ctx.lineTo(mid + half, baseY); ctx.lineTo(bx, by); ctx.lineTo(ax, ay);
    ctx.closePath(); ctx.fill();
    const line = ctx.createLinearGradient(mid - half * 1.3, 0, mid + half * 1.3, 0);
    line.addColorStop(0, `hsl(${p.bright} / 0)`);
    line.addColorStop(0.5, `hsl(${p.bright} / 0.9)`);
    line.addColorStop(1, `hsl(${p.bright} / 0)`);
    ctx.strokeStyle = line; ctx.lineWidth = 1.5 * dpr;
    ctx.beginPath(); ctx.moveTo(mid - half * 1.3, baseY); ctx.lineTo(mid + half * 1.3, baseY); ctx.stroke();

    /* The plate the cubes stand on. */
    ctx.fillStyle = `hsl(${p.green} / 0.045)`;
    ctx.strokeStyle = `hsl(${p.bright} / 0.26)`;
    ctx.lineWidth = dpr;
    ctx.beginPath();
    ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.lineTo(cx2, cy2); ctx.lineTo(dx, dy);
    ctx.closePath(); ctx.fill(); ctx.stroke();

    /* One sweep of light across the year, then a rest. */
    const cycle = still ? -1 : ((now - born.current) % 9000) / 3200;
    const sweep = cycle >= 0 && cycle <= 1 ? -6 + cycle * (cols + 12) : -999;
    const age = still ? 1e9 : now - born.current;
    const hs = SIZE / 2;
    const hovered = hoverRef.current;

    for (let k = 0; k < order.length; k++) {
      const i = order[k];
      const c = cubes[i];
      const rise = Math.min(1, Math.max(0, (age - c.col * 16 - c.row * 9) / 620));
      const eased = 1 - Math.pow(1 - rise, 3);
      const ds = c.col - sweep;
      const boost = Math.exp(-(ds * ds) / 7);
      const shimmer = still ? 1 : 0.88 + 0.12 * Math.sin(now * 0.0013 + c.phase);
      const lit = Math.min(1, c.glow * shimmer + boost * (c.glow > 0 ? 0.3 : 0.1));
      const h = c.glow > 0 ? (0.14 + c.glow * (MAX_H - 0.14)) * eased : 0.05;
      const lv = Math.round(lit * LEVELS);
      const x0 = c.x - hs, x1 = c.x + hs, z0 = c.z - hs, z1 = c.z + hs;

      project(x0, h, z1); const tAx = px, tAy = py;
      project(x1, h, z1); const tBx = px, tBy = py;
      project(x1, h, z0); const tCx = px, tCy = py;
      project(x0, h, z0); const tDx = px, tDy = py;
      top[i * 2] = (tAx + tCx) / 2;
      top[i * 2 + 1] = (tAy + tCy) / 2;

      if (c.glow > 0) {
        project(x1, 0, z1); const bBx = px, bBy = py;
        project(x1, 0, z0); const bCx = px, bCy = py;
        project(x0, 0, z0); const bDx = px, bDy = py;
        ctx.fillStyle = p.front[lv];
        ctx.beginPath(); ctx.moveTo(tDx, tDy); ctx.lineTo(tCx, tCy); ctx.lineTo(bCx, bCy); ctx.lineTo(bDx, bDy); ctx.closePath(); ctx.fill();
        ctx.fillStyle = p.side[lv];
        ctx.beginPath(); ctx.moveTo(tCx, tCy); ctx.lineTo(tBx, tBy); ctx.lineTo(bBx, bBy); ctx.lineTo(bCx, bCy); ctx.closePath(); ctx.fill();
      }

      ctx.beginPath(); ctx.moveTo(tAx, tAy); ctx.lineTo(tBx, tBy); ctx.lineTo(tCx, tCy); ctx.lineTo(tDx, tDy); ctx.closePath();
      if (c.glow > 0) {
        ctx.fillStyle = p.top[lv];
        ctx.fill();
        ctx.strokeStyle = p.edge[lv];
      } else {
        ctx.strokeStyle = `hsl(${p.bright} / ${(0.1 + boost * 0.3).toFixed(3)})`;
      }
      ctx.lineWidth = i === hovered ? 2 * dpr : dpr * 0.75;
      if (i === hovered) ctx.strokeStyle = `hsl(${p.ink} / 0.95)`;
      ctx.stroke();

      if (c.month) {
        project(c.x, 0, -hz - 0.9);
        ctx.fillStyle = `hsl(${p.ink} / 0.5)`;
        ctx.font = `${Math.round(Math.max(9, Math.min(11, unit / dpr * 0.62)) * dpr)}px "DM Mono", ui-monospace, monospace`;
        ctx.textAlign = "center";
        ctx.fillText(c.month.toUpperCase(), px, py + 4 * dpr);
      }
    }

    /* Light: brighter days throw more of it. */
    ctx.globalCompositeOperation = "lighter";
    const sprite = p.glow;
    for (let i = 0; i < cubes.length; i++) {
      const c = cubes[i];
      if (c.glow <= 0) continue;
      const ds = c.col - sweep;
      const lit = Math.min(1, c.glow * (still ? 1 : 0.88 + 0.12 * Math.sin(now * 0.0013 + c.phase)) + Math.exp(-(ds * ds) / 7) * 0.3);
      const r = unit * (0.8 + 2.3 * lit * lit);
      ctx.globalAlpha = Math.min(1, 0.05 + 0.42 * lit * lit * lit);
      ctx.drawImage(sprite, top[i * 2] - r, top[i * 2 + 1] - r, r * 2, r * 2);
    }
    ctx.globalAlpha = 1;

    /* Today: a slow ring so the newest work is easy to find. */
    if (today >= 0 && feed) {
      const c = cubes[today];
      const h = c.glow > 0 ? 0.14 + c.glow * (MAX_H - 0.14) : 0.05;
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
      for (const x of [-hx, hx]) for (const z of [-5.4, 4.1]) for (const y of [0, MAX_H]) {
        const xr = x * cy + z * sy, zr = -x * sy + z * cy;
        const yr = y * cp - zr * sp, zc = y * sp + zr * cp;
        const s = CAM / (CAM + zc);
        x0 = Math.min(x0, xr * s); x1 = Math.max(x1, xr * s);
        y0 = Math.min(y0, -yr * s); y1 = Math.max(y1, -yr * s);
      }
      const padX = 18 * dpr, padTop = 14 * dpr, padBottom = 34 * dpr;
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
  }, [board.cols, draw]);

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
      yaw.current.to = Math.min(YAW_MAX, Math.max(YAW_MIN, BASE_YAW + (0.5 - nx) * 0.3));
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
            <i style={{ opacity: 0.18 }} />
            <i style={{ opacity: 0.4 }} />
            <i style={{ opacity: 0.62 }} />
            <i style={{ opacity: 0.82 }} />
            <i className="is-max" />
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

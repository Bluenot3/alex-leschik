import { useEffect, useId, useRef, useState } from "react";
import { prefersReducedMotion, subscribeTick } from "@/hooks/useRafTicker";
import {
  INDUCTEE_CREDENTIALS,
  INDUCTEE_CTA,
  INDUCTEE_LABEL,
  INDUCTEE_MICRO,
  INDUCTEE_ROLE,
  INDUCTEE_TITLE,
  INDUCTEE_URL,
} from "@/lib/inductee";
import {
  buildField,
  fitPlate,
  frameCost,
  FONT_STACK,
  type Field,
  type Plate,
  type TextMeasure,
} from "@/components/inductee/field";
import {
  createGLRenderer,
  createStillRenderer,
  STILL,
  type HoloRenderer,
  type Stage,
} from "@/components/inductee/renderer";
import { createReel, type Reel } from "@/components/inductee/reel";
import { getParticleTemplate } from "@/components/interactive-name/particleLayout";
import "@/inductee.css";

/**
 * 50 Under 50 — the inductee hologram.
 *
 * An engraved holographic plate ("50 UNDER 50 / INDUCTEE") projected from a
 * small platinum seal into the open band of the hero, between the particle
 * name and the headline. When the light lands, a HUD frame locks on around
 * the plate and a one-line reel beneath it starts decoding through the
 * inductee's other credentials. Plate, frame and reel are decorative and sit
 * under the page's content; the seal is the one interactive part and links to
 * the honor (hovering or focusing it turns the reel into its label).
 *
 * Placement is measured from the hero's own boxes, so the plate only ever
 * takes space nothing else uses, and stays away when there is none. The
 * wrapper makes no stacking context: the plate paints at z 1 just under the
 * page, the seal at z 3 above the fixed name layer so it stays clickable
 * while the name hands over to the headline.
 */

type Mode = "gl" | "still" | "text";
type Phase = "waiting" | "projecting" | "live";

interface Layout {
  plate: Plate;
  /** Plate box, in the shell's coordinates. */
  x: number;
  y: number;
  /** Plate's top-left in document coordinates. */
  docX: number;
  docY: number;
  /** Canvas margin around the plate: room for the flight, glints and sway. */
  bleed: number;
  /** The widest the reel's line may run, from the type's left edge, keeping the frame on screen. */
  reelMax: number;
  /** Plate's left edge in the viewport, and the viewport's width. */
  viewL: number;
  vw: number;
  dpr: number;
  density: number;
  maxParticles: number;
  /** Changes only when the engraving itself must be rebuilt. */
  key: string;
}

const PHONE = 600;
/** Characters in the longest short setting of a reel line (credentials and the call to action). */
const LONGEST_SHORT = Math.max(
  ...[...INDUCTEE_CREDENTIALS, INDUCTEE_CTA].map((line) => Array.from(line.short).length),
);
/** Narrowest headline column the cube can stand beside; nearer than this, it sits under the column. */
const MIN_COLUMN = 220;
/** Seconds for the light to stream out of the seal and settle into the type. */
const INTRO = 2.4;

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const smoothstep = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

function makeContext(w: number, h: number) {
  try {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    return c.getContext("2d", { willReadFrequently: true });
  } catch {
    return null;
  }
}

/** Ink metrics from the browser's own text shaping. */
function createMeasure(): TextMeasure | null {
  const ctx = makeContext(8, 8);
  if (!ctx) return null;
  return (text, px) => {
    ctx.font = `400 ${px}px ${FONT_STACK}`;
    const m = ctx.measureText(text);
    const left = Number.isFinite(m.actualBoundingBoxLeft) ? m.actualBoundingBoxLeft : 0;
    const right = Number.isFinite(m.actualBoundingBoxRight) ? m.actualBoundingBoxRight : m.width;
    const ascent = Number.isFinite(m.actualBoundingBoxAscent) ? m.actualBoundingBoxAscent : px * 0.7;
    return { width: left + right, ascent, left };
  };
}

/** Wait for the display face and the reel's mono (bounded, so a slow font never holds the plate back). */
function fontsReady(): Promise<void> {
  const fonts = typeof document !== "undefined" ? document.fonts : undefined;
  if (!fonts?.load) return Promise.resolve();
  const settle = (p: Promise<unknown>) =>
    p.then(
      () => undefined,
      () => undefined,
    );
  return Promise.race([
    Promise.all([settle(fonts.load(`400 100px "Bebas Neue"`, INDUCTEE_TITLE)), settle(fonts.load(`400 10px "DM Mono"`))]).then(
      () => undefined,
    ),
    new Promise<void>((resolve) => window.setTimeout(resolve, 5000)),
  ]);
}

/**
 * Where the name's lettering ends, in shell px (null when unknown). The name
 * sizes its letters to its box's width, so on a tablet the box keeps a band of
 * air under them; read from the name's own layout function (the very call it
 * makes, so a cache hit), never from pixels.
 */
function nameInkBottom(name: HTMLElement, nameBottom: number): number | null {
  try {
    const box = name.querySelector("canvas")?.parentElement ?? name;
    const w = box.offsetWidth;
    const h = box.offsetHeight;
    if (w < 4 || h < 4) return null;
    const t = getParticleTemplate(0, w, h);
    if (t.count === 0) return null;
    let low = 0;
    for (let i = 0; i < t.count; i++) if (t.homeY[i] > low) low = t.homeY[i];
    return nameBottom - h + low + t.pointSize;
  } catch {
    return null;
  }
}

/**
 * Where the hero cube would meet the plate, in viewport px: its left edge
 * where it stands beside the headline column (the plate then keeps to its
 * left), or its top edge where it sits under the column (phones, where it
 * peeks out above the copy; the plate then keeps above it). Null where it
 * can't reach the plate. The cube is fixed and the plate scrolls straight up
 * past it, so keeping clear of it at the top of the page keeps them apart at
 * every scroll position.
 */
function cubeLimit(vw: number, columnLeft: number, plateDocBottom: number): { left?: number; top?: number } | null {
  const scene = document.querySelector<HTMLElement>(".cube-scene");
  const cube = scene?.querySelector<HTMLElement>(".cube");
  if (scene && cube) {
    const atHome =
      !scene.classList.contains("cube-scene--shifted") &&
      !scene.classList.contains("cube-scene--retired") &&
      (scene.getAnimations?.().length ?? 0) === 0;
    if (atHome) {
      // In the hero the cube is near face-on and its perspective overhangs
      // its box by ~11% a side; allow 14%.
      const c = cube.getBoundingClientRect();
      if (c.width > 0 && c.height > 0) {
        const left = c.left - c.width * 0.14;
        const top = c.top - c.height * 0.14;
        if (left < columnLeft + MIN_COLUMN) return { top };
        return top < plateDocBottom ? { left } : null;
      }
    }
  }
  // The cube is mid-transition, not mounted yet, or the page opened scrolled
  // down: at home, its left never falls left of ~46% of a wide screen.
  return vw > PHONE ? { left: vw * 0.46 } : null;
}

function readLayout(shell: HTMLElement, current?: Plate): Layout | null {
  // A fresh context per layout: a long-lived one can keep resolving the
  // fallback face after the web font arrives.
  const measure = createMeasure();
  if (!measure) return null;
  const name = document.querySelector<HTMLElement>(".interactive-name-container--hero");
  const content = document.querySelector<HTMLElement>(".hero-poster__content");
  if (!name || !content) return null;

  const vw = document.documentElement.clientWidth || window.innerWidth;
  const phone = vw <= PHONE;
  const shellBox = shell.getBoundingClientRect();
  const shellTop = shellBox.top + window.scrollY;
  const box = content.getBoundingClientRect();
  if (box.width <= 0) return null;

  // The name layer is fixed to the top of the viewport; its untransformed box
  // is where the name stands while the page is at the top.
  const layer = name.offsetParent as HTMLElement | null;
  const nameBottom = (layer?.offsetTop ?? 0) + name.offsetTop + name.offsetHeight - shellTop;

  // Content starts at its own box, or at its backing panel where that panel
  // is opaque (phones); the desktop scrim fades out well before its edge.
  const contentTop = box.top - shellBox.top;
  let keepOut = contentTop;
  const scrim = getComputedStyle(content, "::before");
  if (scrim.backgroundImage === "none") {
    const t = parseFloat(scrim.top);
    if (Number.isFinite(t) && t < 0) keepOut = contentTop + t;
  }

  const gutter = phone ? 6 : 16;
  // The frame's brackets may stand in the gutter, a pixel shy of its far side.
  const inset = gutter - 1;
  // Tablets (too narrow for the desktop's wide band, too wide to be phones)
  // start under the name's lettering rather than its box, with air to spare
  // for the letters' drift; elsewhere the box's own foot is the start.
  const tablet = !phone && vw <= 1000;
  const ink = tablet ? nameInkBottom(name, nameBottom) : null;
  const top = (ink === null ? nameBottom : Math.min(nameBottom, ink + 14)) + gutter;
  let bottom = keepOut - gutter;
  // Align with the headline column, clear of the fixed section dots where they
  // share its edge (narrow tablets).
  let left = box.left;
  const dots = document.querySelector<HTMLElement>(".scene-dot")?.parentElement;
  if (dots) {
    const d = dots.getBoundingClientRect();
    if (d.width > 0 && d.height > 0) left = Math.max(left, d.right + 14);
  }
  const x = Math.round(left - shellBox.left);
  let right = Math.min(box.right - shellBox.left, vw - shellBox.left - gutter);
  // Where the cube sits under the column, its top edge closes the band (with
  // a little extra air: the edge is dark and the frame's brackets sit low).
  const under = cubeLimit(vw, left, bottom + shellTop);
  if (under?.top !== undefined) bottom = Math.min(bottom, under.top - shellBox.top - gutter - 3);

  const bleedFor = (title: number) => Math.min(Math.round(clamp(title * 0.3, 14, 30)), x);
  const roomy = vw > 1000;
  // Phones need the whole band for the plate and its reel; tablets get air.
  const band = bottom - top;
  const availH = band * (roomy || phone ? 1 : 0.8);
  // Sit high in the band: the name's letters end above its box, while the
  // headline block starts right at the band's foot.
  const yFor = (p: Plate) => {
    const f = frameCost(p, inset);
    return Math.round(top + f + (band - p.height - f * 2) * (roomy ? 0.3 : 0.1));
  };
  const fit = (r: number, max: number) => {
    const p = fitPlate(r - x, availH, measure, max, inset);
    if (!p) return null;
    // Keep the canvas bleed on screen: never widen the page.
    const maxW = vw - shellBox.left - x - bleedFor(p.title) - 2;
    return p.width > maxW ? fitPlate(maxW, availH, measure, p.title, inset) : p;
  };

  let plate = fit(right, phone ? 76 : 104);
  if (!plate) return null;
  // Hysteresis: a nudge of a pixel or two (a mobile URL bar, a late reflow)
  // keeps the engraving already on show, unless the type itself changed (a
  // web font arriving late re-sets every width).
  const roomFor = (p: Plate) =>
    p.width + frameCost(p, inset) <= right - x &&
    p.width <= vw - shellBox.left - x - bleedFor(p.title) - 2 &&
    p.height + frameCost(p, inset) * 2 <= availH + 2;
  const sameType = current && Math.abs(current.titleWidth / current.title - plate.titleWidth / plate.title) < 0.01;
  if (current && sameType && Math.abs(plate.title - current.title) <= 2 && roomFor(current)) plate = current;
  // Then make room for the cube, if it stands beside the column and the
  // plate's path up the page crosses it.
  const beside =
    under?.top !== undefined ? null : cubeLimit(vw, left, yFor(plate) + plate.height + plate.frame + shellTop);
  if (beside?.left !== undefined && x + plate.width + plate.frame > beside.left - shellBox.left - gutter) {
    right = Math.min(right, beside.left - shellBox.left - gutter);
    plate = fit(right, plate.title);
    if (!plate) return null;
  }

  const coarse = window.matchMedia?.("(pointer: coarse)").matches === true;
  const density = phone || coarse ? 0.75 : 1;
  const maxParticles = phone ? 12000 : 26000;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const y = yFor(plate);
  return {
    plate,
    x,
    y,
    docX: x + shellBox.left + window.scrollX,
    docY: y + shellTop,
    bleed: bleedFor(plate.title),
    reelMax: right + inset - plate.frame - x - plate.seal - plate.gap,
    viewL: shellBox.left + x,
    vw,
    dpr,
    density,
    maxParticles,
    key: `${plate.title}|${plate.titleWidth.toFixed(2)}|${density}|${maxParticles}`,
  };
}

export default function InducteeHologram() {
  const rootRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const sealRef = useRef<HTMLAnchorElement>(null);
  const reelRef = useRef<Reel | null>(null);
  const boostRef = useRef({ target: 0, scan: false });
  const [mode, setMode] = useState<Mode | null>(null);
  const [phase, setPhase] = useState<Phase>("waiting");
  const ringId = `inductee-ring-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;

  useEffect(() => {
    const root = rootRef.current;
    const host = stageRef.current;
    if (!root || !host) return;
    const shell = (root.offsetParent as HTMLElement | null) ?? root.parentElement ?? document.body;

    const reduced = prefersReducedMotion();
    const staticPage = new URLSearchParams(window.location.search).get("foil") === "off";

    let disposed = false;
    let renderer: HoloRenderer | null = null;
    let canvas: HTMLCanvasElement | null = null;
    let field: Field | null = null;
    let layout: Layout | null = null;
    let stage: Stage | null = null;
    let kind: Mode | null = null;
    let lost = false;
    let visible = false;
    let unsubscribe: (() => void) | null = null;

    /* ── Reel ─────────────────────────────────────────── */

    const part = (sel: string) => root.querySelector<HTMLElement>(sel);
    const done = part(".inductee__done");
    const noise = part(".inductee__noise");
    const rest = part(".inductee__rest");
    const measurer = part(".inductee__measure");
    /** How far the plate is formed by scroll alone (1 at the top of the page). */
    const scrollPower = () =>
      layout ? 1 - smoothstep(layout.docY * 0.3, layout.docY * 0.95, window.scrollY) : 1;
    const reel =
      done && noise && rest
        ? createReel(
            { root, done, noise, rest, ticks: Array.from(root.querySelectorAll<HTMLElement>(".inductee__ticks i")) },
            {
              lines: INDUCTEE_CREDENTIALS,
              cta: INDUCTEE_CTA,
              motion: !reduced,
              canAdvance: () => visible && !document.hidden && (kind !== "gl" || scrollPower() > 0.6),
            },
          )
        : null;
    reelRef.current = reel;

    /* ── Renderer ─────────────────────────────────────── */

    const freshCanvas = () => {
      canvas?.remove();
      const c = document.createElement("canvas");
      c.className = "inductee__canvas";
      c.setAttribute("aria-hidden", "true");
      host.appendChild(c);
      canvas = c;
      return c;
    };

    const onLost = (e: Event) => {
      e.preventDefault();
      lost = true;
      park();
    };
    const onRestored = () => {
      if (disposed) return;
      if (renderer?.restore()) {
        lost = false;
        if (field) renderer.setField(field);
        if (stage) renderer.setStage(stage);
        wake();
      } else {
        switchToStill();
      }
    };

    const switchToStill = () => {
      canvas?.removeEventListener("webglcontextlost", onLost);
      canvas?.removeEventListener("webglcontextrestored", onRestored);
      renderer?.dispose();
      renderer = createStillRenderer(freshCanvas());
      lost = false;
      park();
      setKind(renderer ? "still" : "text");
      if (renderer && field && stage) {
        renderer.setField(field);
        renderer.setStage(stage);
        renderer.render(STILL);
      }
      settleStatic();
    };

    const setKind = (k: Mode) => {
      kind = k;
      setMode(k);
      if (k !== "gl") setPhase("live");
    };

    const createRenderer = () => {
      if (!reduced && !staticPage) {
        const c = freshCanvas();
        renderer = createGLRenderer(c);
        if (renderer) {
          c.addEventListener("webglcontextlost", onLost);
          c.addEventListener("webglcontextrestored", onRestored);
          setKind("gl");
          return;
        }
      }
      renderer = createStillRenderer(freshCanvas());
      setKind(renderer ? "still" : "text");
    };

    /** Without the live projection, the frame and the reel are simply there. */
    const settleStatic = () => {
      if (kind === "gl") return;
      root.style.removeProperty("--ind-form");
      root.setAttribute("data-lock", "");
      reel?.start();
    };

    /* ── Layout ───────────────────────────────────────── */

    const place = (l: Layout) => {
      const p = l.plate;
      const s = root.style;
      s.setProperty("--ind-x", `${l.x}px`);
      s.setProperty("--ind-y", `${l.y}px`);
      s.setProperty("--ind-w", `${p.width}px`);
      s.setProperty("--ind-h", `${p.height}px`);
      s.setProperty("--ind-bleed", `${l.bleed}px`);
      s.setProperty("--ind-seal", `${p.seal}px`);
      s.setProperty("--ind-seal-y", `${Math.round((p.block - p.seal) / 2)}px`);
      s.setProperty("--ind-gap", `${p.gap}px`);
      s.setProperty("--ind-title", `${p.title}px`);
      s.setProperty("--ind-role", `${p.role}px`);
      s.setProperty("--ind-type-w", `${p.titleWidth}px`);
      s.setProperty("--ind-block", `${p.block}px`);
      s.setProperty("--ind-reel", `${p.reel}px`);
      s.setProperty("--ind-reel-top", `${p.reelTop}px`);
      s.setProperty("--ind-reel-h", `${p.reelHeight}px`);
      s.setProperty("--ind-frame", `${p.frame}px`);
      s.setProperty("--ind-arm", `${p.arm}px`);
    };

    /**
     * Give the reel its measure once its type is set: the title's width, or
     * where even the short settings need more (narrow phones), as much more
     * as they need and the screen allows. The frame widens to take it in.
     */
    const placeReel = (l: Layout) => {
      const p = l.plate;
      const charW = measurer ? measurer.getBoundingClientRect().width / 10 : 0;
      let reelW = p.titleWidth;
      if (charW > 0) {
        const need = (LONGEST_SHORT + 0.5) * charW;
        if (need > reelW) reelW = Math.max(reelW, Math.min(need, l.reelMax));
      }
      const frameW = Math.max(p.width, p.seal + p.gap + reelW);
      const s = root.style;
      s.setProperty("--ind-reel-w", `${reelW}px`);
      s.setProperty("--ind-frame-w", `${frameW}px`);
      // The lock-on flies in from the margins, only as far as the viewport has room.
      s.setProperty("--ind-room-l", `${Math.max(0, Math.round(l.viewL - p.frame))}px`);
      s.setProperty("--ind-room-r", `${Math.max(0, Math.round(l.vw - l.viewL - frameW - p.frame))}px`);
      if (reel && charW > 0) reel.setMetrics(charW, reelW, p.titleWidth);
    };

    const relayout = () => {
      if (disposed) return;
      const next = readLayout(shell, layout?.plate);
      if (!next) {
        layout = null;
        park();
        root.removeAttribute("data-ready");
        return;
      }
      place(next);
      root.setAttribute("data-ready", "");
      placeReel(next);
      if (!renderer && kind !== "text") createRenderer();
      if (!layout || layout.key !== next.key) {
        const had = field !== null;
        field = buildField(next.plate, { density: next.density, maxParticles: next.maxParticles }, makeContext);
        if (!field) {
          renderer?.dispose();
          renderer = null;
          canvas?.remove();
          canvas = null;
          setKind("text");
        } else {
          renderer?.setField(field);
          // A new engraving on a plate already on show projects in afresh.
          if (had && kind === "gl" && st.intro >= INTRO) {
            st.intro = 0;
            unlock();
            setPhase("projecting");
          }
        }
      }
      layout = next;
      const p = next.plate;
      stage = {
        width: p.width + next.bleed * 2,
        height: p.height + next.bleed * 2,
        dpr: next.dpr,
        pivotX: next.bleed + p.seal + p.gap + p.titleWidth / 2,
        pivotY: next.bleed + p.block / 2,
        sealX: next.bleed + p.seal / 2,
        sealY: next.bleed + p.block / 2,
        textW: p.titleWidth,
        textH: p.block,
      };
      if (renderer && field) {
        renderer.setStage(stage);
        if (renderer.kind === "canvas2d") renderer.render(STILL);
      }
      settleStatic();
      wake();
    };

    /* ── Motion ───────────────────────────────────────── */

    let seed = 0x1e5;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    const st = {
      time: 0,
      intro: -1, // seconds since the projection began; <0 while waiting
      goAt: 0,
      nextCheck: 0,
      power: 1,
      yaw: STILL.yaw,
      pitch: STILL.pitch,
      sheen: STILL.sheen,
      px: -1e4,
      py: -1e4,
      push: 0,
      mouseX: 0,
      mouseY: 0,
      mouseOn: false,
      mouseAt: -1e9,
      scan: -1,
      nextScan: 3.6,
      glitch: -1,
      nextGlitch: 9 + Math.random() * 6,
      g0: 0,
      g1: 0,
      gx: 0,
      boost: 0,
      locked: false,
      lockAt: 0,
      turn: "",
      form: "",
      cleared: false,
    };

    /** Release the frame, so it locks on afresh when the plate next forms. */
    function unlock() {
      st.locked = false;
      root.removeAttribute("data-lock");
    }

    /* The page has finished arriving: loaded, and the first-visit boot is over
       (or a stalled resource has kept "load" waiting for too long). */
    const arrived = () =>
      (document.readyState === "complete" || st.time > 8) && !document.querySelector(".boot-seq");

    const tick = (now: number, deltaMs: number) => {
      if (!renderer || renderer.kind !== "webgl2" || !field || !stage || !layout || lost) return;
      const dt = Math.min(deltaMs, 100) / 1000;
      st.time += dt;

      if (st.intro < 0) {
        if (st.goAt === 0 && now >= st.nextCheck) {
          st.nextCheck = now + 200;
          if (arrived()) {
            st.goAt = now + 450;
            relayout(); // the cube and late fonts have settled by now
            if (!layout || !field || !stage) return;
          }
        }
        if (st.goAt > 0 && now >= st.goAt) {
          st.intro = 0;
          setPhase("projecting");
        }
      } else if (st.intro < INTRO) {
        st.intro += dt;
        if (st.intro >= INTRO) setPhase("live");
      }
      const intro = st.intro < 0 ? 0 : Math.min(1, st.intro / INTRO);

      /* Scrolling away draws the light back into the seal; it re-projects on
         the way back up. */
      st.power += (scrollPower() - st.power) * (1 - Math.exp(-dt * 10));
      const form = intro * st.power;
      const formVar = form.toFixed(2);
      if (formVar !== st.form) {
        st.form = formVar;
        root.style.setProperty("--ind-form", formVar);
      }

      /* The HUD frame locks on as the last of the light lands, and again
         whenever the plate re-forms after scrolling away; the reel starts
         reading once it has. */
      if (!st.locked && st.intro >= INTRO - 0.45 && st.power > 0.9) {
        st.locked = true;
        st.lockAt = st.time;
        root.setAttribute("data-lock", "");
      } else if (st.locked && st.power < 0.35) {
        unlock();
      }
      if (st.locked && st.time - st.lockAt > 0.75) reel?.start();

      const boost = boostRef.current;
      if (boost.scan) {
        boost.scan = false;
        if (st.scan < 0 && intro >= 1) st.scan = 0;
      }
      st.boost += (boost.target - st.boost) * (1 - Math.exp(-dt * 8));

      if (form < 0.001) {
        if (!st.cleared) {
          renderer.clear();
          st.cleared = true;
        }
        return;
      }
      st.cleared = false;

      /* View: the pointer turns the plate (and its fringes); left alone, it
         sways on its own. */
      const vw = window.innerWidth || 1;
      const vh = window.innerHeight || 1;
      const idle = !st.mouseOn || st.time - st.mouseAt > 6;
      let yaw: number;
      let pitch: number;
      let sheen: number;
      if (idle) {
        yaw = -0.07 + Math.sin(st.time * 0.23) * 0.095;
        pitch = 0.025 + Math.sin(st.time * 0.17 + 1.3) * 0.035;
        sheen = -0.15 + Math.sin(st.time * 0.11) * 0.62;
      } else {
        const nx = st.mouseX / vw - 0.5;
        const ny = st.mouseY / vh - 0.5;
        yaw = -0.07 + nx * 0.32;
        pitch = 0.025 - ny * 0.14;
        sheen = -0.15 + nx * 1.2;
      }
      const k = 1 - Math.exp(-dt * 3.2);
      st.yaw += (yaw - st.yaw) * k;
      st.pitch += (pitch - st.pitch) * k;
      st.sheen += (sheen - st.sheen) * k;

      /* Light bends away from the cursor when it comes near the type. */
      let pushTarget = 0;
      if (st.mouseOn) {
        const x = st.mouseX - (layout.docX - layout.bleed - window.scrollX);
        const y = st.mouseY - (layout.docY - layout.bleed - window.scrollY);
        if (x > -40 && y > -40 && x < stage.width + 40 && y < stage.height + 40) {
          pushTarget = 1;
          st.px = x;
          st.py = y;
        }
      }
      st.push += (pushTarget - st.push) * (1 - Math.exp(-dt * 6));

      /* A scan runs down the plate every so often. */
      let scan = 0;
      let scanAmp = 0;
      if (st.scan < 0 && intro >= 1 && st.time >= st.nextScan) st.scan = 0;
      if (st.scan >= 0) {
        st.scan += dt / 1.3;
        if (st.scan >= 1) {
          st.scan = -1;
          st.nextScan = st.time + 7 + rand() * 5;
        } else {
          scan = -0.15 + st.scan * 1.3;
          scanAmp = Math.sin(Math.PI * st.scan);
        }
      }

      /* Rarely, a slice of the type slips and snaps back — the site's glitch —
         and the projector stutters with it. */
      let gx = 0;
      let flicker = 1;
      if (st.glitch < 0 && intro >= 1 && form > 0.98 && st.time >= st.nextGlitch) {
        st.glitch = 0;
        st.g0 = rand() * 0.72;
        st.g1 = st.g0 + 0.08 + rand() * 0.16;
        st.gx = (rand() < 0.5 ? -1 : 1) * (1.5 + rand() * 3) * (layout.plate.title / 80);
      }
      if (st.glitch >= 0) {
        st.glitch += dt;
        if (st.glitch > 0.16) {
          st.glitch = -1;
          st.nextGlitch = st.time + 10 + rand() * 8;
        } else {
          gx = st.glitch < 0.07 ? st.gx : st.glitch < 0.1 ? 0 : -st.gx * 0.45;
          flicker = 0.8 + rand() * 0.2;
        }
      }

      /* The seal's metal turns with the plate. */
      const turn = `${((st.time * 9 + st.yaw * 380) % 360).toFixed(1)}deg`;
      if (turn !== st.turn) {
        st.turn = turn;
        root.style.setProperty("--ind-turn", turn);
      }

      renderer.render({
        time: st.time,
        yaw: st.yaw,
        pitch: st.pitch,
        form,
        pointerX: st.px,
        pointerY: st.py,
        pointer: st.push,
        scan,
        scanAmp,
        glitchY0: st.g0,
        glitchY1: st.g1,
        glitchX: gx,
        boost: st.boost,
        sheen: st.sheen,
        motes: 1,
        pulse: reel?.pulse() ?? -1,
        flicker,
      });
    };

    function wake() {
      if (unsubscribe || disposed || lost || !visible || !layout || kind !== "gl") return;
      unsubscribe = subscribeTick(tick);
    }
    function park() {
      unsubscribe?.();
      unsubscribe = null;
    }

    const onPointer = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      st.mouseX = e.clientX;
      st.mouseY = e.clientY;
      st.mouseOn = true;
      st.mouseAt = st.time;
    };
    const onPointerOut = (e: PointerEvent) => {
      if (!e.relatedTarget) st.mouseOn = false;
    };

    /* ── Wiring ───────────────────────────────────────── */

    const io =
      typeof IntersectionObserver !== "undefined"
        ? new IntersectionObserver(
            (entries) => {
              visible = entries.some((e) => e.isIntersecting);
              if (visible) wake();
              else park();
            },
            { rootMargin: "120px 0px" },
          )
        : null;
    if (io) io.observe(host);
    else visible = true;

    let resizeTimer = 0;
    const onResize = () => {
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(relayout, 160);
    };

    fontsReady().then(() => {
      if (disposed) return;
      relayout();
      window.addEventListener("resize", onResize);
      window.addEventListener("pointermove", onPointer, { passive: true });
      document.documentElement.addEventListener("pointerout", onPointerOut, { passive: true });
      // Late font swaps and image decodes can nudge the hero; settle once more.
      if (document.readyState !== "complete") window.addEventListener("load", onResize, { once: true });
      document.fonts?.ready.then(onResize, () => {});
      document.fonts?.addEventListener?.("loadingdone", onResize);
    });

    return () => {
      disposed = true;
      park();
      reel?.dispose();
      reelRef.current = null;
      io?.disconnect();
      window.clearTimeout(resizeTimer);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("load", onResize);
      document.fonts?.removeEventListener?.("loadingdone", onResize);
      window.removeEventListener("pointermove", onPointer);
      document.documentElement.removeEventListener("pointerout", onPointerOut);
      canvas?.removeEventListener("webglcontextlost", onLost);
      canvas?.removeEventListener("webglcontextrestored", onRestored);
      renderer?.dispose();
      canvas?.remove();
    };
  }, []);

  /* Hovering or focusing the seal brightens the plate, sends a scan through
     it, and turns the reel into the link's label. */
  const engage = () => {
    boostRef.current.target = 1;
    boostRef.current.scan = true;
    reelRef.current?.setCta(true);
  };
  const release = () => {
    boostRef.current.target = 0;
    reelRef.current?.setCta(false);
  };
  const onActivate = () => {
    const seal = sealRef.current;
    if (!seal) return;
    seal.removeAttribute("data-calling");
    void seal.offsetWidth; // restart the pulse
    seal.setAttribute("data-calling", "");
    window.setTimeout(() => seal.removeAttribute("data-calling"), 900);
  };

  return (
    <div ref={rootRef} className="inductee" data-mode={mode ?? undefined} data-phase={phase}>
      <div ref={stageRef} className="inductee__stage" aria-hidden="true" />

      {mode === "text" && (
        <span className="inductee__text" aria-hidden="true">
          <span className="inductee__text-title">{INDUCTEE_TITLE}</span>
          <span className="inductee__text-role">
            {INDUCTEE_ROLE.split("").map((ch, i) => (
              <span key={i}>{ch}</span>
            ))}
          </span>
        </span>
      )}

      <span className="inductee__frame" aria-hidden="true">
        <i />
        <i />
        <i />
        <i />
      </span>

      <span className="inductee__reel" aria-hidden="true">
        <span className="inductee__ticks">
          {INDUCTEE_CREDENTIALS.map((line) => (
            <i key={line.full} />
          ))}
        </span>
        <span className="inductee__line">
          <span className="inductee__done" />
          <span className="inductee__noise" />
          <span className="inductee__rest" />
        </span>
        <span className="inductee__measure">MMMMMMMMMM</span>
      </span>

      <a
        ref={sealRef}
        className="inductee__seal"
        href={INDUCTEE_URL}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={INDUCTEE_LABEL}
        onPointerEnter={engage}
        onPointerLeave={release}
        onFocus={engage}
        onBlur={release}
        onClick={onActivate}
      >
        <span className="inductee__foil" aria-hidden="true" />
        <svg className="inductee__micro" viewBox="0 0 100 100" aria-hidden="true" focusable="false">
          <defs>
            <path id={ringId} d="M50 50 m-40.5 0 a40.5 40.5 0 1 1 81 0 a40.5 40.5 0 1 1 -81 0" />
          </defs>
          <circle cx="50" cy="50" r="47" />
          <circle cx="50" cy="50" r="33.5" />
          <text>
            <textPath href={`#${ringId}`} textLength="252" lengthAdjust="spacing">
              {INDUCTEE_MICRO.repeat(2)}
            </textPath>
          </text>
        </svg>
        <span className="inductee__numeral" aria-hidden="true">
          50
        </span>
        <span className="inductee__ping" aria-hidden="true" />
      </a>
    </div>
  );
}

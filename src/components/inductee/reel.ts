import { subscribeTick } from "@/hooks/useRafTicker";
import type { InducteeLine } from "@/lib/inductee";

/**
 * The credential reel: one line of the page's mono under the plate that
 * decodes from one credential to the next. A short band of noise sweeps left
 * to right and the new line settles behind it, at the speed of the bead of
 * light the hologram runs along its rule (the shader's u_pulse), so the two
 * read as one event.
 *
 * It turns through the list twice and then rests on the first line; it holds
 * while the seal is hovered or focused (and reads the call to action instead),
 * and waits while it is off screen. With reduced motion it simply shows the
 * first line, and swaps to the call to action without animating.
 */

/** Seconds a credential stays on show. */
export const REEL_HOLD = 4.2;
/** Seconds for the sweep (and the bead on the rule) to cross the rule's length. */
export const REEL_SWEEP = 0.75;
/** Full turns through the list before the reel comes to rest. */
export const REEL_PASSES = 2;
/** Width of the noise band, in characters. */
const BAND = 5;

const NOISE = "ABCDEFGHJKLMNPQRSTUVWXYZ0123456789#%&*+=/<>";

/** Spaces and punctuation hold still while a line decodes, so its shape reads early. */
const holds = (ch: string) => !/[A-Za-z0-9]/.test(ch);

export interface DecodeFrame {
  /** The new line, settled. */
  done: string;
  /** The band of noise sweeping through. */
  noise: string;
  /** What is left of the old line, ahead of the band. */
  rest: string;
}

/**
 * One frame of a decode from `from` to `to`. `front` is the sweep's leading
 * edge in characters; the noise trails it by `band` characters, and everything
 * behind the noise has settled into the new line.
 */
export function decodeFrame(from: string, to: string, front: number, band: number, rand: () => number): DecodeFrame {
  const a = Array.from(from);
  const b = Array.from(to);
  const n = Math.max(a.length, b.length);
  const lead = Math.max(0, Math.min(n, Math.floor(front)));
  const settled = Math.max(0, Math.min(lead, Math.floor(front - band)));
  let noise = "";
  for (let i = settled; i < lead; i++) {
    const ch = b[i] ?? a[i] ?? " ";
    noise += holds(ch) ? ch : NOISE[Math.floor(rand() * NOISE.length) % NOISE.length];
  }
  return { done: b.slice(0, settled).join(""), noise, rest: a.slice(lead).join("") };
}

export interface ReelParts {
  /** Gets data-reel (started) and data-reel-cta while the call to action shows. */
  root: HTMLElement;
  done: HTMLElement;
  noise: HTMLElement;
  rest: HTMLElement;
  /** One per credential; the current one gets data-on. */
  ticks: HTMLElement[];
}

export interface ReelOptions {
  lines: readonly InducteeLine[];
  cta: InducteeLine;
  /** Animate the decode and turn through the list. */
  motion: boolean;
  /** Whether the reel may move on now: on screen, plate formed, tab visible. */
  canAdvance: () => boolean;
}

export interface Reel {
  /** Show the reel and decode its first line. Safe to call more than once. */
  start(): void;
  /** Swap to the call to action (seal hovered or focused) and back. */
  setCta(on: boolean): void;
  /**
   * New metrics after a layout, in px: one character's advance, the line's
   * measure, and the rule's length (the bead's run, which sets the sweep's pace).
   */
  setMetrics(charW: number, measure: number, rule: number): void;
  /** The pulse's position along the rule in rule lengths, or -1 when no decode is running. */
  pulse(): number;
  dispose(): void;
}

export function createReel(parts: ReelParts, options: ReelOptions): Reel {
  const { lines, cta: ctaLine, motion } = options;
  let charW = 7;
  let measure = 300;
  let rule = 300;
  let index = 0;
  let passes = 0;
  let resting = false;
  let cta = false;
  let started = false;
  let disposed = false;
  let from = "";
  let to = "";
  let sweep = -1; // px from the measure's left edge; < 0 when idle
  let timer = 0;
  let unsubscribe: (() => void) | null = null;
  let seed = 0x5eed;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  /** The longest setting of a line that fits the measure (with room for a wider fallback glyph). */
  const fit = (line: InducteeLine) => ((Array.from(line.full).length + 0.5) * charW <= measure ? line.full : line.short);
  const current = () => fit(cta ? ctaLine : lines[index]);

  const write = (done: string, noise = "", rest = "") => {
    if (parts.done.textContent !== done) parts.done.textContent = done;
    if (parts.noise.textContent !== noise) parts.noise.textContent = noise;
    if (parts.rest.textContent !== rest) parts.rest.textContent = rest;
  };

  const mark = () => {
    parts.ticks.forEach((t, i) => t.toggleAttribute("data-on", i === index));
    parts.root.toggleAttribute("data-reel-cta", cta);
  };

  const stopSweep = () => {
    unsubscribe?.();
    unsubscribe = null;
    sweep = -1;
  };

  const schedule = (seconds: number) => {
    window.clearTimeout(timer);
    timer = window.setTimeout(advance, seconds * 1000);
  };

  const step = (_now: number, deltaMs: number) => {
    const dt = Math.min(deltaMs, 100) / 1000;
    sweep += (dt * rule) / REEL_SWEEP;
    const front = sweep / Math.max(charW, 1);
    const f = decodeFrame(from, to, front, BAND, rand);
    write(f.done, f.noise, f.rest);
    const decoded = front - BAND >= Math.max(Array.from(from).length, Array.from(to).length);
    // The bead finishes its run along the rule even when the line is short.
    if (decoded && sweep >= rule * 1.12) {
      stopSweep();
      write(to);
      if (!cta && !resting && motion) schedule(REEL_HOLD);
    }
  };

  const show = (text: string) => {
    if (!motion) {
      stopSweep();
      from = to = text;
      write(text);
      return;
    }
    // `to` is the line on show, or the one arriving if a decode is cut short.
    from = to;
    to = text;
    if (from === to && sweep < 0) {
      write(to);
      return;
    }
    sweep = 0;
    if (!unsubscribe) unsubscribe = subscribeTick(step);
  };

  function advance() {
    timer = 0;
    if (disposed || cta || resting || !started) return;
    if (!options.canAdvance()) {
      schedule(1);
      return;
    }
    index = (index + 1) % lines.length;
    if (index === 0 && ++passes >= REEL_PASSES) resting = true;
    mark();
    show(current());
  }

  return {
    start() {
      if (started || disposed) return;
      started = true;
      parts.root.setAttribute("data-reel", "");
      mark();
      show(current());
    },
    setCta(on) {
      if (cta === on || disposed) return;
      cta = on;
      window.clearTimeout(timer);
      if (!started) return; // start() will open on whichever line is due
      mark();
      show(current());
    },
    setMetrics(w, m, r) {
      if (!(w > 0) || !(m > 0) || !(r > 0)) return;
      const changed = Math.abs(w - charW) > 0.01 || Math.abs(m - measure) > 0.5;
      charW = w;
      measure = m;
      rule = r;
      // A new measure may call for the other setting of the line on show.
      if (changed && started && sweep < 0) {
        to = from = current();
        write(to);
      }
    },
    pulse() {
      return sweep < 0 ? -1 : sweep / rule;
    },
    dispose() {
      disposed = true;
      window.clearTimeout(timer);
      stopSweep();
    },
  };
}

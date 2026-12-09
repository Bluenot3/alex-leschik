import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { INDUCTEE_CREDENTIALS, INDUCTEE_CTA } from "@/lib/inductee";

/* The shared clock, driven by hand. */
const ticks = new Set<(now: number, deltaMs: number) => void>();
vi.mock("@/hooks/useRafTicker", () => ({
  subscribeTick: (fn: (now: number, deltaMs: number) => void) => {
    ticks.add(fn);
    return () => ticks.delete(fn);
  },
  prefersReducedMotion: () => false,
}));

import { REEL_HOLD, REEL_PASSES, createReel, decodeFrame, type ReelParts } from "@/components/inductee/reel";

/** A repeatable stand-in for Math.random. */
const sequence = () => {
  let i = 0;
  return () => (i++ * 0.37) % 1;
};

describe("decodeFrame", () => {
  it("is the old line before the sweep and the new line after it", () => {
    expect(decodeFrame("OLD LINE", "NEW LINE!", 0, 5, sequence())).toEqual({ done: "", noise: "", rest: "OLD LINE" });
    expect(decodeFrame("OLD LINE", "NEW LINE!", 40, 5, sequence())).toEqual({ done: "NEW LINE!", noise: "", rest: "" });
  });

  it("sweeps a band of noise behind the front and holds spaces and punctuation still", () => {
    const f = decodeFrame("AAAA BBBB", "CCCC DDDD", 7, 5, sequence());
    expect(f.done).toBe("CC");
    expect(f.noise).toHaveLength(5);
    expect(f.noise[2]).toBe(" ");
    expect(f.noise.replace(/ /g, "")).toMatch(/^[A-Z0-9#%&*+=/<>]+$/);
    expect(f.rest).toBe("BB");
  });

  it("settles only forward: the new line grows behind the front, the old one is eaten ahead of it", () => {
    const from = "42 STATES · 12 COUNTRIES";
    const to = "TRT WORLD · RT NEWS";
    let settled = 0;
    let rest = Infinity;
    for (let front = 0; front <= 40; front += 0.5) {
      const f = decodeFrame(from, to, front, 5, sequence());
      expect(to.startsWith(f.done)).toBe(true);
      expect(from.endsWith(f.rest)).toBe(true);
      expect(f.done.length).toBeGreaterThanOrEqual(settled);
      expect(f.rest.length).toBeLessThanOrEqual(rest);
      settled = f.done.length;
      rest = f.rest.length;
    }
    expect(decodeFrame(from, to, 40, 5, sequence())).toEqual({ done: to, noise: "", rest: "" });
  });
});

describe("createReel", () => {
  let parts: ReelParts;
  let canAdvance: boolean;

  const build = (motion: boolean, measure = 420) => {
    const root = document.createElement("div");
    const [done, noise, rest] = ["span", "span", "span"].map((tag) => document.createElement(tag));
    const dots = INDUCTEE_CREDENTIALS.map(() => document.createElement("i"));
    parts = { root, done, noise, rest, ticks: dots };
    const reel = createReel(parts, { lines: INDUCTEE_CREDENTIALS, cta: INDUCTEE_CTA, motion, canAdvance: () => canAdvance });
    reel.setMetrics(6, measure, 300);
    return reel;
  };
  /** Run the ticker until the sweep in flight has landed. */
  const settle = () => {
    for (let i = 0; i < 400 && ticks.size > 0; i++) [...ticks].forEach((fn) => fn(i * 100, 100));
    expect(ticks.size).toBe(0);
  };
  const on = () => parts.ticks.findIndex((t) => t.hasAttribute("data-on"));
  const text = () => parts.done.textContent! + parts.noise.textContent! + parts.rest.textContent!;

  beforeEach(() => {
    vi.useFakeTimers();
    canAdvance = true;
    ticks.clear();
  });
  afterEach(() => vi.useRealTimers());

  it("shows the first credential at once, without animation, under reduced motion", () => {
    const reel = build(false);
    reel.start();
    expect(parts.root).toHaveAttribute("data-reel");
    expect(parts.done.textContent).toBe(INDUCTEE_CREDENTIALS[0].full);
    expect(on()).toBe(0);
    expect(ticks.size).toBe(0);
    vi.advanceTimersByTime(REEL_HOLD * 3000);
    expect(parts.done.textContent).toBe(INDUCTEE_CREDENTIALS[0].full);
    expect(reel.pulse()).toBe(-1);
  });

  it("decodes the first line in on the shared clock, running the pulse along the rule", () => {
    const reel = build(true);
    reel.start();
    expect(ticks.size).toBe(1);
    expect(reel.pulse()).toBeGreaterThanOrEqual(0);
    [...ticks][0](0, 100);
    expect(reel.pulse()).toBeGreaterThan(0);
    settle();
    expect(parts.done.textContent).toBe(INDUCTEE_CREDENTIALS[0].full);
    expect(parts.noise.textContent).toBe("");
    expect(reel.pulse()).toBe(-1);
  });

  it("turns through the credentials, then rests on the first", () => {
    const reel = build(true);
    reel.start();
    settle();
    const seen: number[] = [on()];
    for (let i = 0; i < INDUCTEE_CREDENTIALS.length * REEL_PASSES; i++) {
      vi.advanceTimersByTime(REEL_HOLD * 1000);
      settle();
      seen.push(on());
    }
    expect(seen.slice(0, INDUCTEE_CREDENTIALS.length)).toEqual(INDUCTEE_CREDENTIALS.map((_, i) => i));
    expect(seen[seen.length - 1]).toBe(0);
    expect(text()).toBe(INDUCTEE_CREDENTIALS[0].full);
    // Resting: nothing more is scheduled, and the clock is not held.
    expect(vi.getTimerCount()).toBe(0);
    expect(ticks.size).toBe(0);
  });

  it("waits while it may not advance, and sets the short line on a narrow measure", () => {
    canAdvance = false;
    const reel = build(true, 120);
    reel.start();
    settle();
    expect(parts.done.textContent).toBe(INDUCTEE_CREDENTIALS[0].short);
    vi.advanceTimersByTime(REEL_HOLD * 1000 * 3);
    expect(on()).toBe(0);
    canAdvance = true;
    vi.advanceTimersByTime(1000);
    settle();
    expect(on()).toBe(1);
  });

  it("reads the call to action while the seal is held, then picks up where it was", () => {
    const reel = build(true);
    reel.start();
    settle();
    vi.advanceTimersByTime(REEL_HOLD * 1000);
    settle();
    expect(on()).toBe(1);
    reel.setCta(true);
    settle();
    expect(parts.root).toHaveAttribute("data-reel-cta");
    expect(text()).toBe(INDUCTEE_CTA.full);
    // Held: the reel does not turn while the call to action is up.
    vi.advanceTimersByTime(REEL_HOLD * 1000 * 3);
    expect(text()).toBe(INDUCTEE_CTA.full);
    reel.setCta(false);
    settle();
    expect(parts.root).not.toHaveAttribute("data-reel-cta");
    expect(text()).toBe(INDUCTEE_CREDENTIALS[1].full);
  });

  it("lets go of the clock and its timers when disposed", () => {
    const reel = build(true);
    reel.start();
    expect(ticks.size).toBe(1);
    reel.dispose();
    expect(ticks.size).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
  });
});

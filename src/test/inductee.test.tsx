import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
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
  EDGE,
  FLOATS,
  GHOST,
  HATCH,
  MOTE,
  ROLE_FLAG,
  RULE,
  buildField,
  fitPlate,
  frameCost,
  paletteLUT,
  type TextMeasure,
} from "@/components/inductee/field";
import InducteeHologram from "@/components/InducteeHologram";

/* A condensed face, like the display face: 0.38em advance, 0.7em caps. */
const measure: TextMeasure = (text, px) => ({ width: text.length * px * 0.38, ascent: px * 0.7, left: 0 });

describe("inductee copy", () => {
  it("links to the honor and reads 50 Under 50 inductee", () => {
    expect(INDUCTEE_URL).toBe("https://hwfoundationus.org/50under50inai");
    expect(INDUCTEE_TITLE).toBe("50 UNDER 50");
    expect(INDUCTEE_ROLE).toBe("INDUCTEE");
    expect(INDUCTEE_MICRO).toContain("50 UNDER 50");
    expect(INDUCTEE_LABEL).toMatch(/50 Under 50 inductee/);
    expect(INDUCTEE_LABEL).toMatch(/new tab/);
  });

  it("keeps a reel of credentials, each with a short setting for narrow screens", () => {
    expect(INDUCTEE_CREDENTIALS.length).toBeGreaterThanOrEqual(5);
    expect(INDUCTEE_CREDENTIALS[0].full).toMatch(/^FOUNDER & CEO/);
    expect(new Set(INDUCTEE_CREDENTIALS.map((line) => line.full)).size).toBe(INDUCTEE_CREDENTIALS.length);
    for (const line of [...INDUCTEE_CREDENTIALS, INDUCTEE_CTA]) {
      const full = Array.from(line.full).length;
      const short = Array.from(line.short).length;
      expect(line.full).toBe(line.full.toUpperCase());
      expect(short).toBeLessThanOrEqual(full);
      // The reel's narrowest setting must fit a small phone's plate.
      expect(short).toBeLessThanOrEqual(30);
      // No contact details on the page.
      expect(line.full + line.short).not.toMatch(/@|mailto/i);
    }
    expect(INDUCTEE_CTA.full).toContain("HWFOUNDATIONUS.ORG");
  });
});

describe("fitPlate", () => {
  it("fits the space it is given, up to the largest title", () => {
    const wide = fitPlate(2000, 400, measure);
    expect(wide?.title).toBe(104);
    for (const [w, h] of [
      [480, 176],
      [300, 76],
      [260, 62],
    ]) {
      const p = fitPlate(w, h, measure);
      expect(p).not.toBeNull();
      expect(p!.width).toBeLessThanOrEqual(w + 0.5);
      expect(p!.height).toBeLessThanOrEqual(h + 1);
      expect(p!.width).toBeCloseTo(p!.seal + p!.gap + p!.titleWidth, 5);
    }
  });

  it("stacks the credential reel under the engraved block, inside the plate's height", () => {
    const p = fitPlate(480, 176, measure)!;
    expect(p.reelTop).toBeGreaterThan(p.block);
    expect(p.reelHeight).toBeGreaterThan(p.reel);
    expect(p.height).toBe(p.reelTop + p.reelHeight);
    expect(p.seal).toBeGreaterThanOrEqual(34);
    expect(p.seal).toBeLessThanOrEqual(60);
    expect(p.arm).toBeGreaterThan(p.frame);
  });

  it("lets the HUD frame stand in the gutter around the space for free", () => {
    const tight = fitPlate(300, 90, measure, 104, 0)!;
    const gutter = fitPlate(300, 90, measure, 104, 10)!;
    expect(gutter.title).toBeGreaterThan(tight.title);
    expect(frameCost(tight, 0)).toBe(tight.frame);
    expect(frameCost(gutter, 10)).toBe(0);
    // Counted in, the frame still fits the space it was given.
    expect(tight.width + frameCost(tight, 0)).toBeLessThanOrEqual(300);
    expect(tight.height + frameCost(tight, 0) * 2).toBeLessThanOrEqual(90);
  });

  it("stays away when there is no room for a legible plate", () => {
    expect(fitPlate(120, 200, measure)).toBeNull();
    expect(fitPlate(600, 20, measure)).toBeNull();
    expect(fitPlate(0, 0, measure)).toBeNull();
  });

  it("sets the role on the title's measure, letter by letter", () => {
    const p = fitPlate(480, 176, measure)!;
    const letters = INDUCTEE_ROLE.length;
    expect(p.roleX).toHaveLength(letters);
    const last = p.roleX[letters - 1] + measure("E", p.role).width;
    expect(last).toBeCloseTo(p.titleWidth, 3);
    expect(p.roleBaseline).toBeGreaterThan(p.ruleY);
    expect(p.ruleY).toBeGreaterThan(p.titleBaseline);
  });
});

/** A 2D context whose raster has ink where the plate's type would be. */
function fakeContext(plateCut: number) {
  return (w: number, h: number) =>
    ({
      setTransform() {},
      clearRect() {},
      fillText() {},
      fillStyle: "",
      font: "",
      textAlign: "left",
      textBaseline: "alphabetic",
      getImageData() {
        const data = new Uint8ClampedArray(w * h * 4);
        for (let y = 0; y < h; y++) {
          for (let x = 0; x < w; x++) {
            const title = y > h * 0.12 && y < plateCut * h && x > w * 0.08 && x < w * 0.92 && x % 40 < 22;
            const role = y > h * 0.8 && y < h * 0.9 && x % 60 < 8;
            if (title || role) data[(y * w + x) * 4 + 3] = 255;
          }
        }
        return { data };
      },
    }) as unknown as CanvasRenderingContext2D;
}

describe("buildField", () => {
  const plate = fitPlate(480, 176, measure)!;

  it("engraves every layer and packs the particles tightly", () => {
    const field = buildField(plate, { density: 1, maxParticles: 26000 }, fakeContext(0.6))!;
    expect(field).not.toBeNull();
    expect(field.data.length).toBe(field.count * FLOATS);
    const { mote, ghost, hatch, rule, edge } = field.counts;
    expect(Math.min(mote, ghost, hatch, rule, edge)).toBeGreaterThan(0);
    expect(mote + ghost + hatch + rule + edge + field.counts.glint).toBe(field.count);
    // Drawn back to front: motes first, then the ghost, the fill and the outline.
    const kinds = Array.from({ length: field.count }, (_, i) => field.data[i * FLOATS + 3]);
    expect(kinds[0]).toBe(MOTE);
    expect(kinds.indexOf(GHOST)).toBeLessThan(kinds.indexOf(HATCH));
    expect(kinds.indexOf(HATCH)).toBeLessThan(kinds.indexOf(RULE));
    expect(kinds.indexOf(RULE)).toBeLessThan(kinds.indexOf(EDGE));
    // Homes sit around the type block's centre.
    for (let i = 0; i < field.count; i++) {
      expect(Math.abs(field.data[i * FLOATS])).toBeLessThan(field.textW);
      expect(Math.abs(field.data[i * FLOATS + 1])).toBeLessThan(field.textH);
    }
  });

  it("flags the role's particles and splits the ghost into a near and a far slice", () => {
    const field = buildField(plate, { density: 1, maxParticles: 26000 }, fakeContext(0.6))!;
    let roleEdges = 0;
    let titleEdges = 0;
    const ghostSlices = new Set<number>();
    for (let i = 0; i < field.count; i++) {
      const o = i * FLOATS;
      const kind = field.data[o + 3];
      if (kind === EDGE) {
        if (field.data[o + 7] === ROLE_FLAG) roleEdges++;
        else titleEdges++;
      }
      if (kind === GHOST) ghostSlices.add(field.data[o + 6]);
    }
    expect(roleEdges).toBeGreaterThan(0);
    expect(titleEdges).toBeGreaterThan(0);
    expect([...ghostSlices].sort()).toEqual([0, 1]);
  });

  it("respects the particle budget and is deterministic", () => {
    const a = buildField(plate, { density: 1, maxParticles: 3000 }, fakeContext(0.6))!;
    const b = buildField(plate, { density: 1, maxParticles: 3000 }, fakeContext(0.6))!;
    const engraved = a.counts.hatch + a.counts.edge + a.counts.rule + a.counts.ghost;
    expect(engraved).toBeLessThanOrEqual(3000 + a.counts.rule);
    expect(Array.from(a.data)).toEqual(Array.from(b.data));
  });

  it("gives up cleanly without a raster", () => {
    expect(buildField(plate, { density: 1, maxParticles: 1000 }, () => null)).toBeNull();
  });
});

describe("paletteLUT", () => {
  it("is an opaque strip that wraps without a seam", () => {
    const lut = paletteLUT(256);
    expect(lut).toHaveLength(256 * 4);
    for (let i = 0; i < 256; i++) expect(lut[i * 4 + 3]).toBe(255);
    const step = (a: number, b: number) =>
      Math.max(...[0, 1, 2].map((k) => Math.abs(lut[a * 4 + k] - lut[b * 4 + k])));
    const seam = step(255, 0);
    let largest = 0;
    for (let i = 1; i < 256; i++) largest = Math.max(largest, step(i - 1, i));
    expect(seam).toBeLessThanOrEqual(largest);
  });

  it("is one laser hue, from cobalt to cyan: never a rainbow", () => {
    const lut = paletteLUT(256);
    const hues: number[] = [];
    for (let i = 0; i < 256; i++) {
      const [r, g, b] = [lut[i * 4] / 255, lut[i * 4 + 1] / 255, lut[i * 4 + 2] / 255];
      const max = Math.max(r, g, b);
      const delta = max - Math.min(r, g, b);
      // Near-greys and whites carry no hue worth judging.
      if (delta < 0.1) continue;
      let h = max === r ? ((g - b) / delta) % 6 : max === g ? (b - r) / delta + 2 : (r - g) / delta + 4;
      h = (h * 60 + 360) % 360;
      hues.push(h);
    }
    expect(hues.length).toBeGreaterThan(128);
    expect(Math.min(...hues)).toBeGreaterThanOrEqual(180);
    expect(Math.max(...hues)).toBeLessThanOrEqual(225);
  });
});

describe("InducteeHologram", () => {
  beforeEach(() => {
    // jsdom has no canvas: the component must cope on its own.
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  });
  afterEach(() => vi.restoreAllMocks());

  it("renders the seal as a safe link to the honor, with no canvas or WebGL", () => {
    render(<InducteeHologram />);
    const link = screen.getByRole("link", { name: INDUCTEE_LABEL, hidden: true });
    expect(link).toHaveAttribute("href", INDUCTEE_URL);
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
  });

  it("keeps the frame and the reel as decoration, with the seal the only control", () => {
    const { container } = render(<InducteeHologram />);
    expect(container.querySelector(".inductee__frame")).toHaveAttribute("aria-hidden", "true");
    const reel = container.querySelector(".inductee__reel")!;
    expect(reel).toHaveAttribute("aria-hidden", "true");
    expect(reel.querySelectorAll(".inductee__ticks i")).toHaveLength(INDUCTEE_CREDENTIALS.length);
    expect(container.querySelectorAll("a, button, input, [tabindex]")).toHaveLength(1);
  });

  it("stays out of the page until it has measured a place in the hero", () => {
    const { container } = render(<InducteeHologram />);
    const root = container.querySelector(".inductee")!;
    expect(root).not.toHaveAttribute("data-ready");
    expect(container.querySelector(".inductee__stage")).toHaveAttribute("aria-hidden", "true");
  });
});

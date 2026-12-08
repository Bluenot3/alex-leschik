import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { INDUCTEE_LABEL, INDUCTEE_MICRO, INDUCTEE_ROLE, INDUCTEE_TITLE, INDUCTEE_URL } from "@/lib/inductee";
import {
  EDGE,
  FLOATS,
  GHOST,
  HATCH,
  MOTE,
  RULE,
  buildField,
  fitPlate,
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

  it("stays out of the page until it has measured a place in the hero", () => {
    const { container } = render(<InducteeHologram />);
    const root = container.querySelector(".inductee")!;
    expect(root).not.toHaveAttribute("data-ready");
    expect(container.querySelector(".inductee__stage")).toHaveAttribute("aria-hidden", "true");
  });
});

import { describe, expect, it } from "vitest";
import { currentStreak, glowFor, layoutWeeks, busiestDay, toneScale } from "@/lib/githubActivity";
import { REFRESH_MS, isStale, parseContributions } from "../../supabase/functions/github-activity/parse";

const day = (date: string, count: number) => ({ date, count });

describe("GitHub hologram rules", () => {
  it("glows in proportion to the day's contributions", () => {
    expect(glowFor(0, 53)).toBe(0);
    expect(glowFor(53, 53)).toBeCloseTo(1);
    expect(glowFor(1, 53)).toBeGreaterThan(0);
    expect(glowFor(5, 53)).toBeGreaterThan(glowFor(1, 53));
    expect(glowFor(30, 53)).toBeGreaterThan(glowFor(5, 53));
    expect(glowFor(53, 53)).toBeGreaterThan(glowFor(30, 53));
  });

  it("spreads shades across the year even with one runaway day", () => {
    const counts = [0, 1, 2, 3, 5, 8, 12, 20, 30, 45, 525];
    const tone = toneScale(counts.map((c, i) => day(`2026-01-${String(i + 1).padStart(2, "0")}`, c)));
    expect(tone(0)).toBe(0);
    expect(tone(525)).toBeCloseTo(1);
    const shades = counts.slice(1).map(tone);
    shades.forEach((s, i) => i > 0 && expect(s).toBeGreaterThan(shades[i - 1]));
    expect(tone(45) - tone(1)).toBeGreaterThan(0.6);
  });

  it("counts the streak back from today, forgiving a still-empty today", () => {
    expect(currentStreak([day("2026-12-11", 0), day("2026-12-12", 2), day("2026-12-13", 1), day("2026-12-14", 4)])).toBe(3);
    expect(currentStreak([day("2026-12-12", 2), day("2026-12-13", 1), day("2026-12-14", 0)])).toBe(2);
    expect(currentStreak([day("2026-12-13", 0), day("2026-12-14", 0)])).toBe(0);
  });

  it("finds the busiest day and lays days out one week per column, Sunday first", () => {
    const days = [day("2026-12-12", 18), day("2026-12-13", 1), day("2026-12-14", 53), day("2026-12-15", 0)];
    expect(busiestDay(days)?.date).toBe("2026-12-14");
    const { cells, cols } = layoutWeeks(days, 53);
    expect(cols).toBe(2);
    expect(cells.map((c) => [c.col, c.row])).toEqual([[0, 6], [1, 0], [1, 1], [1, 2]]);
  });

  it("re-reads GitHub only once the saved copy is an hour old", () => {
    const now = Date.parse("2026-12-15T12:00:00Z");
    expect(isStale(new Date(now - REFRESH_MS + 1000).toISOString(), now)).toBe(false);
    expect(isStale(new Date(now - REFRESH_MS).toISOString(), now)).toBe(true);
    expect(isStale(null, now)).toBe(true);
  });

  it("reads each day's exact count from GitHub's page", () => {
    const html = `
      <h2> 11,027 contributions in the last year </h2>
      <td data-date="2026-12-12" id="c-6-51" data-level="3" class="ContributionCalendar-day"></td>
      <td class="ContributionCalendar-day" data-level="0" id="c-6-50" data-date="2026-12-05"></td>
      <tool-tip for="c-6-50" class="sr-only">No contributions on December 5th.</tool-tip>
      <tool-tip for="c-6-51" class="sr-only">18 contributions on December 12th.</tool-tip>`;
    expect(parseContributions(html)).toEqual({
      total: 11027,
      days: [
        { date: "2026-12-05", count: 0, level: 0 },
        { date: "2026-12-12", count: 18, level: 3 },
      ],
    });
  });
});

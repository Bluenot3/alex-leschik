/** Pure helpers for the GitHub activity function; also covered by the app's tests. */

export interface ActivityDay {
  date: string;
  count: number;
  level: number;
}

/** The saved copy is re-read from GitHub at most once an hour. */
export const REFRESH_MS = 60 * 60 * 1000;

export function isStale(fetchedAt: string | null | undefined, nowMs: number): boolean {
  if (!fetchedAt) return true;
  const at = Date.parse(fetchedAt);
  if (Number.isNaN(at)) return true;
  return nowMs - at >= REFRESH_MS;
}

const attr = (tag: string, name: string) => {
  const m = tag.match(new RegExp(`\\b${name}="([^"]*)"`));
  return m ? m[1] : "";
};

const LEVEL_FALLBACK = [0, 1, 4, 8, 12];

/** Reads date, count and level for every day out of GitHub's public activity page. */
export function parseContributions(html: string): { days: ActivityDay[]; total: number } {
  const counts = new Map<string, number>();
  for (const m of html.matchAll(/<tool-tip\b[^>]*\bfor="([^"]+)"[^>]*>([^<]*)/g)) {
    const n = m[2].match(/^\s*([\d,]+)\s+contribution/);
    counts.set(m[1], n ? parseInt(n[1].replace(/,/g, ""), 10) : 0);
  }

  const days: ActivityDay[] = [];
  for (const m of html.matchAll(/<td\b[^>]*\bdata-date="[^"]*"[^>]*>/g)) {
    const tag = m[0];
    const date = attr(tag, "data-date");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    const level = Math.max(0, Math.min(4, parseInt(attr(tag, "data-level") || "0", 10) || 0));
    const id = attr(tag, "id");
    const count = counts.has(id) ? (counts.get(id) as number) : LEVEL_FALLBACK[level];
    days.push({ date, count, level });
  }
  days.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));

  const t = html.match(/([\d,]+)\s+contributions?\s+in\s+the\s+last\s+year/);
  const total = t ? parseInt(t[1].replace(/,/g, ""), 10) : days.reduce((s, d) => s + d.count, 0);
  return { days, total };
}

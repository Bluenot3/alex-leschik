/** GitHub activity hologram: its copy, its one destination and its rules live here. */

export const GITHUB_LOGIN = "Bluenot3";
export const GITHUB_URL = `https://github.com/${GITHUB_LOGIN}`;

export const GITHUB_COPY = {
  tag: "Live from GitHub",
  totalLabel: "contributions in the last year",
  streak: "Current streak",
  busiest: "Busiest day",
  updated: "Updated",
  link: `github.com/${GITHUB_LOGIN}`,
  less: "Less",
  more: "More",
  unavailable: "GitHub activity is unavailable right now.",
};

export interface ActivityDay {
  date: string;
  count: number;
  level?: number;
}

export interface ActivityFeed {
  login: string;
  total: number;
  days: ActivityDay[];
  fetchedAt: string;
  stale?: boolean;
}

/**
 * How brightly a day glows, 0..1, from its contribution count.
 * A day with nothing stays dark; the busiest day is full brightness; every
 * extra contribution is brighter than the one before (log scale so one-commit
 * days still read next to 50-commit days).
 */
export function glowFor(count: number, max: number): number {
  if (!(count > 0) || !(max > 0)) return 0;
  const c = Math.min(count, max);
  return 0.16 + 0.84 * (Math.log1p(c) / Math.log1p(max));
}

/**
 * How green a day's block is, 0..1, ranked against the other active days of
 * the year, so one runaway day cannot flatten the rest into a single shade:
 * a day with nothing is 0, the busiest is 1, and a busier day is never darker
 * than a quieter one. The brightest greens are kept for the top of the year.
 */
export function toneScale(days: ActivityDay[]): (count: number) => number {
  const active = days.map((d) => d.count).filter((c) => c > 0).sort((a, b) => a - b);
  const n = active.length;
  return (count: number) => {
    if (!(count > 0) || n === 0) return 0;
    let lo = 0, hi = n;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (active[mid] <= count) lo = mid + 1; else hi = mid;
    }
    return 0.08 + 0.92 * Math.pow(lo / n, 1.7);
  };
}

/** Consecutive active days ending today, or yesterday when today is still empty. */
export function currentStreak(days: ActivityDay[]): number {
  let i = days.length - 1;
  if (i >= 0 && days[i].count === 0) i--;
  let n = 0;
  for (; i >= 0 && days[i].count > 0; i--) n++;
  return n;
}

export function busiestDay(days: ActivityDay[]): ActivityDay | null {
  let best: ActivityDay | null = null;
  for (const d of days) if (d.count > 0 && (!best || d.count > best.count)) best = d;
  return best;
}

const dow = (iso: string) => new Date(`${iso}T00:00:00Z`).getUTCDay();

export interface Cell extends ActivityDay {
  col: number;
  row: number;
}

/** GitHub's layout: one column per week, Sunday on top. Keeps the newest `weeks` columns. */
export function layoutWeeks(days: ActivityDay[], weeks: number): { cells: Cell[]; cols: number } {
  if (days.length === 0) return { cells: [], cols: 0 };
  const offset = dow(days[0].date);
  const all = days.map((d, i) => ({ ...d, col: Math.floor((i + offset) / 7), row: (i + offset) % 7 }));
  const total = all[all.length - 1].col + 1;
  const drop = Math.max(0, total - weeks);
  const cells = all.filter((c) => c.col >= drop).map((c) => ({ ...c, col: c.col - drop }));
  return { cells, cols: total - drop };
}

/** An empty year ending today, drawn while the real activity is on its way. */
export function emptyYear(now = new Date()): ActivityDay[] {
  const end = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const start = end - (364 + new Date(end).getUTCDay()) * 86400000;
  const out: ActivityDay[] = [];
  for (let t = start; t <= end; t += 86400000) out.push({ date: new Date(t).toISOString().slice(0, 10), count: 0 });
  return out;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export const monthOf = (iso: string) => MONTHS[parseInt(iso.slice(5, 7), 10) - 1] ?? "";
export const formatDay = (iso: string) => `${monthOf(iso)} ${parseInt(iso.slice(8, 10), 10)}, ${iso.slice(0, 4)}`;
export const contributions = (n: number) => (n === 1 ? "1 contribution" : `${n.toLocaleString("en-US")} contributions`);

export function agoLabel(iso: string, nowMs = Date.now()): string {
  const mins = Math.max(0, Math.round((nowMs - Date.parse(iso)) / 60000));
  if (!Number.isFinite(mins)) return "";
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const h = Math.round(mins / 60);
  if (h < 24) return `${h} h ago`;
  return `${Math.round(h / 24)} d ago`;
}

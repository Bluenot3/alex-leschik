/**
 * /connect helpers — reads a pre-filled introduction link that the visitor
 * confirms by pressing Send. The prompt hand-off itself lives in src/lib/necto.
 */

const PUBLISHED_ORIGIN = "https://alex-leschik.lovable.app";

export const IDEAS_MAX = 1800;
export const ARSENAL_URL = "https://arsenal.world";

/** Public origin the prompt points agents at (never a preview or local host). */
export function getSiteOrigin(): string {
  if (typeof window === "undefined") return PUBLISHED_ORIGIN;
  const { hostname, origin } = window.location;
  const isInternal =
    hostname === "localhost" ||
    hostname === "127.0.0.1" ||
    hostname.includes("id-preview") ||
    hostname.endsWith("lovableproject.com");
  return isInternal ? PUBLISHED_ORIGIN : origin;
}

export type ConnectDraft = {
  name: string;
  email: string;
  company: string;
  ideas: string;
  weekly: boolean;
};

const clean = (v: string | null, max: number) => (v ?? "").trim().slice(0, max);

/** Reads the link an agent built. Nothing here is submitted without the visitor pressing Send. */
export function parseConnectParams(search: string): ConnectDraft {
  const q = new URLSearchParams(search);
  const placeholder = (v: string, token: string) => (v.toUpperCase() === token ? "" : v);
  return {
    name: placeholder(clean(q.get("name"), 200), "NAME"),
    email: placeholder(clean(q.get("email"), 254), "EMAIL"),
    company: placeholder(clean(q.get("company"), 200), "COMPANY"),
    ideas: placeholder(clean(q.get("ideas"), IDEAS_MAX), "IDEAS"),
    weekly: q.get("weekly") !== "0",
  };
}

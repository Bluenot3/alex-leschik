/**
 * 50 Under 50: the hologram's copy and its one destination, kept in one
 * place so the feature can be retuned or removed without touching the page.
 */

export const INDUCTEE_URL = "https://hwfoundationus.org/50under50inai";
export const INDUCTEE_HOST = "hwfoundationus.org";

/** The plate's two engraved lines. */
export const INDUCTEE_TITLE = "50 UNDER 50";
export const INDUCTEE_ROLE = "INDUCTEE";

/** Microprint around the seal (repeated to close the ring). */
export const INDUCTEE_MICRO = "50 UNDER 50 · INDUCTEE · ";

/** Spoken name of the seal link; the hologram itself is decorative. */
export const INDUCTEE_LABEL =
  "Alex Leschik, 50 Under 50 inductee. View the honor on hwfoundationus.org (opens in a new tab)";

/** A reel line in two settings: the reel shows `full` where it fits its measure, else `short`. */
export interface InducteeLine {
  full: string;
  short: string;
}

/**
 * The credentials the reel under the plate decodes through, in order. Each
 * restates a fact the site already publishes (the founder card, the media
 * room, the project reel, the ticker); nothing here is new.
 */
export const INDUCTEE_CREDENTIALS: readonly InducteeLine[] = [
  { full: "FOUNDER & CEO · ZEN AI CO.", short: "FOUNDER & CEO · ZEN AI CO." },
  { full: "AI PIONEER PROGRAM × BOYS & GIRLS CLUBS · YEAR 4", short: "AI PIONEER PROGRAM · YEAR 4" },
  { full: "42 STATES · 12 COUNTRIES · STUDENTS AGES 11–18", short: "42 STATES · 12 COUNTRIES" },
  { full: "FEATURED ON TRT WORLD · RT NEWS", short: "TRT WORLD · RT NEWS" },
  { full: "ARSENAL.WORLD · AGENTIC AI PLATFORM", short: "ARSENAL.WORLD · AGENTIC AI" },
  { full: "ZEN WEEKLY · 20,000+ SUBSCRIBERS", short: "ZEN WEEKLY · 20K+ SUBSCRIBERS" },
];

/** What the reel reads while the seal is hovered or focused. */
export const INDUCTEE_CTA: InducteeLine = {
  full: "VIEW THE HONOR ↗ HWFOUNDATIONUS.ORG",
  short: "VIEW THE HONOR ↗",
};

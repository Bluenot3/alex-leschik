# GitHub activity hologram

## What you get

A compact holographic slab on the home page that shows your last year of GitHub activity as a field of glowing green cubes, one cube per day, 53 weeks by 7 days, the same shape as the graph in your screenshot.

- Each day's cube glows in proportion to that day's contribution count. Quiet days are faint glass outlines; heavy days (like your 30 to 53 contribution days) burn brightest and stand slightly taller.
- Today's cube carries a slow pulse so the newest work is easy to spot.
- The slab floats above a thin projector line with a soft light cone, a single slow scan sweep, and a slight tilt that follows the pointer. On phones it holds a fixed angle.
- A small readout sits with it: total contributions in the last year (currently 11,027), current streak, busiest day, and "updated N minutes ago". Hovering or tapping a cube shows its date and count.
- The whole slab links to github.com/Bluenot3.

## How it stays current

It reads the same public activity page GitHub shows on your profile (I confirmed it returns all 367 days with exact counts and the 11,027 total, no sign-in or key needed). The site re-reads it at most once an hour, when someone visits, so new work shows up as new lit cubes without anything running in the background. If GitHub is unreachable, the last saved copy is shown instead of an empty slab.

## Where it goes

Directly after the "Everything connects" section and before "03 - Work", so it reads as live proof just ahead of the project list. Nothing existing is moved, removed or reworded.

```text
 Hero
 NECTO bar
 Everything connects (orbs)
 ── GitHub hologram ──   <- new
 03 - Work
 ...
```

## Keeping it light

- Drawn on one flat canvas with its own 3D projection, so it adds no 3D library load and no extra graphics context next to the glass scenes.
- Runs on the page's single shared animation clock, only while on screen, and pauses when the tab is hidden.
- Its space is reserved up front, so nothing shifts while it loads; the empty slab draws first and the cubes light in when the data arrives.
- Sharpness capped on high-density screens, fewer effects on phones, and a still version for visitors who prefer reduced motion.
- Its code and data load only as the visitor approaches it, never during the opening loader.

## Steps

1. Add a small saved-copy table for the activity data (one row, readable by nobody but the backend).
2. Add a backend function that reads the public GitHub activity page, extracts date and count per day, saves it, and serves the saved copy when it is under an hour old or when GitHub fails.
3. Build the hologram component and its styles, matching the existing glass and engraved look, with green as its one accent.
4. Place it on the home page inside the existing lazy section wrapper.
5. Add tests for the rules: glow strength from a day's count, streak and total maths, and the one-hour refresh rule.
6. Check it on desktop and phone: real data shown, hover readout, no layout shift, no page errors, reduced-motion version, and scrolling stays smooth.

## Technical details

- Table `github_activity_cache` (`login` text PK, `days` jsonb, `total` int, `fetched_at` timestamptz); RLS on, no anon/authenticated policies, service role only.
- Edge function `github-activity` (GET, public, no private data returned): fetches `https://github.com/users/Bluenot3/contributions`, parses `data-date`, `data-level` and the tooltip count per cell; stale-while-error; login fixed server-side, not taken from the request. Response sent with a short cache header.
- `src/lib/githubActivity.ts`: login, link, copy, pure functions (`glowFor(count, max)`, `streak(days)`, isometric layout). `src/components/GithubHologram.tsx` + `src/github-hologram.css` self-contained, like NECTO and the inductee hologram.
- Canvas 2D isometric cubes with additive glow passes, subscribed to `useRafTicker`, gated by `useInView`, DPR cap 1.5 desktop / 1.25 mobile, debounced resize, reduced-motion static frame.
- New tokens `--holo-green` / `--holo-green-glow` in `index.css`; no hard-coded colours in the component.
- Wrapped in `Artifact` (`lead="far"`, reserved `minHeight`), component lazy-imported.
- One AGENTS.md rule recording where the hologram's copy and data source live.

## Optional ideas

- A year switcher (2025, 2024...) like the one on your profile.
- A cube-by-cube "replay" of the year when the slab first scrolls into view.

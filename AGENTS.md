# Architecture Rules

- All decorative full-page and hero Canvas animation must subscribe to the shared `useRafTicker` clock and include DPR, visibility, resize, mobile-density, and reduced-motion safeguards, because the portfolio already runs several concurrent 2D and 3D visual systems.
- Owner permissions must use the protected `public.user_roles` table and server-side `is_admin()` check; only service-role operations may assign roles, because a browser gate is not authorization.
- Public visitors may read portfolio media and submit lead/subscriber backups, but cannot read private intake data or edit portfolio content; completed game records are written only through the scoring function.
- NECTO copy, prompts, destinations and prefill support live only in `src/lib/necto/registry.ts` (bump `NECTO_VERSION` on prompt changes); `Necto.tsx` + `necto.css` stay self-contained with no AI calls or submissions, so the feature can be retuned or removed without touching the page.
- 50 Under 50 copy and its one destination live only in `src/lib/inductee.ts`; `InducteeHologram.tsx` + `inductee.css` stay self-contained, measure their place from the hero's own boxes (and, on tablets, the name's lettering via its pure layout function), and never cover content, so the hologram can be retuned or removed without touching the page.
- GitHub hologram copy, account and glow/streak rules live only in `src/lib/githubActivity.ts`; data comes only from the `github-activity` function (hourly saved copy, account fixed server-side); `GithubHologram.tsx` + `github-hologram.css` stay self-contained on one 2D canvas, so it adds no 3D context and can be retuned or removed without touching the page.
- The GitHub coin uses shallow CSS depth and an SVG pearl inlay driven by the board's shared ticker, so it parks offscreen and under reduced motion without another rendering context.

- Signature canvases use the shared ticker for a finite reveal, pause offscreen, and retain their completed still across resize; new ledger attribution must describe only verified model contributions, so decorative marks do not imply unperformed work.

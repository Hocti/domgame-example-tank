# Progress — tanks

Where the work is. Replace this entry at the end of each task; detail lives in
[AGENTS.md](AGENTS.md).

---

## 2026-12-12 (3) — new weapons, paged how-to, deployed; before that: touch, controls, camera, feel, lives

**Live:** <https://tank2004.vercel.app> (Vercel project `tank2004`, a static `vite build` of
`apps/shell-web` with `GAME=tanks`; redeploy with `GAME=tanks npx vite build --outDir <dir>` then
`vercel deploy <dir>/ --prod --project tank2004`). **Deployed with all the work below**
(2026-12-12, smoke-tested on the live URL). Deploying after every task is now a standing rule
(AGENTS.md › Verifying a change).

**Done in (3)** (tests 308 → 321):

- **Super aurora cannon** 🌈 — premium; held pillar across the arena through every block, 100
  rounds drained in ~3.3 s, then the gun is gone; picking it up again refills.
- **Cannon upgrade** 🔧 — level 1 charge shot on release, level 2 a giant shell that breaks
  through three things.
- **Laser sword** 🗡️ — forged from axe + hammer + drill axe; one swing clears any block.
- **Drill axe** is now held (grinds while the trigger is down).
- **How to play** split into five pages (Controls / Items / Terrain / Weapons / Tyres); tabs,
  shoulder buttons or Tab turn the page.
- Checked in the browser: aurora drained and vanished, level-2 charge glow and giant shell broke
  three blocks, sword forged on pickup and cleared rock, drill ground through rock, all five pages.

**Done in (2)** (uncommitted, on top of the earlier uncommitted work since `9cfc0d4`; tests 294 → 308):

- **Settings › Controls**: up to four players on this machine, each with a controller; versus seats
  them first. Touch-control mode / left-thumb style / size / opacity; camera zoom.
- **Touch controls** (`components/TouchControls.ts`): slider + turn buttons for tank steering, a
  stick otherwise, aim stick, fire, dash, tap-an-icon weapons and tyres. Touch is a versus seat
  option ("Touch screen") and drives the campaign seat.
- **Match screen**: full-screen arena under a compact card strip, pause button, camera that follows
  and zooms (wheel / pinch), screen shake on own shots and hits, red edge glow on a hit,
  shockwave rings and a white flash on a tank's destruction, a big VICTORY / DEFEAT / "X wins"
  banner, and a louder result panel.
- **Lives** (versus option 1–3, less max HP per extra life), respawn with a shield.
- **Auto tool** and **auto hover skirt** — see the rules table in AGENTS.md.
- zh-Hant catalog filled for every new string.

**Verified** in headless Chrome over CDP (scripts were scratch, not kept): desktop 1280×720 —
Controls panel, versus with two keyboard players and lives, a hit (shake value, red glow),
destruction and respawn, campaign win banner and result, pause button, wheel zoom; phone 844×390
with touch emulation — slider drove forward, turn button turned the hull, aim stick turned the
turret, tapping the beam and omni icons switched both, pause button.

**Not done.**

- **Online play** — still none. The framework's `libs/netlobby` (WebSocket lobby / relay /
  signalling) needs a long-running host and cannot run on Vercel; `libs/netdir` (room directory,
  HTTP + KV) already has a Vercel entry. Waiting for the owner to choose a host before the
  `MatchGame` / `MatchRunner` path is built here.
- Real phone and real pads not held; touch layout sizes are a first guess (Settings › Controls).
- Lives for the campaign (only versus has the option).

**Next.** Owner's decision on the lobby host, then the online path (following
`games/multiplay-template`), with lives as a room rule.

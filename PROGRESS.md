# Progress — tanks

Where the work is. Replace this entry at the end of each task; detail lives in
[AGENTS.md](AGENTS.md).

---

## 2026-12-12 (4) — wheels by default, one-stick touch, waves, level editor, phone viewport

**Live:** <https://tank2004.vercel.app> — deployed with everything below. How to redeploy:
AGENTS.md › Verifying a change.

**Done** (tests 321 → 340):

- **Phone viewport.** The web shell sized the game with `100vh`, which on a phone is the height
  with the browser's bars hidden: the bottom of the screen was cut off and could not be scrolled
  to. `apps/shell-web/index.html` now uses `100dvh` (a one-line change in the framework repo).
- **Wheels are the default tyre**: four round wheels, the tank goes where the stick points.
  **Treads are an upgrade** — a quarter less damage, 80% speed in mud (everything else 40%, the
  hover skirt unaffected). The omni wheels are gone: the default is what they were.
- **Touch: one stick.** The throttle slider and turn buttons are gone. With a tank-steered tyre
  the same stick is throttle + steering (further left = faster turn) and its ring shows turn
  arrows. The "left thumb" setting went with it.
- **Waves in single player.** Stages open with up to three weak enemies (20–35 HP, no special
  supply); tougher ones roll out after one, two… have fallen. The HUD shows the enemies on the
  field and a count of those to come.
- **Level editor** (main menu): draw terrain, items, edge walls and the four start corners;
  size, enemy line-up, "fill with loot", rename, test play, delete. Pad-only, mouse and touch all
  work. Stage select has a second tab, **My levels**; Versus has **Levels by** › My levels.
- zh-Hant catalog complete (271 / 271).

**Verified** in headless Chrome over CDP (scratch scripts, not kept): editor drawn with keyboard
only and with the mouse (drag, right-click erase), menu, test play and back; stage-select tabs;
a drawn level in versus; stage 2's reinforcements arriving after a kill and the stage won;
phone 844×390 with touch emulation — wheels on one finger, treads steering on one finger with the
turn arrows, whole screen visible.

**Not done.**

- **Online play** — still none, so "pick a player's levels in a room" is only prepared: a level
  travels inside `MatchConfig`, and `levelShelves()` is where a room's players will be listed.
  Still waiting for the owner's choice of lobby host (`libs/netlobby` cannot run on Vercel).
- **Balance is a guess.** A level-3 CPU standing in for the player wins stages 1–3 most of the
  time, stage 4–5 a third of the time, 6–7 almost never. Numbers: `STAGES` in `maps.ts`.
- The editor has no rails, no per-enemy editing (five line-ups to pick from), no undo, and a
  shelf of 12 levels. Renaming needs a keyboard.
- Real phone and real pads still not held.

**Next.** Play it on a real phone and tune the stages; then the owner's decision on the lobby
host and the online path (following `games/multiplay-template`), with levels sent by the host.

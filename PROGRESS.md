# Progress — tanks

Where the work is. Replace this entry at the end of each task; detail lives in
[AGENTS.md](AGENTS.md).

---

## 2026-12-12 — first playable, then reworked against the 2004 design document

**Done.** The whole game loop exists and was played end to end in a browser (keyboard, and a
simulated standard gamepad).

- **Simulation** (`game/src/game/`): 60 Hz, deterministic, snapshot/restore.
- **No cell is empty**: every block hides loot and all open ground — water, ice and lava
  included — carries an item. Coins are worth 1 to match.
- **Terrain**: tree, brick, rock, water, steel, ice (cannot stop), lava (catches fire), conveyor,
  rails with a transport cart (fare, runs tanks over), teleporters, shop stalls.
- **Tank**: HP, regenerating energy, and special supply that stands in for either.
- **Gear**: cannon, triple shot, burst, heavy cannon, beam, bomb; axe, hammer, drill, claw; floats
  and turbo wheels. Permanent upgrades: energy regen, max energy, max HP (shop only).
- **CPU** with three levels: routes through breakable terrain, digs, fights, dodges, picks up
  items and shops. It avoids lava and never spends its special supply on a shot.
- **Modes**: a five-stage campaign with saved progress; versus for up to four tanks (controllers
  on this machine and CPUs) on any of five maps, with a sudden-death time limit.
- **UI**: title, menu, campaign, versus setup, match HUD, pause, result, how-to, settings
  (language, volume). English and Traditional Chinese.
- 74 tests: simulation, maps, CPU, match setup, pad reachability, mount.

**Not done.**

- **Online play.** The simulation follows the rules `@hocti/netplay` needs, but no `MatchGame`
  descriptor, lobby or room screens exist. Versus is one machine only.
- **A real gamepad has not been held.** The pad path was driven by a simulated standard gamepad
  in headless Chrome; a physical pad and the Steam shell are untested.
- Only **Ironworks** uses ice, lava, conveyors, rails and teleporters; the older four maps have
  not been redrawn around them. The CPU never uses the bomb, the cart or a teleporter on purpose.
- From the design document, still missing: the minimap, a score, and the phone control layout.
- No touch / virtual pad, no remapping screen, no music, no art beyond emoji and flat shapes.
  `hit-effect/` is not wired in.
- Balance is a first guess — every number is marked **tuning** in `items.ts`, `constants.ts`
  and `ai.ts`.

**Found.** One press of Escape / Start is a UI tap on several frames (down, up, and again when
input switches between UI-only and full), so the pause menu closed itself and reopened. Both sides
now wait for the key to be released — `game/src/screens/pauseKey.ts`.

**Next.** Play it with real pads and tune; redraw the older maps with the new terrain; then the
online path: a `MatchGame` descriptor and `MatchRunner` in `GameScreen`, following
`games/multiplay-template`.

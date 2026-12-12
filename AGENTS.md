# tanks — a private game that is its own mono repo

A grid-arena tank battler for 1–4 players, modelled on Bomberman and on the owner's 2004 design
("TANK WAR"): **no cell of a map is empty**. Every cell is a tree, a brick wall, a rock, a shop
stall, a rail, a teleporter — or open ground with something lying on it, water, ice and lava
included. Tanks break the terrain to reach each other and the loot inside it, and the last tank
rolling wins.

`games/tanks/` is a **git root**, not a package. It holds no `package.json`; its packages sit one
level deeper. The framework's public repo ignores this whole folder (root `.gitignore` → `/games/*`
whitelist), so nothing here — not even a gitlink — is published when the framework is pushed.

```
games/tanks/                 ← .git lives here. Private.
├── .env / .env.example      STEAM_APP_ID and anything else this game alone needs
├── electron-builder.json    appId / productName / where installers land
├── PROGRESS.md              where the work is up to — read this first
├── hit-effect/              standalone pixi effects library (own node_modules, not wired in yet)
├── test_repo/               placeholder sibling package; nothing imports it yet
└── game/                    the mounted game — "game" in package.json, exports mountGame()
    ├── assets/              runtime asset tree (indexed at startup; no real assets yet)
    ├── locales/all.csv      this game's strings → src/generated/resources.ts
    ├── test/                vitest: simulation, maps, CPU, match setup, pad reachability, mount
    └── src/
        ├── game/            the match — no DOM, no clock, no device (see below)
        ├── screens/         title, menu, campaign, versus setup, match, pause, result, how-to, settings
        ├── components/      owned domgameui components (app-btn, app-select, hint bars…)
        ├── audio/sfx.ts     synthesised placeholder sound effects
        ├── store/settings.ts  language, volume, campaign progress, last versus setup
        ├── input.ts         controlwrap setup: the control scheme
        ├── clock.ts         the frame loop (root AGENTS.md rule 17)
        └── app.ts           the `nav` router
```

Run it: `pnpm shell -F shell-web -Game tanks` (web), `pnpm play steam -G tanks` (electron + Steam).

## `src/game/` — the simulation

| File | Holds |
|---|---|
| `TanksGame.ts` | `TanksGame` (`fullState` / `processFrame(inputs)` / `restore(state)`) and every rule: movement, weapons, bullets, pickups, the shop, win and sudden death |
| `ai.ts` | the CPU driver — runs inside the simulation, from state only |
| `items.ts` | weapons, wheels and items: emoji, name, price, damage. **tuning** |
| `maps.ts` | the maps as text, and the campaign's stage list |
| `constants.ts` | every other **tuning** number |
| `tables.ts` | the 256 headings; `random.ts` — derived draws; `world.ts` — grid queries |
| `inputAdapter.ts` | controlwrap input → one quantised `TankInput` per seat |
| `matchSetup.ts` | stage / versus seats → `MatchConfig` |
| `render.ts` | the pixi renderer; reads state, writes nothing |

Rules a change here must keep — they are what will let this match go online through
`@hocti/netplay` without a rewrite:

- **The simulation is a pure function of the seed and the inputs.** No `Math.random`, no clock,
  no radians (`Math.sin`/`atan2` differ across machines): headings are integers into `tables.ts`,
  draws come from `random.ts`'s `frameDraw` (root AGENTS.md rule 16), and the map is rolled once
  from the seed in `buildState`. `test/sim.test.ts` replays a match and compares the whole state.
- **`TankInput` is integers and booleans only**, quantised in `inputAdapter.ts`.
- **A CPU seat is driven by the simulation** (`cpuInput`), never by an input. Its memory is the
  small `AiState` on its own tank, which is part of the snapshot.
- **Events are presentation.** `state.events` is rebuilt every frame for sound and particles and
  is never read back.
- **Rocks and water are never random** (`?` cells roll tree / brick / floor only): they are what a
  starting tank cannot shoot through, and `test/maps.test.ts` checks every map still joins all
  four spawns without crossing one.
- **No cell starts empty.** `buildState` fills whatever open ground a map leaves bare and puts
  loot in every block; `test/sim.test.ts` ("nothing starts empty") holds every map to it. A new
  kind of open ground belongs in `world.ts`'s `isGround`, or items cannot lie on it.

## The rules in one table

| Thing | Rule | Where |
|---|---|---|
| HP / energy / supply | Shots cost energy, which regenerates. **Special supply** pays for a shot or absorbs a hit once energy or HP is gone; a tank dies when HP and supply are both gone | `spend`, `hurtTank` |
| Tree, brick, rock | Shells wear down trees and bricks; the axe, hammer and drill each open one in a blow; the claw lifts a rock and throws it | `hitTile`, `strike`, `grabRock` |
| Water | Needs floats, which switch on by themselves. Puts out a fire | `solidForTank`, `stepHeat` |
| Ice | No grip: the stick only nudges momentum, and the tank never drops below a crawl | `moveTank` |
| Lava | 50 frames on it sets the tank alight; the fire outlasts the lava | `stepHeat` |
| Conveyor | Pushes whatever stands on it | `moveTank` (`BELT`) |
| Rails | Driving onto a station boards the cart for a fare, or calls it over. The cart runs over any tank on the track, but not one on a platform | `enterStation`, `stepCarts` |
| Teleporter | Entering one pad puts the tank on its twin | `warp` |
| Shop stall | Sells on the frame a tank drives onto it | `buy` |
| Bomb | A fuse, then every block around it and every tank in reach — the owner included | `explode` |

## Adding content

- **A map** — add a `def(...)` to `MAPS` in `maps.ts` (the legend is at the top of the file). It
  needs spawns `1`–`4`, one `stalls` entry per `$`, teleporters in pairs, and every rail line as
  one unbroken run of `+` between two `X`. Versus offers every map by itself; a
  campaign stage is a line in `STAGES`.
- **A weapon or tool** — a row in `WEAPONS` and its `Weapon` id (bump `WEAPON_COUNT`), an `ITEMS`
  row that grants it, and a letter in `ITEM_CHARS` if maps should place it. A new *kind* of weapon
  also needs a branch in `TanksGame.trigger`.
- **Any player-facing string** goes through `t()` / `t2()`. `pnpm i18n:extract --game tanks`, fill
  the `tc` column of `locales/all.csv`, then `pnpm i18n:import --game tanks`.

## Controls

Both ways of aiming are live at once on every device (`input.ts`), so there is no mode setting:
twin-stick (right stick, or keyboard 1's arrow keys, aims *and* fires) and tank controls
(`turnL` / `turnR` swing the turret, `fire` shoots). `swap` cycles weapons; wheels switch by
themselves. Keyboard 2 moves on the arrow keys, so keyboard 1 loses arrow aiming in a match
keyboard 2 is seated in.

## Verifying a change

`pnpm --filter tanks typecheck` and `pnpm --filter tanks test`, then play it: campaign stage 1 to
a win, a four-tank versus match, pause and resume from both a keyboard and a pad. A new screen or
panel goes into `test/padReachability.test.ts`.

## Why the extra level

A game grows packages of its own — a level editor, a shared rules module, an asset pipeline — and
those are nobody else's business. Putting them under one private git root keeps them together and
out of the public framework, while `pnpm-workspace.yaml`'s two-level `games` glob still links them
like any other workspace package. Something a **second game** would want belongs in the
framework's `libs/` or `packages/`; something only this game will ever use belongs here.

## What this game owns

- **`.env`** — the Steam application id and any other per-game secret. `pnpm shell` merges
  `games/tanks/.env` then `games/tanks/game/.env` into the child process's environment
  (`@mono/configs/gameEnv`); a real environment variable still overrides both.
- **`game/assets/`** — beside `src/`, never inside it. `mountGame` awaits `loadAssets()` before
  anything renders. → [../../docs/agent/assets.md](../../docs/agent/assets.md)
- **`game/locales/all.csv`** — this game's catalog.
- **`electron-builder.json`** — the installer's identity.

`tsconfig.base.json`, `.prettierrc.json` and `global.d.ts` are gitignored here: they are the
framework's copies, written into every package by `pnpm sync-configs`.

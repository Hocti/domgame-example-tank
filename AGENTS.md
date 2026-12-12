# tanks — a private game that is its own mono repo

A grid-arena tank battler for 1–4 players, modelled on Bomberman and on the owner's 2004 design
("TANK WAR"): **no cell of a map is empty**. An arena is either drawn in the level editor or generated
from a recipe and the match seed: clumps of trees, brick walls and rock (at most half the map), hazards (mud, electric strips,
turrets, ice, lava, water, conveyors, rails), walled shops — and loot everywhere, about a fifth of
it power-ups. Tanks break the terrain to reach each other and the loot inside it, and the last
tank rolling wins. Published as a web build at <https://tank2004.vercel.app>.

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
        ├── screens/         title, menu, stage select, versus setup, level editor, match, pause, result, how-to, settings
        ├── components/      owned domgameui components (app-btn, app-select, hint bars…)
        ├── audio/sfx.ts     synthesised placeholder sound effects
        ├── store/settings.ts  language, volume, campaign progress, last versus setup
        ├── store/levels.ts    the levels drawn on this machine
        ├── input.ts         controlwrap setup: the control scheme
        ├── clock.ts         the frame loop (root AGENTS.md rule 17)
        └── app.ts           the `nav` router
```

Run it: `pnpm shell -F shell-web -Game tanks` (web), `pnpm play steam -G tanks` (electron + Steam).

## `src/game/` — the simulation

| File | Holds |
|---|---|
| `TanksGame.ts` | `TanksGame` (`fullState` / `processFrame(inputs)` / `restore(state)`), building a match, the frame order, turrets, ground hazards, pickups, shops, the cart |
| `movement.ts` | driving: how each tyre reads the stick, dashes, jumps, tank-through-tank, collisions |
| `weapons.ts` | pulling the trigger and everything that flies afterwards |
| `rules.ts` | events, teams, damage to tanks and to the grid, blasts, paying for shots |
| `mapgen.ts` | recipe + seed → an arena (blocks grown from smoothed noise, hazards, shops, loot) |
| `maps.ts` | the map legend, the `RECIPES` (arena styles), the campaign's `STAGES` and the enemy line-ups (`Foe`, `FOE_PRESETS`) |
| `levels.ts` | a drawn level (`LevelDef`): painting, resizing, scattering loot, and `levelMap` — the level as a match reads it |
| `items.ts` | weapons, tyres, items: emoji, name, price, every number. **tuning** |
| `constants.ts` | every other **tuning** number |
| `ai.ts` | the CPU driver — runs inside the simulation, from state only |
| `world.ts` | grid queries, edge walls; `tables.ts` — the 256 headings; `random.ts` — derived draws |
| `inputAdapter.ts` | controlwrap input → one quantised `TankInput` per seat (`ANY_CONTROLLER` merges every device) |
| `matchSetup.ts` | stage / drawn level / versus seats → `MatchConfig` |
| `render.ts` | the pixi renderer; reads state, writes nothing |

Rules a change here must keep — they are what will let this match go online through
`@hocti/netplay` without a rewrite:

- **The simulation is a pure function of the seed and the inputs.** No `Math.random`, no clock,
  no radians (`Math.sin`/`atan2` differ across machines): headings are integers into `tables.ts`,
  draws come from `random.ts`'s `frameDraw` (root AGENTS.md rule 16), and the map is generated
  once from the seed in `buildConst`. `test/sim.test.ts` replays a match and compares the whole
  state.
- **`TankInput` is integers and booleans only**, quantised in `inputAdapter.ts`.
- **A CPU seat is driven by the simulation** (`cpuInput`), never by an input. Its memory is the
  small `AiState` on its own tank, which is part of the snapshot.
- **Events are presentation.** `state.events` is rebuilt every frame for sound and particles and
  is never read back.
- **Terrain and items are separate layers.** Any open ground — mud, ice, lava, water, a strip —
  carries an item; the middle of every mud pit holds premium gear.
- **The generator's promises are tested** (`test/maps.test.ts`, every recipe × several seeds):
  blocks (tree, brick, rock, steel, turret) at most half the map, power-ups in at least 15% of
  cells, coins of several sizes, nothing empty but spawns / track / teleporters / steel, and every
  spawn joined to every other without crossing rock, water, steel, a turret, a stall or a wall.
- **A test map is text** (`testMap` in `test/helpers.ts`) and starts with only the items written
  into it; real maps come from `mapgen.ts` or from a drawn level.
- **A drawn level is data in `MatchConfig.level`**, so it travels with the config — a host will
  send its level to the room that way. It names its items by `itemKey` (`'gem'`, `'w.axe'`,
  `'t.treads'`), never by number: an item's number is its place in `ITEMS` and moves when gear is
  added. `levelMap` never throws on a level it cannot fully read; it leaves the odd part out.

## The rules in one table

| Thing | Rule | Where |
|---|---|---|
| HP / energy / supply | Shots cost energy, which regenerates. **Special supply** pays for a shot or absorbs a hit once energy or HP is gone; a tank dies when HP and supply are both gone | `spend`, `hurtTank` |
| Tyres | Every tank starts on **wheels**: four round wheels that go where the stick points. The rest are pickups. Treads, racing and spiked tyres use tank steering (left / right turn — faster the further the stick is pushed — up drives); spring legs and the hover skirt go where the stick points. Picking tyres up puts them on; `gear` cycles the ones owned, `tirePick` (a tapped icon) chooses one | `movement.ts`, `TIRES` |
| Treads | An upgrade: every hit does a quarter less (`TireDef.armor`), and mud only slows them to 80% | `hurtTank`, `TIRES` |
| Waves | A solo match (`MatchConfig.solo`: a campaign stage or a drawn level) opens with up to three weak enemies (`PlayerSetup.hp`, no special supply). A reinforcement (`PlayerSetup.after`) waits as `TankState.reserve` until that many of its side are destroyed, then rolls out shielded at the corner farthest from every tank. The match is not won while one waits | `deploy`, `checkWinner` |
| Auto skirt | Driving into water with a hover skirt owned puts it on; clear of the water, the old tyre goes back on. While it is on by itself the stick keeps the old tyre's steering (`steeringTire`) | `autoTire` |
| Auto tool | Firing at a tree / brick / rock right in front swings the owned axe, hammer or drill axe that breaks it best, if it beats the weapon in hand. `weapon` never changes; `swingWith` is what the renderer draws | `toolFor` |
| Lives | `MatchConfig.lives` (versus: 1–3). Every extra life costs `LIFE_HP_CUT` max HP. A destroyed tank with lives left returns to its corner after `RESPAWN_FRAMES` with the starting kit and a shield; it keeps kills and money, minus the half its killer took | `hurtTank`, `respawn` |
| Dash | Each tyre's own move: lunge, nitro, sidestep, two-cell jump (clear landing only), thrust, ramming charge | `startDash` |
| Tank vs tank | Never a wall: driving through another tank slows the driver; a still tank is shoved aside; spiked treads hurt what they cross | `jostle` |
| Tree, brick, rock | 10 cannon shells for a tree or a brick wall; shells cannot touch rock. The axe, hammer and drill axe each clear their block in one blow; the claw lifts a rock | `hitTile`, `strike` |
| Weapons | Sidegrades of each other; only the starting cannon is plainly weakest. Very strong ones pay with energy, reload, recoil (`stun`) or a blast that hits the owner | `WEAPONS` |
| Rounds | A weapon with `ammo` (the super aurora cannon: 100, `AURORA_DRAIN` per held frame) is gone when they run out; picking it up again refills it | `fireAurora`, `owns` |
| Cannon upgrade | 🔧 item, twice at most (`cannonLv`). Level 1: the press fires a shell, holding charges, the release fires a charged shell. Level 2 adds a second charge stage: a giant shell that keeps going through each thing it breaks, three at most (`Bullet.pierce`) | `chargeCannon`, `CHARGED_SHOTS` |
| Laser sword | Owning the axe, hammer and drill axe forges them into it (`SWORD_PARTS`); the parts found later are coins. One swing clears any block | `forgeSword` |
| Drill axe | Held, like the beam: wears down what is in front every frame the trigger is down | `drill` |
| Edge wall | A black line between two cells. Stops tanks, shells, beams and blows; nothing breaks it | `world.ts` walls |
| Shop | Stalls behind edge walls, each with one door. The door is shut to a tank that cannot pay; walking in is the purchase | `stallOffer`, `buy` |
| Turret | Shoots at every tank alike; destroyed for a reward and the loot inside | `stepTurrets` |
| Electric strip | Each strip flickers, then is live for a while, on a cycle of its own | `zapState`, `stepGround` |
| Mud | Each tyre keeps `TireDef.mud` of its speed: 40%, treads 80%, the hover skirt all of it | `driveTank` |
| Water | Only the hover skirt crosses it. Puts out a fire | `solidForTank`, `stepGround` |
| Ice | No grip: the stick only nudges momentum, and the tank never drops below a crawl | `slip` |
| Lava | 50 frames on it sets the tank alight; the fire outlasts the lava | `stepGround` |
| Conveyor | Pushes whatever stands on it | `driveTank` (`BELT`) |
| Rails | Driving onto a station boards the cart for a fare, or calls it over. The cart runs over any tank on the track, but not one on a platform | `enterStation`, `stepCarts` |
| Teleporter | Entering one pad puts the tank on its twin | `warp` |

## Adding content

- **An arena style** — a `Recipe` in `RECIPES` (`maps.ts`): size, block share and mix, and how
  many of each hazard. Versus offers every recipe; a campaign stage is a line in `STAGES`.
- **A weapon** — a row in `WEAPONS` and its `Weapon` id. Its item, price and how-to-play line
  follow from the row. A new *kind* of weapon also needs a branch in `weapons.ts`'s `trigger`.
- **A tyre** — a row in `TIRES` and its `Tire` id; a new dash needs a branch in `startDash`.
- **A campaign stage** — a line in `STAGES`: a recipe and its `Foe`s (level, HP, and how many
  enemies must fall before it rolls out). At most three start on the field.
- **Something the editor can paint** — terrain: a character in `LEVEL_TILES` and its look in
  `screens/cellLook.ts`. Items appear in the palette by themselves.
- **Any player-facing string** goes through `t()` / `t2()`. `pnpm i18n:extract --game tanks`, fill
  the `tc` column of `locales/all.csv`, then `pnpm i18n:import --game tanks`.

## Controls

Settings › Controls (`ControlsPanel.ts`) lists **the players on this machine** — a controller per
player, up to four — and versus seats them first, in order. It also holds the touch-control
options and the camera zoom.

**Touch** (`components/TouchControls.ts`, a seat with `ControllerId.VIRTUAL`, or the campaign's
`ANY_CONTROLLER`): the left thumb is one stick whatever the tyre — a tank-steered tyre reads it as
throttle and steering, and the ring shows turn arrows while one is on, so driving never needs a
second finger. The right thumb is an aim stick that fires once pushed, plus fire and dash; weapons
and tyres are picked by tapping their icons (`weaponPick` / `tirePick` in `TankInput`).

## The level editor

Main menu › Level editor (`LevelsScreen` → `EditorScreen`, menu in `EditorMenu`). Levels live in
`store/levels.ts` (at most `MAX_LEVELS`, what the list shows without scrolling) and every change
is saved as it is made. They are played from Stage select › My levels against the level's own
enemies, and from Versus (`Levels by` › `My levels`, then the level) as a free-for-all arena.
`levelShelves()` is the list of whose levels can be played; online, each player in a room will
add a shelf.

The editor holds no `domgameui` controls: the grid has its own cursor, read in `captureInput`, so
a pad draws alone — d-pad moves, confirm paints (held, it draws a line), cancel erases, the
shoulder buttons pick the brush, `info` the kind of brush, escape opens the menu. A mouse or a
finger presses cells and palette buttons. Rails are not offered: a rail line has rules a brush
cannot keep.

**The match screen always has an on-screen pause button** — a touch player has no Start button,
and a mouse player should not need the keyboard to stop.

The camera (`render.ts`) shows the whole arena when it fits at `CELL_PX × zoom`; otherwise it
follows this machine's tanks and zooms out only as far as keeping all of them on screen takes.
Mouse wheel and pinch change the zoom. Shots and hits of this machine's tanks shake the screen;
a hit also glows red at the screen's edge.

Both ways of aiming are live at once on every device (`input.ts`), so there is no mode setting:
twin-stick (right stick, or keyboard 1's arrow keys, aims *and* fires) and turret buttons
(`turnL` / `turnR` swing the turret, `fire` shoots). With tank steering the turret turns with the
hull. `swap` cycles weapons, `dash` is the tyre's move, `gear` changes tyres. Keyboard 2 moves on
the arrow keys, so keyboard 1 loses arrow aiming in a match keyboard 2 is seated in.

The campaign's one human seat is `ANY_CONTROLLER`: every keyboard and pad on the machine drives
it. A browser window needs a click before it has focus, so the title is often claimed by the
mouse (keyboard 1) and then played on a pad — a seat bound to the title's controller could not be
driven.

## Verifying a change

**When a task is finished, deploy it to Vercel** (owner, 2026-12-12) — the live build is how the
owner plays it. In `apps/shell-web`:
`GAME=tanks npx vite build --outDir <dir>`, then
`vercel deploy <dir>/ --prod --project tank2004` → <https://tank2004.vercel.app>.

`pnpm --filter tanks typecheck` and `pnpm --filter tanks test`, then play it: campaign stage 1 to
a win, a four-tank versus match, pause and resume from both a keyboard and a pad — and once with
the title screen *clicked* and the match played on a pad. Draw a level on a pad alone, test it,
and play it from both Stage select and Versus. Check a phone-sized touch screen: the whole screen
must be visible with the browser's bars showing (the web shell sizes itself in `dvh`). A new screen or panel goes into
`test/padReachability.test.ts`.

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

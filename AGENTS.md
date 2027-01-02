# tanks — a public example game that is its own mono repo

A grid-arena tank battler for 1–4 players, modelled on Bomberman and on the owner's 2004 design
("TANK WAR"): **no cell of a map is empty**. An arena is either drawn in the level editor or generated
from a recipe and the match seed: clumps of trees, brick walls and rock (at most half the map), hazards (mud, electric strips,
turrets, ice, lava, water, conveyors, rails), walled shops — and loot everywhere, about a fifth of
it power-ups. Tanks break the terrain to reach each other and the loot inside it, and the last
tank rolling wins. The web build is published at <https://tank.domgamenetkit.pages.dev/>. The game's name on screen
is **Tank!** — one tank, an exclamation mark (owner, 2026-12-13; `package.json`'s `game.title`); the
id everywhere else (`GAME_ID`, folders, storage keys) stays `tanks`.

`games/tanks/` is a **git root**, not a package. It holds no `package.json`; its packages sit one
level deeper. The framework's public repo ignores this whole folder (root `.gitignore` → `/games/*`
whitelist), so nothing here — not even a gitlink — is published when the framework is pushed.

```
games/tanks/                 ← .git lives here. Public: github.com/Hocti/domgame-example-tank
├── .env / .env.example      STEAM_APP_ID and anything else this game alone needs
├── electron-builder.json    appId / productName
├── PROGRESS.md              where the work is up to — read this first
├── test_repo/               placeholder sibling package; nothing imports it yet
└── game/                    the mounted game — "game" in package.json, exports mountGame()
    ├── assets/tuning/       the balance files: weapons, tires, items, objects .csv (see below)
    ├── assets/stages/       the campaign: one level file per stage, stage-01.json … (see The campaign)
    ├── assets/icons/        common pictures: one SVG per weapon, tyre, item, map object, effect, UI mark
    ├── locales/all.csv      this game's strings → src/generated/resources.ts
    ├── test/                vitest: simulation, maps, CPU, match setup, pad reachability, mount,
    │                        whole networked matches (`matchLab`), the online room (`online`)
    └── src/
        ├── game/            the match — no DOM, no clock, no device (see below)
        ├── screens/         title, menu, stage select, versus setup + join (and co-op join), the shop between stages, online rooms + room, level editor, match, pause, result, how-to, settings, key mapping
        ├── net/online.ts    the online lobby, the room's settings, the start of a networked match
        ├── components/      owned domgameui components (app-btn, app-select, hint bars…)
        ├── audio/sfx.ts     synthesised placeholder sound effects
        ├── icons.ts         `icon()` / `iconElement()`: a picture of `assets/icons/` in the DOM
        ├── store/settings.ts  language, volume, difficulty, campaign progress, last versus setup
        ├── store/campaign.ts  what each player starts a stage with: coins, the gear that was on, HP, upgrades
        ├── stages.ts        reads `assets/stages/` at start and on F5
        ├── levelFile.ts     Export JSON / Import JSON of a drawn level
        ├── store/levels.ts    the levels drawn on this machine
        ├── input.ts         controlwrap setup: the control scheme, the keyboard seats, saved control profiles
        ├── mouseAim.ts      the mouse as keyboard 1's aim and two triggers
        ├── clock.ts         the frame loop (root AGENTS.md rule 17)
        ├── tuning.ts        reads the balance files at start and on F5
        └── app.ts           the `nav` router
```

Run it: `pnpm shell -F shell-web -Game tanks` (web), `pnpm play steam -G tanks` (electron + Steam).

## `src/game/` — the simulation

| File | Holds |
|---|---|
| `TanksGame.ts` | `TanksGame` (`fullState` / `processFrame(inputs)` / `restore(state)`), building a match, the frame order, turrets, ground hazards, pickups, shops, the cart |
| `movement.ts` | driving: how each tyre gets going the way the stick points, dashes, jumps, tank-through-tank, collisions |
| `weapons.ts` | pulling the trigger and everything that flies afterwards |
| `rules.ts` | events, teams, damage to tanks (armour, HP, supply) and to the grid, what a wreck drops, blasts, paying for shots |
| `pickups.ts` | what picking an item up does (`collect`), and who may pick what up (`takes`) |
| `shrink.ts` | the time limit: when each ring of the arena collapses, and what that does |
| `score.ts` | the score match: power-ups that keep appearing, the crown running out on the ground, how it ends, a map without money |
| `mapgen.ts` | recipe + seed → an arena (blocks grown from smoothed noise, hazards, shops, loot) |
| `maps.ts` | the map legend, the `RECIPES` (versus arena styles), an enemy (`Foe`), the editor's line-ups (`FOE_PRESETS`) and what each grade of enemy is worth (`foeGrade`) |
| `levels.ts` | a drawn level (`LevelDef`, also every campaign stage): painting, resizing, scattering loot, its rules (`levelRules`), reading a file (`parseLevel`), writing one (`levelJson`), and `levelMap` — the level as a match reads it |
| `stages.ts` | the campaign: the stage files once read (`campaignStages`), what kind of enemies a stage has (`stageKind`) |
| `shop.ts` | the shop between two stages: repair, the stage file's offers, the upgrades, selling back |
| `items.ts` | weapons, tyres, items: what each one is (icon, name, help, kind). Their numbers come from the CSVs |
| `boss.ts` | the bosses of stages 5, 10 and 15: their attacks (`BossMove`), their wind-ups, their bulk (crushing, trampling, keeping off each other); the player's own boss (`hero`) |
| `robot.ts` | the giant robot of stage 15: its moves (punch, sweep, stomp, rain, whirl), its fists in flight, its gatling eyes |
| `constants.ts` | FPS, the collision sizes, and `TUNE` — the numbers of `objects.csv` |
| `tuning.ts` | reads and checks the four CSVs, puts their numbers in play, `tuningFingerprint()` |
| `ai.ts` | the CPU driver — runs inside the simulation, from state only |
| `world.ts` | grid queries, edge walls; `tables.ts` — the 256 headings; `random.ts` — derived draws |
| `inputAdapter.ts` | controlwrap input → one quantised `TankInput` per seat (`SOLO_CONTROLLER` merges keyboard 1, every gamepad, the mouse and touch) |
| `matchSetup.ts` | stage / drawn level (and who plays it: one solo seat, or up to four controllers) / who joined a versus match → `MatchConfig` |
| `matchGame.ts` | the match as `@domgame-netkit/netplay` sees it: the input on the wire (6 bytes; the last is the developer panel's switches), the check on a host's config, and `TanksSim` — the game stepped on a fresh copy each frame, so a state handed out never changes |
| `render.ts` | the pixi renderer; reads state, writes nothing |
| `iconTextures.ts` | the UI and stage buckets, including temporary `assets/boss/` media. Only a new match replaces the stage plan. Keep it through the shop and clear it on exit |

Rules a change here must keep — they are what lets this match run online through
`@domgame-netkit/netplay`, and `test/matchLab.test.ts` plays whole networked matches to hold them:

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
  carries an item; the middle of each deep mud pit holds tyres. Initial versus weapons and repair kits are hidden in destructible cover. Coin-based versus arenas have more stalls and weapon offers remain available to any tank that can pay and does not already have the weapon.
- **The generator's promises are tested** (`test/maps.test.ts`, every recipe × several seeds):
  blocks (tree, brick, rock, steel, turret) at most half the map, power-ups in at least 15% of
  cells, coins of several sizes, nothing empty but spawns / track / teleporters / steel, and every
  spawn joined to every other without crossing rock, water, steel, a turret, a stall or a wall.
- **A test map is text** (`testMap` in `test/helpers.ts`) and starts with only the items written
  into it; real maps come from `mapgen.ts` or from a drawn level.
- **A drawn level is data in `MatchConfig.level`**, so it travels with the config — a host will
  send its level to the room that way. It names its items by `itemKey` (`'gem'`, `'w.axe'`,
  `'t.spiked'`), never by number: an item's number is its place in `ITEMS` and moves when gear is
  added. `levelMap` never throws on a level it cannot fully read; it leaves the odd part out.

## The rules in one table

| Thing | Rule | Where |
|---|---|---|
| Armour / HP / energy | **Armour** (`BASE_ARMOR`, 30 on top of 70 HP) takes every hit first and grows back once the tank has gone `ARMOR_REGEN_WAIT` frames unhurt; HP does not. A tank dies when its HP is gone. Shots cost energy, which regenerates. Each firing frame of the beam or drill spends at least 0.1 energy after recovery. | `spend`, `hurtTank`, `stepTank` |
| Tyres | The stick says which way to go, whatever the tyre. Every tank starts on **wheels**, which go that way at once; so do spring legs and the hover skirt. Racing tyres and spiked treads are tank-steered: the hull turns by itself toward the stick at `TireDef.turn` headings a frame, turning on the spot when it faces far off (`DRIVE_PIVOT`) and driving once it nearly faces that way. **Racing tyres drift**: their momentum swings round toward the hull only `TireDef.grip` headings a frame (`tires.csv`), so at speed a hard turn slides sideways and throws up smoke, and they keep driving through the turn instead of pivoting. `gear` cycles the tyres owned, `tirePick` (a tapped icon) chooses one. There are no plain treads (owner, 2026-12-13: too like the racing tyres) |  `wanted`, `drift`, `TIRES` |
| Gear picked up | A first pickup can equip the weapon or tyre unless **Settings › Controls › Put on new gear** is off. Repeat pickups keep the selected main weapon and tyres. A different special from the field drops the old one with its remaining rounds. The same special refills. Field upgrades float their localized name above the tank | `collect` |
| Turret | Points where the seat aims (`TankInput.aim`); with nothing aiming it faces the way the hull does. Aiming never fires | `stepTank` |
| Waves | A solo match (`MatchConfig.solo`: a campaign stage or a drawn level) opens with a few weak enemies (`PlayerSetup.hp`) on the level's enemy starts (`E`, `TanksConst.foeSpawns`; `Foe.spawn` names one), the players on starts `1`–`4` in order. A reinforcement (`PlayerSetup.after`) waits as `TankState.reserve` until that many of its side are destroyed for good, then rolls out shielded at the enemy start farthest from every tank. The match is not won while one waits | `deploy`, `checkWinner` |
| Enemy sight | An enemy of a stage with `Foe.sight` (`line`: a lane `SIGHT_LINE_n` long out of its hull, stopped by what stops a shell; `circle`: `SIGHT_CIRCLE_n` round it, through anything — n its grade) **roams and never fires until a player is in it** (or hits it). Then it hunts with its sight `SIGHT_GROW` (1.2×) longer, a line sight turning to follow, until nobody has been in it for `SIGHT_LOSE_FRAMES`. Before contact, campaign patrols guard their marker within three cells until the collapse. Drawn levels retain the roaming bias toward players. Drawn: a faint lane or ring while roaming, a red mark while hunting. Bosses and versus CPUs always know (owner, 2026-12-14) | `ai.ts`'s `spots`, `watch`, `roamGoal`; `render.ts`'s `drawSights` |
| Winning a stage | `rules.win` `all`: every enemy that does not `respawn`. `targets`: every enemy marked `target` (`MatchConfig.targets`); the others never hold their side in. A `respawn` enemy comes back at its authored cell or, without one, the quietest enemy start `RESPAWN_FRAMES` after each wreck, with its weapons. Lost when no player is left. A campaign clear collects the remaining map coins, including under cover, and divides the total among the winning seats | `checkWinner`, `collectVictoryCoins`, `respawn` |
| Enemy grades | `Foe.level` is the CPU level and the grade (`PlayerSetup.grade`, `foeGrade`, `FOE*` rows of `objects.csv`): an ordinary enemy has no armour and does half a player's damage with the same weapon, a seasoned one a little armour and three quarters, an elite a player's armour and full damage. Elites first appear in stage 11. **An enemy of a stage never buys, and picks up by its grade**: ordinary nothing (coins and gear stay where they lie), seasoned weapons but no special weapon, elite everything but money. Its wreck is worth `FOEn_REWARD` (10 / 25 / 50). A versus CPU is always a player's equal | `soloPlayers`, `pickups.ts`'s `takes`, `buy` |
| Wrecks | A wreck leaves its reward plus half its coins in coin-based modes, and eligible gear in every mode. In versus, the points leader (crown wearer breaks a tie) in score mode or sole kill leader in survival drops all droppable gear; other tanks keep the held weapon, and tanks tied for last below another player also keep all tyres. Kept gear survives respawn. Wrecks never drop repairs or timed boosts. Coins already on the ground can give way to dropped gear. | `destroyTank`, `gearOf`, `dropLoot` |
| Auto skirt | Driving into water with a hover skirt owned puts it on; clear of the water, the old tyre goes back on. While it is on by itself the stick keeps the old tyre's steering (`steeringTire`) | `autoTire` |
| Tools (blow weapons) | The axe, hammer, drill axe and laser sword are **never held** (`isTool`, `isHeld`): no pick, swap or pick-up puts one in hand (owner, 2026-12-12). Firing at a tree / brick / rock right in front swings the owned one that breaks it best, if it beats the weapon in hand; **up against an enemy** (within a blow's reach, or overlapping) firing swings the owned one that hits a tank hardest. They are the `melee` slot of `weapons.csv`. **Each fights its own way** (owner, 2026-12-18): the axe swings fast; the hammer winds up `windup` frames (nothing freezes or knocks back its wielder meanwhile) and comes down for one huge blow on anything within its `splash`; the drill grinds every frame. A blow that lands freezes the enemy `MELEE_STOP_FRAMES`, and a drill holds it frozen as long as it grinds — so a tank with only a blow weapon wins a fight that starts one cell apart. A CPU with nothing better than the cannon charges in and dashes the last stretch (`ai.ts`'s `brawler`). A blow lands `MELEE_REACH` in front and reaches `MELEE_RADIUS` round that point (both 30% longer, owner 2026-12-13), and **reaches an enemy up to `MELEE_GAP` (one cell) off the hull within `MELEE_ARC` of the turret** — not only one touching (owner, 2026-12-14; `blowLands`). `weapon` never changes; `swingWith` is what the renderer draws; the HUD lists the owned tools in a strip of their own under the card, "Melee" (`renderTools`) | `toolFor` |
| Lives | `MatchConfig.lives` (versus, last tank standing: 1–3; a score match does not count them). Every extra life costs `LIFE_HP_CUT` max HP. A destroyed tank with lives left returns to its corner after `RESPAWN_FRAMES` with the starting kit and a shield; it keeps kills and money, minus the half its wreck dropped | `hurtTank`, `respawn` |
| Time limit | `MatchConfig.timeLimitSec`: 120–215 s for stages 1–12, unlimited for bosses, `SOLO_TIME_LIMIT` (120 s) by default for a drawn level (none for sandbags), the setup's choice in versus (a score match has the clock but no collapse — see The score match). Over its last `SHRINK_FRAMES` (30 s) the arena collapses ring by ring from the outside, the innermost ring as the time runs out. A collapsed cell is `Tile.gone`: nothing lies in it, no tank can drive its middle onto it, and a tank standing on a cell that goes is destroyed, shield or not. Nobody left is a draw — a stage lost. A respawn or a reinforcement lands on the nearest ground still there. CPUs leave doomed ground `FLEE_FRAMES` ahead | `shrink.ts`, `ai.ts`'s `doomed` |
| Bomb slot | A weapon whose `slot` is `bomb` (bomb, C4, mortar, rocket) goes in a slot of its own (`TankState.bomb`) with **its own button** (`TankInput.bomb`: LB, X, the middle mouse button, a touch button; owner, 2026-12-14). It is never swapped to; one picked up replaces the one before. The slot has no rounds: each use costs its energy (`cost`) and waits its `cooldown` (`bombCd`). A bomb is dropped where the tank stands (`BOMBS_PER_TANK` at once), C4 is planted and, with `C4_PER_TANK` down, the next press sets them all off, a mortar shell is lobbed along the turret (`mortarMark` draws where it lands). The single rocket accelerates like a pod rocket and deals 60% of mortar damage. The four bomb-slot weapons explode across a two-tile square. | `fireBomb`, `loadBomb`, `ai.ts`'s `bombsAway` |
| Carried from a stage | All stages and retries read the latest roster (`campaign.runs[0]`). Legacy saves use the furthest snapshot per seat. A win carries coins, HP, permanent upgrades, attack, gear, special rounds and tools. A loss removes bombs and unpaid tools. Before either result except stage 15, keep one non-basic gun and tyre per seat, selling surplus at shop rates. Only these sales change the starting balance and selected gear on defeat. | `store/campaign.ts`, `screens/CampaignEnding.ts` |
| The shop between stages | Next stage and the stage context menu open `ShopScreen`. In it: per player (all players share a table, each with their own column) repair for `SHOP_REPAIR_PRICE` coins an HP, as much as there is money for; the items the cleared stage's file sells (`rules.shop`); **the permanent upgrades** — hull, energy tank, armour plating, generator: each `PERM_UP_SCALE` (1.5) times a field pick-up's `amount` per level, up to `PERM_UP_MAX` (10). The three gear CSVs set `campaign_price` separately from the field stall price. Repeated levels including attack add `PERM_UP_PRICE_STEP` (40%) of the initial price per level. Each seat can buy each upgrade once at that stage’s shop, even after reopening. The five-level saves convert to twice the levels to keep their strength; sell the weapon, special weapon or tyres back for `SHOP_SELL_SHARE` of the price. Nothing in it is random. Every sale is saved at once | `game/shop.ts`, `screens/ShopScreen.ts` |
| Dash | Each tyre's own move: lunge, nitro, two-cell jump (clear landing only), thrust, charge. **Spiked treads**: `CHARGE_WINDUP` frames dug in on the spot (the hull still turns), then `CHARGE_CELLS` cells straight ahead in `CHARGE_FRAMES`; a shockwave `CHARGE_WAVE` round the tank hurts each enemy once for `CHARGE_DAMAGE` and sets off bombs and rockets. **Hover skirt**: `BOOST_FRAMES` at `BOOST_MULT` × its speed; the stick steers, but let go and it carries on | `startDash`, `charge` |
| Tank vs tank | Never a wall: driving through another tank slows the driver; a still tank is shoved aside; spiked treads hurt what they cross | `jostle` |
| Tree, brick, rock | Each has `TREE_HP` / `BRICK_HP` / `ROCK_HP`, worn by a weapon's tree / brick / rock columns of `weapons.csv` (0 never dents it). The axe, hammer and drill axe each clear their block in one blow. A block shows its wear: leaves fall, bricks drop out, cracks open (`render.ts`'s `blockTexture`, `WEAR_STAGES`) | `hitTile`, `strike` |
| Weapons | Sidegrades of each other; only the starting cannon is plainly weakest. The shotgun fires three ways, `pellets` each. There is no twin cannon, triple shot or cluster shell any more (owner, 2026-12-13): the first two are now the power-ups of the next row | `WEAPONS`, `volley` |
| Four-way and triple shot | Timed power-ups (`Item.twinShot` / `tripleShot`, `TankState.twin` / `triple`, `frames` in `items.csv`): directional weapons, including sustained rays, special volleys and the mortar, fire at quarter turns from the turret or in a three-way fan at 30-degree intervals rounded to the nearest heading. Together, each of the four directions fans out for twelve headings. Four-way shot cancels recoil | `gunFan` |
| Recoil | Every volley pushes the tank `recoil` tiles straight back from its turret (`weapons.csv`), travelled over a few frames as `TankState.kx` / `ky` dying away by `RECOIL_DECAY`; a wall stops it. The gatling's is the strongest, every light weapon's (beam, aurora) none. `stun` is the separate "cannot drive" freeze | `kick`, `movement.ts`'s `recoil` |
| Special weapons | A weapon whose `slot` is `special` (rocket pod, gatling, railgun, homing missile, nuke, super aurora cannon, flamethrower — rounds in `weapons.csv`) is a special weapon. Each tank has one **special slot**, holding the **rocket pod** at the start of every life (`STARTING_SPECIAL`; players only — no CPU starts with it, owner 2026-12-13 — and a wreck does not drop it). A special weapon picked up goes there, never among the weapons. It has its own trigger (`TankInput.special`), costs no energy, and the slot is empty again when the rounds are spent. The same one picked up again adds its rounds without a cap. A different one from the field drops the old special on the pickup cell with its remaining rounds. Leave and reenter that cell to recover it. A special weapon with `burst` fires that many volleys per round, `burst_gap` apart (`TankState.salvo`): the rocket pod's four rockets, each speeding up by `accel` to `MAX_SHELL_SPEED` and blowing up on impact | `fireSpecial`, `stepSalvo`, `loadSpecial` |
| Beam | Full damage through five tiles, then 5% less per tile, reaching zero at 25 tiles. | `fireBeam` |
| Money cannon | A held weapon (`kind` `money`): each shot costs `MONEY_SHOT_COST` coins and hits for ⌊coins carried ÷ `MONEY_DAMAGE_DIV`⌋, counted before paying; with too few coins it does not fire. **Only a shop sells it** (`SHOP_ONLY`, price 100): versus wrecks can drop it once bought | `fireMoney` |
| Hit stop | A loud hit of at least `HIT_STOP_MIN` (HP + armour) freezes the tank `HIT_STOP_FRAMES` (`TankState.stop`: no driving, no firing, its buttons read again afterwards; the renderer shakes it), then knocks it `KNOCK_PER_DAMAGE` tiles a point (at most `KNOCK_MAX`) away from where the blow came from — a shell's flight, a blast's centre, else the attacker — through the recoil push `kx` / `ky` | `hurtTank`'s `hitStop`, `stepTank` |
| Auto-aim | `TankInput.auto` (Settings › Controls › Auto-aim, this machine's human seats): with nothing aiming (`aim` −1) the turret stays on the enemy with the least HP within `AUTO_AIM_RANGE` that a shell could reach in a straight line (`clearShot`), the nearer of two equally hurt — firing or not, so it never swings back to the hull between shots (owner, 2026-12-13); none, and it faces the hull's way | `autoAim` |
| Super aurora cannon | Held: it **gathers light** for `AURORA_WINDUP` frames (a ring closing on the muzzle, `TankState.auroraT`), then pours a pillar spending `AURORA_DRAIN` rounds a frame. The pillar **stops at the first obstacle** — any block, steel, a turret, a stall, an edge wall, a shop's walls too — and burns through it in `AURORA_BORE_FRAMES` (a block or turret loses that share of its HP a frame; steel and stalls count `TanksState.bore`, edge walls `wallBore`), so it breaks one obstacle after another. While it pours the turret turns `AURORA_TURN` (2°) a frame at most. **Once it has poured, it goes on until the rounds are spent, trigger or not** (owner, 2026-12-15; let go during the wind-up and it is called off). At `AURORA_THICK_2` (50) rounds left it is twice as wide, at `AURORA_THICK_4` (25) four times, at `AURORA_THICK_8` (10) eight times (`auroraWidth`). Splashes of light at the muzzle and where it ends (owner, 2026-12-14). The boss's pillar is the old one that goes through everything (`lightPillar`) | `fireSpecial`, `fireAurora`, `boreCell`, `boreWall`, `render.ts`'s `drawGather`, `spray` |
| Mortar | Lands between `MORTAR_MIN_RANGE` (3) and its reach (`life`, 6) along the turret: on the enemy nearest that line within a blast of it; with none, on the first block or turret the line crosses; with neither, at full reach. Its blast never hurts the tank that fired it (owner, 2026-12-13). A ricochet never hits its owner either, bounced back or not | `mortarRange`, `burst` |
| C4 and bombs | C4: fire plants a charge at the tank's cell; with `C4_PER_TANK` down, the next press sets them all off, wherever the tank is (no energy). A charge whose owner is destroyed is taken away. Bombs: short cooldown, `BOMBS_PER_TANK` ticking at once | `trigger`, `detonate` |
| Shooting things down | A bomb on the ground, a rocket of the pod and a homing missile in flight (the boss's too) go off on their next step when another tank's attack reaches them: a shell passing within `FRAGILE_R` (it is spent), a beam, flame or rail crossing them, a blow, the spiked shockwave. A blast also sets off its owner's own bombs beside it, so bombs chain | `rules.ts`'s `shootDown` |
| Aiming line | This machine's human tanks draw a thin line out of the barrel to a sight on what the weapon in hand would hit: red an enemy, yellow a block or wall, white open ground at the end of its reach (a mortar: where it lands). None for a bomb or C4 | `aimMark`, `render.ts`'s `drawAim` |
| Boosts | Overdrive: double damage; turbo: half as fast again; barrier: nothing hurts; twin and triple shot (above) — each for a few seconds (`TankState.boost` / `haste` / `shield` / `twin` / `triple`). They, repair kits and upgrades are what a broken block may hide | `collect`, `mapgen.ts`'s `powerUp` |
| Difficulty | Settings › Difficulty (`settings.difficulty` → `MatchConfig.difficulty`), for a campaign stage and a drawn level. Normal is the balance files as written; Easy gives every enemy — bosses included — `EASY_POWER` of its damage, HP and armour, Hard `HARD_POWER` (`enemyStrength`, applied in `PlayerSetup`). How well CPUs play: Hard as their level allows; Normal adds `NORMAL_AIM_SLOP` headings of aim error and a `NORMAL_BLUNDER` chance in each `BLUNDER_FRAMES` stretch of wandering off without firing; Easy the `EASY_*` numbers. Versus has none of it | `matchSetup.ts`, `ai.ts`'s `slack`, `blunder` |
| Upgrades | Hull, energy tank, generator, attack (+`amount` share of damage per level), armour plating (+max armour). Each stacks up to its `max` in `items.csv`; past it the pick-up is worth `DUPLICATE_REFUND` coins and a stall's door stays shut. **Picked up on the field, hull, energy tank, generator and armour last that stage only**; the shop's permanent ones (`hpPerm` …, The shop between stages) stay | `collect`, `upgrade`, `permUpgrade`, `owns`, `upgradeLevel`, `damageShare` |
| Cannon upgrade | Campaign boss clears 5, 10 and 15 grant cannon levels 2, 3 and 4 respectively. No campaign purchases or drops. Only the last charge interval doubles (48 to 96 frames). Preview and projectile use `giantRadius`. A spent round emits `discharge` for the renderer. The last clear rolls skippable credits before showing the expanding shot and giant tank rewards. | `chargeCannon`, `store/campaign.ts` |
| Guidance | Campaign settings default to 2/5. Player projectiles correct toward the nearest grounded enemy ahead within five cells, capped at a slope of level/25 relative to launch or ricochet. Native homing missiles keep their own steering. Beams and flames use ray or area tests. | `guideShot` |
| Campaign reserves | Enabled by default. Easy uses the authored roster. Normal adds one ordinary patrol per five enemies rounded up, Hard twice that. They arrive after five seconds, then every three seconds. Boss and target escorts are optional kills. Ground repairs and hull upgrades are shared by all difficulties. | `extraWaves`, `campaignMatch` |
| Direct shots | Square hulls include CPU wheels and exclude human wheels. Player shells gain one logical pixel of radius at 64 px per tile. Use swept contact for moving shells. | `weapons.ts` → `shotTarget` |
| Laser sword | Owning the axe, hammer and drill axe forges them into it (`SWORD_PARTS`); the parts found later are coins. One swing clears any block | `forgeSword` |
| Drill axe | Held, like the beam: wears down what is in front every frame the trigger is down | `drill` |
| Edge wall | A black line between two cells (`TanksState.walls`). Stops tanks, shells, beams and blows; only a boss's hull breaks it | `world.ts` walls, `boss.ts`'s `crush` |
| Shop | Stalls behind edge walls, each with one door. The door is shut to a tank that cannot pay; walking in is the purchase, and the price floats up from the tank as a winged banknote (`pay` event). Enemies of a stage never buy | `stallOffer`, `buy` |
| Coins on screen | Every payment (a stall, a cart fare) floats "−n" beside a winged banknote (`fx-cashWing`), every coin picked up "+n" beside a coin; several close together add up (`earn` / `pay` events) | `pickups.ts`'s `earn`, `pay`; `render.ts`'s `coins` |
| Turret | Shoots at every tank alike; destroyed for a reward and the loot inside. **It fires what it holds inside** when that flies as a shell — burst, shotgun, ricochet, gatling, homing missile, rocket pod, nuke — that weapon's volley, speed, damage and cooldown (at least `TURRET_RELOAD`), its icon drawn on the base; anything else, its own cannon (owner, 2026-12-14). An HP bar over it like a tank's (`TurretView.bar`) | `stepTurrets`, `turretWeapon` |
| Flamethrower | Special weapon with 480 rounds, eight seconds at one per firing frame. Drawn as a tongue of fire as long as it really reaches (`TankState.flameLen`). **The ground it passes over burns** `GROUND_FIRE_FRAMES` (`TanksState.flames`): a tank that stays in it catches fire, unless it is of the team that lit it. **Nothing catches at once**: a tank in the flame or on burning ground counts `TankState.scorch` up to `FLAME_IGNITE_FRAMES` (half a second) and only then burns; out of it, the count falls a frame at a time (owner, 2026-12-14). **A tree it touches burns** `TREE_BURN_FRAMES` and falls, leaving its loot; `TREE_SPREAD_FRAMES` in, it catches the unburnt trees beside it (owner, 2026-12-14) | `fireFlame`, `stepFires`, `render.ts`'s `drawFlame`, `drawFires` |
| Electric strip | Each strip flickers, then is live for a while, on a cycle of its own | `zapState`, `stepGround` |
| Mud | Each tyre keeps `TireDef.mud` of its speed: 40%, the hover skirt all of it | `driveTank` |
| Water | Only the hover skirt crosses it. A burning tank on it **or next to it** (any of the eight cells round it) is put out | `solidForTank`, `besideWater` |
| Ice | No grip: the stick only nudges momentum, and the tank never drops below a crawl | `slip` |
| Lava | 50 frames on it sets the tank alight; the fire outlasts the lava | `stepGround` |
| Conveyor | Pushes whatever stands on it | `driveTank` (`BELT`) |
| Rails | Driving onto a station boards the cart for $1, or calls it over. **Nothing hurts a tank riding the cart** (`hurtTank`; fire and a live strip wait until it gets off). The cart runs over any tank on the track, but not one on a platform | `enterStation`, `stepCarts` |
| Teleporter | Entering one pad puts the tank on its twin | `warp` |

## The score match

Versus › Mode › Score match (`MatchConfig.score`, `ScoreRules`; couch and online room alike). The
other mode, last tank standing, is everything else in this file.

| Thing | Rule | Where |
|---|---|---|
| Nobody is out | A destroyed tank is back `SCORE_RESPAWN_FRAMES` (3 s) later with the starting kit, its points and a shield, at the corner farthest from every tank and from a crown on the ground. `lives` is not read | `destroyTank`, `respawn`, `quietCorner` |
| HP and armour | Every tank has `ScoreRules.hp` percent of the usual (50 unless the setup says otherwise: 25 / 50 / 75 / 100) | `strength` |
| Points | A kill is one point (`TankState.score`; never for destroying oneself). Kills are still counted apart | `addScore` |
| The crown | Worn by whoever has more points than every other; level with others, it stays where it was. When its wearer is destroyed — by anything — it falls beside the wreck as an item (`Item.crown`) and nobody wears it; picking it up is `amount` points (2, its row of `items.csv`), and after `frames` (10 s) on the ground it is gone. Either way it then goes to whoever leads. The kill of the wearer is still its one point | `crownTheLeader`, `dropCrown`, `takeCrown`, `stepScore` |
| No money | No coins and no money cannon on the map, no shop (a generated arena is built without them; in a drawn level a stall is open floor), nothing from a wreck, a turret or gear already owned, and the cart is free | `moneyless`, `destroyTank`, `collect`, `board` |
| Power-ups keep coming | Every `SCORE_RESTOCK_FRAMES` one appears on an empty cell of dry open ground no tank stands on — an upgrade, a boost, or tyres (`mapgen.ts`'s `powerUp`) — unless `SCORE_RESTOCK_SHARE` of that ground already holds something | `restock` |
| The end | The first to `ScoreRules.target` points (5 / 10 / 15 / 20), or whoever leads when the time is up. Level on points, it goes on until somebody leads alone ("Overtime"). The arena never collapses | `stepScore`, `shrink.ts`'s `limitFrames` |

On screen: a crown over the leader's tank and on its card, points on every card in place of coins,
"First to n" beside the clock, a gold ring round a crown on the ground (it blinks before it goes).
CPUs go for a crown before anything else (`ai.ts`'s `itemValue`).

## The bosses

Stage 5 has one tank with `BOSS_HP` (2000) in the centre of Matador. Stage 10 has three
with `BOSS_GROUP_HP` (1000) each in separate corners of Three Crowns. Their hulls span three
cells (`PlayerSetup.boss`, `BOSS_HALF`). Stage 15 has the giant robot (below).
Each is a `TankState` like any other, so shells, blasts, blows and auto-aim find it through the
usual rules (`rules.ts`'s `bulk` is how much farther out its hit circle reaches) — but `boss.ts`
drives it, not `TankInput`, and what it is doing is its entry of `TanksState.bosses`
(`BossState`: the move, frames into it, the lasers' headings; its draws are keyed `boss:<seat>`).
Several never drive, charge or jump further into one another, and the first attack of each waits
one `BOSS_IDLE_FRAMES` longer than the one before, so they do not all open at once. The HUD has a
slim bar per boss, edged in its hull's colour; the camera holds the player and the nearest one.

| Thing | Rule | Where |
|---|---|---|
| Plating and weak point | No armour. A hit takes `BOSS_FRONT_TAKEN` (1×, owner 2026-12-13) of its damage, unless it comes from within `BOSS_REAR_ARC` headings of straight behind the hull: then `BOSS_REAR_TAKEN`, a `weak` event, a larger orange number and a flash of the core drawn at its back. The robot's weak point is its chest instead (below). Where a shell lands is what counts; for a blast, its centre; for anything else, where the attacker stands. Never frozen or knocked by a hit | `hurtTank`, `weakSpot` |
| Slow | Hull `BOSS_HULL_TURN` and turret `BOSS_AIM_TURN` headings a frame, both under 1: a tank on wheels circling it up close outruns both. 20% faster than at first, its damage (`BOSS_POWER`) 40% higher and its landing (`BOSS_SLAM_DAMAGE`) doubled (owner, 2026-12-13) | `approach`, `turns` |
| Bulk | Flattens every tree, wall, rock, turret and shop stall under it (what they hid or sold stays) and every edge wall it reaches across; wades through water; stopped only by the arena's edge, steel and collapsed ground (owner, 2026-12-14). A tank under it is hurt every frame and pushed out. Its own blasts do not hurt it | `crush`, `trample`, `blocked` |
| Rocket pods | `BOSS_PODS_VOLLEYS` rockets (the rocket pod's) from the far left and the far right of the hull (`POD_OUT`), straight along it: dead ahead, between the two lanes, is safe. Chosen most when the player is in front; the two lanes are drawn during `BOSS_PODS_WINDUP` | `pods` |
| Between attacks | Drives at the player until `KEEP_OFF` away; the main gun fires a charged cannon shell when the turret is lined up, but not at a tank nearer than `GUN_NEAR`. After `BOSS_IDLE_FRAMES` (half that under `BOSS_RAGE_HP`) it picks an attack from the seed, weighted by where the player stands, never the same twice running | `idle`, `gun`, `pickMove` |
| Broadside | The burst (`weapons.csv`) from five guns on **both** flanks: for a player at its side | `broadside` |
| Rockets | Three homing missiles | `rockets` |
| Lasers | Three lines appear one after another, each fixed on where the player is then; a rail fires along each in the same order | `lasers`, `lasersFired` |
| Bombs | Thrown out of its back onto the ground behind it, where its weak point is: for a player behind it. Each arcs through the air `BOSS_BOMB_FLIGHT` frames (`BulletKind.lob`, nothing can shoot it down yet) and only then ticks. Its own blasts never hurt a boss | `bombs`, `stepBullet` |
| Jump | Crouches, leaps to where the player stood (out of reach in the air), lands as a blast `BOSS_SLAM_RADIUS` wide | `jump` |
| Charge | Spikes out while the hull lines up, then straight ahead over everything; ramming the edge leaves it stuck `BOSS_CHARGE_STUCK` frames, back turned | `charge`, `charging` |
| Pillar of light | Only under `BOSS_PILLAR_HP` of its HP and after three other attacks: the longest wind-up (`BOSS_PILLAR_WINDUP`), the turret fixed for its last part, then the aurora `BOSS_PILLAR_HALF` wide, sweeping `BOSS_PILLAR_TURN` a frame. **The sweep picks left or right on its first turn and never turns the other way** (`BossState.spin`; owner, 2026-12-13): a target that gets past it leaves it standing | `pillar` |

**Every attack shows itself first** (`windupOf`, `render.ts`'s `drawBossSigns`): the sectors the
side guns cover, the laser lines, the landing circle, the lane of the charge, light gathering at
the main gun. A new attack needs its sign before it needs its damage. All its numbers are the
`BOSS_*` rows of `objects.csv`; its weapons' own numbers are their rows of `weapons.csv`, scaled by
`BOSS_POWER`. The stage has no time limit unless `BOSS_TIME_LIMIT` says so. The camera holds the
player and the boss both.

## The giant robot (stage 15)

`robot.ts`, on the 25 × 21 Heart Engine map (`Stage.robot`, `PlayerSetup.robot`): **five cells across**
(`ROBOT_HALF`, `hullHalf` / `hitRadius` in `rules.ts`), `ROBOT_HP` (7000), the bosses' plating,
damage share, bulk and rage. Its hull is its body, its turret its head. Every number is a `ROBOT_*`
row of `objects.csv`. Between moves it walks at the player and, when the head is lined up, fires a
**gatling burst** from its eyes: `ROBOT_GATLING_SHOTS` of the gatling's shells (`weapons.csv`: speed,
damage, jitter, cooldown), each eye in turn (`BossState.salvo`). **It has no weak back: its weak point
is its chest** — `ROBOT_CORE_TAKEN` (3×) for a hit within `ROBOT_CORE_ARC` of straight ahead of
its body, and **only while the chest is open, through the sweep and the stomp** (`BossState.core`,
a glowing core behind a hatch that is shut otherwise; owner, 2026-12-15). Each move shows itself
first (`render.ts`'s `drawRobotSign`):

| Move | What happens | Its sign |
|---|---|---|
| Punch | An arm draws back while its lane follows the target within 70° of the hull heading, then holds; the fist flies `ROBOT_FIST_RANGE`, smashing every block, and flies home. Each leg hurts a tank once. In a rage both fists go, `ROBOT_FIST_GAP` apart | the lane |
| Sweep | The eyes glow; the arc (`ROBOT_SWEEP_ARC` either side of the target) is fixed and the eye beam crosses it end to end, the way drawn from the seed, `ROBOT_SWEEP_DAMAGE` a frame. Below 10% HP the eye beam completes a full turn at the maximum player aurora width. Chest open | the arc, its starting edge |
| Stomp | Three rings of shock spread out, `ROBOT_WAVE_GAP` apart at `ROBOT_WAVE_SPEED`, each with three openings (`ROBOT_WAVE_OPENING`): a tank in an opening, or in the air, is passed by. Chest open | the next ring's openings, pale wedges |
| Rain | Marks appear one by one — the first on the target, the rest round it — and a missile lands on each `ROBOT_RAIN_DELAY` later. It keeps walking | each mark filling |
| Whirl | Only for a tank within `ROBOT_WHIRL_REACH`, on any side: both arms stretch out sideways, then the body fires while turning `ROBOT_WHIRL_TURNS` (3) whole turns, with a pause one turn long between layers. It advances toward a target below half HP. Each surviving arm hurts a tank once a turn and smashes the blocks under its fist | a ring at the fists' reach |

Its state is its `BossState`: `fists` in flight, the rain's `marks`, the stomp's and the whirl's `hits`
(the stomp's openings, and the whirl's starting heading, in `aims`), the open chest `core`, the eyes'
`salvo`. A player cannot be the robot.

## Campaign start options

Confirm starts immediately. Stage context (right-click, Info, touch menu) also offers the shop
after controller join and, after the final clear, a giant tank start without a shop. In a campaign
pause, Settings locks difficulty and Stage select returns to the campaign list after confirmation. The shortcuts below require the same unlock.

## The player as a boss (F1, or a held stage)

A cheat (owner, 2026-12-13): **hold F1 while picking a campaign stage, or hold the stage down for
5 s** (a touch screen has no F1; `src/cheats.ts`'s `playAsBoss` and `bossHold`, a red bar fills
from the second second) and the player's seat is a boss (`campaignConfig`'s `asBoss`: `HERO_HP`
1000, `HERO_ARMOR` 100 that grows back like a tank's, `BOSS_POWER`, no coins or kit) against the
stage as it is — on stages 5, 10 and 15, boss against boss. It takes hits as every boss does: 1× from the
front, `BOSS_REAR_TAKEN` on its back. **A stage cleared as a boss leads to the next one as a boss**
(the result panel's Next stage). It starts a cell in from its own corner. It is the same tank and
the same moves as the CPU's boss (`boss.ts`'s `hero`, `isHero`), driven by its `TankInput`:

| Input | Does | Where |
|---|---|---|
| Stick | Turns the hull at `HERO_HULL_TURN`, drives at `HERO_SPEED` once it nearly faces that way; not during lasers, the jump or the pillar | `drive` |
| Aim / auto-aim | Turns the turret at `HERO_AIM_TURN` | `hero` |
| Swap / swap back, or a tapped icon (`weaponPick`: its HUD card, or the touch controls' row, which show its armaments instead of weapons) | Steps through / picks its armaments (`HERO_ARMS`): main gun, broadside, rockets, lasers, bombs, rocket pods, jump; swap back held `BACK_HOLD_FRAMES` picks the main gun. It picks up no other weapon | `hero` |
| Fire | The armament picked: the main gun’s charged shell three times as often as the CPU boss, or that attack with its wind-up. The broadside fires ten shots from each of its five ports per flank at double range. Lasers lock along the turret; the jump leaps `HERO_JUMP_RANGE` tiles along the aim (nearer if that landing is blocked), then waits `HERO_JUMP_COOLDOWN` | `hero`, `mainGun`, `landing` |
| Dash | The charge, straight ahead after `HERO_CHARGE_WINDUP` (the stick may still bring the hull round); `HERO_CHARGE_COOLDOWN` | `charge`, `chargeWindup` |
| Special | The pillar of light along the aim; `HERO_PILLAR_COOLDOWN` | `pillar` |

It never runs `stepTank`: it picks up only the money it drives over (`gatherCoins`; owner, 2026-12-14)
and buys nothing — it flattens stalls, blocks and shop walls it drives into, as every boss does. After an attack it stands only
`HERO_RECOVER` frames. The HUD gives it a card of its own (`GameScreen.renderHeroCard`); a stage cleared
as a boss opens the next one but records no coins or gear (`recordClear` without a tank).

## The balance files

Every number that is a matter of balance is in `game/assets/tuning/`, one CSV each — edit them in
any spreadsheet. Each file's top lines (`#`) say what every column means and its unit (frames at
60 per second, tiles, tiles per frame).

| File | One row per |
|---|---|
| `weapons.csv` | weapon: slot (attack / special / melee / bomb — `tuning.ts`'s `SLOT_KINDS` says which kinds each takes), ammo, cost, cooldown, damage, damage to tree / brick / rock, flight and acceleration, volley (shots, spread, pellets, parallel, jitter, back), burst, splash, stun, recoil, price. Rows `cannon+1`, `cannon+2` are the upgraded cannon's charged shots (`charge` = frames to charge) |
| `tires.csv` | tyre: speed, turn rate, acceleration, grip, water, mud, ram, dash cooldown, price |
| `items.csv` | item: price, money, amount, duration, and `max` — how many of an upgrade one tank can stack. The `crown` row: the points it is worth and how long it lies |
| `objects.csv` | everything else, `key,value,note`: the tank, hit stop and knock, block HP, loot, match flow, auto-aim, hazards, turrets, the cart, the money cannon, dashes, enemy grades, the score match, the boss |

- **Read before anything is on screen** (`src/tuning.ts`'s `loadTuning`, from `mountGame`), and
  **again on F5** during play — Ctrl+F5 still reloads the page. Weapons, tyres, prices and most
  numbers change at once; a tank's HP and a block's HP are set when the match is built, so they
  change from the next match.
- **All four files are checked first.** A mistake — a cell that is not a number, a row missing,
  an id twice — changes nothing and shows the file and line in red. At start it stops the game.
- The tests read the same files from disk (`test/tuningSetup.ts`). A test about a number reads it
  from `TUNE` / the def, never a literal copy of the CSV.

## The balance lab

`pnpm lab` (in `game/`; `game/lab/`) plays whole CPU-vs-CPU matches with no renderer: a minute of play steps in about a
tenth of a second, and duels spread over every core. The arena is `LAB_RECIPE`: tree, brick, rock and a little
steel, no hazard, no shop, no item. Every seed is played from both corners at CPU levels 2 and 3.
`pnpm lab` alone prints every command.

- **The standard is the shotgun on wheels.** Attack weapons aim at 45–55% against it and against
  each other; the cannon stays plainly weakest (about 20%). Specials, bombs and tools are measured
  as `shotgun+X`, and the specials rank by price (`matrix --list shotgun+rockets,…`).
- `--set weapon.column=value` / `tire.column=value` / `KEY=value` tries a number without touching
  the files; `sweep` tries several. Write the winner into the CSV by hand.
- `save NAME A B --at F` keeps a match's state in `lab/snapshots/` (ignored by git); `from NAME`
  plays it on — `--n 1` exactly, `--n 40` with fresh draws from the same position — under any `--set`.
- `--gap G` starts both tanks face to face G empty cells apart: what melee is for.
- Tyres cannot be judged here: with no item to race for, only agility counts, and the result follows
  the CPU's dodging (racing tyres 55% at level 1, 6% at level 3).
- The CPU is the measuring stick, so a CPU blunder reads as a balance problem. Check one match with
  `trace A B` before changing a number. Hit-scan weapons (beam) depend on aim far more than shells:
  look at levels 2 and 3 apart (`--level 2`).

## Adding content

- **An arena style** — a `Recipe` in `RECIPES` (`maps.ts`): size, block share and mix, and how
  many of each hazard. Versus offers every recipe; a campaign stage is a line in `STAGES`.
- **A picture** — an SVG in `game/assets/icons/`, 96 × 96, named for what it shows (`w-` weapon,
  `t-` tyre, `i-` item, `o-` map object, `fx-` effect, `ui-` the rest). The DOM shows it with
  `icon(name)`, the canvas with `iconTexture(name)`. **Never an emoji**: it is a different drawing
  on every machine. `test/icons.test.ts` fails on an emoji in `src/` or the catalog, and on an icon
  name with no file.
- **A weapon** — its `Weapon` id, its look in `WEAPON_LOOKS`, a row in `weapons.csv`, and
  `assets/icons/w-<id>.svg`. Its
  item, price and how-to-play line follow. A new *kind* of weapon also needs a branch in
  `weapons.ts`'s `trigger`. `slot` = `special` (with `ammo`) makes it a special weapon: a shell, a
  rail or an aurora (`fireSpecial`), and a line in `ai.ts`'s `SPECIAL_RANGE` so a CPU knows when
  to fire it. `melee` is a blow weapon (`toolFor`), `bomb` the bomb slot (`fireBomb`).
- **A tyre** — its `Tire` id, its look in `TIRE_LOOKS`, a row in `tires.csv`, and
  `assets/icons/t-<id>.svg`; a new dash needs a branch in `startDash`.
- **A balance number** — a row in `objects.csv`, its key in `TUNE_KEYS`, read as `TUNE.KEY`
  where it is used. Never copy one into a module-level constant: F5 would not reach it.
- **A campaign stage** — a file in `assets/stages/`, read in file-name order (see The campaign).
- **Something the editor can paint** — terrain: a character in `LEVEL_TILES` and its look in
  `screens/cellLook.ts`. Items appear in the palette by themselves.
- **Any player-facing string** goes through `t()` / `t2()`. `pnpm i18n:extract --game tanks`, fill
  the `tc` column of `locales/all.csv`, then `pnpm i18n:import --game tanks`.

## Controls

**Control profiles name local players.** Choose, save, or rename a profile at the top of its
keyboard seat or gamepad settings. The profile holds the key mapping and the live draft is stored
per assignment. `input.ts` owns migration and persistence.

**Versus join order decides P1, P2, and the remaining corners.** Fire or confirm joins a seat.
Left/right changes its colour until the player confirms. Cancel returns a ready seat to editing,
or stands up from an unready seat. During the countdown any seated player can become unready and
stop it. The host can start immediately. CPU colour and difficulty are set per corner. Start
opens `ChoicePanel`, which also gives a gamepad a route to CPU settings. Match rules open over
the join screen and use `RulesStore` to write couch settings or room data. See `JoinScreen.ts`,
`joinRoster.ts`, and `matchRules.ts`.

**The scheme** (`input.ts`):

| | Pad | Keyboard 1 | Keyboard 2 |
|---|---|---|---|
| Drive — push the way to go | left stick | WASD | arrows |
| Aim (never fires) | right stick | arrows, or the mouse | — |
| `fire` | RT | Space, or left mouse button | / |
| `special` | RB | E, or right mouse button | . |
| `bomb` (the bomb slot) | LB | X, or middle mouse button | \\ |
| `dash` | LT | left Shift | right Ctrl |
| `gear` / `gearBack` (tyres) | d-pad ↑ / ↓ (and Y) | F / C | ' / ; |
| `swap` / `swapBack` (weapon) | d-pad → / ← (and X) | R / Q | right Shift / , |

**Stepping back** (owner, 2026-12-14): `swapBack` and `gearBack` step the other way; held
`BACK_HOLD_FRAMES` (half a second) they put the cannon back in hand, the wheels back on (a boss:
its main gun). A pad's d-pad never drives: controlwrap will not bind the d-pad, so
`inputAdapter.ts` reads it (`ip.dpad`). A saved pad mapping from before keeps its old buttons until
Settings › Controls › Gamepad › Reset to default.

A seat with nothing to aim with shoots the way its hull faces. Keyboards 3 and 4 are IJKL and
the numeric keypad. The arrow keys are keyboard 1's aim keys only while no other keyboard seat is
in the match.

**The mouse belongs to keyboard 1** (`mouseAim.ts`, `inputAdapter.ts`'s `mouseSeat`): the turret
points at the pointer, the left button fires, the right one is the special weapon, the middle one
the bomb slot (it never scrolls the page there) — so during a
match a right-click is not "back" (`GameScreen.onContext`). **The wheel steps through the weapons
(down next, up back) and the side buttons through the tyres (forward next, back previous)** — fixed,
not in any mapping (owner, 2026-12-14: "不能修改"; `MousePointer.take`, `MouseAim.press`). One turn
of the wheel is one step however many events it comes in (`WHEEL_GAP_MS`); the side buttons are read
from `mousedown` (a pointer event misses them while fire is held) and their page back / forward is
stopped on `window`. The wheel no
longer zooms: pinch, or Settings › Controls › Zoom. On the solo seat the mouse rests as
soon as a pad is played, until it is moved again.

**The solo seat** (`SOLO_CONTROLLER`, a campaign stage or a drawn level) is driven by keyboard 1,
every gamepad, the mouse and the touch screen at once. Not by keyboards 2–4: their arrow keys
are keyboard 1's aim keys.

**Touch** (`components/TouchControls.ts`, a seat with `ControllerId.VIRTUAL`, or the solo seat):
the left thumb is one stick, the way to go. The right thumb has an aim stick, fire, the special
weapon, the bomb slot and dash. Here, and only here, the aim stick also fires: a thumb on it has no finger left
for a trigger, and the frame it is let go still aims where it pointed, so a charged shell goes there. Weapons and tyres are picked by tapping their icons (`weaponPick` / `tirePick`). Fire, the special weapon, the bomb slot and dash each fill with a blue disc that grows as their wait (`cooldown`, `specialCd`, `dashCd`) runs out, and is gone once the button is ready (`TouchControls.meter`).
**Both sticks stay where they are drawn** — a thumb anywhere in the square round a stick pushes
away from the stick's own centre; nothing re-centres under the finger (owner, 2026-12-12).
**Where each stick and button sits, and its size, is the player's**: Settings › Controls › Touch
layout (`TouchLayoutPanel`) drags them with a finger or sets them by rows on a pad, kept in
`settings.touch.layout` (`TOUCH_PARTS`, `DEFAULT_TOUCH_LAYOUT`); the weapon and tyre icons stay
bottom centre. With touch controls on, the canvas fills the screen and the camera keeps the
player's tank inside the **middle half** of it (`TanksRenderer.centered`, `CENTRE_BOX`), the map's
edge as close to the screen's as that allows — so near a corner the arena still fills the view
(owner, 2026-12-13).

**On the field** (`render.ts`): every tank carries a tag — P1, P2…; against a stage's enemies
TARGET over each one the stage is won by destroying, BOSS over a boss, nothing over the rest; CPU
in versus (owner, 2026-12-14; `labels.ts`'s `seatTag`) — and its hull has a bright wedge for a nose, so which way it faces reads at a glance.
**An enemy of a stage looks its grade** (`GRADE_LOOK`, the picture only — every tank collides as
the same box): an ordinary one small and bare, a seasoned one with a band across the hull, an
elite broad, plated and with a bigger turret.
Over a tank there is **one bar and nothing else**: HP in green, then armour in white after it, so
the armour is seen to go before the HP does. An item that is lasting gear has a frame that
breathes between 1 and 3 px: **red a weapon, green a special weapon, blue tyres, yellow a
permanent upgrade** (`items.ts`'s `gearKind`, `drawFrames`).

**Hits read at a glance** (`render.ts`): every hit floats its damage up from the tank (`dmg`
events; hits within `DAMAGE_MERGE` frames add up in one number, so a beam shows one rising
figure), red on this machine's tanks; every shot flashes a flame at the barrel's mouth (`muzzle`,
on `shot`, `charged`, `rail`, `turret`). Effects are placed from the confirmed frame `consume`
is handed, never from the last frame drawn.

**The result** (`ResultPanel`) lists every tank: kills, coins, the weapon, special weapon and tyres
it finished with, and for a CPU how strong it was — Weak / Medium / Strong (`strengthLabel`: a
stage enemy's grade, a versus CPU's level).

**The HUD** (`GameScreen.renderCard`): every bar is labelled — HP, Armour, Energy (what shots
cost). Against a line-up of enemies only the player has a card, a wide
one with large weapon and tyre icons; the enemies are one number, "Enemies left" — against the
boss, its HP bar and where its weak point is (`renderBossBar`). A free-for-all has a card per corner.
Under a card, a strip lists the blow weapons owned ("Melee", `renderTools`), lit while one swings.

**The pause menu** has Controls (the same panel as Settings › Controls); on Resume the zoom and the
touch layout are applied again (`GameScreen.applyControls`). **Settings** has Difficulty and Full
screen — a button that says what the screen is doing, never a saved wish: a browser may refuse
(a pad press is not a gesture it trusts).

**Menus are centred.** `app-list` and `app-hori` fill their host (`w-full` inside), so a list's
buttons span the width its screen gives it; a fixed-width list inside a wider panel takes
`mx-auto`.

## The level editor

Main menu › Level editor (`LevelsScreen` → `EditorScreen`, menu in `EditorMenu`). The palette on
the left is never taller than the screen: its brushes scroll, and the one picked is kept in view
(`EditorScreen.updated`). Levels live in
`store/levels.ts` (at most `MAX_LEVELS`, what the list shows without scrolling) and every change
is saved as it is made. They are played from Stage select › My levels against the level's own
enemies, and from Versus (`Levels by` › `My levels`, then the level) as a free-for-all arena.
`levelShelves()` is the list of whose levels can be played; online, each player in a room will
add a shelf.

The editor menu changes level-wide settings (`LevelDef.options`, `levelOptions`):

| Option | Effect | Where |
|---|---|---|
| Versus CPU behaviour | Fight or stand still as sandbags. Applies to CPU seats only, with the match's regular victory and lives rules | `options.versusSandbag` |
| Armory in the pause menu | The pause menu has Weapon / Special weapon / Bomb / Tyres rows; resuming hands them out through `TankInput.weaponPick` / `.tirePick`, which `MatchConfig.armory` lets grant gear not owned. A pick waits until its tank is alive and the match is in play (not the countdown) | `PausePanel.armory`, `GameScreen.takeArmoryChoice`, `armory` |
| Developer panel | **F1 in the pause menu, offline only** (owner, 2026-12-15; `cheats.ts`'s `onF1`): the armory rows on the seat of whoever paused, in any match, plus Endless HP and Endless special. They travel as `TankInput.dev` (the `Dev` bits, wire byte 6) into `TankState.dev`: `Dev.armory` lets the picks grant anything, `Dev.hp` makes `hurtTank` do nothing, `Dev.rounds` refills the special weapon when its last round is spent (the aurora then pours only while held). It stays open for the rest of the match | `PausePanel.armory`, `GameScreen.gearSeat`, `Dev` |
| Starting coins | 0 / 30 / 100 / 999 | `PlayerSetup.money` |

The editor holds no `domgameui` controls: the grid has its own cursor, read in `captureInput`, so
a pad draws alone — d-pad moves, confirm paints (held, it draws a line), cancel erases, the
shoulder buttons pick the brush, `info` the kind of brush, escape opens the menu. A mouse or a
finger presses cells and palette buttons. Rails (`+`, `X`) and enemy starts (`E`) are brushes
too. The wall eraser clears the four shared edges. Teleporter arrows follow placement order
and close the loop; older maps without an order use reading order. A lone pad is floor.
Track that is not part of a whole station-to-station line plays as floor.

Placing or confirming a campaign enemy marker opens `EditorEnemyPanel`. The same cell is its
spawn and respawn point. The enemy can wait for elapsed play time and permanent defeats. Its
type, HP, weapon, damage and victory role travel in `foes`, with an optional respawn for foes
that are not required. Bosses use their own attacks. Legacy stage files can still define foes
outside the grid. Regular versus takes its seats from the join screen. The editor’s versus test has one human and
0–3 CPUs in free-for-all or two teams. With no required opponent the test stays open while the
player is alive. Placed enemies form a hostile faction of their own.

Item brushes are grouped by category. The eraser clears the cell's item and **Clear all items**
in the menu clears the item layer, including hidden loot and offers. A fixed turret marker
stores its direction and interval in `fixedTurrets`. Fixed heads are orange squares and tracking heads red circles. The item on its cell is its weapon,
including special, bomb-slot and melee weapons. It drops that item on destruction. A fixed
turret without a weapon does not fire. Aurora warns for half a second before each pulse.


The menu's **Export JSON** downloads the level in the stage file's layout (and puts it on the
clipboard); **Import JSON** replaces the level with a file. The level list's **Copy that stage**
puts a copy of a campaign stage on the shelf — draw on it, export it, drop it into `assets/stages/`.

## The campaign

Fifteen stage files in `game/assets/stages/` (owner, 2026-12-14: made once, then edited by hand — a
stage never changes between plays). Each is a `LevelDef` laid out a map row to a line
(`levelJson`); F5 reads them again. `parseLevel` checks a file, naming it, before anything is
played. What a file holds beyond a drawn level:

| Field | Means |
|---|---|
| rows `1`–`4` | where up to four players start, side by side (co-op) |
| rows `E` | where its enemies start and come back |
| `foes[]` | `level`, `hp` (a boss: 0 = the balance files'), `after`, and any of `sight` (`line` / `circle`), `respawn`, `target`, `spawn` (an `E` by its order), `weapon` / `special` (by key), `boss`, `robot` |
| `rules` | `win` (`all` / `targets`), `timeLimitSec` (0 = none), `shop` — the item keys the shop after this stage is cleared sells (none after the last) |
| `meta` | `format`, `game`, `note` (stage select's line), `author`, `exported`, `version` — for people |

Each clear stocks a new counter for the next stage first. Show that stage's `meta.note` in
the shop and at selection. Keep names and notes in the locale CSV when extracting dynamic keys.
Stages 1–4 teach breaching, tools, timed strips and the eastbound mud sprint.
Stages 6–9 layer six river rail lines, quarry seams, conveyors and lava. Stages 11–14
combine portals, ambushes, a northbound triple-shot ice run and a 63-room maze.
Every fifth stage is a boss arena packed with supplies. Keep a free route to every
marker and shop door. Floor supplies include repairs, MP and timed boosts. Weapons
and tyres come from stalls, turrets and armed foes. Non-respawning elites drop attack
upgrades. Campaign wrecks may replace consumables when there is no empty ground.
`test/stages.test.ts` checks the route, economy, waves and editor round trip.

**Together** (Stage select › Players: together; not on a phone): the stage opens `JoinScreen`
(`CoopSetup`) — fire to join, then Start — then the stage with every player on their own controller as one team, a HUD card each. The stage is lost only
when every player is down. The shop after it has a column per player.

**The match screen always has an on-screen pause button** — a touch player has no Start button,
and a mouse player should not need the keyboard to stop.

The camera (`render.ts`) shows the whole arena when it fits at `CELL_PX × zoom`; otherwise it
follows this machine's tanks and zooms out only as far as keeping all of them on screen takes.
Pinch changes the zoom (the mouse wheel is the weapons). Shots and hits of this machine's tanks shake the screen;
a hit also glows red at the screen's edge.

## Online

Main menu › Online. **There is no game server**: the host's page is the room, players reach it
over WebRTC, and a small HTTP service (`libs/netkit/netsignal`, `SIGNAL_SERVER` in `src/identity.ts`)
lists the rooms and passes the two descriptions a WebRTC connection needs. How the connection
works: [online-rooms.md](../multiplay-template/docs/online-rooms.md).

| What | Where |
|---|---|
| The lobby, the room's settings, starting a match | `src/net/online.ts` |
| The list of rooms; what a new room is | `screens/OnlineScreen.ts`, `screens/CreateRoomPanel.ts` |
| Room links and codes, passwords | `screens/roomLink.ts` |
| TURN and server settings, manual connection, what each failure says | `screens/manualConnect.ts` (panels: `connectpanel`) |
| The room: who plays, Start, the invite button, the menu | `screens/JoinScreen.ts` |
| The room's rules, two tabs, over the room | `screens/MatchRulesPanel.ts`, `screens/matchRules.ts` |
| The match | `screens/GameScreen.ts`, handed a `session` |
| The player panel, leaving, "joined / left" notes | `src/net/roomPanel.ts` (panels: `roompanel`) |
| Default server, and which rooms are this game's | `SIGNAL_SERVER`, `ONLINE_GAME_ID` in `src/identity.ts` |

- **The online screen is two columns** (owner, 2026-12-15): what the player can do on the left (open a
  room, name, connection details, manual connection, back), the rooms in a scroll box of their own
  on the right. Rooms never go into the menu: there may be hundreds.
- **Manual connection needs no server** (owner, 2026-12-15): an invite (link, QR code, text) goes to
  one friend, their reply code comes back. A link (`#join=`) opens the game straight on it.
- **A room on the server is shared by one link, with no reply** (owner, 2026-12-15): the host's button
  copies it (the bare code in Electron), it is good for any number of friends, and it opens straight
  into the room. Inviting one friend with a reply code is for manual connection only.
- **Opening a room asks first** what it is (`CreateRoomPanel`): its name, public or private, and for a
  public one a password. A private room is in no list; its link stands in the room. The server
  checks the password, and gives out no address before the right one.
- **A code is pasted, never typed**: a read-only box and a paste button; a wrong format shows only a warning.
- **Tab is reserved** for the player panel. Gamepad Select uses the same roompanel gesture. A tap toggles it,
  and a hold shows it until release. The microphone button in the panel handles push-to-talk.
- **Every person at a machine plays** (root AGENTS.md 26). A room is `JoinScreen`, the same screen
  as couch versus. Seats travel in member data with their controller, profile name, colour and
  ready state and team. The host records the order of first joins in room data. A phone offers one seat,
  `SOLO_CONTROLLER`. CPUs fill the remaining corners. Ready players can move left or right from
  their own seat to CPU and empty slots when their machine can edit them.
- **Two teams** adds a team choice between colour and Ready. Defaults alternate by corner,
  either team needs at least one tank, and score matches sum the tanks' points by team.
- **The host starts by hand** after at least one player joins and everyone seated confirms.
  A machine with nobody seated watches the match if spectators are allowed.
- **A room outlives its matches** (owner, 2026-12-15). Pause › Back to the waiting room takes a guest
  back alone; from the host it ends the match for everyone. Nobody leaves the room either way. A room
  can be joined during a match: the newcomer waits in the room for the next one.
- **The player panel** (Tab, CapsLock or a pad's Select, on every online screen): who is here and on
  which machine, ping, voice. The host removes players, mutes them for all, turns voice off, and sets
  delay and rollback (automatic unless set). Everyone mutes for themselves.
- **A host that leaves chooses who takes over, or closes the room.** Between matches only: the panel
  says to end the match first.
- **The room's settings are room data** (`setup`: the same `VersusRules` — mode, points to win, HP —
  as the couch setup, `screens/versusRules.ts`), written only by the host and read by everyone,
  the host included. A drawn level is the host's alone until the match starts: it travels inside
  the config the session sends.
- **How the match travels is the host's** (root AGENTS.md 27): Rollback (on), UDP (on) and Input
  delay (Auto, or a number of frames) are room settings (`RoomSetup.rollback/udp/delay`), applied
  in `takeStart` (`NET_DEFAULTS`, `DELAYS`). Input also goes reliably whatever they say.
- **Names online are `<machine>-<profile>`** (`onlineName`). The local join card also shows a
  pad's model. The profile name travels in seat data (`n`) and the match announcement supplies
  `PlayerSetup.name` for the HUD and results. Couch versus uses the profile name directly.
- **A match starts from one room write** (`match`). It records the participating machines,
  ordered seats and colours, and CPU choices. Each peer maps its own local controllers to those
  corners and receives the authoritative match config from the host.
- **`GameScreen` has one frame loop for every match**: `MatchRunner`. Alone it samples and steps;
  with a session it waits for the other machines' inputs. Sound, the hit flash and the result come
  from confirmed frames (`present`); the picture is the newest frame.
- **A pause is everybody's.** Any machine asks; all stop on one frame; the player who asked, or
  the host, resumes.
- **A player who drops off the network is waited for**, as long as the host set in the room
  (`RoomSetup.wait`, one of `WAITS`; 10 seconds unless changed; owner, 2026-12-15). The match stops, and
  after 2 s of silence `GameScreen` counts the wait down (`renderMissing`). Back in time: it goes on.
  Too late: it goes on without them, and they return to the room for the next match. `takeStart` gives
  the match that wait, `stand` gives it to the lobby (`resumeMs`): both read the same room data.
- **Who is out of contact** is `isAway(id)`. The room, the join screen and the player panel all show it,
  and nobody starts a match while somebody who joined is away (`joinProblem`).
- **Only a connection through a TURN server is marked** (badge `TURN` in the player panel; owner,
  2026-12-15). Every other route shows nothing.
- **Losing the connection is never called leaving**: `roomOverText` for this machine, the panel's notes
  and `GameScreen`'s for the others. `pathProblem` says why a join found no way.
- **The host's page owns the room.** A host closing it ends the match. Once the disconnect
  grace period expires, the host's chosen policy applies: idle, pause, AI, or remove (last-tank
  mode only). The host can enable reopen-and-return for listed rooms. A guest with a valid
  ticket returns through normal admission and takes their old seats at a synchronized checkpoint.
- **Room browser**: listings open directly. A guest saves the host from the player panel. Saved
  hosts follow the host's public player ID to new public rooms. A known private invite can be looked
  up by its existing room code. The room-open alert rings while the Online screen polls.
- **Room address and identity**: the web address carries the current invite during the lobby and
  match. Reopening the host's own room address opens the host form. A second tab cannot enter that
  host's active room. The signalling service issues a public UUID on first connection, stored per
  browser profile. With Steam available, use the signed-in Steam ID. Keep the separate lobby
  identity token private.
- **Room management**: hosts can lock admission, post an announcement and cancel a countdown.
  A seated guest can cancel the countdown by becoming unready. Hide room management during
  countdown and play. Between matches, hosts can change visibility, password and invitation. A replacement code
  revokes the current invitation. Guests can suggest Replay from results. Only the host starts it.
  Replacing a local controller keeps the simulation seat and peer ownership intact.
- **Tank's desktop shell uses WebRTC.** Pong's Steam lobby adapter is the reference for Tank's
  future native Steam transport.
- Bump `ONLINE_GAME_ID` (v22 now) when the wire changes (`TankInput`, `MatchConfig`, `RoomSetup`, the
  simulation's rules): two builds that would desync then stop seeing each other's rooms. The balance files
  need no bump: rooms are listed under `ONLINE_GAME_ID.<tuningFingerprint()>`, and F5 does
  nothing while this machine is online.

### Stage 15 robot hands

The robot tracks 2,000 HP per hand. Hits use the hand's simulated position, including in flight.
Each lost hand stops its matching punch, finger laser, detached beam and whirl contact. The robot can
still fire from its body. Twelve missiles alternate shoulders over 90 frames. Each deals half the ordinary missile damage. All homing missiles
eject sideways, then accelerate to cruise by frame 120, with turning proportional to distance.
Each hand fires five parallel beams. Below half HP the hands can detach. A detached hand holds its
aim and shows its lanes for 60 frames before damage starts. Once its beam ends, its next shot is
scheduled two to four seconds later, with at least 90 frames between the starts of the two hands'
warnings. A punch or whirl recalls the hands. See `robot.ts` and `robotHands.ts`.

## Verifying a change

**Publish the web build to the `tank` branch of Cloudflare Pages project `domgamenetkit`.**
First bump `game/package.json`'s `version`. Run `npm run deploy:live` in `game/` to build and deploy.

The branch alias <https://tank.domgamenetkit.pages.dev/> stays stable across releases and is
allowlisted for TURN on the Vercel signalling server. See the
[optional TURN setup](../../libs/netkit/netsignal/README.md#optional-cloudflare-realtime-turn).
The legacy R2 Worker remains available for browser saves tied to its origin.

`pnpm --filter tanks typecheck` and `pnpm --filter tanks test`, then play it: campaign stage 1 to
a win, stage 5 (the boss) through each of its attacks, a four-tank versus match joined from two controllers, pause and resume from both a keyboard and a pad — and once with
the title screen *clicked* and the match played on a pad. Draw a level on a pad alone, test it,
and play it from both Stage select and Versus. Check a phone-sized touch screen: the whole screen
must be visible with the browser's bars showing (the web shell sizes itself in `dvh`). A new screen or panel goes into
`test/padReachability.test.ts`.

Online: a change to `src/game/**` or to how `GameScreen` drives the runner is not done until
`test/matchLab.test.ts` passes. By eye it takes two browser windows (or two machines): one opens
a room, the other joins, the host starts; pause from the guest; close the host's window. For a
signalling server of your own, `node libs/netkit/netsignal/server/main.ts --port 9100`, then
Online › Connection details › `http://localhost:9100` in both.

## Why the extra level

A game grows packages of its own — a level editor, a shared rules module, an asset pipeline — and
those are nobody else's business. Putting them under one git root of its own keeps them together and
out of the framework, while `pnpm-workspace.yaml`'s two-level `games` glob still links them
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

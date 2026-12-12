# Progress — tanks

Where the work is. Replace this entry at the end of each task; detail lives in
[AGENTS.md](AGENTS.md).

---

## 2026-12-12 (8) — worn blocks, gear frames, auto melee, claw reach, new HUD, shrinking arena, enemy loot rules

**Done** (tests 406 → 431; rules are in AGENTS.md › The rules in one table, › Controls):

- **Blocks show their wear**: a tree loses leaves, a wall loses bricks, a rock cracks (4 looks each).
- **Gear frames**, breathing 1–3 px: weapon red, special weapon green, tyres blue, upgrade yellow.
- **Auto melee**: up against an enemy, fire swings the owned axe / hammer / drill axe / laser sword.
- **Claw** takes the item one cell ahead, across water too.
- **HUD**: labelled bars (HP, Armour, Energy, Supply). A stage shows one wide player card and an
  "Enemies left" count instead of enemy cards. Over a tank: one HP + armour bar only.
- **Menus centred**: lists fill their width (main menu, stage select, result, pause).
- **Time limit**: every stage and drawn level lasts 2 minutes; the last 30 s the arena blows up
  ring by ring and destroys any tank on a ring that goes. Versus uses its own time setting the
  same way. The old overtime damage is gone.
- **Touch**: both sticks are fixed in place; the camera keeps the tank mid-screen.
- **Enemies of a stage**: never buy; ordinary take nothing, seasoned take weapons (no special),
  elite take everything but money. Rewards 10 / 25 / 50.
- **Wrecks drop all picked-up gear and upgrades.** Coins carry over to the next stage.
- `ONLINE_GAME_ID` → v3. zh-Hant catalog complete (396 / 396).

**Deployed** to <https://tank2004.vercel.app> and pushed.

**Verified** in headless Chrome against a production build (scratch scripts, not kept), desktop
1280×800 and phone 844×390 with touch: menu / stage select / result centred; stage 1 driven and
fired with real keys; block wear and frames on screen; the whole 30 s collapse watched to the
end with no error; stage clear with 37 coins → stage 2 started with 37; versus HUD with four
cards; on the phone a thumb far from the stick left the stick where it was and drove the tank,
and a tank in the bottom-left corner sat at the exact middle of the screen.

**Not verified, and why.** A real pad and a real phone (headless only). Online play with the new
rules by eye: `matchLab` passes, two windows were not opened this time.

**Decisions taken that the owner did not spell out** — change them in the named place:

- The owner's two screenshots did not reach this session: the HUD and the menus were judged from
  my own captures.
- The collapse takes the whole arena by the time limit, so a stage not won in 2:00 is lost
  ("Time up!"). Ring interval = 30 s ÷ rings (`shrink.ts`).
- A sandbag (practice) level has no time limit (`matchSetup.ts` `levelConfig`).
- Versus keeps its own time setting, with the same collapse in its last 30 s.
- A seasoned enemy takes weapons **only** — no tyres, upgrades or repair kits (`pickups.ts` `takes`).
- Every tank's wreck drops its gear, players' in versus included, not only enemies' (`rules.ts`).
- Auto melee always wins over the weapon in hand when up against an enemy, except with a blow
  weapon, claw, bomb, mine or mortar in hand (`weapons.ts` `NO_TOOL`).
- Carried coins: the best amount each stage was cleared with (`ResultPanel.ts`).
- On a phone the player's card stays small: the kit is on the touch controls.

**Next.** Owner plays it on a real phone and pad, then tunes `objects.csv` (`SOLO_TIME_LIMIT`,
`SHRINK_FRAMES`, `FOE*_REWARD`). Then entry (7)'s open item: redeploy `netsignal`.

## 2026-12-12 (7) — balance in CSV files (F5 reloads), drawn-level rules, upgrade limits

**Done** (tests 385 → 406; details in AGENTS.md › The balance files, › The level editor):

- **Balance in four CSVs** under `game/assets/tuning/`: `weapons.csv`, `tires.csv`, `items.csv`,
  `objects.csv`. Read before the title screen; **F5 reloads them** mid-match. A mistake changes
  nothing and names the file and line. The shipped files hold exactly the old numbers (the
  replay tests still pass unchanged).
- **Upgrade limits** (`items.csv` › `max`): hull, energy tank, generator 5 each, cannon 2. Two new
  upgrades: 🎖️ attack (+15% damage a level, max 3) and 🪖 armour plating (+10 armour, max 3), in
  blocks and shops.
- **A drawn level's rules** (editor › Menu): enemies as **sandbags** (stand still, come back when
  destroyed), an **armory in the pause menu** (any weapon, special weapon, tyre), **starting
  coins**.
- Online rooms are split by the balance files' fingerprint; F5 is off while online.
  `ONLINE_GAME_ID` → v2.
- The editor menu and the armory pause menu scroll on a short screen.

**Verified** in headless Chrome against the dev server (scratch scripts, not kept): editor options
set and kept; test play with sandbags (they stay put, a heavy shell wrecks one, it comes back);
the armory hands out heavy cannon + homing missile + treads; heavy cannon damage edited 26 → 5 in
`weapons.csv`, F5, the same shot then took 5 HP; a broken cell shows a red line naming
`weapons.csv line 17`. Desktop 1280×800 and phone 844×390.

**Online: database ready, server not redeployed.** `netsignal.vercel.app` had no database, so
every room call answered 503 ("The online service is not available right now."). Now:

- `libs/netsignal` has a `PostgresStore` on Neon's HTTP SQL endpoint (one `fetch`, no driver),
  passing the same store conformance suite as Memory / Redis against a real Neon database.
- Neon project `netsignal` (HereSplash org, aws-us-east-1) holds its tables
  (`pnpm migrate:postgres`); Vercel `netsignal` has `DATABASE_URL` (production, sensitive).
- **Not live yet:** Vercel blocked the deploy — "the commit author doesn't have permission". The
  CLI sends the git author `hocti@hotmail.com`, which the Vercel account does not know. Owner:
  add that e-mail to the Vercel account (or commit as the account's e-mail), then
  `pnpm run deploy` in `libs/netsignal`. `/api/health` then says `"ok":true,"store":"shared"`.

**Not deployed.** The build is fine (`GAME=tanks npx vite build`, checked locally: title, stage 1), but this session was not allowed to run `vercel deploy … --project tank2004`.

**Not verified, and why.** A real pad on the new pause rows; the packaged Steam build reading the
CSVs (it loads files over `file://`; dev and web are fine).

**Decisions taken that the owner did not spell out** — change them in the named place:

- Upgrade maxes 5 / 5 / 5, attack +15% ×3, armour +10 ×3, their prices (`items.csv`).
- Sandbag mode leaves out the enemies that would roll out later (`matchSetup.ts` `soloPlayers`).
- A sandbag's wreck still drops coins — an endless coin supply for trying the shops.
- Level rules apply to single player only; Versus on a drawn level ignores them.
- Help lines that quote a number ("Double damage for 10 seconds", "3 rounds") do not follow the
  CSVs yet.

**Next.** Owner: let Vercel accept the git e-mail and run `pnpm run deploy` in `libs/netsignal`; then play online between two machines. Then tune the CSVs; then entry (6)'s list.

## 2026-12-12 (6) — online play: rooms, WebRTC between players, rollback netcode

**Live:** <https://tank2004.vercel.app> — deployed with this entry and entry (5). **Online does
not work there yet:** the signalling server at <https://netsignal.vercel.app> has no database, so
the Online screen says "The online service is not available right now." until the owner adds one
(Vercel dashboard › `netsignal` › Storage › Upstash Redis, then `pnpm run deploy` in
`libs/netsignal`). Nothing in the game needs redeploying for that.

**Done** (tests 370 → 385; how it works is AGENTS.md › Online):

- **Main menu › Online**: the list of open rooms, Open a room, Change name, Server.
- **The room**: up to four machines, one tank each. The host sets map (generated arenas or a
  level they drew), time limit, lives and CPU tanks, and starts.
- **The match runs on `@hocti/netplay`**: `GameScreen`'s own frame loop is gone, replaced by
  `MatchRunner` for every match, online or not. Pause is shared; a guest leaving leaves their
  tank standing; the host leaving ends the match with a notice.
- `test/matchLab.test.ts` plays whole networked matches on a simulated lossy link (rollback, a
  CPU brain re-simulated, a pause whose state crosses the wire, a machine dropping out): no desync.
- zh-Hant catalog complete (374 / 374).

**Verified** in two headless Chrome windows against a local signalling server (screenshots in
`docs/online/`): open a room, see it listed, join over real WebRTC, start, both machines advance
together at 60 fps, a pause from the guest stops both on a byte-identical state, resume, and the
guest is told within a second when the host's window closes.

**Not verified, and why.**

- **Result › Back to the room › a second match**: a match takes minutes to finish by itself. The
  host's half of it is unit-tested (`test/online.test.ts`); nobody has watched it.
- **Two real networks.** Both windows were on one machine. Players behind a symmetric NAT (some
  mobile and office networks) cannot reach a host: there is no TURN relay.
- **A hidden host window.** Headless windows always get frames (root AGENTS.md rule 17).
- Everything entry (5) lists.

**Decisions taken that the owner did not spell out** — change them in the named place:

- One tank per machine online, driven by every controller on it (`net/online.ts` `takeStart`).
- No ready button: the host starts when they like (`RoomScreen.ts`).
- Seats read "Player n" in a match; names show in the room only (`labels.ts` `seatLabel`).
- A room has no password.

**Next.** Add the database to `netsignal`, redeploy it, and play it between two homes. Then
entry (5)'s list: a real pad, a real phone, balance.

## 2026-12-12 (5) — self-turning treads, special slot, armour, enemy grades, wreck loot, press-to-join

**Deployed** with entry (6).

**Done** (tests 340 → 370; rules and controls are written up in AGENTS.md):

- **Driving.** The stick is the way to go on every tyre; tank-steered tyres turn their hull
  toward it by themselves. The turret-turn buttons are gone.
- **Controls.** Pad: LT fire, RT dash, LB tyres, RB weapon, R3 special, right stick aims without
  firing. Keyboard 1: arrows aim without moving the tank; the mouse aims, left button fires,
  right button is the special weapon.
- **Controllers are K1–K4 / G1–G4, not players.** Settings › Controls no longer assigns P1–P4; it
  opens a key-mapping panel for the keyboard seats and one for gamepads (ported from
  `games/multiplay-template`, without named profiles). Versus: whoever presses fire first on the
  join screen is P1. The solo seat is keyboard 1 + every gamepad + mouse + touch.
- **Special slot**, empty at the start. Railgun (3), homing missile (4), nuke (1) and aurora
  (100) are special weapons now: own trigger, no energy, gone when spent.
- **Armour**: 30 on top of 70 HP, hit first, grows back. Enemy grades: ordinary 0 armour / 50%
  damage, seasoned 10 / 75%, elite 30 / 100%; elites only in stages 6–7. Enemy HP cut by about
  a third.
- **Loot.** A wreck drops its reward (and sometimes a repair kit) on the ground. Blocks break
  in 4 cannon shells instead of 10 and more often hide an upgrade, a repair kit or one of three
  new timed boosts. Shop prices halved.
- **On the field.** P1 / P2 / CPU tags over every tank, a bright nose on the hull, an armour bar.
- zh-Hant catalog complete (325 / 325).

**Verified** in headless Chrome over CDP (scratch scripts, not kept): campaign stage 1 with mouse
aim, click to fire, right-click special, arrow-key aim; Settings › Controls › Keyboard; versus
with K2 joining before K1 (K2 became P1), countdown, match, pause; treads turning by themselves;
phone 844×390 with touch — stick, special button.

**Not verified, and why.**

- **A real gamepad**: none in a headless browser. The pad mapping (LT / RT / LB / RB / R3), the
  gamepad mapping panel and joining versus from a pad are untested on hardware.
- **Balance is a guess**, more than before: every number above is a first value.

**Decisions taken that the owner did not spell out** — change them in the named place:

- Keyboard special is E (K1) and `.` (K2); R / F stay weapon / tyres (`input.ts`).
- With nothing aiming, the turret faces the way the hull does (`stepTank`).
- On touch the aim stick still fires (`TouchControls.ts`): a thumb cannot do both.
- A versus CPU is full strength at every level; grades apply to campaign and level enemies only.
- Special supply (the orange bar) is unchanged and still sits behind HP.
- The join screen wants every joined player "ready", then counts down 3 s (`JoinScreen.ts`).

**Carried over.** Online play (waiting for the owner's choice of lobby host); the editor has no
rails, no per-enemy editing, no undo; levels saved before this entry keep their old enemy HP.

**Next.** Deploy, then play it on a real pad and a real phone and tune `STAGES`, `FOE_GRADES`,
the armour numbers and the special weapons' rounds.

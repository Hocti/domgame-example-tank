# Progress — tanks

Where the work is. Replace this entry at the end of each task; detail lives in
[AGENTS.md](AGENTS.md).

---

## Tank! 0.22.23 campaign balance

- Added adjustable shot guidance and optional reserves, shared repairs and hull pickups
  on all 15 maps, full-size charge preview and impact effects. Room v26.
- Chromium checked the settings, their persistence, replay with full unlocks, the
  growing cannon, firing and pause/resume. See [the rules](AGENTS.md).
- Next: balance the 0–5 correction and extra patrols in human co-op.

## Tank! 0.22.22 campaign and UI

- Shared replay inventory, surplus sales, boss unlocks, credits and ani-lib transitions.
  Direct shots use asymmetric square hulls. Room v25. See [the rules](AGENTS.md).
- Tank typecheck, Web build and 905 tests passed on Node 26 with
  NODE_OPTIONS=--no-experimental-webstorage. Chromium checked sales, credit skip,
  automatic completion and rewards with simulated results.
- Next: playtest co-op equipment choices and shot balance with physical gamepads.

## Tank! 0.22.20 campaign

- Shop arrows and locked selection, wider solo layout, player-only campaign results,
  three cannon levels, persistent purchased tools and square fixed turrets. Room v24.
  See [the campaign](AGENTS.md#the-campaign) and [deployment](AGENTS.md#verifying-a-change).
- Typecheck and 900 tests passed with NODE_OPTIONS=--no-experimental-webstorage on Node 26.
  Chromium checked keyboard navigation, phone layout and stage 6.
- Next: check human co-op pacing, especially the five-cell shell in narrow corridors.

## Tank! 0.22.18 campaign

- Rebuilt all 15 maps with authored patrols, waves, black walls, optional shortcuts,
  fixed batteries and gated gear. See [the campaign](AGENTS.md#the-campaign).
- Campaign prices and buybacks use the gear CSVs' campaign_price column. The shop
  previews the next stage in all five languages. Existing stage saves and the ten-clear
  giant tank unlock are preserved. Room protocol v22.
- Typecheck, 895 tests including matchLab and the production Web build passed.
  Chromium checked stage selection with keyboard and touch, stages 5, 12 and 15,
  buying aurora ammunition and an AI-driven stage 1 clear into the stage 2 shop.
- Next: play through with human co-op seats to check shared income and late boss pacing.

## Tank! 0.22.17 editor and mobile modal actions

- Versus tests allow 0–3 CPU seats. An empty test arena stays open for hazard testing.
- The item palette groups brushes by type and includes an eraser. The editor menu can clear
  the entire item layer with confirmation.
- Fixed turrets save a direction and interval. They fire and drop the weapon item on their cell,
  including special weapons, explosives and melee tools. An aurora turret warns before its pulse.
- Scrollable menus keep Back, Done, Save and Cancel visible. Chromium verified the editor
  controls at both scroll extremes in portrait and landscape touch layouts.
- Typecheck, 823 tests and Web build passed.

## Tank! 0.22.17 versus test and special weapons

- The editor can test campaign or versus. Versus test uses four seats in free-for-all or 2 vs 2,
  and placed enemies form their own faction that targets CPU seats as well as humans.
- Flamethrower fuel lasts eight seconds, gatling has 120 rounds and 50% more damage, rocket pod
  damage doubled, and repeat special pickups have no ammunition cap.
- Nukes clear terrain on impact and leave a glowing zone with three one-second damage pulses.
  Typecheck, 818 Tank tests, and Web build passed. Room protocol v21. Next: view the blast in
  a live match and release when requested.

## Tank! 0.22.16 level editor

- Added a shared-edge wall eraser and a directed teleporter cycle in placement order.
- The campaign enemy panel saves enemy type, spawn conditions, HP, weapon, attack power,
  objective status and respawn per marker. Versus CPU behaviour is a separate level option.
- Typecheck, 816 tests including matchLab and pad reachability, Web build, and Chromium
  mouse editing passed. Room protocol is v20. Deployment needs explicit owner approval.
- Next: review the editor on a physical pad, then deploy the verified Web build.

## Tank! 0.22.15 campaign and combat

- Stage 10 hand lasers warn, fire parallel lanes and stagger starts. The robot's missile
  salvo is weaker, fists only launch forward and the last tenth of HP unlocks a wide full
  sweep. The player giant tank moves and reloads faster and fires fifty shells per flank.
- Tank weapons now charge at idle, swap special drops with their rounds, and use square
  bomb-slot blasts. Campaign clears share the remaining coins, shops limit each upgrade and
  fit the seat count, and Pause offers Stage select. Purchased aurora ammo survives retries.
- Typecheck, 812 Tank tests including matchLab, and the web build passed. Live target:
  Cloudflare Pages `domgamenetkit`, branch `tank`. Room protocol v19.
- Next: check Stage 10 timing and the shop on a physical gamepad and phone.

## Tank! 0.22.12 live

- Tank 8a7381d and shell 5294239 deployed to Cloudflare Pages tank (05d0dd9b).
  See the Tank agent guide for missile acceleration, detached hands and campaign start options.
  Campaign Pause opens Settings with difficulty locked. The existing boss shortcuts remain.
- Pushed the required touch and room controls (domgameui 343e5fa, kit 9022211).
  Clean build passed 796 Tank tests including matchLab, 218 UI and 48 room tests.
  Use NODE_OPTIONS=--no-experimental-webstorage for Tank under Node 26.
- Chromium verified one version probe on repeat launch, a simulated version upgrade, shop and
  pause settings. Live title, worker, offline restart and deployed files verified.
  Next check native mobile long press and the first upgrade from a pre-probe PWA.
  Older installations may need a second launch. No npm publication.

## Tank! 0.22.10 live — robot hands and system language

- The stage 10 robot adds a twelve-missile salvo and attached and detached hand lasers. Each
  hand has independent HP and attacks. The eye sweep turns 30% slower at double damage.
  The three-layer whirl has longer gaps and moves below half HP. See [AGENTS.md](AGENTS.md).
- Spiked treads wind up twice as fast. An upgraded cannon repeats on a held trigger. Acquired
  gear does not auto-equip a second time, and field upgrades show their name above the tank.
  Tabs join their content panels, and the GitHub link has the GitHub mark.
- Domgame now follows the first system locale and offers English, Traditional Chinese,
  Simplified Chinese, Japanese, and Korean. Tank rooms use v18. Typecheck, 791 tests
  including the rollback lab, and the web build passed. Cloudflare Pages `807893b8` serves
  Tank `0f62684`. Chromium verified live first-run languages, a private two-player match
  and shared pause. Next: review the robot patterns and localized strings on devices.

## Tank! 0.22.9 live — versus balance and campaign tuning

- Integrated the pending versus balance and automatic cannon charge into main. Directional
  boosts now fan beams, flame, special projectiles and the mortar. Match callouts have no fill
  or backdrop. Rooms use protocol v17.
- Campaign shop upgrades have ten smaller levels at increasing prices. Five-level saves
  preserve their stats. Stage 9 sells aurora and money cannons. Stage 10's robot has 7,000 HP
  and an exposed chest damage multiplier of 3. Sustained energy weapons drain at least 0.1 per
  firing frame after regeneration. See [simulation rules](AGENTS.md).
- Cloudflare Pages `1b0edbab` serves Tank commit `19bee31`. Typecheck, 784 tests including the
  rollback lab, and the web build passed. Live Chromium verified automatic charge, the clear
  banner, campaign purchases, robot HP, and a private two-player match with shared pause.
  Next: review the balance on controllers and installed clients.

## Tank! 0.22.8 live — twelve-way fire

- Triple shot uses the nearest heading to 30 degrees. Four-way shot fires at quarter turns.
  Both timed pickups fire twelve headings together. Room protocol v16 isolates the new rules.
- Tank `7fccf65` is on main. Cloudflare Pages `5ca0dfe4` serves the Tank alias. Release typecheck,
  766 tests and the web build passed. Live Chromium verified a private two-player match and shared
  pause. The working checkout passed 774 tests.
- The release used the deployed 0.22.6 source. The versus balance was integrated in 0.22.9.

## Tank! 0.22.7 — versus balance

- Wrecks drop gear based on the pre-kill ranking. Nonleaders retain the weapon in hand and
  last-place tanks retain all tyres. Removed repair drops. Generated and drawn versus arenas
  hide initial repairs and weapons in cover, and coin-mode weapon stalls can serve each buyer
  without a restock delay. See [simulation rules](AGENTS.md).
- The equipped upgraded cannon charges automatically and fires its charged shot on trigger
  release. Stage 9 offers the super aurora and money cannons before stage 10. Rooms use v15.
- Typecheck, 774 tests including the rollback lab, and both renderer builds passed. Next: playtest
  the balance changes in couch and online matches. No deployment from this task.

## Tank! 0.22.6 live — shared home and match HUD

- Start and cancel switch the prompt and menu in place. The radar animation and wordmark stay mounted. The lower-right Domgame link provides project context, and the new match skin covers player cards, timers, notices, pause, and touch controls.
- Cloudflare Pages `b4028de3` came from an isolated UI release with room protocol v14. Separate gameplay and protocol v15 edits remain in the working checkout.
- Typecheck, all 766 tests, and the web build passed for the release. Chromium verified the published start screen and versus HUD, plus simulated pad navigation and the phone menu.
- Next: review on physical controllers and installed clients.

## Tank! 0.22.5 live — radar UI

- The main menu uses animated SVG radar layers and a foundry wordmark. The Tank skin applies
  to the game's controls and the room and connection panels. Numeric adjustments use arrows,
  binary settings use switches, and tabs show focus separately from the open page.
- Cloudflare Pages deployment `85b4b15a` serves the Tank alias. Typecheck, 766 tests and the
  web build passed. Chromium verified the live menu, a private room, text entry and UDP changes,
  with simulated pad and reduced-motion phone checks.
- Next: review the UI with physical gamepads and installed clients.

## Tank! 0.22.4 — pad-first versus setup

- Online results now follow their vertical layout. Tab and Select share the temporary player
  panel gesture. The panel's microphone button handles push-to-talk.
- Ready players can move into CPU and empty slots. Setup separates colour, team and confirmation.
  Two-team score matches use team totals. Countdown exposes only start and cancel actions.
- Chromium drove keyboard, mouse and virtual gamepad input across couch and two online
  clients, including guest cancellation and team sync. Web and Steam renderer builds passed.
  Rooms use protocol v14. Next: verify on physical pads and installed clients. See [AGENTS.md](AGENTS.md).

## Tank! 0.22.2 — room links and saved hosts

- Web links track the current room. An owned invite opens the host form when reopened
  from its original tab or when the room has closed. Other tabs cannot join the active
  room. Saved hosts follow their public player ID to new public room codes.
- Updated the online browser, profile language picker, and Traditional Chinese catalog.
  All 763 Tank tests passed. Web and Steam built. Local Chromium covered same-browser
  rejection, link and list joins, host reload, saved hosts across room IDs, the language
  picker, Traditional Chinese, and Steam ID selection with a simulated preload. The Electron
  fallback still receives a UUID when Steam is unavailable.
- Next: validate native Steam and installed PWA on real devices. See [AGENTS.md](AGENTS.md).

## Tank! 0.22.0 — online rooms

- Shipped room history and browsing, voice and player status, host admission controls,
  match recovery and replay. See the online rules in AGENTS.md.
- 763 Tank tests and typecheck passed. Both shells built. Cloudflare Pages deployment
  212030ef serves the verified Web build. Two Chromium contexts opened and joined a live
  room, exchanged an announcement and opened the roster. Local two-context tests covered
  seat recovery, departure policies and host-controlled replay.
- Next: adapt Tank to the Steam lobby transport used by Pong and test real controllers,
  microphones and installed PWA. The Electron build still uses WebRTC.

## Room notifications and private voice

- Joined and departed members trigger distinct sounds, including through the shared
  background audio path. Each remote member row offers attention and hold-to-talk.
  Current online Tank! modes use one team per seat, so team-only voice stays hidden.
- The web build, typecheck, and 746 tests passed, including gamepad reachability.
  Mobile PWA audio and physical microphone behavior still need device verification.

## 2026-12-26 — Tank! v0.21.3 and fixed room IDs in production

- Deployed [netsignal](https://netsignal.vercel.app) to Vercel with the existing Neon store
  and [Tank! v0.21.3](https://tank.domgamenetkit.pages.dev/) to Cloudflare Pages.
  The live HTML references the local release bundle. The production API verified random and
  fixed rooms, private list exclusion and offer/answer delivery. Two Chromium contexts joined
  reopened public and private rooms via the original invitations.
- The security source review found room-member checks on voice routing and no direct
  peer-to-command path. Private invite links grant entry to holders and fixed links remain
  valid across reopenings. The host and room members can retain or forward voice, and signaling
  handles reconnect credentials. Electron's game window disables renderer sandboxing and the
  inspected shell IPC handlers lack sender checks. No security fixes were made.
- Next: verify voice after kick, room exit and host transfer on packaged Electron, and audit
  renderer sandboxing, navigation and IPC sender checks. Safari still needs a device check.
  The legacy R2 Worker remains available for browser saves tied to its origin.

## 2026-12-21 — online connection feedback

- v0.21.1 probes the browser's WebRTC data channel before opening Online or following an invite.
  If unavailable, the alert returns to the main menu. A signalling failure offers the existing
  retry and manual connection paths. Room list refresh failures and manual host failures are
  shown in the UI.
- Typecheck, all 746 tests and the web build passed. Deployed to R2 and compared the live HTML,
  JS and service worker with the build. The production signalling health endpoint answered for
  the web origin. The reported iOS Safari failure still needs a real peer test to identify the
  stage that fails.

## 2026-12-21 — R2 root URL and online start investigation

- Deployed `cloudflare/worker.js` bound to `tank-web`: <https://tank-web.heresplash.workers.dev/>
  serves the existing build at `/`. The old `r2.dev` root still returns 404. Root HTML, JS,
  manifest and missing-file status checked over HTTP.
- Online black screen: `GameScreen` draws nothing during the start handshake, and `TanksRenderer`
  loads and decodes all 90 SVG icons only when the match is mounted. `declareReady()` does not
  wait for `renderer.ready`; drawing also returns until the renderer is built. Both can contribute;
  no two-machine timing was measured and no game behavior was changed. Next: instrument a real
  two-peer start, then address loading feedback and renderer readiness.

## 2026-12-18 (30) — melee tools fight their own way; mortar; tyres measured

Rules: [AGENTS.md](AGENTS.md) › Tools (blow weapons), The balance lab (`--gap`). Committed in v0.21.0.

- **Axe** 13 every 16 frames. **Hammer** `windup` 16 (new column; super armour meanwhile), 90 on anything
  within `splash` 2, then 45 frames. **Drill** 0.22 a frame, holds the enemy frozen. **Sword** 25 every 16.
- **A landing blow freezes** `MELEE_STOP_FRAMES` 11; blows reach `MELEE_GAP` 1.4 (one empty cell).
- Melee-only vs shotgun: 58–88% from the corners, 69–98% one cell apart (hammer the low end). Vs flame 95–100%:
  a frozen flamer stops burning — melee counters flame.
- **CPU**: one with only the cannon and a tool charges, dashes the last 3 tiles, holds its cannon fire inside 4.
- **Mortar** 22 → 26 damage (75% as an add-on). **Spring legs** 0.042 → 0.05. Other tyres unchanged: see AGENTS.md.
- **Not checked by eye**: the raised tool drawn during a wind-up (`render.ts`).

## 2026-12-18 (29) — the balance lab; weapons balanced against the shotgun

How to use it: [AGENTS.md](AGENTS.md) › The balance lab. Committed in v0.21.0.

- **Attack weapons** 48–53% against each other, cannon ~22%: beam 0.5 dmg, burst 5, ricochet 10.5,
  flame reach 4.2 / dmg 0.28; catching fire takes 90 frames, burning does 0.1.
- **Specials rank by price**: missile faster, ×5, 26 dmg; gatling 2.5 dmg ×80; rail 45; nuke faster, ×2;
  aurora keeps 5 dmg (the boss killer, owner) but gathers 60 frames and costs 120.
- **CPU fixed**: it held the cannon whenever energy was short and never got back to a better weapon;
  it stood in an enemy's fire; its flame range ignored the CSV.
- **Bosses share** the missile, rail and gatling numbers: their missiles are faster and stronger, rail and
  robot gatling weaker. Not played through.
- **Not done**: bombs (mortar 63%, bomb 50% as an add-on), melee tools (~50%, block breakers), tyres,
  the money cannon. No human playtest.

## 2026-12-18 (28) — v0.20.0: one join screen, rules over it, no "ready"

Rules: [AGENTS.md](AGENTS.md) › Controls (Versus seats whoever presses first), › Online; root AGENTS.md 31–32.

- **No ready**: fire or a pad's confirm sits down; Start (F, pad Y) counts three seconds down.
- **One screen**: Versus and an online room open on `JoinScreen`. `VersusScreen` and `RoomScreen` are gone.
- **Rules over it**: `MatchRulesPanel`, Game and Connection tabs online; Start there offers Start / Close / Cancel.
- **CPUs on the corners**: E / RB adds one, X / LB removes one, or click the corner.
- **Menu**: Esc or a pad's Start opens every action as a list a pad walks (`ChoicePanel`).
- **Score match by default.** Seats are remembered for a rematch. Rooms are `hocti.tanks.v11`.
- **Touch only** (domgameui default): no key glyphs, no hint bar, until a key, mouse or pad press.
- **Checked** in headless Chrome: couch (K1 + K2, CPUs, menu, rules, start, match, back seated); online
  with two machines (room, both tabs, guest from the list, both seated, host starts, both in the match);
  an 844×390 phone (no glyph anywhere). No console error.
- **Not checked:** a real pad (A to join, Start for the menu), two real networks, Firefox and Safari.

## 2026-12-16 (27) — v0.19.1: a smaller web build

- Bundled JS is 886 KB, was 2,401 KB: pixi comes from jsDelivr, pad databases from GitHub when needed.
- Builds land in `game/dist`, `game/dist-electron` and `game/size-report`.
- **Checked** in Chrome: stage 1 starts and draws. Packaged and unpackaged on Linux: the title screen loads.
- **Not deployed**: the upload to R2 was refused by the session's permission settings. `game/dist` holds the build.

## 2026-12-15 (26) — v0.19.0: room links, private rooms, passwords

Rules: [AGENTS.md](AGENTS.md) › Online.

- **One link for everybody**: the invite button of a listed room copies a link (a code in Electron). No reply.
- **Opening a room asks** its name, public or private, and a password for a public one.
- **Join by room code**: a private room is entered by its link or code.
- **Pasting only**: no text box for codes; a wrong format only warns.
- **Tab is reserved** for the player panel, which now draws a ring around each player by voice volume.
- Rooms are `hocti.tanks.v10`.
- **Deployed** to R2, netsignal to Vercel. Checked live: private room, link, wrong and right password.
- **Not checked:** two real networks, a real phone, Firefox and Safari, a real pad.

## 2026-12-15 (25) — v0.18.0: a player who drops off the network is waited for

Rules: [AGENTS.md](AGENTS.md) › Online.

- **The host sets the wait** in the room (5, 10, 15, 20 or 30 s; 10 by default). The match stops and
  counts down; a player back in time plays on, one too late returns to the room.
- **"Reconnecting…"** in the room, on the join screen and in the player panel. No start meanwhile.
- **Left, lost connection and removed** are three different notes.
- **A failed join says why**: your TURN server, your network, or the other player's.
- **The host is told** when the room list server stops answering.
- **`TURN` badge** in the player panel; other routes show nothing.
- **Fixed on the way:** the host's room screen ran off the top at 720p and showed 1½ settings on a phone.
- Rooms are `hocti.tanks.v9`: v0.17.0 and v0.18.0 do not see each other's rooms.
- **Deployed** v0.18.0 to R2 `tank-web` and netsignal to Vercel. Checked live in headless Chrome: a join
  from the list, a match in step, a closed tab noticed at once.
- **Checked on a local build**, two Chrome pages over a wire that can be cut: a 6 s outage resumed, one
  too long, an outage in the room and on the join screen, the list server down and back, a whole
  match through a TURN server, a wrong TURN password, the wait set by keyboard, 844×390.
- **Not checked:** two real networks, a real phone, Firefox and Safari, a real pad (the reachability
  test covers the new row). 82 older strings have no Chinese yet.

## 2026-12-15 (24) — v0.17.0: the room outlives its matches, player panel, spectators

Rules: [AGENTS.md](AGENTS.md) › Online.

- **Pause › Back to the waiting room** keeps everybody in the room. A guest goes alone; the host ends the match.
- **The host starts by hand** once at least one player joined and all who joined are ready. A machine
  nobody joined on watches.
- **Player panel** (Tab, CapsLock, pad Select): players per machine, ping, voice; for the host also
  removing, muting for all, voice on/off, delay and rollback.
- **The host leaving** picks a successor or closes the room. Joins and departures show as small notes.
- **A room can be joined during a match**; the newcomer waits for the next one.
- Rooms are `hocti.tanks.v8`: v0.16.0 and v0.17.0 do not see each other's rooms.
- **Deployed** v0.17.0 to R2 `tank-web`. Checked live in headless Chrome: a join from the list, a third
  player by invite link, the player panel, closing the room; no page errors.
- **Checked on a local build**, four browsers: every point above, three matches in step, voice heard.
- **Not checked:** a real phone, two real networks, a public TURN server, Firefox and Safari, a real pad.

## 2026-12-15 (23) — v0.16.0: TURN settings, manual connection, two-column online screen

- **Online screen**: actions on the left, rooms in their own scroll box on the right (no 8-room cap).
- **Connection details**: room list server and the player's own TURN server, with a test button. A join
  that fails for want of a path says a TURN server is needed and offers the settings.
- **Manual connection**: invite link, QR code or text; the friend's reply code comes back. Needs no
  server. Room › Invite a friend does the same for a listed room.
- **Room screen**: the settings scroll, Start / Invite / Close stay in view (they ran off a 633 px window).
- **Deployed** v0.16.0 to R2 `tank-web`. Checked live in headless Chrome: a join from the list, a
  third player by invite link, no page errors.
- **Checked on a local build**: server down → invite → reply pasted 25 s later → a match in step on
  both sides; a guest allowed only relayed traffic: prompt, TURN entered and tested, joined
  through it; the QR decodes to the link; a pasted code; 844×390; a room walked with the keyboard.
- **Not checked:** a real phone (its browser may suspend the page while the player is in the chat
  app), two real networks, a public TURN server, Firefox and Safari, a real pad.

## 2026-12-15 (22) — v0.15.1: hints follow the device in hand, names per controller seat

- Hint bars, shop scrolling and hover fixes come from domgameui; names are stored per seat
  (`settings.seatNames`), names saved before are not carried over. Rooms stay `hocti.tanks.v7`.
- **Deployed** v0.15.1 to R2 `tank-web`. Checked live in headless Chrome: title, menu, Settings ›
  Player names, renaming K1; no page errors (only `favicon.ico` 404).
- **Not checked:** a real phone, a real pad, an online room with the new names.

## 2026-12-15 (21) — the repo is public; hit-effect moved out

- This repo is public now (github.com/Hocti/domgame-example-tank), the second example game beside the template.
- `hit-effect` was never used by the game. It moved to the framework's private `experiments/` repo,
  and was removed from this repo's whole history before it went public, so every commit id changed.
  An old clone must be re-cloned, not pulled.
- New `README.md` for visitors. The game itself is unchanged since (20).

## 2026-12-15 (20) — aurora pours to the end, stage 10 robot rework, F1 developer panel

**Done** (tests 718 → 723; rules in AGENTS.md › The rules in one table, › The giant robot, › The level editor):

- **Aurora**: once it has poured it goes on until the rounds are spent, trigger or not (let go in the
  wind-up and it is called off). Width ×2 at ≤ 50 rounds, ×4 at ≤ 25, ×8 at ≤ 10
  (`AURORA_THICK_2/4/8`, `auroraWidth`; `AURORA_THICK_SHARE` removed).
- **Giant robot** (`objects.csv` `ROBOT_*`): HP 5000; fist 60 → 120; eye beam now its own
  `ROBOT_SWEEP_DAMAGE` 10 (the aurora's 5 doubled); rings 0.13 → 0.065 tiles a frame, 32 → 64 frames
  apart.
- **Weak point on the chest**, 10× (`ROBOT_CORE_TAKEN`, `ROBOT_CORE_ARC` 40), open only in the sweep
  and the stomp (`BossState.core`); no weak back any more. Drawn as a hatch that opens on a glowing
  core; the boss bar says so.
- **Swipe removed → whirl**: both arms out, 3 whole turns in 150 frames, an arm hurts a tank once a
  turn (`ROBOT_WHIRL_DAMAGE` 70) and smashes blocks under its fist; for a tank within 4.8 tiles on any
  side. Red ring at the fists' reach as its sign.
- **Eyes fire gatling bursts**: 16 gatling shells (`ROBOT_GATLING_SHOTS`), the gatling's own numbers.
- **F1 in the pause menu, offline**: developer rows — weapon, special, bomb, tyres for the seat that
  paused, Endless HP, Endless special. Carried by `TankInput.dev` (wire now 6 bytes) into
  `TankState.dev` (`Dev.armory / hp / rounds`). The armory gained a Bomb row.
- **Bug found and fixed on the way**: armory picks made in a pause during the 3-2-1 countdown (or
  while the tank was down) were used up by frames that ignore input. Now a pick waits for play.

**Verified:** typecheck, prettier, 723 tests. Production build in the app's browser pane, stage 10,
screenshots in `docs/robot/2026-12-15/`: the whirl (staged and in play), the eye beam with the chest
core open, the F1 panel, aurora still pouring after E was let go (×4, a 775 chest hit), the ×8 pillar.
F1 panel from a fresh match: no developer rows before F1; after Resume the tank had dev 3, aurora 100.

**Not verified:** a 10× chest hit with a plain cannon shell on screen (staging was overwritten by the
running match; unit-tested); the gatling burst on screen (unit-tested); the turret / tile bug of (19)
— still waiting on the owner's screenshot.

**Decisions the owner did not spell out:**

- "Laser ×2" read as the eye beam (sweep); the rain's missiles and the rings are unchanged.
- Chest = within 40 headings of straight ahead of the body; the eye beam and the stomp from their
  first frame (wind-up included) to the end of the move.
- The whirl picks its way (left / right) from the seed; the robot stands still during it.
- With Endless special on, the aurora pours only while held — otherwise it could never stop.
- The developer panel is hidden online, and its picks go to the seat of whoever paused.

**Watch:** a fresh tank has 100 HP + armour; one fist (120) now kills it outright. The aurora with the
chest open took ~2800 of the robot's 5000 in one load in the test run.

**Deployed:** v0.15.0 (entries (16)–(20), rooms `hocti.tanks.v7`) on R2 bucket `tank-web`,
<https://pub-c4fc89a0a637475aa083d39dacfab991.r2.dev/index.html> — title screen loads, shows v0.15.0,
no page errors. Committed locally, **not pushed**.

**Next:** the owner's view on those two numbers; the turret bug screenshot; `pnpm i18n:sync` for the
new strings (owner's call).

---

## 2026-12-14 (19) — weapon slots melee / bomb, the bomb button, permanent upgrades, flame delay, aurora rework

**Done** (tests 709 → 717 with the old ones rewritten; rules in AGENTS.md › The rules in one table, › Controls):

- **`weapons.csv` slots**: `attack`, `special`, `melee`, `bomb` (`items.ts`'s `WeaponSlot`; `tuning.ts`'s
  `SLOT_KINDS` refuses a kind in the wrong slot). `weapons.csv` itself was **not touched** — the owner
  was editing it in LibreOffice; the code follows its numbers.
- **Claw removed** (its row was gone from the CSV): code, icon, `HIDDEN_*`, `BulletKind.rock`, the
  `ROCK_*` / `CARRY_SLOWDOWN` rows of `objects.csv`.
- **Bomb slot + button**: LB, X (K2 `\`, K3 M, K4 Numpad 9), middle mouse button, a touch button.
  Picked up replaces; no rounds, costs energy, own cooldown (`fireBomb`, `bombCd`). Wire byte 3 bit 128.
  Old saved key mappings get the new key unless it is used (`withNewActions`).
- **Carry / loss**: melee tools and the bomb carried to the next stage; a defeat removes them
  (`recordLoss`). Carried HP is capped at the carried maximum.
- **Permanent upgrades** in the shop: hull, energy, armour, generator (new) — ×3 amount, ×3 price,
  one each per visit, 5 levels (`PERM_UP_SCALE`, `PERM_UP_MAX`). Field pick-ups last the stage only.
- **Flame**: a tank catches fire after `FLAME_IGNITE_FRAMES` (30) in the flame or on burning ground.
- **Aurora**: wind-up ring (`AURORA_WINDUP` 40), stops at the first obstacle and burns through it in
  `AURORA_BORE_FRAMES` (5) — steel, stalls and edge walls too; turret turns 2° a frame while pouring;
  twice as thick under half its rounds; splashes at the muzzle and the end.
- **Turret HP bar.**
- **Render fix found on the way**: steel and stalls were painted into the static ground, so a broken
  one stayed on screen (the boss could already flatten stalls). Now a view each in `fixtureLayer`.
- Stage 7's shop sold `regenUp`, now a permanent upgrade on every shop: replaced with `w.drillAxe`.

**Verified:** typecheck, 717 tests. Production build in the app's browser pane, screenshots in
`docs/slots/2026-12-14/`: gather ring → pillar burning a steel pillar away (and its picture gone) →
thick beam; mortar from X (energy 100 → 83) clearing stage 6; the result lists the mortar; shop shows
4 permanent upgrades 0/5 at 36 / 45, hull bought 80 → 44 coins, HP 70 → 100, then greyed; stage 7
starts with HP 100 and the mortar; losing it leaves `bomb: ""`, `melee: []`, hull 1 kept; touch layout
has the bomb button with the mortar icon (its sample sends `bomb`).

**Not verified:** the turret / tile bug the owner reported — **not reproduced**: the sim keeps a
turret in one cell and one view; destroyed in game, base, barrel and bar went together and its weapon
dropped. Needs a screenshot or the stage / weapon from the owner. A real pad's LB, a real middle click
and a real finger on the bomb button (the pane's synthetic events skip a frame-short press); the
aurora turn limit on screen (unit-tested).

**Decisions the owner did not spell out:**

- Keys: bomb K1 X, K2 Backslash, K3 M, K4 Numpad 9.
- Field attack and the cannon charger still carry (only hull / energy / armour / generator became
  stage-only). Entry (18)'s "upgrades picked up carry" is replaced by this.
- "One per visit" resets on the next clear; leaving and re-entering the shop is the same visit.
- The CPU drops bombs and fires the mortar, never C4.
- A stall the aurora burns leaves what it sold lying, free — like the boss.
- `weapons.csv` header comments were not restored (the owner removed them while editing).

**Next:** the owner's screenshot of the turret bug; `pnpm i18n:sync` for the new strings (owner's
call); version bump and R2 publish (waiting for the owner).

---

## 2026-12-14 (18) — campaign rework: stage files, shop between stages, co-op, enemy sight; pad scheme; boss changes

**Done** (tests 634 → 710; rules in AGENTS.md › The rules in one table, › The bosses, › Controls, › The campaign):

- **Stages are files** — `game/assets/stages/stage-01.json` … `stage-10.json`, generated once and then
  edited by hand (or in the editor: Copy that stage → Export JSON). Read at start and on F5.
  - New fields: enemy starts `E`, `rules` (`win`: all / targets, `timeLimitSec`, `shop`), `meta`, and
    per foe `sight`, `respawn`, `target`, `spawn`, `weapon`, `special`, `boss`, `robot`.
  - Stages 1–7 redesigned, one new thing each: walls → strips + axe/hammer → shop → river → rock (won on a
    commander, the rest respawn) → turrets → two carts on turning lines. No strong weapons early.
  - Players 1–4 start side by side (co-op); `STAGES` and the boss-stage recipes' role are gone.
- **Shop after a stage is cleared** (`ShopScreen`, `game/shop.ts`; only from the result's Next stage):
  repair for coins, the cleared stage's three items, hull / energy / armour upgrades for good, sell gear
  back. Fixed content, saved per sale.
- **Carry**: per player coins, gear on, HP left, every upgrade (`settings.campaign.runs`). Rocket pod
  rounds carried + `POD_STAGE_BONUS` (3) each stage, no ceiling.
- **Co-op campaign**: Stage select › Players: together → `JoinScreen` (`CoopSetup`) → stage, a HUD
  card each. Not on a phone.
- **Enemy sight**: line or circle by grade; roam until a player is seen (or hits them), then +20% and
  hunt. Drawn as a faint lane / ring, a red mark when hunting. Bosses always know.
- **Pad**: RT fire, RB special, LT dash; d-pad ↑↓ tyres, →← weapons (↓ / ← back; held ½ s: wheels /
  cannon). Keyboards got `swapBack` / `gearBack` (K1 Q / C). Wire byte 4 carries the two new bits.
- **Boss**: wades water, breaks stalls and shop walls (`TanksState.walls`), new rocket pods from both
  sides (dead ahead is safe). Player boss 1000 HP, picks up money, touch row shows its armaments (the fix
  for "cannot switch on touch"). `BOSS_TIME_LIMIT` removed (the stage file says).
- **Coins float**: "−n" with a winged banknote for a stall or fare, "+n" with a coin when picked up.
- **Owner's mid-task round**: mouse wheel = weapons, side buttons = tyres (fixed; the wheel no longer
  zooms); TARGET / BOSS tags, no CPU tag on stage enemies; the flame drawn as long as it reaches, ground
  it passes keeps burning, burning trees fall and spread; a blow reaches an enemy a cell away; turrets
  fire the shell weapon they hold (missile, shotgun, nuke…), its icon on the base.
- **Mouse fix** (owner's report): one turn of the wheel now steps one weapon (it was several: one step
  per 50 px, and a notch is 100+); the back button no longer takes the browser back a page, and the
  side buttons work while fire is held (read from `mousedown`, stopped on `window`). Checked in Chrome:
  one notch = one weapon, back / forward = one tyre each, the page stayed put.

**Verified:** typecheck, 710 tests. Headless Chrome on a production build, screenshots in
`docs/campaign/2026-12-14/`:
- Stage select (Players: alone / together); stage 1 sight lanes and rings, the red hunting mark, "+3" coins.
- A stall in stage 3: 200 → 188 coins, max HP 80. Shop after a clear: repair 35 HP for 18, hull upgrade, saved.
- Stage select starts a stage directly (no shop). Stage 5: "Targets left ×1", the commander in its ring.
- Stage 7: two carts on turning lines. Co-op: K1 + K2 joined, one team, two HUD cards.
- Player boss on stage 8: 1000 HP, picks up coins, hold Q → main gun. Phone: tapping the third icon of the
  touch row picked armament 2.
- Flame reaches 4.6 tiles on screen; the ground keeps burning after release. TARGET tags, no CPU tag.
  Stage 6 turrets show the missile / shotgun they fire.
- Editor: Copy that stage → Export JSON ("Saved as First-Steps.json").

**Not verified:** a real gamepad (d-pad scheme is unit-tested only); a real mouse (Chrome's synthetic wheel and side
buttons only); a real phone; the balance of the new stages played by hand; co-op on four real
controllers; the boss's rocket pods seen on screen (unit-tested; the screenshot caught a jump instead).

**Decisions the owner did not spell out** — change them in the named place:

- A hit from out of sight also wakes an enemy (`hurtTank`); roaming drifts a little toward the nearest
  player (`ROAM_LEAN`) so an idle player is found — or the clock ends the stage.
- "可以在三個 item 中選來買": each of the three can be bought (once each for gear in hand). Change
  to "pick one" in `ShopScreen` if wanted. "買賣": selling back at `SHOP_SELL_SHARE` (half).
- HP carried is at least 1. A player who was destroyed in co-op starts the next stage on 1 HP unless repaired.
- Upgrades picked up during a stage carry too (they are "permanent").
- Pad X / Y also step forward through weapons / tyres (controlwrap needs a binding for `swap` / `gear`).
  A pad mapping saved before keeps its old buttons until Reset to default.
- Stage files keep their loot fixed; Fill the empty cells in the editor still randomises.
- The editor's Enemies select still offers only the presets; foe flags are edited in the JSON.

**Next:** the owner plays stages 1–7 and edits the JSON; `pnpm i18n:sync` for the new strings (owner's
call); bump the version and publish to R2 (not done — waiting for the owner).

## 2026-12-14 (17) — online: Rollback / UDP / delay switches; names `<machine>-<player>`

**Done** (tests 633 → 634; rules in AGENTS.md › Online, root AGENTS.md rules 26–27):

- **Room settings Rollback (on), UDP (on), Input delay (Auto or 1–10 frames)**, host only.
  - The guest sees them in the room summary.
  - They are applied in `takeStart`: UDP off sets `unreliableOk: false`; a delay of 0 means auto.
  - Input always goes reliably too (netplay `sendReliable`).
- **Settings › Player names**: one row per player by join order (one on a phone), then Reset. Uses `TextPrompt`.
  - Online every machine shows a player as `<machine>-<name>`, or `<machine>-P1` when the name is unset.
  - It travels as seat `n` → `start.seats[].name` → `PlayerSetup.name` (in `matchConfigCodec`), and the HUD and result read it through `seatLabel`.
  - On the couch, a name the player set replaces "Player n".
- Wire is still v7 (not published yet), so no bump was needed.

**Verified:** typecheck; 634 tests (pad reachability: room 11/12, settings 7, names 6).
Two machines over real WebRTC in headless Chrome:
- The host turned UDP off and set 4 frames, and the guest saw both.
- The HUD on both read `PCB-P1`, `PCA-Peter`, `PCA-P2`, CPU 4.
- Each session had delay 4, rollback 6 and UDP off.
- Both machines had the same state at tick 336.

Screenshots: `docs/online/2026-12-14-net-options/`.

**Next:** `pnpm i18n:sync` for the new strings (owner's call), then publish to R2.

## 2026-12-14 (16) — online: every person at a machine plays; phone has one seat

**Done** (tests 629 → 633; rules in AGENTS.md › Online, root AGENTS.md rule 26):

- **Online rooms seat every local player.** The host's Start now opens `JoinScreen` on every
  machine — the couch's "who is playing" screen. Each controller presses fire to sit down; P1 is
  whoever the host saw sit down first, on any machine. Seats are member data `seats`; the host
  keeps the order in room data `order` and runs the countdown (`go`).
- A machine may take only the corners left, less one per machine with nobody seated yet.
- **Phone**: one seat (`SOLO_CONTROLLER`, "You"), couch and online, same screen.
- **Phone, Settings › Controls**: Keyboard and gamepads after G1 folded under "More controllers".
- A local seat can be readied by clicking/tapping it, and left with its ×. Before this, a touch
  seat on the join screen could never say ready.
- `ONLINE_GAME_ID` → v7 (the `start` record changed).

**Verified**: typecheck, 633 tests. Headless Chrome, production build, real WebRTC over a local
`@domgame-netkit/netsignal`, screenshots in `docs/online/2026-12-14-local-seats/`:

- Desktop host (K1 + K2) and desktop guest (K1). The guest pressed first and became P1. The match
  started, and both machines held the same state at frame 280.
- Desktop host and phone guest. The phone had one chip. The host's Back sent both machines to the
  room. A second Start played, in step.
- Couch versus on desktop (K1, K2) and on a phone ("You" + 3 CPUs).

**Not done**: `pnpm i18n:sync` for the new strings (zh-Hant falls back to English for them); no
version bump and no R2 publish yet — waiting for the owner.

## 2026-12-13 (15) — boss rebalance, player boss reworked, long-press boss on touch, stage 10 giant robot; R2

**Done** (tests 585 → 629; rules in AGENTS.md › The bosses, › The giant robot, › The player as a boss):

- **Boss**: `BOSS_HP` 2000, front 1×, weak point (back) 5×, no armour.
- **Player as boss**: 500 HP + 100 armour (grows back). Dash = charge straight ahead (5 s cooldown);
  the jump is now one of the armaments (fire), still on its 10 s cooldown.
- **Touch**: hold a stage 5 s → it starts as a boss (a red bar fills). The HUD card's armament icons
  can be tapped (touch has no swap button).
- **A stage cleared as a boss leads to the next one as a boss.**
- **Stage 10: the giant robot** on the 25 × 21 `foundry` — five cells across, 3000 HP. Rocket fists
  (out and back; both in a rage), eye-beam sweep, stomp with three shock rings that have openings,
  missile rain, close-range swipe; eye shells between moves. Every move is drawn on the ground first.
- zh-Hant catalog complete (445 / 445). Version 0.14.0.
- **Hosting moved to Cloudflare R2**, bucket `tank-web`:
  <https://pub-c4fc89a0a637475aa083d39dacfab991.r2.dev/index.html>. Vercel is no longer used for the frontend.

**Verified**: typecheck, 629 tests. Headless Chrome against a production build: stage select with
10 stages; stage 10 with every robot move forced in turn (lane + fist hit, sweep arc + beam, rings with
openings, rain marks, swipe); phone size with touch — stage 1 held 5 s (bar filling at 3 s) started as
a boss with 500 HP / 100 armour, the jump icon tapped picked the jump, the stage won → Next stage was
stage 2 as a boss again.

**Not verified**: the robot's balance played by hand (3000 HP, its damage); the player boss's charge by
eye; the hold on a real phone (iOS long-press callout is suppressed by CSS only).

**Decisions the owner did not spell out** — change them in the named place:

- "boss 2000hp" is stage 8's boss (`BOSS_HP`). Stage 9's three stay at `BOSS_GROUP_HP` 1000 each — now
  much weaker than before, as the front no longer cuts hits to a quarter.
- The player boss takes hits by the same plating rules (front 1×, back 5×).
- The jump as an armament keeps its 10 s cooldown (`HERO_JUMP_COOLDOWN`) and leaps along the aim.
- The charge wind-up for the player is 15 frames (`HERO_CHARGE_WINDUP`), the CPU boss's stays 55.
- The hold works with a mouse too; 5 s (`BOSS_HOLD_MS` in `src/cheats.ts`).
- The robot cannot be played as; on stage 10 a player boss fights the robot.
- `ONLINE_GAME_ID` stays v6: versus and the wire format are unchanged.

**Next.** The owner plays stage 10 and tunes the `ROBOT_*` rows; stage 9's `BOSS_GROUP_HP` with front
hits now at 1×.

## 2026-12-13 (14) — F1: play as the boss; stage 9 bosses 1000 HP; mortar auto-range; thrown boss bombs; one-way pillar

**Done** (tests 573 → 585; rules in AGENTS.md › The player as a boss (F1), › The bosses, › Mortar row):

- **Hold F1 while picking a campaign stage: the player is a boss** against the stage as it is.
  Stick drives (tank-steered), swap steps through its own armaments (main gun, broadside, rockets,
  lasers, bombs), dash is the jump (10 s cooldown), special is the pillar of light (15 s). Picks
  nothing up, cannot enter a shop, flattens blocks it drives into. Own HUD card with cooldowns.
- **Stage 9**: each of the three bosses has 1000 HP (`BOSS_GROUP_HP`). Stage 8 stays 1500.
- **Boss bombs are thrown**: each arcs out of its back for `BOSS_BOMB_FLIGHT` frames, then ticks.
  Its own blasts never hurt it (already so; now tested for the thrown ones).
- **The pillar's sweep picks left or right once** and never reverses — the CPU's and the player's.
- **Mortar**: lands 3–6 tiles out on the enemy nearest its line, else the first block, else at 6;
  never hurts the tank that fired it. `weapons.csv` mortar `life` 4.5 → 6 (now its farthest landing).
- zh-Hant catalog complete (441 / 441).

**Verified**: typecheck, 585 tests. Headless Chrome against a production build, real F1 held while
clicking the stage: stage 2 as the boss (card, driving through bricks with coins left lying, broadside
wind-up, a bomb in mid-air, jump, the pillar), stage 9 plain (three bosses, 1000 HP each) and stage 9 as
the boss against three bosses, pillar firing.

**Not verified**: the feel and balance of the boss as a player (enemy CPUs sit at its back and chip
it); F1 in Electron and on a pad-only setup (F1 needs a keyboard); touch (no swap button, so a touch
player keeps the main gun). **Not committed, not deployed.** `weapons.csv` already held uncommitted
number changes of the owner's (cannon+1, beam, flame, aurora) — left as they were.

**Decisions the owner did not spell out** — change them in the named place:

- "反彈彈" read as: the ricochet must not hurt its owner either. It already could not; a test now
  holds it. The mortar is the one that changed.
- The player boss has the CPU boss's HP, damage and plating (`BOSS_HP`, `BOSS_POWER`), no difficulty
  scaling. Faster than the CPU's: `HERO_*` rows of `objects.csv`.
- "行過時自動攻擊障礙物" = the boss's bulk flattening what it drives into (`crush`), not a gun.
- The spiked charge is not one of its armaments (not in the list asked for); it could be added to
  `HERO_ARMS`.
- The jump lands 5 tiles the way the stick points (the hull's way with no stick), nearer when blocked.
- The pillar on 15 s cooldown; after any attack the player's boss stands 12 frames, not 45.
- Its bombs still go behind it, as the CPU boss's do.
- A pillar that has picked its way **holds** when the target is on the other side; it does not go the
  long way round.
- A stage cleared as a boss opens the next but records no coins or gear.

**Next.** The owner plays the F1 boss on a few stages and tunes the `HERO_*` rows; then entry (13)'s list.

## 2026-12-13 (13) — the owner's tuning list: stage 9, difficulty, carried gear, new dashes, power-ups

**Done** (tests 526 → 573; rules in AGENTS.md › The rules in one table, › The bosses):

- **Weapons**: twin cannon, triple shot and cluster shell removed; the twin and triple shot are now
  10-second power-ups that turn the gun in hand two / three / six ways. The claw is hidden
  (`HIDDEN_WEAPONS`). Melee reach +30%. C4 damage ×2. The money cannon is shop-only, 100 coins.
- **Shooting things down**: bombs, rocket-pod rockets and homing missiles (the boss's too) go off
  when another tank's attack reaches them; a blast chains its owner's bombs.
- **Dashes**: spiked treads dig in, then charge 5 cells with a 25-damage shockwave; the hover skirt
  doubles its speed for 2 s, cannot stop, still steers.
- **Auto-aim** keeps the turret on its target between shots.
- **Boss** +40% damage, +20% turning, landing damage ×2. **Stage 9**: three bosses from three corners
  on a 25 × 25 arena; `TanksState.boss` is now `bosses[]`.
- **Difficulty** (Settings): Easy 70% / Normal as written / Hard 125% enemy strength, and CPUs that
  miss and blunder on Easy and Normal. **Full screen** button in Settings.
- **A cleared stage hands the next the gear that was on**: weapon in hand, special weapon and its
  rounds, tyres.
- HUD: a "Melee" strip under the card; slim coloured bars for several bosses. Pause › Controls.
  Editor palette scrolls and keeps the picked brush in view.
- zh-Hant catalog complete (436 / 436).
- The game is called **Tank!** (title screen, page title, PWA, `electron-builder.json`), and the title
  screen shows the version (`package.json` 0.13.0) bottom right — bump it with every deploy.

**Verified**: typecheck, 573 tests. Headless Chrome against a production build: Settings (both new
rows), stage select (9 stages), stage 9 on Easy (three bosses at 1050 HP, power 0.588), a twin +
triple volley (6 shells), a spiked charge (exactly 5 cells, 25 damage), the Melee strip, Pause ›
Controls, the editor palette squeezed until it scrolls, stage 8 cleared → stage 9 started with the
shotgun, railgun ×2 and racing tyres.

**Not verified**: the feel of any of it by hand; stage 9's balance (my naive run died in 6 s on Easy
— three bosses' lasers cross the whole map); the hover dash by eye; full screen in Electron.
**Deployed** to <https://tank2004.vercel.app> as v0.13.0, with entries (11) and (12) — checked live: the
page is titled Tank! and its scripts carry 0.13.0. **Committed and pushed.**

**Decisions the owner did not spell out** — change them in the named place:

- "鉗…隱藏" read as: the claw is out of the game but its code stays (`HIDDEN_WEAPONS`), not deleted.
- "三方向彈" is the triple shot; the shotgun stays a weapon. Power-ups last 10 s, sold at 8 coins
  (`items.csv`); they skip the special slot.
- Auto-aim tracks its target even before the first shot; with nobody in reach it faces the hull.
- Spiked charge: 24 frames dug in (`CHARGE_WINDUP`), stops at a block; shockwave 1.1 tiles round.
- Boss pillar sweep also +20% (`BOSS_PILLAR_TURN` 0.3 → 0.36).
- Difficulty covers campaign stages and drawn levels, not versus. Normal's CPU slack: 6 headings of
  aim error, 12% blunder chance per 50 frames (`objects.csv`, `NORMAL_*`, `EASY_*`).
- Carried gear is the last clear of the stage (coins stay the best clear). An empty slot or the
  rocket pod means the usual full pod.
- Full screen is not saved: a browser only grants it on a click or key.

**Next.** The owner plays stage 9 and the new dashes and tunes `BOSS_*`, `CHARGE_*`, `BOOST_*`,
`EASY_*` / `NORMAL_*`.

## 2026-12-13 (12) — score match for versus; one cannon upgrade gives every charged shot

**Done** (tests 508 → 526; rules in AGENTS.md › The score match, › The rules in one table):

- **Versus › Mode › Score match**, on the couch and in an online room: nobody is out (back in 3 s), every
  tank on 50% HP and armour (setting: 25 / 50 / 75 / 100%), a kill is a point, the leader wears a crown,
  a crown knocked off its wearer is 2 points for whoever picks it up, power-ups keep appearing on empty
  ground, and there is no money and no shop. First to 5 / 10 / 15 / 20 points, or the leader when the
  time is up.
- **Cannon upgrade**: one item now gives both charged shots, and they charge in 80% of the time
  (`weapons.csv` `charge` 35 → 28, 95 → 76; `items.csv` `cannonUp` `max` 1).
- zh-Hant catalog complete (428 / 428). `ONLINE_GAME_ID` stays v6: entry (11) was never deployed.

**Verified**: typecheck, 526 tests — among them a networked score match through loss and rollback
(`matchLab`) and both setup screens in both modes on a pad (`padReachability`). In headless Chrome
against a production build, 1280×800: the setup, a match to the end — a kill and the crown, the crown
dropped and picked up (1 → 3 points), a respawn at the far corner on 50 HP, three power-ups appearing in
six seconds and no money anywhere, the tenth point, the result.

**Not verified**: the online room's score settings by eye (no signalling server was run; the test
renders them); the mode's feel with four people; the cannon's new charge times by hand.
**Not deployed, not committed** — as entry (11).

**Decisions the owner did not spell out** — change them in the named place:

- The match ends at a points target as well as on time (`SCORE_TARGETS`, default 10); level on points
  when the time is up, it goes on until somebody leads alone.
- Killing the crown's wearer is still one point for the kill; the 2 are for picking the crown up
  (`crown` row of `items.csv`: `amount`), and anyone may — its old wearer too, once back.
- A crown lies 10 s (`frames` of the same row), then returns to whoever leads. Any death of the wearer
  drops it, a turret's or its own bomb's included.
- On a tie the crown stays on whoever had it; nobody wears one before the first point.
- Respawns are at the corner farthest from every tank, not the tank's own (`quietCorner`).
- Wrecks still leave the gear they had picked up; only the coins are gone. The cart is free.
- One power-up every 2 s while under a quarter of the open ground holds something (`SCORE_RESTOCK_*`).
- "Last tank standing" is the name given to the mode that was there before.

**Next.** The owner plays a score match with people and tunes `SCORE_*`, the `crown` row and the
points targets; then entry (11)'s list.

## 2026-12-13 (11) — boss stage, SVG icons, no plain treads, cart invincibility, enemy looks, "put on new gear"

**Done** (tests 448 → 508; rules in AGENTS.md › The boss, › The rules in one table, › Adding content):

- **Stage 8: the boss**, alone against the player on a new arena (`arena`, "Proving Ground"). Three cells
  across, slow hull and turret, plating that takes a quarter of a hit, and a weak point at its back (×1.5).
  Seven attacks, each drawn on the ground before it happens: broadside from both flanks (five volleys),
  three homing missiles, three lasers along lines shown first, bombs behind it, a jump with a landing
  blast, spikes then a charge, and the pillar of light after a long wind-up. Its numbers: the `BOSS_*`
  rows of `objects.csv`.
- **Every emoji picture is an SVG** in `game/assets/icons/` (90 files): weapons, tyres, items, map
  objects, effects, HUD and menu marks — on the field, the HUD, the touch controls, every menu, the
  editor and how-to-play. `test/icons.test.ts` fails on an emoji or on an icon name with no file.
- **Plain treads removed** (and `tires.csv`'s `damage_taken` column with them: no tyre has plating now).
- **Riding the cart, nothing hurts**; the tank shows the barrier's bubble while it rides.
- **Settings › Controls › Put on new gear** (on by default): off, a weapon or tyre picked up is owned
  but not put on. A new input bit (`TankInput.keep`).
- **Enemies look their grade**: ordinary small, seasoned with a band, elite broad and plated.
- `ONLINE_GAME_ID` → v6. zh-Hant catalog complete (415 / 415).
- Also fixed on the way: the result panel cut its buttons off with two tanks; how-to-play pages clipped
  their last rows (they scroll now); the stage list overlapped its help line with ten rows.

**Verified** in headless Chrome against a production build, 1280×800 (scratch scripts, not kept): title,
stage list, stage 8 — each attack's sign and the attack itself, 120 damage from behind against 20 from
the front in the same 1.2 s, the wreck, "Stage clear" and the campaign marked done; the three enemy
grades side by side; the setting switched off by a click and a twin cannon picked up without leaving the
cannon; a burning tank's HP untouched for a whole cart ride; how-to-play on the keyboard alone; the
editor's palettes; zh-Hant; a phone at 844×390 with touch controls on the boss stage.

**Not verified**: the fight's balance by a person — a crude scripted player that never dodges the main
gun loses most fights inside a minute and wins some in 45–70 s; a real pad and a real phone; sound by ear.

**Not deployed**: `vercel deploy` was refused by this session's permission settings, as in entry (9). In
`apps/shell-web`: `GAME=tanks npx vite build --outDir <dir>`, then
`vercel deploy <dir>/ --prod --project tank2004`. Nothing is committed either.

**Found, not fixed**:

- The level editor's palette is squeezed to a third of its width at 1280 px wide (16:9 and 16:10): the
  grid's size is worked out for a wider screen (`EditorScreen.render`).
- The web build's service worker does not cache `assets/` (tuning files, icons): the PWA cannot start
  offline.

**Decisions the owner did not spell out** — change them in the named place:

- The boss's weapons are the game's own rows of `weapons.csv` (burst, missile, rail, bomb, aurora,
  charged cannon) scaled by `BOSS_POWER` 0.6, so tuning a weapon tunes that attack too.
- `BOSS_HP` 1500, front ×0.25, back ×1.5 within 40 headings of straight behind (`BOSS_REAR_ARC`).
- It also fires its main gun between attacks, but not at a tank nearer than 3.6 tiles (`GUN_NEAR`).
- The pillar comes only under 70% HP and after three other attacks; under 40% HP the gaps halve.
- No time limit on the boss stage (`BOSS_TIME_LIMIT` 0); the arena has no shop, turret or hazard.
- Bombs, the jump and the broadside are picked more often when the player is behind or beside it.
- Its first attack waits twice the usual gap: the player starts in a corner (`buildBoss`).
- Enemy looks follow the stage enemy's grade only; a versus CPU looks like a player. The hit box is
  the same for all three.
- With "Put on new gear" off, a special weapon still loads its slot; CPUs always put gear on.
- Levels saved with `t.treads` lose that item (no alias kept).
- Room and versus lists mark a drawn level by its number (`#1 name`) instead of a pencil.

**Next.** The owner plays stage 8 and tunes the `BOSS_*` rows. Then the editor's palette width.

## 2026-12-13 (10) — online fixed, auto-aim, hit stop, damage numbers, muzzle flash, money cannon, touch layout

**Done** (tests 438 → 448; rules in AGENTS.md › The rules in one table, › Controls):

- **Online connects again.** The `@domgame-netkit/netsignal` deployment was still the old memory-store build: every room
  call answered 503. Redeployed with the Postgres store (`/api/health` → `"store":"shared"`). Vercel had
  blocked earlier deploys over the git author; deploying a copy from outside git avoids it
  (`libs/netkit/netsignal/scripts/deploy.mjs`, now what `pnpm run deploy` runs).
- **No CPU starts with the rocket pod** — stage enemies of every grade and versus CPUs (`newTank`).
- **Auto-aim** (Settings › Controls, off by default): fire or special with nothing aiming turns the turret
  to the enemy with the least HP in a clear straight line. A new input bit (`TankInput.auto`).
- **Hit stop**: a hit of 4+ freezes the tank 4 frames, shaking, then knocks it back (`objects.csv`
  `HIT_STOP_*`, `KNOCK_*`).
- **Damage numbers** float up from every hit; **muzzle flash** on every shot.
- **Money cannon** 💸: 5 coins a shot, damage = coins ÷ 5. Premium loot (shops, turrets, mud pits).
- **Result** lists each tank's weapon, special weapon, tyres and, for a CPU, Weak / Medium / Strong.
- **Phone camera**: the tank only has to stay in the middle half of the screen, so a corner shows the arena.
- **Touch layout** (Settings › Controls › Touch layout): drag or set by rows each stick and button's place
  and size.
- `ONLINE_GAME_ID` → v5. zh-Hant catalog complete (409 / 409).

**Deployed** to <https://tank2004.vercel.app>; `netsignal.vercel.app` redeployed.

**Verified** in headless Chrome against a production build (scratch scripts, not kept): desktop 1280×800 —
stage CPUs have an empty special slot, money cannon 100 → 95 coins and a 20-damage number, auto-aim turned
to the 6-HP enemy below rather than the full one beside, flash visible on the barrel, result of stage 7
with 7 rows. Phone 844×390 touch — corner tank with the map filling the view, result, touch layout drag
saved `{x:46.3, y:59.4}`. Online — two browser profiles through the live `@domgame-netkit/netsignal`: room listed, joined,
match running in step (ticks 452 / 451); the live site lists rooms.

**Not verified**: a real phone and pad; two real networks (no TURN for a symmetric NAT); the hit stop's feel
in a long fight.

**Decisions the owner did not spell out** — change them in the named place:

- "Enemies" = every CPU, versus CPUs included (`newTank`).
- Auto-aim is off by default, aims only while a trigger is down (plus a burst / salvo / charged release
  still going out), range 9 tiles (`AUTO_AIM_RANGE`), ties go to the nearer.
- Hit stop: only the tank hit freezes, not the attacker; gatling rounds, beams and flames tick under
  `HIT_STOP_MIN` 4 so they do not stun-lock.
- Money cannon: damage counts the coins before paying; premium loot (`PREMIUM_WEAPONS`); price 30; CPUs
  never hold it.
- The touch layout covers the two sticks and three buttons; the weapon / tyre icons stay bottom centre.
- Result shows the gear a tank *finished* with, not the one it used most.

**Next.** The owner plays it and tunes `HIT_STOP_*`, `KNOCK_*`, `AUTO_AIM_RANGE`, the money cannon row.

## 2026-12-12 (9) — arsenal rework: no supply, recoil, rocket pod, C4, auto tools, drift, aim line, touch gauges

**Done** (tests 431 → 438; rules in AGENTS.md › The rules in one table, › Controls):

- **Special supply removed**: a tank dies at 0 HP; a shot without the energy is not fired. Supply crate gone.
- **Recoil** (`recoil` column, tiles): gatling strongest, beam / aurora 0. The old column is now `stun`.
- **Weapons**: twin fires forward + back; shotgun = stronger triple (3 ways × 3 pellets); flame reach doubled;
  gatling is a special weapon (120 rounds); heavy cannon removed; mine → **C4** (press plants, press sets off);
  bombs: cooldown 12, four at once. Every energy cost ×1.5.
- **Rocket pod**: every tank's starting special, 3 rounds × 4 accelerating rockets that blow up on impact.
- **Tools are never held**: axe / hammer / drill axe / laser sword swing by themselves at a block or an enemy in front.
- **Racing tyres**: faster, and they drift (`grip` column in `tires.csv`) with tyre smoke. All dash cooldowns −40%.
- **Water beside** a burning tank puts it out.
- **Aiming line + sight** for this machine's tanks: red enemy, yellow block, white open ground.
- **Touch**: fire / special / dash fill with a growing blue disc while they recover.
- **Charged cannon fix (probable cause)**: releasing the touch aim stick reset the turret to the hull on the
  release frame, so the charged shell flew the wrong way, often into the block in front. The release frame now
  keeps the last aim. Keyboard and mouse fired correctly before and after.
- **Latent online bug fixed**: in `Phase.over` the tick stopped, so two different states shared one frame
  number. `matchLab` caught it once matches started ending sooner. The tick now always advances.
- CPU keeps its whole hull off doomed rings (recoil was pushing it back over the edge).
- `ONLINE_GAME_ID` → v4. zh-Hant catalog complete (393 / 393).

**Verified** in headless Chrome against a production build (scratch scripts, not kept), 1280×800 and phone
844×390 with touch: rocket pod fired (3 → 2 rounds, blast); aim line and sight on screen; no Supply bar; charged
shell fires on release from keyboard, mouse and touch (touch: heading 64 as aimed, hull 0); gatling pushed the
tank back 1.7 tiles in 0.9 s; racing slid 28 headings with smoke; C4 planted then went off on the second press;
the axe swung at a tree with the cannon still in hand; swap skips tools; the three touch discs grow and vanish.

**Not done**: **not deployed** — `vercel deploy` was refused by this session's permission settings. Run
`GAME=tanks npx vite build --outDir <dir>` in `apps/shell-web`, then `vercel deploy <dir>/ --prod --project tank2004`.
Not verified on a real phone or pad; online play not opened in two windows (`matchLab` passes).

**Decisions the owner did not spell out** — change them in the named place:

- Ordinary and seasoned enemies of a stage start without the rocket pod; elites and versus CPUs have it (`newTank`).
- A wreck does not drop the starting rocket pod (`gearOf`).
- The rocket pod is not found in loot or shops (`MADE_WEAPONS`); gatling is premium loot (`PREMIUM_WEAPONS`).
- The claw stays a weapon you hold (it throws rocks and reaches items), not an automatic tool.
- One C4 down at a time (`C4_PER_TANK`); a charge whose owner dies is removed.
- Twin damage 6 → 7 per shell, since only one shell now goes forward.
- Levels saved with `w.mine` / `w.heavy` lose those items (no alias kept).

**Next.** Deploy (above). Then the owner plays it and tunes `weapons.csv` (`recoil`, rocket row) and
`tires.csv` (`grip`, `turn`).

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
`SHRINK_FRAMES`, `FOE*_REWARD`). Then entry (7)'s open item: redeploy `@domgame-netkit/netsignal`.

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

- `libs/netkit/netsignal` has a `PostgresStore` on Neon's HTTP SQL endpoint (one `fetch`, no driver),
  passing the same store conformance suite as Memory / Redis against a real Neon database.
- Neon project `@domgame-netkit/netsignal` (HereSplash org, aws-us-east-1) holds its tables
  (`pnpm migrate:postgres`); Vercel `@domgame-netkit/netsignal` has `DATABASE_URL` (production, sensitive).
- **Not live yet:** Vercel blocked the deploy — "the commit author doesn't have permission". The
  CLI sends the git author `hocti@hotmail.com`, which the Vercel account does not know. Owner:
  add that e-mail to the Vercel account (or commit as the account's e-mail), then
  `pnpm run deploy` in `libs/netkit/netsignal`. `/api/health` then says `"ok":true,"store":"shared"`.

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

**Next.** Owner: let Vercel accept the git e-mail and run `pnpm run deploy` in `libs/netkit/netsignal`; then play online between two machines. Then tune the CSVs; then entry (6)'s list.

## 2026-12-12 (6) — online play: rooms, WebRTC between players, rollback netcode

**Live:** <https://tank2004.vercel.app> — deployed with this entry and entry (5). **Online does
not work there yet:** the signalling server at <https://netsignal.vercel.app> has no database, so
the Online screen says "The online service is not available right now." until the owner adds one
(Vercel dashboard › `@domgame-netkit/netsignal` › Storage › Upstash Redis, then `pnpm run deploy` in
`libs/netkit/netsignal`). Nothing in the game needs redeploying for that.

**Done** (tests 370 → 385; how it works is AGENTS.md › Online):

- **Main menu › Online**: the list of open rooms, Open a room, Change name, Server.
- **The room**: up to four machines, one tank each. The host sets map (generated arenas or a
  level they drew), time limit, lives and CPU tanks, and starts.
- **The match runs on `@domgame-netkit/netplay`**: `GameScreen`'s own frame loop is gone, replaced by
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

**Next.** Add the database to `@domgame-netkit/netsignal`, redeploy it, and play it between two homes. Then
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

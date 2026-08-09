# tanks — a private game that is its own mono repo

`games/tanks/` is a **git root**, not a package. It holds no `package.json`; its packages sit one
level deeper. The framework's public repo ignores this whole folder
(root `.gitignore` → `/games/*` whitelist), so nothing here — not even a gitlink — is published
when the framework is pushed to GitHub.

```
games/tanks/                 ← .git lives here. Private.
├── .env                     STEAM_APP_ID and anything else this game alone needs (gitignored)
├── .env.example             the tracked copy — what to fill in
├── electron-builder.json    appId / productName / where installers land
├── AGENTS.md                this file
├── test_repo/               a package that belongs to this game
│   └── src/index.ts         exports HELLO = 'hello world'
└── game/                    the mounted game — "game": true, exports mountGame()
    ├── assets/              this game's runtime asset tree (indexed at startup)
    ├── locales/all.csv      this game's strings → src/generated/resources.ts
    └── src/index.ts
```

Run it: `pnpm play -G tanks` (web), `pnpm play steam -G tanks` (electron + Steam). The name comes
from `game/package.json`'s `name`, not from the folder — the folder is `game/` in every clone.

## Why the extra level

A game grows packages of its own — a level editor, a shared rules module, an asset pipeline — and
those are nobody else's business. Putting them under one private git root keeps them together and
keeps them out of the public framework, while `pnpm-workspace.yaml`'s two-level `games` glob still
links them like any other workspace package. `tanks-test-repo` exists to hold that shape open:
`game/` imports it by package name, exactly as it imports `platform_env`.

The rule for where code goes is unchanged: something a **second game** would want belongs in the
framework's `libs/` or `packages/`; something only this game will ever use belongs here.

## Forking this into a new game

Copy the whole folder, then change these — they are the only places the name appears:

| Where | From | To |
|---|---|---|
| the folder | `games/tanks/` | `games/<new>/` |
| `game/package.json` → `name` | `tanks` | `<new>` |
| `game/package.json` → `dependencies` | `tanks-test-repo` | `<new>-test-repo` |
| `test_repo/package.json` → `name` | `tanks-test-repo` | `<new>-test-repo` |
| `game/src/index.ts` → the import | `tanks-test-repo` | `<new>-test-repo` |
| `electron-builder.json` | `com.example.tanks` / `Tanks` / `release/tanks` | the new game's |
| `game/locales/**` | the two placeholder strings | whatever the game says |

Then `rm -rf .git && git init` (it is a *new* game's history, not a branch of this one),
`cp .env.example .env` and fill in `STEAM_APP_ID`, and from the repo root run
`pnpm install && pnpm sync-configs`. Nothing in `apps/`, `libs/`, `packages/` or the root config
needs an edit — discovery is by `"game": true` in package.json, so the new game is mountable the
moment `pnpm install` has linked it.

## What this game owns

Per [../AGENTS.md](../AGENTS.md), and worth repeating because each one is a file *here*:

- **`.env`** — the Steam application id and any other per-game secret. `pnpm shell` merges
  `games/tanks/.env` then `games/tanks/game/.env` into the child process's environment
  (`@mono/configs/gameEnv`); a real environment variable still overrides both, so
  `STEAM_APP_ID=480 pnpm play steam -G tanks` works for one run.
- **`game/assets/`** — beside `src/`, never inside it. `mountGame` awaits `loadAssets()` before
  anything renders, and `assets()` is synchronous afterwards.
  → [../../docs/agent/assets.md](../../docs/agent/assets.md)
- **`game/locales/all.csv`** — this game's catalog. `pnpm i18n:sync` finds this package because it
  depends on `i18n`; no list anywhere names it.
- **`electron-builder.json`** — the installer's identity. The shell's `electron-builder.yml` keeps
  only shell-level packaging (targets, asar rules) and a fallback identity.

`tsconfig.base.json`, `.prettierrc.json` and `global.d.ts` are gitignored here: they are the
framework's copies, written into every package by `pnpm sync-configs`. Run that once after
cloning or typechecking will fail on a missing `./tsconfig.base.json`.

## Where to copy from

This game is a skeleton on purpose — it mounts, renders one string and stops. The wired-up
reference for screens, input, settings, netcode and Steam is
[../multiplay-template](../multiplay-template) and
[../../docs/template-guide.md](../../docs/template-guide.md). Take from it a piece at a time;
do not fork it wholesale unless you want its Pong.

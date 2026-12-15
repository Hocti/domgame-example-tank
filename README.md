# Tank!

A grid-arena tank battler for 1–4 players on a sofa, and any number online, built as the second
example game of [domgameonline](https://github.com/Hocti/domgameonline) — a framework for
pad-first browser and Steam games with deterministic rollback netplay
([netkit](https://github.com/Hocti/netkit)).

Play the web build: <https://pub-c4fc89a0a637475aa083d39dacfab991.r2.dev/index.html>

## Running it

This repository is a game folder, not a whole workspace. Clone it into a domgameonline checkout:

```bash
git clone https://github.com/Hocti/domgame-example-tank.git games/tanks
pnpm install
pnpm play -G tanks
```

`game/` is the mounted game; `test_repo/` is a placeholder sibling package. Read
[AGENTS.md](AGENTS.md) for how the game is put together and [PROGRESS.md](PROGRESS.md) for where
the work is up to.

# Lanterndeep — The Sunken Maze

[![make.fun bounty](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/giao3666/makefun-maze-game/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/giao3666/makefun-maze-game/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200)

A complete original maze game for the make.fun bounty
[Make the best maze game](https://make.fun/bounty/best-maze-game-20261212-1200).

You are a lantern-bearer descending a drowned maze. Each level hides
ember shards in its dead ends; gather them all to unseal the teal exit
gate, then reach it. The parchment chart inks in as you explore, every
run is timed and step-counted, and deeper levels grow larger, darker,
and hungrier.

## Play

Open `game/index.html` in a desktop browser (offline, no network), or:

```sh
node serve.ts   # then http://localhost:8080
```

- **WASD / arrows** — walk the maze
- **Click a corridor** — the lantern pathfinds there
- **Space** — reveal pulse (limited per level)
- **R** — restart level · **M** — mute

## Structure

- `game/index.html` — page shell
- `game/src/rng.js` — seeded RNG (reproducible levels and screenshots)
- `game/src/maze.js` — maze generation, BFS distances, pathfinding, objective placement
- `game/src/render.js` — canvas rendering: fog, lantern glow, parchment chart, HUD, title/win screens
- `game/src/audio.js` — WebAudio-synthesised cues, no audio files
- `game/src/main.js` — game state, input, main loop, staged screenshot scenes
- `main.ts` — entry program: copies `game/` + `screenshots/` to `/output`, writes `dossier.json`
- `vendor/makefun-game.ts` — kit library, unchanged
- `screenshots/` — real browser renders of the game

MIT licensed.

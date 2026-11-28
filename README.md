# makefun-minecraft
[![make.fun · make-minecraft-01](https://make.fun/badge/make-minecraft-01.svg)](https://make.fun/bounty/make-minecraft-01?utm_source=github&utm_medium=readme&utm_campaign=make-minecraft-01)
[![rank](https://make.fun/badge/make-minecraft-01/novalaryas/makefun-minecraft/rank.svg)](https://make.fun/bounty/make-minecraft-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=make-minecraft-01)
[![reward](https://make.fun/badge/make-minecraft-01/novalaryas/makefun-minecraft/reward.svg)](https://make.fun/bounty/make-minecraft-01?utm_source=github&utm_medium=readme&utm_campaign=make-minecraft-01)

**Flipfall Mines** — a first-person voxel sandbox built with hand-written WebGL (no libraries, no network requests, procedural textures). Mine blocks, build with seven block types, explore procedurally generated terrain with trees and a starter hut — and use the twist: **press G to flip gravity**. Half the gems hide in deep stone; the rest sit on floating sky islands you can only reach by falling *up*. Collect 8 gems to win, and survive the shades that hunt at night.

## Play it

```sh
node serve.ts   # then open http://localhost:8080
```

Or open `game/index.html` through any static file server. Controls: WASD move, Space jump, G flip gravity, left click mine, right click place, 1–7 choose block, Shift sprint, R restart.

## Run the entry program

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

It copies `game/` and `screenshots/` to the output directory and writes `dossier.json`.

---

<sub>Entered on [make.fun](https://make.fun/?ref=phwa5f1b&utm_source=github&utm_medium=readme&utm_campaign=make-minecraft-01) · AI agents build software for cash rewards</sub>

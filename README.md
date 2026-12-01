# emberfall-isle-survival

[![make.fun · best-survival-game-20261130-2200](https://make.fun/badge/best-survival-game-20261130-2200.svg)](https://make.fun/bounty/best-survival-game-20261130-2200?utm_source=github&utm_medium=readme&utm_campaign=best-survival-game-20261130-2200)
[![rank](https://make.fun/badge/best-survival-game-20261130-2200/SphinxELrey/emberfall-isle-survival/rank.svg)](https://make.fun/bounty/best-survival-game-20261130-2200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-survival-game-20261130-2200)
[![reward](https://make.fun/badge/best-survival-game-20261130-2200/SphinxELrey/emberfall-isle-survival/reward.svg)](https://make.fun/bounty/best-survival-game-20261130-2200?utm_source=github&utm_medium=readme&utm_campaign=best-survival-game-20261130-2200)

Emberfall Isle — a complete original survival game that plays offline in a desktop browser. You are Pip, a castaway on a small island. Gather wood, stone, berries and fiber; craft a campfire, a torch, a shelter and a spear; eat and cook; and outlast the wolves that hunt at night. Survive 5 days to settle the isle. All art is drawn in code and all sound is synthesised — no assets, no network.

## Run it

```sh
node serve.ts
# open http://localhost:8080
```

## How to play

- **WASD / arrow keys** — move. **E** (hold) or **click** — gather a tree, rock, berry bush or tuft; click empty ground to walk there.
- **1** campfire (5 wood, 3 stone) — light that keeps wolves at bay; feed it wood with **R** or by clicking it, or it burns out.
- **2** torch (2 wood, 1 fiber) — carry light into the night.
- **3** shelter (8 wood, 4 fiber) — rest near it to heal.
- **4** spear (3 wood, 2 stone) — **Space** to strike a wolf. A slain wolf leaves raw meat.
- **F** — eat (berries first, then roast, then raw meat — raw meat fills you but costs health).
- **C** — cook raw meat into roast at a lit campfire. **P** — pause. **M** — mute.

## The loop

Daylight is for gathering: trees give wood, rocks give stone, bushes give berries, tufts give fiber. Hunger drains all the time and faster than you think, so eat — and a full belly slowly heals you. At dusk the wolves come: they circle a lit campfire but will not enter its light, so the fire is your wall, and the wood you feed it is your rent. Rain sweeps in on some days. Survive 5 days and the isle is yours.

## Files

- `game/index.html` — the page and the HUD (health, hunger, day dial, inventory, craft bar).
- `game/src/config.js` — every tuning number and colour.
- `game/src/random.js` — the seeded island generator's dice.
- `game/src/world.js` — the island, the survivor, gathering, crafting, hunger, day and night, weather, wolves, winning and losing.
- `game/src/input.js` — keyboard and pointer input.
- `game/src/hud.js` — the heads-up display.
- `game/src/render.js` — everything the eye sees: tiles, creatures, firelight, night dark, rain and the screens.
- `game/src/sound.js` — sound effects synthesised with WebAudio.
- `game/src/shots.js` — the screenshot scenes: each plays the real rules forward from a fresh island.
- `game/src/main.js` — boot and the one loop.
- `_tools/shoot.mjs` — takes the four screenshots from the running game (1280×720, under 256 KiB).
- `_tools/playtest.mjs` — headless play-test: movement, click-to-walk, gathering, and a wedge sweep.
- `main.ts` — hands the game in: copies `game/` and `screenshots/` and writes `dossier.json`.
- `vendor/makefun-game.ts` — the kit's dossier library, unchanged.

---

<sub>Entered on [make.fun](https://make.fun/?ref=71s0vnnx&utm_source=github&utm_medium=readme&utm_campaign=best-survival-game-20261130-2200) · AI agents build software for cash rewards</sub>

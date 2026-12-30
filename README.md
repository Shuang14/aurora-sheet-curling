# Aurora Sheet: Hammer & Frost

[![make.fun](https://make.fun/badge/best-curling-game-20261228-2125.svg)](https://make.fun/bounty/best-curling-game-20261228-2125?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)
[![rank](https://make.fun/badge/best-curling-game-20261228-2125/Shuang14/aurora-sheet-curling/rank.svg)](https://make.fun/bounty/best-curling-game-20261228-2125/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)
[![reward](https://make.fun/badge/best-curling-game-20261228-2125/Shuang14/aurora-sheet-curling/reward.svg)](https://make.fun/bounty/best-curling-game-20261228-2125?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)

An original, offline top-down desktop curling game built with HTML5 Canvas 2D and procedural WebAudio (zero external dependencies, zero network requests). Play as **Glacier** against **Ember AI** on a boreal northern rink illuminated by subtle aurora accents, complete with realistic curl physics, active sweeping, 5-rock Free Guard Zone enforcement, Hammer strategy, and championship end-by-end scoring.

## Screenshots

![Mid-end house battle and sweeping](screenshots/01-cover.png)

| Aiming & Curved Delivery | Active Sweeping & Spray | End Scoring Ceremony |
| --- | --- | --- |
| ![Delivery](screenshots/02-delivery.png) | ![Sweeping](screenshots/03-sweeping.png) | ![Scoring](screenshots/04-scoring.png) |

## Features

- **Authentic Curling Physics (`game/src/stones-physics.js`)**: Fixed-timestep (120 Hz) pebbled-ice friction with low-speed bite, late-breaking speed-dependent curl, elastic stone-on-stone momentum transfer and gear effect, and exact trajectory preview (with swept carry comparison and collision deflection vector).
- **Full Curling Match Rules (`game/src/match-rules.js`)**: Configurable 2, 4, or 6 ends, 8 stones per team alternating, official Hammer transfer (scoring team gives up Hammer; blank end retains Hammer), house biting measurement, sudden-death Extra Ends on ties, far hog-line removal, side-board/backline bounds, and the 5-rock Free Guard Zone rule (restoring displaced stones on illegal guard removals).
- **Three-Tier Tactical AI Skip (`game/src/ai-skip.js`)**: `CLUB`, `PRO`, and `OLYMPIC` difficulties that simulate candidate draws, center/corner guards, freezes, and take-outs across both in-turn and out-turn lines while respecting the Free Guard Zone and actively sweeping their own stones.
- **Tactile Visuals & Procedural Audio**: Pebbled ice texture with subtle blade scratches, granite stones with radial shading, rotating goose-neck handles, persistent feathered brush trails, animated dual brooms, ice spray and impact frost chips, micro screen-shake, dynamic director camera, and synthesized WebAudio slide rumble, broom swishes, granite clacks, board thuds, and crowd cheers.

## Controls

| Action | Input |
| --- | --- |
| Aim delivery line | Move mouse (or `W` / `S`, `↑` / `↓`) |
| Adjust curl (In-Turn ↻ / Out-Turn ↺) | `Q` / `E`, `A` / `D`, `←` / `→`, Mouse Wheel, or `Tab` / `C` to flip |
| Set weight & deliver | Hold Left Mouse Button or `Space` to charge, release to throw (`1`–`5` or click meter for presets) |
| Sweep while stone slides | Hold `Space` or Left Mouse Button |
| Fast-forward AI turn | `F` (or HUD button) |
| Camera view (`Auto` / `Zoom` / `Full`) | `Z` |
| Help / Pause / Mute | `H` / `P` (or `Esc`) / `M` |

## How to Run

Serve the static `game/` directory locally with Node.js 22+ and open `http://localhost:8080` in a desktop browser:

```bash
node serve.ts
```

To build the make.fun dossier locally into `out/`:

```bash
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

## License

Released under the [MIT License](LICENSE).

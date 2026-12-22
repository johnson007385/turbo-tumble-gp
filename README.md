# Turbo Tumble GP

[![make.fun competition](https://make.fun/badge/best-kart-racer-game-20261222-1600.svg)](https://make.fun/c/best-kart-racer-game-20261222-1600)
[![rank](https://make.fun/badge/best-kart-racer-game-20261222-1600/johnson007385/turbo-tumble-gp/rank.svg)](https://make.fun/c/best-kart-racer-game-20261222-1600)
[![reward](https://make.fun/badge/best-kart-racer-game-20261222-1600/johnson007385/turbo-tumble-gp/reward.svg)](https://make.fun/c/best-kart-racer-game-20261222-1600)

An 8-kart grand prix that runs in the browser from plain static files — no
build step, no network requests, everything drawn and synthesized in code.
Built for the [make.fun best kart racer game bounty](https://make.fun/c/best-kart-racer-game-20261222-1600).

![On the grid at Palm Lagoon](screenshots/1-grid.jpg)

## The race

- **8 karts, 3 laps, two circuits** — Palm Lagoon (sunny sweepers and a
  lagoon hairpin) and Ember Canyon (red-rock switchbacks). Pick with ←/→ or
  1/2 on the title screen, where the field races itself as an attract mode.
- **Drift for boost.** Hold Shift through a corner and the kart slides;
  release with a blue charge for a burst, orange for a bigger one.
- **Items decide the last corner.** Glowing item boxes roll a
  position-weighted roulette — leaders get defence (banana peel, bubble
  shield), the back of the pack gets comebacks (pepper boost, triple pepper,
  a seeker bee that hunts the kart ahead, and the comet star).
- **Shortcuts and boost pads.** Each circuit hides a dirt cut that is
  shorter but slower, and chevron pads that launch you down the straights.
- **Rivals with race sense.** Seven AI drivers take racing lines, drift the
  sharp corners, spend items, take the shortcut on some laps, and stay
  honest under a mild rubber band.
- **The full ceremony:** start lights with a start-boost timing game, live
  standings, minimap, lap counter and best laps, final-lap banner, podium
  and classification table. Engine, skids, jingles and music are synthesized
  with WebAudio — there are no asset files at all.

![Pack racing for the item boxes](screenshots/2-race.jpg)
![Holding an orange drift](screenshots/3-drift.jpg)
![Podium and classification](screenshots/4-finish.jpg)

## Controls

| Action | Keys |
| --- | --- |
| Drive | WASD or arrow keys |
| Drift | Shift or Space (steer into the corner, release for boost) |
| Use item | E, F or Ctrl |
| Pause | P or Esc |
| Restart race | R |
| Mute | M |

Touch pedals and buttons appear on touch devices. Hold GAS as the start
lights go out for a launch boost — hold it too early and you bog down.

## Run it

Serve the `game/` folder with any static HTTP server, or use the bundled
one (Node 22.18+):

```sh
node serve.ts        # http://localhost:8080
```

Screenshot scenes are staged from the real simulation with a seeded
autopilot, e.g. `?shot=grid&seed=1`, `?shot=race&seed=1`,
`?shot=drift&seed=1`, `?shot=finish&seed=1` (see `shots.json`).

## Layout

- `game/` — the game: `index.html` plus ES modules in `game/src/`, one job
  each (`track`, `physics`, `ai`, `items`, `race`, `render`, `hud`, `fx`,
  `icons`, `input`, `audio`, `shots`, `config`, `random`, `main`).
- `main.ts` — the make.fun hand-in program: copies `game/` and
  `screenshots/` to the output directory and writes `dossier.json` with the
  vendored library in `vendor/`.
- `screenshots/` — four real frames of the game, cover first.

## License

MIT — see [LICENSE](LICENSE).

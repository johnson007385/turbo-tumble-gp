// Staged screenshot scenes behind ?shot=grid|race|drift|finish. Each scene
// plays the real simulation forward with an autopilot in the player's seat —
// same physics, same AI, same items — so every frame is a moment the game
// genuinely produces, and the same seed always gives the same frame.

import { TRACK_DEFS } from './track.js';
import { createRace, stepRace, allFinished } from './race.js';
import { createAiState, driveAi } from './ai.js';
import { createFx, fxEvent, fxStep } from './fx.js';
import { makeRng } from './random.js';

const DT = 1 / 60;

function autopilot(race, ai, dt) {
  const input = driveAi(race, race.karts[0], ai, dt);
  race.karts[0].topFactor = 1.032;
  return input;
}

function runSteps(race, fx, ai, steps, collectFx = true) {
  for (let i = 0; i < steps; i += 1) {
    const input = race.phase === 'countdown'
      ? { throttle: 0, steer: 0, drift: false }
      : autopilot(race, ai, DT);
    const events = stepRace(race, input, DT);
    if (collectFx) {
      for (const ev of events) fxEvent(fx, ev);
      fxStep(fx, race, DT);
    }
  }
}

function cameraFor(race, zoom) {
  const player = race.karts[0];
  return {
    x: player.x + Math.cos(player.heading) * 60,
    y: player.y + Math.sin(player.heading) * 60,
    heading: player.heading,
    zoom,
  };
}

/**
 * Stage a named scene and return { race, fx, camera, screen } for one frame.
 * Unknown names fall back to the grid.
 */
export function stageShot(name, seed = 1) {
  const def = TRACK_DEFS[0];
  const race = createRace(def, seed);
  const fx = createFx(seed * 31 + 7);
  const ai = createAiState(makeRng(seed * 17 + 3), 1.02);
  ai.aggression = 1;
  const player = race.karts[0];

  if (name === 'race') {
    // Hunt for the pack moment: lap two or later, rivals all around, and a
    // row of item boxes on the road ahead — the whole game in one frame.
    runSteps(race, fx, ai, Math.round(26 / DT));
    for (let i = 0; i < Math.round(34 / DT); i += 1) {
      runSteps(race, fx, ai, 1);
      const frac = player.nearIndex / race.track.samples.length;
      const rivalsNear = race.karts.filter((k) => !k.isPlayer &&
        Math.hypot(k.x - player.x, k.y - player.y) < 560).length;
      const boxesNear = race.boxes.filter((b) => b.active &&
        Math.hypot(b.x - player.x, b.y - player.y) < 540).length;
      if (player.lap >= 2 && rivalsNear >= 4 && boxesNear >= 2 &&
          frac > 0.08 && frac < 0.9 && player.position >= 2 && player.position <= 6) {
        break;
      }
    }
    if (!player.item && player.roulette <= 0) player.item = 'bee';
    return { race, fx, camera: cameraFor(race, 0.94), screen: 'race' };
  }

  if (name === 'drift') {
    // Race into the pack, then drive the signature move by hand: hold a
    // drift through the next real corner until the charge turns orange,
    // with rivals in frame. Same inputs a player's fingers would make.
    runSteps(race, fx, ai, Math.round(24 / DT));
    const samples = race.track.samples;
    let latched = false;
    let latchSteps = 0;
    for (let i = 0; i < Math.round(30 / DT); i += 1) {
      const ahead = samples[(player.nearIndex + 42) % samples.length];
      const rivalsNear = race.karts.filter((k) => !k.isPlayer &&
        Math.hypot(k.x - player.x, k.y - player.y) < 560).length;
      const frac = player.nearIndex / samples.length;
      if (!latched && Math.abs(ahead.curve) > 0.45 && player.forwardSpeed > 235 &&
          rivalsNear >= 3 && frac > 0.1 && frac < 0.88) {
        latched = true;
      }
      let input = autopilot(race, ai, DT);
      if (latched) {
        // Fingers on the drift button: autopilot steering, drift held.
        input = { ...input, throttle: 1, drift: true, useItem: false };
        latchSteps += 1;
        if (latchSteps > 24 && !player.drift.active) {
          latched = false; // slide ended early; wait for the next corner
          latchSteps = 0;
        }
      }
      const events = stepRace(race, input, DT);
      for (const ev of events) fxEvent(fx, ev);
      fxStep(fx, race, DT);
      if (player.drift.active && player.drift.charge >= 1.16 && rivalsNear >= 2) break;
    }
    if (!player.item && player.roulette <= 0) player.item = 'boost';
    return { race, fx, camera: cameraFor(race, 0.95), screen: 'race' };
  }

  if (name === 'finish') {
    // The whole Grand Prix, fast-forwarded to the classification.
    let steps = 0;
    const maxSteps = Math.round(320 / DT);
    while (!allFinished(race) && steps < maxSteps) {
      const collect = steps > maxSteps - Math.round(20 / DT) || race.phase === 'finished';
      runSteps(race, fx, ai, 30, collect);
      steps += 30;
    }
    return { race, fx, camera: cameraFor(race, 0.9), screen: 'results' };
  }

  // grid: lights coming on, eight karts on their slots, arch overhead.
  race.countdown = 2.45;
  runSteps(race, fx, ai, Math.round(0.4 / DT));
  const camera = cameraFor(race, 0.99);
  camera.x -= Math.cos(player.heading) * 95;
  camera.y -= Math.sin(player.heading) * 95;
  return { race, fx, camera, screen: 'race' };
}

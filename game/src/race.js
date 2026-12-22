// Race orchestration: the grid, the countdown (with a start-boost timing
// game), lap and sector tracking, live positions, kart-to-kart bumps, boost
// pads and the finish. Rendering and audio only read this state; every rule
// that decides who won lives here and in physics/items/ai.

import { KART, RACE, ROSTER } from './config.js';
import { buildTrack, pointAtFraction } from './track.js';
import { stepKart, spinKart } from './physics.js';
import { createItemBoxes, stepItems, useItem } from './items.js';
import { createAiState, driveAi, onAiLap } from './ai.js';
import { makeRng } from './random.js';

function makeKart(entry, id) {
  return {
    id,
    name: entry.name,
    driver: entry.driver,
    body: entry.body,
    trim: entry.trim,
    helmet: entry.helmet,
    isPlayer: id === 0,
    x: 0, y: 0, heading: 0, vx: 0, vy: 0,
    steerVis: 0, forwardSpeed: 0, sideSpeed: 0,
    near: null, nearIndex: 0, lateral: 0, surface: 'road',
    drift: { active: false, dir: 1, charge: 0, tierAnnounced: false },
    boost: 0, shield: 0, comet: 0, spin: 0, spinDir: 1, bogged: 0,
    item: null, roulette: 0,
    lap: 1, sector: 0, lapStart: 0, bestLap: Infinity, lastLap: null,
    progressDist: 0, position: id + 1, prevPosition: id + 1,
    finished: false, finishTime: null, finishOrder: 0,
    topFactor: 1, wrongWay: false, padCooldown: 0,
  };
}

/** Set up a fresh race on a track definition with a deterministic seed. */
export function createRace(trackDef, seed = 1) {
  const track = buildTrack(trackDef);
  const rng = makeRng(seed * 2654435761 + trackDef.id.length * 97);
  const karts = ROSTER.slice(0, RACE.racers).map((entry, id) => makeKart(entry, id));
  const aiStates = karts.map((kart, id) =>
    id === 0 ? null : createAiState(rng, ROSTER[id].skill));

  // Starting grid: two columns behind the line, pole on the inside.
  const start = pointAtFraction(track, 0, 0);
  const startSample = track.samples[start.index];
  karts.forEach((kart, id) => {
    const row = Math.floor(id / 2);
    const col = id % 2 === 0 ? -0.42 : 0.42;
    const back = 70 + row * 62;
    kart.x = startSample.x - startSample.tx * back + startSample.nx * col * startSample.halfW;
    kart.y = startSample.y - startSample.ty * back + startSample.ny * col * startSample.halfW;
    kart.heading = Math.atan2(startSample.ty, startSample.tx);
    kart.nearIndex = start.index;
    kart.progressDist = -back;
  });

  const pads = trackDef.boostPads.map((pad) => {
    const p = pointAtFraction(track, pad.at, pad.lateral);
    return { x: p.x, y: p.y, heading: p.heading };
  });

  return {
    track, rng, karts, aiStates, pads,
    boxes: createItemBoxes(track),
    peels: [], bees: [], events: [],
    phase: 'countdown', // countdown -> racing -> finished
    countdown: RACE.countdownSeconds,
    countdownStage: 4,
    time: 0,
    finishCount: 0,
    playerFinishAt: null,
    startBoostArmed: false,
    banner: null, // {text, sub, until} read by the HUD
  };
}

function setBanner(race, text, sub, seconds = 2.2) {
  race.banner = { text, sub, until: race.time + seconds };
}

function updateProgress(race, kart, dt) {
  const track = race.track;
  const n = track.samples.length;
  const spacing = track.length / n;
  let delta = kart.nearIndex - kart.prevIndex;
  if (delta > n / 2) delta -= n;
  if (delta < -n / 2) delta += n;
  delta = Math.max(-40, Math.min(40, delta));
  kart.progressDist += delta * spacing;
  kart.prevIndex = kart.nearIndex;

  const frac = kart.nearIndex / n;
  const sector = Math.floor(frac * 4) % 4;
  // Sector before this step's transition: crossing the line moves the kart
  // into sector 0, and the lap check below must still see sector 3.
  const sectorBefore = kart.sector;
  if (sector === (kart.sector + 1) % 4) kart.sector = sector;

  kart.wrongWay = kart.forwardSpeed > 55 &&
    (Math.cos(kart.heading) * kart.near.sample.tx +
     Math.sin(kart.heading) * kart.near.sample.ty) < -0.45;

  // Crossing the line counts only with all four sectors visited in order,
  // so the shortcut (which rejoins up the road) still has to earn its lap.
  if (kart.prevFrac > 0.85 && frac < 0.15 && race.phase !== 'countdown') {
    if (sectorBefore === 3 || kart.lap === 1 && race.time > 20) {
      const lapTime = race.time - kart.lapStart;
      if (kart.lap >= 1 && race.time > 5) {
        kart.lastLap = lapTime;
        if (lapTime < kart.bestLap) kart.bestLap = lapTime;
      }
      kart.lapStart = race.time;
      kart.sector = 0;
      if (kart.lap >= RACE.laps && !kart.finished) {
        kart.finished = true;
        kart.finishTime = race.time;
        race.finishCount += 1;
        kart.finishOrder = race.finishCount;
        race.events.push({ type: 'finish', kartId: kart.id, x: kart.x, y: kart.y });
        if (kart.isPlayer) {
          race.phase = 'finished';
          race.playerFinishAt = race.time;
        }
      } else {
        kart.lap += 1;
        if (kart.isPlayer && kart.lap === RACE.laps) {
          setBanner(race, 'FINAL LAP!', 'Bring it home', 2.4);
          race.events.push({ type: 'final-lap', kartId: kart.id, x: kart.x, y: kart.y });
        } else if (kart.isPlayer) {
          setBanner(race, `LAP ${kart.lap}`, '', 1.6);
        }
        if (!kart.isPlayer) onAiLap(race.aiStates[kart.id], race.rng);
      }
    }
  }
  kart.prevFrac = frac;
  void dt;
}

function updatePositions(race) {
  const sorted = [...race.karts].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.progressDist - a.progressDist;
  });
  sorted.forEach((kart, i) => {
    kart.prevPosition = kart.position;
    kart.position = i + 1;
  });
  race.standings = sorted;
}

function collideKarts(race) {
  const karts = race.karts;
  for (let i = 0; i < karts.length; i += 1) {
    for (let j = i + 1; j < karts.length; j += 1) {
      const a = karts[i];
      const b = karts[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy);
      const minDist = KART.radius * 2 - 4;
      if (dist === 0 || dist >= minDist) continue;
      const nx = dx / dist;
      const ny = dy / dist;
      const push = (minDist - dist) / 2;
      a.x -= nx * push; a.y -= ny * push;
      b.x += nx * push; b.y += ny * push;
      // Comet karts spin whoever they touch; everyone else just bumps.
      if (a.comet > 0 && b.comet <= 0) spinKart(b, race.events, 'comet');
      if (b.comet > 0 && a.comet <= 0) spinKart(a, race.events, 'comet');
      const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
      if (rel < 0) {
        const impulse = -rel * 0.42;
        a.vx -= nx * impulse; a.vy -= ny * impulse;
        b.vx += nx * impulse; b.vy += ny * impulse;
        if (rel < -120) {
          race.events.push({ type: 'bump', kartId: a.id, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
        }
      }
    }
  }
}

/**
 * Advance the whole race. `playerInput` drives kart 0; in staged screenshot
 * scenes the caller passes an AI input for the player instead.
 */
export function stepRace(race, playerInput, dt) {
  race.events.length = 0;
  const player = race.karts[0];

  if (race.phase === 'countdown') {
    race.countdown -= dt;
    const stage = Math.ceil(race.countdown);
    if (stage !== race.countdownStage && stage >= 1 && stage <= 3) {
      race.countdownStage = stage;
      race.events.push({ type: 'countdown', stage, kartId: 0, x: player.x, y: player.y });
    }
    // Start-boost timing: gas in the last beat before GO launches you;
    // holding it from early bogs the engine down.
    if (playerInput.throttle > 0.5) {
      if (race.countdown <= 0.38) race.startBoostArmed = true;
      else if (race.countdown > 1.2) race.startBogged = true;
    }
    for (const kart of race.karts) {
      const input = kart.isPlayer ? playerInput : { throttle: 0, steer: 0, drift: false };
      stepKart(race.track, kart, input, dt, race.events, true);
      kart.prevIndex = kart.nearIndex;
      kart.prevFrac = kart.nearIndex / race.track.samples.length;
    }
    if (race.countdown <= 0) {
      race.phase = 'racing';
      race.time = 0;
      for (const kart of race.karts) {
        kart.lapStart = 0;
        if (!kart.isPlayer) {
          // Rivals launch with varied reactions; some nail the start boost.
          kart.launchDelay = race.rng.range(0.02, 0.34);
          if (race.rng.chance(0.3)) kart.boost = 0.8;
        }
      }
      if (race.startBoostArmed && !race.startBogged) {
        player.boost = 1.0;
        setBanner(race, 'GO!', 'Perfect start!', 1.4);
        race.events.push({ type: 'start-boost', kartId: 0, x: player.x, y: player.y });
      } else if (race.startBogged) {
        player.bogged = 0.9;
        setBanner(race, 'GO!', 'Bogged down...', 1.4);
      } else {
        setBanner(race, 'GO!', '', 1.1);
      }
      race.events.push({ type: 'go', kartId: 0, x: player.x, y: player.y });
    }
    updatePositions(race);
    return race.events;
  }

  race.time += dt;

  for (const kart of race.karts) {
    let input;
    if (kart.isPlayer) {
      input = playerInput;
      kart.topFactor = 1;
    } else if (kart.launchDelay > 0) {
      kart.launchDelay -= dt;
      input = { throttle: 0, steer: 0, drift: false };
    } else {
      input = driveAi(race, kart, race.aiStates[kart.id], dt);
    }
    if (input.useItem) useItem(race, kart, race.events);
    stepKart(race.track, kart, input, dt, race.events, false);
    kart.padCooldown = Math.max(0, kart.padCooldown - dt);
    for (const pad of race.pads) {
      if (kart.padCooldown <= 0 && Math.hypot(kart.x - pad.x, kart.y - pad.y) < 44) {
        kart.boost = Math.max(kart.boost, 0.85);
        kart.padCooldown = 1.2;
        race.events.push({ type: 'pad', kartId: kart.id, x: pad.x, y: pad.y });
      }
    }
    updateProgress(race, kart, dt);
  }

  collideKarts(race);
  stepItems(race, dt, race.events);
  updatePositions(race);

  const playerKart = race.karts[0];
  if (playerKart.position < playerKart.prevPosition && race.phase === 'racing') {
    race.events.push({ type: 'overtake', kartId: 0, x: playerKart.x, y: playerKart.y });
  }
  return race.events;
}

/** True once every kart has a finish time (results are final). */
export function allFinished(race) {
  return race.karts.every((k) => k.finished);
}

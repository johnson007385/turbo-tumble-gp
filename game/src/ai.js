// Rival drivers. Each AI aims at a point up the centreline, offset toward the
// inside of the coming corner (a simple racing line), brakes for curvature it
// can see ahead, drifts the sharp ones for the release boost, takes the dirt
// shortcut on some laps, and spends items with basic race sense. A mild
// rubber band keeps the pack honest without ever teleporting anyone.

import { KART } from './config.js';
import { forwardSpeed } from './physics.js';

function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/** Fresh per-kart AI memory (kept off the kart so the player needs none). */
export function createAiState(rng, skill) {
  return {
    skill,
    laneBias: rng.range(-0.32, 0.32),
    aggression: rng.range(0.35, 1),
    itemTimer: rng.range(1.5, 5),
    shortcutLap: rng.chance(0.45),
    shortcutStage: 0,
    driftCooldown: 0,
    wasDrifting: false,
    wobblePhase: rng.range(0, Math.PI * 2),
  };
}

/**
 * Produce this step's input for an AI kart. `race` gives the track, the
 * player's progress for rubber-banding and the other karts for avoidance.
 */
export function driveAi(race, kart, ai, dt) {
  const track = race.track;
  const samples = track.samples;
  const n = samples.length;
  const vf = forwardSpeed(kart);
  const idx = kart.nearIndex;

  // Rubber band: a touch faster when the player is up the road, a touch
  // slower when the AI is running away. Capped so skill still decides.
  const player = race.karts[0];
  const gap = player.progressDist - kart.progressDist;
  const rubber = Math.max(0.94, Math.min(1.075, 1 + gap * 0.000045));
  kart.topFactor = ai.skill * rubber;

  // --- shortcut routing ---------------------------------------------------
  const via = track.def.shortcut.via;
  let target = null;
  if (ai.shortcutLap && ai.shortcutStage < via.length) {
    const entry = via[0];
    const distEntry = Math.hypot(kart.x - entry[0], kart.y - entry[1]);
    if (ai.shortcutStage === 0 && distEntry < 330) ai.shortcutStage = 1;
    if (ai.shortcutStage > 0) {
      const wp = via[Math.min(ai.shortcutStage, via.length - 1)];
      if (Math.hypot(kart.x - wp[0], kart.y - wp[1]) < 95) {
        ai.shortcutStage += 1;
      } else {
        target = { x: wp[0], y: wp[1] };
      }
      if (ai.shortcutStage >= via.length) target = null;
    }
  }

  // --- racing line target -------------------------------------------------
  const lookAhead = Math.round(26 + Math.abs(vf) * 0.16);
  let maxCurve = 0;
  let curveAhead = 0;
  for (let k = 8; k < lookAhead + 46; k += 6) {
    const c = samples[(idx + k) % n].curve;
    if (Math.abs(c) > Math.abs(maxCurve)) maxCurve = c;
    if (k < lookAhead) curveAhead += c;
  }
  if (!target) {
    const s = samples[(idx + lookAhead) % n];
    // Inside of the coming bend, plus a personal lane bias and a slow wobble
    // so rivals do not drive in a single-file train.
    const wobble = Math.sin(race.time * 0.35 + ai.wobblePhase) * 0.14;
    let lane = ai.laneBias + wobble - Math.max(-0.62, Math.min(0.62, curveAhead * 0.55));
    // Avoid the kart directly ahead by stepping out of its lane.
    for (const other of race.karts) {
      if (other.id === kart.id) continue;
      const dx = other.x - kart.x;
      const dy = other.y - kart.y;
      const ahead = dx * Math.cos(kart.heading) + dy * Math.sin(kart.heading);
      const side = -dx * Math.sin(kart.heading) + dy * Math.cos(kart.heading);
      if (ahead > 0 && ahead < 85 && Math.abs(side) < 34) {
        lane += side > 0 ? -0.5 : 0.5;
      }
    }
    lane = Math.max(-0.78, Math.min(0.78, lane));
    target = { x: s.x + s.nx * lane * s.halfW, y: s.y + s.ny * lane * s.halfW };
  }

  const desiredHeading = Math.atan2(target.y - kart.y, target.x - kart.x);
  const headingError = wrapAngle(desiredHeading - kart.heading);
  const steer = Math.max(-1, Math.min(1, headingError * 2.6));

  // --- throttle from curvature -------------------------------------------
  const cornerSeverity = Math.min(1, Math.abs(maxCurve) / 1.15);
  let desiredSpeed = KART.topSpeed * ai.skill * rubber *
    (1.04 - cornerSeverity * 0.52);
  if (kart.surface === 'offroad') desiredSpeed = Math.min(desiredSpeed, 190);
  if (Math.abs(headingError) > 1.15) desiredSpeed = Math.min(desiredSpeed, 120);
  let throttle = 1;
  if (vf > desiredSpeed + 42) throttle = -0.85;
  else if (vf > desiredSpeed + 12) throttle = 0.15;

  // --- drift the sharp corners -------------------------------------------
  const sharp = Math.abs(maxCurve) > 0.62 && Math.abs(headingError) > 0.22;
  ai.driftCooldown = Math.max(0, ai.driftCooldown - dt);
  if (ai.wasDrifting && !kart.drift.active) ai.driftCooldown = 2.4;
  ai.wasDrifting = kart.drift.active;
  let drift = false;
  if (kart.drift.active) {
    // Commit to the slide: keep steering into the drift so the charge can
    // build to orange, and release into the boost as the road straightens.
    const stillTurning = headingError * kart.drift.dir > -0.85;
    drift = stillTurning && kart.drift.charge < 1.3 && vf > 130;
    if (drift) return { throttle: 1, steer: kart.drift.dir * 0.72, drift, useItem: false };
  } else if (sharp && vf > 215 && ai.aggression > 0.45 && ai.driftCooldown <= 0) {
    drift = true;
  }

  // --- item sense ----------------------------------------------------------
  ai.itemTimer -= dt;
  let useItem = false;
  if (kart.item && kart.roulette <= 0 && ai.itemTimer <= 0) {
    const item = kart.item;
    if (item === 'shield' || item === 'comet') useItem = true;
    else if (item === 'boost' || item === 'triple' || item === 'boost2' || item === 'boost1') {
      useItem = cornerSeverity < 0.45;
    } else if (item === 'bee') {
      useItem = race.karts.some((o) => o.id !== kart.id &&
        o.progressDist > kart.progressDist && o.progressDist - kart.progressDist < 1500);
    } else if (item === 'peel') {
      useItem = race.karts.some((o) => o.id !== kart.id &&
        kart.progressDist - o.progressDist > 0 && kart.progressDist - o.progressDist < 420) ||
        ai.aggression > 0.8;
    }
    if (useItem) ai.itemTimer = 2.5 + ai.aggression * 3;
    else ai.itemTimer = 0.4;
  }

  return { throttle, steer, drift, useItem };
}

/** Reset the per-lap AI choices when a kart crosses the line. */
export function onAiLap(ai, rng) {
  ai.shortcutLap = rng.chance(0.45);
  ai.shortcutStage = 0;
  ai.laneBias = rng.range(-0.32, 0.32);
}

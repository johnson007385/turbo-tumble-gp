// Kart handling: an arcade bicycle-ish model with real velocity, so drifting
// is a slide you hold and release, not a steering multiplier. Velocity is
// decomposed into forward / sideways parts each step; grip kills the sideways
// part fast on tarmac and slowly in a drift, which is the whole feel.

import { KART } from './config.js';
import { barrierLateral, nearestSample, shortcutDistance, surfaceAt } from './track.js';

export function forwardSpeed(kart) {
  return kart.vx * Math.cos(kart.heading) + kart.vy * Math.sin(kart.heading);
}

export function speed(kart) {
  return Math.hypot(kart.vx, kart.vy);
}

function surfaceGrip(surface, drifting) {
  if (drifting) return KART.gripDrift;
  if (surface === 'road' || surface === 'kerb') return KART.gripRoad;
  if (surface === 'dirt') return KART.gripDirt;
  return KART.gripOffroad;
}

function surfaceTopSpeed(kart, surface) {
  let top = KART.topSpeed * (kart.topFactor || 1);
  if (kart.boost > 0 || kart.comet > 0) top = KART.boostTopSpeed * (kart.topFactor || 1);
  if (surface === 'offroad') top = Math.min(top, KART.offroadTopSpeed);
  if (surface === 'dirt') top = Math.min(top, KART.dirtTopSpeed + (kart.boost > 0 ? 90 : 0));
  return top;
}

/** Start a spin-out (item hit, peel, comet bump) unless shielded or a comet. */
export function spinKart(kart, events, cause) {
  if (kart.comet > 0) return false;
  if (kart.shield > 0) {
    kart.shield = 0;
    events.push({ type: 'shield-block', kartId: kart.id, x: kart.x, y: kart.y });
    return false;
  }
  if (kart.spin > 0) return false;
  kart.spin = KART.spinSeconds;
  kart.spinDir = kart.id % 2 === 0 ? 1 : -1;
  kart.drift.active = false;
  kart.drift.charge = 0;
  kart.boost = 0;
  events.push({ type: 'spin', kartId: kart.id, x: kart.x, y: kart.y, cause });
  return true;
}

/**
 * Advance one kart by dt under `input` ({throttle, steer, drift}).
 * `locked` holds the kart on the grid during the countdown.
 */
export function stepKart(track, kart, input, dt, events, locked = false) {
  kart.near = nearestSample(track, kart.x, kart.y, kart.nearIndex);
  kart.nearIndex = kart.near.index;
  kart.lateral = kart.near.lateral;
  kart.surface = surfaceAt(track, kart.x, kart.y, kart.near);

  kart.boost = Math.max(0, kart.boost - dt);
  kart.shield = Math.max(0, kart.shield - dt);
  kart.comet = Math.max(0, kart.comet - dt);
  kart.bogged = Math.max(0, (kart.bogged || 0) - dt);

  const fx = Math.cos(kart.heading);
  const fy = Math.sin(kart.heading);
  let vf = kart.vx * fx + kart.vy * fy;

  if (locked) {
    kart.vx = 0; kart.vy = 0;
    kart.steerVis += ((input.steer || 0) - kart.steerVis) * Math.min(1, dt * 10);
    return;
  }

  if (kart.spin > 0) {
    kart.spin -= dt;
    const t = Math.max(0, kart.spin / KART.spinSeconds);
    kart.heading += kart.spinDir * 11 * t * dt;
    kart.vx *= Math.exp(-2.6 * dt);
    kart.vy *= Math.exp(-2.6 * dt);
    kart.x += kart.vx * dt;
    kart.y += kart.vy * dt;
    kart.steerVis = 0;
    return;
  }

  // --- drift state -------------------------------------------------------
  const steer = Math.max(-1, Math.min(1, input.steer || 0));
  if (!kart.drift.active && input.drift && Math.abs(steer) > 0.25 && vf > 150) {
    kart.drift.active = true;
    kart.drift.dir = Math.sign(steer);
    kart.drift.charge = 0;
    events.push({ type: 'drift-start', kartId: kart.id, x: kart.x, y: kart.y });
  }
  if (kart.drift.active) {
    if (!input.drift || vf < 95) {
      // Release: the charge becomes boost, blue then orange.
      if (kart.drift.charge >= KART.driftChargeOrange) {
        kart.boost = Math.max(kart.boost, KART.driftBoostOrange);
        events.push({ type: 'drift-boost', kartId: kart.id, x: kart.x, y: kart.y, tier: 2 });
      } else if (kart.drift.charge >= KART.driftChargeBlue) {
        kart.boost = Math.max(kart.boost, KART.driftBoostBlue);
        events.push({ type: 'drift-boost', kartId: kart.id, x: kart.x, y: kart.y, tier: 1 });
      }
      kart.drift.active = false;
      kart.drift.charge = 0;
    } else {
      kart.drift.charge += dt;
      if (kart.drift.charge >= KART.driftChargeBlue && !kart.drift.tierAnnounced) {
        kart.drift.tierAnnounced = true;
        events.push({ type: 'drift-tier', kartId: kart.id, x: kart.x, y: kart.y });
      }
    }
  }
  if (!kart.drift.active) kart.drift.tierAnnounced = false;

  // --- steering ----------------------------------------------------------
  const speedFactor = Math.min(1, Math.abs(vf) / 130) *
    (1 - Math.max(0, Math.min(0.38, (Math.abs(vf) - 270) / 420)));
  let turn = steer;
  if (kart.drift.active) {
    // In a drift the kart keeps rotating toward the drift direction; steering
    // against it widens the slide, steering into it tightens the line.
    turn = kart.drift.dir * Math.max(0.35, Math.min(1.25, 0.78 + 0.45 * steer * kart.drift.dir));
  }
  const rate = kart.drift.active ? KART.driftSteerRate : KART.steerRate;
  kart.heading += turn * rate * speedFactor * dt * (vf < -2 ? -1 : 1);
  kart.steerVis += (steer - kart.steerVis) * Math.min(1, dt * 12);

  // --- velocity in the new heading frame ---------------------------------
  const nfx = Math.cos(kart.heading);
  const nfy = Math.sin(kart.heading);
  const nrx = -nfy;
  const nry = nfx;
  vf = kart.vx * nfx + kart.vy * nfy;
  let vl = kart.vx * nrx + kart.vy * nry;

  const top = surfaceTopSpeed(kart, kart.surface);
  const throttle = Math.max(-1, Math.min(1, input.throttle || 0));
  if (throttle > 0) {
    const power = kart.bogged > 0 ? 0.35 : 1;
    const boostPower = kart.boost > 0 || kart.comet > 0 ? 1.75 : 1;
    vf += KART.engineAccel * power * boostPower * throttle * Math.max(0, 1 - vf / (top * 1.12)) * dt;
  } else if (throttle < 0) {
    if (vf > 12) vf += KART.brakeDecel * throttle * dt;
    else vf = Math.max(-KART.reverseTopSpeed, vf + 170 * throttle * dt);
  }
  if (kart.boost > 0 || kart.comet > 0) {
    // Boost shoves even off the throttle, so pads and peppers always read.
    vf += 330 * Math.max(0, 1 - vf / (KART.boostTopSpeed * 1.05)) * dt;
  }
  if (kart.drift.active && throttle > 0 && vf < 268) {
    // A held drift keeps its momentum: the slide scrubs speed, the engine
    // feeds it back, and the charge has time to build to orange.
    vf += (268 - vf) * 1.8 * dt;
  }
  // Drag and rolling resistance.
  vf -= vf * Math.abs(vf) * KART.drag * 0.001 * dt;
  vf -= Math.sign(vf) * Math.min(Math.abs(vf), KART.rollingDrag * dt);
  if (kart.surface === 'offroad' && vf > KART.offroadTopSpeed) {
    vf -= (vf - KART.offroadTopSpeed) * 2.4 * dt;
  }
  if (kart.surface === 'dirt' && vf > KART.dirtTopSpeed && kart.boost <= 0) {
    vf -= (vf - KART.dirtTopSpeed) * 1.8 * dt;
  }

  vl *= Math.exp(-surfaceGrip(kart.surface, kart.drift.active) * dt);

  kart.vx = nfx * vf + nrx * vl;
  kart.vy = nfy * vf + nry * vl;
  kart.x += kart.vx * dt;
  kart.y += kart.vy * dt;
  kart.forwardSpeed = vf;
  kart.sideSpeed = vl;

  // --- soft barrier at the edge of the runoff ----------------------------
  kart.near = nearestSample(track, kart.x, kart.y, kart.nearIndex);
  kart.nearIndex = kart.near.index;
  kart.lateral = kart.near.lateral;
  const limit = barrierLateral(track, kart.near.sample);
  const onShortcut = shortcutDistance(track, kart.x, kart.y) <= track.def.shortcut.width / 2 + 26;
  if (Math.abs(kart.lateral) > limit && !onShortcut) {
    const s = kart.near.sample;
    const sign = Math.sign(kart.lateral);
    kart.x = s.x + s.nx * limit * sign;
    kart.y = s.y + s.ny * limit * sign;
    const vn = kart.vx * s.nx + kart.vy * s.ny;
    if (vn * sign > 0) {
      kart.vx -= s.nx * vn * 1.35;
      kart.vy -= s.ny * vn * 1.35;
      if (vn * sign > 90) events.push({ type: 'wall', kartId: kart.id, x: kart.x, y: kart.y });
    }
    kart.lateral = limit * sign;
  }
}

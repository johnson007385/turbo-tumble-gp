// Items: glowing boxes on the racing line, a position-weighted roulette so
// trailing karts get comeback tools, and the five things a box can hold —
// pepper boost, banana peel, seeker bee, bubble shield and the comet star.

import { pointAtFraction } from './track.js';
import { spinKart } from './physics.js';

export const BOX_RESPAWN_SECONDS = 6;

/** Place three boxes across the road at each of the track's item rows. */
export function createItemBoxes(track) {
  const boxes = [];
  for (const frac of track.def.itemRows) {
    for (const lateral of [-0.48, 0, 0.48]) {
      const p = pointAtFraction(track, frac, lateral);
      boxes.push({ x: p.x, y: p.y, active: true, respawn: 0, phase: boxes.length * 0.7 });
    }
  }
  return boxes;
}

/**
 * Roll an item for a kart in `position` (1 = leading) of `field` racers.
 * Leaders get defence, the back of the pack gets speed and violence.
 */
export function rollItem(rng, position, field) {
  const backness = field <= 1 ? 0 : (position - 1) / (field - 1); // 0 leader, 1 last
  const table = [
    ['peel', 26 - backness * 16],
    ['shield', 20 - backness * 8],
    ['boost', 22 + backness * 10],
    ['bee', 10 + backness * 22],
    ['triple', backness * 16],
    ['comet', Math.max(0, backness - 0.45) * 22],
  ];
  let total = 0;
  for (const [, w] of table) total += w;
  let roll = rng.next() * total;
  for (const [item, w] of table) {
    roll -= w;
    if (roll <= 0) return item;
  }
  return 'boost';
}

/** Fire the kart's held item. Returns true if something was used. */
export function useItem(race, kart, events) {
  const item = kart.item;
  if (!item || kart.roulette > 0 || kart.spin > 0) return false;
  const fx = Math.cos(kart.heading);
  const fy = Math.sin(kart.heading);
  if (item === 'boost' || item === 'triple') {
    kart.boost = Math.max(kart.boost, 1.15);
    kart.item = item === 'triple' ? 'triple2' : null;
    if (kart.item === 'triple2') kart.item = 'boost2';
    events.push({ type: 'boost', kartId: kart.id, x: kart.x, y: kart.y });
    return true;
  }
  if (item === 'boost2') {
    kart.boost = Math.max(kart.boost, 1.15);
    kart.item = 'boost1';
    events.push({ type: 'boost', kartId: kart.id, x: kart.x, y: kart.y });
    return true;
  }
  if (item === 'boost1') {
    kart.boost = Math.max(kart.boost, 1.15);
    kart.item = null;
    events.push({ type: 'boost', kartId: kart.id, x: kart.x, y: kart.y });
    return true;
  }
  if (item === 'peel') {
    race.peels.push({
      x: kart.x - fx * 34, y: kart.y - fy * 34, ownerId: kart.id, age: 0, armDelay: 0.6,
    });
    kart.item = null;
    events.push({ type: 'peel-drop', kartId: kart.id, x: kart.x, y: kart.y });
    return true;
  }
  if (item === 'bee') {
    // Target the nearest kart ahead in race progress.
    let target = null;
    let bestGap = Infinity;
    for (const other of race.karts) {
      if (other.id === kart.id || other.finished) continue;
      const gap = other.progressDist - kart.progressDist;
      if (gap > 0 && gap < bestGap) { bestGap = gap; target = other; }
    }
    race.bees.push({
      x: kart.x + fx * 30, y: kart.y + fy * 30,
      vx: kart.vx + fx * 260, vy: kart.vy + fy * 260,
      ownerId: kart.id, targetId: target ? target.id : -1, age: 0, life: 7,
    });
    kart.item = null;
    events.push({ type: 'bee-launch', kartId: kart.id, x: kart.x, y: kart.y });
    return true;
  }
  if (item === 'shield') {
    kart.shield = 9;
    kart.item = null;
    events.push({ type: 'shield-up', kartId: kart.id, x: kart.x, y: kart.y });
    return true;
  }
  if (item === 'comet') {
    kart.comet = 5.2;
    kart.boost = Math.max(kart.boost, 5.2);
    kart.item = null;
    events.push({ type: 'comet', kartId: kart.id, x: kart.x, y: kart.y });
    return true;
  }
  return false;
}

/** Display name/icon key for a held item, folding triple-boost charges. */
export function itemDisplay(item) {
  if (!item) return null;
  if (item === 'boost2') return { icon: 'triple', charges: 2 };
  if (item === 'boost1') return { icon: 'boost', charges: 1 };
  if (item === 'triple') return { icon: 'triple', charges: 3 };
  return { icon: item, charges: 1 };
}

/** Advance boxes, peels and bees; resolve their hits. */
export function stepItems(race, dt, events) {
  for (const box of race.boxes) {
    if (!box.active) {
      box.respawn -= dt;
      if (box.respawn <= 0) box.active = true;
    }
  }
  for (const kart of race.karts) {
    if (kart.roulette > 0) {
      kart.roulette -= dt;
      if (kart.roulette <= 0) {
        kart.item = rollItem(race.rng, kart.position, race.karts.length);
        events.push({ type: 'item-ready', kartId: kart.id, x: kart.x, y: kart.y, item: kart.item });
      }
      continue;
    }
    if (kart.item || kart.finished) continue;
    for (const box of race.boxes) {
      if (!box.active) continue;
      if (Math.hypot(kart.x - box.x, kart.y - box.y) < 34) {
        box.active = false;
        box.respawn = BOX_RESPAWN_SECONDS;
        kart.roulette = 0.9;
        events.push({ type: 'item-box', kartId: kart.id, x: box.x, y: box.y });
        break;
      }
    }
  }

  // Banana peels: armed after a beat so the dropper does not eat their own.
  for (let i = race.peels.length - 1; i >= 0; i -= 1) {
    const peel = race.peels[i];
    peel.age += dt;
    if (peel.age > 45) { race.peels.splice(i, 1); continue; }
    if (peel.age < peel.armDelay) continue;
    for (const kart of race.karts) {
      if (kart.finished || kart.spin > 0) continue;
      if (Math.hypot(kart.x - peel.x, kart.y - peel.y) < 26) {
        if (spinKart(kart, events, 'peel')) {
          events.push({ type: 'peel-hit', kartId: kart.id, x: peel.x, y: peel.y });
        }
        race.peels.splice(i, 1);
        break;
      }
    }
  }

  // Seeker bees home on their target and sting exactly once.
  for (let i = race.bees.length - 1; i >= 0; i -= 1) {
    const bee = race.bees[i];
    bee.age += dt;
    bee.life -= dt;
    const target = race.karts.find((k) => k.id === bee.targetId);
    if (!target || target.finished || bee.life <= 0) { race.bees.splice(i, 1); continue; }
    const dx = target.x - bee.x;
    const dy = target.y - bee.y;
    const dist = Math.hypot(dx, dy) || 1;
    const beeSpeed = 520;
    const steer = 3.4 * dt;
    bee.vx += ((dx / dist) * beeSpeed - bee.vx) * Math.min(1, steer);
    bee.vy += ((dy / dist) * beeSpeed - bee.vy) * Math.min(1, steer);
    bee.x += bee.vx * dt;
    bee.y += bee.vy * dt;
    if (dist < 30) {
      if (spinKart(target, events, 'bee')) {
        events.push({ type: 'bee-hit', kartId: target.id, x: bee.x, y: bee.y });
      }
      race.bees.splice(i, 1);
    }
  }
}

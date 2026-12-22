// Visual effects: drift smoke, boost flames, off-road dust, comet sparkles,
// impact stars and fading skid marks. Purely cosmetic — the race simulation
// never reads this state — but it is what makes speed and hits read.

import { makeRng } from './random.js';
import { KART } from './config.js';

export function createFx(seed = 7) {
  return {
    rng: makeRng(seed),
    particles: [],
    skids: [],
    shake: 0,
  };
}

function spawn(fx, p) {
  if (fx.particles.length > 900) fx.particles.splice(0, 60);
  fx.particles.push(p);
}

/** Burst effects for race events (hits, pickups, boosts). */
export function fxEvent(fx, ev) {
  const rng = fx.rng;
  const burst = (count, color, speed, life, size, gravity = 0) => {
    for (let i = 0; i < count; i += 1) {
      const a = rng.range(0, Math.PI * 2);
      const v = rng.range(speed * 0.3, speed);
      spawn(fx, {
        x: ev.x, y: ev.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
        life: rng.range(life * 0.5, life), maxLife: life,
        size: rng.range(size * 0.5, size), color, gravity, kind: 'dot',
      });
    }
  };
  switch (ev.type) {
    case 'item-box': burst(16, '#7df0ff', 150, 0.55, 5); break;
    case 'item-ready': burst(10, '#ffffff', 90, 0.45, 4); break;
    case 'spin': case 'bee-hit': case 'peel-hit':
      burst(18, '#ffd23f', 190, 0.7, 5.5);
      if (ev.kartId === 0) fx.shake = Math.max(fx.shake, 7);
      break;
    case 'wall': burst(10, '#ffb703', 160, 0.4, 4); if (ev.kartId === 0) fx.shake = Math.max(fx.shake, 5); break;
    case 'bump': burst(8, '#ffffff', 120, 0.35, 3.6); break;
    case 'shield-block': burst(16, '#8cdcff', 170, 0.55, 5); break;
    case 'comet': burst(26, '#ffd23f', 220, 0.8, 6); break;
    case 'pad': case 'boost': case 'drift-boost':
      burst(12, ev.tier === 2 ? '#ff8a3d' : '#54c8ff', 140, 0.45, 5);
      break;
    case 'finish': burst(40, '#ffd23f', 260, 1.1, 6, 130); burst(26, '#ef5da8', 220, 1.1, 5.5, 130); break;
    default: break;
  }
}

/** Continuous emitters read from kart state each frame; also lays skid marks. */
export function fxStep(fx, race, dt) {
  const rng = fx.rng;
  for (const kart of race.karts) {
    const fxv = Math.cos(kart.heading);
    const fyv = Math.sin(kart.heading);
    const rx = -fyv;
    const ry = fxv;
    const rearX = kart.x - fxv * 15;
    const rearY = kart.y - fyv * 15;
    if (kart.drift.active && Math.abs(kart.sideSpeed) > 45) {
      const tier = kart.drift.charge >= KART.driftChargeOrange ? '#ff8a3d' : kart.drift.charge >= KART.driftChargeBlue ? '#54c8ff' : '#e8eefc';
      for (const side of [-1, 1]) {
        spawn(fx, {
          x: rearX + rx * side * 11, y: rearY + ry * side * 11,
          vx: -kart.vx * 0.12 + rng.range(-24, 24), vy: -kart.vy * 0.12 + rng.range(-24, 24),
          life: rng.range(0.3, 0.6), maxLife: 0.6, size: rng.range(4, 8),
          color: tier, gravity: 0, kind: 'smoke',
        });
        fx.skids.push({
          x: rearX + rx * side * 11, y: rearY + ry * side * 11,
          angle: Math.atan2(kart.vy, kart.vx), life: 5,
        });
      }
    }
    if ((kart.boost > 0 || kart.comet > 0) && kart.forwardSpeed > 120) {
      spawn(fx, {
        x: rearX, y: rearY,
        vx: -fxv * rng.range(160, 260) + rng.range(-30, 30),
        vy: -fyv * rng.range(160, 260) + rng.range(-30, 30),
        life: rng.range(0.16, 0.34), maxLife: 0.34, size: rng.range(6, 11),
        color: kart.comet > 0 ? '#ffd23f' : rng.chance(0.5) ? '#54c8ff' : '#ff8a3d',
        gravity: 0, kind: 'flame',
      });
    }
    if ((kart.surface === 'offroad' || kart.surface === 'dirt') && Math.abs(kart.forwardSpeed) > 90) {
      spawn(fx, {
        x: rearX + rng.range(-10, 10), y: rearY + rng.range(-10, 10),
        vx: -kart.vx * 0.2 + rng.range(-35, 35), vy: -kart.vy * 0.2 + rng.range(-35, 35),
        life: rng.range(0.35, 0.8), maxLife: 0.8, size: rng.range(5, 10),
        color: kart.surface === 'dirt' ? '#c99a5e' : '#8a9a5b', gravity: 0, kind: 'smoke',
      });
    }
    if (kart.spin > 0 && rng.chance(0.6)) {
      spawn(fx, {
        x: kart.x + rng.range(-20, 20), y: kart.y + rng.range(-20, 20),
        vx: rng.range(-30, 30), vy: rng.range(-50, -15),
        life: 0.55, maxLife: 0.55, size: rng.range(4, 7),
        color: '#ffd23f', gravity: 0, kind: 'star',
      });
    }
  }
  for (let i = fx.particles.length - 1; i >= 0; i -= 1) {
    const p = fx.particles[i];
    p.life -= dt;
    if (p.life <= 0) { fx.particles.splice(i, 1); continue; }
    p.vy += (p.gravity || 0) * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vx *= Math.exp(-1.6 * dt);
    p.vy *= Math.exp(-1.6 * dt);
  }
  for (let i = fx.skids.length - 1; i >= 0; i -= 1) {
    fx.skids[i].life -= dt;
    if (fx.skids[i].life <= 0) fx.skids.splice(i, 1);
  }
  if (fx.skids.length > 2600) fx.skids.splice(0, fx.skids.length - 2600);
  fx.shake = Math.max(0, fx.shake - dt * 26);
}

/** Draw skid marks (under karts) in world space. */
export function drawSkids(ctx, fx) {
  ctx.save();
  ctx.fillStyle = '#1c1f26';
  for (const skid of fx.skids) {
    ctx.globalAlpha = Math.min(0.34, skid.life * 0.12);
    ctx.save();
    ctx.translate(skid.x, skid.y);
    ctx.rotate(skid.angle);
    ctx.fillRect(-7, -2.6, 14, 5.2);
    ctx.restore();
  }
  ctx.restore();
}

/** Draw particles (over karts) in world space. */
export function drawParticles(ctx, fx) {
  ctx.save();
  for (const p of fx.particles) {
    const t = Math.max(0, p.life / p.maxLife);
    ctx.globalAlpha = p.kind === 'smoke' ? t * 0.4 : t * 0.95;
    ctx.fillStyle = p.color;
    if (p.kind === 'star') {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.life * 6);
      ctx.beginPath();
      for (let i = 0; i < 8; i += 1) {
        const a = i * Math.PI / 4;
        const r = i % 2 === 0 ? p.size : p.size * 0.42;
        const px = Math.cos(a) * r;
        const py = Math.sin(a) * r;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    } else {
      const r = p.kind === 'smoke' ? p.size * (1.7 - t * 0.7) : p.size * t + 1;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

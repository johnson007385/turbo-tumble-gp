// World rendering. The static circuit (ground, water, tarmac, kerbs, dirt
// shortcut, palms, grandstand) is pre-rendered once to an offscreen canvas;
// each frame the camera — heading-up, looking ahead of the player — draws
// that sheet rotated, then the living parts: skid marks, item boxes, peels,
// bees, karts with shadows and drivers, particles and the start arch.

import { makeRng, seedFromString } from './random.js';
import { nearestSample } from './track.js';
import { drawParticles, drawSkids } from './fx.js';
import { drawItemIcon } from './icons.js';

function roundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Stroke the centreline as a ribbon of varying width. */
function strokeRibbon(ctx, samples, widthOf, style, dash = null) {
  ctx.save();
  ctx.strokeStyle = style;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (dash) ctx.setLineDash(dash);
  const n = samples.length;
  for (let i = 0; i < n; i += 3) {
    const a = samples[i];
    const b = samples[(i + 3) % n];
    ctx.lineWidth = widthOf(a);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }
  ctx.restore();
}

function strokeOffsetLine(ctx, samples, offsetOf, style, width, dash = null) {
  ctx.save();
  ctx.strokeStyle = style;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  if (dash) ctx.setLineDash(dash);
  ctx.beginPath();
  const n = samples.length;
  for (let i = 0; i <= n; i += 4) {
    const s = samples[i % n];
    const off = offsetOf(s);
    const x = s.x + s.nx * off;
    const y = s.y + s.ny * off;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.stroke();
  ctx.restore();
}

function drawPalm(ctx, x, y, scale, rng, theme) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  ctx.beginPath();
  ctx.ellipse(7, 9, 20, 9, 0.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = theme.trunk;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(0, 6);
  ctx.quadraticCurveTo(3, -6, 7, -14);
  ctx.stroke();
  ctx.fillStyle = theme.treeDark;
  ctx.beginPath();
  ctx.arc(7, -14, 15, 0, Math.PI * 2);
  ctx.fill();
  for (let i = 0; i < 8; i += 1) {
    const a = (i / 8) * Math.PI * 2 + rng.range(-0.18, 0.18);
    ctx.strokeStyle = i % 2 ? theme.tree : '#2e9e57';
    ctx.lineWidth = 6.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(7, -14);
    ctx.quadraticCurveTo(7 + Math.cos(a) * 13, -14 + Math.sin(a) * 13 - 4,
      7 + Math.cos(a) * 21, -14 + Math.sin(a) * 21 + 4);
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.beginPath();
  ctx.arc(2, -19, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#6e4525';
  ctx.beginPath();
  ctx.arc(4, -12, 3.4, 0, Math.PI * 2);
  ctx.arc(10, -11, 3.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawCactus(ctx, x, y, scale, theme) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.fillStyle = 'rgba(0,0,0,0.2)';
  ctx.beginPath();
  ctx.ellipse(6, 8, 15, 7, 0.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#3f7d3a';
  roundedRect(ctx, -5, -20, 10, 30, 5);
  ctx.fill();
  roundedRect(ctx, -14, -12, 7, 15, 3.5);
  ctx.fill();
  roundedRect(ctx, 7, -16, 7, 17, 3.5);
  ctx.fill();
  ctx.fillStyle = '#ef5da8';
  ctx.beginPath();
  ctx.arc(0, -21, 3.6, 0, Math.PI * 2);
  ctx.fill();
  void theme;
  ctx.restore();
}

function drawRock(ctx, x, y, scale, rng, theme) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.fillStyle = 'rgba(0,0,0,0.2)';
  ctx.beginPath();
  ctx.ellipse(5, 7, 17, 8, 0.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = theme.decor === 'cacti' ? '#9c5638' : '#8d99a6';
  ctx.beginPath();
  const points = 7;
  for (let i = 0; i < points; i += 1) {
    const a = (i / points) * Math.PI * 2;
    const r = rng.range(10, 19);
    const px = Math.cos(a) * r;
    const py = Math.sin(a) * r * 0.78;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  ctx.beginPath();
  ctx.ellipse(-4, -5, 8, 4.5, -0.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawGrandstand(ctx, track, rng) {
  const theme = track.def.theme;
  const start = track.samples[0];
  // Sit outside the start straight, facing the grid.
  const cx = start.x - start.tx * 170 - start.nx * (start.halfW + 205);
  const cy = start.y - start.ty * 170 - start.ny * (start.halfW + 205);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(Math.atan2(start.ty, start.tx));
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  roundedRect(ctx, -148, -58, 306, 128, 12);
  ctx.fill();
  ctx.fillStyle = '#e8eefc';
  roundedRect(ctx, -155, -66, 306, 128, 12);
  ctx.fill();
  const crowd = ['#e63b2e', '#2470e0', '#ffd23f', '#2fa84f', '#ef5da8', '#f07d18', '#ffffff'];
  for (let row = 0; row < 5; row += 1) {
    for (let i = 0; i < 34; i += 1) {
      ctx.fillStyle = crowd[Math.floor(rng.next() * crowd.length)];
      ctx.beginPath();
      ctx.arc(-140 + i * 8.4 + rng.range(-1.6, 1.6), -44 + row * 17, 3.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.fillStyle = theme.accent;
  roundedRect(ctx, -155, -66, 306, 24, 10);
  ctx.fill();
  ctx.fillStyle = '#20242e';
  ctx.font = '900 17px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('TURBO TUMBLE GP', 0, -53);
  ctx.restore();
}

/** Pre-render the whole static circuit once per track. */
export function prerenderTrack(track) {
  const { bounds, def, samples } = track;
  const theme = def.theme;
  const width = Math.ceil(bounds.maxX - bounds.minX);
  const height = Math.ceil(bounds.maxY - bounds.minY);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.translate(-bounds.minX, -bounds.minY);
  const rng = makeRng(seedFromString(def.id));

  // Ground with mown stripes and soft patches.
  ctx.fillStyle = theme.ground;
  ctx.fillRect(bounds.minX, bounds.minY, width, height);
  ctx.fillStyle = theme.groundAlt;
  for (let x = bounds.minX; x < bounds.maxX; x += 190) {
    if (((x - bounds.minX) / 190) % 2 < 1) ctx.fillRect(x, bounds.minY, 95, height);
  }
  for (let i = 0; i < 260; i += 1) {
    ctx.fillStyle = rng.chance(0.5) ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.05)';
    ctx.beginPath();
    ctx.ellipse(rng.range(bounds.minX, bounds.maxX), rng.range(bounds.minY, bounds.maxY),
      rng.range(24, 90), rng.range(14, 50), rng.range(0, 3), 0, Math.PI * 2);
    ctx.fill();
  }

  // Ponds / dry lakes wherever they clear the circuit.
  for (let i = 0; i < 14; i += 1) {
    const x = rng.range(bounds.minX + 120, bounds.maxX - 120);
    const y = rng.range(bounds.minY + 120, bounds.maxY - 120);
    const near = nearestSample(track, x, y);
    if (Math.abs(near.lateral) < near.sample.halfW + 210) continue;
    const r = rng.range(70, 150);
    ctx.fillStyle = theme.sand;
    ctx.beginPath();
    ctx.ellipse(x, y, r * 1.18, r * 0.82, rng.range(0, 3), 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = theme.water;
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * 0.68, rng.range(0, 3), 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = theme.waterDeep;
    ctx.beginPath();
    ctx.ellipse(x - r * 0.18, y + r * 0.1, r * 0.55, r * 0.36, 0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = 3;
    for (let w = 0; w < 3; w += 1) {
      ctx.beginPath();
      ctx.arc(x + rng.range(-r, r) * 0.5, y + rng.range(-r, r) * 0.3, rng.range(10, 26), 0.2, 2.4);
      ctx.stroke();
    }
  }

  // Dirt shortcut under the main ribbon so its mouths blend into the road.
  const via = def.shortcut.via;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#8a6238';
  ctx.lineWidth = def.shortcut.width + 22;
  ctx.beginPath();
  via.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  ctx.stroke();
  ctx.strokeStyle = theme.dirt;
  ctx.lineWidth = def.shortcut.width;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(90,58,28,0.55)';
  ctx.lineWidth = 7;
  ctx.setLineDash([26, 30]);
  ctx.beginPath();
  via.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x - 16, y) : ctx.lineTo(x - 16, y)));
  ctx.stroke();
  ctx.beginPath();
  via.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x + 16, y) : ctx.lineTo(x + 16, y)));
  ctx.stroke();
  ctx.restore();

  // Runoff, kerbs, tarmac, edge lines, centre dashes.
  strokeRibbon(ctx, samples, (s) => (s.halfW + 52) * 2, theme.sand);
  strokeRibbon(ctx, samples, (s) => (s.halfW + 17) * 2, theme.kerbB);
  strokeRibbon(ctx, samples, (s) => (s.halfW + 17) * 2, theme.kerbA, [34, 34]);
  strokeRibbon(ctx, samples, (s) => s.halfW * 2, theme.road);
  // Tarmac wear: darker wheel tracks.
  strokeOffsetLine(ctx, samples, (s) => -s.halfW * 0.42, 'rgba(0,0,0,0.13)', 17);
  strokeOffsetLine(ctx, samples, (s) => s.halfW * 0.42, 'rgba(0,0,0,0.13)', 17);
  strokeOffsetLine(ctx, samples, (s) => -s.halfW + 5, theme.roadEdge, 5);
  strokeOffsetLine(ctx, samples, (s) => s.halfW - 5, theme.roadEdge, 5);
  strokeOffsetLine(ctx, samples, () => 0, 'rgba(255,255,255,0.35)', 4, [30, 42]);

  // Direction chevrons painted on the road.
  ctx.fillStyle = 'rgba(255,255,255,0.20)';
  for (let i = 40; i < samples.length; i += 120) {
    const s = samples[i];
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.rotate(Math.atan2(s.ty, s.tx));
    ctx.beginPath();
    ctx.moveTo(20, 0);
    ctx.lineTo(-8, -17);
    ctx.lineTo(-2, 0);
    ctx.lineTo(-8, 17);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Start line checkerboard and grid slots.
  const start = samples[0];
  ctx.save();
  ctx.translate(start.x, start.y);
  ctx.rotate(Math.atan2(start.ty, start.tx));
  const rows = 2;
  const cols = 12;
  const cellW = (start.halfW * 2) / cols;
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      ctx.fillStyle = (r + c) % 2 ? '#14161c' : '#ffffff';
      ctx.fillRect(-13 + r * 13, -start.halfW + c * cellW, 13, cellW);
    }
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 3.4;
  for (let row = 0; row < 4; row += 1) {
    for (const col of [-0.42, 0.42]) {
      const gx = -70 - row * 62;
      const gy = col * start.halfW;
      ctx.strokeRect(gx - 24, gy - 17, 48, 34);
    }
  }
  ctx.restore();

  // Tire stacks guarding the outside of the sharpest corners.
  for (let i = 0; i < samples.length; i += 9) {
    const s = samples[i];
    if (Math.abs(s.curve) < 0.78) continue;
    const side = s.curve > 0 ? -1 : 1;
    const x = s.x + s.nx * side * (s.halfW + 44);
    const y = s.y + s.ny * side * (s.halfW + 44);
    for (let t = 0; t < 3; t += 1) {
      ctx.fillStyle = t % 2 ? '#e63b2e' : '#f4f6f8';
      ctx.beginPath();
      ctx.arc(x + rng.range(-4, 4), y + rng.range(-4, 4), 13 - t * 1.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#20242e';
      ctx.beginPath();
      ctx.arc(x, y, 5.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  drawGrandstand(ctx, track, rng);

  // Scattered nature, kept clear of the ribbon and the shortcut.
  let placed = 0;
  for (let tries = 0; tries < 900 && placed < 190; tries += 1) {
    const x = rng.range(bounds.minX + 40, bounds.maxX - 40);
    const y = rng.range(bounds.minY + 40, bounds.maxY - 40);
    const near = nearestSample(track, x, y);
    if (Math.abs(near.lateral) < near.sample.halfW + 86) continue;
    const roll = rng.next();
    if (roll < 0.52) {
      if (def.decor === 'palms') drawPalm(ctx, x, y, rng.range(0.85, 1.5), rng, theme);
      else drawCactus(ctx, x, y, rng.range(0.8, 1.4), theme);
    } else if (roll < 0.74) {
      drawRock(ctx, x, y, rng.range(0.7, 1.5), rng, { ...theme, decor: def.decor });
    } else if (roll < 0.9) {
      ctx.fillStyle = theme.treeDark;
      ctx.beginPath();
      ctx.arc(x, y, rng.range(11, 20), 0, Math.PI * 2);
      ctx.arc(x + 13, y + 5, rng.range(8, 14), 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = theme.tree;
      ctx.beginPath();
      ctx.arc(x - 3, y - 4, rng.range(8, 13), 0, Math.PI * 2);
      ctx.fill();
    } else {
      const flower = ['#ef5da8', '#ffd23f', '#ffffff', '#ff7847'][Math.floor(rng.next() * 4)];
      ctx.fillStyle = flower;
      for (let f = 0; f < 7; f += 1) {
        ctx.beginPath();
        ctx.arc(x + rng.range(-17, 17), y + rng.range(-13, 13), 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    placed += 1;
  }

  return canvas;
}

/** One kart, drawn nose-up in local space then rotated to its heading. */
export function drawKart(ctx, kart, time, cameraHeading) {
  ctx.save();
  ctx.translate(kart.x, kart.y);
  // Shadow stays put while the kart spins above it.
  ctx.fillStyle = 'rgba(0,0,0,0.30)';
  ctx.beginPath();
  ctx.ellipse(5, 8, 21, 15, kart.heading, 0, Math.PI * 2);
  ctx.fill();
  ctx.rotate(kart.heading + Math.PI / 2);

  if (kart.comet > 0) {
    const glow = ctx.createRadialGradient(0, 0, 6, 0, 0, 46);
    glow.addColorStop(0, 'rgba(255,210,63,0.75)');
    glow.addColorStop(1, 'rgba(255,140,40,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, 46, 0, Math.PI * 2);
    ctx.fill();
  }

  // Wheels; the fronts visibly steer.
  ctx.fillStyle = '#14161c';
  const wheel = (x, y, steer) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(steer);
    roundedRect(ctx, -4.6, -8, 9.2, 16, 3.4);
    ctx.fill();
    ctx.fillStyle = '#3c414d';
    roundedRect(ctx, -2.2, -5, 4.4, 10, 2);
    ctx.fill();
    ctx.fillStyle = '#14161c';
    ctx.restore();
  };
  wheel(-14.5, -12, kart.steerVis * 0.5);
  wheel(14.5, -12, kart.steerVis * 0.5);
  wheel(-15.5, 12.5, 0);
  wheel(15.5, 12.5, 0);

  // Body: nose cone, side pods, cockpit surround, rear wing.
  ctx.fillStyle = kart.body;
  ctx.beginPath();
  ctx.moveTo(0, -23);
  ctx.quadraticCurveTo(9, -19, 10.5, -8);
  ctx.lineTo(13, 4);
  ctx.quadraticCurveTo(13.5, 14, 9, 17);
  ctx.lineTo(-9, 17);
  ctx.quadraticCurveTo(-13.5, 14, -13, 4);
  ctx.lineTo(-10.5, -8);
  ctx.quadraticCurveTo(-9, -19, 0, -23);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.28)';
  ctx.beginPath();
  ctx.ellipse(-4, -11, 3.6, 8.5, 0.18, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = kart.trim;
  ctx.beginPath();
  ctx.moveTo(-3.4, -22);
  ctx.lineTo(3.4, -22);
  ctx.lineTo(4.6, -6);
  ctx.lineTo(-4.6, -6);
  ctx.closePath();
  ctx.fill();
  // Number roundel on the nose.
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(0, -14.5, 5.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#20242e';
  ctx.font = '900 8.5px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(kart.id + 1), 0, -14.2);
  // Side pods.
  ctx.fillStyle = kart.body;
  roundedRect(ctx, -16.5, -1, 6.5, 15, 3);
  ctx.fill();
  roundedRect(ctx, 10, -1, 6.5, 15, 3);
  ctx.fill();
  ctx.fillStyle = kart.trim;
  ctx.fillRect(-16.5, 4, 6.5, 3.4);
  ctx.fillRect(10, 4, 6.5, 3.4);
  // Seat and driver.
  ctx.fillStyle = '#20242e';
  roundedRect(ctx, -7.5, -3, 15, 15, 5);
  ctx.fill();
  ctx.fillStyle = kart.body;
  ctx.beginPath();
  ctx.ellipse(0, 5.5, 6.4, 5.6, 0, 0, Math.PI * 2);
  ctx.fill();
  // Steering wheel.
  ctx.strokeStyle = '#14161c';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.arc(0, -2.5, 5, 0, Math.PI * 2);
  ctx.stroke();
  // Helmet with visor stripe.
  ctx.fillStyle = kart.helmet;
  ctx.beginPath();
  ctx.arc(0, 4.5, 6.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = kart.body;
  ctx.beginPath();
  ctx.arc(0, 4.5, 6.8, Math.PI * 1.08, Math.PI * 1.92);
  ctx.lineTo(0, 4.5);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#20242e';
  roundedRect(ctx, -5.2, -1.6, 10.4, 3.6, 1.8);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.fillRect(-4.4, -1.1, 3.4, 1.3);
  // Rear wing and exhausts.
  ctx.fillStyle = kart.trim;
  roundedRect(ctx, -15, 17.5, 30, 5.6, 2.4);
  ctx.fill();
  ctx.fillStyle = '#20242e';
  ctx.fillRect(-2.2, 13.5, 4.4, 5);
  ctx.fillStyle = '#9aa5b1';
  ctx.beginPath();
  ctx.arc(-5.5, 19.5, 2.5, 0, Math.PI * 2);
  ctx.arc(5.5, 19.5, 2.5, 0, Math.PI * 2);
  ctx.fill();

  if (kart.shield > 0) {
    const pulse = 30 + Math.sin(time * 6) * 2;
    const bubble = ctx.createRadialGradient(-8, -10, 4, 0, 0, pulse);
    bubble.addColorStop(0, 'rgba(255,255,255,0.30)');
    bubble.addColorStop(0.75, 'rgba(140,220,255,0.14)');
    bubble.addColorStop(1, 'rgba(80,180,255,0.5)');
    ctx.fillStyle = bubble;
    ctx.beginPath();
    ctx.arc(0, 0, pulse, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(220,245,255,0.85)';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  ctx.restore();

  // Name plate, counter-rotated so it stays readable under the camera.
  if (kart.isPlayer) {
    ctx.save();
    ctx.translate(kart.x, kart.y);
    ctx.rotate(cameraHeading + Math.PI / 2);
    const bob = Math.sin(time * 6) * 3;
    ctx.fillStyle = '#ffd23f';
    ctx.strokeStyle = 'rgba(14,17,26,0.8)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -34 + bob);
    ctx.lineTo(-9, -48 + bob);
    ctx.lineTo(9, -48 + bob);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  } else {
    ctx.save();
    ctx.translate(kart.x, kart.y);
    ctx.rotate(cameraHeading + Math.PI / 2);
    ctx.font = '800 12.5px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const label = `${kart.position}. ${kart.name}`;
    const w = ctx.measureText(label).width + 14;
    ctx.fillStyle = 'rgba(16,19,27,0.62)';
    roundedRect(ctx, -w / 2, -46, w, 19, 9);
    ctx.fill();
    ctx.fillStyle = kart.body;
    ctx.beginPath();
    ctx.arc(-w / 2 + 10, -36.5, 4.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.fillText(label, 5, -36);
    ctx.restore();
  }
}

function drawItemBox(ctx, box, time) {
  if (!box.active) return;
  const bob = Math.sin(time * 3.2 + box.phase) * 3.5;
  ctx.save();
  ctx.translate(box.x, box.y + bob);
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.beginPath();
  ctx.ellipse(3, 16 - bob, 17, 6.5, 0, 0, Math.PI * 2);
  ctx.fill();
  const glow = ctx.createRadialGradient(0, 0, 3, 0, 0, 34);
  glow.addColorStop(0, 'rgba(125,240,255,0.55)');
  glow.addColorStop(1, 'rgba(125,240,255,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, 0, 34, 0, Math.PI * 2);
  ctx.fill();
  ctx.rotate(Math.sin(time * 2.1 + box.phase) * 0.35);
  const grad = ctx.createLinearGradient(-15, -15, 15, 15);
  grad.addColorStop(0, '#a5f3ff');
  grad.addColorStop(0.5, '#38bdf8');
  grad.addColorStop(1, '#2563eb');
  ctx.fillStyle = grad;
  roundedRect(ctx, -15, -15, 30, 30, 7);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.95)';
  ctx.lineWidth = 2.6;
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 21px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('?', 0, 1.5);
  ctx.restore();
}

function drawBoostPad(ctx, pad, time) {
  ctx.save();
  ctx.translate(pad.x, pad.y);
  ctx.rotate(pad.heading + Math.PI / 2);
  const pulse = 0.72 + Math.sin(time * 7) * 0.28;
  ctx.fillStyle = `rgba(20,40,80,${0.55 * pulse})`;
  roundedRect(ctx, -30, -24, 60, 48, 9);
  ctx.fill();
  for (let i = 0; i < 3; i += 1) {
    const y = 14 - i * 14;
    ctx.fillStyle = i === 1 ? '#ffd23f' : '#54c8ff';
    ctx.globalAlpha = pulse;
    ctx.beginPath();
    ctx.moveTo(0, y - 10);
    ctx.lineTo(19, y + 6);
    ctx.lineTo(8, y + 6);
    ctx.lineTo(0, y - 1);
    ctx.lineTo(-8, y + 6);
    ctx.lineTo(-19, y + 6);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function drawStartArch(ctx, race, time) {
  const theme = race.track.def.theme;
  const start = race.track.samples[0];
  ctx.save();
  ctx.translate(start.x, start.y);
  ctx.rotate(Math.atan2(start.ty, start.tx));
  // Posts either side of the road.
  for (const side of [-1, 1]) {
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath();
    ctx.ellipse(6, side * (start.halfW + 26) + 6, 17, 12, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = theme.accent;
    roundedRect(ctx, -11, side * (start.halfW + 26) - 11, 22, 22, 6);
    ctx.fill();
    ctx.fillStyle = '#20242e';
    ctx.beginPath();
    ctx.arc(0, side * (start.halfW + 26), 5.5, 0, Math.PI * 2);
    ctx.fill();
  }
  // Banner across the track, checkered trim, race name.
  const half = start.halfW + 26;
  ctx.fillStyle = '#20242e';
  roundedRect(ctx, -19, -half, 38, half * 2, 9);
  ctx.fill();
  ctx.fillStyle = theme.accent;
  roundedRect(ctx, -15, -half + 4, 30, half * 2 - 8, 7);
  ctx.fill();
  for (let i = 0; i < 16; i += 1) {
    ctx.fillStyle = i % 2 ? '#ffffff' : '#14161c';
    const y = -half + 6 + i * ((half * 2 - 12) / 16);
    ctx.fillRect(-15, y, 6, (half * 2 - 12) / 16);
    ctx.fillRect(9, y, 6, (half * 2 - 12) / 16);
  }
  ctx.save();
  ctx.rotate(Math.PI / 2);
  ctx.fillStyle = '#20242e';
  ctx.font = '900 24px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('TURBO TUMBLE GP', 0, 1);
  ctx.restore();
  // Flags fluttering on the posts.
  for (const side of [-1, 1]) {
    const wave = Math.sin(time * 6 + side) * 4;
    ctx.fillStyle = side < 0 ? '#e63b2e' : '#2470e0';
    ctx.beginPath();
    ctx.moveTo(0, side * half);
    ctx.lineTo(-26, side * half + wave);
    ctx.lineTo(0, side * half + 13);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Draw the race world. Camera: {x, y, heading, zoom}; the player's kart sits
 * below centre so the road ahead fills the frame.
 */
export function drawWorld(ctx, view, race, trackCanvas, fx, camera, time) {
  const theme = race.track.def.theme;
  ctx.fillStyle = theme.ground;
  ctx.fillRect(0, 0, view.width, view.height);
  ctx.save();
  const shakeX = fx.shake > 0 ? (Math.sin(time * 91) * fx.shake) : 0;
  const shakeY = fx.shake > 0 ? (Math.cos(time * 83) * fx.shake) : 0;
  ctx.translate(view.width / 2 + shakeX, view.height * 0.62 + shakeY);
  ctx.scale(camera.zoom, camera.zoom);
  ctx.rotate(-camera.heading - Math.PI / 2);
  ctx.translate(-camera.x, -camera.y);
  ctx.drawImage(trackCanvas, race.track.bounds.minX, race.track.bounds.minY);
  drawSkids(ctx, fx);
  for (const pad of race.pads) drawBoostPad(ctx, pad, time);
  for (const peel of race.peels) {
    ctx.save();
    ctx.translate(peel.x, peel.y);
    drawItemIcon(ctx, 'peel', 0, 0, 34);
    ctx.restore();
  }
  for (const box of race.boxes) drawItemBox(ctx, box, time);
  const ordered = [...race.karts].sort((a, b) => (a.isPlayer ? 1 : 0) - (b.isPlayer ? 1 : 0));
  for (const kart of ordered) drawKart(ctx, kart, time, camera.heading);
  for (const bee of race.bees) {
    ctx.save();
    ctx.translate(bee.x, bee.y);
    ctx.rotate(Math.atan2(bee.vy, bee.vx) + Math.PI / 2);
    drawItemIcon(ctx, 'bee', 0, 0, 42);
    ctx.restore();
  }
  drawParticles(ctx, fx);
  drawStartArch(ctx, race, time);
  ctx.restore();

  // Soft vignette and boost speed streaks in screen space.
  const player = race.karts[0];
  const vignette = ctx.createRadialGradient(
    view.width / 2, view.height / 2, Math.min(view.width, view.height) * 0.42,
    view.width / 2, view.height / 2, Math.max(view.width, view.height) * 0.78);
  vignette.addColorStop(0, 'rgba(0,0,0,0)');
  vignette.addColorStop(1, 'rgba(10,12,20,0.34)');
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, view.width, view.height);
  if (player.boost > 0 && player.forwardSpeed > 300) {
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    for (let i = 0; i < 14; i += 1) {
      const side = i % 2 ? 1 : -1;
      const y = ((i * 137 + time * 900) % view.height);
      const x = side < 0 ? 26 + (i * 53) % 90 : view.width - 26 - (i * 53) % 90;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x, y + 64);
      ctx.stroke();
    }
    ctx.restore();
  }
}

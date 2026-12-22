// Everything drawn over the world: the title menu with track choice, the
// race HUD (position, lap, clock, standings, minimap, item slot, speed),
// countdown lights, banners, pause and the results table with the podium.

import { ITEMS, KART, ORDINALS, RACE, formatClock, formatTime } from './config.js';
import { itemDisplay } from './items.js';
import { drawItemIcon } from './icons.js';

function panel(ctx, x, y, w, h, r = 14, alpha = 0.72) {
  ctx.save();
  ctx.fillStyle = `rgba(14,17,26,${alpha})`;
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.restore();
}

function text(ctx, value, x, y, size, color = '#ffffff', align = 'left', weight = 800) {
  ctx.save();
  ctx.font = `${weight} ${size}px system-ui, sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(value, x, y);
  ctx.restore();
}

function outlinedText(ctx, value, x, y, size, fill, align = 'center') {
  ctx.save();
  ctx.font = `900 ${size}px system-ui, sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(14,17,26,0.85)';
  ctx.lineWidth = size / 7;
  ctx.strokeText(value, x, y);
  ctx.fillStyle = fill;
  ctx.fillText(value, x, y);
  ctx.restore();
}

/** Minimap: the circuit outline with a coloured dot per kart. */
function drawMinimap(ctx, race, x, y, w, h) {
  const { bounds, samples } = race.track;
  const sx = w / (bounds.maxX - bounds.minX);
  const sy = h / (bounds.maxY - bounds.minY);
  const scale = Math.min(sx, sy);
  const ox = x + (w - (bounds.maxX - bounds.minX) * scale) / 2;
  const oy = y + (h - (bounds.maxY - bounds.minY) * scale) / 2;
  const px = (wx) => ox + (wx - bounds.minX) * scale;
  const py = (wy) => oy + (wy - bounds.minY) * scale;
  panel(ctx, x, y, w, h, 14, 0.62);
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.lineWidth = 5.5;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  samples.forEach((s, i) => {
    if (i % 6 !== 0) return;
    if (i === 0) ctx.moveTo(px(s.x), py(s.y)); else ctx.lineTo(px(s.x), py(s.y));
  });
  ctx.closePath();
  ctx.stroke();
  ctx.strokeStyle = 'rgba(20,22,28,0.85)';
  ctx.lineWidth = 2.4;
  ctx.stroke();
  // Start tick.
  const start = samples[0];
  ctx.fillStyle = '#ffd23f';
  ctx.fillRect(px(start.x) - 3, py(start.y) - 3, 6, 6);
  for (const kart of race.karts) {
    ctx.fillStyle = kart.body;
    ctx.strokeStyle = kart.isPlayer ? '#ffffff' : 'rgba(0,0,0,0.55)';
    ctx.lineWidth = kart.isPlayer ? 2.6 : 1.4;
    ctx.beginPath();
    ctx.arc(px(kart.x), py(kart.y), kart.isPlayer ? 6 : 4.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

function drawStandings(ctx, race, x, y) {
  panel(ctx, x, y, 168, 30 + race.karts.length * 25, 14, 0.62);
  text(ctx, 'STANDINGS', x + 14, y + 17, 12.5, '#ffd23f', 'left', 900);
  race.standings.forEach((kart, i) => {
    const rowY = y + 42 + i * 25;
    if (kart.isPlayer) {
      ctx.fillStyle = 'rgba(255,210,63,0.20)';
      ctx.fillRect(x + 6, rowY - 11, 156, 22);
    }
    text(ctx, `${i + 1}`, x + 16, rowY, 14, '#ffffff', 'left', 900);
    ctx.fillStyle = kart.body;
    ctx.beginPath();
    ctx.arc(x + 40, rowY, 6.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.7)';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    text(ctx, kart.name, x + 54, rowY, 14.5, kart.isPlayer ? '#ffd23f' : '#ffffff', 'left', 800);
    if (kart.finished) text(ctx, 'FIN', x + 156, rowY, 11.5, '#7df0a0', 'right', 900);
  });
}

function drawItemSlot(ctx, race, x, y, time) {
  const player = race.karts[0];
  const size = 104;
  panel(ctx, x, y, size, size, 18, 0.72);
  text(ctx, 'ITEM  [E]', x + size / 2, y + 15, 11.5, '#9fb4d8', 'center', 900);
  if (player.roulette > 0) {
    // Roulette: cycle icons fast, slowing as it settles.
    const icons = ['boost', 'peel', 'bee', 'shield', 'comet', 'triple'];
    const idx = Math.floor(time * 14) % icons.length;
    drawItemIcon(ctx, icons[idx], x + size / 2, y + size / 2 + 8, 58);
  } else if (player.item) {
    const display = itemDisplay(player.item);
    const bounce = Math.sin(time * 5) * 2.4;
    drawItemIcon(ctx, display.icon, x + size / 2, y + size / 2 + 6 + bounce, 60);
    if (display.charges > 1) {
      text(ctx, `x${display.charges}`, x + size - 16, y + size - 16, 17, '#ffd23f', 'center', 900);
    }
    const info = ITEMS[display.icon];
    if (info) text(ctx, info.name, x + size / 2, y + size - 13, 11, '#ffffff', 'center', 700);
  } else {
    text(ctx, '—', x + size / 2, y + size / 2 + 6, 34, 'rgba(255,255,255,0.35)', 'center', 900);
  }
}

/** The full in-race HUD. */
export function drawHud(ctx, view, race, time, muted) {
  const player = race.karts[0];
  const W = view.width;
  const H = view.height;

  // Position and lap, top-left, big enough to read at a glance.
  panel(ctx, 18, 16, 212, 96, 16, 0.72);
  outlinedText(ctx, ORDINALS[player.position - 1], 62, 52, 52,
    player.position === 1 ? '#ffd23f' : '#ffffff', 'center');
  text(ctx, `of ${race.karts.length}`, 118, 66, 17, '#9fb4d8', 'left', 800);
  text(ctx, `LAP ${Math.min(player.lap, RACE.laps)}/${RACE.laps}`, 118, 38, 21, '#ffffff', 'left', 900);
  text(ctx, formatClock(Math.max(0, race.time)), 34, 94, 17, '#9fb4d8', 'left', 800);
  if (player.bestLap !== Infinity) {
    text(ctx, `BEST ${formatTime(player.bestLap)}`, 214, 94, 14.5, '#7df0a0', 'right', 800);
  }

  drawStandings(ctx, race, 18, 126);
  drawMinimap(ctx, race, W - 216, 16, 198, 158);
  drawItemSlot(ctx, race, 18, H - 126, time);

  // Speedometer, bottom-right.
  const kmh = Math.round(Math.abs(player.forwardSpeed) * 0.62);
  panel(ctx, W - 196, H - 104, 178, 86, 16, 0.72);
  outlinedText(ctx, String(kmh), W - 118, H - 66, 46, player.boost > 0 ? '#54c8ff' : '#ffffff', 'center');
  text(ctx, 'km/h', W - 52, H - 50, 16, '#9fb4d8', 'left', 800);
  // Drift charge meter under the speed.
  if (player.drift.active || player.drift.charge > 0) {
    const charge = Math.min(1, player.drift.charge / KART.driftChargeOrange);
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fillRect(W - 180, H - 32, 146, 9);
    ctx.fillStyle = player.drift.charge >= KART.driftChargeOrange ? '#ff8a3d'
      : player.drift.charge >= KART.driftChargeBlue ? '#54c8ff' : '#e8eefc';
    ctx.fillRect(W - 180, H - 32, 146 * charge, 9);
    text(ctx, 'DRIFT', W - 180, H - 42, 10.5, '#9fb4d8', 'left', 900);
  }

  // Track name and mute state, top-centre.
  text(ctx, race.track.def.name.toUpperCase(), W / 2, 26, 15, 'rgba(255,255,255,0.85)', 'center', 900);
  if (muted) text(ctx, 'MUTED [M]', W / 2, 48, 12, '#ffd23f', 'center', 800);

  if (player.wrongWay && race.phase === 'racing') {
    outlinedText(ctx, 'WRONG WAY!', W / 2, H * 0.3, 44, '#ff5d5d');
  }

  if (race.banner && race.time < race.banner.until && race.phase !== 'countdown') {
    const fade = Math.min(1, (race.banner.until - race.time) / 0.4);
    ctx.save();
    ctx.globalAlpha = fade;
    outlinedText(ctx, race.banner.text, W / 2, H * 0.24, 64, '#ffd23f');
    if (race.banner.sub) outlinedText(ctx, race.banner.sub, W / 2, H * 0.24 + 48, 26, '#ffffff');
    ctx.restore();
  }

  if (race.phase === 'countdown') {
    const stage = Math.ceil(race.countdown);
    // Start lights.
    const cx = W / 2;
    panel(ctx, cx - 108, H * 0.16, 216, 74, 18, 0.78);
    for (let i = 0; i < 3; i += 1) {
      const lit = stage <= 3 && i < 4 - stage;
      ctx.fillStyle = lit ? '#ff3b30' : 'rgba(255,255,255,0.16)';
      ctx.beginPath();
      ctx.arc(cx - 62 + i * 62, H * 0.16 + 37, 23, 0, Math.PI * 2);
      ctx.fill();
      if (lit) {
        ctx.fillStyle = 'rgba(255,255,255,0.55)';
        ctx.beginPath();
        ctx.arc(cx - 70 + i * 62, H * 0.16 + 29, 7, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    if (stage >= 1 && stage <= 3) {
      outlinedText(ctx, String(stage), W / 2, H * 0.42, 120, '#ffffff');
    }
    text(ctx, 'Hold GAS as the lights go out for a start boost — too early bogs you down!',
      W / 2, H - 34, 17, '#ffffff', 'center', 700);
  }
}

/** Touch controls overlay (only shown on touch devices by main). */
export function drawTouchControls(ctx, view) {
  const W = view.width;
  const H = view.height;
  const button = (x, y, r, label) => {
    ctx.save();
    ctx.fillStyle = 'rgba(14,17,26,0.45)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = 2;
    ctx.stroke();
    text(ctx, label, x, y, 19, '#ffffff', 'center', 900);
    ctx.restore();
  };
  button(W * 0.09, H * 0.78, 52, '◀');
  button(W * 0.23, H * 0.78, 52, '▶');
  button(W * 0.91, H * 0.72, 58, 'GAS');
  button(W * 0.78, H * 0.84, 48, 'BRK');
  button(W * 0.63, H * 0.84, 48, 'DRIFT');
  button(W * 0.91, H * 0.46, 44, 'ITEM');
}

/** Title menu over the live circuit backdrop. */
export function drawMenu(ctx, view, tracks, selected, time, bestTimes) {
  const W = view.width;
  const H = view.height;
  ctx.fillStyle = 'rgba(10,14,24,0.44)';
  ctx.fillRect(0, 0, W, H);

  const bob = Math.sin(time * 2.2) * 4;
  outlinedText(ctx, 'TURBO TUMBLE', W / 2, H * 0.15 + bob, Math.min(92, W * 0.082), '#ffd23f');
  outlinedText(ctx, 'G R A N D   P R I X', W / 2, H * 0.15 + 62 + bob, Math.min(40, W * 0.036), '#ffffff');
  text(ctx, '8 karts · 3 laps · drift for boost · items decide the last corner',
    W / 2, H * 0.15 + 104 + bob, 18, '#dbe7ff', 'center', 700);

  // Track cards.
  const cardW = Math.min(400, W * 0.4);
  const cardH = 148;
  const gap = 28;
  const startX = W / 2 - cardW - gap / 2;
  const cardY = H * 0.44;
  tracks.forEach((def, i) => {
    const x = startX + i * (cardW + gap);
    const isSel = i === selected;
    panel(ctx, x, cardY, cardW, cardH, 18, isSel ? 0.88 : 0.66);
    if (isSel) {
      ctx.save();
      ctx.strokeStyle = '#ffd23f';
      ctx.lineWidth = 3.4;
      ctx.beginPath();
      ctx.roundRect(x, cardY, cardW, cardH, 18);
      ctx.stroke();
      ctx.restore();
    }
    ctx.fillStyle = def.theme.accent;
    ctx.fillRect(x + 18, cardY + 18, 44, 8);
    text(ctx, `${i + 1}. ${def.name}`, x + 18, cardY + 48, 27, '#ffffff', 'left', 900);
    // Wrap the tagline by hand into two lines.
    const words = def.tagline.split(' ');
    let line1 = '';
    let line2 = '';
    for (const word of words) {
      if ((line1 + ' ' + word).length <= 42) line1 = (line1 + ' ' + word).trim();
      else line2 = (line2 + ' ' + word).trim();
    }
    text(ctx, line1, x + 18, cardY + 80, 15.5, '#c8d6f2', 'left', 600);
    text(ctx, line2, x + 18, cardY + 102, 15.5, '#c8d6f2', 'left', 600);
    const best = bestTimes[def.id];
    text(ctx, best ? `Your best race: ${formatTime(best)}` : 'No finish yet — set one!',
      x + 18, cardY + 128, 14.5, '#7df0a0', 'left', 700);
  });

  const pulse = 0.75 + Math.sin(time * 4) * 0.25;
  ctx.save();
  ctx.globalAlpha = pulse;
  outlinedText(ctx, 'PRESS ENTER TO RACE', W / 2, cardY + cardH + 52, 34, '#ffffff');
  ctx.restore();
  text(ctx, '←/→ or 1/2 choose track · WASD/arrows drive · SHIFT drift · E item · P pause · M mute',
    W / 2, H - 44, 16, '#dbe7ff', 'center', 700);
  text(ctx, 'Drift through corners and release for boost. The dirt shortcut is shorter — and slower.',
    W / 2, H - 20, 15, '#9fb4d8', 'center', 600);
}

/** Pause overlay. */
export function drawPause(ctx, view) {
  ctx.fillStyle = 'rgba(10,14,24,0.55)';
  ctx.fillRect(0, 0, view.width, view.height);
  outlinedText(ctx, 'PAUSED', view.width / 2, view.height * 0.42, 64, '#ffffff');
  text(ctx, 'P or Esc to resume · R to restart · M mute',
    view.width / 2, view.height * 0.42 + 56, 18, '#dbe7ff', 'center', 700);
}

/** Results: podium for the top three, full table with times and best laps. */
export function drawResults(ctx, view, race, time) {
  const W = view.width;
  const H = view.height;
  ctx.fillStyle = 'rgba(10,14,24,0.52)';
  ctx.fillRect(0, 0, W, H);
  const player = race.karts[0];
  const won = player.position === 1;
  outlinedText(ctx, won ? 'YOU WIN!' : `FINISHED ${ORDINALS[player.position - 1].toUpperCase()}`,
    W / 2, H * 0.1, 62, won ? '#ffd23f' : '#ffffff');
  text(ctx, `${race.track.def.name} · ${RACE.laps} laps · your time ${formatTime(player.finishTime)} · best lap ${formatTime(player.bestLap)}`,
    W / 2, H * 0.1 + 46, 17, '#dbe7ff', 'center', 700);

  // Podium blocks for 2nd, 1st, 3rd.
  const podium = [race.standings[1], race.standings[0], race.standings[2]];
  const heights = [86, 128, 62];
  const baseY = H * 0.52;
  podium.forEach((kart, i) => {
    if (!kart) return;
    const x = W / 2 + (i - 1) * 150;
    const h = heights[i];
    ctx.fillStyle = ['#c0c8d4', '#ffd23f', '#e09a5a'][i];
    ctx.fillRect(x - 62, baseY - h, 124, h);
    ctx.fillStyle = 'rgba(0,0,0,0.16)';
    ctx.fillRect(x - 62, baseY - h, 124, 10);
    outlinedText(ctx, String([2, 1, 3][i]), x, baseY - h / 2 + 4, 44, '#20242e');
    // Kart colour chip and name above the block, gentle bob for the winner.
    const bobY = i === 1 ? Math.sin(time * 5) * 5 : 0;
    ctx.fillStyle = kart.body;
    ctx.beginPath();
    ctx.arc(x, baseY - h - 34 + bobY, 17, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3;
    ctx.stroke();
    text(ctx, kart.name, x, baseY - h - 62 + bobY, 19, kart.isPlayer ? '#ffd23f' : '#ffffff', 'center', 900);
  });

  // Full classification.
  const tableW = Math.min(560, W * 0.86);
  const tableX = W / 2 - tableW / 2;
  const tableY = baseY + 26;
  panel(ctx, tableX, tableY, tableW, 34 + race.karts.length * 27, 16, 0.8);
  text(ctx, 'POS', tableX + 26, tableY + 19, 12.5, '#9fb4d8', 'left', 900);
  text(ctx, 'DRIVER', tableX + 92, tableY + 19, 12.5, '#9fb4d8', 'left', 900);
  text(ctx, 'TIME', tableX + tableW - 150, tableY + 19, 12.5, '#9fb4d8', 'right', 900);
  text(ctx, 'BEST LAP', tableX + tableW - 24, tableY + 19, 12.5, '#9fb4d8', 'right', 900);
  race.standings.forEach((kart, i) => {
    const rowY = tableY + 48 + i * 27;
    if (kart.isPlayer) {
      ctx.fillStyle = 'rgba(255,210,63,0.18)';
      ctx.fillRect(tableX + 8, rowY - 12, tableW - 16, 24);
    }
    text(ctx, ORDINALS[i], tableX + 26, rowY, 15.5, '#ffffff', 'left', 900);
    ctx.fillStyle = kart.body;
    ctx.beginPath();
    ctx.arc(tableX + 76, rowY, 7, 0, Math.PI * 2);
    ctx.fill();
    text(ctx, kart.isPlayer ? `${kart.name} (${kart.driver})` : kart.driver,
      tableX + 92, rowY, 15.5, kart.isPlayer ? '#ffd23f' : '#ffffff', 'left', 800);
    text(ctx, kart.finished ? formatTime(kart.finishTime) : 'racing…',
      tableX + tableW - 150, rowY, 15.5, '#ffffff', 'right', 700);
    text(ctx, kart.bestLap === Infinity ? '—' : formatTime(kart.bestLap),
      tableX + tableW - 24, rowY, 15.5, '#7df0a0', 'right', 700);
  });

  const pulse = 0.75 + Math.sin(time * 4) * 0.25;
  ctx.save();
  ctx.globalAlpha = pulse;
  outlinedText(ctx, 'ENTER — RACE AGAIN · ESC — MENU', W / 2, H - 36, 24, '#ffffff');
  ctx.restore();
}

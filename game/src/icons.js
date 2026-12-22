// Item icons drawn as little vector pictograms, shared by the HUD item slot,
// the roulette spinner and the results screen. Each icon is centred on (x, y)
// inside a box of `size` pixels and reads at a glance, before it hits you.

export function drawItemIcon(ctx, icon, x, y, size) {
  const s = size / 40;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  if (icon === 'boost' || icon === 'triple') {
    // A red pepper with a green stem and speed lines.
    const peppers = icon === 'triple' ? [-11, 0, 11] : [0];
    for (const off of peppers) {
      ctx.save();
      ctx.translate(off, icon === 'triple' ? Math.abs(off) * 0.35 : 0);
      ctx.rotate(0.5);
      ctx.fillStyle = '#e63b2e';
      ctx.beginPath();
      ctx.moveTo(0, -12);
      ctx.bezierCurveTo(9, -8, 8, 6, -2, 15);
      ctx.bezierCurveTo(-7, 6, -8, -7, 0, -12);
      ctx.fill();
      ctx.fillStyle = '#ff8a75';
      ctx.beginPath();
      ctx.ellipse(-2.5, -2, 2.4, 6, 0.25, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#2fa84f';
      ctx.lineWidth = 3.4;
      ctx.beginPath();
      ctx.moveTo(0, -12);
      ctx.quadraticCurveTo(2, -17, 7, -18);
      ctx.stroke();
      ctx.restore();
    }
  } else if (icon === 'peel') {
    // Banana peel: three yellow arcs from a centre knot.
    ctx.fillStyle = '#ffd23f';
    ctx.strokeStyle = '#c9930a';
    ctx.lineWidth = 1.6;
    for (const angle of [-0.9, 0, 0.9]) {
      ctx.save();
      ctx.rotate(angle);
      ctx.beginPath();
      ctx.moveTo(0, 8);
      ctx.quadraticCurveTo(-6, -4, -3, -16);
      ctx.quadraticCurveTo(2, -6, 4, 8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
    ctx.fillStyle = '#8a5a33';
    ctx.beginPath();
    ctx.arc(0, 9, 3.4, 0, Math.PI * 2);
    ctx.fill();
  } else if (icon === 'bee') {
    // Seeker bee: striped body, wings, stinger, determined eye.
    ctx.fillStyle = 'rgba(200,235,255,0.9)';
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(side * 9, -9, 8, 4.6, side * -0.6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#ffd23f';
    ctx.beginPath();
    ctx.ellipse(0, 1, 11, 13, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#2b3245';
    for (const yy of [-3, 4]) {
      ctx.beginPath();
      ctx.ellipse(0, yy, 10.4, 2.8, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.beginPath();
    ctx.moveTo(-3, 13);
    ctx.lineTo(3, 13);
    ctx.lineTo(0, 19);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(-4, -8, 3.4, 0, Math.PI * 2);
    ctx.arc(4, -8, 3.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#2b3245';
    ctx.beginPath();
    ctx.arc(-3.4, -8, 1.7, 0, Math.PI * 2);
    ctx.arc(4.6, -8, 1.7, 0, Math.PI * 2);
    ctx.fill();
  } else if (icon === 'shield') {
    // Bubble shield: glossy sphere with a highlight.
    const grad = ctx.createRadialGradient(-6, -7, 2, 0, 0, 17);
    grad.addColorStop(0, 'rgba(255,255,255,0.95)');
    grad.addColorStop(0.35, 'rgba(140,220,255,0.55)');
    grad.addColorStop(1, 'rgba(60,150,255,0.75)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.beginPath();
    ctx.ellipse(-6, -8, 4.6, 2.8, -0.7, 0, Math.PI * 2);
    ctx.fill();
  } else if (icon === 'comet') {
    // Comet star: golden star with a fiery tail.
    ctx.fillStyle = 'rgba(255,140,40,0.85)';
    ctx.beginPath();
    ctx.moveTo(-4, 6);
    ctx.quadraticCurveTo(-16, 14, -18, 18);
    ctx.quadraticCurveTo(-8, 16, 2, 10);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ffd23f';
    ctx.strokeStyle = '#e08a00';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    for (let i = 0; i < 10; i += 1) {
      const angle = -Math.PI / 2 + i * Math.PI / 5;
      const r = i % 2 === 0 ? 15 : 6.5;
      const px = Math.cos(angle) * r;
      const py = Math.sin(angle) * r;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#7a4a00';
    ctx.beginPath();
    ctx.arc(-3.6, -1.5, 1.7, 0, Math.PI * 2);
    ctx.arc(3.6, -1.5, 1.7, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#7a4a00';
    ctx.lineWidth = 1.7;
    ctx.beginPath();
    ctx.arc(0, 2.4, 3.6, 0.25, Math.PI - 0.25);
    ctx.stroke();
  } else {
    // Unknown / roulette placeholder: a glowing question mark.
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 30px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('?', 0, 1);
  }
  ctx.restore();
}

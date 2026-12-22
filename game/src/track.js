// Track geometry: two hand-shaped circuits built from closed Catmull-Rom
// splines. Each track is sampled into a centreline with tangents, normals,
// half-widths and curvature; physics, AI, items and rendering all read that
// one sampled ribbon, so what you see is exactly what you drive on.

export const TRACK_DEFS = [
  {
    id: 'lagoon',
    name: 'Palm Lagoon',
    tagline: 'Sunny sweepers, a lagoon hairpin and a dirt shortcut through the palms.',
    halfWidth: 82,
    theme: {
      ground: '#57a047', groundAlt: '#4c9240', water: '#1fb6c9', waterDeep: '#1288a8',
      sand: '#f2dc9b', road: '#3c414d', roadEdge: '#f4f6f8', kerbA: '#e63b2e', kerbB: '#ffffff',
      dirt: '#b98a52', line: '#ffffff', tree: '#1e7a3c', treeDark: '#145c2c', trunk: '#8a5a33',
      accent: '#ffb703', sky: '#8fd8ef',
    },
    // Control points, driven in order; width scales the ribbon locally.
    points: [
      [620, 1560, 1.12], [1180, 1590, 1.05], [1680, 1500, 1.0], [2000, 1280, 0.98],
      [2100, 950, 0.95], [1940, 640, 0.92], [1600, 540, 0.9], [1340, 710, 0.88],
      [1090, 560, 0.9], [960, 320, 0.94], [650, 215, 0.98], [385, 420, 0.95],
      [305, 770, 0.95], [385, 1110, 1.0], [485, 1390, 1.08],
    ],
    // Dirt cut across the S-dip: shorter, but the surface is slow.
    shortcut: { via: [[1490, 565], [1300, 520], [1140, 520]], width: 92 },
    itemRows: [0.14, 0.36, 0.57, 0.79],
    boostPads: [
      { at: 0.245, lateral: -0.35 }, { at: 0.245, lateral: 0.35 },
      { at: 0.665, lateral: 0 }, { at: 0.93, lateral: -0.4 }, { at: 0.93, lateral: 0.4 },
    ],
    decor: 'palms',
  },
  {
    id: 'canyon',
    name: 'Ember Canyon',
    tagline: 'Red rock, tight switchbacks and a brave line over the dry riverbed.',
    halfWidth: 70,
    theme: {
      ground: '#c96f3b', groundAlt: '#b95f30', water: '#e8a04c', waterDeep: '#d17f2e',
      sand: '#eec27f', road: '#4a3a34', roadEdge: '#ffe8c9', kerbA: '#ffd23f', kerbB: '#8a3324',
      dirt: '#d9a05b', line: '#fff3d6', tree: '#7a4a21', treeDark: '#5c3515', trunk: '#6e4525',
      accent: '#ff7847', sky: '#ffb37a',
    },
    points: [
      [560, 1520, 1.1], [1080, 1560, 1.02], [1480, 1420, 0.95], [1400, 1090, 0.9],
      [1660, 850, 0.9], [2060, 920, 0.92], [2160, 570, 0.9], [1860, 300, 0.92],
      [1460, 390, 0.9], [1210, 190, 0.94], [830, 275, 0.96], [545, 150, 0.98],
      [320, 430, 0.94], [360, 820, 0.94], [300, 1160, 0.98], [430, 1400, 1.06],
    ],
    shortcut: { via: [[1520, 1180], [1620, 1010], [1700, 880]], width: 84 },
    itemRows: [0.12, 0.33, 0.54, 0.76],
    boostPads: [
      { at: 0.21, lateral: 0 }, { at: 0.47, lateral: -0.35 }, { at: 0.47, lateral: 0.35 },
      { at: 0.88, lateral: 0 },
    ],
    decor: 'cacti',
  },
];

const SAMPLES_PER_SEGMENT = 64;

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
    p1[2] + (p2[2] - p1[2]) * t,
  ];
}

/** Build the sampled centreline and derived data for a track definition. */
export function buildTrack(def) {
  const pts = def.points;
  const samples = [];
  for (let i = 0; i < pts.length; i += 1) {
    const p0 = pts[(i - 1 + pts.length) % pts.length];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % pts.length];
    const p3 = pts[(i + 2) % pts.length];
    for (let j = 0; j < SAMPLES_PER_SEGMENT; j += 1) {
      const [x, y, w] = catmullRom(p0, p1, p2, p3, j / SAMPLES_PER_SEGMENT);
      samples.push({ x, y, halfW: def.halfWidth * w, s: 0, tx: 1, ty: 0, nx: 0, ny: 1, curve: 0 });
    }
  }
  const n = samples.length;
  let length = 0;
  for (let i = 0; i < n; i += 1) {
    const a = samples[i];
    const b = samples[(i + 1) % n];
    a.s = length;
    length += Math.hypot(b.x - a.x, b.y - a.y);
  }
  for (let i = 0; i < n; i += 1) {
    const prev = samples[(i - 4 + n) % n];
    const next = samples[(i + 4) % n];
    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    const d = Math.hypot(dx, dy) || 1;
    samples[i].tx = dx / d;
    samples[i].ty = dy / d;
    samples[i].nx = -samples[i].ty;
    samples[i].ny = samples[i].tx;
  }
  // Curvature: heading change over a window, smoothed, signed (+ = turning left
  // in screen space). AI braking and the racing line both read this.
  for (let i = 0; i < n; i += 1) {
    const a = samples[(i - 14 + n) % n];
    const b = samples[(i + 14) % n];
    const cross = a.tx * b.ty - a.ty * b.tx;
    const dot = a.tx * b.tx + a.ty * b.ty;
    samples[i].curve = Math.atan2(cross, dot);
  }
  let minX = Infinity; let minY = Infinity; let maxX = -Infinity; let maxY = -Infinity;
  for (const s of samples) {
    minX = Math.min(minX, s.x); maxX = Math.max(maxX, s.x);
    minY = Math.min(minY, s.y); maxY = Math.max(maxY, s.y);
  }
  const margin = 420;
  return {
    def, samples, length,
    bounds: { minX: minX - margin, minY: minY - margin, maxX: maxX + margin, maxY: maxY + margin },
  };
}

/** Index of the centreline sample nearest (x, y), searching around a hint. */
export function nearestSample(track, x, y, hint = -1) {
  const { samples } = track;
  const n = samples.length;
  let best = 0;
  let bestD = Infinity;
  const scan = (from, to) => {
    for (let k = from; k <= to; k += 1) {
      const i = ((k % n) + n) % n;
      const dx = samples[i].x - x;
      const dy = samples[i].y - y;
      const d = dx * dx + dy * dy;
      if (d < bestD) { bestD = d; best = i; }
    }
  };
  if (hint >= 0) {
    scan(hint - 70, hint + 70);
    if (bestD > 260 * 260) { bestD = Infinity; scan(0, n - 1); }
  } else {
    scan(0, n - 1);
  }
  const s = samples[best];
  const lateral = (x - s.x) * s.nx + (y - s.y) * s.ny;
  return { index: best, lateral, dist: Math.sqrt(bestD), sample: s };
}

/** World point at lap fraction `frac` (0..1), offset sideways by `lateral` (-1..1 of half width). */
export function pointAtFraction(track, frac, lateral = 0) {
  const target = ((frac % 1) + 1) % 1 * track.length;
  const { samples } = track;
  let lo = 0;
  let hi = samples.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (samples[mid].s <= target) lo = mid; else hi = mid - 1;
  }
  const s = samples[lo];
  const off = lateral * s.halfW;
  return { x: s.x + s.nx * off, y: s.y + s.ny * off, index: lo, heading: Math.atan2(s.ty, s.tx) };
}

function distToSegment(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy || 1;
  let t = ((px - ax) * dx + (py - ay) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (ax + dx * t), py - (ay + dy * t));
}

/** Distance from a point to the dirt shortcut corridor centreline. */
export function shortcutDistance(track, x, y) {
  const via = track.def.shortcut.via;
  let best = Infinity;
  for (let i = 0; i < via.length - 1; i += 1) {
    best = Math.min(best, distToSegment(x, y, via[i][0], via[i][1], via[i + 1][0], via[i + 1][1]));
  }
  return best;
}

/**
 * Surface under a kart: 'road' | 'kerb' | 'dirt' | 'offroad'.
 * `near` is the result of nearestSample for the kart's position.
 */
export function surfaceAt(track, x, y, near) {
  const lat = Math.abs(near.lateral);
  const halfW = near.sample.halfW;
  if (lat <= halfW) return 'road';
  if (shortcutDistance(track, x, y) <= track.def.shortcut.width / 2) return 'dirt';
  if (lat <= halfW + 16) return 'kerb';
  return 'offroad';
}

/** How far sideways a kart may go before the soft barrier pushes it back. */
export function barrierLateral(track, sample) {
  return sample.halfW + 118;
}

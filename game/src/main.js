// Turbo Tumble GP entry point: canvas setup, the menu / race / pause /
// results state machine, a fixed-timestep simulation loop, the heading-up
// chase camera, and wiring between input, audio, effects and rendering.
// Behind the title menu the whole field races itself as an attract mode.

import { TRACK_DEFS } from './track.js';
import { createRace, stepRace, allFinished } from './race.js';
import { createAiState, driveAi } from './ai.js';
import { prerenderTrack, drawWorld } from './render.js';
import { drawHud, drawMenu, drawPause, drawResults, drawTouchControls } from './hud.js';
import { createFx, fxEvent, fxStep } from './fx.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';
import { makeRng } from './random.js';
import { stageShot } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const status = document.getElementById('status');
const view = { width: 1280, height: 720 };

function resize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  view.width = window.innerWidth;
  view.height = window.innerHeight;
  canvas.width = Math.round(view.width * dpr);
  canvas.height = Math.round(view.height * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener('resize', resize);
resize();

const params = new URLSearchParams(window.location.search);
const shotName = params.get('shot');

const trackCanvases = new Map();
function trackCanvasFor(race) {
  if (!trackCanvases.has(race.track.def.id)) {
    trackCanvases.set(race.track.def.id, prerenderTrack(race.track));
  }
  return trackCanvases.get(race.track.def.id);
}

if (shotName) {
  // Screenshot mode: stage the scene from the real simulation, draw one
  // frame, and stop. Deterministic for a given seed.
  const seed = Number(params.get('seed') || 1);
  const staged = stageShot(shotName, seed);
  const time = staged.race.time + 2.35;
  drawWorld(ctx, view, staged.race, trackCanvasFor(staged.race), staged.fx, staged.camera, time);
  if (staged.screen === 'results') drawResults(ctx, view, staged.race, time);
  else drawHud(ctx, view, staged.race, time, false);
  status.textContent = `Turbo Tumble GP screenshot scene: ${shotName}`;
  window.__shotReady = true;
} else {
  startGame();
}

function startGame() {
  const inputCtl = createInput(canvas);
  const audio = createAudio();
  const isTouch = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
  if (isTouch) {
    inputCtl.setTouchZones([
      { name: 'left', x: 0.0, y: 0.62, w: 0.16, h: 0.38 },
      { name: 'right', x: 0.16, y: 0.62, w: 0.16, h: 0.38 },
      { name: 'gas', x: 0.83, y: 0.58, w: 0.17, h: 0.3 },
      { name: 'brake', x: 0.7, y: 0.72, w: 0.15, h: 0.28 },
      { name: 'drift', x: 0.55, y: 0.72, w: 0.15, h: 0.28 },
      { name: 'item', x: 0.84, y: 0.36, w: 0.15, h: 0.2 },
    ]);
  }

  const bestTimes = {};
  try {
    const saved = window.localStorage.getItem('turbo-tumble-best');
    if (saved) Object.assign(bestTimes, JSON.parse(saved));
  } catch { /* storage unavailable: best times live for the session only */ }

  let screen = 'menu'; // menu | race | pause | results
  let selectedTrack = 0;
  let race = null;
  let fx = createFx();
  let demoAi = null;
  let resultsAt = 0;
  let raceSeed = 1;
  const camera = { x: 0, y: 0, heading: 0, zoom: 1 };

  function newRace(defIndex, { demo = false } = {}) {
    raceSeed += 1;
    race = createRace(TRACK_DEFS[defIndex], raceSeed);
    fx = createFx(raceSeed * 13 + 5);
    if (demo) {
      // Attract mode: skip the countdown, the field races itself.
      race.phase = 'racing';
      race.time = 0;
      demoAi = createAiState(makeRng(raceSeed * 7 + 1), 1.0);
      demoAi.aggression = 0.9;
      for (const kart of race.karts) kart.launchDelay = 0;
    }
    const player = race.karts[0];
    camera.x = player.x;
    camera.y = player.y;
    camera.heading = player.heading;
    status.textContent = demo
      ? 'Turbo Tumble GP menu. Press Enter to race.'
      : `Race started on ${TRACK_DEFS[defIndex].name}.`;
  }
  newRace(selectedTrack, { demo: true });

  function wrapAngle(a) {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  }

  function updateCamera(dt) {
    const player = race.karts[0];
    const lookAhead = 46 + Math.abs(player.forwardSpeed) * 0.22;
    const tx = player.x + Math.cos(player.heading) * lookAhead;
    const ty = player.y + Math.sin(player.heading) * lookAhead;
    const posRate = screen === 'menu' ? 1.6 : 5.2;
    camera.x += (tx - camera.x) * Math.min(1, dt * posRate);
    camera.y += (ty - camera.y) * Math.min(1, dt * posRate);
    const headingRate = screen === 'menu' ? 1.1 : 3.4;
    camera.heading += wrapAngle(player.heading - camera.heading) *
      Math.min(1, dt * headingRate);
    const speedRatio = Math.min(1, Math.abs(player.forwardSpeed) / 470);
    const baseZoom = Math.max(0.66, Math.min(1.18, view.height / 780));
    camera.zoom = baseZoom * (1 - speedRatio * 0.14);
  }

  function handleMenuKeys() {
    if (inputCtl.wasPressed('left') || inputCtl.wasPressed('track1')) {
      selectedTrack = 0;
      newRace(selectedTrack, { demo: true });
    }
    if (inputCtl.wasPressed('right') || inputCtl.wasPressed('track2')) {
      selectedTrack = 1;
      newRace(selectedTrack, { demo: true });
    }
    if (inputCtl.wasPressed('confirm') || inputCtl.wasPressed('gas')) {
      audio.unlock();
      newRace(selectedTrack);
      screen = 'race';
    }
  }

  const STEP = 1 / 60;
  let accumulator = 0;
  let lastTimestamp = performance.now();
  let elapsed = 0;

  function frame(now) {
    requestAnimationFrame(frame);
    let dt = (now - lastTimestamp) / 1000;
    lastTimestamp = now;
    dt = Math.min(dt, 0.1);
    elapsed += dt;

    const input = inputCtl.poll();
    if (input.anyKey) audio.unlock();
    if (inputCtl.wasPressed('mute')) audio.toggleMute();

    if (screen === 'menu') {
      handleMenuKeys();
      accumulator += dt;
      while (accumulator >= STEP) {
        const demoInput = driveAi(race, race.karts[0], demoAi, STEP);
        race.karts[0].topFactor = 1;
        const events = stepRace(race, demoInput, STEP);
        for (const ev of events) fxEvent(fx, ev);
        fxStep(fx, race, STEP);
        accumulator -= STEP;
        if (allFinished(race)) { newRace(selectedTrack, { demo: true }); break; }
      }
    } else if (screen === 'race' || screen === 'results') {
      if (inputCtl.wasPressed('pause') || (inputCtl.wasPressed('back') && screen === 'race')) {
        screen = 'pause';
      } else if (inputCtl.wasPressed('restart')) {
        newRace(selectedTrack);
        screen = 'race';
      } else if (screen === 'results' && inputCtl.wasPressed('confirm')) {
        newRace(selectedTrack);
        screen = 'race';
      } else if (screen === 'results' && inputCtl.wasPressed('back')) {
        screen = 'menu';
        newRace(selectedTrack, { demo: true });
      }
      if (screen === 'race' || screen === 'results') {
        accumulator += dt;
        while (accumulator >= STEP) {
          const stepInput = screen === 'results'
            ? { throttle: 0.55, steer: 0, drift: false, useItem: false }
            : input;
          const events = stepRace(race, stepInput, STEP);
          for (const ev of events) {
            fxEvent(fx, ev);
            audio.event(ev);
          }
          fxStep(fx, race, STEP);
          accumulator -= STEP;
          input.useItem = false;
        }
        if (race.phase === 'finished' && screen === 'race') {
          screen = 'results';
          resultsAt = elapsed;
          const player = race.karts[0];
          const defId = race.track.def.id;
          if (player.finishTime && (!bestTimes[defId] || player.finishTime < bestTimes[defId])) {
            bestTimes[defId] = player.finishTime;
            try {
              window.localStorage.setItem('turbo-tumble-best', JSON.stringify(bestTimes));
            } catch { /* session-only best times */ }
          }
          status.textContent = `Finished ${player.position} of ${race.karts.length}.`;
        }
        void resultsAt;
      }
    } else if (screen === 'pause') {
      if (inputCtl.wasPressed('pause') || inputCtl.wasPressed('back') || inputCtl.wasPressed('confirm')) {
        screen = 'race';
      } else if (inputCtl.wasPressed('restart')) {
        newRace(selectedTrack);
        screen = 'race';
      }
    }

    updateCamera(dt);
    audio.update(race.karts[0], screen === 'race' && race.phase === 'racing');
    drawWorld(ctx, view, race, trackCanvasFor(race), fx, camera, elapsed);
    if (screen === 'menu') {
      drawMenu(ctx, view, TRACK_DEFS, selectedTrack, elapsed, bestTimes);
    } else if (screen === 'results') {
      drawResults(ctx, view, race, elapsed);
    } else {
      drawHud(ctx, view, race, elapsed, audio.muted);
      if (isTouch && screen === 'race') drawTouchControls(ctx, view);
      if (screen === 'pause') drawPause(ctx, view);
    }
    inputCtl.consumeEdges();
  }
  requestAnimationFrame(frame);
}

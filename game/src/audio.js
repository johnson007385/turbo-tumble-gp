// All sound is synthesized with WebAudio: a puttering engine whose pitch
// follows speed, skid and boost noise, item jingles, countdown beeps and a
// bouncy little bass-and-lead loop. Nothing is loaded, so the game stays a
// folder of text. Audio starts on the first user gesture, as browsers demand.

export function createAudio() {
  let ctx = null;
  let master = null;
  let engineOsc = null;
  let engineGain = null;
  let skidGain = null;
  let musicTimer = null;
  let muted = false;
  let step = 0;

  function noiseBuffer() {
    const buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let state = 22222; // seeded LCG: same noise every session
    for (let i = 0; i < data.length; i += 1) {
      state = (Math.imul(state, 1103515245) + 12345) & 0x7fffffff;
      data[i] = (state / 0x40000000) - 1;
    }
    return buffer;
  }

  function ensure() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume();
      return true;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.55;
    master.connect(ctx.destination);

    // Engine: two detuned saws through a lowpass, pitch set per frame.
    engineOsc = ctx.createOscillator();
    engineOsc.type = 'sawtooth';
    const sub = ctx.createOscillator();
    sub.type = 'square';
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 900;
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    engineOsc.connect(filter);
    sub.connect(filter);
    filter.connect(engineGain);
    engineGain.connect(master);
    engineOsc.start();
    sub.start();
    engineOsc._sub = sub;

    // Skid: looped filtered noise, gain set per frame.
    const skid = ctx.createBufferSource();
    skid.buffer = noiseBuffer();
    skid.loop = true;
    const skidFilter = ctx.createBiquadFilter();
    skidFilter.type = 'bandpass';
    skidFilter.frequency.value = 1400;
    skidGain = ctx.createGain();
    skidGain.gain.value = 0;
    skid.connect(skidFilter);
    skidFilter.connect(skidGain);
    skidGain.connect(master);
    skid.start();
    return true;
  }

  function tone(freq, seconds, type = 'sine', volume = 0.2, slideTo = null, delay = 0) {
    if (!ctx) return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + seconds);
    gain.gain.setValueAtTime(volume, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + seconds);
    osc.connect(gain);
    gain.connect(master);
    osc.start(t0);
    osc.stop(t0 + seconds + 0.02);
  }

  function noiseBurst(seconds, volume, freq) {
    if (!ctx) return;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer();
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = freq;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + seconds);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    src.start();
    src.stop(ctx.currentTime + seconds + 0.02);
  }

  // A cheerful 8-bar loop in C major: bass on quarters, lead sparkle on top.
  const BASS = [130.8, 0, 196, 0, 146.8, 0, 196, 0, 174.6, 0, 220, 0, 196, 0, 164.8, 0];
  const LEAD = [523.3, 0, 659.3, 0, 784, 0, 659.3, 0, 587.3, 0, 698.5, 0, 880, 0, 784, 0];
  function scheduleMusic() {
    if (!ctx || musicTimer) return;
    musicTimer = setInterval(() => {
      if (muted) return;
      const i = step % 16;
      if (BASS[i]) tone(BASS[i], 0.22, 'triangle', 0.16);
      if (LEAD[i] && step % 32 >= 16) tone(LEAD[i], 0.18, 'square', 0.045);
      step += 1;
    }, 215);
  }

  return {
    unlock() {
      if (ensure()) scheduleMusic();
    },
    toggleMute() {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 0.55;
      return muted;
    },
    get muted() { return muted; },
    /** Per-frame engine and skid levels from the player's kart. */
    update(player, racing) {
      if (!ctx) return;
      const speedRatio = Math.min(1, Math.abs(player.forwardSpeed) / 460);
      const rev = racing ? 55 + speedRatio * 190 + (player.boost > 0 ? 40 : 0) : 48;
      engineOsc.frequency.setTargetAtTime(rev, ctx.currentTime, 0.05);
      engineOsc._sub.frequency.setTargetAtTime(rev / 2, ctx.currentTime, 0.05);
      engineGain.gain.setTargetAtTime(racing ? 0.05 + speedRatio * 0.05 : 0.025, ctx.currentTime, 0.1);
      const skidding = player.drift.active && Math.abs(player.sideSpeed) > 60;
      skidGain.gain.setTargetAtTime(skidding ? 0.07 : 0, ctx.currentTime, 0.06);
    },
    /** One-shot sounds for race events (player-relevant ones only). */
    event(ev) {
      if (!ctx || muted) return;
      const mine = ev.kartId === 0;
      switch (ev.type) {
        case 'countdown': tone(440, 0.18, 'square', 0.16); break;
        case 'go': tone(880, 0.45, 'square', 0.2); break;
        case 'start-boost': tone(660, 0.3, 'sawtooth', 0.14, 1320); break;
        case 'item-box': if (mine) { tone(784, 0.1, 'sine', 0.18); tone(1046, 0.14, 'sine', 0.18, null, 0.08); } break;
        case 'item-ready': if (mine) tone(1318, 0.16, 'triangle', 0.2); break;
        case 'boost': case 'pad': if (mine) noiseBurst(0.4, 0.16, 900); break;
        case 'drift-boost': if (mine) noiseBurst(0.35, 0.15, ev.tier === 2 ? 1500 : 1100); break;
        case 'drift-tier': if (mine) tone(1568, 0.12, 'sine', 0.14); break;
        case 'spin': if (mine) tone(700, 0.5, 'sawtooth', 0.16, 140); break;
        case 'bee-launch': if (mine) tone(900, 0.35, 'sawtooth', 0.08, 1500); break;
        case 'bee-hit': case 'peel-hit': if (mine) tone(300, 0.3, 'square', 0.16, 90); break;
        case 'shield-up': if (mine) tone(523, 0.25, 'sine', 0.16, 784); break;
        case 'shield-block': if (mine) tone(1046, 0.2, 'triangle', 0.2, 1568); break;
        case 'comet': if (mine) { tone(784, 0.5, 'sawtooth', 0.12, 1568); noiseBurst(0.6, 0.1, 1800); } break;
        case 'wall': if (mine) noiseBurst(0.15, 0.18, 300); break;
        case 'bump': noiseBurst(0.1, 0.08, 400); break;
        case 'final-lap': tone(659, 0.16, 'square', 0.16); tone(880, 0.24, 'square', 0.16, null, 0.16); break;
        case 'finish':
          if (mine) [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.32, 'square', 0.16, null, i * 0.17));
          break;
        default: break;
      }
    },
  };
}

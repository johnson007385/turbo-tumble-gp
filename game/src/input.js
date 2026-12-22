// Player input: keyboard first (arrows/WASD, Shift or Space to drift, E or
// Ctrl for the item), plus on-screen touch pedals and buttons for phones.
// One state object is read by the race loop each step; `useItem` is an edge
// trigger consumed by the loop so holding the key cannot double-fire.

export function createInput(canvas) {
  const keys = new Set();
  const touch = { left: false, right: false, gas: false, brake: false, drift: false };
  const input = {
    throttle: 0, steer: 0, drift: false, useItem: false,
    pressed: new Set(), // edge-triggered action names for menus
    anyKey: false,
  };

  const KEYMAP = {
    ArrowUp: 'gas', KeyW: 'gas',
    ArrowDown: 'brake', KeyS: 'brake',
    ArrowLeft: 'left', KeyA: 'left',
    ArrowRight: 'right', KeyD: 'right',
    ShiftLeft: 'drift', ShiftRight: 'drift', Space: 'drift',
    KeyE: 'item', ControlLeft: 'item', KeyF: 'item',
    Enter: 'confirm', NumpadEnter: 'confirm',
    Escape: 'back', KeyP: 'pause', KeyM: 'mute', KeyR: 'restart',
    Digit1: 'track1', Digit2: 'track2',
  };

  window.addEventListener('keydown', (event) => {
    const action = KEYMAP[event.code];
    if (!action) return;
    if (['gas', 'brake', 'left', 'right', 'drift', 'item'].includes(action)) {
      event.preventDefault();
    }
    if (!keys.has(action)) {
      input.pressed.add(action);
      if (action === 'item') input.useItem = true;
    }
    keys.add(action);
    input.anyKey = true;
  });
  window.addEventListener('keyup', (event) => {
    const action = KEYMAP[event.code];
    if (action) keys.delete(action);
  });
  window.addEventListener('blur', () => keys.clear());

  // Touch zones are laid out in screen space by the HUD; here we just track
  // which named zones are held. Zones register themselves via setTouchZones.
  let zones = [];
  const activePointers = new Map();
  function refreshTouch() {
    for (const name of Object.keys(touch)) touch[name] = false;
    for (const zoneName of activePointers.values()) {
      if (zoneName === 'item') continue;
      touch[zoneName] = true;
    }
  }
  canvas.addEventListener('pointerdown', (event) => {
    const rect = canvas.getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width;
    const y = (event.clientY - rect.top) / rect.height;
    for (const zone of zones) {
      if (x >= zone.x && x <= zone.x + zone.w && y >= zone.y && y <= zone.y + zone.h) {
        activePointers.set(event.pointerId, zone.name);
        if (zone.name === 'item') input.useItem = true;
        input.pressed.add(zone.name === 'item' ? 'item' : 'confirm');
        input.anyKey = true;
        break;
      }
    }
    refreshTouch();
  });
  const release = (event) => {
    activePointers.delete(event.pointerId);
    refreshTouch();
  };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);

  return {
    input,
    setTouchZones(next) { zones = next; },
    /** Fold held keys and touches into the race input; call once per step. */
    poll() {
      const gas = keys.has('gas') || touch.gas;
      const brake = keys.has('brake') || touch.brake;
      const left = keys.has('left') || touch.left;
      const right = keys.has('right') || touch.right;
      input.throttle = (gas ? 1 : 0) + (brake ? -1 : 0);
      input.steer = (right ? 1 : 0) + (left ? -1 : 0);
      input.drift = keys.has('drift') || touch.drift;
      return input;
    },
    /** Consume edge triggers after the loop has read them. */
    consumeEdges() {
      input.useItem = false;
      input.pressed.clear();
    },
    wasPressed(action) {
      return input.pressed.has(action);
    },
  };
}

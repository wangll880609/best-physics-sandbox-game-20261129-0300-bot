// Tumbleworks input: pointer (mouse + touch) and keyboard, normalised to world
// coordinates. The game logic in main.js decides what a press does for each tool.
export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_UNDO = 4;
export const ACTION_CLEAR = 8;

export function createInput(canvas, toWorld) {
  const state = {
    pointer: { x: 0, y: 0, down: false, startX: 0, startY: 0, moved: false },
    actions: 0,
  };
  const listeners = { down: [], move: [], up: [] };
  const on = (kind, fn) => listeners[kind].push(fn);

  function worldPos(e) {
    const rect = canvas.getBoundingClientRect();
    return toWorld(e.clientX - rect.left, e.clientY - rect.top);
  }

  canvas.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    canvas.setPointerCapture(e.pointerId);
    const p = worldPos(e);
    state.pointer = { x: p.x, y: p.y, down: true, startX: p.x, startY: p.y, moved: false };
    for (const fn of listeners.down) fn(p, e);
  });
  canvas.addEventListener('pointermove', (e) => {
    const p = worldPos(e);
    if (state.pointer.down && Math.hypot(p.x - state.pointer.startX, p.y - state.pointer.startY) > 6) {
      state.pointer.moved = true;
    }
    state.pointer.x = p.x;
    state.pointer.y = p.y;
    for (const fn of listeners.move) fn(p, e);
  });
  canvas.addEventListener('pointerup', (e) => {
    const p = worldPos(e);
    state.pointer.down = false;
    for (const fn of listeners.up) fn(p, e);
  });
  canvas.addEventListener('pointercancel', () => { state.pointer.down = false; });

  window.addEventListener('keydown', (e) => {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT')) return;
    if (e.code === 'Space' || e.code === 'Enter') { state.actions |= ACTION_CONFIRM; e.preventDefault(); }
    else if (e.code === 'KeyP' || e.code === 'Escape') state.actions |= ACTION_PAUSE;
    else if ((e.code === 'KeyZ' && (e.ctrlKey || e.metaKey))) state.actions |= ACTION_UNDO;
    else if (e.code === 'KeyC' && e.shiftKey) state.actions |= ACTION_CLEAR;
  });

  function takeActions() {
    const a = state.actions;
    state.actions = 0;
    return a;
  }

  return { state, on, takeActions };
}

// Tumbleworks — physics sandbox. Shared constants for the world, the renderer and the shots.
// All lengths are pixels, all times seconds, gravity points down the screen.
export const STEP = 1 / 60;
export const WORLD = {
  width: 1280,
  height: 800,
  groundY: 720,
  gravity: 1500,
};
export const MATERIALS = {
  wood: { density: 0.0016, restitution: 0.25, friction: 0.55, color: '#b07a3e', dark: '#8a5a28', light: '#d29a58' },
  steel: { density: 0.0042, restitution: 0.12, friction: 0.35, color: '#7d8aa0', dark: '#5a6678', light: '#a8b4c6' },
  rubber: { density: 0.0011, restitution: 0.82, friction: 0.9, color: '#c94f43', dark: '#9c352b', light: '#e87a6d' },
  stone: { density: 0.003, restitution: 0.05, friction: 0.7, color: '#8d8d94', dark: '#6b6b72', light: '#aeaeb6' },
};
export const TOOLS = ['grab', 'ball', 'crate', 'plank', 'wheel', 'rope', 'bomb', 'erase'];
export const CHALLENGES = ['bridge', 'tower', 'basket'];
export const BEST_KEY = 'tumbleworks.best';

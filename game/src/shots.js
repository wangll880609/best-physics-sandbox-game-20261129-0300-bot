// Screenshot scenes behind ?shot=start|play|build|end. Each one plays the real rules
// forward from a fresh world for a fixed number of steps, so the frame is what a short
// game really looks like and the same seed always gives the same frame.
import { MATERIALS, STEP } from './config.js';
import { bomb, burst, completeChallenge, confetti, setChallenge, spawnBall, spawnCrate, spawnPlank, spawnWheel, stepWorld, testWeight } from './world.js';
import { SCREEN_PLAY, SCREEN_TITLE } from './render.js';

function stepFor(world, seconds) {
  const n = Math.round(seconds / STEP);
  for (let i = 0; i < n; i++) stepWorld(world, STEP, null);
}

// A little skyline of crates and balls on the left bank, mid-tumble.
function buildSkyline(world) {
  const wood = MATERIALS.wood, rubber = MATERIALS.rubber, steel = MATERIALS.steel;
  spawnCrate(world, 240, 660, wood, 44);
  spawnCrate(world, 300, 660, wood, 44);
  spawnCrate(world, 270, 610, wood, 44);
  spawnCrate(world, 270, 560, steel, 40);
  spawnBall(world, 150, 500, rubber, 26);
  spawnBall(world, 420, 430, rubber, 20);
  spawnWheel(world, 380, 620, steel);
  spawnPlank(world, 180, 540, 330, 520, wood);
}

/**
 * Stage the named scene in `world` and return what to draw over it.
 * start: title over a lively skyline. play: bridge mid-collapse with the weight
 * dropping. build: half a bridge plus the plank the player is placing. end: the
 * basket challenge complete, confetti in the air.
 */
export function stageShot(name, world) {
  if (name === 'play') {
    setChallenge(world, 'bridge');
    const wood = MATERIALS.wood;
    spawnPlank(world, 440, 700, 840, 700, wood);
    spawnPlank(world, 520, 668, 760, 664, wood);
    spawnBall(world, 300, 420, MATERIALS.rubber, 24);
    spawnBall(world, 900, 380, MATERIALS.rubber, 20);
    spawnBall(world, 1000, 300, MATERIALS.steel, 26);
    spawnWheel(world, 850, 640, MATERIALS.steel);
    stepFor(world, 1.2);
    testWeight(world);
    stepFor(world, 1.6);
    burst(world, 640, 690, 18, '#d8c9a3', 200);
    return { screen: SCREEN_PLAY, ghost: null, caption: 'play' };
  }
  if (name === 'build') {
    setChallenge(world, 'bridge');
    const wood = MATERIALS.wood;
    spawnPlank(world, 440, 700, 840, 700, wood);
    spawnCrate(world, 240, 660, wood, 44);
    spawnCrate(world, 300, 660, wood, 44);
    spawnBall(world, 180, 520, MATERIALS.rubber, 24);
    spawnBall(world, 950, 420, MATERIALS.rubber, 20);
    spawnWheel(world, 880, 660, MATERIALS.steel);
    stepFor(world, 2.5);
    return {
      screen: SCREEN_PLAY,
      ghost: { kind: 'plank', x0: 600, y0: 664, x1: 780, y1: 660 },
      caption: 'build',
    };
  }
  if (name === 'end') {
    setChallenge(world, 'basket');
    const ball = spawnBall(world, 1105, 420, MATERIALS.rubber, 22);
    ball.vx = -30;
    spawnBall(world, 200, 480, MATERIALS.rubber, 24);
    spawnCrate(world, 280, 660, MATERIALS.wood, 44);
    spawnWheel(world, 400, 660, MATERIALS.steel);
    stepFor(world, 1.1);
    if (world.challengeState !== 'done') completeChallenge(world);
    confetti(world, 1105, 480);
    stepFor(world, 0.4);
    return { screen: SCREEN_PLAY, ghost: null, caption: 'end' };
  }
  // start (and any other name): title over the skyline.
  setChallenge(world, 'bridge');
  buildSkyline(world);
  stepFor(world, 2.0);
  return { screen: SCREEN_TITLE, ghost: null, caption: 'start' };
}

// Tumbleworks world: the scene, the tools, the three challenges and the particles.
// The physics lives in physics.js; this file owns what the player builds and breaks.
import { MATERIALS, WORLD } from './config.js';
import { boxBody, circleBody, makeConstraint, stepPhysics } from './physics.js';
import { createRandom, range } from './random.js';

const GAP = { x0: 520, x1: 760 };
const BASKET = { x: 1050, y: 600, w: 110, h: 70 };
const PEDESTAL = { x: 180, y: 620, w: 150, h: 100 };
const SUBSTEPS = 4;

export function createWorld(seed) {
  const rng = createRandom(seed);
  const world = {
    rng, bodies: [], constraints: [], particles: [], ropes: [],
    time: 0, score: 0, stars: 0, shake: 0, paused: false,
    challenge: 'bridge', challengeState: 'idle', challengeTimer: 0, ballsLeft: 3,
    undoStack: [], flash: null, message: '', messageTimer: 0,
    stats: { spawned: 0, broken: 0 },
  };
  buildStatics(world);
  return world;
}

function addBody(world, body) {
  world.bodies.push(body);
  return body;
}

function buildStatics(world) {
  const groundMat = MATERIALS.stone;
  // Left bank, right bank, and the gap between them that the bridge challenge spans.
  addBody(world, boxBody(260, WORLD.groundY + 40, 260, 40, 0, groundMat, { static: true }));
  addBody(world, boxBody(1020, WORLD.groundY + 40, 260, 40, 0, groundMat, { static: true }));
  addBody(world, boxBody(-20, 400, 20, 400, 0, groundMat, { static: true }));
  addBody(world, boxBody(1300, 400, 20, 400, 0, groundMat, { static: true }));
  // Pedestal the tower challenge stacks on.
  addBody(world, boxBody(PEDESTAL.x, PEDESTAL.y + PEDESTAL.h / 2, PEDESTAL.w / 2, PEDESTAL.h / 2, 0, groundMat, { static: true }));
  // Basket: two static lips, the sensor region between them.
  addBody(world, boxBody(BASKET.x - 6, BASKET.y + 30, 6, 34, 0, MATERIALS.steel, { static: true }));
  addBody(world, boxBody(BASKET.x + BASKET.w + 6, BASKET.y + 30, 6, 34, 0, MATERIALS.steel, { static: true }));
  addBody(world, boxBody(BASKET.x + BASKET.w / 2, BASKET.y + 66, BASKET.w / 2 + 6, 6, 0, MATERIALS.steel, { static: true }));
  // A pinned seesaw plank on the left bank, for fun. It is part of the scenery:
  // clearDynamic keeps it (keep: true) when a challenge resets the board.
  const seesaw = boxBody(360, 640, 90, 8, 0.12, MATERIALS.wood, {});
  seesaw.keep = true;
  addBody(world, seesaw);
  const pin = circleBody(360, 640, 4, MATERIALS.stone, { static: true });
  pin.invisible = true;
  addBody(world, pin);
  world.constraints.push(makeConstraint(seesaw, pin, 0, 0, 0, 0, 0));
}

export function resetWorld(world, seed) {
  const fresh = createWorld(seed);
  Object.assign(world, fresh);
}

export function setChallenge(world, id) {
  world.challenge = id;
  world.challengeState = 'idle';
  world.challengeTimer = 0;
  world.ballsLeft = 3;
  clearDynamic(world);
  if (id === 'tower') buildTower(world);
  if (id === 'basket') buildBasketBall(world);
  world.message = id === 'bridge' ? 'Span the gap, then press Test Weight.' : id === 'tower' ? 'Knock all but two blocks off the pedestal. 3 balls.' : 'Drop a ball into the basket.';
  world.messageTimer = 4;
}

function clearDynamic(world) {
  world.bodies = world.bodies.filter((b) => b.static || b.keep);
  world.constraints = world.constraints.filter((c) => (c.a.static || c.a.keep) && (c.b.static || c.b.keep));
  world.ropes = [];
  world.particles = [];
  world.undoStack = [];
  world.weightBall = null;
}

function buildTower(world) {
  const m = MATERIALS.wood;
  // 6 px gaps between neighbours: side-by-side blocks never touch, so the
  // stack rests on vertical contacts alone and does not walk itself apart.
  for (let row = 0; row < 4; row++) {
    const y = PEDESTAL.y - 20 - row * 40;
    const count = 4 - row;
    for (let i = 0; i < count; i++) {
      const x = PEDESTAL.x - ((count - 1) * 40) / 2 + i * 40;
      addBody(world, boxBody(x, y, 17, 17, 0, m, {}));
    }
  }
  // No crown: a ball on top rolls off and knocks the tower down on its own.
}

function buildBasketBall(world) {
  addBody(world, circleBody(880, 200, 22, MATERIALS.rubber, {}));
}

export function spawnBall(world, x, y, material, radius = 22) {
  const b = circleBody(x, y, radius, material, {});
  addBody(world, b);
  world.undoStack.push([b]);
  world.stats.spawned++;
  return b;
}

export function spawnCrate(world, x, y, material, size = 34) {
  const b = boxBody(x, y, size / 2, size / 2, 0, material, {});
  addBody(world, b);
  world.undoStack.push([b]);
  world.stats.spawned++;
  return b;
}

export function spawnPlank(world, x0, y0, x1, y1, material) {
  const dx = x1 - x0, dy = y1 - y0;
  const len = Math.hypot(dx, dy);
  if (len < 24) return null;
  const b = boxBody((x0 + x1) / 2, (y0 + y1) / 2, Math.min(len / 2, 190), 8, Math.atan2(dy, dx), material, {});
  addBody(world, b);
  world.undoStack.push([b]);
  world.stats.spawned++;
  return b;
}

export function spawnWheel(world, x, y, material) {
  const b = circleBody(x, y, 30, material, {});
  b.hue = 'wheel';
  addBody(world, b);
  world.undoStack.push([b]);
  world.stats.spawned++;
  return b;
}

export function spawnRope(world, x, y, material) {
  const links = [];
  let prev = null;
  const anchor = circleBody(x, y, 4, MATERIALS.stone, { static: true });
  anchor.invisible = true;
  addBody(world, anchor);
  links.push(anchor);
  for (let i = 1; i <= 8; i++) {
    const link = circleBody(x, y + i * 16, 7, material, {});
    addBody(world, link);
    links.push(link);
    const a = prev ?? anchor;
    const ax = a === anchor ? 0 : 0, ay = a === anchor ? 0 : 0;
    world.constraints.push(makeConstraint(a, link, ax, ay, 0, -7, a === anchor ? 16 : 14));
    prev = link;
  }
  const group = { links, anchor };
  world.ropes.push(group);
  world.undoStack.push(links);
  world.stats.spawned++;
  return group;
}

export function bomb(world, x, y) {
  const R = 280;
  burst(world, x, y, 26, '#ffb347', 260);
  burst(world, x, y, 14, '#ff6b4a', 200);
  world.shake = 14;
  for (const b of world.bodies) {
    if (b.invMass === 0 || b.dead) continue;
    const dx = b.x - x, dy = b.y - y;
    const d = Math.hypot(dx, dy);
    if (d > R || d < 1) continue;
    b.sleep = 0;
    const force = 1100 * (1 - d / R);
    b.vx += (dx / d) * force;
    b.vy += (dy / d) * force - 260;
    b.angVel += range(world.rng, -6, 6);
  }
}

export function burst(world, x, y, count, color, speed) {
  for (let i = 0; i < count; i++) {
    const a = world.rng() * Math.PI * 2;
    const v = range(world.rng, speed * 0.3, speed);
    world.particles.push({
      x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 120,
      life: range(world.rng, 0.4, 0.9), maxLife: 0.9, color, size: range(world.rng, 2, 5),
    });
  }
}

export function confetti(world, x, y) {
  const colors = ['#ffd23f', '#4ecdc4', '#ff6b6b', '#a78bfa', '#7ee081'];
  for (let i = 0; i < 90; i++) {
    const a = -Math.PI / 2 + range(world.rng, -1.1, 1.1);
    const v = range(world.rng, 200, 640);
    world.particles.push({
      x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
      life: range(world.rng, 1.2, 2.2), maxLife: 2.2,
      color: colors[i % colors.length], size: range(world.rng, 4, 8), spin: range(world.rng, -8, 8),
    });
  }
}

export function eraseAt(world, x, y) {
  for (let i = world.bodies.length - 1; i >= 0; i--) {
    const b = world.bodies[i];
    if (b.static || b.invisible) continue;
    const hit = b.shape === 'circle'
      ? Math.hypot(b.x - x, b.y - y) <= b.radius + 4
      : pointInBoxLocal(x, y, b);
    if (hit) {
      burst(world, b.x, b.y, 10, '#9aa3b2', 160);
      world.bodies.splice(i, 1);
      world.constraints = world.constraints.filter((c) => c.a !== b && c.b !== b);
      return true;
    }
  }
  return false;
}

export function pointInBoxLocal(px, py, b) {
  const c = Math.cos(-b.angle), s = Math.sin(-b.angle);
  const dx = px - b.x, dy = py - b.y;
  const lx = dx * c - dy * s, ly = dx * s + dy * c;
  return Math.abs(lx) <= b.hw + 4 && Math.abs(ly) <= b.hh + 4;
}

export function bodyAt(world, x, y) {
  for (let i = world.bodies.length - 1; i >= 0; i--) {
    const b = world.bodies[i];
    if (b.static || b.invisible || b.dead) continue;
    const hit = b.shape === 'circle'
      ? Math.hypot(b.x - x, b.y - y) <= b.radius
      : pointInBoxLocal(x, y, b);
    if (hit) return b;
  }
  return null;
}

export function undo(world) {
  const group = world.undoStack.pop();
  if (!group) return;
  for (const b of group) {
    b.dead = true;
    world.bodies = world.bodies.filter((x) => x !== b);
    world.constraints = world.constraints.filter((c) => c.a !== b && c.b !== b);
  }
  world.ropes = world.ropes.filter((r) => !r.links.some((l) => group.includes(l)));
}

export function testWeight(world) {
  if (world.challenge !== 'bridge') return;
  const weight = circleBody(640, 180, 34, MATERIALS.steel, {});
  weight.hue = 'weight';
  addBody(world, weight);
  world.weightBall = weight;
  world.challengeState = 'testing';
  world.challengeTimer = 0;
  world.message = 'Weight dropped — hold it up!';
  world.messageTimer = 3;
}

export function completeChallenge(world) {
  if (world.challengeState === 'done') return;
  world.challengeState = 'done';
  world.stars += 1;
  world.score += 100;
  confetti(world, 640, 300);
  world.message = 'Challenge complete! +100';
  world.messageTimer = 4;
  world.flash = { t: 0.6 };
}

function checkChallenges(world, dt) {
  if (world.challengeState === 'done') return;
  if (world.challenge === 'bridge' && world.challengeState === 'testing' && world.weightBall) {
    const w = world.weightBall;
    const speed = Math.hypot(w.vx, w.vy);
    if (w.y > WORLD.groundY + 60 || w.y > 900) {
      world.challengeState = 'idle';
      world.message = 'The bridge gave way. Build stronger!';
      world.messageTimer = 4;
      return;
    }
    if (speed < 40 && w.y < WORLD.groundY - 10) {
      world.challengeTimer += dt;
      if (world.challengeTimer > 2.5) completeChallenge(world);
    } else {
      world.challengeTimer = 0;
    }
  }
  if (world.challenge === 'tower') {
    const blocks = world.bodies.filter((b) => !b.static && b.shape === 'box' && b.material === MATERIALS.wood);
    // Standing = a block above the bottom row, still over the pedestal. The
    // bottom row on its own is rubble, not a tower — it does not block the win.
    const standing = blocks.filter((b) => Math.abs(b.x - PEDESTAL.x) < PEDESTAL.w / 2 + 20 && b.y < PEDESTAL.y - 35);
    if (blocks.length > 0 && standing.length === 0) completeChallenge(world);
  }
  if (world.challenge === 'basket') {
    for (const b of world.bodies) {
      if (b.dead || b.static || b.shape !== 'circle') continue;
      if (b.x > BASKET.x && b.x < BASKET.x + BASKET.w && b.y > BASKET.y && b.y < BASKET.y + BASKET.h && b.vy > -50) {
        completeChallenge(world);
        break;
      }
    }
  }
}

export function stepWorld(world, dt, grab) {
  world.time += dt;
  if (world.messageTimer > 0) world.messageTimer -= dt;
  if (world.flash) {
    world.flash.t -= dt;
    if (world.flash.t <= 0) world.flash = null;
  }
  if (world.shake > 0) world.shake = Math.max(0, world.shake - dt * 30);
  // Grab spring: pull the held body toward the pointer.
  if (grab && grab.body && !grab.body.dead) {
    const b = grab.body;
    b.sleep = 0;
    const tx = grab.x - grab.ox, ty = grab.y - grab.oy;
    b.vx += (tx - b.x) * 14 * dt * 60 * 0.12;
    b.vy += (ty - b.y) * 14 * dt * 60 * 0.12;
    b.vx *= 0.86; b.vy *= 0.86; b.angVel *= 0.9;
  }
  const events = [];
  const sub = dt / SUBSTEPS;
  for (let i = 0; i < SUBSTEPS; i++) {
    stepPhysics(world.bodies, world.constraints, sub, WORLD.gravity, events);
  }
  for (const e of events) {
    burst(world, e.x, e.y, 3, '#d8c9a3', 120);
    if (e.speed > 500) world.shake = Math.max(world.shake, 3);
  }
  // Particles.
  for (let i = world.particles.length - 1; i >= 0; i--) {
    const p = world.particles[i];
    p.life -= dt;
    if (p.life <= 0) { world.particles.splice(i, 1); continue; }
    p.vy += 900 * dt;
    p.x += p.vx * dt; p.y += p.vy * dt;
  }
  // Prune anything that fell out of the world.
  for (let i = world.bodies.length - 1; i >= 0; i--) {
    const b = world.bodies[i];
    if (!b.static && b.y > 1100) {
      world.bodies.splice(i, 1);
      world.constraints = world.constraints.filter((c) => c.a !== b && c.b !== b);
    }
  }
  checkChallenges(world, dt);
}

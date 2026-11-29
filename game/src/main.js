// Tumbleworks boot and the one loop: input is read every frame, the world advances in
// fixed 1/60 s steps, and the renderer paints what is there. The game moves between
// title, play and paused screens.
//
// ?seed=N fixes the random stream. ?shot=start|play|build|end (with &seed=N) stages
// that scene instead of running the loop, paints it twice and sets window.__shotReady
// for a screenshot.
import { BEST_KEY, MATERIALS, STEP, TOOLS } from './config.js';
import { bomb, bodyAt, createWorld, eraseAt, resetWorld, setChallenge, spawnBall, spawnCrate, spawnPlank, spawnRope, spawnWheel, stepWorld, testWeight, undo } from './world.js';
import { ACTION_CLEAR, ACTION_CONFIRM, ACTION_PAUSE, ACTION_UNDO, createInput } from './input.js';
import { clientToWorld, createRenderer, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

const MAX_FRAME = 0.25;
const CHALLENGE_TEXT = {
  bridge: ['Bridge the Gap', 'Span the gap with planks, then press Test Weight.'],
  tower: ['Topple the Tower', 'Knock all but two blocks off the pedestal. You have 3 balls — press 2 and throw.'],
  basket: ['Into the Basket', 'Drop a ball into the basket. Rubber bounces best.'],
};

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(seed);
const renderer = createRenderer(canvas);
const $ = (id) => document.getElementById(id);
const els = {
  score: $('score'), stars: $('stars'), best: $('best'),
  test: $('btn-test'), pause: $('btn-pause'), sound: $('btn-sound'), clear: $('btn-clear'), help: $('btn-help'),
  title: $('title-screen'), pauseScreen: $('pause-screen'),
  chTitle: $('ch-title'), chDesc: $('ch-desc'), chState: $('ch-state'),
  toast: $('toast'),
};

let tool = 'grab';
let material = 'wood';
let screen = SCREEN_TITLE;
let best = readBest();
let grab = null;
let dragStart = null;
let ghost = null;
let soundOn = true;
let audio = null;
let lastChallengeState = world.challengeState;
let toastTimer = null;

function readBest() {
  try { return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0; }
  catch { return 0; }
}
function saveBest(value) {
  try { window.localStorage.setItem(BEST_KEY, String(value)); } catch { /* storage can be off */ }
}
function announce(message) { status.textContent = message; }
function showToast(message, ms = 3500) {
  els.toast.textContent = message;
  els.toast.style.display = 'block';
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { els.toast.style.display = 'none'; }, ms);
}
function beep(freq, dur = 0.08, gain = 0.05) {
  if (!soundOn) return;
  try {
    audio = audio ?? new (window.AudioContext || window.webkitAudioContext)();
    const osc = audio.createOscillator();
    const g = audio.createGain();
    osc.frequency.value = freq;
    osc.type = 'sine';
    g.gain.setValueAtTime(gain, audio.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + dur);
    osc.connect(g).connect(audio.destination);
    osc.start();
    osc.stop(audio.currentTime + dur);
  } catch { /* audio unavailable */ }
}

function selectTool(next) {
  tool = next;
  document.querySelectorAll('[data-tool]').forEach((b) => b.classList.toggle('active', b.dataset.tool === next));
}
function selectMaterial(next) {
  material = next;
  document.querySelectorAll('[data-mat]').forEach((b) => b.classList.toggle('active', b.dataset.mat === next));
}
function syncChallengePanel() {
  const id = world.challenge;
  document.querySelectorAll('[data-challenge]').forEach((b) => b.classList.toggle('active', b.dataset.challenge === id));
  els.chTitle.textContent = CHALLENGE_TEXT[id][0];
  els.chDesc.textContent = CHALLENGE_TEXT[id][1];
  els.test.style.display = id === 'bridge' ? '' : 'none';
  els.chState.textContent = '';
}

function selectChallenge(id) {
  setChallenge(world, id);
  syncChallengePanel();
  announce(CHALLENGE_TEXT[id][1]);
}

function updateHud() {
  els.score.textContent = String(world.score);
  els.stars.textContent = `${world.stars}/3`;
  els.best.textContent = String(best);
  if (world.challenge === 'tower') {
    els.chState.textContent = world.challengeState === 'done' ? 'Done!' : `Balls left: ${world.ballsLeft}`;
  } else if (world.challenge === 'bridge') {
    els.chState.textContent = world.challengeState === 'testing' ? 'Testing…' : world.challengeState === 'done' ? 'Held! Done!' : '';
  } else {
    els.chState.textContent = world.challengeState === 'done' ? 'Scored! Done!' : '';
  }
  if (world.messageTimer > 0 && world.message) showToast(world.message, 120);
}

function startGame() {
  screen = SCREEN_PLAY;
  els.title.classList.add('hidden');
  els.pauseScreen.classList.add('hidden');
  announce('Playing. Build something, then break it.');
}

function togglePause() {
  if (screen === SCREEN_PLAY) {
    screen = SCREEN_PAUSED;
    els.pauseScreen.classList.remove('hidden');
    announce('Paused.');
  } else if (screen === SCREEN_PAUSED) {
    screen = SCREEN_PLAY;
    els.pauseScreen.classList.add('hidden');
    announce('Playing.');
  }
}

function clearBuilt() {
  const before = world.bodies.length;
  setChallenge(world, world.challenge);
  announce(`Cleared ${before} pieces.`);
}

const input = createInput(canvas, (x, y) => clientToWorld(x, y, renderer.viewport));

input.on('down', (p) => {
  if (screen === SCREEN_TITLE) { startGame(); return; }
  if (screen !== SCREEN_PLAY) return;
  const mat = MATERIALS[material];
  if (tool === 'grab') {
    const b = bodyAt(world, p.x, p.y);
    if (b) grab = { body: b, ox: p.x - b.x, oy: p.y - b.y, x: p.x, y: p.y };
  } else if (tool === 'bomb') {
    bomb(world, p.x, p.y);
    beep(90, 0.25, 0.12);
  } else if (tool === 'erase') {
    eraseAt(world, p.x, p.y);
  } else if (tool === 'rope') {
    spawnRope(world, p.x, p.y, mat);
    beep(520, 0.05);
  } else {
    dragStart = { x: p.x, y: p.y };
  }
});

input.on('move', (p) => {
  if (grab) { grab.x = p.x; grab.y = p.y; }
  if (!dragStart) { ghost = null; return; }
  if (tool === 'plank') {
    ghost = { kind: 'plank', x0: dragStart.x, y0: dragStart.y, x1: p.x, y1: p.y };
  } else if (tool === 'ball' || tool === 'wheel') {
    ghost = {
      kind: tool, x: dragStart.x, y: dragStart.y,
      r: tool === 'wheel' ? 30 : 22,
      vx: (dragStart.x - p.x) * 4, vy: (dragStart.y - p.y) * 4,
    };
  } else if (tool === 'crate') {
    ghost = { kind: 'ball', x: p.x, y: p.y, r: 24 };
  }
});

input.on('up', (p) => {
  if (grab) { grab = null; return; }
  if (!dragStart) return;
  const mat = MATERIALS[material];
  const dx = dragStart.x - p.x, dy = dragStart.y - p.y;
  if (tool === 'ball') {
    if (world.challenge === 'tower' && world.challengeState !== 'done' && world.ballsLeft <= 0) {
      showToast('Out of balls — switch challenge to reset.');
      return;
    }
    const b = spawnBall(world, dragStart.x, dragStart.y, mat, 22);
    b.vx = Math.max(-900, Math.min(900, dx * 4));
    b.vy = Math.max(-900, Math.min(900, dy * 4));
    if (world.challenge === 'tower' && world.challengeState !== 'done') world.ballsLeft -= 1;
    beep(300, 0.05);
  } else if (tool === 'wheel') {
    const b = spawnWheel(world, dragStart.x, dragStart.y, mat);
    b.vx = Math.max(-900, Math.min(900, dx * 4));
    b.vy = Math.max(-900, Math.min(900, dy * 4));
    beep(240, 0.05);
  } else if (tool === 'crate') {
    spawnCrate(world, p.x, p.y, mat, 34);
    beep(200, 0.05);
  } else if (tool === 'plank') {
    const placed = spawnPlank(world, dragStart.x, dragStart.y, p.x, p.y, mat);
    if (placed) beep(420, 0.05);
  }
  dragStart = null;
  ghost = null;
});

document.querySelectorAll('[data-tool]').forEach((b) => b.addEventListener('click', () => selectTool(b.dataset.tool)));
document.querySelectorAll('[data-mat]').forEach((b) => b.addEventListener('click', () => selectMaterial(b.dataset.mat)));
document.querySelectorAll('[data-challenge]').forEach((b) => b.addEventListener('click', () => selectChallenge(b.dataset.challenge)));
els.test.addEventListener('click', () => { testWeight(world); beep(180, 0.1); });
els.pause.addEventListener('click', togglePause);
els.sound.addEventListener('click', () => {
  soundOn = !soundOn;
  els.sound.textContent = `Sound: ${soundOn ? 'on' : 'off'}`;
});
els.clear.addEventListener('click', clearBuilt);
els.help.addEventListener('click', () => {
  els.title.classList.remove('hidden');
  screen = SCREEN_TITLE;
});
els.title.addEventListener('click', startGame);
els.pauseScreen.addEventListener('click', togglePause);

window.addEventListener('keydown', (e) => {
  if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT')) return;
  const digit = Number.parseInt(e.key, 10);
  if (digit >= 1 && digit <= TOOLS.length) selectTool(TOOLS[digit - 1]);
  else if (e.key === 'm' || e.key === 'M') {
    const mats = Object.keys(MATERIALS).filter((m) => m !== 'stone');
    selectMaterial(mats[(mats.indexOf(material) + 1) % mats.length]);
  }
});

function runShot(name) {
  const scene = stageShot(name, world);
  screen = scene.screen;
  ghost = scene.ghost ?? null;
  syncChallengePanel();
  els.title.classList.toggle('hidden', screen !== SCREEN_TITLE);
  updateHud();
  let painted = 0;
  function paint() {
    renderer.draw(world, { ghost });
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  let accumulator = 0;
  let last = performance.now();
  selectChallenge('bridge');
  announce('Tumbleworks. Press Space or click to start.');

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    const actions = input.takeActions();
    if (actions & ACTION_CONFIRM && screen === SCREEN_TITLE) startGame();
    else if (actions & ACTION_PAUSE) togglePause();
    if (actions & ACTION_UNDO) undo(world);
    if (actions & ACTION_CLEAR) clearBuilt();
    if (screen === SCREEN_PLAY) {
      while (accumulator >= STEP) {
        stepWorld(world, STEP, grab);
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    if (world.challengeState === 'done' && lastChallengeState !== 'done') {
      beep(660, 0.12, 0.08);
      setTimeout(() => beep(880, 0.15, 0.08), 120);
      if (world.score > best) { best = world.score; saveBest(best); }
    }
    lastChallengeState = world.challengeState;
    renderer.draw(world, { ghost });
    updateHud();
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) togglePause();
  });
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();

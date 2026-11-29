// Tumbleworks physics: small impulse-based rigid-body engine, no dependencies.
// Bodies are circles or oriented boxes. The solver runs several substeps per tick and
// resolves contacts with sequential impulses (normal + friction) plus a positional
// correction, which keeps towers and bridges standing without jitter. Distance
// constraints (ropes, pins) are solved as position corrections after the contacts.
let NEXT_ID = 1;

export function circleBody(x, y, radius, material, opts = {}) {
  const area = Math.PI * radius * radius;
  const mass = opts.static ? 0 : area * material.density;
  return {
    id: NEXT_ID++, shape: 'circle', x, y, angle: 0, vx: 0, vy: 0, angVel: 0,
    radius, hw: radius, hh: radius, material,
    invMass: mass > 0 ? 1 / mass : 0,
    invInertia: mass > 0 ? 1 / (0.5 * mass * radius * radius) : 0,
    restitution: material.restitution, friction: material.friction,
    static: !!opts.static, dead: false, sleep: 0, hue: opts.hue ?? null,
  };
}

export function boxBody(x, y, hw, hh, angle, material, opts = {}) {
  const mass = opts.static ? 0 : 4 * hw * hh * material.density;
  return {
    id: NEXT_ID++, shape: 'box', x, y, angle, vx: 0, vy: 0, angVel: 0,
    radius: Math.hypot(hw, hh), hw, hh, material,
    invMass: mass > 0 ? 1 / mass : 0,
    invInertia: mass > 0 ? 1 / (mass * (hw * hw + hh * hh) / 3) : 0,
    restitution: material.restitution, friction: material.friction,
    static: !!opts.static, dead: false, sleep: 0, hue: opts.hue ?? null,
  };
}

export function bodyVertices(b) {
  const c = Math.cos(b.angle), s = Math.sin(b.angle);
  const { hw, hh } = b;
  const corners = [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]];
  return corners.map(([lx, ly]) => ({ x: b.x + lx * c - ly * s, y: b.y + lx * s + ly * c }));
}

function bodyAxes(b) {
  const c = Math.cos(b.angle), s = Math.sin(b.angle);
  return [{ x: c, y: s }, { x: -s, y: c }];
}

function projectBox(b, axis) {
  const verts = bodyVertices(b);
  let min = Infinity, max = -Infinity;
  for (const v of verts) {
    const d = v.x * axis.x + v.y * axis.y;
    if (d < min) min = d;
    if (d > max) max = d;
  }
  return { min, max };
}

function pointInBox(px, py, b) {
  const c = Math.cos(-b.angle), s = Math.sin(-b.angle);
  const dx = px - b.x, dy = py - b.y;
  const lx = dx * c - dy * s, ly = dx * s + dy * c;
  return Math.abs(lx) <= b.hw && Math.abs(ly) <= b.hh;
}

function closestPointOnBox(cx, cy, b) {
  const c = Math.cos(-b.angle), s = Math.sin(-b.angle);
  const dx = cx - b.x, dy = cy - b.y;
  let lx = dx * c - dy * s, ly = dx * s + dy * c;
  lx = Math.max(-b.hw, Math.min(b.hw, lx));
  ly = Math.max(-b.hh, Math.min(b.hh, ly));
  const cc = Math.cos(b.angle), ss = Math.sin(b.angle);
  return { x: b.x + lx * cc - ly * ss, y: b.y + lx * ss + ly * cc };
}

function applyImpulse(b, ix, iy, px, py) {
  if (b.invMass === 0) return;
  b.vx += ix * b.invMass;
  b.vy += iy * b.invMass;
  const rx = px - b.x, ry = py - b.y;
  b.angVel += b.invInertia * (rx * iy - ry * ix);
}

function pointVelocity(b, px, py) {
  const rx = px - b.x, ry = py - b.y;
  return { x: b.vx - b.angVel * ry, y: b.vy + b.angVel * rx };
}

// One contact: normal points from A to B, penetration > 0.
function solveContact(a, b, px, py, nx, ny, pen, dt, events) {
  a.touched = true;
  b.touched = true;
  const va = pointVelocity(a, px, py);
  const vb = pointVelocity(b, px, py);
  let rvx = vb.x - va.x, rvy = vb.y - va.y;
  const vn = rvx * nx + rvy * ny;
  const rax = px - a.x, ray = py - a.y;
  const rbx = px - b.x, rby = py - b.y;
  const raCn = rax * ny - ray * nx, rbCn = rbx * ny - rby * nx;
  const massSum = a.invMass + b.invMass + a.invInertia * raCn * raCn + b.invInertia * rbCn * rbCn;
  if (massSum === 0) return;
  // Restitution only when the impact is fast enough to be a real bounce, not resting contact.
  const rest = vn < -120 ? Math.max(a.restitution, b.restitution) : 0;
  const jn = (-(vn + rest * Math.min(vn, 0)) * 0.9) / massSum;
  if (jn > 0) {
    applyImpulse(a, -jn * nx, -jn * ny, px, py);
    applyImpulse(b, jn * nx, jn * ny, px, py);
    if (events && vn < -260) events.push({ type: 'hit', x: px, y: py, speed: -vn });
  }
  // Friction from the post-normal relative velocity.
  const va2 = pointVelocity(a, px, py);
  const vb2 = pointVelocity(b, px, py);
  rvx = vb2.x - va2.x; rvy = vb2.y - va2.y;
  const tx = -ny, ty = nx;
  const vt = rvx * tx + rvy * ty;
  const raCt = rax * ty - ray * tx, rbCt = rbx * ty - rby * tx;
  const massT = a.invMass + b.invMass + a.invInertia * raCt * raCt + b.invInertia * rbCt * rbCt;
  if (massT > 0) {
    const mu = Math.sqrt(a.friction * b.friction);
    let jt = (-vt / massT) * 0.8;
    jt = Math.max(-mu * Math.abs(jn), Math.min(mu * Math.abs(jn), jt));
    applyImpulse(a, -jt * tx, -jt * ty, px, py);
    applyImpulse(b, jt * tx, jt * ty, px, py);
  }
  // Positional correction (split equally by inverse mass, with a small slop).
  const slop = 0.5;
  const corr = Math.max(pen - slop, 0) * 0.6 / (a.invMass + b.invMass || 1);
  if (a.invMass > 0) { a.x -= nx * corr * a.invMass; a.y -= ny * corr * a.invMass; }
  if (b.invMass > 0) { b.x += nx * corr * b.invMass; b.y += ny * corr * b.invMass; }
}

function collideCircleCircle(a, b, dt, events) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const dist = Math.hypot(dx, dy);
  const pen = a.radius + b.radius - dist;
  if (pen <= 0) return;
  const nx = dist > 0.001 ? dx / dist : 1, ny = dist > 0.001 ? dy / dist : 0;
  solveContact(a, b, a.x + nx * a.radius, a.y + ny * a.radius, nx, ny, pen, dt, events);
}

function collideCircleBox(circle, box, dt, events) {
  const closest = closestPointOnBox(circle.x, circle.y, box);
  let dx = circle.x - closest.x, dy = circle.y - closest.y;
  let dist = Math.hypot(dx, dy);
  if (dist < 0.001) {
    // Centre inside the box: push out along the shallowest axis.
    const c = Math.cos(-box.angle), s = Math.sin(-box.angle);
    const lx = (circle.x - box.x) * c - (circle.y - box.y) * s;
    const ly = (circle.x - box.x) * s + (circle.y - box.y) * c;
    const ox = box.hw - Math.abs(lx), oy = box.hh - Math.abs(ly);
    if (ox < oy) { dx = lx >= 0 ? 1 : -1; dy = 0; }
    else { dx = 0; dy = ly >= 0 ? 1 : -1; }
    const cc = Math.cos(box.angle), ss = Math.sin(box.angle);
    const wx = dx * cc - dy * ss, wy = dx * ss + dy * cc;
    solveContact(box, circle, closest.x, closest.y, wx, wy, circle.radius + Math.min(ox, oy), dt, events);
    return;
  }
  const pen = circle.radius - dist;
  if (pen <= 0) return;
  dx /= dist; dy /= dist;
  solveContact(box, circle, closest.x, closest.y, dx, dy, pen, dt, events);
}

function collideBoxBox(a, b, dt, events) {
  // SAT on the four face axes; the smallest overlap wins.
  const axes = [...bodyAxes(a), ...bodyAxes(b)];
  let bestOverlap = Infinity, bestAxis = null;
  for (const axis of axes) {
    const pa = projectBox(a, axis), pb = projectBox(b, axis);
    const overlap = Math.min(pa.max, pb.max) - Math.max(pa.min, pb.min);
    if (overlap <= 0) return;
    if (overlap < bestOverlap) {
      bestOverlap = overlap;
      bestAxis = axis;
    }
  }
  // Normal must point from A to B.
  let nx = bestAxis.x, ny = bestAxis.y;
  if ((b.x - a.x) * nx + (b.y - a.y) * ny < 0) { nx = -nx; ny = -ny; }
  // Contact points: vertices of each box inside the other.
  const contacts = [];
  for (const v of bodyVertices(a)) if (pointInBox(v.x, v.y, b)) contacts.push(v);
  for (const v of bodyVertices(b)) if (pointInBox(v.x, v.y, a)) contacts.push(v);
  if (contacts.length === 0) {
    contacts.push({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  }
  // One impulse at the contacts' centroid, not one per corner: two corners of a
  // flat landing solved one after the other spin the box — the first corner's
  // impulse makes the second look separating, so its counter-torque never lands.
  const cx = contacts.reduce((s, p) => s + p.x, 0) / contacts.length;
  const cy = contacts.reduce((s, p) => s + p.y, 0) / contacts.length;
  solveContact(a, b, cx, cy, nx, ny, bestOverlap, dt, events);
}

export function collide(a, b, dt, events) {
  if (a.invMass === 0 && b.invMass === 0) return;
  // Broad phase: bounding circles.
  const dx = b.x - a.x, dy = b.y - a.y;
  if (dx * dx + dy * dy > (a.radius + b.radius) * (a.radius + b.radius)) return;
  // Wake a sleeping body when a fast one touches it; two sleeping bodies that
  // still overlap stay asleep (they are resting on each other).
  const aSleep = (a.sleep || 0) > 60, bSleep = (b.sleep || 0) > 60;
  if (aSleep && bSleep) {
    a.touched = true; b.touched = true;
    return;
  }
  if (aSleep || bSleep) {
    const fast = Math.max(Math.hypot(a.vx, a.vy), Math.hypot(b.vx, b.vy));
    if (fast > 80) {
      if (aSleep) a.sleep = 0;
      if (bSleep) b.sleep = 0;
    }
  }
  if (a.shape === 'circle' && b.shape === 'circle') collideCircleCircle(a, b, dt, events);
  else if (a.shape === 'circle') collideCircleBox(a, b, dt, events);
  else if (b.shape === 'circle') collideCircleBox(b, a, dt, events);
  else collideBoxBox(a, b, dt, events);
}

// A distance constraint between two bodies (rope link, pin). `rest` is the target distance.
export function makeConstraint(a, b, ax, ay, bx, by, rest) {
  return { a, b, ax, ay, bx, by, rest, broken: false };
}

export function solveConstraint(c) {
  if (c.broken) return;
  const pax = c.a.x + c.ax, pay = c.a.y + c.ay;
  const pbx = c.b.x + c.bx, pby = c.b.y + c.by;
  let dx = pbx - pax, dy = pby - pay;
  const dist = Math.hypot(dx, dy);
  if (dist < 0.001) return;
  const diff = (dist - c.rest) / dist;
  const w = c.a.invMass + c.b.invMass;
  if (w === 0) return;
  const ka = c.a.invMass / w, kb = c.b.invMass / w;
  c.a.x += dx * diff * ka; c.a.y += dy * diff * ka;
  c.b.x -= dx * diff * kb; c.b.y -= dy * diff * kb;
}

// Velocity level: remove the relative velocity of the two anchor points along the
// constraint. A zero-rest constraint is a pin, so both axes are removed — without
// this, gravity piles velocity into a pinned body every substep and it explodes.
export function solveConstraintVelocity(c) {
  if (c.broken) return;
  const pax = c.a.x + c.ax, pay = c.a.y + c.ay;
  const pbx = c.b.x + c.bx, pby = c.b.y + c.by;
  const axes = [];
  if (c.rest === 0) {
    axes.push({ x: 1, y: 0 }, { x: 0, y: 1 });
  } else {
    let dx = pbx - pax, dy = pby - pay;
    const dist = Math.hypot(dx, dy);
    if (dist < 0.001) return;
    axes.push({ x: dx / dist, y: dy / dist });
  }
  for (const axis of axes) {
    const va = pointVelocity(c.a, pax, pay);
    const vb = pointVelocity(c.b, pbx, pby);
    const rv = (vb.x - va.x) * axis.x + (vb.y - va.y) * axis.y;
    const rax = pax - c.a.x, ray = pay - c.a.y;
    const rbx = pbx - c.b.x, rby = pby - c.b.y;
    const raCn = rax * axis.y - ray * axis.x, rbCn = rbx * axis.y - rby * axis.x;
    const massSum = c.a.invMass + c.b.invMass + c.a.invInertia * raCn * raCn + c.b.invInertia * rbCn * rbCn;
    if (massSum === 0) continue;
    const j = (-rv / massSum) * 0.9;
    applyImpulse(c.a, -j * axis.x, -j * axis.y, pax, pay);
    applyImpulse(c.b, j * axis.x, j * axis.y, pbx, pby);
  }
}

export function stepPhysics(bodies, constraints, dt, gravity, events) {
  for (const b of bodies) {
    if (b.dead || b.invMass === 0) continue;
    // Asleep bodies are frozen: they settled long ago and gravity must not wake
    // them. A hit from a fast body wakes them again (see collide).
    if ((b.sleep || 0) > 60) {
      b.vx = 0; b.vy = 0; b.angVel = 0;
      continue;
    }
    b.vy += gravity * dt;
    b.vx *= 0.999; b.vy *= 0.999; b.angVel *= 0.995;
    b.x += b.vx * dt; b.y += b.vy * dt; b.angle += b.angVel * dt;
  }
  // Four contact passes per substep: a stack only stands when the impulse from
  // the bottom has repeated chances to reach the top in the same step.
  for (let iter = 0; iter < 4; iter++) {
    for (let i = 0; i < bodies.length; i++) {
      for (let j = i + 1; j < bodies.length; j++) {
        collide(bodies[i], bodies[j], dt, events);
      }
    }
  }
  for (let pass = 0; pass < 2; pass++) {
    for (const c of constraints) solveConstraint(c);
  }
  for (const c of constraints) solveConstraintVelocity(c);
  // Sleep bookkeeping: a body still for a quarter of a second freezes; a fast
  // body touching it wakes it. This is what keeps towers standing instead of
  // creeping apart, without slowing anything that is actually moving.
  for (const b of bodies) {
    if (b.dead || b.invMass === 0) continue;
    if (Math.hypot(b.vx, b.vy) < 10 && Math.abs(b.angVel) < 0.2) b.sleep = (b.sleep || 0) + 1;
    else b.sleep = 0;
    // A sleeping body with nothing touching it has lost its support: wake it
    // so it falls instead of floating in mid-air.
    if ((b.sleep || 0) > 60 && !b.touched) b.sleep = 0;
    b.touched = false;
  }
}

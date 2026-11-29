// Tumbleworks renderer: paints the world on a full-window canvas. DOM owns the
// toolbar and overlays; this file owns sky, ground, bodies, ropes and particles.
import { MATERIALS, WORLD } from './config.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  let width = 0, height = 0, scale = 1, ox = 0, oy = 0;

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    scale = Math.min(width / WORLD.width, height / WORLD.height);
    ox = (width - WORLD.width * scale) / 2;
    oy = (height - WORLD.height * scale) / 2;
  }
  resize();
  window.addEventListener('resize', resize);

  function toScreen(x, y) {
    return { x: ox + x * scale, y: oy + y * scale };
  }

  function drawSky() {
    const g = ctx.createLinearGradient(0, 0, 0, height);
    g.addColorStop(0, '#7ec8f2');
    g.addColorStop(0.55, '#bfe6f7');
    g.addColorStop(1, '#eef7e0');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, width, height);
    // Sun.
    ctx.fillStyle = '#fff3b0';
    ctx.beginPath();
    ctx.arc(width * 0.86, height * 0.12, 44, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,243,176,0.35)';
    ctx.beginPath();
    ctx.arc(width * 0.86, height * 0.12, 64, 0, Math.PI * 2);
    ctx.fill();
    // Clouds.
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    const clouds = [[0.12, 0.1, 90], [0.38, 0.18, 70], [0.62, 0.08, 110], [0.25, 0.3, 60]];
    for (const [cx, cy, r] of clouds) {
      ctx.beginPath();
      ctx.arc(width * cx, height * cy, r * 0.55, 0, Math.PI * 2);
      ctx.arc(width * cx + r * 0.5, height * cy + 8, r * 0.4, 0, Math.PI * 2);
      ctx.arc(width * cx - r * 0.5, height * cy + 10, r * 0.42, 0, Math.PI * 2);
      ctx.fill();
    }
    // Distant hills.
    ctx.fillStyle = '#9dc98f';
    ctx.beginPath();
    ctx.moveTo(0, height * 0.72);
    ctx.quadraticCurveTo(width * 0.25, height * 0.6, width * 0.5, height * 0.72);
    ctx.quadraticCurveTo(width * 0.75, height * 0.62, width, height * 0.72);
    ctx.lineTo(width, height);
    ctx.lineTo(0, height);
    ctx.fill();
  }

  function drawGround() {
    const gy = oy + WORLD.groundY * scale;
    ctx.fillStyle = '#6b4f2a';
    ctx.fillRect(ox, gy, 520 * scale, (WORLD.height - WORLD.groundY) * scale);
    ctx.fillRect(ox + 760 * scale, gy, 520 * scale, (WORLD.height - WORLD.groundY) * scale);
    ctx.fillStyle = '#69a84f';
    ctx.fillRect(ox, gy, 520 * scale, 10 * scale);
    ctx.fillRect(ox + 760 * scale, gy, 520 * scale, 10 * scale);
    // Gap warning stripes.
    ctx.fillStyle = '#e8c33c';
    for (let i = 0; i < 4; i++) {
      ctx.fillRect(ox + (520 + i * 60) * scale, gy, 30 * scale, 6 * scale);
    }
    // Water at the bottom of the gap.
    ctx.fillStyle = '#4aa8d8';
    ctx.fillRect(ox + 520 * scale, gy + 40 * scale, 240 * scale, 40 * scale);
  }

  function drawBasket() {
    const p = toScreen(1050, 600);
    const s = scale;
    ctx.strokeStyle = '#3d4a5c';
    ctx.lineWidth = 5 * s;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y + 6 * s);
    ctx.lineTo(p.x, p.y + 66 * s);
    ctx.lineTo(p.x + 110 * s, p.y + 66 * s);
    ctx.lineTo(p.x + 110 * s, p.y + 6 * s);
    ctx.stroke();
    ctx.fillStyle = '#ff8c42';
    ctx.font = `bold ${Math.round(20 * s)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('BASKET', p.x + 55 * s, p.y - 10 * s);
  }

  function drawBody(b) {
    if (b.invisible) return;
    const p = toScreen(b.x, b.y);
    const m = b.material;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(b.angle);
    if (b.shape === 'circle') {
      const r = b.radius * scale;
      const g = ctx.createRadialGradient(-r * 0.35, -r * 0.35, r * 0.1, 0, 0, r);
      g.addColorStop(0, m.light);
      g.addColorStop(1, m.dark);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = Math.max(2, 2.5 * scale);
      ctx.strokeStyle = m.dark;
      ctx.stroke();
      if (b.hue === 'wheel') {
        ctx.fillStyle = '#e8e4da';
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.45, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#5a6678';
        ctx.lineWidth = Math.max(2, 3 * scale);
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * Math.PI * 2;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(Math.cos(a) * r * 0.9, Math.sin(a) * r * 0.9);
          ctx.stroke();
        }
      } else if (b.hue === 'weight') {
        ctx.fillStyle = '#fff';
        ctx.font = `bold ${Math.round(r * 0.7)}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('100', 0, 0);
      } else {
        ctx.fillStyle = 'rgba(255,255,255,0.45)';
        ctx.beginPath();
        ctx.arc(-r * 0.35, -r * 0.4, r * 0.28, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      const w = b.hw * 2 * scale, h = b.hh * 2 * scale;
      ctx.fillStyle = m.color;
      ctx.fillRect(-w / 2, -h / 2, w, h);
      ctx.lineWidth = Math.max(2, 2 * scale);
      ctx.strokeStyle = m.dark;
      ctx.strokeRect(-w / 2, -h / 2, w, h);
      if (m === MATERIALS.wood) {
        ctx.strokeStyle = 'rgba(0,0,0,0.18)';
        ctx.lineWidth = Math.max(1, 1.5 * scale);
        ctx.beginPath();
        ctx.moveTo(-w / 2 + 4, 0);
        ctx.lineTo(w / 2 - 4, 0);
        ctx.moveTo(-w / 2 + 4, -h / 4);
        ctx.lineTo(w / 2 - 4, -h / 4);
        ctx.moveTo(-w / 2 + 4, h / 4);
        ctx.lineTo(w / 2 - 4, h / 4);
        ctx.stroke();
      } else if (m === MATERIALS.steel) {
        ctx.fillStyle = 'rgba(255,255,255,0.35)';
        ctx.beginPath();
        ctx.arc(-w / 2 + 6 * scale, -h / 2 + 6 * scale, 2.5 * scale, 0, Math.PI * 2);
        ctx.arc(w / 2 - 6 * scale, -h / 2 + 6 * scale, 2.5 * scale, 0, Math.PI * 2);
        ctx.arc(-w / 2 + 6 * scale, h / 2 - 6 * scale, 2.5 * scale, 0, Math.PI * 2);
        ctx.arc(w / 2 - 6 * scale, h / 2 - 6 * scale, 2.5 * scale, 0, Math.PI * 2);
        ctx.fill();
      } else if (m === MATERIALS.rubber) {
        ctx.fillStyle = 'rgba(255,255,255,0.4)';
        ctx.fillRect(-w / 2 + 3 * scale, -h / 2 + 3 * scale, w - 6 * scale, h * 0.28);
      }
    }
    ctx.restore();
  }

  function drawRopes(world) {
    ctx.strokeStyle = '#6b4f2a';
    ctx.lineWidth = Math.max(2, 3 * scale);
    for (const rope of world.ropes) {
      ctx.beginPath();
      for (let i = 0; i < rope.links.length; i++) {
        const p = toScreen(rope.links[i].x, rope.links[i].y);
        if (i === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      }
      ctx.stroke();
    }
  }

  function drawParticles(world) {
    for (const p of world.particles) {
      const s = toScreen(p.x, p.y);
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      const size = p.size * scale;
      if (p.spin !== undefined) {
        ctx.save();
        ctx.translate(s.x, s.y);
        ctx.rotate(p.life * p.spin);
        ctx.fillRect(-size / 2, -size / 2, size, size * 0.6);
        ctx.restore();
      } else {
        ctx.fillRect(s.x - size / 2, s.y - size / 2, size, size);
      }
    }
    ctx.globalAlpha = 1;
  }

  function drawGhost(ghost) {
    if (!ghost) return;
    ctx.save();
    ctx.globalAlpha = 0.9;
    ctx.strokeStyle = '#ffd23f';
    ctx.lineWidth = 5;
    ctx.setLineDash([12, 8]);
    if (ghost.kind === 'plank') {
      const a = toScreen(ghost.x0, ghost.y0), b = toScreen(ghost.x1, ghost.y1);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    } else if (ghost.kind === 'ball' || ghost.kind === 'wheel') {
      const p = toScreen(ghost.x, ghost.y);
      ctx.beginPath();
      ctx.arc(p.x, p.y, (ghost.r || 22) * scale, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (ghost.vx !== undefined && (Math.abs(ghost.vx) > 20 || Math.abs(ghost.vy) > 20)) {
      const p = toScreen(ghost.x, ghost.y);
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x + ghost.vx * scale * 0.25, p.y + ghost.vy * scale * 0.25);
      ctx.stroke();
    }
    ctx.restore();
  }

  function draw(world, view) {
    ctx.clearRect(0, 0, width, height);
    ctx.save();
    if (world.shake > 0.5) {
      ctx.translate((Math.random() - 0.5) * world.shake, (Math.random() - 0.5) * world.shake);
    }
    drawSky();
    drawGround();
    drawBasket();
    drawRopes(world);
    for (const b of world.bodies) drawBody(b);
    drawParticles(world);
    drawGhost(view.ghost);
    ctx.restore();
    return { width, height, scale, ox, oy };
  }

  return { draw, resize, toScreen, get viewport() { return { width, height, scale, ox, oy }; } };
}

// Convert a client (mouse) point to world coordinates using the last viewport.
export function clientToWorld(clientX, clientY, viewport) {
  return {
    x: (clientX - viewport.ox) / viewport.scale,
    y: (clientY - viewport.oy) / viewport.scale,
  };
}

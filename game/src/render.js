
import { DAY, PALETTE, TILE, VIEW, WOLF, WOLF_TYPES, WORLD } from './config.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';
export const SCREEN_WON = 'won';


const ZOOM = VIEW.zoom;

const VW = VIEW.width / ZOOM;
const VH = VIEW.height / ZOOM;


const TERRAIN_SCALE = ZOOM * 2;

const MAX_RENDER_SCALE = 2;


function hash(tx, ty, salt) {
  let h = (tx * 374761393 + ty * 668265263 + salt * 974634781) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}


function vnoise(x, y, salt) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = hash(xi, yi, salt);
  const b = hash(xi + 1, yi, salt);
  const c = hash(xi, yi + 1, salt);
  const d = hash(xi + 1, yi + 1, salt);
  return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function hexToRgb(hex) {
  const n = Number.parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

const P = {};
for (const key of Object.keys(PALETTE)) {
  if (typeof PALETTE[key] === 'string' && PALETTE[key].startsWith('#')) P[key] = hexToRgb(PALETTE[key]);
}

function mix(a, b, t) {
  const k = clamp(t, 0, 1);
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
}

function css(c, alpha) {
  const r = Math.round(c[0]);
  const g = Math.round(c[1]);
  const b = Math.round(c[2]);
  return alpha === undefined ? `rgb(${r},${g},${b})` : `rgba(${r},${g},${b},${alpha})`;
}


export function darknessAt(clock) {
  if (clock < DAY.dayEnd) return 0;
  if (clock < DAY.duskEnd) return ((clock - DAY.dayEnd) / (DAY.duskEnd - DAY.dayEnd)) * 0.55;
  if (clock < DAY.nightEnd) return 0.84;
  return (1 - (clock - DAY.nightEnd) / (DAY.length - DAY.nightEnd)) * 0.6;
}


function waterDepth(tiles) {
  const depth = [];
  const queue = [];
  for (let y = 0; y < WORLD.rows; y += 1) {
    depth[y] = [];
    for (let x = 0; x < WORLD.cols; x += 1) {
      if (tiles[y][x] === 0) depth[y][x] = 99;
      else {
        depth[y][x] = 0;
        queue.push([x, y]);
      }
    }
  }
  for (let i = 0; i < queue.length; i += 1) {
    const [x, y] = queue[i];
    const d = depth[y][x];
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= WORLD.cols || ny >= WORLD.rows) continue;
      if (depth[ny][nx] <= d + 1) continue;
      depth[ny][nx] = d + 1;
      queue.push([nx, ny]);
    }
  }
  return depth;
}


function sampleGrid(grid, x, y) {
  const fx = x / TILE - 0.5;
  const fy = y / TILE - 0.5;
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const tx = fx - x0;
  const ty = fy - y0;
  const at = (ix, iy) => grid[clamp(iy, 0, WORLD.rows - 1)][clamp(ix, 0, WORLD.cols - 1)];
  const top = at(x0, y0) * (1 - tx) + at(x0 + 1, y0) * tx;
  const bottom = at(x0, y0 + 1) * (1 - tx) + at(x0 + 1, y0 + 1) * tx;
  return top * (1 - ty) + bottom * ty;
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');

  
  let renderScale = 1;
  let ceiling = MAX_RENDER_SCALE;

  function applySize() {
    const w = Math.round(VIEW.width * renderScale);
    const h = Math.round(VIEW.height * renderScale);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
  }

  
  function autoScale() {
    const rect = canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const cssWidth = rect.width || VIEW.width;
    ceiling = clamp((cssWidth * dpr) / VIEW.width, 1, MAX_RENDER_SCALE);
    renderScale = ceiling;
    applySize();
  }

  function setScale(value, force) {
    if (force) ceiling = clamp(value, 1, 3);
    const next = clamp(value, 1, ceiling);
    if (Math.abs(next - renderScale) < 0.01) return;
    renderScale = next;
    applySize();
  }

  autoScale();

  
  function ipos(e, alpha) {
    const px = e.px ?? e.x;
    const py = e.py ?? e.y;
    const k = alpha === undefined ? 1 : alpha;
    return { x: px + (e.x - px) * k, y: py + (e.y - py) * k };
  }

  
  function makeGlowSprite(r, g, b) {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const gc = c.getContext('2d');
    const grad = gc.createRadialGradient(64, 64, 2, 64, 64, 64);
    grad.addColorStop(0, `rgba(${r},${g},${b},1)`);
    grad.addColorStop(0.45, `rgba(${r},${g},${b},0.45)`);
    grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
    gc.fillStyle = grad;
    gc.fillRect(0, 0, 128, 128);
    return c;
  }
  const glowFire = makeGlowSprite(255, 158, 62);
  const glowTorch = makeGlowSprite(255, 186, 96);

  
  const shadowSprite = (() => {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const gc = c.getContext('2d');
    const grad = gc.createRadialGradient(64, 64, 2, 64, 64, 64);
    grad.addColorStop(0, 'rgba(18, 14, 9, 0.58)');
    grad.addColorStop(0.5, 'rgba(18, 14, 9, 0.36)');
    grad.addColorStop(1, 'rgba(20, 16, 10, 0)');
    gc.fillStyle = grad;
    gc.fillRect(0, 0, 128, 128);
    return c;
  })();

  
  const SHADOW_DX = 2;
  const SHADOW_DY = 2;

  
  const lightCanvas = document.createElement('canvas');
  lightCanvas.width = VIEW.width;
  lightCanvas.height = VIEW.height;
  const lctx = lightCanvas.getContext('2d');

  
  function makeGradientSprite(w, h, paint) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    paint(c.getContext('2d'), w, h);
    return c;
  }

  

  
  const debug = { playerScreenX: 0, playerScreenY: 0, camX: 0, camY: 0, walkPhase: 0, walkAmp: 0 };

  
  const flags = { lighting: true, grade: true, shadows: true, particles: true };

  
  function cameraTarget(state, alpha) {
    const p = state.player;
    const ip = ipos(p, alpha);
    const maxX = WORLD.cols * TILE - VW;
    const maxY = WORLD.rows * TILE - VH;
    return {
      x: clamp(ip.x - VW / 2 + p.dirX * 34, 0, maxX),
      y: clamp(ip.y - VH / 2 + p.dirY * 24, 0, maxY),
    };
  }

  
  const camNow = { x: null, y: null, rt: -1 };

  function stepCamera(state, alpha, rt) {
    const t = cameraTarget(state, alpha);
    const dt = camNow.rt < 0 ? 0 : clamp(rt - camNow.rt, 0, 0.12);
    if (camNow.x === null || Math.abs(t.x - camNow.x) > 600 || Math.abs(t.y - camNow.y) > 600) {
      camNow.x = t.x;
      camNow.y = t.y;
    } else {
      const k = 1 - Math.exp(-dt / 0.085);
      const dx = (t.x - camNow.x) * k;
      const dy = (t.y - camNow.y) * k;
      camNow.x += dx > 6 ? 6 : dx < -6 ? -6 : dx;
      camNow.y += dy > 6 ? 6 : dy < -6 ? -6 : dy;
    }
    camNow.rt = rt;
  }

  
  function camera(state, alpha) {
    if (camNow.x === null) stepCamera(state, alpha ?? 1, -1);
    return { x: camNow.x, y: camNow.y, zoom: ZOOM };
  }


  
  function bakeTerrain(state) {
    const width = WORLD.cols * TILE;
    const height = WORLD.rows * TILE;
    const c = document.createElement('canvas');
    c.width = Math.ceil(width * TERRAIN_SCALE);
    c.height = Math.ceil(height * TERRAIN_SCALE);
    const g = c.getContext('2d');
    g.setTransform(TERRAIN_SCALE, 0, 0, TERRAIN_SCALE, 0, 0);
    const depth = waterDepth(state.tiles);

    const BASE = 3; // world pixels per colour sample
    const bw = Math.ceil(width / BASE);
    const bh = Math.ceil(height / BASE);
    const base = document.createElement('canvas');
    base.width = bw;
    base.height = bh;
    const bg = base.getContext('2d');
    const field = bg.createImageData(bw, bh);
    const px = field.data;

    for (let by = 0; by < bh; by += 1) {
      const y = by * BASE;
      for (let bx = 0; bx < bw; bx += 1) {
        const x = bx * BASE;
        const land = sampleGrid(state.tiles, x, y);
        const waterW = land < 1 ? 1 - land : 0;
        const sandW = land < 1 ? land : Math.max(0, 2 - land);
        const grassW = land > 1 ? land - 1 : 0;

        const huge = vnoise(x / 180, y / 180, 7);
        const broad = vnoise(x / 62, y / 62, 11);
        const fine = vnoise(x / 15, y / 15, 23);

        let col = [0, 0, 0];
        if (waterW > 0.002) {
          const d = sampleGrid(depth, x, y);
          const near = clamp(1 - Math.min(d, 6) / 5, 0, 1);
          const water = mix(P.waterDeep, P.waterShallow, clamp(near * 0.9 + (broad - 0.5) * 0.25, 0, 1));
          col = [col[0] + water[0] * waterW, col[1] + water[1] * waterW, col[2] + water[2] * waterW];
        }
        if (sandW > 0.002) {
          let sand = mix(P.sandDark, P.sand, 0.42 + (broad - 0.5) * 0.8 + (fine - 0.5) * 0.25);
          sand = mix(sand, P.sandWet, clamp(waterW * 1.4, 0, 0.75));
          col = [col[0] + sand[0] * sandW, col[1] + sand[1] * sandW, col[2] + sand[2] * sandW];
        }
        if (grassW > 0.002) {
          const t2 = clamp(0.45 + (huge - 0.5) * 0.26 + (broad - 0.5) * 0.95 + (fine - 0.5) * 0.22, 0, 1);
          let grass = mix(P.grassDark, P.grassLight, t2);
          if (huge > 0.63) grass = mix(grass, P.grassDry, clamp((huge - 0.63) * 2.2, 0, 0.55));
          // Dry lip where the meadow meets the beach.
          grass = mix(grass, P.grassDry, clamp(sandW * 1.6, 0, 0.45));
          col = [col[0] + grass[0] * grassW, col[1] + grass[1] * grassW, col[2] + grass[2] * grassW];
        }
        if (land > 0.4 && land < 0.74) {
          const fw = Math.sin(((land - 0.4) / 0.34) * Math.PI) * 0.52;
          col = mix(col, P.foam, clamp(fw * (0.55 + broad * 0.45), 0, 1));
        }
        const i = (by * bw + bx) * 4;
        px[i] = col[0];
        px[i + 1] = col[1];
        px[i + 2] = col[2];
        px[i + 3] = 255;
      }
    }
    bg.putImageData(field, 0, 0);
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    g.drawImage(base, 0, 0, bw, bh, 0, 0, width, height);

    for (let ty = 0; ty < WORLD.rows; ty += 1) {
      for (let tx = 0; tx < WORLD.cols; tx += 1) {
        if (state.tiles[ty][tx] !== 0 || depth[ty][tx] < 2) continue;
        for (let i = 0; i < 2; i += 1) {
          const r = hash(tx, ty, i + 5);
          if (r < 0.45) continue;
          const px = tx * TILE + 4 + hash(tx, ty, i + 61) * 20;
          const py = ty * TILE + 6 + hash(tx, ty, i + 91) * 20;
          g.strokeStyle = css(P.foam, 0.16 + r * 0.12);
          g.lineWidth = 1.6;
          g.beginPath();
          g.moveTo(px, py);
          g.quadraticCurveTo(px + 5, py - 3, px + 11, py);
          g.stroke();
        }
      }
    }

    for (let ty = 0; ty < WORLD.rows; ty += 1) {
      for (let tx = 0; tx < WORLD.cols; tx += 1) {
        const t = state.tiles[ty][tx];
        const px = tx * TILE;
        const py = ty * TILE;
        if (t === 1) {
          g.fillStyle = css(P.sandWet, 0.3);
          for (let i = 0; i < 5; i += 1) {
            g.fillRect(px + 2 + hash(tx, ty, i + 11) * 27, py + 2 + hash(tx, ty, i + 19) * 27, 2, 2);
          }
        } else if (t === 2) {
          for (let i = 0; i < 4; i += 1) {
            const bx = px + 3 + hash(tx, ty, i + 23) * 25;
            const by = py + 5 + hash(tx, ty, i + 29) * 24;
            const lean = (hash(tx, ty, i + 31) - 0.5) * 6;
            g.strokeStyle = css(i % 2 === 0 ? P.grassLight : P.grassDark, 0.55);
            g.lineWidth = 1.8;
            g.beginPath();
            g.moveTo(bx, by);
            g.quadraticCurveTo(bx + lean * 0.4, by - 4, bx + lean, by - 8);
            g.stroke();
          }
        }
      }
    }

    for (let ty = 0; ty < WORLD.rows; ty += 1) {
      for (let tx = 0; tx < WORLD.cols; tx += 1) {
        const t = state.tiles[ty][tx];
        const px = tx * TILE;
        const py = ty * TILE;
        const roll = hash(tx, ty, 71);
        if (t === 1 && roll < 0.3) {
          const sx = px + 6 + hash(tx, ty, 73) * 20;
          const sy = py + 6 + hash(tx, ty, 79) * 20;
          g.fillStyle = css(P.foam, 0.5);
          g.beginPath();
          g.ellipse(sx, sy, 2.7, 1.9, 0.6, 0, Math.PI * 2);
          g.fill();
        } else if (t === 1 && roll > 0.82) {
          const sx = px + 7 + hash(tx, ty, 83) * 18;
          const sy = py + 7 + hash(tx, ty, 89) * 18;
          g.fillStyle = css(P.rockLight, 0.55);
          g.beginPath();
          g.arc(sx, sy, 1.7, 0, Math.PI * 2);
          g.fill();
        } else if (t === 2 && roll < 0.16) {
          const sx = px + 5 + hash(tx, ty, 97) * 22;
          const sy = py + 5 + hash(tx, ty, 101) * 22;
          const bloom = [[255, 214, 232], [255, 246, 200], [214, 196, 255]][Math.floor(hash(tx, ty, 103) * 3)];
          g.fillStyle = css(bloom, 0.85);
          for (let i = 0; i < 4; i += 1) {
            const a = (i / 4) * Math.PI * 2;
            g.beginPath();
            g.arc(sx + Math.cos(a) * 1.7, sy + Math.sin(a) * 1.7, 1.3, 0, Math.PI * 2);
            g.fill();
          }
          g.fillStyle = css(P.grassLight, 0.8);
          g.beginPath();
          g.arc(sx, sy, 1.1, 0, Math.PI * 2);
          g.fill();
        }
      }
    }
    return c;
  }

  let terrain = null;
  let terrainFor = null;
  let terrainDepth = null;


  function drawTerrain(state, cam, rt) {
    if (terrainFor !== state.tiles) {
      terrain = bakeTerrain(state);
      terrainDepth = waterDepth(state.tiles);
      terrainFor = state.tiles;
    }
    ctx.drawImage(terrain, cam.x * TERRAIN_SCALE, cam.y * TERRAIN_SCALE, VW * TERRAIN_SCALE, VH * TERRAIN_SCALE, cam.x, cam.y, VW, VH);
    const x0 = Math.max(0, Math.floor(cam.x / TILE));
    const y0 = Math.max(0, Math.floor(cam.y / TILE));
    const x1 = Math.min(WORLD.cols - 1, Math.ceil((cam.x + VW) / TILE));
    const y1 = Math.min(WORLD.rows - 1, Math.ceil((cam.y + VH) / TILE));
    ctx.strokeStyle = 'rgba(190,235,245,0.20)';
    ctx.lineWidth = 1.8;
    for (let ty = y0; ty <= y1; ty += 1) {
      for (let tx = x0; tx <= x1; tx += 1) {
        if (state.tiles[ty][tx] !== 0) continue;
        const px = tx * TILE;
        const py = ty * TILE;
        const wob = Math.sin(rt * 1.5 + (tx + ty) * 0.8) * 3;
        ctx.beginPath();
        ctx.moveTo(px + 5, py + 13 + wob);
        ctx.quadraticCurveTo(px + 16, py + 9 + wob, px + 27, py + 13 + wob);
        ctx.stroke();
        // make the sea look wet instead of painted.
        if (hash(tx, ty, 17) > 0.66) {
          const tw = 0.5 + 0.5 * Math.sin(rt * 2.3 + tx * 1.9 + ty * 2.7);
          ctx.fillStyle = `rgba(226,246,255,${(0.1 + tw * 0.3).toFixed(3)})`;
          ctx.fillRect(px + 6 + hash(tx, ty, 19) * 18, py + 6 + hash(tx, ty, 21) * 18, 2.2, 2.2);
        }
        // and back, so the coast breathes instead of sitting still.
        if (terrainDepth[ty][tx] !== 1) continue;
        for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
          const nx = tx + dx;
          const ny = ty + dy;
          if (nx < 0 || ny < 0 || nx >= WORLD.cols || ny >= WORLD.rows) continue;
          if (state.tiles[ny][nx] === 0) continue;
          const run = 0.5 + 0.5 * Math.sin(rt * 1.7);
          const reach = 1 + run * 2.2;
          ctx.strokeStyle = `rgba(232,249,255,${(0.05 + run * 0.13).toFixed(3)})`;
          ctx.lineWidth = 3;
          ctx.beginPath();
          if (dx !== 0) {
            const ex = dx > 0 ? px + TILE - reach : px + reach;
            ctx.moveTo(ex, py + 4);
            ctx.lineTo(ex, py + TILE - 4);
          } else {
            const ey = dy > 0 ? py + TILE - reach : py + reach;
            ctx.moveTo(px + 4, ey);
            ctx.lineTo(px + TILE - 4, ey);
          }
          ctx.stroke();
        }
      }
    }
    // Flowers sit on the ground, so they are part of this pass.
    for (const f of state.flowers) {
      if (f.x < cam.x - 8 || f.y < cam.y - 8 || f.x > cam.x + VW + 8 || f.y > cam.y + VH + 8) continue;
      ctx.fillStyle = f.color;
      ctx.beginPath();
      ctx.arc(f.x, f.y, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f7e08a';
      ctx.beginPath();
      ctx.arc(f.x, f.y, 1.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  
  function shadowAt(x, y, rx, ry) {
    if (!flags.shadows) return;
    ctx.drawImage(shadowSprite, x - rx + SHADOW_DX, y - ry + SHADOW_DY, rx * 2, ry * 2);
  }

  
  function aoAt(x, y, rx, ry) {
    if (!flags.shadows) return;
    ctx.globalAlpha = 0.5;
    ctx.drawImage(shadowSprite, x - rx, y - ry + 1, rx * 2, ry * 2);
    ctx.globalAlpha = 1;
  }

  function drawTree(r, rt) {
    const health = 0.55 + 0.45 * (r.hits / r.maxHits);
    const s = 0.92 + hash(r.tx, r.ty, 3) * 0.26;
    const sway = Math.sin(rt * 1.3 + r.wobble) * 0.6;
    shadowAt(0, 6, 12 * s, 4);
    aoAt(0, 7, 16 * s, 8);
    ctx.save();
    ctx.scale(s, s);
    ctx.rotate(sway * 0.02);
    // Trunk.
    ctx.fillStyle = css(P.treeTrunk);
    ctx.beginPath();
    ctx.moveTo(-5, 7);
    ctx.lineTo(-3.5, -12);
    ctx.lineTo(3.5, -12);
    ctx.lineTo(5, 7);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = css(P.treeTrunkDark, 0.8);
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(1.5, 6);
    ctx.lineTo(2.5, -11);
    ctx.stroke();
    const species = hash(r.tx, r.ty, 29);
    if (r.palm) palmCanopy(health);
    else if (species < 0.36) roundCanopy(health);
    else if (species < 0.7) pineCanopy(health);
    else wideCanopy(health);
    ctx.restore();
  }

  function palmCanopy(health) {
    ctx.fillStyle = css(P.treeTrunk);
    ctx.beginPath();
    ctx.moveTo(-4.5, 8);
    ctx.quadraticCurveTo(-3, -12, 2, -30);
    ctx.lineTo(6, -30);
    ctx.quadraticCurveTo(2, -10, 5, 8);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = css(P.treeTrunkDark, 0.7);
    ctx.lineWidth = 1.2;
    for (const yy of [-6, -14, -22]) {
      ctx.beginPath();
      ctx.moveTo(-3, yy);
      ctx.lineTo(3.5, yy - 1);
      ctx.stroke();
    }
    ctx.strokeStyle = css(P.treeLeaf);
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    for (const [cx, cy, ex, ey] of [[-14, -38, -25, -24], [-5, -43, -11, -27], [5, -44, 11, -29], [14, -40, 24, -25], [19, -36, 29, -21]]) {
      ctx.beginPath();
      ctx.moveTo(4, -30);
      ctx.quadraticCurveTo(cx, cy, ex, ey);
      ctx.stroke();
    }
    ctx.fillStyle = '#8a6d3b';
    ctx.beginPath();
    ctx.arc(1, -28, 2.4, 0, Math.PI * 2);
    ctx.arc(6, -27, 2.2, 0, Math.PI * 2);
    ctx.fill();
  }

  function roundCanopy(health) {
    const R = 15 * health;
    ctx.fillStyle = '#24512f';
    ctx.beginPath();
    ctx.arc(-1, -14, R * 0.99, 0, Math.PI * 2);
    ctx.arc(-9, -21, R * 0.66, 0, Math.PI * 2);
    ctx.arc(8, -19, R * 0.74, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = css(P.treeLeaf);
    ctx.beginPath();
    ctx.arc(-1, -14, R * 0.95, 0, Math.PI * 2);
    ctx.arc(-9, -21, R * 0.62, 0, Math.PI * 2);
    ctx.arc(8, -19, R * 0.7, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = css(P.treeLeafMid);
    ctx.beginPath();
    ctx.arc(0, -20, R * 0.86, 0, Math.PI * 2);
    ctx.arc(-7, -26, R * 0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = css(P.treeLeafLight, 0.95);
    ctx.beginPath();
    ctx.arc(4, -26, R * 0.5, 0, Math.PI * 2);
    ctx.arc(-4, -30, R * 0.3, 0, Math.PI * 2);
    ctx.fill();
    // A couple of leaf clumps catching the light on the sun side.
    ctx.fillStyle = css(P.treeLeafLight, 0.55);
    ctx.beginPath();
    ctx.arc(-11, -25, R * 0.16, 0, Math.PI * 2);
    ctx.arc(1, -31, R * 0.13, 0, Math.PI * 2);
    ctx.arc(9, -22, R * 0.11, 0, Math.PI * 2);
    ctx.fill();
  }

  function pineCanopy(health) {
    const h = 34 * health;
    const tiers = [
      { y: -10, w: 15, t: h * 0.5 },
      { y: -20, w: 12, t: h * 0.42 },
      { y: -29, w: 8.5, t: h * 0.34 },
    ];
    for (const tier of tiers) {
      ctx.fillStyle = '#1f4a2c';
      ctx.beginPath();
      ctx.moveTo(-tier.w - 1, tier.y);
      ctx.lineTo(0, tier.y - tier.t - 2);
      ctx.lineTo(tier.w + 1, tier.y);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = css(P.treeLeaf);
      ctx.beginPath();
      ctx.moveTo(-tier.w, tier.y);
      ctx.lineTo(0, tier.y - tier.t);
      ctx.lineTo(tier.w, tier.y);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = css(P.treeLeafMid, 0.9);
      ctx.beginPath();
      ctx.moveTo(-tier.w * 0.55, tier.y - tier.t * 0.25);
      ctx.lineTo(0, tier.y - tier.t);
      ctx.lineTo(tier.w * 0.15, tier.y - tier.t * 0.3);
      ctx.closePath();
      ctx.fill();
    }
  }

  function wideCanopy(health) {
    const R = 15 * health;
    ctx.fillStyle = '#24512f';
    ctx.beginPath();
    ctx.ellipse(0, -15, R * 1.32, R * 0.78, 0, 0, Math.PI * 2);
    ctx.ellipse(-9, -20, R * 0.62, R * 0.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = css(P.treeLeaf);
    ctx.beginPath();
    ctx.ellipse(0, -15, R * 1.26, R * 0.73, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = css(P.treeLeafMid);
    ctx.beginPath();
    ctx.ellipse(-2, -18, R * 1.05, R * 0.55, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = css(P.treeLeafLight, 0.9);
    ctx.beginPath();
    ctx.ellipse(4, -21, R * 0.62, R * 0.3, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawRock(r) {
    shadowAt(0, 5, 12, 3.5);
    const s = 0.86 + hash(r.tx, r.ty, 7) * 0.3;
    ctx.save();
    ctx.scale(s, s);
    ctx.fillStyle = css(P.rockDark);
    ctx.beginPath();
    ctx.moveTo(-14, 6);
    ctx.lineTo(-10, -8);
    ctx.lineTo(-1, -14);
    ctx.lineTo(9, -11);
    ctx.lineTo(14, -1);
    ctx.lineTo(11, 6);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = css(P.rock);
    ctx.beginPath();
    ctx.moveTo(-10, -7);
    ctx.lineTo(-2, -12);
    ctx.lineTo(8, -9);
    ctx.lineTo(5, -1);
    ctx.lineTo(-6, 2);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = css(P.rockLight, 0.9);
    ctx.beginPath();
    ctx.moveTo(-8, -7);
    ctx.lineTo(-2, -11);
    ctx.lineTo(0, -6);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = css(P.rockDark, 0.9);
    ctx.lineWidth = 1.3;
    if (r.hits < r.maxHits) {
      ctx.beginPath();
      ctx.moveTo(-3, -10);
      ctx.lineTo(0, -3);
      ctx.lineTo(-2, 5);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawBush(r) {
    shadowAt(0, 6, 12, 4.5);
    ctx.fillStyle = css(P.treeLeaf);
    ctx.beginPath();
    ctx.arc(-6, 0, 8.5, 0, Math.PI * 2);
    ctx.arc(6, -2, 9.5, 0, Math.PI * 2);
    ctx.arc(0, -7, 8.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = css(P.treeLeafMid, 0.85);
    ctx.beginPath();
    ctx.arc(3, -6, 5.5, 0, Math.PI * 2);
    ctx.fill();
    const berries = clamp(r.hits * 2, 0, 5);
    const spots = [[-8, -2], [6, -6], [0, 2], [-2, -9], [9, 1]];
    ctx.fillStyle = css(P.berry);
    for (let i = 0; i < berries; i += 1) {
      ctx.beginPath();
      ctx.arc(spots[i][0], spots[i][1], 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawTuft(r) {
    ctx.strokeStyle = '#d3dc7a';
    ctx.lineWidth = 1.9;
    ctx.beginPath();
    for (let i = -2; i <= 2; i += 1) {
      ctx.moveTo(i * 3.6, 6);
      ctx.quadraticCurveTo(i * 4.6, -4, i * 6.6, -11 - Math.abs(i));
    }
    ctx.stroke();
    if (r.hits > 0) {
      ctx.fillStyle = '#b9c45f';
      ctx.beginPath();
      ctx.arc(0, -9, 1.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawResource(state, cam, r, rt) {
    if (r.x < cam.x - 60 || r.y < cam.y - 60 || r.x > cam.x + VW + 60 || r.y > cam.y + VH + 60) return;
    const beingGathered = state.player.gather === r;
    const wob = beingGathered ? Math.sin(rt * 22 + r.wobble) * 2 * state.player.gatherProgress : 0;
    ctx.save();
    ctx.translate(r.x + wob, r.y);
    if (r.kind === 'tree') drawTree(r, rt);
    else if (r.kind === 'rock') drawRock(r);
    else if (r.kind === 'bush') drawBush(r);
    else drawTuft(r);
    ctx.restore();
    if (r.kind === 'tree') {
      const ty = Math.floor(r.y / TILE);
      const tx = Math.floor(r.x / TILE);
      let waterAt = 0;
      for (let d = 1; d <= 4; d += 1) {
        const row = ty + d;
        if (row >= WORLD.rows) break;
        if (state.tiles[row][tx] === 0) {
          waterAt = d;
          break;
        }
      }
      if (waterAt > 0) {
        const R = 13 * (0.55 + 0.45 * (r.hits / r.maxHits));
        const wy = r.y + waterAt * TILE + Math.sin(rt * 1.8 + r.wobble) * 1.6;
        ctx.globalAlpha = 0.17;
        ctx.fillStyle = '#10323f';
        ctx.beginPath();
        ctx.ellipse(r.x, wy, R * 0.95, R * 0.4, 0, 0, Math.PI * 2);
        ctx.ellipse(r.x - R * 0.55, wy - 3, R * 0.5, R * 0.24, 0, 0, Math.PI * 2);
        ctx.ellipse(r.x + R * 0.5, wy - 1, R * 0.42, R * 0.2, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
    }
    if (beingGathered && state.player.gatherProgress > 0) {
      ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(r.x, r.y - 30, 11, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * state.player.gatherProgress);
      ctx.stroke();
    }
  }

  
  function drawGatherTarget(state, rt) {
    const t = state.gatherTarget;
    if (!t || t.hits <= 0) return;
    const pulse = 0.45 + Math.sin(rt * 4) * 0.2;
    ctx.save();
    ctx.strokeStyle = `rgba(255, 236, 170, ${pulse.toFixed(2)})`;
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    ctx.arc(t.x, t.y + 4, 20, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }


  function drawCampfireFlame(rt) {
    const flick = Math.sin(rt * 13) * 2 + Math.sin(rt * 29 + 1.7) * 1.2;
    ctx.fillStyle = css(P.ember);
    ctx.beginPath();
    ctx.moveTo(-8, 1);
    ctx.quadraticCurveTo(-6, -13 - flick, 0, -21 - flick);
    ctx.quadraticCurveTo(6, -13 - flick, 8, 1);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = css(P.flame);
    ctx.beginPath();
    ctx.moveTo(-5, 1);
    ctx.quadraticCurveTo(-3, -9 - flick * 0.6, 0, -14 - flick * 0.6);
    ctx.quadraticCurveTo(3, -9 - flick * 0.6, 5, 1);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = css(P.flameHot);
    ctx.beginPath();
    ctx.ellipse(0, -3 - flick * 0.3, 2.6, 4.4, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawCampfire(s, rt) {
    shadowAt(0, 5, 16, 4.5);
    // Scorched earth and a ring of stones.
    ctx.fillStyle = 'rgba(60,44,30,0.35)';
    ctx.beginPath();
    ctx.ellipse(0, 4, 17, 8, 0, 0, Math.PI * 2);
    ctx.fill();
    for (let i = 0; i < 8; i += 1) {
      const a = (i / 8) * Math.PI * 2 + 0.2;
      const sx = Math.cos(a) * 16;
      const sy = Math.sin(a) * 10 + 2;
      ctx.fillStyle = css(P.rockDark);
      ctx.beginPath();
      ctx.ellipse(sx, sy, 4.6, 3.6, a * 0.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = css(P.rock, 0.9);
      ctx.beginPath();
      ctx.ellipse(sx - 0.6, sy - 1, 3.2, 2.4, a * 0.4, 0, Math.PI * 2);
      ctx.fill();
    }
    // Logs.
    ctx.strokeStyle = css(P.treeTrunkDark);
    ctx.lineWidth = 4.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-9, 4);
    ctx.lineTo(9, -1);
    ctx.moveTo(9, 4);
    ctx.lineTo(-9, -1);
    ctx.stroke();
    ctx.strokeStyle = css(P.treeTrunk, 0.85);
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-8, 2.4);
    ctx.lineTo(6, -1.4);
    ctx.stroke();
    if (s.lit) drawCampfireFlame(rt);
    else {
      ctx.fillStyle = 'rgba(30,24,18,0.55)';
      ctx.font = 'bold 11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('out — feed wood (R)', 0, -22);
    }
  }

  function drawShelter(rt) {
    shadowAt(0, 12, 28, 8);
    aoAt(0, 14, 34, 12);
    // Back canvas.
    ctx.fillStyle = '#6d4f2f';
    ctx.beginPath();
    ctx.moveTo(-27, 12);
    ctx.lineTo(0, -27);
    ctx.lineTo(27, 12);
    ctx.closePath();
    ctx.fill();
    // Lit face.
    ctx.fillStyle = '#a77f4c';
    ctx.beginPath();
    ctx.moveTo(-27, 12);
    ctx.lineTo(0, -27);
    ctx.lineTo(-1, 12);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#c39a5f';
    ctx.beginPath();
    ctx.moveTo(0, -27);
    ctx.lineTo(27, 12);
    ctx.lineTo(6, 12);
    ctx.closePath();
    ctx.fill();
    // Door.
    ctx.fillStyle = '#241a12';
    ctx.beginPath();
    ctx.moveTo(-9, 12);
    ctx.lineTo(0, -12);
    ctx.lineTo(9, 12);
    ctx.closePath();
    ctx.fill();
    // Poles and lashing.
    ctx.strokeStyle = css(P.treeTrunkDark);
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(-27, 13);
    ctx.lineTo(2, -31);
    ctx.moveTo(27, 13);
    ctx.lineTo(-2, -31);
    ctx.stroke();
    ctx.strokeStyle = '#d8c48f';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-5, -25);
    ctx.lineTo(5, -25);
    ctx.stroke();
    ctx.fillStyle = '#8f6b46';
    ctx.beginPath();
    ctx.moveTo(9, 8);
    ctx.quadraticCurveTo(13, -4, 19, 5);
    ctx.quadraticCurveTo(17, 12, 9, 8);
    ctx.fill();
    ctx.fillStyle = '#e6d3ab';
    ctx.beginPath();
    ctx.moveTo(10, 7);
    ctx.quadraticCurveTo(13, 0, 18, 6);
    ctx.quadraticCurveTo(14, 8, 10, 7);
    ctx.fill();
    ctx.strokeStyle = '#5b3a1e';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(9, 6);
    ctx.lineTo(18, 3);
    ctx.stroke();
    ctx.strokeStyle = css(P.treeTrunkDark);
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(-19, 12);
    ctx.lineTo(-17, -12);
    ctx.stroke();
    const fl = Math.sin(rt * 12) * 1.2 + Math.sin(rt * 23) * 0.6;
    ctx.fillStyle = css(P.ember);
    ctx.beginPath();
    ctx.ellipse(-17, -17 - fl * 0.3, 3.4, 6 + fl * 0.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = css(P.flameHot);
    ctx.beginPath();
    ctx.ellipse(-17, -16, 1.7, 3, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  
  function drawCloudShadows(state, cam, rt) {
    if (state.phase === 'night') return;
    const drift = rt * 26;
    for (let i = 0; i < 3; i += 1) {
      const span = 2400;
      const wx = ((i * 780 + drift) % span) - 400;
      const wy = 300 + i * 330 + Math.sin(rt * 0.06 + i) * 50;
      const r = 260 + i * 30;
      if (wx + r < cam.x || wy + r < cam.y || wx - r > cam.x + VW || wy - r > cam.y + VH) continue;
      ctx.globalAlpha = 0.12;
      ctx.drawImage(shadowSprite, wx - r, wy - r * 0.55, r * 2, r * 1.1);
      ctx.globalAlpha = 1;
    }
  }

  function drawStructures(state, cam, rt) {
    for (const s of state.structures) {
      if (s.x < cam.x - 90 || s.y < cam.y - 90 || s.x > cam.x + VW + 90 || s.y > cam.y + VH + 90) continue;
      ctx.save();
      ctx.translate(s.x, s.y);
      if (s.kind === 'campfire') drawCampfire(s, rt);
      else if (s.kind === 'shelter') drawShelter(rt);
      ctx.restore();
    }
  }


  function drawWolf(state, cam, w, alpha, rt) {
    const ip = ipos(w, alpha);
    if (ip.x < cam.x - 70 || ip.y < cam.y - 70 || ip.x > cam.x + VW + 70 || ip.y > cam.y + VH + 70) return;
    const px = ip.x;
    const py = ip.y;
    const t = WOLF_TYPES[w.type] || WOLF_TYPES.normal;
    const facing = state.player.x >= w.x ? 1 : -1;
    const gait = rt * 9 + ip.x * 0.05;
    const bob = Math.sin(gait * 2) * 1.1;
    const swingA = Math.sin(gait) * 3.4;
    const swingB = Math.sin(gait + Math.PI) * 3.4;
    const tailLag = Math.sin(gait - 1.1) * 3.2;
    shadowAt(px, py + 7, 17 * t.scale, 5 * t.scale);
    ctx.save();
    ctx.translate(px, py);
    ctx.scale(t.scale, t.scale);
    // Tail: two segments so it curls instead of pointing.
    ctx.strokeStyle = t.tail;
    ctx.lineWidth = 4.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-13 * facing, -2 + bob * 0.6);
    ctx.quadraticCurveTo(-20 * facing, -6 + tailLag, -24 * facing, 0 + tailLag);
    ctx.stroke();
    ctx.lineWidth = 3.4;
    ctx.beginPath();
    ctx.moveTo(-24 * facing, 0 + tailLag);
    ctx.lineTo(-29 * facing, -3 + tailLag * 1.3);
    ctx.stroke();
    ctx.lineWidth = 3.2;
    const legs = [
      [-10, swingB, 1],
      [-4, swingA, 1],
      [4, swingB, 1],
      [10, swingA, 1],
    ];
    for (const [lx, sw] of legs) {
      const hx = lx * facing;
      ctx.beginPath();
      ctx.moveTo(hx, 3 + bob * 0.5);
      ctx.quadraticCurveTo(hx + sw * 0.5, 8 + bob * 0.3, hx + sw * 0.8, 11);
      ctx.stroke();
    }
    // Body rides the bob.
    ctx.fillStyle = t.body;
    ctx.beginPath();
    ctx.ellipse(0, -1 + bob, 16, 8.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = t.belly;
    ctx.beginPath();
    ctx.ellipse(2 * facing, -4 + bob, 12, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    const headY = -7 + bob * 0.7;
    ctx.fillStyle = t.head;
    ctx.beginPath();
    ctx.arc(14 * facing, headY, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(10 * facing, headY - 6);
    ctx.lineTo(12 * facing, headY - 13);
    ctx.lineTo(16 * facing, headY - 6);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(17 * facing, headY - 6);
    ctx.lineTo(19 * facing, headY - 12);
    ctx.lineTo(22 * facing, headY - 5);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#3a3f4c';
    ctx.beginPath();
    ctx.ellipse(21 * facing, -4, 4.6, 3.4, 0, 0, Math.PI * 2);
    ctx.fill();
    const lit = state.phase === 'night' || state.phase === 'dusk';
    const eyeColor = w.type === 'alpha' ? '#ff5a3c' : '#ffd23e';
    ctx.fillStyle = lit ? eyeColor : '#171a21';
    ctx.beginPath();
    ctx.arc(15 * facing, headY - 2, 1.9, 0, Math.PI * 2);
    ctx.arc(11 * facing, headY - 2, 1.9, 0, Math.PI * 2);
    ctx.fill();
    if (lit) {
      ctx.fillStyle = w.type === 'alpha' ? 'rgba(255,90,60,0.28)' : 'rgba(255,210,62,0.28)';
      ctx.beginPath();
      ctx.arc(15 * facing, headY - 2, 4, 0, Math.PI * 2);
      ctx.arc(11 * facing, headY - 2, 4, 0, Math.PI * 2);
      ctx.fill();
    }
    // Health bar when hurt.
    const maxHp = w.maxHp || WOLF.hp;
    if (w.hp < maxHp) {
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fillRect(-15, -28, 30, 4.5);
      ctx.fillStyle = '#e5534b';
      ctx.fillRect(-14, -27, 28 * Math.max(0, w.hp / maxHp), 2.5);
    }
    // A critical hit flashes the whole animal gold for a beat.
    if (w.flashT > 0) {
      ctx.globalAlpha = Math.min(0.75, w.flashT * 6);
      ctx.fillStyle = '#ffd23e';
      ctx.beginPath();
      ctx.ellipse(0, -2 + bob, 17, 10, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    ctx.restore();
  }

  
  function drawAnimals(state, cam, alpha, rt) {
    for (const a of state.animals) {
      const ip = ipos(a, alpha);
      if (ip.x < cam.x - 60 || ip.y < cam.y - 60 || ip.x > cam.x + VW + 60 || ip.y > cam.y + VH + 60) continue;
      const dir = a.dir || 1;
      const bob = Math.abs(Math.sin(a.phase)) * (a.moving ? 2.2 : 0.6);
      shadowAt(ip.x, ip.y + 3, a.kind === 'deer' ? 13 : 8, a.kind === 'deer' ? 4 : 2.6);
      ctx.save();
      ctx.translate(ip.x, ip.y - bob);
      if (a.kind === 'rabbit') {
        // Leaping body, long ears folded back while running.
        ctx.fillStyle = '#b8a08a';
        ctx.beginPath();
        ctx.ellipse(0, -5, 7.2, 5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#efe4d2';
        ctx.beginPath();
        ctx.ellipse(-1, -3.4, 4.6, 2.6, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#b8a08a';
        ctx.beginPath();
        ctx.arc(6 * dir, -9, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#d9c8b4';
        ctx.beginPath();
        ctx.ellipse(5 * dir, -13.5, 1.7, 4.2, dir * 0.35, 0, Math.PI * 2);
        ctx.ellipse(7.4 * dir, -13, 1.5, 3.8, dir * 0.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#efe4d2';
        ctx.beginPath();
        ctx.arc(-7 * dir, -6, 2.6, 0, Math.PI * 2);
        ctx.fill();
        const tuck = a.moving ? Math.abs(Math.sin(a.phase)) * 1.6 : 0;
        ctx.fillStyle = '#d9c8b4';
        ctx.beginPath();
        ctx.ellipse(-4.5, 1 - tuck, 4.4, 2.2, 0, 0, Math.PI * 2);
        ctx.ellipse(4.5, 1 - tuck, 4.4, 2.2, 0, 0, Math.PI * 2);
        ctx.ellipse(6.5 * dir, 0.4 - tuck * 0.5, 2.4, 1.6, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#1c1f26';
        ctx.beginPath();
        ctx.arc(7.4 * dir, -10, 1, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Deer: legs, body, neck, head and a small rack.
        const swing = Math.sin(a.phase) * 3.2;
        ctx.strokeStyle = '#5a4632';
        ctx.lineWidth = 3;
        ctx.lineCap = 'round';
        for (const [lx, phase] of [[-8, 1], [-5, -1], [5, 1], [8, -1]]) {
          const fx = lx + phase * swing * 0.7;
          ctx.beginPath();
          ctx.moveTo(lx, -8);
          ctx.lineTo(fx, 2);
          ctx.stroke();
          ctx.fillStyle = '#2e2118';
          ctx.beginPath();
          ctx.arc(fx, 2.4, 1.8, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = '#8a6a45';
        ctx.beginPath();
        ctx.ellipse(0, -13, 12, 6.4, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#a4814f';
        ctx.beginPath();
        ctx.ellipse(-1, -15, 9, 3.4, 0, 0, Math.PI * 2);
        ctx.fill();
        // Neck and head.
        ctx.strokeStyle = '#8a6a45';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(8 * dir, -15);
        ctx.lineTo(12 * dir, -23);
        ctx.stroke();
        ctx.fillStyle = '#9c7a4d';
        ctx.beginPath();
        ctx.ellipse(13 * dir, -24, 4.6, 3, dir * 0.4, 0, Math.PI * 2);
        ctx.fill();
        // Antlers.
        ctx.strokeStyle = '#d8c39a';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(12 * dir, -26);
        ctx.lineTo(10 * dir, -31);
        ctx.moveTo(11 * dir, -28);
        ctx.lineTo(14 * dir, -30);
        ctx.moveTo(14 * dir, -26);
        ctx.lineTo(16 * dir, -31);
        ctx.stroke();
        ctx.fillStyle = '#1c1f26';
        ctx.beginPath();
        ctx.arc(15 * dir, -24, 0.9, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }


  function drawPlayer(state, cam, alpha, rt) {
    const p = state.player;
    const ip = ipos(p, alpha);
    if (ip.x < cam.x - 50 || ip.y < cam.y - 50 || ip.x > cam.x + VW + 50 || ip.y > cam.y + VH + 50) return;
    debug.playerScreenX = (ip.x - cam.x) * ZOOM;
    debug.playerScreenY = (ip.y - cam.y) * ZOOM;
    if (p.invuln > 0 && Math.floor(rt * 12) % 2 === 0) return; // blink while hurt
    const phase = (p.pwalkPhase ?? p.walkPhase ?? 0) + ((p.walkPhase ?? 0) - (p.pwalkPhase ?? p.walkPhase ?? 0)) * (alpha ?? 1);
    const amp = (p.pwalkAmp ?? p.walkAmp ?? 0) + ((p.walkAmp ?? 0) - (p.pwalkAmp ?? p.walkAmp ?? 0)) * (alpha ?? 1);
    const bodyBob = -Math.cos(phase * 2) * 1.7 * amp;
    debug.walkPhase = phase;
    debug.walkAmp = amp;
    shadowAt(ip.x, ip.y + 12, 12, 4.6);
    ctx.save();
    ctx.translate(ip.x, ip.y);
    // Legs: a scissor swing around the hip, opposite phase.
    ctx.strokeStyle = '#3d2b1f';
    ctx.lineWidth = 5.4;
    ctx.lineCap = 'round';
    const legLen = 11;
    for (const [hipX, legPhase] of [[-4.5, phase], [4.5, phase + Math.PI]]) {
      const a = Math.sin(legPhase) * 0.5 * amp;
      ctx.beginPath();
      ctx.moveTo(hipX, 1);
      ctx.lineTo(hipX + Math.sin(a) * legLen, 1 + Math.cos(a) * legLen);
      ctx.stroke();
    }
    ctx.save();
    ctx.translate(0, bodyBob);
    ctx.fillStyle = '#2a9d8f';
    ctx.strokeStyle = css(P.outline, 0.75);
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-9.5, 8);
    ctx.quadraticCurveTo(-11.5, -7, 0, -9.5);
    ctx.quadraticCurveTo(11.5, -7, 9.5, 8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Sash and shoulder strap.
    ctx.fillStyle = '#e9c46a';
    ctx.fillRect(-9.5, 1.5, 19, 3);
    ctx.strokeStyle = '#6b4a2f';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(-7, -7);
    ctx.lineTo(6, 4);
    ctx.stroke();
    // Arm and whatever it is holding.
    const swing = p.swing > 0 ? Math.sin(((0.3 - p.swing) / 0.3) * Math.PI) * 0.95 : 0;
    const handX = 6 + p.dirX * 9 + swing * 7;
    const handY = -4 + p.dirY * 7 - swing * 9;
    ctx.strokeStyle = '#e8b88a';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(6.5, -4);
    ctx.lineTo(handX, handY);
    ctx.stroke();
    const toolX = 8 + p.dirX * 24 + swing * 10;
    const toolY = -4 + p.dirY * 20 - swing * 12;
    if ((p.swingKind === 'axe' || (p.swingKind === 'chop' && p.hasAxe)) && p.hasAxe) {
      ctx.strokeStyle = '#6b4a2f';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(6, -4);
      ctx.lineTo(toolX, toolY);
      ctx.stroke();
      ctx.fillStyle = '#9aa5b1';
      ctx.beginPath();
      ctx.moveTo(toolX, toolY);
      ctx.lineTo(toolX + 8, toolY - 6);
      ctx.lineTo(toolX + 8, toolY + 1);
      ctx.lineTo(toolX, toolY + 3);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#cfd6dd';
      ctx.beginPath();
      ctx.moveTo(toolX + 8, toolY - 6);
      ctx.lineTo(toolX + 11, toolY - 3);
      ctx.lineTo(toolX + 8, toolY + 1);
      ctx.closePath();
      ctx.fill();
    } else if (p.swingKind === 'spear' && p.hasSpear) {
      ctx.strokeStyle = '#8d99ae';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(6, -4);
      ctx.lineTo(toolX, toolY);
      ctx.stroke();
      ctx.fillStyle = '#cfd6dd';
      ctx.beginPath();
      ctx.moveTo(toolX + 4, toolY - 4);
      ctx.lineTo(toolX - 4, toolY - 2);
      ctx.lineTo(toolX, toolY + 2);
      ctx.closePath();
      ctx.fill();
    } else if (p.hasTorch) {
      ctx.strokeStyle = '#6b4a2f';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(9, -2);
      ctx.lineTo(13, -12);
      ctx.stroke();
      const fl = Math.sin(rt * 11) * 0.9;
      ctx.fillStyle = css(P.flame);
      ctx.beginPath();
      ctx.ellipse(13, -15, 3.4 + fl * 0.4, 5 + fl, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = css(P.flameHot);
      ctx.beginPath();
      ctx.ellipse(13, -14, 1.6, 2.6, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#e8b88a';
    ctx.strokeStyle = css(P.outline, 0.75);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(0, -15, 7.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#5b3a1e';
    ctx.beginPath();
    ctx.arc(0, -17.5, 7.9, Math.PI * 1.02, Math.PI * 1.98);
    ctx.fill();
    ctx.fillRect(-7.9, -17, 3.4, 6);
    ctx.fillRect(4.5, -17, 3.4, 6);
    ctx.fillStyle = '#1c1f26';
    ctx.beginPath();
    ctx.arc(-2.9 + p.dirX * 1.6, -14.6, 1.5, 0, Math.PI * 2);
    ctx.arc(2.6 + p.dirX * 1.6, -14.6, 1.5, 0, Math.PI * 2);
    ctx.fill();
    // into or out of existence.
    ctx.fillStyle = '#8a5a33';
    ctx.beginPath();
    ctx.ellipse(-7, 2, 4, 5, 0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.restore();
  }

  
  function drawParrot(state, cam, alpha, rt) {
    const par = state.parrot;
    if (!par) return;
    const ip = ipos(par, alpha);
    if (ip.x < cam.x - 60 || ip.y < cam.y - 60 || ip.x > cam.x + VW + 60 || ip.y > cam.y + VH + 60) return;
    const dir = par.dir || 1; // sticky facing from the world: per-frame flips twitched it
    const flap = Math.sin(par.phase) * (par.perched ? 0.08 : 0.9);
    if (!par.perched) shadowAt(ip.x, ip.y + 6, 7, 2.6);
    ctx.save();
    ctx.translate(ip.x, ip.y);
    const bob = par.perched ? Math.sin(rt * 2) * 0.7 : Math.sin(par.phase * 0.5) * 1.2;
    ctx.translate(0, bob);
    // Tail: long green feathers trailing behind.
    ctx.strokeStyle = '#2c9e5f';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-6 * dir, 2);
    ctx.lineTo(-13 * dir, 8);
    ctx.stroke();
    ctx.strokeStyle = '#1f7a4a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-6 * dir, 3);
    ctx.lineTo(-11 * dir, 10);
    ctx.stroke();
    ctx.fillStyle = '#2563eb';
    if (par.perched) {
      ctx.beginPath();
      ctx.ellipse(-2, 0, 4.5, 6, 0.25, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.save();
      ctx.rotate(-flap * 0.7);
      ctx.beginPath();
      ctx.ellipse(-3, -6, 8, 3.4, -0.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.save();
      ctx.rotate(flap * 0.7);
      ctx.beginPath();
      ctx.ellipse(-3, 2, 7, 3, 0.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    // Body: scarlet, with a golden chest.
    ctx.fillStyle = '#e63946';
    ctx.beginPath();
    ctx.ellipse(0, 0, 6.4, 7.6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f2c94c';
    ctx.beginPath();
    ctx.ellipse(2 * dir, 2.4, 3.6, 4.4, 0, 0, Math.PI * 2);
    ctx.fill();
    // Head, beak and a bright eye.
    ctx.fillStyle = '#e63946';
    ctx.beginPath();
    ctx.arc(4 * dir, -7, 4.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f2a541';
    ctx.beginPath();
    ctx.moveTo(7 * dir, -8);
    ctx.lineTo(11.5 * dir, -6);
    ctx.lineTo(7 * dir, -4.4);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#1c1f26';
    ctx.beginPath();
    ctx.arc(5.4 * dir, -8, 1.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawWreck(state, cam) {
    const w = state.wreck;
    if (!w) return;
    if (w.x < cam.x - 80 || w.y < cam.y - 80 || w.x > cam.x + VW + 80 || w.y > cam.y + VH + 80) return;
    ctx.save();
    ctx.translate(w.x, w.y);
    ctx.rotate(w.angle);
    shadowAt(0, 10, 34, 9);
    ctx.fillStyle = '#6b4a2f';
    ctx.beginPath();
    ctx.moveTo(-34, 0);
    ctx.quadraticCurveTo(-20, -12, 4, -10);
    ctx.lineTo(30, -4);
    ctx.lineTo(22, 8);
    ctx.lineTo(-18, 10);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#8a5f3d';
    ctx.beginPath();
    ctx.moveTo(-30, -2);
    ctx.lineTo(26, -5);
    ctx.lineTo(20, 4);
    ctx.lineTo(-20, 6);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#4a3220';
    ctx.lineWidth = 1.6;
    for (const px of [-22, -8, 6, 18]) {
      ctx.beginPath();
      ctx.moveTo(px, -8);
      ctx.lineTo(px - 2, 6);
      ctx.stroke();
    }
    ctx.strokeStyle = '#5d4126';
    ctx.lineWidth = 3.4;
    ctx.beginPath();
    ctx.moveTo(2, -8);
    ctx.lineTo(-8, -34);
    ctx.stroke();
    ctx.fillStyle = 'rgba(232,220,196,0.9)';
    ctx.beginPath();
    ctx.moveTo(-8, -34);
    ctx.lineTo(10, -28);
    ctx.lineTo(2, -16);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawMushrooms(state, cam) {
    for (const m of state.mushrooms) {
      if (m.x < cam.x - 12 || m.y < cam.y - 12 || m.x > cam.x + VW + 12 || m.y > cam.y + VH + 12) continue;
      ctx.save();
      ctx.translate(m.x, m.y);
      ctx.scale(m.s, m.s);
      ctx.fillStyle = '#e8dcc0';
      ctx.fillRect(-1.2, -3, 2.4, 4);
      ctx.fillStyle = '#c0392b';
      ctx.beginPath();
      ctx.arc(0, -3, 4, Math.PI, 0);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(-1.6, -4.6, 0.9, 0, Math.PI * 2);
      ctx.arc(1.4, -5.2, 0.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  function drawCrabs(state, cam, alpha) {
    for (const c of state.crabs) {
      const ip = ipos(c, alpha);
      if (ip.x < cam.x - 20 || ip.y < cam.y - 20 || ip.x > cam.x + VW + 20 || ip.y > cam.y + VH + 20) continue;
      const scuttle = Math.sin(c.phase) * 1.4;
      shadowAt(ip.x, ip.y + 2, 6, 2);
      ctx.save();
      ctx.translate(ip.x, ip.y + scuttle * 0.4);
      ctx.fillStyle = '#c96f4a';
      ctx.beginPath();
      ctx.ellipse(0, 0, 6.5, 4.6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#a85434';
      ctx.beginPath();
      ctx.arc(-7, -2, 2.2, 0, Math.PI * 2);
      ctx.arc(7, -2, 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#a85434';
      ctx.lineWidth = 1.3;
      for (const s of [-1, 1]) {
        for (const ly of [-2, 0, 2]) {
          ctx.beginPath();
          ctx.moveTo(s * 5, ly);
          ctx.lineTo(s * 9, ly + 2.5);
          ctx.stroke();
        }
      }
      ctx.fillStyle = '#1c1f26';
      ctx.beginPath();
      ctx.arc(-2, -3, 0.9, 0, Math.PI * 2);
      ctx.arc(2, -3, 0.9, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  function drawGulls(state, cam, rt) {
    if (state.phase === 'night') return;
    for (let i = 0; i < 3; i += 1) {
      const gx = cam.x + ((rt * 16 + i * 430) % (VW + 260)) - 130;
      const gy = cam.y + 52 + i * 42 + Math.sin(rt * 0.9 + i * 2.1) * 9;
      const flap = Math.sin(rt * 6 + i * 1.7) * 4;
      ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      ctx.lineWidth = 2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(gx - 9, gy - flap);
      ctx.quadraticCurveTo(gx - 3, gy + 2, gx, gy);
      ctx.quadraticCurveTo(gx + 3, gy + 2, gx + 9, gy - flap);
      ctx.stroke();
    }
  }

  function drawSkyBits(state, rt) {
    if (state.rainbow > 0 && state.phase !== 'night') {
      ctx.save();
      ctx.globalAlpha = 0.12 * (state.rainbow / 20);
      ctx.lineWidth = 9;
      for (const [r, c] of [[470, '#e5534b'], [452, '#f2c94c'], [434, '#7ec8e3']]) {
        ctx.strokeStyle = c;
        ctx.beginPath();
        ctx.arc(VIEW.width / 2, VIEW.height + 240, r, Math.PI * 1.15, Math.PI * 1.85);
        ctx.stroke();
      }
      ctx.restore();
    }
    if (state.phase === 'night' || state.phase === 'dusk') {
      const R = 20;
      const mx = VIEW.width - 380;
      const my = 70;
      const lit = clamp(state.day / 5, 0.2, 1);
      ctx.save();
      ctx.globalAlpha = 0.13;
      ctx.fillStyle = '#f2ead8';
      ctx.beginPath();
      ctx.arc(mx, my, R + 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#f2ead8';
      ctx.beginPath();
      ctx.arc(mx, my, R, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(38,48,72,0.92)';
      ctx.beginPath();
      ctx.arc(mx + lit * R * 2, my, R, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    if (state.phase === 'night') {
      const cyc = 32;
      const t = rt % cyc;
      const seed = Math.floor(rt / cyc);
      if (t >= 3 && t <= 4.4 && hash(seed, 0, 7) < 0.7) {
        const sx = 120 + hash(seed, 1, 7) * 900;
        const sy = 50 + hash(seed, 2, 7) * 120;
        const p = (t - 3) / 1.4;
        const hx = sx + p * 340;
        const hy = sy + p * 150;
        ctx.save();
        ctx.strokeStyle = 'rgba(255,255,255,0.9)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(hx - 46, hy - 20);
        ctx.lineTo(hx, hy);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(255,255,255,0.35)';
        ctx.beginPath();
        ctx.moveTo(hx - 90, hy - 40);
        ctx.lineTo(hx - 46, hy - 20);
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  
  function drawArrows(state, cam, alpha) {
    for (const a of state.arrows) {
      const ip = ipos(a, alpha);
      if (ip.x < cam.x - 30 || ip.y < cam.y - 30 || ip.x > cam.x + VW + 30 || ip.y > cam.y + VH + 30) continue;
      const angle = Math.atan2(a.vy, a.vx);
      ctx.save();
      ctx.translate(ip.x, ip.y);
      ctx.rotate(angle);
      ctx.strokeStyle = '#8a6d3b';
      ctx.lineWidth = 2.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-9, 0);
      ctx.lineTo(7, 0);
      ctx.stroke();
      ctx.fillStyle = '#cfd6dd';
      ctx.beginPath();
      ctx.moveTo(11, 0);
      ctx.lineTo(6, -2.6);
      ctx.lineTo(6, 2.6);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#f2ead8';
      ctx.beginPath();
      ctx.moveTo(-9, 0);
      ctx.lineTo(-12, -2.6);
      ctx.lineTo(-12, 2.6);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }


  function drawPickups(state, cam, rt) {
    for (const pk of state.pickups) {
      if (pk.x < cam.x - 30 || pk.y < cam.y - 30 || pk.x > cam.x + VW + 30 || pk.y > cam.y + VH + 30) continue;
      const bobY = Math.sin(rt * 4 + pk.x) * 2;
      shadowAt(pk.x, pk.y + 5, 7, 2.6);
      ctx.font = '16px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('🍖', pk.x, pk.y + bobY + 5);
    }
  }

  
  function drawParticles(state, cam, rt) {
    for (const pt of state.particles) {
      const daylight = state.phase === 'day' || state.phase === 'dawn';
      if (!daylight && (pt.kind === 'butterfly' || pt.kind === 'leaf')) continue;
      if (state.phase !== 'night' && pt.kind === 'firefly') continue;
      if (pt.x < cam.x - 30 || pt.y < cam.y - 30 || pt.x > cam.x + VW + 30 || pt.y > cam.y + VH + 30) continue;
      if (pt.kind === 'rain') {
        ctx.strokeStyle = pt.color;
        ctx.lineWidth = pt.size;
        ctx.beginPath();
        ctx.moveTo(pt.x, pt.y);
        ctx.lineTo(pt.x - 4, pt.y + 18);
        ctx.stroke();
      } else if (pt.kind === 'smoke') {
        ctx.fillStyle = pt.color;
        ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife) * 0.5;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size * (1.6 - pt.life / pt.maxLife), 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      } else if (pt.kind === 'footprint') {
        const a = Math.max(0, pt.life / pt.maxLife) * 0.34;
        ctx.fillStyle = `rgba(64,46,28,${a.toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(pt.x - 2.4, pt.y, 2.3, 1.5, 0.45, 0, Math.PI * 2);
        ctx.ellipse(pt.x + 2.4, pt.y + 1, 2.3, 1.5, 0.45, 0, Math.PI * 2);
        ctx.fill();
      } else if (pt.kind === 'butterfly') {
        const t = rt * 7 + (pt.phase || 0);
        const flap = 0.3 + Math.abs(Math.sin(t)) * 0.8;
        const bx = pt.x + Math.sin(t * 0.32) * 9;
        const by = pt.y + Math.sin(t * 0.45 + 1) * 7;
        ctx.globalAlpha = Math.min(1, Math.max(0, pt.life)) * 0.95;
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.ellipse(bx - 1.9, by - 0.6, 2.4 * flap + 0.8, 2.1, -0.5, 0, Math.PI * 2);
        ctx.ellipse(bx + 1.9, by - 0.6, 2.4 * flap + 0.8, 2.1, 0.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(44,32,20,0.85)';
        ctx.fillRect(bx - 0.6, by - 2.2, 1.2, 4.4);
        ctx.globalAlpha = 1;
      } else if (pt.kind === 'firefly') {
        const pulse = 0.35 + 0.65 * Math.abs(Math.sin(rt * 2.1 + (pt.phase || 0)));
        const fade = Math.max(0, pt.life / pt.maxLife);
        ctx.globalAlpha = pulse * fade * 0.35;
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size * 3.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = pulse * fade;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size * 1.3, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      } else if (pt.kind === 'leaf') {
        const sway = Math.sin(rt * 1.7 + (pt.phase || 0)) * 13;
        ctx.globalAlpha = Math.max(0, Math.min(1, pt.life / 1.5));
        ctx.save();
        ctx.translate(pt.x + sway, pt.y);
        ctx.rotate(rt * 1.3 + (pt.phase || 0));
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.ellipse(0, 0, 3.4, 1.7, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        ctx.globalAlpha = 1;
      } else if (pt.kind === 'spout') {
        const f = Math.max(0, pt.life / pt.maxLife);
        ctx.globalAlpha = f * 0.8;
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.ellipse(pt.x, pt.y, pt.size * (2.2 - f), pt.size * (1.4 - f * 0.4), 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      } else {
        ctx.fillStyle = pt.color;
        ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
    }
  }

  function drawFloats(state, cam) {
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    for (const f of state.floats) {
      ctx.globalAlpha = Math.max(0, Math.min(1, f.life));
      ctx.strokeStyle = 'rgba(0,0,0,0.75)';
      ctx.lineWidth = 3.2;
      ctx.strokeText(f.text, f.x, f.y);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, f.y);
    }
    ctx.globalAlpha = 1;
  }


  function drawLighting(state, cam, rt) {
    const dark = darknessAt(state.clock);
    const rain = state.rain;
    if (dark <= 0.001 && !rain && state.flash <= 0) return;

    const q = 1;
    const lw = lightCanvas.width;
    const lh = lightCanvas.height;
    lctx.setTransform(1, 0, 0, 1, 0, 0);
    lctx.clearRect(0, 0, lw, lh);

    if (dark > 0.001) {
      // its colour instead of being painted over with a flat wash.
      const tint = state.clock < DAY.duskEnd ? P.duskTint : P.nightTint;
      lctx.fillStyle = css(tint, dark.toFixed(3));
      lctx.fillRect(0, 0, lw, lh);

      const cut = (wx, wy, r, strength) => {
        const sx = ((wx - cam.x) * ZOOM) / q;
        const sy = ((wy - cam.y) * ZOOM) / q;
        const rr = (r * ZOOM) / q;
        if (sx < -rr || sy < -rr || sx > lw + rr || sy > lh + rr) return;
        const grad = lctx.createRadialGradient(sx, sy, rr * 0.08, sx, sy, rr);
        grad.addColorStop(0, `rgba(0,0,0,${strength})`);
        grad.addColorStop(0.4, `rgba(0,0,0,${strength * 0.85})`);
        grad.addColorStop(0.72, `rgba(0,0,0,${strength * 0.42})`);
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        lctx.globalCompositeOperation = 'destination-out';
        lctx.fillStyle = grad;
        lctx.beginPath();
        lctx.arc(sx, sy, rr, 0, Math.PI * 2);
        lctx.fill();
        lctx.globalCompositeOperation = 'source-over';
      };
      const pool = clamp(dark * 2, 0, 1);
      for (const s of state.structures) {
        if (s.kind === 'campfire' && s.lit) cut(s.x, s.y - 6, 128 + Math.sin(rt * 9) * 5, 0.62 * pool);
        if (s.kind === 'shelter') cut(s.x - 17, s.y - 14, 58, 0.34 * pool);
      }
      if (state.player.hasTorch) cut(state.player.x, state.player.y - 6, 100, 0.42 * pool);
      cut(state.player.x, state.player.y - 6, 70, 0.26 * pool);
    }

    ctx.globalCompositeOperation = 'multiply';
    ctx.drawImage(lightCanvas, 0, 0, lw, lh, 0, 0, VIEW.width, VIEW.height);
    ctx.globalCompositeOperation = 'source-over';

    const lit = clamp(dark * 1.5, 0, 1);
    ctx.globalCompositeOperation = 'lighter';
    const glow = (wx, wy, r, strength, sprite) => {
      const sx = (wx - cam.x) * ZOOM;
      const sy = (wy - cam.y) * ZOOM;
      const rr = r * ZOOM;
      if (sx < -rr || sy < -rr || sx > VIEW.width + rr || sy > VIEW.height + rr) return;
      ctx.globalAlpha = strength;
      ctx.drawImage(sprite, sx - rr, sy - rr, rr * 2, rr * 2);
      ctx.globalAlpha = 1;
    };
    for (const s of state.structures) {
      if (s.kind === 'campfire' && s.lit) glow(s.x, s.y - 6, 115, 0.17 * lit, glowFire);
    if (s.kind === 'shelter') glow(s.x - 17, s.y - 16, 52, 0.1 * lit, glowTorch);
    }
    if (state.player.hasTorch) glow(state.player.x, state.player.y - 8, 88, 0.12 * lit, glowTorch);
    ctx.globalCompositeOperation = 'source-over';

    if (rain) {
      ctx.fillStyle = 'rgba(52,80,118,0.10)';
      ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    }
    if (state.flash > 0) {
      ctx.fillStyle = `rgba(224,232,255,${state.flash.toFixed(3)})`;
      ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    }
  }

  
  function drawFireCores(state, cam, rt) {
    for (const s of state.structures) {
      if (s.kind !== 'campfire' || !s.lit) continue;
      const sx = (s.x - cam.x) * ZOOM;
      const sy = (s.y - cam.y) * ZOOM;
      if (sx < -80 || sy < -80 || sx > VIEW.width + 80 || sy > VIEW.height + 80) continue;
      ctx.save();
      ctx.translate(sx, sy);
      ctx.scale(ZOOM, ZOOM);
      drawCampfireFlame(rt);
      ctx.restore();
    }
  }

  const overlaySprites = new Map();

  
  function overlaySprite(phase) {
    const key = phase === 'night' ? 'night' : phase === 'dusk' || phase === 'dawn' ? 'warm' : 'day';
    if (overlaySprites.has(key)) return overlaySprites.get(key);
    const sprite = makeGradientSprite(VIEW.width, VIEW.height, (g, w, h) => {
      const alpha = key === 'night' ? 0.12 : key === 'warm' ? 0.19 : 0.17;
      const a = alpha.toFixed(3);
      const grad = g.createLinearGradient(0, 0, w * 0.9, h);
      if (key === 'night') {
        grad.addColorStop(0, `rgba(150,180,255,${a})`);
        grad.addColorStop(1, `rgba(26,34,78,${a})`);
      } else if (key === 'warm') {
        grad.addColorStop(0, `rgba(255,196,120,${a})`);
        grad.addColorStop(1, `rgba(66,76,134,${a})`);
      } else {
        grad.addColorStop(0, `rgba(255,236,190,${a})`);
        grad.addColorStop(1, `rgba(78,118,178,${a})`);
      }
      g.fillStyle = grad;
      g.fillRect(0, 0, w, h);
      const vig = g.createRadialGradient(w / 2, h / 2, h * 0.42, w / 2, h / 2, h * 0.86);
      vig.addColorStop(0, 'rgba(0,0,0,0)');
      vig.addColorStop(1, 'rgba(0,0,0,0.3)');
      g.fillStyle = vig;
      g.fillRect(0, 0, w, h);
    });
    overlaySprites.set(key, sprite);
    return sprite;
  }

  
  function drawOverlay(state) {
    ctx.drawImage(overlaySprite(state.phase), 0, 0);
  }

  
  const foliageSprite = (() => {
    const c = document.createElement('canvas');
    c.width = 320;
    c.height = 320;
    const g = c.getContext('2d');
    g.filter = 'blur(1.1px)';
    g.strokeStyle = 'rgba(20,32,20,0.95)';
    g.lineWidth = 9;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(10, 300);
    g.quadraticCurveTo(90, 210, 240, 120);
    g.stroke();
    for (let i = 0; i < 7; i += 1) {
      const t = 0.18 + (i / 6) * 0.78;
      const bx = 10 + (240 - 10) * t;
      const by = 300 - (300 - 120) * t;
      const side = i % 2 === 0 ? 1 : -1;
      g.save();
      g.translate(bx, by);
      g.rotate(-0.55 + side * 0.9 + i * 0.12);
      g.fillStyle = i % 2 === 0 ? 'rgba(16,34,22,0.97)' : 'rgba(26,48,30,0.95)';
      g.beginPath();
      g.ellipse(side * 26, 0, 52, 19, 0, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = 'rgba(52,86,52,0.55)';
      g.beginPath();
      g.ellipse(side * 26, 0, 44, 3.5, 0, 0, Math.PI * 2);
      g.fill();
      g.restore();
    }
    return c;
  })();

  
  function drawForeground(rt) {
    const sway = Math.sin(rt * 0.8) * 4;
    const corners = [
      { x: -70, y: -86, s: 1.35, a: 0.95, r: 0.16 },
      { x: VIEW.width + 76, y: -92, s: 1.45, a: 0.92, r: -0.34 },
      { x: -66, y: VIEW.height + 78, s: 1.3, a: 0.88, r: 0.44 },
      { x: VIEW.width + 70, y: VIEW.height + 84, s: 1.35, a: 0.85, r: -0.14 },
    ];
    for (const c of corners) {
      ctx.save();
      ctx.globalAlpha = c.a;
      ctx.translate(c.x + sway * (c.r > 0 ? 1 : -1), c.y + Math.sin(rt * 0.6 + c.r) * 3);
      ctx.rotate(c.r);
      ctx.scale(c.s, c.s);
      ctx.drawImage(foliageSprite, -160, -160);
      ctx.restore();
    }
  }


  function panel(title, lines, accent) {
    ctx.fillStyle = 'rgba(10, 14, 22, 0.78)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    const w = 620;
    const h = 120 + lines.length * 30;
    const x = (VIEW.width - w) / 2;
    const y = (VIEW.height - h) / 2;
    ctx.fillStyle = PALETTE.hudPanel;
    ctx.strokeStyle = accent || '#e9c46a';
    ctx.lineWidth = 2;
    roundRect(x, y, w, h, 14);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#f2ead8';
    ctx.font = 'bold 34px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(title, VIEW.width / 2, y + 58);
    ctx.font = '17px system-ui, sans-serif';
    ctx.fillStyle = '#d8cfba';
    lines.forEach((line, i) => {
      ctx.fillText(line, VIEW.width / 2, y + 100 + i * 30);
    });
  }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function draw(state, screen, best, alpha = 1, rt = state.time) {
    ctx.setTransform(renderScale, 0, 0, renderScale, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.clearRect(0, 0, VIEW.width, VIEW.height);
    stepCamera(state, alpha, rt);
    const cam = camera(state, alpha);
    debug.camX = cam.x;
    debug.camY = cam.y;

    // The world, in world coordinates under one transform.
    ctx.save();
    ctx.scale(ZOOM, ZOOM);
    ctx.translate(-cam.x, -cam.y);
    drawTerrain(state, cam, rt);
    drawCloudShadows(state, cam, rt);
    for (const r of state.resources) if (r.hits > 0) drawResource(state, cam, r, rt);
    drawGatherTarget(state, rt);
    drawStructures(state, cam, rt);
    drawAnimals(state, cam, alpha, rt);
    drawPickups(state, cam, rt);
    for (const w of state.wolves) drawWolf(state, cam, w, alpha, rt);
    drawPlayer(state, cam, alpha, rt);
    drawArrows(state, cam, alpha);
    drawParrot(state, cam, alpha, rt);
    drawWreck(state, cam);
    drawMushrooms(state, cam);
    drawCrabs(state, cam, alpha);
    drawGulls(state, cam, rt);
    ctx.restore();

    if (flags.lighting) {
      drawLighting(state, cam, rt);
      drawFireCores(state, cam, rt);
    }

    // Loose bits above the light, in world coordinates too.
    ctx.save();
    ctx.scale(ZOOM, ZOOM);
    ctx.translate(-cam.x, -cam.y);
    if (flags.particles) drawParticles(state, cam, rt);
    drawFloats(state, cam);
    ctx.restore();

    if (flags.grade) drawOverlay(state);
    drawSkyBits(state, rt);
    if (screen === SCREEN_PLAY) drawForeground(rt);

    if (screen === SCREEN_TITLE) {
      ctx.fillStyle = 'rgba(8, 12, 22, 0.5)';
      ctx.fillRect(0, 0, VIEW.width, VIEW.height);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#f2c94c';
      ctx.font = 'bold 64px system-ui, sans-serif';
      ctx.fillText('EMBERFALL ISLE', VIEW.width / 2, 220);
      ctx.fillStyle = '#f2ead8';
      ctx.font = '22px system-ui, sans-serif';
      ctx.fillText('A castaway survival game — gather, craft, and outlast the night.', VIEW.width / 2, 268);
      ctx.font = '17px system-ui, sans-serif';
      ctx.fillStyle = '#d8cfba';
      ctx.fillText('WASD / arrows — move      E or click — gather      Space — attack      Q / right-click — shoot', VIEW.width / 2, 330);
      ctx.fillText('1–6 — craft campfire, torch, shelter, spear, bow, axe      F — eat      C — cook at the fire', VIEW.width / 2, 360);
      ctx.fillText(`Survive ${DAY.winDay} days to settle the isle. Wolves hunt at night; fire keeps them back.`, VIEW.width / 2, 390);
      if (best > 0) {
        ctx.fillStyle = '#e9c46a';
        ctx.fillText(`Best: ${best} day${best === 1 ? '' : 's'} survived`, VIEW.width / 2, 424);
      }
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 24px system-ui, sans-serif';
      const pulse = 0.65 + Math.sin(rt * 3) * 0.35;
      ctx.globalAlpha = pulse;
      ctx.fillText('Click or press Space to start', VIEW.width / 2, 480);
      ctx.globalAlpha = 1;
    } else if (screen === SCREEN_PAUSED) {
      panel('Paused', ['Press P or click to keep surviving.'], '#8ec9e8');
    } else if (screen === SCREEN_OVER) {
      panel('The isle claims another…', [
        `You survived ${state.day} day${state.day === 1 ? '' : 's'} on Emberfall Isle.`,
        `Gathered ${state.stats.gathered} times · built ${state.stats.crafted} things · drove off ${state.stats.wolvesSlain} wolves.`,
        'Press Space to try again.',
      ], '#e5534b');
    } else if (screen === SCREEN_WON) {
      panel('Settled! 🏝️', [
        `You survived ${DAY.winDay} days — Emberfall Isle is home now.`,
        'Press Space to keep playing.',
      ], '#4caf50');
    }
  }

  return { draw, camera, debug, flags, scale: () => renderScale, setScale, resize: autoScale };
}

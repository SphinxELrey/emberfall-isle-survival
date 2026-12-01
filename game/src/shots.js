
import { STEP, TILE, WORLD } from './config.js';
import { SCREEN_PLAY } from './render.js';

const YIELD_KEY = { tree: 'wood', rock: 'stone', bush: 'berry', tuft: 'fiber' };

function runGoals(world, goals) {
  const state = world.state;
  const cap = (seconds) => Math.ceil(seconds / STEP);
  for (const goal of goals) {
    let ticks = 0;
    const maxTicks = cap(goal.maxSeconds || 60);
    while (!goal.done(state) && ticks < maxTicks) {
      const input = goal.act ? goal.act(state) : {};
      world.step(state, STEP, input, false);
      ticks += 1;
    }
    if (goal.after) goal.after(state);
  }
}

function gatherGoal(kind, count) {
  let start = null;
  let target = null;
  let lastDist = Infinity;
  let stuckTicks = 0;
  let banned = new Set();
  return {
    maxSeconds: 90,
    act(state) {
      if (start === null) start = state.inv[YIELD_KEY[kind]] || 0;
      if (!target || target.hits <= 0) {
        const found = nearestOf(state, kind, banned);
        target = found ? found.resource : null;
        if (target) state.gatherTarget = target;
        stuckTicks = 0;
        lastDist = Infinity;
      }
      if (target) {
        const d = Math.hypot(target.x - state.player.x, target.y - state.player.y);
        if (d > lastDist - 0.4) stuckTicks += 1;
        else stuckTicks = 0;
        lastDist = d;
        if (stuckTicks > 180) {
          banned.add(target);
          target = null;
          state.gatherTarget = null;
          stuckTicks = 0;
        }
      }
      return {};
    },
    done(state) {
      if (start === null) return false;
      if ((state.inv[YIELD_KEY[kind]] || 0) - start >= count) return true;
      return nearestOf(state, kind, banned) === null && state.gatherTarget === null;
    },
  };
}

function nearestOf(state, kind, banned) {
  let best = null;
  let bestD = Infinity;
  for (const r of state.resources) {
    if (r.hits <= 0 || r.kind !== kind) continue;
    if (banned && banned.has(r)) continue;
    const d = Math.hypot(r.x - state.player.x, r.y - state.player.y);
    if (d < bestD) {
      bestD = d;
      best = r;
    }
  }
  return best ? { resource: best, dist: bestD } : null;
}

function worldNearest(state, kind) {
  return nearestOf(state, kind, null);
}

function craftGoal(world, name) {
  let done = false;
  return {
    maxSeconds: 5,
    act(state) {
      if (!done) {
        world.craft(state, name);
        done = true;
      }
      return {};
    },
    done() {
      return done;
    },
  };
}

function waitGoal(seconds) {
  let elapsed = 0;
  return {
    maxSeconds: seconds + 2,
    act() {
      elapsed += STEP;
      return {};
    },
    done() {
      return elapsed >= seconds;
    },
  };
}


function bestCampSpot(state, coast) {
  let best = null;
  let bestScore = -Infinity;
  for (let ty = 5; ty < WORLD.rows - 5; ty += 2) {
    for (let tx = 5; tx < WORLD.cols - 5; tx += 2) {
      if (state.tiles[ty][tx] !== 2) continue;
      const wx = (tx + 0.5) * TILE;
      const wy = (ty + 0.5) * TILE;
      let score = 0;
      let blocked = false;
      let bushNear = false;
      for (const r of state.resources) {
        if (r.hits <= 0) continue;
        const d = Math.hypot(r.x - wx, r.y - wy);
        if (d < 78) blocked = true;
        if (r.kind === 'bush' && d < 130) bushNear = true;
        if (d > 340) continue;
        score += r.kind === 'tree' ? 3 : r.kind === 'bush' ? 2.2 : r.kind === 'rock' ? 1.2 : 0.25;
      }
      if (bushNear) score += 2.5;
      if (coast) {
        let waterNear = false;
        for (let d = 1; d <= 5 && !waterNear; d += 1) {
          for (const [dx, dy] of [[0, d], [0, -d], [d, 0], [-d, 0]]) {
            const nx = tx + dx;
            const ny = ty + dy;
            if (nx < 0 || ny < 0 || nx >= WORLD.cols || ny >= WORLD.rows) continue;
            if (state.tiles[ny][nx] === 0) waterNear = true;
          }
        }
        if (waterNear) score += 26;
      }
      if (blocked) continue;
      score -= Math.hypot(wx - (WORLD.cols * TILE) / 2, wy - (WORLD.rows * TILE) / 2) / 320;
      if (score > bestScore) {
        bestScore = score;
        best = { x: wx, y: wy };
      }
    }
  }
  return best;
}


function campGoal(coast) {
  let spot = null;
  return {
    maxSeconds: 30,
    act(state) {
      if (!spot) spot = bestCampSpot(state, coast) || { x: state.player.x, y: state.player.y };
      state.gatherTarget = null;
      state.moveTarget = spot;
      return {};
    },
    done(state) {
      return spot !== null && Math.hypot(state.player.x - spot.x, state.player.y - spot.y) < 14;
    },
    after(state) {
      state.moveTarget = null;
    },
  };
}

function moveGoal(dx, dy) {
  let target = null;
  return {
    maxSeconds: 4,
    act(state) {
      if (!target) {
        target = { x: state.player.x + dx, y: state.player.y + dy };
        state.moveTarget = target;
        state.gatherTarget = null;
      }
      return {};
    },
    done(state) {
      return target !== null && Math.hypot(target.x - state.player.x, target.y - state.player.y) < 12;
    },
    after(state) {
      state.moveTarget = null;
    },
  };
}

function setClockGoal(world, t) {
  let done = false;
  return {
    maxSeconds: 2,
    act(state) {
      if (!done) {
        world.setClock(state, t);
        done = true;
      }
      return {};
    },
    done() {
      return done;
    },
  };
}


function spawnAnimalGoal(world, kind, distance, preferDeg) {
  let done = false;
  return {
    maxSeconds: 2,
    act(state) {
      if (done) return {};
      const p = state.player;
      const prefer = ((preferDeg ?? 0) * Math.PI) / 180;
      let best = null;
      let bestScore = -Infinity;
      for (let i = 0; i < 32; i += 1) {
        const a = (i / 32) * Math.PI * 2;
        const x = p.x + Math.cos(a) * distance;
        const y = p.y + Math.sin(a) * distance;
        const tx = Math.floor(x / TILE);
        const ty = Math.floor(y / TILE);
        if (tx < 1 || ty < 1 || tx >= WORLD.cols - 1 || ty >= WORLD.rows - 1) continue;
        if (state.tiles[ty][tx] !== 2) continue; // grass only: nothing reads worse than a deer on the beach
        let clear = 999;
        for (const r of state.resources) {
          if (r.hits <= 0) continue;
          const d = Math.hypot(r.x - x, r.y - y);
          if (d < clear) clear = d;
        }
        const turn = Math.abs(Math.atan2(Math.sin(a - prefer), Math.cos(a - prefer)));
        const score = (1 - turn / Math.PI) * 1000 + Math.min(clear, 120) * 0.5;
        if (score > bestScore) {
          bestScore = score;
          best = { x, y };
        }
      }
      if (best) {
        state.animals.push({
          kind,
          x: best.x,
          y: best.y,
          px: best.x,
          py: best.y,
          vx: 0,
          vy: 0,
          hp: kind === 'deer' ? 40 : 20,
          alert: kind === 'deer' ? 150 : 110,
          speed: kind === 'deer' ? 82 : 66,
          timer: 2,
          phase: 0,
          moving: false,
          dir: -1,
        });
      }
      done = true;
      return {};
    },
    done() {
      return done;
    },
  };
}


function spawnWolfGoal(world, distance, preferDeg, type) {
  let done = false;
  return {
    maxSeconds: 2,
    act(state) {
      if (done) return {};
      const p = state.player;
      const prefer = ((preferDeg ?? 0) * Math.PI) / 180;
      let best = null;
      let bestScore = -Infinity;
      for (let i = 0; i < 32; i += 1) {
        const a = (i / 32) * Math.PI * 2;
        const x = p.x + Math.cos(a) * distance;
        const y = p.y + Math.sin(a) * distance;
        const tx = Math.floor(x / TILE);
        const ty = Math.floor(y / TILE);
        if (tx < 1 || ty < 1 || tx >= WORLD.cols - 1 || ty >= WORLD.rows - 1) continue;
        if (state.tiles[ty][tx] !== 2) continue; // grass only: nothing reads worse than a deer on the beach
        let clear = 999;
        for (const r of state.resources) {
          if (r.hits <= 0) continue;
          const d = Math.hypot(r.x - x, r.y - y);
          if (d < clear) clear = d;
        }
        const turn = Math.abs(Math.atan2(Math.sin(a - prefer), Math.cos(a - prefer)));
        const score = (1 - turn / Math.PI) * 1000 + Math.min(clear, 120) * 0.5;
        if (score > bestScore) {
          bestScore = score;
          best = { x, y };
        }
      }
      if (best) world.spawnWolfAt(state, best.x, best.y, type);
      done = true;
      return {};
    },
    done() {
      return done;
    },
  };
}

function setRainGoal(world, on) {
  let done = false;
  return {
    maxSeconds: 2,
    act(state) {
      if (!done) {
        world.setRain(state, on, state.time + 120);
        done = true;
      }
      return {};
    },
    done() {
      return done;
    },
  };
}

function waitForGoal(pred, maxSeconds) {
  return {
    maxSeconds: maxSeconds || 12,
    act() {
      return {};
    },
    done(state) {
      return pred(state);
    },
  };
}

function gatheringGoal(kind, anchor, fresh) {
  return {
    maxSeconds: 60,
    act(state) {
      const point = typeof anchor === 'function' ? anchor(state) : anchor || state.player;
      const found = nearestTo(state, kind, point, fresh);
      if (found) state.gatherTarget = found.resource;
      return {};
    },
    done(state) {
      const p = state.player;
      return p.gather && p.gather.kind === kind && p.gatherProgress > 0.35 && p.gatherProgress < 0.9;
    },
  };
}


function walkToGoal(kind, range) {
  let target = null;
  return {
    maxSeconds: 25,
    act(state) {
      if (!target || target.hits <= 0) {
        const found = nearestOf(state, kind, null);
        target = found ? found.resource : null;
        if (target) state.moveTarget = { x: target.x, y: target.y + 30 };
      }
      return {};
    },
    done(state) {
      return target !== null && Math.hypot(target.x - state.player.x, target.y - state.player.y) <= (range || 80);
    },
    after(state) {
      state.moveTarget = null;
      target = null;
    },
  };
}


function nearestTo(state, kind, anchor, fresh) {
  let best = null;
  let bestD = Infinity;
  for (const r of state.resources) {
    if (r.hits <= 0 || r.kind !== kind) continue;
    if (fresh && r.hits < r.maxHits) continue;
    const d = Math.hypot(r.x - anchor.x, r.y - anchor.y);
    if (d < bestD) {
      bestD = d;
      best = r;
    }
  }
  return best ? { resource: best, dist: bestD } : null;
}

function settle(world, seconds) {
  const state = world.state;
  for (let i = 0; i < seconds / STEP; i += 1) world.step(state, STEP, {}, false);
}


export function stageShot(name, world) {
  world.reset();
  const state = world.state;
  const scenes = {
    day: [
      gatherGoal('tree', 16),
      gatherGoal('rock', 6),
      gatherGoal('tuft', 6),
      gatherGoal('bush', 2),
      campGoal(true),
      craftGoal(world, 'campfire'),
      moveGoal(64, 38),
      craftGoal(world, 'shelter'),
      craftGoal(world, 'axe'),
      setClockGoal(world, 52),
      gatheringGoal('tree', (state) => state.structures.find((s) => s.kind === 'campfire') || state.player, true),
      spawnAnimalGoal(world, 'deer', 210, 150),
      spawnWolfGoal(world, 250, -18),
    ],
    night: [
      gatherGoal('tree', 22),
      gatherGoal('rock', 6),
      gatherGoal('tuft', 8),
      gatherGoal('bush', 2),
      campGoal(),
      craftGoal(world, 'campfire'),
      moveGoal(-68, -36),
      craftGoal(world, 'shelter'),
      craftGoal(world, 'spear'),
      craftGoal(world, 'torch'),
      craftGoal(world, 'bow'),
      setClockGoal(world, 122),
      spawnWolfGoal(world, 255, -120),
      spawnWolfGoal(world, 265, 130, 'alpha'),
      waitForGoal((s) => s.wolves.length >= 2 && s.wolves.every((w) => Math.hypot(w.x - s.player.x, w.y - s.player.y) < 330), 8),
    ],
    craft: [
      gatherGoal('tree', 18),
      gatherGoal('rock', 4),
      gatherGoal('tuft', 6),
      gatherGoal('bush', 2),
      campGoal(),
      craftGoal(world, 'campfire'),
      moveGoal(60, 34),
      craftGoal(world, 'shelter'),
      craftGoal(world, 'bow'),
      setClockGoal(world, 26),
      gatheringGoal('bush', (state) => state.structures.find((s) => s.kind === 'campfire') || state.player),
      spawnAnimalGoal(world, 'rabbit', 190, 40),
      spawnWolfGoal(world, 265, 12),
    ],
    gather: [
      gatherGoal('tree', 18),
      gatherGoal('rock', 6),
      gatherGoal('tuft', 4),
      campGoal(),
      craftGoal(world, 'campfire'),
      moveGoal(-58, 32),
      craftGoal(world, 'shelter'),
      craftGoal(world, 'axe'),
      setClockGoal(world, 16),
      setRainGoal(world, true),
      gatheringGoal('tree', (state) => state.structures.find((s) => s.kind === 'campfire') || state.player, true),
      spawnWolfGoal(world, 270, -8),
    ],
  };
  const goals = scenes[name] || scenes.day;
  runGoals(world, goals);
  // fresh ones wherever the scene is still gathering.
  state.floats.length = 0;
  settle(world, 1.2);
  return { screen: SCREEN_PLAY, best: 0 };
}

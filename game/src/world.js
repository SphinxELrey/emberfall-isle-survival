
import { BOW, CRIT, DAY, FIREWOOD_BURN_SECONDS, PLAYER, RESOURCES, COSTS, STATS, TILE, WOLF, WOLF_TYPES, WORLD } from './config.js';
import { createRandom, intBetween, pick } from './random.js';

export const EVENT_NONE = 0;
export const EVENT_HIT = 1; // the player was bitten
export const EVENT_OVER = 2; // the player died
export const EVENT_PICKUP = 4; // something was gathered
export const EVENT_CRAFT = 8; // something was built
export const EVENT_WOLF = 16; // a wolf appeared or died
export const EVENT_EAT = 32;
export const EVENT_WIN = 64;
export const EVENT_CHOP = 128; // a gather swing landed on a tree, rock or bush
export const EVENT_THUNDER = 256; // lightning struck somewhere over the isle
export const EVENT_SHOOT = 512; // an arrow was loosed
export const EVENT_CRIT = 1024; // a hit was a critical hit
export const EVENT_SQUAWK = 2048; // the parrot warned of a wolf

const TERRAIN = { water: 0, sand: 1, grass: 2 };

function phaseAt(clock) {
  if (clock < DAY.dayEnd) return 'day';
  if (clock < DAY.duskEnd) return 'dusk';
  if (clock < DAY.nightEnd) return 'night';
  return 'dawn';
}


export function createWorld(seed) {
  const api = {
    state: null,
    reset,
    step,
    nearestResource,
    canCraft,
    craft,
    feedFire,
    cook,
    eat,
    spawnWolfAt,
    setClock,
    setRain,
  };
  function reset() {
    api.state = freshState(createRandom(seed), createRandom((seed ^ 0x9e3779b9) >>> 0));
  }
  reset();
  return api;

  function freshState(rng, fx) {
    const tiles = [];
    const cx = WORLD.cols / 2;
    const cy = WORLD.rows / 2;
    const noise = [];
    for (let y = 0; y < WORLD.rows; y += 1) {
      noise[y] = [];
      for (let x = 0; x < WORLD.cols; x += 1) noise[y][x] = rng();
    }
    for (let y = 0; y < WORLD.rows; y += 1) {
      tiles[y] = [];
      for (let x = 0; x < WORLD.cols; x += 1) {
        const dx = (x - cx) / cx;
        const dy = (y - cy) / cy;
        const d = Math.sqrt(dx * dx + dy * dy) + (noise[y][x] - 0.5) * 0.35;
        tiles[y][x] = d > 0.98 ? TERRAIN.water : d > 0.8 ? TERRAIN.sand : TERRAIN.grass;
      }
    }
    const resources = [];
    const flowers = [];
    const spawnTx = Math.floor(cx);
    const spawnTy = Math.floor(cy);
    const spawn = { x: (cx + 0.5) * TILE, y: (cy + 0.5) * TILE };
    const scatter = (kind, count, near) => {
      let placed = 0;
      let guard = 0;
      while (placed < count && guard < count * 40) {
        guard += 1;
        const x = intBetween(rng, 2, WORLD.cols - 3);
        const y = intBetween(rng, 2, WORLD.rows - 3);
        if (tiles[y][x] !== TERRAIN.grass) continue;
        if (near && Math.hypot(x - near.x, y - near.y) < 4) continue;
        if (resources.some((r) => Math.hypot(r.tx - x, r.ty - y) < 1.5)) continue;
        const def = RESOURCES[kind];
        resources.push({ kind, tx: x, ty: y, x: (x + 0.5) * TILE, y: (y + 0.5) * TILE, hits: def.hits, maxHits: def.hits, regrow: 0, wobble: rng() * Math.PI * 2 });
        placed += 1;
      }
    };
    for (let p = 0; p < 7; p += 1) {
      const fx = intBetween(rng, 6, WORLD.cols - 7);
      const fy = intBetween(rng, 6, WORLD.rows - 7);
      for (let i = 0; i < 7; i += 1) {
        const x = fx + intBetween(rng, -3, 3);
        const y = fy + intBetween(rng, -2, 2);
        if (x < 2 || y < 2 || x > WORLD.cols - 3 || y > WORLD.rows - 3) continue;
        if (tiles[y][x] !== TERRAIN.grass) continue;
        if (Math.hypot(x - spawnTx, y - spawnTy) < 3) continue;
        if (resources.some((r) => r.tx === x && r.ty === y)) continue;
        let palm = false;
        for (let wy = y - 3; wy <= y + 3 && !palm; wy += 1) {
          for (let wx = x - 3; wx <= x + 3; wx += 1) {
            if (tiles[wy] && tiles[wy][wx] === TERRAIN.water) { palm = true; break; }
          }
        }
        resources.push({ kind: 'tree', tx: x, ty: y, x: (x + 0.5) * TILE, y: (y + 0.5) * TILE, hits: RESOURCES.tree.hits, maxHits: RESOURCES.tree.hits, regrow: 0, wobble: rng() * Math.PI * 2, palm });
      }
    }
    scatter('rock', 20, { x: spawnTx, y: spawnTy });
    scatter('bush', 18, { x: spawnTx, y: spawnTy });
    scatter('tuft', 30, { x: spawnTx, y: spawnTy });
    for (let i = 0; i < 26; i += 1) {
      const x = intBetween(rng, 2, WORLD.cols - 3);
      const y = intBetween(rng, 2, WORLD.rows - 3);
      if (tiles[y][x] === TERRAIN.grass) flowers.push({ x: (x + 0.5) * TILE, y: (y + 0.5) * TILE, color: pick(rng, ['#e58bb1', '#f2d16b', '#ffffff', '#c9a7eb']) });
    }
    const mushrooms = [];
    for (let i = 0; i < 12; i += 1) {
      const t = resources[Math.floor(rng() * resources.length)];
      if (!t || t.kind !== 'tree') continue;
      mushrooms.push({ x: t.x + (rng() - 0.5) * 26, y: t.y + 8 + rng() * 8, s: 0.7 + rng() * 0.6 });
    }
    const crabs = [];
    let cguard = 0;
    while (crabs.length < 5 && cguard < 200) {
      cguard += 1;
      const cx = intBetween(rng, 2, WORLD.cols - 3);
      const cy = intBetween(rng, 2, WORLD.rows - 3);
      if (tiles[cy][cx] !== TERRAIN.sand) continue;
      crabs.push({ x: (cx + 0.5) * TILE, y: (cy + 0.5) * TILE, px: (cx + 0.5) * TILE, py: (cy + 0.5) * TILE, vx: 0, vy: 0, phase: rng() * Math.PI * 2, timer: rng() * 2, dir: 1 });
    }
    let wreck = null;
    let bestD = Infinity;
    for (let y = 3; y < WORLD.rows - 3; y += 1) {
      for (let x = 3; x < WORLD.cols - 3; x += 1) {
        if (tiles[y][x] !== TERRAIN.sand) continue;
        const nearWater = tiles[y - 1][x] === TERRAIN.water || tiles[y + 1][x] === TERRAIN.water || tiles[y][x - 1] === TERRAIN.water || tiles[y][x + 1] === TERRAIN.water;
        if (!nearWater) continue;
        const d = Math.hypot(x - spawnTx, y - spawnTy);
        if (d < bestD) { bestD = d; wreck = { x: (x + 0.5) * TILE, y: (y + 0.5) * TILE, angle: rng() * Math.PI * 2 }; }
      }
    }
    const animals = [];
    const placeAnimal = (kind, count, near) => {
      let placed = 0;
      let guard = 0;
      while (placed < count && guard < count * 60) {
        guard += 1;
        const x = intBetween(rng, 3, WORLD.cols - 4);
        const y = intBetween(rng, 3, WORLD.rows - 4);
        if (tiles[y][x] !== TERRAIN.grass) continue;
        if (Math.hypot(x - near.x, y - near.y) < 3) continue;
        if (animals.some((a) => Math.hypot(a.x - (x + 0.5) * TILE, a.y - (y + 0.5) * TILE) < 90)) continue;
        animals.push({
          kind,
          x: (x + 0.5) * TILE,
          y: (y + 0.5) * TILE,
          px: (x + 0.5) * TILE,
          py: (y + 0.5) * TILE,
          vx: 0,
          vy: 0,
          hp: kind === 'deer' ? 40 : 20,
          alert: kind === 'deer' ? 150 : 110,
          speed: kind === 'deer' ? 82 : 66,
          timer: rng() * 2,
          phase: rng() * Math.PI * 2,
          moving: false,
          dir: 1,
        });
        placed += 1;
      }
    };
    placeAnimal('rabbit', 6, { x: spawnTx, y: spawnTy });
    placeAnimal('deer', 4, { x: spawnTx, y: spawnTy });

    return {
      random: rng,
      fx,
      tiles,
      flowers,
      mushrooms,
      crabs,
      wreck,
      rainbow: 0,
      resources,
      structures: [],
      wolves: [],
      animals,
      pickups: [],
      particles: [],
      floats: [],
      messages: [],
      time: 0,
      clock: 18, // morning light
      day: 1,
      phase: 'day',
      rain: false,
      rainUntil: 0,
      nextRainAt: 40 + rng() * 50,
      flash: 0,
      flashAt: 0,
      player: {
        x: spawn.x, y: spawn.y, px: spawn.x, py: spawn.y, dirX: 0, dirY: 1, moving: false,
        walkPhase: 0, walkAmp: 0, pwalkPhase: 0, pwalkAmp: 0,
        health: STATS.healthMax, hunger: STATS.hungerMax,
        invuln: 0, swing: 0, swingKind: null, gather: null, gatherProgress: 0,
        hasTorch: false, hasSpear: false, hasBow: false, hasAxe: false, attackCd: 0, shootCd: 0,
      },
      inv: { wood: 0, stone: 0, berry: 0, fiber: 0, meat: 0, roast: 0, arrows: 0 },
      parrot: {
        x: spawn.x + 44, y: spawn.y - 30, px: spawn.x + 44, py: spawn.y - 30,
        phase: 0, perched: false, idleTime: 0, squawkCd: 0, dir: 1,
      },
      arrows: [], // arrows in flight: {x, y, px, py, vx, vy, traveled, damage}
      moveTarget: null,
      gatherTarget: null,
      wolfSpawnedTonight: 0,
      wolvesToSpawn: 0,
      spawnTimer: 0,
      over: false,
      won: false,
      stats: { gathered: 0, crafted: 0, wolvesSlain: 0, chops: 0 },
    };
  }

  function tileAt(state, px, py) {
    const tx = Math.floor(px / TILE);
    const ty = Math.floor(py / TILE);
    if (tx < 0 || ty < 0 || tx >= WORLD.cols || ty >= WORLD.rows) return TERRAIN.water;
    return state.tiles[ty][tx];
  }

  function walkable(state, px, py) {
    return tileAt(state, px, py) !== TERRAIN.water;
  }

  function addFloat(state, x, y, text, color) {
    state.floats.push({ x, y, text, color: color || '#ffffff', life: 1.4 });
    if (state.floats.length > 14) state.floats.shift();
  }

  function addMessage(state, text) {
    state.messages.push({ text, life: 4.5 });
    if (state.messages.length > 4) state.messages.shift();
  }

  function burst(state, x, y, color, n, speed) {
    for (let i = 0; i < n; i += 1) {
      const a = state.random() * Math.PI * 2;
      const s = (speed || 60) * (0.4 + state.random() * 0.8);
      state.particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 20, life: 0.5 + state.random() * 0.5, maxLife: 1, color, size: 2 + state.random() * 3, kind: 'dot' });
    }
    if (state.particles.length > 240) state.particles.splice(0, state.particles.length - 240);
  }

  
  function nearestResource(state, kind, x, y) {
    let best = null;
    let bestD = Infinity;
    for (const r of state.resources) {
      if (r.hits <= 0) continue;
      if (kind && r.kind !== kind) continue;
      const d = Math.hypot(r.x - x, r.y - y);
      if (d < bestD) {
        bestD = d;
        best = r;
      }
    }
    return best === null ? null : { resource: best, dist: bestD };
  }

  function nearestStructure(state, kind, x, y, maxDist) {
    let best = null;
    let bestD = Infinity;
    for (const s of state.structures) {
      if (kind && s.kind !== kind) continue;
      const d = Math.hypot(s.x - x, s.y - y);
      if (d < bestD && d <= (maxDist || Infinity)) {
        bestD = d;
        best = s;
      }
    }
    return best;
  }

  
  function craftCost(state, name) {
    if (name === 'bow' && state.player.hasBow) return COSTS.arrows;
    return COSTS[name];
  }

  function canCraft(state, name) {
    const cost = craftCost(state, name);
    if (!cost) return false;
    if (name === 'torch' && state.player.hasTorch) return false;
    if (name === 'spear' && state.player.hasSpear) return false;
    if (name === 'axe' && state.player.hasAxe) return false;
    for (const key of Object.keys(cost)) if ((state.inv[key] || 0) < cost[key]) return false;
    return true;
  }

  function craft(state, name) {
    if (!canCraft(state, name)) return false;
    const cost = craftCost(state, name);
    for (const key of Object.keys(cost)) state.inv[key] -= cost[key];
    const p = state.player;
    if (name === 'campfire') {
      state.structures.push({ kind: 'campfire', x: p.x + p.dirX * 26, y: p.y + p.dirY * 26, fuel: 180, lit: true });
      addMessage(state, 'Campfire built — its light keeps the wolves back.');
    } else if (name === 'shelter') {
      state.structures.push({ kind: 'shelter', x: p.x + p.dirX * 34, y: p.y + p.dirY * 34, fuel: 0, lit: false });
      addMessage(state, 'Shelter built — rest near it to heal.');
    } else if (name === 'torch') {
      p.hasTorch = true;
      addMessage(state, 'Torch lit — the night is less dark now.');
    } else if (name === 'spear') {
      p.hasSpear = true;
      addMessage(state, 'Spear ready — press Space to strike.');
    } else if (name === 'bow') {
      if (!p.hasBow) {
        p.hasBow = true;
        state.inv.arrows += BOW.bundle;
        addMessage(state, 'Bow strung — press Q or right-click to shoot.');
      } else {
        state.inv.arrows += BOW.bundle;
        addMessage(state, `Arrows fletched — +${BOW.bundle} in the Bag.`);
      }
    } else if (name === 'axe') {
      p.hasAxe = true;
      addMessage(state, 'Axe ready — trees fall faster, and it hits hard.');
    }
    state.stats.crafted += 1;
    burst(state, p.x, p.y - 10, '#f2c94c', 10, 70);
    return true;
  }

  function feedFire(state) {
    const fire = nearestStructure(state, 'campfire', state.player.x, state.player.y, 70);
    if (!fire || state.inv.wood < 1) return false;
    state.inv.wood -= 1;
    fire.fuel += FIREWOOD_BURN_SECONDS;
    fire.lit = true;
    addFloat(state, fire.x, fire.y - 24, '+45s fire', '#f2a541');
    return true;
  }

  function cook(state) {
    const fire = nearestStructure(state, 'campfire', state.player.x, state.player.y, 70);
    if (!fire || !fire.lit || state.inv.meat < 1) return false;
    state.inv.meat -= 1;
    state.inv.roast += 1;
    addFloat(state, fire.x, fire.y - 24, 'Roast cooked!', '#f2a541');
    addMessage(state, 'Roast cooked — a proper meal.');
    burst(state, fire.x, fire.y - 10, '#f2a541', 8, 50);
    return true;
  }

  function eat(state) {
    const p = state.player;
    const inv = state.inv;
    if (inv.berry > 0) {
      inv.berry -= 1;
      p.hunger = Math.min(STATS.hungerMax, p.hunger + STATS.berryHunger);
      addFloat(state, p.x, p.y - 26, `+${STATS.berryHunger} hunger`, '#e58bb1');
      return true;
    }
    if (inv.roast > 0) {
      inv.roast -= 1;
      p.hunger = Math.min(STATS.hungerMax, p.hunger + STATS.roastHunger);
      addFloat(state, p.x, p.y - 26, `+${STATS.roastHunger} hunger`, '#f2a541');
      return true;
    }
    if (inv.meat > 0) {
      inv.meat -= 1;
      p.hunger = Math.min(STATS.hungerMax, p.hunger + STATS.meatHunger);
      p.health = Math.max(1, p.health - STATS.meatHealthCost);
      addFloat(state, p.x, p.y - 26, `+${STATS.meatHunger} hunger, -${STATS.meatHealthCost} health`, '#c62828');
      return true;
    }
    return false;
  }

  function spawnWolfAt(state, x, y, type) {
    const t = WOLF_TYPES[type] || WOLF_TYPES.normal;
    const wolf = {
      type: type || 'normal', x, y, px: x, py: y,
      hp: t.hp, maxHp: t.hp, speed: t.speed, damage: t.damage, radius: t.radius,
      state: 'hunt', attackCd: 0, fleeUntil: 0, howl: 0, knockT: 0, flashT: 0,
    };
    state.wolves.push(wolf);
    addMessage(state, type === 'alpha' ? 'An alpha wolf stalks out of the dark!' : 'A wolf stalks out of the dark!');
    return wolf;
  }

  
  function rollHit(state, baseDamage) {
    const crit = state.random() < CRIT.chance;
    return { dmg: crit ? baseDamage * CRIT.mult : baseDamage, crit };
  }

  
  function hitWolf(state, w, baseDamage, angle) {
    const { dmg, crit } = rollHit(state, baseDamage);
    w.hp -= dmg;
    const kb = crit ? CRIT.knockback : CRIT.knockbackNormal;
    w.x += Math.cos(angle) * kb;
    w.y += Math.sin(angle) * kb;
    w.knockT = 0.22;
    w.flashT = 0.14;
    burst(state, w.x, w.y - 8, crit ? '#ffd23e' : '#e5534b', crit ? 16 : 10, crit ? 110 : 80);
    addFloat(state, w.x, w.y - 26, crit ? `CRIT -${dmg}` : `-${dmg}`, crit ? '#ffd23e' : '#ff8a80');
    let events = crit ? EVENT_CRIT : EVENT_NONE;
    if (w.hp <= 0) {
      w.dead = true;
      state.stats.wolvesSlain += 1;
      const meat = w.type === 'alpha' ? 3 : 2;
      for (let i = 0; i < meat; i += 1) {
        state.pickups.push({ kind: 'meat', x: w.x + (i - 1) * 14, y: w.y + (i % 2) * 8 });
      }
      addMessage(state, w.type === 'alpha' ? 'The alpha falls — the pack scatters.' : 'Wolf driven off — it left meat behind.');
      events |= EVENT_WOLF;
    } else if (w.hp <= w.maxHp * 0.3) {
      // Brought low: it turns tail instead of pressing the attack.
      w.state = 'flee';
      w.fleeUntil = state.time + 3;
    }
    return events;
  }

  function setClock(state, t) {
    state.clock = t;
    state.phase = phaseAt(t);
  }

  function setRain(state, on, until) {
    state.rain = on;
    state.rainUntil = until;
  }

  function gatherHit(state, resource) {
    resource.hits -= 1;
    const def = RESOURCES[resource.kind];
    const yields = def.yields;
    for (const key of Object.keys(yields)) {
      state.inv[key] = (state.inv[key] || 0) + yields[key];
      addFloat(state, resource.x, resource.y - 22, `+${yields[key]} ${key}`, key === 'berry' ? '#e58bb1' : key === 'wood' ? '#c89b6a' : key === 'stone' ? '#cfd6dd' : '#d8e6a3');
    }
    state.stats.gathered += 1;
    if (resource.kind === 'tree') state.stats.chops += 1;
    burst(state, resource.x, resource.y - 8, resource.kind === 'tree' ? '#8a6d3b' : resource.kind === 'rock' ? '#9aa5b1' : resource.kind === 'bush' ? '#c62828' : '#d8e6a3', 8, 55);
    if (resource.hits <= 0) {
      if (def.regrow) {
        resource.regrow = def.regrow;
      } else {
        addFloat(state, resource.x, resource.y - 34, resource.kind === 'tree' ? 'Tree felled' : 'Rock mined', '#ffffff');
      }
    }
    return EVENT_PICKUP | EVENT_CHOP;
  }

  function step(state, dt, act, demo) {
    let events = EVENT_NONE;
    if (state.over) return events;
    state.player.px = state.player.x;
    state.player.py = state.player.y;
    state.player.pwalkPhase = state.player.walkPhase;
    state.player.pwalkAmp = state.player.walkAmp;
    for (const w of state.wolves) {
      w.px = w.x;
      w.py = w.y;
    }
    state.time += dt;
    const prevPhase = state.phase;
    state.clock += dt;
    if (state.clock >= DAY.length) {
      state.clock -= DAY.length;
      state.day += 1;
      state.wolfSpawnedTonight = 0;
      addMessage(state, `Day ${state.day} — the isle wakes.`);
      if (state.day === DAY.winDay + 1 && !state.won) {
        state.won = true;
        events |= EVENT_WIN;
        addMessage(state, `You settled Emberfall Isle — ${DAY.winDay} days survived!`);
      }
    }
    state.phase = phaseAt(state.clock);

    if (!state.rain && state.time >= state.nextRainAt) {
      state.rain = true;
      state.rainUntil = state.time + 18 + state.random() * 22;
      state.flashAt = state.time + 4 + state.random() * 8;
      addMessage(state, 'Rain sweeps in over the isle.');
    }
    if (state.rain && state.time >= state.rainUntil) {
      state.rain = false;
      state.nextRainAt = state.time + 60 + state.random() * 90;
      state.rainbow = 20; // a bow in the sky for a while after the shower
    }
    if (state.rainbow > 0) state.rainbow = Math.max(0, state.rainbow - dt);
    if (state.rain && state.phase === 'night' && state.time >= state.flashAt) {
      state.flash = 0.28;
      state.flashAt = state.time + 7 + state.random() * 14;
      events |= EVENT_THUNDER;
    }
    if (state.flash > 0) state.flash = Math.max(0, state.flash - dt * 1.4);

    // Night falls: wolves come.
    if (state.phase === 'night' && prevPhase !== 'night') {
      const want = WOLF.spawnPerNight[Math.min(state.day - 1, WOLF.spawnPerNight.length - 1)];
      state.wolvesToSpawn = want;
      state.spawnTimer = 1.5;
    }
    if (state.wolvesToSpawn > 0) {
      state.spawnTimer -= dt;
      if (state.spawnTimer <= 0) {
        state.spawnTimer = 2.5 + state.random() * 2;
        state.wolvesToSpawn -= 1;
        const a = state.random() * Math.PI * 2;
        const r = 560 + state.random() * 120;
        const roll = state.random();
        const type = state.day >= 3 && roll < 0.12 ? 'alpha' : state.day >= 2 && roll < 0.37 ? 'swift' : 'normal';
        spawnWolfAt(state, state.player.x + Math.cos(a) * r, state.player.y + Math.sin(a) * r, type);
        events |= EVENT_WOLF;
      }
    }
    if (state.phase === 'day' && prevPhase !== 'day') {
      for (const w of state.wolves) w.state = 'flee';
    }

    const p = state.player;
    if (p.invuln > 0) p.invuln -= dt;
    if (p.attackCd > 0) p.attackCd -= dt;
    if (p.swing > 0) p.swing -= dt;

    // Movement: keys win over a click target.
    let mx = act.dx || 0;
    let my = act.dy || 0;
    if (mx === 0 && my === 0 && state.moveTarget) {
      const dx = state.moveTarget.x - p.x;
      const dy = state.moveTarget.y - p.y;
      const d = Math.hypot(dx, dy);
      if (d < 8) state.moveTarget = null;
      else {
        mx = dx / d;
        my = dy / d;
      }
    }
    if (state.gatherTarget) {
      const t = state.gatherTarget;
      if (t.hits <= 0) state.gatherTarget = null;
      else {
        const d = Math.hypot(t.x - p.x, t.y - p.y);
        if (d > PLAYER.gatherRange) {
          mx = (t.x - p.x) / d;
          my = (t.y - p.y) / d;
        } else {
          mx = 0;
          my = 0;
          act = { ...act, use: true };
        }
      }
    }
    const len = Math.hypot(mx, my);
    if (len > 0) {
      mx /= len;
      my /= len;
      p.moving = true;
      const baseAngle = Math.atan2(my, mx);
      const offsets = [0, 0.4, -0.4, 0.8, -0.8, 1.2, -1.2, 1.6, -1.6];
      const ox = p.x;
      const oy = p.y;
      let stepped = false;
      for (const off of offsets) {
        const a = baseAngle + off;
        const dx = Math.cos(a);
        const dy = Math.sin(a);
        if (dx * mx + dy * my < -0.05) continue; // keep heading toward the target
        const nx = p.x + dx * PLAYER.speed * dt;
        const ny = p.y + dy * PLAYER.speed * dt;
        if (walkable(state, nx, ny) && !blockedBy(state, nx, ny) && walkable(state, nx, p.y) && walkable(state, p.x, ny)) {
          p.x = nx;
          p.y = ny;
          p.dirX = dx;
          p.dirY = dy;
          stepped = true;
          break;
        }
      }
      if (!stepped) {
        const nx = p.x + mx * PLAYER.speed * dt;
        const ny = p.y + my * PLAYER.speed * dt;
        if (walkable(state, nx, p.y) && !blockedBy(state, nx, p.y)) p.x = nx;
        if (walkable(state, p.x, ny) && !blockedBy(state, p.x, ny)) p.y = ny;
        p.dirX = mx;
        p.dirY = my;
      }
      p.x = Math.max(20, Math.min(WORLD.cols * TILE - 20, p.x));
      p.y = Math.max(20, Math.min(WORLD.rows * TILE - 20, p.y));
      resolveOverlap(state);
      p.x = Math.max(20, Math.min(WORLD.cols * TILE - 20, p.x));
      p.y = Math.max(20, Math.min(WORLD.rows * TILE - 20, p.y));
      const dist = Math.hypot(p.x - ox, p.y - oy);
      if (dist > 0.01) {
        p.walkPhase += (dist / PLAYER.walkStride) * Math.PI;
        p.walkAmp = Math.min(1, p.walkAmp + dt * 8);
        // remembers where the survivor has been.
        p.footDist = (p.footDist || 0) + dist;
        if (p.footDist >= 15) {
          p.footDist = 0;
          state.particles.push({ x: p.x - p.dirX * 3, y: p.y + 9, vx: 0, vy: 0, life: 2.6, maxLife: 2.6, size: 2.4, phase: 0, color: '', kind: 'footprint' });
        }
      } else {
        p.walkAmp = Math.max(0, p.walkAmp - dt * 6);
      }
    } else {
      p.moving = false;
      p.walkAmp = Math.max(0, p.walkAmp - dt * 6);
    }

    // stream, so gameplay randomness stays exactly as it was.
    if (p.moving && Math.random() < dt * 5) {
      state.particles.push({ x: p.x + (Math.random() - 0.5) * 12, y: p.y + 11, vx: (Math.random() - 0.5) * 8, vy: -8 - Math.random() * 8, life: 0.45, maxLife: 0.45, color: 'rgba(210,190,150,0.45)', size: 2 + Math.random() * 2, kind: 'dot' });
    }

    if (act.clicked) {
      const wx = act.clickWorldX;
      const wy = act.clickWorldY;
      const fire = nearestStructure(state, 'campfire', wx, wy, 40);
      const near = nearestResource(state, null, wx, wy);
      if (fire && Math.hypot(fire.x - p.x, fire.y - p.y) < 90) {
        if (state.inv.meat > 0 && fire.lit) cook(state);
        else feedFire(state);
      } else if (near && near.dist < 60) {
        state.gatherTarget = near.resource;
        state.moveTarget = null;
      } else {
        state.moveTarget = { x: wx, y: wy };
        state.gatherTarget = null;
      }
    }

    if (act.use) {
      let r = null;
      if (state.gatherTarget && state.gatherTarget.hits > 0) {
        const t = state.gatherTarget;
        if (Math.hypot(t.x - p.x, t.y - p.y) <= PLAYER.gatherRange + 14) r = t;
      }
      if (!r) {
        const near = nearestResource(state, null, p.x, p.y);
        if (near && near.dist <= PLAYER.gatherRange + 14) r = near.resource;
      }
      if (r) {
        p.gather = r;
        // are gathered the same either way.
        const gt = r.kind === 'tree' && p.hasAxe ? PLAYER.axeGatherTime : PLAYER.gatherTime;
        p.gatherProgress += dt / gt;
        p.swing = Math.max(p.swing, 0.18);
        p.swingKind = 'chop';
        if (p.gatherProgress >= 1) {
          p.gatherProgress = 0;
          events |= gatherHit(state, r);
        }
      } else {
        p.gather = null;
        p.gatherProgress = 0;
      }
    } else if (!state.gatherTarget) {
      p.gather = null;
      p.gatherProgress = 0;
    }

    if (act.attack && (p.hasSpear || p.hasAxe) && p.attackCd <= 0) {
      const useAxe = p.hasAxe;
      const meleeDamage = useAxe ? PLAYER.axeDamage : PLAYER.attackDamage;
      p.attackCd = useAxe ? PLAYER.axeCooldown : PLAYER.attackCooldown;
      p.swing = 0.3;
      p.swingKind = useAxe ? 'axe' : 'spear';
      let hitOne = false;
      for (const w of state.wolves) {
        if (Math.hypot(w.x - p.x, w.y - p.y) <= PLAYER.attackRange + 14) {
          events |= hitWolf(state, w, meleeDamage, Math.atan2(w.y - p.y, w.x - p.x));
          hitOne = true;
        }
      }
      if (!hitOne) {
        for (const a of state.animals) {
          if (Math.hypot(a.x - p.x, a.y - p.y) > PLAYER.attackRange + 10) continue;
          const { dmg, crit } = rollHit(state, meleeDamage);
          a.hp -= dmg;
          a.runUntil = state.time + 4;
          burst(state, a.x, a.y - 6, crit ? '#ffd23e' : '#e5534b', crit ? 12 : 8, crit ? 100 : 70);
          hitOne = true;
          if (a.hp <= 0) {
            a.dead = true;
            state.pickups.push({ kind: 'meat', x: a.x, y: a.y });
            state.pickups.push({ kind: 'meat', x: a.x + 12, y: a.y + 6 });
            addMessage(state, a.kind === 'deer' ? 'You brought down a deer — meat for the fire.' : 'You caught a rabbit — meat for the fire.');
            addFloat(state, a.x, a.y - 24, '+meat', '#e8a87c');
          } else {
            addFloat(state, a.x, a.y - 24, crit ? `CRIT -${dmg}` : `-${dmg}`, crit ? '#ffd23e' : '#ff8a80');
          }
          if (crit) events |= EVENT_CRIT;
        }
        state.animals = state.animals.filter((a) => !a.dead);
      }
      if (!hitOne) addFloat(state, p.x, p.y - 26, 'Swing!', '#ffffff');
    }
    state.wolves = state.wolves.filter((w) => !w.dead);

    if (p.shootCd > 0) p.shootCd -= dt;
    if (act.shoot && p.hasBow && p.shootCd <= 0 && state.inv.arrows > 0) {
      p.shootCd = PLAYER.shootCooldown;
      state.inv.arrows -= 1;
      const dx = act.shootX - p.x;
      const dy = act.shootY - p.y;
      const d = Math.hypot(dx, dy) || 1;
      state.arrows.push({
        x: p.x + (dx / d) * 20, y: p.y - 6 + (dy / d) * 20,
        px: p.x, py: p.y,
        vx: (dx / d) * BOW.speed, vy: (dy / d) * BOW.speed,
        traveled: 0, damage: BOW.damage,
      });
      events |= EVENT_SHOOT;
    }

    // Craft / eat / cook keys.
    if (act.craft) {
      if (craft(state, act.craft)) events |= EVENT_CRAFT;
    }
    if (act.eat) {
      if (eat(state)) events |= EVENT_EAT;
    }
    if (act.cook) {
      if (cook(state)) events |= EVENT_CRAFT;
    }
    if (act.feed) {
      feedFire(state);
    }

    // Hunger and health.
    if (!demo) {
      p.hunger = Math.max(0, p.hunger - STATS.hungerDrainPerSecond * dt);
      if (p.hunger <= 0) p.health -= STATS.starvePerSecond * dt;
      else if (p.hunger >= STATS.hungerRegenAbove && p.health < STATS.healthMax) p.health = Math.min(STATS.healthMax, p.health + STATS.regenPerSecond * dt);
      const shelter = nearestStructure(state, 'shelter', p.x, p.y, 64);
      if (shelter && p.health < STATS.healthMax) p.health = Math.min(STATS.healthMax, p.health + STATS.shelterHealPerSecond * dt);
      if (p.health <= 0) {
        p.health = 0;
        state.over = true;
        events |= EVENT_OVER;
      }
    }

    // Campfires burn down.
    for (const s of state.structures) {
      if (s.kind === 'campfire' && s.lit) {
        s.fuel -= dt;
        if (s.fuel <= 0) {
          s.lit = false;
          addMessage(state, 'The campfire burned out — feed it wood.');
        }
        if (state.random() < dt * 6) {
          state.particles.push({ x: s.x + (state.random() - 0.5) * 10, y: s.y - 14, vx: (state.random() - 0.5) * 8, vy: -34 - state.random() * 20, life: 1.2, maxLife: 1.2, color: 'rgba(200,200,200,0.35)', size: 3 + state.random() * 3, kind: 'smoke' });
        }
        if (state.fx() < dt * 5) {
          state.particles.push({
            x: s.x + (state.fx() - 0.5) * 9,
            y: s.y - 16,
            vx: (state.fx() - 0.5) * 26,
            vy: -42 - state.fx() * 30,
            life: 0.55 + state.fx() * 0.5,
            maxLife: 1.05,
            color: 'rgba(255,176,86,0.95)',
            size: 1.3 + state.fx() * 1.1,
            phase: 0,
            kind: 'ember',
          });
        }
      }
    }

    // Berry bushes regrow.
    for (const r of state.resources) {
      if (r.hits <= 0 && r.regrow > 0) {
        r.regrow -= dt;
        if (r.regrow <= 0) {
          r.hits = r.maxHits;
          r.regrow = 0;
        }
      }
    }

    // Pickups: walk over meat to take it.
    for (const pk of state.pickups) {
      if (!pk.taken && Math.hypot(pk.x - p.x, pk.y - p.y) < 26) {
        pk.taken = true;
        state.inv.meat += 1;
        addFloat(state, pk.x, pk.y - 18, '+1 meat', '#e8a87c');
        events |= EVENT_PICKUP;
      }
    }
    state.pickups = state.pickups.filter((pk) => !pk.taken);

    const fxr = state.fx;
    for (const a of state.animals) {
      a.px = a.x;
      a.py = a.y;
      const dPlayer = Math.hypot(p.x - a.x, p.y - a.y);
      a.timer -= dt;
      const fleeing = dPlayer < a.alert || (a.runUntil || 0) > state.time;
      if (fleeing) {
        const ang = Math.atan2(a.y - p.y, a.x - p.x);
        a.vx = Math.cos(ang) * a.speed * 1.7;
        a.vy = Math.sin(ang) * a.speed * 1.7;
        a.moving = true;
      } else {
        if (a.timer <= 0) {
          a.timer = 1.4 + fxr() * 2.6;
          const ang = fxr() * Math.PI * 2;
          const idle = fxr() < 0.35;
          a.vx = idle ? 0 : Math.cos(ang) * a.speed * 0.45;
          a.vy = idle ? 0 : Math.sin(ang) * a.speed * 0.45;
        }
        a.moving = Math.abs(a.vx) + Math.abs(a.vy) > 2;
      }
      const nx = a.x + a.vx * dt;
      const ny = a.y + a.vy * dt;
      if (walkable(state, nx, ny)) {
        a.x = nx;
        a.y = ny;
      } else {
        a.vx = -a.vx;
        a.vy = -a.vy;
        a.timer = 0;
      }
      if (Math.abs(a.vx) > 2) a.dir = a.vx < 0 ? -1 : 1;
      a.phase += dt * (a.moving ? 9 : 2.5);
    }

    // Crabs scuttle on the sand, never in the way, never hunted.
    for (const c of state.crabs) {
      c.px = c.x;
      c.py = c.y;
      c.timer -= dt;
      if (c.timer <= 0) {
        c.timer = 1 + state.fx() * 2.5;
        const a = state.fx() * Math.PI * 2;
        c.vx = Math.cos(a) * 24;
        c.vy = Math.sin(a) * 24;
      }
      const nx = c.x + c.vx * dt;
      const ny = c.y + c.vy * dt;
      if (tileAt(state, nx, ny) === TERRAIN.sand) {
        c.x = nx;
        c.y = ny;
      } else {
        c.vx = -c.vx;
        c.vy = -c.vy;
        c.timer = 0;
      }
      if (Math.abs(c.vx) > 2) c.dir = c.vx < 0 ? -1 : 1;
      c.phase += dt * 8;
    }

    if (state.fx() < dt * 0.04) {
      const a = state.fx() * Math.PI * 2;
      const jx = 0.95 + state.fx() * 0.15;
      const wx = (WORLD.cols * TILE) / 2 + Math.cos(a) * 760 * jx;
      const wy = (WORLD.rows * TILE) / 2 + Math.sin(a) * 580 * jx;
      if (tileAt(state, wx, wy) === TERRAIN.water) {
        state.particles.push({ x: wx, y: wy, vx: 0, vy: -26, life: 2.2, maxLife: 2.2, size: 5, phase: 0, color: 'rgba(240,248,255,0.9)', kind: 'spout' });
      }
    }

    for (const w of state.wolves) {
      if (w.attackCd > 0) w.attackCd -= dt;
      if (w.flashT > 0) w.flashT -= dt;
      if (w.knockT > 0) {
        w.knockT -= dt;
        continue; // staggered: a knocked-back wolf stands still for a beat
      }
      if (w.state === 'flee') {
        const d = Math.hypot(w.x - p.x, w.y - p.y) || 1;
        w.x += ((w.x - p.x) / d) * w.speed * 1.25 * dt;
        w.y += ((w.y - p.y) / d) * w.speed * 1.25 * dt;
        if (state.phase === 'day' && state.time > (w.fleeUntil || 0)) {
          // gone with the dawn
        }
        continue;
      }
      const fire = nearestStructure(state, 'campfire', w.x, w.y, WOLF.fireKeepAway + 60);
      const dFire = fire && fire.lit ? Math.hypot(w.x - fire.x, w.y - fire.y) : Infinity;
      const dPlayer = Math.hypot(p.x - w.x, p.y - w.y);
      if (dFire < WOLF.fireKeepAway) {
        // Circle the firelight, waiting for an opening.
        w.state = 'circle';
        const a = Math.atan2(w.y - fire.y, w.x - fire.x) + dt * 0.35;
        const r = WOLF.fireKeepAway + 14;
        w.x = fire.x + Math.cos(a) * r;
        w.y = fire.y + Math.sin(a) * r;
      } else {
        w.state = 'hunt';
        const d = dPlayer || 1;
        w.x += ((p.x - w.x) / d) * w.speed * dt;
        w.y += ((p.y - w.y) / d) * w.speed * dt;
        if (dPlayer < WOLF.biteRange && w.attackCd <= 0 && p.invuln <= 0 && !demo) {
          w.attackCd = WOLF.attackCooldown;
          p.health -= w.damage;
          p.invuln = PLAYER.invulnerable;
          const ka = Math.atan2(p.y - w.y, p.x - w.x);
          p.x += Math.cos(ka) * 16;
          p.y += Math.sin(ka) * 16;
          burst(state, p.x, p.y - 10, '#e5534b', 8, 70);
          addFloat(state, p.x, p.y - 26, `-${w.damage}`, '#ff8a80');
          addMessage(state, 'A wolf bites you!');
          events |= EVENT_HIT;
          if (p.health <= 0) {
            p.health = 0;
            state.over = true;
            events |= EVENT_OVER;
          }
        }
      }
    }
    // Wolves that fled far away leave.
    state.wolves = state.wolves.filter((w) => Math.hypot(w.x - p.x, w.y - p.y) < 900);

    for (const a of state.arrows) {
      a.px = a.x;
      a.py = a.y;
      a.x += a.vx * dt;
      a.y += a.vy * dt;
      a.traveled += BOW.speed * dt;
      const angle = Math.atan2(a.vy, a.vx);
      for (const w of state.wolves) {
        if (Math.hypot(w.x - a.x, w.y - a.y) <= (w.radius || WOLF.radius) + 7) {
          events |= hitWolf(state, w, a.damage, angle);
          a.dead = true;
          break;
        }
      }
      if (!a.dead) {
        for (const an of state.animals) {
          if (Math.hypot(an.x - a.x, an.y - a.y) > 14) continue;
          const { dmg, crit } = rollHit(state, a.damage);
          an.hp -= dmg;
          an.runUntil = state.time + 4;
          burst(state, an.x, an.y - 6, crit ? '#ffd23e' : '#e5534b', crit ? 12 : 8, crit ? 100 : 70);
          if (an.hp <= 0) {
            an.dead = true;
            state.pickups.push({ kind: 'meat', x: an.x, y: an.y });
            state.pickups.push({ kind: 'meat', x: an.x + 12, y: an.y + 6 });
            addMessage(state, an.kind === 'deer' ? 'You brought down a deer — meat for the fire.' : 'You caught a rabbit — meat for the fire.');
            addFloat(state, an.x, an.y - 24, '+meat', '#e8a87c');
          } else {
            addFloat(state, an.x, an.y - 24, crit ? `CRIT -${dmg}` : `-${dmg}`, crit ? '#ffd23e' : '#ff8a80');
          }
          if (crit) events |= EVENT_CRIT;
          a.dead = true;
          break;
        }
        state.animals = state.animals.filter((an) => !an.dead);
      }
      if (!a.dead && a.traveled >= BOW.range) a.dead = true;
      if (a.x < 0 || a.y < 0 || a.x > WORLD.cols * TILE || a.y > WORLD.rows * TILE) a.dead = true;
    }
    state.arrows = state.arrows.filter((a) => !a.dead);
    state.wolves = state.wolves.filter((w) => !w.dead);

    const par = state.parrot;
    par.px = par.x;
    par.py = par.y;
    par.phase += dt * (par.perched ? 2 : 10);
    if (par.squawkCd > 0) par.squawkCd -= dt;
    const nearWolf = state.wolves.find((w) => w.state !== 'flee' && Math.hypot(w.x - p.x, w.y - p.y) < 260);
    if (nearWolf && par.squawkCd <= 0) {
      par.squawkCd = 6;
      addFloat(state, par.x, par.y - 22, 'Squawk! 🦜', '#7ee787');
      events |= EVENT_SQUAWK;
    }
    const ease = 1 - Math.exp(-dt * 7);
    if (p.moving) {
      par.idleTime = 0;
      par.perched = false;
      const dx = p.x - p.dirX * 34 - par.x;
      const dy = p.y - p.dirY * 30 - 14 - par.y;
      if (Math.hypot(dx, dy) > 3) {
        par.x += dx * ease;
        par.y += dy * ease;
      }
    } else {
      par.idleTime += dt;
      if (par.idleTime > 2 && !par.perched) {
        const dx = p.x + 11 - par.x;
        const dy = p.y - 14 - par.y;
        if (Math.hypot(dx, dy) > 3) {
          par.x += dx * ease;
          par.y += dy * ease;
        } else par.perched = true;
      }
      if (par.perched) {
        par.x = p.x + 11;
        par.y = p.y - 14;
      }
    }
    if (Math.abs(p.x - par.x) > 12) par.dir = p.x >= par.x ? 1 : -1;

    const fx = state.fx;
    if (state.phase === 'night') {
      if (fx() < dt * 3.2) {
        state.particles.push({
          x: p.x + (fx() - 0.5) * 620,
          y: p.y + (fx() - 0.5) * 380,
          vx: (fx() - 0.5) * 14, vy: -4 - fx() * 8,
          life: 2.4 + fx() * 1.2, maxLife: 3.6,
          size: 1.6 + fx() * 1.2, phase: fx() * Math.PI * 2,
          color: 'rgba(214,255,150,0.95)', kind: 'firefly',
        });
      }
    } else if (fx() < dt * 0.5) {
      // A butterfly rises off a flower near the survivor.
      let flower = null;
      let seen = 0;
      for (const f of state.flowers) {
        if (Math.abs(f.x - p.x) > 320 || Math.abs(f.y - p.y) > 210) continue;
        seen += 1;
        if (fx() < 1 / seen) flower = f;
      }
      state.particles.push({
        x: (flower ? flower.x : p.x) + (fx() - 0.5) * 34,
        y: (flower ? flower.y : p.y) - 10 - fx() * 18,
        vx: (fx() - 0.5) * 30, vy: -1 - fx() * 3,
        life: 4.5 + fx() * 3, maxLife: 7.5,
        size: 2.2 + fx() * 1.1, phase: fx() * Math.PI * 2,
        color: ['#ffe27a', '#ff9ec4', '#f2f6ff'][Math.floor(fx() * 3) % 3], kind: 'butterfly',
      });
    }
    if (state.phase !== 'night' && fx() < dt * 0.32) {
      state.particles.push({
        x: p.x + (fx() - 0.5) * 640, y: p.y - 210 - fx() * 90,
        vx: 16 + fx() * 12, vy: 16 + fx() * 14,
        life: 9, maxLife: 9, size: 3.2, phase: fx() * Math.PI * 2,
        color: 'rgba(206,168,88,0.9)', kind: 'leaf',
      });
    }
    if (state.rain) {
      for (let i = 0; i < 3; i += 1) {
        state.particles.push({
          x: p.x + (state.random() - 0.5) * 760, y: p.y - 240 - state.random() * 60,
          vx: -30, vy: 420, life: 0.7, maxLife: 0.7, color: 'rgba(170,200,230,0.5)', size: 1.5, kind: 'rain',
        });
      }
    }
    for (const pt of state.particles) {
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.life -= dt;
    }
    state.particles = state.particles.filter((pt) => pt.life > 0);
    for (const f of state.floats) {
      f.y -= 22 * dt;
      f.life -= dt;
    }
    state.floats = state.floats.filter((f) => f.life > 0);
    for (const m of state.messages) m.life -= dt;
    state.messages = state.messages.filter((m) => m.life > 0);

    return events;
  }

  
  function blockedBy(state, px, py) {
    for (const r of state.resources) {
      if (r.hits <= 0) continue;
      const rad = r.kind === 'tree' ? 11 : r.kind === 'rock' ? 12 : r.kind === 'bush' ? 9 : 0;
      if (rad > 0 && Math.hypot(r.x - px, r.y - py) < rad) return true;
    }
    for (const s of state.structures) {
      if (Math.hypot(s.x - px, s.y - py) < 18) return true;
    }
    return false;
  }

  
  function resolveOverlap(state) {
    const p = state.player;
    const pushOut = (cx, cy, rad) => {
      const dx = p.x - cx;
      const dy = p.y - cy;
      const d = Math.hypot(dx, dy);
      if (d < rad && d > 0.001) {
        p.x = cx + (dx / d) * rad;
        p.y = cy + (dy / d) * rad;
      } else if (d <= 0.001) {
        p.x = cx + rad;
      }
    };
    for (const r of state.resources) {
      if (r.hits <= 0) continue;
      const rad = r.kind === 'tree' ? 11 : r.kind === 'rock' ? 12 : r.kind === 'bush' ? 9 : 0;
      if (rad > 0) pushOut(r.x, r.y, rad);
    }
    for (const s of state.structures) pushOut(s.x, s.y, 18);
  }
}

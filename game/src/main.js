import { BEST_KEY, DAY, STEP } from './config.js';
import { createWorld, EVENT_CHOP, EVENT_CRAFT, EVENT_CRIT, EVENT_EAT, EVENT_HIT, EVENT_OVER, EVENT_PICKUP, EVENT_SHOOT, EVENT_SQUAWK, EVENT_THUNDER, EVENT_WIN, EVENT_WOLF } from './world.js';
import { ACTION_CONFIRM, ACTION_PAUSE, createInput } from './input.js';
import { createHud } from './hud.js';
import { createSound } from './sound.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE, SCREEN_WON } from './render.js';
import { stageShot } from './shots.js';


const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(seed);
const renderer = createRenderer(canvas);
const scaleParam = Number.parseFloat(params.get('scale') ?? '');
if (Number.isFinite(scaleParam) && scaleParam > 0) renderer.setScale(scaleParam, true);
if (params.get('debug') !== null) window.__emberfall = { world, renderer };
const sound = createSound();
let pendingCraft = null;
let pendingEat = false;
let pendingCook = false;
const hud = createHud(
  (name) => {
    pendingCraft = name;
  },
  () => {
    pendingEat = true;
  },
  () => {
    pendingCook = true;
  },
);

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
  }
}

function runShot(name) {
  const scene = stageShot(name, world);
  hud.update(world.state);
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, scene.best);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas, {
    onPointerDown: () => sound.unlock(),
  });
  let screen = SCREEN_TITLE;
  let best = readBest();
  let wonAck = false;
  let accumulator = 0;
  let last = performance.now();

  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    world.reset();
    wonAck = false;
    accumulator = 0;
    screen = SCREEN_PLAY;
    sound.startMusic();
    announce('Playing. Gather wood and stone, build a campfire before nightfall.');
  }

  function endGame() {
    screen = SCREEN_OVER;
    if (world.state.day > best) {
      best = world.state.day;
      saveBest(best);
    }
    announce(`Game over. You survived ${world.state.day} days. Best ${best}.`);
  }

  function handleEvents(events) {
    if (events & EVENT_PICKUP) sound.pickup();
    if (events & EVENT_CHOP) sound.chop();
    if (events & EVENT_CRAFT) sound.craft();
    if (events & EVENT_EAT) sound.eat();
    if (events & EVENT_HIT) sound.hurt();
    if (events & EVENT_WOLF) sound.wolf();
    if (events & EVENT_THUNDER) sound.thunder();
    if (events & EVENT_SHOOT) sound.shoot();
    if (events & EVENT_CRIT) sound.crit();
    if (events & EVENT_SQUAWK) sound.squawk();
    if (events & EVENT_WIN) {
      sound.win();
      screen = SCREEN_WON;
    }
    if (events & EVENT_OVER) endGame();
  }

  function step(actions) {
    if (screen === SCREEN_TITLE) {
      world.step(world.state, STEP, {}, true);
      if (world.state.clock > 88) world.setClock(world.state, 20);
      return;
    }
    const move = input.move();
    const click = input.takeClick();
    const shoot = input.takeShoot();
    const act = {
      dx: move.x,
      dy: move.y,
      use: input.useHeld,
      attack: Boolean(actions & ACTION_CONFIRM) && screen === SCREEN_PLAY && (world.state.player.hasSpear || world.state.player.hasAxe),
      craft: input.takeCraft() || pendingCraft,
      eat: input.takeEat() || pendingEat,
      cook: input.takeCook() || pendingCook,
      feed: input.takeFeed(),
      clicked: false,
      shoot: false,
      shootX: 0,
      shootY: 0,
    };
    pendingCraft = null;
    pendingEat = false;
    pendingCook = false;
    if (click) {
      act.clicked = true;
      const cam = renderer.camera(world.state);
      const scale = renderer.scale();
      act.clickWorldX = cam.x + (click.x * click.scaleX) / (cam.zoom * scale);
      act.clickWorldY = cam.y + (click.y * click.scaleY) / (cam.zoom * scale);
    }
    if (shoot) {
      act.shoot = true;
      if (shoot === 'facing') {
        // No mouse position yet: loose the arrow straight ahead.
        const p = world.state.player;
        act.shootX = p.x + p.dirX * 120;
        act.shootY = p.y + p.dirY * 120;
      } else {
        const cam = renderer.camera(world.state);
        const scale = renderer.scale();
        act.shootX = cam.x + (shoot.x * shoot.scaleX) / (cam.zoom * scale);
        act.shootY = cam.y + (shoot.y * shoot.scaleY) / (cam.zoom * scale);
      }
    }
    const events = world.step(world.state, STEP, act, false);
    handleEvents(events);
    if (world.state.won && !wonAck && screen === SCREEN_PLAY) screen = SCREEN_WON;
  }

  let frameEma = 16.7;
  let framesSeen = 0;
  let nextTune = 0;

  function tuneResolution(now, frameMs) {
    framesSeen += 1;
    if (framesSeen < 30) return; // ignore startup: the first frames carry the terrain bake
    frameEma += (Math.min(frameMs, 60) - frameEma) * 0.08;
    if (now < nextTune) return;
    nextTune = now + 900;
    const current = renderer.scale();
    if (frameEma > 21 && current > 1.01) renderer.setScale(current - 0.25);
    else if (frameEma < 12 && current < 1.99) renderer.setScale(current + 0.25);
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const frameMs = now - last;
    accumulator += Math.min(frameMs / 1000, MAX_FRAME);
    last = now;
    tuneResolution(now, frameMs);
    const actions = input.takeActions();
    if (actions & ACTION_CONFIRM) {
      sound.unlock();
      if (screen === SCREEN_TITLE || screen === SCREEN_OVER) startGame();
      else if (screen === SCREEN_WON) {
        wonAck = true;
        screen = SCREEN_PLAY;
      } else if (screen === SCREEN_PAUSED) screen = SCREEN_PLAY;
    } else if (actions & ACTION_PAUSE) {
      if (screen === SCREEN_PLAY) {
        screen = SCREEN_PAUSED;
        announce('Paused.');
      } else if (screen === SCREEN_PAUSED) screen = SCREEN_PLAY;
    }
    let alpha = 1;
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        step(actions);
        accumulator -= STEP;
      }
      alpha = Math.max(0, Math.min(1, accumulator / STEP));
    } else {
      accumulator = 0;
    }
    hud.update(world.state);
    renderer.draw(world.state, screen, best, alpha, world.state.time + accumulator);
  }

  // M mutes the synthesised sound without pausing anything.
  window.addEventListener('keydown', (event) => {
    if (event.code === 'KeyM' && !event.repeat) {
      sound.setEnabled(!sound.enabled);
      announce(sound.enabled ? 'Sound on.' : 'Sound off.');
    }
  });

  window.addEventListener('resize', () => {
    renderer.resize();
    frameEma = 16.7;
    framesSeen = 0;
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Emberfall Isle. Press Space or click to start.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();

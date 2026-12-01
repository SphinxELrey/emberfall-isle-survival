
export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;

const UP = new Set(['ArrowUp', 'KeyW']);
const DOWN = new Set(['ArrowDown', 'KeyS']);
const LEFT = new Set(['ArrowLeft', 'KeyA']);
const RIGHT = new Set(['ArrowRight', 'KeyD']);
const CONFIRM = new Set(['Space', 'Enter']);
const PAUSE = new Set(['KeyP', 'Escape']);

export function createInput(canvas, hooks) {
  const keys = { up: false, down: false, left: false, right: false, use: false };
  let actions = 0;
  let craftKey = null;
  let eatKey = false;
  let cookKey = false;
  let feedKey = false;
  let click = null;
  let shoot = null;
  let lastMouse = null;

  function codeToKey(code) {
    if (UP.has(code)) return 'up';
    if (DOWN.has(code)) return 'down';
    if (LEFT.has(code)) return 'left';
    if (RIGHT.has(code)) return 'right';
    if (code === 'KeyE') return 'use';
    return null;
  }

  window.addEventListener('keydown', (event) => {
    const key = codeToKey(event.code);
    if (key) {
      keys[key] = true;
      event.preventDefault();
      return;
    }
    if (CONFIRM.has(event.code)) {
      if (!event.repeat) actions |= ACTION_CONFIRM;
      event.preventDefault();
    } else if (PAUSE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_PAUSE;
      event.preventDefault();
    } else if (event.code === 'KeyF' && !event.repeat) {
      eatKey = true;
      event.preventDefault();
    } else if (event.code === 'KeyC' && !event.repeat) {
      cookKey = true;
      event.preventDefault();
    } else if (event.code === 'KeyR' && !event.repeat) {
      feedKey = true;
      event.preventDefault();
    } else if (event.code === 'KeyQ' && !event.repeat) {
      shoot = lastMouse ? { ...lastMouse } : 'facing';
      event.preventDefault();
    } else if (event.code === 'Digit1' && !event.repeat) craftKey = 'campfire';
    else if (event.code === 'Digit2' && !event.repeat) craftKey = 'torch';
    else if (event.code === 'Digit3' && !event.repeat) craftKey = 'shelter';
    else if (event.code === 'Digit4' && !event.repeat) craftKey = 'spear';
    else if (event.code === 'Digit5' && !event.repeat) craftKey = 'bow';
    else if (event.code === 'Digit6' && !event.repeat) craftKey = 'axe';
  });
  window.addEventListener('keyup', (event) => {
    const key = codeToKey(event.code);
    if (key) keys[key] = false;
  });
  window.addEventListener('blur', () => {
    keys.up = keys.down = keys.left = keys.right = keys.use = false;
  });

  canvas.addEventListener('pointermove', (event) => {
    const rect = canvas.getBoundingClientRect();
    lastMouse = {
      x: event.clientX - rect.left,
      y: event.clientY - rect.top,
      scaleX: canvas.width / rect.width,
      scaleY: canvas.height / rect.height,
    };
  });
  canvas.addEventListener('pointerdown', (event) => {
    const rect = canvas.getBoundingClientRect();
    const pos = {
      x: event.clientX - rect.left,
      y: event.clientY - rect.top,
      scaleX: canvas.width / rect.width,
      scaleY: canvas.height / rect.height,
    };
    lastMouse = pos;
    if (event.button === 2) {
      shoot = pos;
      event.preventDefault();
      return;
    }
    click = pos;
    if (hooks && hooks.onPointerDown) hooks.onPointerDown();
  });
  // No menu on right-click: it is the shoot button.
  canvas.addEventListener('contextmenu', (event) => event.preventDefault());

  return {
    
    move() {
      const x = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
      const y = (keys.down ? 1 : 0) - (keys.up ? 1 : 0);
      const len = Math.hypot(x, y);
      return len > 0 ? { x: x / len, y: y / len } : { x: 0, y: 0 };
    },
    get useHeld() {
      return keys.use;
    },
    
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
    takeCraft() {
      const c = craftKey;
      craftKey = null;
      return c;
    },
    takeEat() {
      const e = eatKey;
      eatKey = false;
      return e;
    },
    takeCook() {
      const c = cookKey;
      cookKey = false;
      return c;
    },
    takeFeed() {
      const f = feedKey;
      feedKey = false;
      return f;
    },
    
    takeClick() {
      const c = click;
      click = null;
      return c;
    },
    
    takeShoot() {
      const s = shoot;
      shoot = null;
      return s;
    },
  };
}

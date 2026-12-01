
import { COSTS, CRAFT_NAMES, DAY } from './config.js';

const INV = [
  { key: 'wood', icon: '🪵', name: 'Wood' },
  { key: 'stone', icon: '🪨', name: 'Stone' },
  { key: 'berry', icon: '🫐', name: 'Berries' },
  { key: 'fiber', icon: '🌾', name: 'Fiber' },
  { key: 'arrows', icon: '🏹', name: 'Arrows' },
  { key: 'meat', icon: '🍖', name: 'Raw meat' },
  { key: 'roast', icon: '🍗', name: 'Roast' },
];

const PHASE_TEXT = {
  day: ['☀️', 'Daytime'],
  dusk: ['🌇', 'Dusk — wolves soon'],
  night: ['🌙', 'Night — stay by the fire'],
  dawn: ['🌅', 'Dawn'],
};

export function createHud(onCraft, onEat, onCook) {
  const $ = (id) => document.getElementById(id);
  const healthFill = $('health-fill');
  const healthNum = $('health-num');
  const hungerFill = $('hunger-fill');
  const hungerNum = $('hunger-num');
  const dayLabel = $('day-label');
  const phaseIcon = $('phase-icon');
  const phaseLabel = $('phase-label');
  const timeMarker = $('time-marker');
  const timeTrack = $('time-track');
  const invEl = $('inventory');
  const objectiveEl = $('objective');
  const messagesEl = $('messages');
  const craftButtons = {};
  for (const name of Object.keys(COSTS)) {
    const btn = document.querySelector(`[data-craft="${name}"]`);
    if (btn) {
      craftButtons[name] = btn;
      btn.addEventListener('click', () => onCraft(name));
    }
  }
  const eatBtn = $('eat-btn');
  if (eatBtn) eatBtn.addEventListener('click', onEat);
  const cookBtn = $('cook-btn');
  if (cookBtn) cookBtn.addEventListener('click', onCook);

  let lastMessages = '';

  function objectiveFor(state) {
    if (state.over) return 'The isle claims another…';
    if (state.won) return 'Settled! You survived 5 days on Emberfall Isle.';
    const hasFire = state.structures.some((s) => s.kind === 'campfire');
    const hasShelter = state.structures.some((s) => s.kind === 'shelter');
    if (!hasFire) return 'Gather wood & stone — build a campfire before nightfall.';
    if (!hasShelter) return 'The fire is lit. Gather fiber & wood for a shelter.';
    if (!state.player.hasSpear && !state.player.hasBow && !state.player.hasAxe) return 'Shelter up. Craft a spear, a bow or an axe — the wolves are coming.';
    return `Survive until Day ${DAY.winDay + 1} to settle the isle.`;
  }

  return {
    update(state) {
      const p = state.player;
      const hp = Math.max(0, Math.round(p.health));
      const hg = Math.max(0, Math.round(p.hunger));
      healthFill.style.width = `${hp}%`;
      healthNum.textContent = hp;
      hungerFill.style.width = `${hg}%`;
      hungerNum.textContent = hg;
      healthFill.classList.toggle('low', hp <= 25);
      hungerFill.classList.toggle('low', hg <= 25);

      dayLabel.textContent = `Day ${state.day}`;
      const [icon, label] = PHASE_TEXT[state.phase] || PHASE_TEXT.day;
      phaseIcon.textContent = icon;
      phaseLabel.textContent = label;
      const frac = state.clock / DAY.length;
      timeMarker.style.left = `${(frac * 100).toFixed(1)}%`;
      timeTrack.classList.toggle('night', state.phase === 'night' || state.phase === 'dusk');

      let invHtml = '';
      for (const item of INV) {
        const n = state.inv[item.key] || 0;
        invHtml += `<span class="chip${n === 0 ? ' empty' : ''}" title="${item.name}">${item.icon}<b>${n}</b></span>`;
      }
      if (p.hasTorch) invHtml += '<span class="chip" title="Torch">🔦<b>✓</b></span>';
      if (p.hasSpear) invHtml += '<span class="chip" title="Spear">🔱<b>✓</b></span>';
      if (p.hasBow) invHtml += '<span class="chip" title="Bow">🎯<b>✓</b></span>';
      if (p.hasAxe) invHtml += '<span class="chip" title="Axe">🪓<b>✓</b></span>';
      invEl.innerHTML = invHtml;

      objectiveEl.textContent = objectiveFor(state);

      const bowName = document.getElementById('bow-name');
      const bowCost = document.getElementById('bow-cost');
      if (bowName) bowName.textContent = p.hasBow ? '🏹 Arrows' : '🏹 Bow';
      if (bowCost) bowCost.textContent = p.hasBow ? '1🪵 1🪨' : '4🪵 2🌾';

      for (const name of Object.keys(craftButtons)) {
        const btn = craftButtons[name];
        // "owned" out, because it is also the arrow supply.
        const cost = name === 'bow' ? (p.hasBow ? COSTS.arrows : COSTS.bow) : COSTS[name];
        const afford = Object.keys(cost).every((k) => (state.inv[k] || 0) >= cost[k]);
        const owned = (name === 'torch' && p.hasTorch) || (name === 'spear' && p.hasSpear) || (name === 'axe' && p.hasAxe);
        btn.disabled = !afford || owned;
        btn.classList.toggle('owned', owned);
      }
      if (eatBtn) eatBtn.disabled = state.inv.berry + state.inv.roast + state.inv.meat <= 0;
      if (cookBtn) {
        const nearFire = state.structures.some((s) => s.kind === 'campfire' && s.lit && Math.hypot(s.x - p.x, s.y - p.y) < 90);
        cookBtn.disabled = !(nearFire && state.inv.meat > 0);
      }

      const msgHtml = state.messages.map((m) => `<div>${m.text}</div>`).join('');
      if (msgHtml !== lastMessages) {
        messagesEl.innerHTML = msgHtml;
        lastMessages = msgHtml;
      }
    },
  };
}


export function createSound() {
  let ctx = null;
  let enabled = true;

  function ensure() {
    if (!ctx) {
      try {
        ctx = new (window.AudioContext || window.webkitAudioContext)();
      } catch {
        ctx = null;
      }
    }
    if (ctx && ctx.state === 'suspended') ctx.resume();
    return ctx;
  }

  function tone(freq, dur, type, volume, slideTo) {
    if (!enabled) return;
    const ac = ensure();
    if (!ac) return;
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, ac.currentTime);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, ac.currentTime + dur);
    gain.gain.setValueAtTime(volume || 0.12, ac.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + dur);
    osc.connect(gain);
    gain.connect(ac.destination);
    osc.start();
    osc.stop(ac.currentTime + dur);
  }

  function noise(dur, volume, lowpass) {
    if (!enabled) return;
    const ac = ensure();
    if (!ac) return;
    const len = Math.floor(ac.sampleRate * dur);
    const buffer = ac.createBuffer(1, len, ac.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ac.createBufferSource();
    src.buffer = buffer;
    const filter = ac.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = lowpass || 1200;
    const gain = ac.createGain();
    gain.gain.setValueAtTime(volume || 0.15, ac.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + dur);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(ac.destination);
    src.start();
  }

  const PENTA = [523.25, 587.33, 659.25, 783.99, 880, 1046.5];
  const CHORDS = [[130.81, 196, 261.63], [110, 164.81, 220], [146.83, 220, 293.66], [164.81, 246.94, 329.63]];
  let musicWanted = false;
  let musicTimer = null;
  let musicBus = null;
  let musicPad = null;
  function musicNote(freq, dur, vol) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    const t = ctx.currentTime + 0.05;
    o.type = 'sine';
    o.frequency.value = freq;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.4);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g);
    g.connect(musicBus);
    o.start(t);
    o.stop(t + dur + 0.1);
  }
  function playChord(i) {
    if (musicPad) musicPad.forEach((o) => { try { o.stop(); } catch {  } });
    musicPad = [];
    const t = ctx.currentTime + 0.05;
    for (const f of CHORDS[i % CHORDS.length]) {
      for (const det of [0.998, 1.003]) {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = 'triangle';
        o.frequency.value = f * det;
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(0.5, t + 2.5);
        o.connect(g);
        g.connect(musicBus);
        o.start(t);
        musicPad.push(o);
      }
    }
  }
  function startMusic() {
    if (musicWanted) return;
    const ac = ensure();
    if (!ac) return;
    musicWanted = true;
    musicBus = ac.createGain();
    musicBus.gain.value = enabled ? 0.06 : 0;
    musicBus.connect(ac.destination);
    const len = ac.sampleRate * 3;
    const buf = ac.createBuffer(1, len, ac.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i += 1) d[i] = Math.random() * 2 - 1;
    const src = ac.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const lp = ac.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 420;
    const wg = ac.createGain();
    wg.gain.value = 0.25;
    const lfo = ac.createOscillator();
    lfo.frequency.value = 0.12;
    const lg = ac.createGain();
    lg.gain.value = 0.15;
    lfo.connect(lg);
    lg.connect(wg.gain);
    src.connect(lp);
    lp.connect(wg);
    wg.connect(musicBus);
    src.start();
    lfo.start();
    let chord = 0;
    let tick = 0;
    let note = 2;
    playChord(0);
    musicTimer = setInterval(() => {
      if (!enabled || !musicWanted) return;
      tick += 1;
      if (tick % 16 === 0) {
        chord += 1;
        playChord(chord);
      }
      if (Math.random() < 0.55) {
        note = Math.max(0, Math.min(PENTA.length - 1, note + (Math.random() < 0.5 ? -1 : 1) * (Math.random() < 0.25 ? 2 : 1)));
        musicNote(PENTA[note], 2.2, 0.5);
      }
    }, 500);
  }

  return {
    unlock() {
      ensure();
    },
    startMusic,
    setEnabled(v) {
      enabled = v;
      if (musicBus) musicBus.gain.value = v ? 0.06 : 0;
    },
    get enabled() {
      return enabled;
    },
    chop() {
      noise(0.09, 0.2, 900);
      tone(180, 0.08, 'triangle', 0.1, 90);
    },
    pickup() {
      tone(660, 0.09, 'sine', 0.12, 880);
      tone(880, 0.12, 'sine', 0.1, 1320);
    },
    craft() {
      tone(392, 0.1, 'triangle', 0.12);
      setTimeout(() => tone(523, 0.14, 'triangle', 0.12), 90);
    },
    eat() {
      tone(520, 0.08, 'sine', 0.1, 700);
      tone(700, 0.1, 'sine', 0.08, 900);
    },
    hurt() {
      tone(160, 0.22, 'sawtooth', 0.14, 70);
      noise(0.15, 0.12, 500);
    },
    wolf() {
      tone(220, 0.5, 'sawtooth', 0.05, 330);
    },
    thunder() {
      noise(0.9, 0.16, 220);
    },
    shoot() {
      noise(0.07, 0.14, 2600);
      tone(320, 0.12, 'triangle', 0.1, 90);
    },
    crit() {
      tone(1250, 0.07, 'square', 0.07, 1900);
      tone(1900, 0.12, 'sine', 0.08, 2400);
    },
    squawk() {
      tone(1800, 0.07, 'square', 0.06, 1200);
      setTimeout(() => tone(2200, 0.07, 'square', 0.06, 1400), 90);
    },
    win() {
      [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => tone(f, 0.22, 'triangle', 0.12), i * 130));
    },
    click() {
      tone(900, 0.05, 'sine', 0.06);
    },
  };
}

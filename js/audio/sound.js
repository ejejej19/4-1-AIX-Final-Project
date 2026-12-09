// 音效：WebAudio 播放 assets/sounds/*；檔案不存在時用合成音替代。
// 匯入時不碰任何瀏覽器 API（Node 測試可安全 import）。

const SCORE_THROTTLE_MS = 400;

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

// ---- 合成音 -------------------------------------------------
function tone(ac, out, { type = 'sine', freq = 440, to = null, start = 0, dur = 0.2, gain = 0.3, attack = 0.005 }) {
  const t0 = ac.currentTime + start;
  const osc = ac.createOscillator();
  const g = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (to) osc.frequency.exponentialRampToValueAtTime(to, t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(gain, t0 + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g).connect(out);
  osc.start(t0);
  osc.stop(t0 + dur + 0.05);
  return osc;
}

let noiseBuf = null;
function noise(ac, out, { start = 0, dur = 0.1, gain = 0.3, freq = 400 }) {
  if (!noiseBuf || noiseBuf.sampleRate !== ac.sampleRate) {
    noiseBuf = ac.createBuffer(1, Math.floor(ac.sampleRate * 0.5), ac.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const t0 = ac.currentTime + start;
  const src = ac.createBufferSource();
  src.buffer = noiseBuf;
  const f = ac.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.value = freq;
  const g = ac.createGain();
  g.gain.setValueAtTime(gain, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(f).connect(g).connect(out);
  src.start(t0);
  src.stop(t0 + dur + 0.05);
}

const NOTE = { C5: 523.25, E5: 659.25, G5: 783.99, C6: 1046.5, E6: 1318.5, G6: 1568 };

const SYNTH = {
  footsteps(ac, out) {
    for (let i = 0; i < 4; i++) {
      const s = i * 0.34;
      tone(ac, out, { freq: 110, to: 45, start: s, dur: 0.16, gain: 0.7 });
      noise(ac, out, { start: s, dur: 0.08, gain: 0.25, freq: 300 });
    }
  },
  caught(ac, out) {
    for (let i = 0; i < 6; i++) {
      tone(ac, out, { type: 'square', freq: i % 2 ? 620 : 880, start: i * 0.14, dur: 0.13, gain: 0.18 });
    }
    tone(ac, out, { type: 'sawtooth', freq: 140, start: 0, dur: 0.9, gain: 0.15 });
  },
  score(ac, out) {
    tone(ac, out, { freq: 1320, dur: 0.25, gain: 0.22 });
    tone(ac, out, { freq: 2640, dur: 0.15, gain: 0.06 });
  },
  penalty(ac, out) {
    tone(ac, out, { type: 'triangle', freq: 520, to: 140, dur: 0.5, gain: 0.3 });
  },
  levelStart(ac, out) {
    [NOTE.C5, NOTE.E5, NOTE.G5, NOTE.C6].forEach((f, i) => tone(ac, out, { type: 'triangle', freq: f, start: i * 0.09, dur: 0.3, gain: 0.22 }));
  },
  endingGood(ac, out) {
    [NOTE.C5, NOTE.E5, NOTE.G5, NOTE.C6, NOTE.E6, NOTE.G6].forEach((f, i) => tone(ac, out, { type: 'triangle', freq: f, start: i * 0.1, dur: 0.35, gain: 0.2 }));
    [NOTE.C5, NOTE.E5, NOTE.G5].forEach((f) => tone(ac, out, { type: 'sine', freq: f * 2, start: 0.65, dur: 1.0, gain: 0.12 }));
  },
  endingBad(ac, out) {
    // 「哇～哇～哇～哇～～」
    const notes = [392, 370, 349, 330];
    notes.forEach((f, i) => {
      const last = i === notes.length - 1;
      const osc = tone(ac, out, { type: 'sawtooth', freq: f, to: last ? f * 0.94 : null, start: i * 0.45, dur: last ? 1.1 : 0.4, gain: 0.16, attack: 0.04 });
      if (last) {
        const lfo = ac.createOscillator();
        const lg = ac.createGain();
        lfo.frequency.value = 6;
        lg.gain.value = 8;
        lfo.connect(lg).connect(osc.frequency);
        lfo.start(ac.currentTime + i * 0.45);
        lfo.stop(ac.currentTime + i * 0.45 + 1.2);
      }
    });
  },
};

export function createSound({ bus, config } = {}) {
  const paths = config?.ASSETS?.sounds || {};
  let ac = null;
  let master = null;
  let lp = null; // 讓合成音柔和一點
  let muted = false;
  let loadStarted = false;
  let lastScoreAt = -Infinity;
  const buffers = {};

  function context() {
    if (ac) return ac;
    const Ctor = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!Ctor) return null;
    try {
      ac = new Ctor();
      master = ac.createGain();
      master.gain.value = muted ? 0 : 0.8;
      master.connect(ac.destination);
      lp = ac.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 5000;
      lp.connect(master);
    } catch (err) {
      console.info('[sound] WebAudio 無法使用', err?.message || err);
      ac = null;
    }
    return ac;
  }

  async function loadOne(name, path) {
    try {
      const res = await fetch(path);
      if (!res.ok) return false;
      const data = await res.arrayBuffer();
      buffers[name] = await new Promise((resolve, reject) => {
        const pr = ac.decodeAudioData(data, resolve, reject);
        if (pr && typeof pr.then === 'function') pr.then(resolve, reject);
      });
      return true;
    } catch {
      return false;
    }
  }

  function loadAll() {
    if (loadStarted || !ac || typeof fetch !== 'function') return;
    loadStarted = true;
    const entries = Object.entries(paths);
    Promise.all(entries.map(([n, path]) => loadOne(n, path))).then((oks) => {
      const missing = entries.filter((_, i) => !oks[i]).map(([n]) => n);
      if (missing.length) console.info(`[sound] 找不到音檔，改用合成音：${missing.join(', ')}`);
    });
  }

  function unlock() {
    const a = context();
    if (!a) return;
    if (a.state === 'suspended') a.resume().catch(() => {});
    loadAll();
  }

  function play(name) {
    if (muted || !ac || ac.state === 'closed') return;
    try {
      const buf = buffers[name];
      if (buf) {
        const src = ac.createBufferSource();
        src.buffer = buf;
        src.connect(master);
        src.start();
      } else if (SYNTH[name]) {
        SYNTH[name](ac, lp);
      }
    } catch (err) {
      console.info('[sound] 播放失敗', name, err?.message || err);
    }
  }

  function setMuted(v) {
    muted = !!v;
    if (master && ac) {
      try { master.gain.setTargetAtTime(muted ? 0 : 0.8, ac.currentTime, 0.02); } catch { /* ignore */ }
    }
  }

  if (bus && typeof bus.on === 'function') {
    bus.on('npc:warning', () => play('footsteps'));
    bus.on('player:caught', () => play('caught'));
    bus.on('score:add', () => {
      const t = now();
      if (t - lastScoreAt < SCORE_THROTTLE_MS) return;
      lastScoreAt = t;
      play('score');
    });
    bus.on('score:penalty', () => play('penalty'));
    // 動作測試：每通過一個動作叮一聲，全部通過時播放開場音效
    bus.on('calibration:pass', ({ done, total } = {}) => play(done >= total ? 'levelStart' : 'score'));
    bus.on('phase:change', ({ phase } = {}) => { if (phase === 'level') play('levelStart'); });
    bus.on('game:end', ({ ending } = {}) => play(ending === 'fired' ? 'endingBad' : 'endingGood'));
  }

  return {
    unlock,
    play,
    setMuted,
    get muted() { return muted; },
  };
}

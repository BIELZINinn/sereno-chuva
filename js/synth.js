/*
 * Sereno — síntese dos sons.
 * Cada som é desenhado uma única vez num trecho que se repete sem emenda.
 * Depois disso o celular só toca o trecho: quase não gasta processador nem bateria.
 */
(function (root) {
  const SR = 32000;
  const TAU = Math.PI * 2;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const white = () => Math.random() * 2 - 1;

  /* ---------- utilidades ---------- */

  function biquad(type, freq, q) {
    let b0, b1, b2, a1, a2, x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    function set(f, Q) {
      const w = TAU * Math.min(f, SR * 0.45) / SR;
      const cos = Math.cos(w);
      const alpha = Math.sin(w) / (2 * Q);
      const a0 = 1 + alpha;
      if (type === "lp") { b0 = (1 - cos) / 2; b1 = 1 - cos; b2 = b0; }
      else if (type === "hp") { b0 = (1 + cos) / 2; b1 = -(1 + cos); b2 = b0; }
      else { b0 = alpha; b1 = 0; b2 = -alpha; }
      b0 /= a0; b1 /= a0; b2 /= a0;
      a1 = (-2 * cos) / a0;
      a2 = (1 - alpha) / a0;
    }
    set(freq, q || 0.707);
    const run = (x) => {
      const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
      x2 = x1; x1 = x; y2 = y1; y1 = y;
      return y;
    };
    run.set = set;
    return run;
  }

  function pinkGen() {
    let a = 0, b = 0, c = 0;
    return () => {
      const w = white();
      a = 0.99765 * a + w * 0.099046;
      b = 0.963 * b + w * 0.2965164;
      c = 0.57 * c + w * 1.0526913;
      return (a + b + c + w * 0.1848) * 0.22;
    };
  }

  function brownGen() {
    let last = 0;
    return () => {
      last = (last + 0.02 * white()) / 1.02;
      return last * 3.5;
    };
  }

  const stereo = (n) => [new Float32Array(n), new Float32Array(n)];

  /* Ruído contínuo com emenda invisível: o fim se funde com o começo. */
  function seamless(seconds, makeSample) {
    const n = Math.floor(seconds * SR);
    const f = Math.floor(0.5 * SR);
    const out = stereo(n);
    for (let c = 0; c < 2; c++) {
      const gen = makeSample(c);
      for (let i = 0; i < SR / 4; i++) gen(0);
      const tmp = new Float32Array(n + f);
      for (let i = 0; i < n + f; i++) tmp[i] = gen(i / SR);
      for (let i = 0; i < n; i++) out[c][i] = tmp[i];
      for (let i = 0; i < f; i++) {
        const k = i / f;
        out[c][i] = tmp[i] * Math.sqrt(k) + tmp[n + i] * Math.sqrt(1 - k);
      }
    }
    return out;
  }

  /* Soma um evento curto (gota, estalo, pio) dando a volta no final do trecho. */
  function stamp(buf, at, len, pan, amp, wave) {
    const n = buf[0].length;
    const start = Math.floor(at * SR);
    const count = Math.floor(len * SR);
    const l = Math.cos((pan + 1) * Math.PI / 4) * amp;
    const r = Math.sin((pan + 1) * Math.PI / 4) * amp;
    for (let i = 0; i < count; i++) {
      const v = wave(i / SR, i);
      const j = (start + i) % n;
      buf[0][j] += v * l;
      buf[1][j] += v * r;
    }
  }

  /* Iguala o volume de todos os sons e evita estouro. */
  function level(buf, rms) {
    let sum = 0;
    for (const ch of buf) for (let i = 0; i < ch.length; i++) sum += ch[i] * ch[i];
    const cur = Math.sqrt(sum / (buf[0].length * 2)) || 1;
    const g = rms / cur;
    for (const ch of buf) {
      for (let i = 0; i < ch.length; i++) {
        const v = ch[i] * g;
        const a = Math.abs(v);
        ch[i] = a < 0.7 ? v : Math.sign(v) * (0.7 + 0.28 * Math.tanh((a - 0.7) / 0.28));
      }
    }
    return buf;
  }

  /* ---------- gotas por superfície ---------- */

  function drop(buf, surface, at) {
    const pan = rnd(-0.95, 0.95);
    const amp = Math.pow(Math.random(), 2.4) * 0.9 + 0.05;
    if (surface === "zinco") {
      const f = rnd(700, 2600), f2 = f * rnd(1.55, 2.3), d = rnd(0.008, 0.03);
      stamp(buf, at, d * 5, pan, amp * 0.55, (t) =>
        Math.exp(-t / d) * (Math.sin(TAU * f * t) + 0.5 * Math.sin(TAU * f2 * t)) +
        (t < 0.0015 ? white() * 1.4 : 0));
    } else if (surface === "lona") {
      const bp = biquad("bp", rnd(180, 650), 1.4), d = rnd(0.008, 0.026);
      stamp(buf, at, d * 5, pan, amp * 2.6, (t) => bp(white()) * Math.exp(-t / d));
    } else if (surface === "vidro") {
      const bp = biquad("bp", rnd(2200, 5200), 3.5), d = rnd(0.002, 0.009);
      const ping = rnd(1700, 3400);
      stamp(buf, at, 0.045, pan, amp * 1.7, (t) =>
        bp(white()) * Math.exp(-t / d) + 0.12 * Math.sin(TAU * ping * t) * Math.exp(-t / 0.006));
    } else if (surface === "folhas") {
      const bp = biquad("bp", rnd(1200, 4200), 0.9), d = rnd(0.004, 0.018);
      stamp(buf, at, d * 5, pan, amp * 1.5, (t) => bp(white()) * Math.exp(-t / d) * Math.min(1, t / 0.0015));
    } else {
      /* água: o "plic" sobe de tom enquanto a bolha fecha */
      const f = rnd(600, 2400), d = rnd(0.006, 0.02), bend = rnd(8, 28);
      stamp(buf, at, d * 5, pan, amp * 0.45, (t) =>
        Math.sin(TAU * f * t * (1 + bend * t)) * Math.exp(-t / d) * Math.min(1, t / 0.0008));
    }
  }

  function dropsLayer(surface, perSecond, seconds, rms) {
    const buf = stereo(Math.floor(seconds * SR));
    const total = Math.floor(perSecond * seconds);
    for (let i = 0; i < total; i++) {
      const s = surface !== "agua" && Math.random() < 0.12 ? "agua" : surface;
      drop(buf, s, Math.random() * seconds);
    }
    return level(buf, rms);
  }

  /* ---------- trovão ---------- */

  function thunder(near) {
    const dur = near ? rnd(6.5, 8) : rnd(7, 9.5);
    const n = Math.floor(dur * SR);
    const buf = stereo(n);
    const rolls = [];
    const count = near ? 6 : 5;
    for (let i = 0; i < count; i++) {
      rolls.push({
        at: i === 0 ? (near ? 0.03 : 0.5) : rnd(0.2, dur * 0.6),
        amp: i === 0 ? 1 : rnd(0.25, 0.75),
        rise: near ? rnd(0.02, 0.12) : rnd(0.25, 0.7),
        fall: rnd(0.5, 1.7)
      });
    }
    for (let c = 0; c < 2; c++) {
      const brown = brownGen(), pink = pinkGen();
      const lp = biquad("lp", near ? 420 : 150, 0.8);
      const lp2 = biquad("lp", near ? 900 : 260, 0.7);
      const crackHp = biquad("hp", 1100, 0.7);
      let env = 0;
      for (let i = 0; i < n; i++) {
        const t = i / SR;
        if (i % 64 === 0) {
          env = 0;
          for (const r of rolls) {
            const x = t - r.at;
            if (x <= 0) continue;
            env += r.amp * (x < r.rise ? x / r.rise : Math.exp(-(x - r.rise) / r.fall));
          }
        }
        let v = lp2(lp(brown() * 1.6 + pink() * 0.5)) * env;
        if (near && t < 0.7) {
          const burst = Math.exp(-t / 0.16) * (Math.random() < 0.18 ? 1.6 : 0.45);
          v += crackHp(white()) * burst * 0.5;
        }
        const tail = Math.min(1, (dur - t) / 1.6);
        buf[c][i] = v * tail * Math.min(1, t / 0.008);
      }
    }
    return level(buf, near ? 0.17 : 0.1);
  }

  /* ---------- receitas ---------- */

  const RECIPES = {
    rainBed() {
      return level(seamless(11, () => {
        const pink = pinkGen();
        const hp = biquad("hp", 350, 0.6), lp = biquad("lp", 5200, 0.6);
        const ph = rnd(0, TAU);
        return (t) => lp(hp(white() * 0.35 + pink())) * (1 + 0.08 * Math.sin(TAU * t * 3 / 11 + ph));
      }), 0.12);
    },
    rainRoar() {
      return level(seamless(13, () => {
        const brown = brownGen(), pink = pinkGen();
        const lp = biquad("lp", 1400, 0.6), hp = biquad("hp", 60, 0.7);
        const ph = rnd(0, TAU);
        return (t) => hp(lp(brown() * 0.7 + pink() * 0.9)) * (1 + 0.14 * Math.sin(TAU * t * 2 / 13 + ph));
      }), 0.15);
    },
    drops_vidro: () => dropsLayer("vidro", 22, 12, 0.045),
    drops_zinco: () => dropsLayer("zinco", 55, 12, 0.065),
    drops_lona: () => dropsLayer("lona", 48, 12, 0.07),
    drops_folhas: () => dropsLayer("folhas", 90, 12, 0.06),
    drops_agua: () => dropsLayer("agua", 40, 12, 0.045),

    thunderFar: () => thunder(false),
    thunderNear: () => thunder(true),

    wind() {
      return level(seamless(20, (c) => {
        const pink = pinkGen(), brown = brownGen();
        const bp = biquad("bp", 400, 2.2), low = biquad("lp", 220, 0.7);
        const ph = c * 0.9;
        let k = 0, gust = 0;
        return (t) => {
          if (k++ % 128 === 0) {
            const a = Math.sin(TAU * t * 2 / 20 + ph);
            const b = Math.sin(TAU * t * 5 / 20 + ph * 2.3);
            gust = 0.55 + 0.3 * a + 0.15 * b;
            bp.set(260 + 420 * gust, 2.2);
          }
          return bp(pink()) * gust * 2.2 + low(brown()) * 0.35;
        };
      }), 0.1);
    },

    fire() {
      const secs = 14;
      const buf = seamless(secs, () => {
        const brown = brownGen(), lp = biquad("lp", 320, 0.7);
        const ph = rnd(0, TAU);
        return (t) => lp(brown()) * 0.22 * (1 + 0.3 * Math.sin(TAU * t * 9 / secs + ph));
      });
      for (let i = 0; i < secs * 11; i++) {
        const hp = biquad("hp", rnd(900, 3800), 0.9), d = rnd(0.0008, 0.006);
        stamp(buf, Math.random() * secs, d * 6, rnd(-0.6, 0.6), Math.pow(Math.random(), 4) * 1.3 + 0.03,
          (t) => hp(white()) * Math.exp(-t / d));
      }
      for (let i = 0; i < 9; i++) {
        const bp = biquad("bp", rnd(300, 900), 2), d = rnd(0.012, 0.03);
        stamp(buf, Math.random() * secs, 0.15, rnd(-0.4, 0.4), rnd(0.9, 2), (t) => bp(white()) * Math.exp(-t / d));
      }
      return level(buf, 0.065);
    },

    crickets() {
      const secs = 12;
      const buf = stereo(secs * SR);
      [[4350, 19, -0.7, 0.5], [4780, 15, 0.65, 0.34], [3900, 11, 0.1, 0.2]].forEach(([f, reps, pan, amp]) => {
        const period = secs / reps;
        const off = Math.random() * period;
        for (let r = 0; r < reps; r++) {
          const jitter = rnd(-0.03, 0.03);
          for (let p = 0; p < 4; p++) {
            stamp(buf, off + r * period + jitter + p * 0.033 + secs, 0.022, pan, amp,
              (t) => Math.sin(TAU * f * t) * Math.sin(Math.PI * t / 0.022));
          }
        }
      });
      return level(buf, 0.04);
    },

    frogs() {
      const secs = 14;
      const buf = stereo(secs * SR);
      [[-0.6, 520, 7, 0.7], [0.55, 390, 5, 0.9], [0.15, 780, 6, 0.35]].forEach(([pan, f, calls, amp]) => {
        for (let c = 0; c < calls; c++) {
          const at = (c + rnd(0.1, 0.7)) * secs / calls;
          const n = Math.random() < 0.5 ? 1 : 2;
          for (let k = 0; k < n; k++) {
            const len = rnd(0.16, 0.28), rate = rnd(38, 55);
            stamp(buf, at + k * 0.38, len, pan, amp, (t) => {
              const pulse = Math.pow(Math.max(0, Math.sin(TAU * rate * t)), 3);
              return (Math.sin(TAU * f * t) + 0.4 * Math.sin(TAU * f * 2.02 * t)) * pulse * Math.sin(Math.PI * t / len);
            });
          }
        }
      });
      return level(buf, 0.045);
    },

    owl() {
      const secs = 24;
      const buf = stereo(secs * SR);
      const hoot = (at, len, pan, amp) => {
        const breath = biquad("bp", 390, 8);
        let phase = 0;
        stamp(buf, at, len, pan, amp, (t) => {
          const f = 385 - 28 * (t / len) + 4 * Math.sin(TAU * 6 * t);
          phase += TAU * f / SR;
          return (Math.sin(phase) + 0.9 * breath(white())) * Math.pow(Math.sin(Math.PI * t / len), 1.4);
        });
      };
      [[3, -0.45, 0.8], [15, 0.5, 0.45]].forEach(([t, pan, amp]) => {
        for (let e = 0; e < 3; e++) {
          const wet = amp * Math.pow(0.28, e);
          hoot(t + e * 0.21, 0.34, pan * (e ? -1 : 1), wet);
          hoot(t + 0.62 + e * 0.21, 0.75, pan * (e ? -1 : 1), wet);
        }
      });
      return level(buf, 0.025);
    },

    stream() {
      const secs = 12;
      const buf = seamless(secs, () => {
        const pink = pinkGen(), lp = biquad("lp", 1500, 0.6), hp = biquad("hp", 250, 0.7);
        return () => hp(lp(pink())) * 0.12;
      });
      for (let i = 0; i < secs * 130; i++) {
        const f = rnd(350, 1500), d = rnd(0.006, 0.025), bend = rnd(10, 34);
        stamp(buf, Math.random() * secs, d * 5, rnd(-0.8, 0.8), Math.pow(Math.random(), 2) * 0.16,
          (t) => Math.sin(TAU * f * t * (1 + bend * t)) * Math.exp(-t / d) * Math.min(1, t / 0.002));
      }
      return level(buf, 0.06);
    },

    waves() {
      const secs = 27;
      const waves = [[0, 9.5, 1], [9.5, 8, 0.7], [17.5, 9.5, 0.88]];
      return level(seamless(secs, () => {
        const pink = pinkGen(), brown = brownGen();
        const lp = biquad("lp", 500, 0.6);
        let k = 0, env = 0;
        return (time) => {
          const t = time % secs;
          if (k++ % 128 === 0) {
            env = 0.12;
            for (const [at, len, amp] of waves) {
              const x = (t - at + secs) % secs;
              if (x < len) {
                const p = x / len;
                env += amp * (p < 0.42 ? Math.pow(p / 0.42, 2.2) : Math.pow(1 - (p - 0.42) / 0.58, 1.6));
              }
            }
            lp.set(280 + 3200 * Math.pow(Math.min(1, env), 2), 0.6);
          }
          return lp(pink() * 1.2 + brown() * 0.5) * env;
        };
      }), 0.11);
    },

    purr() {
      const secs = 16;
      return level(seamless(secs, () => {
        const brown = brownGen(), lp = biquad("lp", 420, 0.8), hp = biquad("hp", 45, 0.7);
        return (t) => {
          const breath = (t % 3.2) / 3.2;
          const inhale = breath < 0.44;
          const env = Math.sin(Math.PI * (inhale ? breath / 0.44 : (breath - 0.44) / 0.56));
          const rate = inhale ? 27 : 23;
          const pulse = Math.pow(0.5 + 0.5 * Math.sin(TAU * rate * t), 4);
          return hp(lp(brown() * 1.4 + white() * 0.12)) * pulse * (0.15 + env * (inhale ? 0.75 : 1));
        };
      }), 0.075);
    },

    fan() {
      return level(seamless(8, () => {
        const pink = pinkGen(), brown = brownGen(), lp = biquad("lp", 950, 0.7);
        return (t) => lp(pink() * 0.7 + brown() * 0.5) * (1 + 0.06 * Math.sin(TAU * 7 * t)) +
          0.018 * Math.sin(TAU * 110 * t) + 0.008 * Math.sin(TAU * 220 * t);
      }), 0.085);
    },

    brown() {
      return level(seamless(10, () => {
        const brown = brownGen(), lp = biquad("lp", 700, 0.6);
        return () => lp(brown());
      }), 0.11);
    },

    clock() {
      const buf = stereo(8 * SR);
      for (let s = 0; s < 8; s++) {
        const tick = s % 2 === 0;
        const bp = biquad("bp", tick ? 2600 : 1900, 5);
        const f = tick ? 1250 : 940;
        stamp(buf, s + 0.05, 0.08, 0.2, 1, (t) =>
          bp(white()) * Math.exp(-t / 0.006) * 2 + 0.25 * Math.sin(TAU * f * t) * Math.exp(-t / 0.012));
      }
      return level(buf, 0.014);
    },

    train() {
      const secs = 12;
      const buf = seamless(secs, () => {
        const brown = brownGen(), lp = biquad("lp", 190, 0.8);
        return () => lp(brown()) * 0.35;
      });
      for (let b = 0; b < 10; b++) {
        [0, 0.17, 0.52, 0.69].forEach((off, i) => {
          const bp = biquad("bp", rnd(190, 280), 2.2);
          stamp(buf, b * 1.2 + off, 0.14, i < 2 ? -0.25 : 0.2, i % 2 ? 0.65 : 0.9,
            (t) => bp(white()) * Math.exp(-t / 0.03));
        });
      }
      return level(buf, 0.06);
    },

    chimes() {
      const secs = 20;
      const buf = stereo(secs * SR);
      const notes = [880, 987.77, 1174.66, 1318.51, 1567.98, 1760];
      for (let g = 0; g < 5; g++) {
        const at = g * 4 + rnd(0, 2.2);
        const hits = 1 + Math.floor(rnd(0, 4));
        for (let h = 0; h < hits; h++) {
          const f = notes[Math.floor(rnd(0, notes.length))], pan = rnd(-0.6, 0.6);
          stamp(buf, at + h * rnd(0.12, 0.4), 3.2, pan, rnd(0.3, 0.8), (t) =>
            Math.min(1, t / 0.003) * (Math.sin(TAU * f * t) * Math.exp(-t / 0.9) +
            0.35 * Math.sin(TAU * f * 2.76 * t) * Math.exp(-t / 0.35)));
        }
      }
      return level(buf, 0.03);
    },

    birds() {
      const secs = 18;
      const buf = stereo(secs * SR);
      [[3400, -0.6, 9, 0.7], [2600, 0.55, 7, 0.55], [4300, 0.1, 6, 0.3]].forEach(([base, pan, songs, amp]) => {
        for (let s = 0; s < songs; s++) {
          const at = (s + rnd(0, 0.6)) * secs / songs;
          const notes = 2 + Math.floor(rnd(0, 5));
          const gap = rnd(0.09, 0.19);
          for (let k = 0; k < notes; k++) {
            const f0 = base * rnd(0.85, 1.18), sweep = rnd(-900, 1300), len = rnd(0.045, 0.11);
            let phase = 0;
            stamp(buf, at + k * gap, len, pan, amp, (t) => {
              const p = t / len;
              phase += TAU * (f0 + sweep * p + 220 * Math.sin(TAU * 34 * t)) / SR;
              return Math.sin(phase) * Math.pow(Math.sin(Math.PI * p), 1.5);
            });
          }
        }
      });
      return level(buf, 0.045);
    }
  };

  const api = { SR, render: (name) => RECIPES[name](), names: Object.keys(RECIPES) };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Synth = api;
})(this);

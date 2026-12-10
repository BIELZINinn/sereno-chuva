/*
 * Sereno — mesa de som.
 * Camadas em repetição, trovões sorteados e três controles gerais:
 * volume, tom e o "adormecer" (que abaixa tudo aos poucos no fim da noite).
 */
const AudioEngine = (() => {
  let ctx = null;
  let bus, tone, volume, sleepGain, thunderBus, rainTone;
  let playing = false;
  let thunderTimer = 0;
  let suspendTimer = 0;
  let thunderAmount = 0;
  let onLightning = () => {};
  let userVolume = 0.8;
  let userTone = 0.75;
  let rainCut = 12000;
  const layers = new Map(); // id -> { target, src, gain, stopTimer }
  const cache = new Map();
  const RAIN_IDS = /^(rain|drops_)/;

  const toneHz = (v) => 900 * Math.pow(16000 / 900, v);

  function ensure() {
    if (ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    ctx = new AC({ latencyHint: "playback" });
    bus = ctx.createGain();
    thunderBus = ctx.createGain();
    rainTone = ctx.createBiquadFilter();
    rainTone.type = "lowpass";
    rainTone.frequency.value = rainCut;
    rainTone.Q.value = 0.4;
    tone = ctx.createBiquadFilter();
    tone.type = "lowpass";
    tone.Q.value = 0.4;
    tone.frequency.value = toneHz(userTone);
    volume = ctx.createGain();
    volume.gain.value = 0;
    sleepGain = ctx.createGain();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.knee.value = 18;
    comp.ratio.value = 3;
    comp.attack.value = 0.01;
    comp.release.value = 0.35;
    rainTone.connect(bus);
    bus.connect(tone);
    thunderBus.connect(tone);
    tone.connect(volume);
    volume.connect(sleepGain);
    sleepGain.connect(comp);
    comp.connect(ctx.destination);
  }

  function ramp(param, value, secs) {
    const now = ctx.currentTime;
    const cur = param.value;
    param.cancelScheduledValues(now);
    param.setValueAtTime(cur, now);
    param.linearRampToValueAtTime(value, now + Math.max(0.02, secs));
  }

  function buffer(name, variant) {
    const key = name + (variant || "");
    let b = cache.get(key);
    if (!b) {
      const data = Synth.render(name);
      b = ctx.createBuffer(2, data[0].length, Synth.SR);
      b.getChannelData(0).set(data[0]);
      b.getChannelData(1).set(data[1]);
      cache.set(key, b);
    }
    return b;
  }

  function startLayer(id, layer) {
    const src = ctx.createBufferSource();
    src.buffer = buffer(id);
    src.loop = true;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    src.connect(gain);
    gain.connect(RAIN_IDS.test(id) ? rainTone : bus);
    src.start(0, Math.random() * src.buffer.duration);
    layer.src = src;
    layer.gain = gain;
  }

  function stopLayer(layer) {
    clearTimeout(layer.stopTimer);
    if (!layer.src) return;
    try { layer.src.stop(); } catch (_) {}
    layer.src.disconnect();
    layer.gain.disconnect();
    layer.src = layer.gain = null;
  }

  /* Cria os sons que faltam um por vez, para a tela não travar. */
  let building = false;
  function build() {
    if (building || !playing) return;
    const next = [...layers].find(([, l]) => l.target > 0.001 && !l.src);
    if (!next) return;
    building = true;
    setTimeout(() => {
      const [id, layer] = next;
      if (playing && layer.target > 0.001 && !layer.src) {
        startLayer(id, layer);
        ramp(layer.gain.gain, layer.target, 1.4);
      }
      building = false;
      build();
    }, 20);
  }

  function set(id, value) {
    let layer = layers.get(id);
    if (!layer) layers.set(id, (layer = { target: 0, src: null, gain: null, stopTimer: 0 }));
    layer.target = value;
    if (!ctx || !playing) return;
    clearTimeout(layer.stopTimer);
    if (value > 0.001) {
      if (layer.src) ramp(layer.gain.gain, value, 0.35);
      else build();
    } else if (layer.src) {
      ramp(layer.gain.gain, 0, 0.8);
      layer.stopTimer = setTimeout(() => stopLayer(layer), 900);
    }
  }

  /* ---------- trovões ---------- */

  function strike() {
    if (!ctx || !playing || thunderAmount <= 0) return;
    if (thunderBus.gain.value < 0.02) return; // os trovões já foram dormir
    const near = Math.random() < Math.max(0, thunderAmount - 0.45) * 1.3;
    const variant = Math.random() < 0.5 ? "a" : "b";
    const src = ctx.createBufferSource();
    src.buffer = buffer(near ? "thunderNear" : "thunderFar", variant);
    src.playbackRate.value = 0.88 + Math.random() * 0.24;
    const g = ctx.createGain();
    g.gain.value = 0.35 + thunderAmount * 0.65;
    src.connect(g);
    g.connect(thunderBus);
    /* a luz chega antes do som: quanto mais longe, maior a espera */
    const delay = near ? 0.35 + Math.random() * 0.4 : 1.4 + Math.random() * 1.8;
    src.start(ctx.currentTime + delay);
    src.onended = () => g.disconnect();
    onLightning(near ? 1 : 0.45);
  }

  function scheduleThunder(first) {
    clearTimeout(thunderTimer);
    if (!playing || thunderAmount <= 0) return;
    const base = 75 - 60 * thunderAmount; // de ~1 por minuto até 1 a cada 15 s
    const secs = first ? 2.5 + Math.random() * 3 : base * (0.6 + Math.random() * 0.8);
    thunderTimer = setTimeout(() => {
      strike();
      scheduleThunder(false);
    }, secs * 1000);
  }

  return {
    set,
    setThunder(v) {
      const was = thunderAmount;
      thunderAmount = v;
      if (v <= 0) clearTimeout(thunderTimer);
      else if (was <= 0) scheduleThunder(true);
    },
    onLightning(fn) { onLightning = fn; },

    play(fadeSecs) {
      ensure();
      playing = true;
      clearTimeout(suspendTimer);
      if (ctx.state !== "running") ctx.resume().catch(() => {});
      this.resetSleep();
      ramp(volume.gain, userVolume, fadeSecs || 1.2);
      layers.forEach((l, id) => set(id, l.target));
      scheduleThunder(true);
    },

    pause() {
      if (!ctx) return;
      playing = false;
      clearTimeout(thunderTimer);
      ramp(volume.gain, 0, 0.5);
      suspendTimer = setTimeout(() => {
        if (playing) return;
        layers.forEach(stopLayer);
        ctx.suspend().catch(() => {});
      }, 600);
    },

    resume() { if (ctx && playing && ctx.state !== "running") ctx.resume().catch(() => {}); },

    setVolume(v) { userVolume = v; if (ctx && playing) ramp(volume.gain, v, 0.1); },
    setTone(v) { userTone = v; if (ctx) ramp(tone.frequency, toneHz(v), 0.15); },
    setRainFilter(hz) { rainCut = hz; if (ctx) ramp(rainTone.frequency, hz, 0.6); },

    /*
     * Programa o fim da noite direto no relógio do áudio. Assim o volume
     * abaixa na hora certa mesmo com a tela apagada.
     */
    scheduleSleep(totalSecs, fadeSecs, thunderStopSecs, level = 1) {
      if (!ctx) return;
      const current = sleepGain.gain.value;
      this.resetSleep();
      const now = ctx.currentTime;
      const g = sleepGain.gain;
      g.setValueAtTime(current, now);
      g.linearRampToValueAtTime(level, now + 3);
      if (totalSecs) {
        g.linearRampToValueAtTime(level * 0.7, now + Math.max(4, totalSecs - fadeSecs));
        g.linearRampToValueAtTime(0.0001, now + totalSecs);
      }
      if (thunderStopSecs) {
        const t = thunderBus.gain;
        t.setValueAtTime(1, now + thunderStopSecs * 0.6);
        t.linearRampToValueAtTime(0, now + thunderStopSecs);
      }
    },
    resetSleep() {
      if (!ctx) return;
      [sleepGain.gain, thunderBus.gain].forEach((p) => {
        p.cancelScheduledValues(ctx.currentTime);
        p.setValueAtTime(1, ctx.currentTime);
      });
    },

    /* usado só nos testes, para conferir que há som saindo */
    debug() {
      return {
        state: ctx && ctx.state,
        playing,
        volume: volume && +volume.gain.value.toFixed(2),
        layers: [...layers].filter(([, l]) => l.src).map(([id, l]) => id + ":" + l.gain.gain.value.toFixed(2))
      };
    }
  };
})();

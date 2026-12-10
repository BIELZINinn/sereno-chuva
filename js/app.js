/* Sereno — telas e comportamento. */
(() => {
  const PLACES = [
    { id: "quarto", name: "Quarto", short: "Chuva na vidraça", desc: "A cidade lá fora e a chuva batendo no vidro.",
      surface: "vidro", muffle: 3400, weather: { rain: 0.55, thunder: 0.2, wind: 0.15 }, details: {} },
    { id: "telhado", name: "Telhado de zinco", short: "Casa no interior", desc: "Cada gota tamborilando no zinco.",
      surface: "zinco", muffle: 9000, weather: { rain: 0.62, thunder: 0.22, wind: 0.1 }, details: {} },
    { id: "barraca", name: "Barraca", short: "Gotas na lona", desc: "Seco e quentinho, ouvindo a lona.",
      surface: "lona", muffle: 5200, weather: { rain: 0.5, thunder: 0.15, wind: 0.3 }, details: { crickets: 0.25 } },
    { id: "cabana", name: "Cabana", short: "Lareira acesa", desc: "Lenha estalando e a chuva do lado de fora.",
      surface: "vidro", muffle: 2200, weather: { rain: 0.45, thunder: 0.18, wind: 0.25 }, details: { fire: 0.65 } },
    { id: "floresta", name: "Floresta", short: "Chuva nas folhas", desc: "Garoa nas árvores, grilos e uma coruja.",
      surface: "folhas", muffle: 12000, weather: { rain: 0.32, thunder: 0, wind: 0.2 }, details: { crickets: 0.45, owl: 0.5 } },
    { id: "praia", name: "Beira-mar", short: "Ondas e farol", desc: "O mar indo e voltando, sem pressa.",
      surface: "agua", muffle: 12000, weather: { rain: 0.15, thunder: 0, wind: 0.35 }, details: { waves: 0.75 } }
  ];

  const DETAILS = [
    ["fire", "🔥", "Lareira"], ["crickets", "🦗", "Grilos"], ["frogs", "🐸", "Sapos"],
    ["owl", "🦉", "Coruja"], ["stream", "🏞️", "Riacho"], ["waves", "🌊", "Ondas"],
    ["purr", "🐈", "Gato"], ["chimes", "🎐", "Sinos"], ["birds", "🐦", "Passarinhos"],
    ["fan", "🌀", "Ventilador"], ["train", "🚂", "Trem longe"], ["clock", "🕰️", "Relógio"],
    ["brown", "🟤", "Ruído grave"]
  ];

  const WORDS = {
    rain: ["sem chuva", "garoa", "chuva", "forte", "temporal"],
    thunder: ["nenhum", "bem longe", "às vezes", "perto", "tempestade"],
    wind: ["parado", "brisa", "vento", "forte", "ventania"]
  };

  const STORE = "sereno2";
  const $ = (id) => document.getElementById(id);
  const $$ = (sel) => document.querySelectorAll(sel);
  const native = window.SerenoAndroid || null;

  const state = {
    place: "quarto",
    weather: { ...PLACES[0].weather },
    details: {},
    volume: 0.8,
    tone: 0.75,
    saved: [],
    diary: [],
    prefs: { minutes: 45, thunderFirst: true, shake: true, breathe: false, wake: false },
    alarm: { on: false, time: "07:00", at: 0 },
    night: null
  };

  try {
    const old = JSON.parse(localStorage.getItem(STORE) || "null");
    if (old) Object.assign(state, old);
  } catch (_) {}
  if (state.prefs.shake === undefined) state.prefs.shake = true;
  if (state.nights === undefined) state.nights = new Set(state.diary.map((x) => x.date)).size;

  let saveTimer = 0;
  function save() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveNow, 300);
  }
  function saveNow() {
    try { localStorage.setItem(STORE, JSON.stringify(state)); } catch (_) {}
  }

  const placeOf = (id) => PLACES.find((p) => p.id === id) || PLACES[0];
  let playing = false;

  function call(name, ...args) {
    try { if (native && native[name]) native[name](...args); } catch (_) {}
  }

  /* ---------- som e cenário a partir do estado ---------- */

  function applyMix() {
    const p = placeOf(state.place);
    const { rain, thunder, wind } = state.weather;
    AudioEngine.set("rainBed", rain ? 0.12 + rain * 0.75 : 0);
    AudioEngine.set("rainRoar", Math.max(0, rain - 0.45) * 1.7);
    ["vidro", "zinco", "lona", "folhas", "agua"].forEach((s) => {
      AudioEngine.set("drops_" + s, s === p.surface && rain ? 0.3 + Math.sqrt(rain) * 0.7 : 0);
    });
    AudioEngine.set("wind", wind);
    DETAILS.forEach(([id]) => AudioEngine.set(id, state.details[id] || 0));
    AudioEngine.setThunder(thunder);
    AudioEngine.setRainFilter(p.muffle);
    Scene.setPlace(p.id);
    Scene.setWeather({ rain, wind, thunder, fire: state.details.fire || 0, crickets: state.details.crickets || 0 });
  }

  function summary() {
    const bits = [placeOf(state.place).name];
    if (state.weather.rain) bits.push(word("rain", state.weather.rain));
    if (state.weather.thunder) bits.push("trovões");
    DETAILS.forEach(([id, , name]) => { if (state.details[id]) bits.push(name.toLowerCase()); });
    return bits.join(" · ");
  }

  const word = (kind, v) => WORDS[kind][v <= 0 ? 0 : Math.min(4, 1 + Math.floor(v * 3.999))];

  /* ---------- tocar ---------- */

  let artPlace = "";
  function sendArt() {
    if (!native || artPlace === state.place) return;
    artPlace = state.place;
    call("setArt", Scene.artwork(state.place));
  }

  function setPlaying(on, fade) {
    playing = on;
    if (on) {
      sendArt();
      applyMix();
      AudioEngine.play(fade);
    } else AudioEngine.pause();
    document.body.classList.toggle("playing", on);
    $("play-btn").setAttribute("aria-label", on ? "Pausar" : "Tocar");
    call("setPlaying", on, summary());
    refreshMini();
  }

  function refreshMini() {
    $("mini-text").textContent = playing ? summary() : "Pausado";
  }

  /* ---------- janela ---------- */

  function fill(input) {
    const min = Number(input.min || 0), max = Number(input.max || 100);
    input.style.setProperty("--v", ((input.value - min) / (max - min)) * 100 + "%");
  }

  function renderHome() {
    const p = placeOf(state.place);
    const h = new Date().getHours();
    $("greeting").textContent = h >= 5 && h < 12 ? "Bom dia" : h >= 12 && h < 18 ? "Boa tarde" : "Boa noite";
    $("place-name").textContent = p.name;
    $("place-desc").textContent = p.desc;
    $$("[data-weather]").forEach((input) => {
      const k = input.dataset.weather;
      input.value = Math.round(state.weather[k] * 100);
      fill(input);
      document.querySelector(`[data-word="${k}"]`).textContent = word(k, state.weather[k]);
    });
    $("save-btn").classList.toggle("on", state.saved.some(sameAsNow));
    refreshMini();
  }

  $$("[data-weather]").forEach((input) => {
    input.addEventListener("input", () => {
      const k = input.dataset.weather;
      state.weather[k] = input.value / 100;
      applyMix();
      renderHome();
      save();
    });
    input.addEventListener("change", () => { if (!playing) setPlaying(true); });
  });

  const togglePlay = () => setPlaying(!playing);
  $("play-btn").addEventListener("click", togglePlay);
  $("mini-play").addEventListener("click", togglePlay);

  /* ---------- navegação ---------- */

  function go(view) {
    document.body.dataset.view = view;
    $$("#tabs button").forEach((b) => b.classList.toggle("on", b.dataset.view === view));
    if (view === "noite") renderDiary();
    if (view === "lugares") renderPlaces();
    updateScene();
  }
  $("tabs").addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (b) go(b.dataset.view);
  });

  /* o cenário só se mexe quando está à vista */
  function updateScene() {
    const covered = !$("night").hidden || !$("dawn").hidden || !$("breathe").hidden || !$("lamp").hidden;
    if (!document.hidden && !covered && document.body.dataset.view === "janela") Scene.start();
    else Scene.stop();
  }

  /* ---------- lugares e noites salvas ---------- */

  let placesDrawn = false;
  function renderPlaces() {
    const box = $("places");
    if (!placesDrawn) {
      placesDrawn = true;
      PLACES.forEach((p) => {
        const b = document.createElement("button");
        b.className = "place";
        b.dataset.place = p.id;
        b.innerHTML = `<canvas width="240" height="300"></canvas><span><strong>${p.name}</strong><small>${p.short}</small></span>`;
        box.appendChild(b);
        Scene.thumbnail(b.firstChild, p.id);
      });
    }
    box.querySelectorAll(".place").forEach((b) => b.classList.toggle("on", b.dataset.place === state.place));
    renderSaved();
  }

  $("places").addEventListener("click", (e) => {
    const b = e.target.closest(".place");
    if (!b) return;
    const p = placeOf(b.dataset.place);
    state.place = p.id;
    state.weather = { ...p.weather };
    state.details = { ...p.details };
    save();
    renderSounds();
    renderHome();
    go("janela");
    setPlaying(true);
  });

  function sameAsNow(s) {
    const clean = (o) => JSON.stringify(Object.keys(o).filter((k) => o[k]).sort().map((k) => [k, Math.round(o[k] * 100)]));
    return s.place === state.place && clean(s.weather) === clean(state.weather) && clean(s.details) === clean(state.details);
  }

  function renderSaved() {
    const box = $("saved");
    box.textContent = "";
    if (!state.saved.length) {
      box.innerHTML = `<p class="hint">Montou um clima que gostou? Toque no coração da tela Janela.</p>`;
      return;
    }
    state.saved.forEach((s) => {
      const row = document.createElement("div");
      row.className = "saved";
      row.innerHTML = `<button class="load"><strong></strong><small></small></button><button class="del" aria-label="Apagar">✕</button>`;
      row.querySelector("strong").textContent = s.name;
      row.querySelector("small").textContent = placeOf(s.place).name + " · " + word("rain", s.weather.rain);
      row.querySelector(".load").addEventListener("click", () => {
        state.place = s.place;
        state.weather = { ...s.weather };
        state.details = { ...s.details };
        save();
        renderSounds();
        renderHome();
        go("janela");
        setPlaying(true);
      });
      const del = row.querySelector(".del");
      del.addEventListener("click", () => {
        if (del.dataset.sure) {
          state.saved = state.saved.filter((x) => x.id !== s.id);
          save();
          renderSaved();
          renderHome();
        } else {
          del.dataset.sure = "1";
          del.textContent = "Apagar?";
          setTimeout(() => { delete del.dataset.sure; del.textContent = "✕"; }, 3000);
        }
      });
      box.appendChild(row);
    });
  }

  $("save-btn").addEventListener("click", () => {
    if (state.saved.some(sameAsNow)) return toast("Essa noite já está guardada");
    $("save-name").value = "";
    $("save-sheet").hidden = false;
  });
  $("save-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const name = $("save-name").value.trim() || placeOf(state.place).name + " " + (state.saved.length + 1);
    state.saved.unshift({
      id: Date.now(), name, place: state.place,
      weather: { ...state.weather }, details: { ...state.details }
    });
    save();
    $("save-name").blur();
    $("save-sheet").hidden = true;
    renderHome();
    toast("Guardada em Lugares");
  });

  function renderMotion() {
    const on = state.animate !== false;
    document.documentElement.classList.toggle("still", !on);
    $("motion-switch").setAttribute("aria-checked", on);
    Scene.setMotion(on);
  }
  $("motion-switch").addEventListener("click", () => {
    state.animate = state.animate === false;
    renderMotion();
    updateScene();
    save();
  });

  /* ---------- detalhes ---------- */

  function renderSounds() {
    const box = $("sounds");
    if (!box.children.length) {
      box.innerHTML = DETAILS.map(([id, icon, name]) =>
        `<div class="sound" data-id="${id}"><button aria-pressed="false"><b>${icon}</b>${name}</button>
         <input type="range" min="5" max="100" aria-label="Volume: ${name}" /></div>`).join("");
    }
    box.querySelectorAll(".sound").forEach((el) => {
      const v = state.details[el.dataset.id] || 0;
      el.classList.toggle("on", v > 0);
      el.querySelector("button").setAttribute("aria-pressed", v > 0);
      const input = el.querySelector("input");
      input.value = Math.round((v || 0.6) * 100);
      fill(input);
    });
  }

  function detailChanged() {
    applyMix();
    renderSounds();
    renderHome();
    save();
  }

  $("sounds").addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    const id = b.parentElement.dataset.id;
    if (state.details[id]) delete state.details[id];
    else state.details[id] = 0.6;
    detailChanged();
    if (!playing && state.details[id]) setPlaying(true);
  });
  $("sounds").addEventListener("input", (e) => {
    state.details[e.target.parentElement.dataset.id] = e.target.value / 100;
    fill(e.target);
    applyMix();
    save();
  });
  $("clear-details").addEventListener("click", () => {
    state.details = {};
    detailChanged();
  });

  [["volume", "setVolume"], ["tone", "setTone"]].forEach(([key, method]) => {
    const input = $(key);
    input.value = Math.round(state[key] * 100);
    fill(input);
    AudioEngine[method](state[key]);
    input.addEventListener("input", () => {
      state[key] = input.value / 100;
      fill(input);
      AudioEngine[method](state[key]);
      save();
    });
  });

  /* ---------- despertador ---------- */

  function nextTime(hhmm) {
    const [h, m] = hhmm.split(":").map(Number);
    const d = new Date();
    d.setHours(h, m, 0, 0);
    if (d.getTime() <= Date.now() + 5000) d.setDate(d.getDate() + 1);
    return d.getTime();
  }

  const clockText = (ms) => new Date(ms).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });

  function spanText(ms) {
    const min = Math.max(1, Math.round(ms / 60000));
    const h = Math.floor(min / 60), m = min % 60;
    return h ? `${h} h${m ? " " + m + " min" : ""}` : `${m} min`;
  }

  function setAlarm(on, at) {
    state.alarm.on = on;
    state.alarm.at = on ? at || nextTime(state.alarm.time) : 0;
    call("setAlarm", String(state.alarm.at), on);
    renderAlarm();
    save();
  }

  function renderAlarm() {
    const a = state.alarm;
    $("alarm-time").value = a.time;
    $("alarm-switch").setAttribute("aria-checked", a.on);
    $("alarm-hint").textContent = a.on
      ? `Toca às ${clockText(a.at)}, daqui a ${spanText(a.at - Date.now())}.` +
        (native ? "" : " No navegador, deixe esta página aberta.")
      : "Acorda você com passarinhos e a tela clareando aos poucos.";
  }

  $("alarm-switch").addEventListener("click", () => {
    setAlarm(!state.alarm.on);
    if (state.alarm.on) toast("Despertador daqui a " + spanText(state.alarm.at - Date.now()));
  });
  $("alarm-time").addEventListener("change", (e) => {
    if (!e.target.value) return;
    state.alarm.time = e.target.value;
    setAlarm(true);
  });

  /* ---------- preparar a noite ---------- */

  function renderSleepSheet() {
    $$("#dur-chips button").forEach((b) => b.classList.toggle("on", Number(b.dataset.min) === state.prefs.minutes));
    $$("[data-pref]").forEach((b) => b.setAttribute("aria-checked", state.prefs[b.dataset.pref]));
    $("sheet-wake-row").hidden = !state.prefs.wake;
    $("sheet-wake").value = state.alarm.time;
  }

  function openSleep() {
    if (state.alarm.on) state.prefs.wake = true;
    renderSleepSheet();
    $("sleep-sheet").hidden = false;
  }
  $("sleep-btn").addEventListener("click", openSleep);
  $("mini-sleep").addEventListener("click", openSleep);

  $("dur-chips").addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    state.prefs.minutes = Number(b.dataset.min);
    renderSleepSheet();
    save();
  });
  $$("[data-pref]").forEach((b) => b.addEventListener("click", () => {
    state.prefs[b.dataset.pref] = !state.prefs[b.dataset.pref];
    if (b.dataset.pref === "wake" && !state.prefs.wake && state.alarm.on) setAlarm(false);
    renderSleepSheet();
    save();
  }));
  $("sheet-wake").addEventListener("change", (e) => {
    if (e.target.value) state.alarm.time = e.target.value;
    save();
  });

  $("begin-night").addEventListener("click", () => {
    $("sleep-sheet").hidden = true;
    if (state.prefs.wake) setAlarm(true);
    setPlaying(true, 4);
    if (state.prefs.breathe) breathe(startNight);
    else startNight();
  });

  function startNight() {
    const mins = state.prefs.minutes;
    const secs = mins * 60;
    const fade = Math.min(600, secs * 0.35);
    state.night = { start: Date.now(), end: mins ? Date.now() + secs * 1000 : 0, fade };
    const thunderStop = state.prefs.thunderFirst ? (secs ? secs * 0.5 : 20 * 60) : 0;
    AudioEngine.scheduleSleep(secs, fade, thunderStop);
    save();
    showNight();
  }

  function showNight() {
    $("night").hidden = false;
    tickNight();
    updateScene();
  }

  function tickNight() {
    if (!state.night || $("night").hidden) return;
    const now = Date.now();
    $("night-clock").textContent = clockText(now);
    const { end } = state.night;
    $("midnight-btn").hidden = playing;
    $("night-line").textContent = !playing ? "Silêncio. Durma bem."
      : armed ? "Ainda acordado? Sacuda para mais 15 minutos"
      : end ? `A chuva se despede em ${spanText(end - now)}`
      : "A chuva fica a noite toda";
    $("night-alarm").textContent = state.alarm.on ? `Despertador às ${clockText(state.alarm.at)}` : "";
    /* move o relógio um pouco para não marcar a tela */
    const m = new Date().getMinutes();
    $("night-inner").style.transform = `translate(${(m % 7) * 4 - 12}px, ${(m % 5) * 8 - 16}px)`;
  }

  /* mais 15 minutos de chuva, sem trovão para não despertar de vez */
  function rainFor15(level) {
    if (!state.night) return;
    const left = playing && state.night.end ? Math.max(0, state.night.end - Date.now()) : 0;
    const secs = Math.round(left / 1000) + 15 * 60;
    const fade = 5 * 60;
    state.night.end = Date.now() + secs * 1000;
    state.night.fade = fade;
    if (!playing) setPlaying(true, 6);
    AudioEngine.scheduleSleep(secs, fade, 1, level);
    save();
    tickNight();
  }

  $("midnight-btn").addEventListener("click", () => rainFor15(0.4));

  /* ---------- sacudir para continuar ---------- */

  /* o sensor só fica ligado enquanto a chuva está indo embora, para poupar bateria */
  let armed = false;
  function checkShake(now) {
    const n = state.night;
    const want = !!(state.prefs.shake && n && n.end && playing && n.end - now <= (n.fade || 600) * 1000);
    if (want === armed) return;
    armed = want;
    call("setShake", want);
  }

  function shake() {
    if (!armed) return;
    armed = false;
    call("setShake", false);
    rainFor15(1);
    toast("Mais 15 minutos de chuva");
  }

  if (!native) {
    let hits = [];
    window.addEventListener("devicemotion", (e) => {
      const a = e.accelerationIncludingGravity;
      if (!armed || !a || Math.hypot(a.x || 0, a.y || 0, a.z || 0) < 22) return;
      const now = Date.now();
      hits = hits.filter((t) => now - t < 900).concat(now);
      if (hits.length >= 3) { hits = []; shake(); }
    });
  }

  /* ---------- luz de abajur ---------- */

  const LAMP_MS = 15 * 60000;
  let lamp = null; // { end, level }

  function paintLamp() {
    if (!lamp) return;
    const left = lamp.end - Date.now();
    if (left <= 0) return closeLamp();
    /* cheia nos primeiros minutos, depois vai apagando */
    $("lamp-light").style.opacity = (lamp.level * Math.min(1, left / (LAMP_MS * 0.7))).toFixed(3);
    $("lamp-left").textContent = spanText(left);
  }
  function openLamp() {
    lamp = { end: Date.now() + LAMP_MS, level: 0.7 };
    $("lamp").hidden = false;
    call("keepScreen", true);
    paintLamp();
    updateScene();
  }
  function closeLamp() {
    lamp = null;
    $("lamp").hidden = true;
    call("keepScreen", false);
    updateScene();
  }
  $("lamp-btn").addEventListener("click", openLamp);
  $("night-lamp").addEventListener("click", openLamp);
  $("lamp-off").addEventListener("click", closeLamp);

  let dragY = null;
  $("lamp").addEventListener("pointerdown", (e) => { dragY = e.clientY; });
  $("lamp").addEventListener("pointermove", (e) => {
    if (dragY === null || !lamp) return;
    lamp.level = Math.min(1, Math.max(0.08, lamp.level + (dragY - e.clientY) / 400));
    dragY = e.clientY;
    paintLamp();
  });
  ["pointerup", "pointercancel"].forEach((ev) => $("lamp").addEventListener(ev, () => { dragY = null; }));

  /* ---------- a janela que muda ---------- */

  const GIFTS = [
    [1, "🐈", "Um gato dormindo"],
    [3, "✨", "Vaga-lumes"],
    [7, "🌠", "Estrelas cadentes"],
    [14, "🦉", "Uma coruja de visita"],
    [30, "🌌", "Aurora no céu"]
  ];

  /* no computador, ?noites=30 mostra como a janela fica, sem mexer no que está salvo */
  const demo = !native && /^(localhost|127\.)/.test(location.hostname)
    ? Number(new URLSearchParams(location.search).get("noites")) : 0;
  const nights = () => demo || state.nights;

  function renderGifts() {
    const n = nights();
    $("gifts-hint").textContent = "Cada noite dormida com o Sereno traz algo novo para a paisagem.";
    $("gifts").innerHTML = GIFTS.map(([need, icon, name]) =>
      `<li class="${n >= need ? "got" : ""}"><b>${icon}</b><span>${name}</span>
       <small>${n >= need ? "na janela" : need - n === 1 ? "falta 1 noite" : `faltam ${need - n} noites`}</small></li>`).join("");
    Scene.setNights(n);
  }

  function countNight(date) {
    if (state.lastNight === date) return;
    state.lastNight = date;
    state.nights++;
    renderGifts();
    const gift = GIFTS.find((g) => g[0] === state.nights);
    if (gift) setTimeout(() => toast(`${gift[1]} Chegou na sua janela: ${gift[2].toLowerCase()}`), 600);
  }

  let holdTimer = 0;
  const hold = $("hold");
  hold.addEventListener("pointerdown", () => {
    hold.classList.add("holding");
    holdTimer = setTimeout(() => {
      hold.classList.remove("holding");
      $("night").hidden = true;
      AudioEngine.resetSleep();
      finishNight();
      updateScene();
    }, 1200);
  });
  ["pointerup", "pointerleave", "pointercancel"].forEach((ev) => hold.addEventListener(ev, () => {
    hold.classList.remove("holding");
    clearTimeout(holdTimer);
  }));
  hold.addEventListener("contextmenu", (e) => e.preventDefault());

  /* ---------- hora de dormir: um comando e a noite começa sozinha ---------- */

  function renderBedtime() {
    const select = $("bed-preset");
    select.textContent = "";
    const add = (value, text) => select.add(new Option(text, value));
    add("now", "O que estiver na janela");
    state.saved.forEach((s) => add("saved:" + s.id, "♥ " + s.name));
    PLACES.forEach((p) => add("place:" + p.id, p.name));
    select.value = state.bedtime || "now";
    if (!select.value) select.value = "now";
  }
  $("bed-preset").addEventListener("change", (e) => {
    state.bedtime = e.target.value;
    save();
  });

  function bedtime() {
    if (!$("dawn").hidden) return;
    $$(".sheet").forEach((s) => { s.hidden = true; });
    if (lamp) closeLamp();
    if (breath) { breath.done = null; endBreathe(); }
    $("night").hidden = true;

    const [kind, id] = String(state.bedtime || "now").split(":");
    const mine = kind === "saved" && state.saved.find((s) => String(s.id) === id);
    if (mine) {
      state.place = mine.place;
      state.weather = { ...mine.weather };
      state.details = { ...mine.details };
    } else if (kind === "place") {
      const p = placeOf(id);
      state.place = p.id;
      state.weather = { ...p.weather };
      state.details = { ...p.details };
    }
    renderSounds();
    renderHome();
    go("janela");
    if (state.prefs.wake) setAlarm(true);
    setPlaying(true, 4);
    if (state.prefs.breathe) breathe(startNight);
    else startNight();
  }
  $("bed-test").addEventListener("click", bedtime);

  /* ---------- respiração 4-7-8 ---------- */

  let breath = null;
  function breathe(done) {
    const steps = [["Puxe o ar", 4, 1], ["Segure", 7, 1], ["Solte devagar", 8, 0.55]];
    const orb = $("orb");
    breath = { timer: 0, done };
    $("breathe").hidden = false;
    orb.style.transition = "none";
    orb.style.transform = "scale(0.55)";
    updateScene();
    let round = 0, step = 0;
    const next = () => {
      if (round === 4) return endBreathe();
      const [label, secs, scale] = steps[step];
      $("breathe-word").textContent = label;
      $("breathe-round").textContent = `${round + 1} de 4`;
      orb.style.transition = `transform ${secs}s ease-in-out`;
      orb.style.transform = `scale(${scale})`;
      let left = secs;
      const count = () => {
        $("breathe-count").textContent = left;
        if (left-- > 0) breath.timer = setTimeout(count, 1000);
        else {
          if (++step === 3) { step = 0; round++; }
          next();
        }
      };
      count();
    };
    orb.getBoundingClientRect();
    next();
  }
  function endBreathe() {
    if (!breath) return;
    const { done, timer } = breath;
    clearTimeout(timer);
    breath = null;
    $("breathe").hidden = true;
    if (done) done();
    updateScene();
  }
  $("breathe-skip").addEventListener("click", endBreathe);
  $("breathe-btn").addEventListener("click", () => breathe(null));

  /* ---------- amanhecer ---------- */

  function wake() {
    if (!$("dawn").hidden) return;
    if (breath) { breath.done = null; endBreathe(); }
    if (lamp) closeLamp();
    setAlarm(false);
    $("night").hidden = true;
    $("sleep-sheet").hidden = true;
    $("dawn").hidden = false;
    $("dawn-clock").textContent = clockText(Date.now());
    /* paisagem de manhã, sem mexer na mistura que você montou */
    ["rainBed", "rainRoar", "wind", "drops_vidro", "drops_zinco", "drops_lona", "drops_folhas", "drops_agua"]
      .concat(DETAILS.map((d) => d[0]))
      .forEach((id) => AudioEngine.set(id, id === "birds" ? 0.85 : id === "stream" ? 0.25 : 0));
    AudioEngine.setThunder(0);
    playing = true;
    AudioEngine.play(40);
    document.body.classList.add("playing");
    call("setPlaying", true, "Bom dia");
    updateScene();
  }

  function leaveDawn() {
    $("dawn").hidden = true;
    call("alarmDone");
    setPlaying(false);
    applyMix();
  }
  $("dawn-ok").addEventListener("click", () => {
    leaveDawn();
    finishNight();
    updateScene();
  });
  $("dawn-snooze").addEventListener("click", () => {
    leaveDawn();
    setAlarm(true, Date.now() + 10 * 60000);
    if (!state.night) state.night = { start: Date.now(), end: 0 };
    showNight();
  });

  /* ---------- diário do sono ---------- */

  let pendingNight = null;
  const dayKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

  function finishNight() {
    const n = state.night;
    state.night = null;
    save();
    if (!n) return;
    const minutes = Math.round((Date.now() - n.start) / 60000);
    if (minutes < 90 || minutes > 16 * 60) return;
    pendingNight = { date: dayKey(new Date()), minutes };
    countNight(pendingNight.date);
    $("mood-hint").textContent = `Foram ${spanText(minutes * 60000)} de descanso.`;
    $("mood-sheet").hidden = false;
  }

  function logNight(mood) {
    $("mood-sheet").hidden = true;
    if (!pendingNight) return;
    state.diary.push({ ...pendingNight, mood });
    state.diary = state.diary.slice(-60);
    pendingNight = null;
    save();
    renderDiary();
  }
  $("moods").addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (b) logNight(Number(b.dataset.mood));
  });

  function renderDiary() {
    const days = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const entries = state.diary.filter((x) => x.date === dayKey(d));
      days.push({
        label: d.toLocaleDateString("pt-BR", { weekday: "short" }).replace(".", ""),
        minutes: entries.reduce((s, x) => s + x.minutes, 0),
        mood: entries.length ? entries[entries.length - 1].mood : 0
      });
    }
    const had = days.filter((d) => d.minutes);
    const avg = had.length ? had.reduce((s, d) => s + d.minutes, 0) / had.length : 0;
    $("stat-avg").textContent = avg ? `${Math.floor(avg / 60)}h${String(Math.round(avg % 60)).padStart(2, "0")}` : "–";
    $("stat-count").textContent = had.length;

    const dates = new Set(state.diary.map((x) => x.date));
    const d = new Date();
    if (!dates.has(dayKey(d))) d.setDate(d.getDate() - 1);
    let streak = 0;
    while (dates.has(dayKey(d))) { streak++; d.setDate(d.getDate() - 1); }
    $("stat-streak").textContent = streak;

    const max = Math.max(540, ...days.map((x) => x.minutes));
    $("chart").innerHTML = days.map((x) =>
      `<div class="bar${x.minutes ? " has" : ""}"><em>${["", "😫", "😐", "😌"][x.mood] || ""}</em>
       <i style="height:${Math.round((x.minutes / max) * 80)}px"></i>${x.label}</div>`).join("");
    $("chart-hint").textContent = had.length
      ? "Cada barra é o tempo entre o “Boa noite” e a hora de levantar."
      : "Toque em “Vou dormir” hoje. Amanhã sua primeira noite aparece aqui.";
    renderGifts();
    renderBedtime();
    renderAlarm();
  }

  /* ---------- miudezas ---------- */

  let toastTimer = 0;
  function toast(text) {
    const el = $("toast");
    el.textContent = text;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("show"), 2400);
  }

  $$(".sheet").forEach((sheet) => sheet.addEventListener("click", (e) => {
    if (e.target !== sheet) return;
    if (sheet.id === "mood-sheet") logNight(0);
    else sheet.hidden = true;
  }));

  /* um único relógio de 1 segundo cuida do timer, da noite e do despertador */
  setInterval(() => {
    const now = Date.now();
    /* no Android quem acorda é o sistema, mesmo com o app fechado */
    if (!native && state.alarm.on && now >= state.alarm.at) wake();
    const n = state.night;
    if (n && n.end && now >= n.end && playing && $("dawn").hidden) {
      n.end = 0;
      setPlaying(false);
      save();
    }
    checkShake(now);
    paintLamp();
    if (!$("night").hidden) tickNight();
  }, 1000);

  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) {
      AudioEngine.resume();
      renderHome();
      renderAlarm();
      tickNight();
    } else saveNow();
    updateScene();
  });

  if ("mediaSession" in navigator) {
    navigator.mediaSession.setActionHandler("play", () => setPlaying(true));
    navigator.mediaSession.setActionHandler("pause", () => setPlaying(false));
  }

  /* usado pelo Android: notificação, widget, botão voltar e despertador */
  window.SerenoApp = {
    play: () => setPlaying(true),
    pause: () => setPlaying(false),
    toggle: togglePlay,
    wake,
    shake,
    bedtime,
    back() {
      if (lamp) { closeLamp(); return true; }
      const sheet = [...$$(".sheet")].find((s) => !s.hidden);
      if (sheet) {
        if (sheet.id === "mood-sheet") logNight(0);
        else sheet.hidden = true;
        return true;
      }
      if (breath) { endBreathe(); return true; }
      if (!$("night").hidden || !$("dawn").hidden) return true;
      if (document.body.dataset.view !== "janela") { go("janela"); return true; }
      return false;
    }
  };

  /* ---------- começo ---------- */

  Scene.init($("scene"));
  AudioEngine.onLightning((power) => Scene.flash(power));
  renderMotion();
  applyMix();
  renderHome();
  renderSounds();
  renderAlarm();
  renderGifts();
  updateScene();

  /* um alarme que passou há muito tempo não deve tocar agora */
  if (state.alarm.on && Date.now() - state.alarm.at > 30 * 60000) setAlarm(false);
  if (state.night) {
    if (Date.now() - state.night.start > 16 * 3600000) state.night = null;
    else {
      state.night.end = 0;
      showNight();
    }
  }

  if ("serviceWorker" in navigator && location.protocol.startsWith("http") && !native &&
      !/^(localhost|127\.)/.test(location.hostname)) {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  }
})();

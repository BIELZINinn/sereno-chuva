/*
 * Sereno — a janela.
 * O cenário parado é pintado uma vez; a cada quadro só se desenham
 * chuva, luzes e clarões. Roda a 30 quadros e para quando ninguém está vendo.
 */
const Scene = (() => {
  const rnd = (a, b) => a + Math.random() * (b - a);
  let canvas, g, back, front, W = 0, H = 0;
  let place = "quarto";
  let weather = { rain: 0.5, wind: 0.2, thunder: 0, fire: 0, crickets: 0 };
  let drops = [], beads = [], flies = [], stars = [];
  let nights = 0;
  let cloud = null, ripples = [], previous = null, fading = 0;
  let flashLevel = 0, flashQueue = [], bolt = null;
  let raf = 0, last = 0, running = false;
  /* quem pede menos movimento no sistema recebe clarões bem mais fracos */
  const reduced = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  let motion = true;

  /* gerador com semente: o mesmo lugar sempre tem o mesmo desenho */
  function seeded(seed) {
    return () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
  }

  function grad(c, x0, y0, x1, y1, stops) {
    const gr = c.createLinearGradient(x0, y0, x1, y1);
    stops.forEach((s, i) => gr.addColorStop(s[0], s[1]));
    return gr;
  }

  function glow(c, x, y, r, color) {
    const gr = c.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, color);
    gr.addColorStop(1, "rgba(0,0,0,0)");
    c.fillStyle = gr;
    c.fillRect(x - r, y - r, r * 2, r * 2);
  }

  function ridge(c, w, h, base, amp, color, r) {
    c.fillStyle = color;
    c.beginPath();
    c.moveTo(0, h);
    c.lineTo(0, base);
    let y = base;
    for (let x = 0; x <= w + 40; x += 40) {
      y = base + (r() - 0.5) * amp * 2;
      c.quadraticCurveTo(x - 20, y - amp * r(), x, y);
    }
    c.lineTo(w, h);
    c.fill();
  }

  function pines(c, w, h, base, size, color, r) {
    c.fillStyle = color;
    for (let x = -20; x < w + 20; x += size * (0.28 + r() * 0.3)) {
      const th = size * (0.7 + r() * 0.8), tw = th * 0.42, y = base + r() * size * 0.25;
      c.beginPath();
      for (let k = 0; k < 3; k++) {
        const top = y - th + k * th * 0.22, bw = tw * (0.55 + k * 0.25);
        c.moveTo(x, top);
        c.lineTo(x + bw / 2, top + th * 0.45);
        c.lineTo(x - bw / 2, top + th * 0.45);
      }
      c.fill();
      c.fillRect(x - 1.5, y - th * 0.15, 3, th * 0.2);
    }
    c.fillRect(0, base + size * 0.12, w, h);
  }

  function sky(c, w, h, top, mid, low, moonX, moonY, r) {
    c.fillStyle = grad(c, 0, 0, 0, h, [[0, top], [0.5, mid], [1, low]]);
    c.fillRect(0, 0, w, h);
    const mx = w * moonX, my = h * moonY, mr = Math.min(w, h) * 0.055;
    glow(c, mx, my, mr * 7, "rgba(200,215,255,0.16)");
    c.fillStyle = "#e9ecf5";
    c.beginPath();
    c.arc(mx, my, mr, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = "rgba(150,165,200,0.28)";
    [[-0.3, -0.2, 0.22], [0.25, 0.15, 0.3], [-0.1, 0.4, 0.16]].forEach(([dx, dy, s]) => {
      c.beginPath();
      c.arc(mx + dx * mr, my + dy * mr, s * mr, 0, Math.PI * 2);
      c.fill();
    });
    for (let i = 0; i < 7; i++) {
      c.save();
      c.translate(r() * w, h * (0.04 + r() * 0.3));
      c.scale(3 + r() * 2, 1);
      glow(c, 0, 0, h * (0.03 + r() * 0.05), "rgba(120,135,175,0.17)");
      c.restore();
    }
  }

  /* Cada lugar pinta o fundo (b) e a moldura que fica na frente da chuva (f). */
  const PAINT = {
    quarto(b, f, w, h) {
      const r = seeded(11);
      sky(b, w, h, "#0b1030", "#1c2354", "#3a2f5c", 0.72, 0.17, r);
      for (let layer = 0; layer < 3; layer++) {
        const base = h * (0.46 + layer * 0.07);
        let x = -10;
        while (x < w) {
          const bw = 30 + r() * 60, bh = h * (0.04 + r() * 0.15) * (1 - layer * 0.18);
          b.fillStyle = ["#1d2150", "#15183d", "#0d0f2a"][layer];
          b.fillRect(x, base - bh, bw, h);
          for (let wy = base - bh + 8; wy < base + 30; wy += 13) {
            for (let wx = x + 6; wx < x + bw - 8; wx += 11) {
              if (r() < 0.09) {
                b.fillStyle = r() < 0.8 ? "rgba(255,200,110,0.85)" : "rgba(160,200,255,0.7)";
                b.fillRect(wx, wy, 4, 6);
              }
            }
          }
          x += bw + r() * 8;
        }
      }
      glow(b, w * 0.2, h * 0.58, w * 0.35, "rgba(255,170,90,0.2)");
      const side = w * 0.045, sill = h * 0.66;
      f.fillStyle = "#0a0b18";
      f.fillRect(0, 0, side, h);
      f.fillRect(w - side, 0, side, h);
      f.fillRect(w * 0.5 - 3, 0, 6, sill);
      f.fillRect(0, h * 0.34, w, 6);
      f.fillStyle = grad(f, 0, sill, 0, h, [[0, "#1a1730"], [0.05, "#0d0c1c"], [1, "#07070f"]]);
      f.fillRect(0, sill, w, h - sill);
      /* caneca no parapeito */
      const cx = w * 0.17, cw = Math.min(w * 0.09, 38);
      f.fillStyle = "#2b2548";
      f.fillRect(cx, sill - cw, cw, cw);
      f.strokeStyle = "#2b2548";
      f.lineWidth = 4;
      f.beginPath();
      f.arc(cx + cw, sill - cw * 0.55, cw * 0.25, -Math.PI / 2, Math.PI / 2);
      f.stroke();
    },

    telhado(b, f, w, h) {
      const r = seeded(23);
      sky(b, w, h, "#0a1424", "#14304a", "#25506a", 0.25, 0.15, r);
      ridge(b, w, h, h * 0.34, h * 0.05, "#14354a", r);
      ridge(b, w, h, h * 0.4, h * 0.035, "#0e2736", r);
      pines(b, w, h, h * 0.45, h * 0.07, "#081a24", r);
      const top = h * 0.46, eave = h * 0.54;
      f.fillStyle = grad(f, 0, top, 0, eave, [[0, "#3a4c5c"], [1, "#1d2a36"]]);
      f.beginPath();
      f.moveTo(w * 0.1, top);
      f.lineTo(w * 0.9, top);
      f.lineTo(w + 20, eave);
      f.lineTo(-20, eave);
      f.fill();
      f.strokeStyle = "rgba(190,215,235,0.16)";
      f.lineWidth = 2;
      for (let i = 0; i <= 18; i++) {
        f.beginPath();
        f.moveTo(w * 0.1 + (w * 0.8 * i) / 18, top);
        f.lineTo(-20 + ((w + 40) * i) / 18, eave);
        f.stroke();
      }
      f.fillStyle = "#0b1218";
      f.fillRect(0, eave, w, h - eave);
      f.fillStyle = "#ffc777";
      f.fillRect(w * 0.64, eave + h * 0.025, w * 0.14, h * 0.055);
      glow(f, w * 0.71, eave + h * 0.05, w * 0.28, "rgba(255,185,90,0.28)");
      f.fillStyle = "#0b1218";
      f.fillRect(w * 0.708, eave + h * 0.025, 4, h * 0.055);
    },

    barraca(b, f, w, h) {
      const r = seeded(37);
      sky(b, w, h, "#0c1226", "#1b2a47", "#33465a", 0.62, 0.22, r);
      ridge(b, w, h, h * 0.42, h * 0.07, "#1a2c40", r);
      pines(b, w, h, h * 0.52, h * 0.1, "#0d1b24", r);
      f.fillStyle = grad(f, 0, 0, 0, h, [[0, "#3d1f14"], [0.6, "#5a2c17"], [1, "#1c0e09"]]);
      f.beginPath();
      f.rect(0, 0, w, h);
      f.moveTo(w * 0.5, h * 0.07);
      f.lineTo(w * 0.02, h * 0.66);
      f.lineTo(w * 0.98, h * 0.66);
      f.closePath();
      f.fill("evenodd");
      f.strokeStyle = "rgba(255,170,110,0.45)";
      f.lineWidth = 3;
      f.beginPath();
      f.moveTo(w * 0.02, h * 0.66);
      f.lineTo(w * 0.5, h * 0.07);
      f.lineTo(w * 0.98, h * 0.66);
      f.stroke();
      f.beginPath();
      f.moveTo(w * 0.5, 0);
      f.lineTo(w * 0.5, h * 0.07);
      f.stroke();
      glow(f, w * 0.14, h * 0.62, w * 0.45, "rgba(255,170,70,0.42)");
      f.fillStyle = "#ffd79a";
      f.fillRect(w * 0.12, h * 0.6, 14, 22);
      f.fillStyle = "#2a150c";
      f.fillRect(w * 0.12 - 3, h * 0.6 - 5, 20, 6);
    },

    cabana(b, f, w, h) {
      const r = seeded(41);
      sky(b, w, h, "#0a0f1f", "#182340", "#27344a", 0.64, 0.19, r);
      ridge(b, w, h, h * 0.36, h * 0.05, "#16263a", r);
      pines(b, w, h, h * 0.45, h * 0.11, "#0a151e", r);
      const x0 = w * 0.14, x1 = w * 0.86, y0 = h * 0.1, y1 = h * 0.47;
      f.fillStyle = "#24140d";
      f.beginPath();
      f.rect(0, 0, w, h);
      f.rect(x0, y0, x1 - x0, y1 - y0);
      f.fill("evenodd");
      f.fillStyle = "rgba(0,0,0,0.3)";
      for (let y = 0; y < h; y += 34) {
        if (y > y0 - 6 && y < y1) {
          f.fillRect(0, y, x0, 3);
          f.fillRect(x1, y, w - x1, 3);
        } else f.fillRect(0, y, w, 3);
      }
      f.strokeStyle = "#4a2a18";
      f.lineWidth = 9;
      f.strokeRect(x0, y0, x1 - x0, y1 - y0);
      f.lineWidth = 5;
      f.beginPath();
      f.moveTo(w * 0.5, y0);
      f.lineTo(w * 0.5, y1);
      f.moveTo(x0, (y0 + y1) / 2);
      f.lineTo(x1, (y0 + y1) / 2);
      f.stroke();
      /* lareira */
      const fx = w * 0.5, fy = h * 0.64;
      f.fillStyle = "#3b2a25";
      f.fillRect(fx - 78, fy - 80, 156, 86);
      f.fillStyle = "#4a352d";
      f.fillRect(fx - 90, fy - 90, 180, 12);
      f.fillStyle = "#0c0604";
      f.beginPath();
      f.moveTo(fx - 54, fy + 6);
      f.lineTo(fx - 54, fy - 36);
      f.quadraticCurveTo(fx, fy - 76, fx + 54, fy - 36);
      f.lineTo(fx + 54, fy + 6);
      f.fill();
    },

    floresta(b, f, w, h) {
      const r = seeded(53);
      sky(b, w, h, "#06141c", "#0e3036", "#1e4a44", 0.5, 0.15, r);
      pines(b, w, h, h * 0.42, h * 0.11, "#12373a", r);
      pines(b, w, h, h * 0.5, h * 0.15, "#0c282b", r);
      pines(b, w, h, h * 0.6, h * 0.21, "#07191c", r);
      glow(b, w * 0.5, h * 0.5, w * 0.7, "rgba(90,170,150,0.09)");
      pines(f, w, h, h * 0.75, h * 0.17, "#030d0f", r);
    },

    praia(b, f, w, h) {
      const r = seeded(67);
      sky(b, w, h, "#0a1030", "#1b2f5e", "#4a5578", 0.68, 0.2, r);
      const sea = h * 0.46;
      b.fillStyle = grad(b, 0, sea, 0, h, [[0, "#1d3a5e"], [0.3, "#0f2440"], [1, "#07101f"]]);
      b.fillRect(0, sea, w, h - sea);
      for (let i = 0; i < 70; i++) {
        const p = r(), y = sea + 4 + p * h * 0.17;
        const spread = 10 + p * 70;
        b.fillStyle = "rgba(220,232,255," + (0.4 - p * 0.32) + ")";
        b.fillRect(w * 0.68 + (r() - 0.5) * spread * 2, y, 6 + r() * 20, 1.5);
      }
      f.fillStyle = "#0a0d18";
      f.beginPath();
      f.moveTo(0, h * 0.54);
      f.quadraticCurveTo(w * 0.2, h * 0.5, w * 0.34, h * 0.62);
      f.quadraticCurveTo(w * 0.6, h * 0.67, w, h * 0.65);
      f.lineTo(w, h);
      f.lineTo(0, h);
      f.fill();
      const lx = w * 0.14, ly = h * 0.52;
      f.fillStyle = "#c9cde0";
      f.beginPath();
      f.moveTo(lx - 9, ly);
      f.lineTo(lx - 5, ly - 62);
      f.lineTo(lx + 5, ly - 62);
      f.lineTo(lx + 9, ly);
      f.fill();
      f.fillStyle = "#a4475a";
      f.fillRect(lx - 7, ly - 42, 14, 12);
      f.fillStyle = "#ffe6a8";
      f.fillRect(lx - 5, ly - 74, 10, 12);
      glow(f, lx, ly - 68, 46, "rgba(255,225,150,0.5)");
    }
  };

  function layer(w, h, dpr) {
    const c = document.createElement("canvas");
    c.width = Math.round(w * dpr);
    c.height = Math.round(h * dpr);
    c.getContext("2d").scale(dpr, dpr);
    return c;
  }

  function paint() {
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    W = canvas.clientWidth || window.innerWidth;
    H = canvas.clientHeight || window.innerHeight;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    back = layer(W, H, dpr);
    front = layer(W, H, dpr);
    PAINT[place](back.getContext("2d"), front.getContext("2d"), W, H);
    drops = [];
    beads = [];
    const r = seeded(97);
    flies = Array.from({ length: 14 }, () => ({ x: r() * W, y: H * (0.38 + r() * 0.26), p: r() * 6.28 }));
    stars = Array.from({ length: 36 }, () => ({ x: r() * W, y: r() * H * 0.34, p: r() * 6.28 }));
    draw(0);
  }

  function updateDrops(dt) {
    const want = Math.round(weather.rain * weather.rain * 190 + (weather.rain > 0.01 ? 18 : 0));
    while (drops.length < want) drops.push({ x: rnd(-W * 0.3, W * 1.3), y: rnd(-H, H * 0.7), z: rnd(0.4, 1) });
    if (drops.length > want) drops.length = want;
    const slant = weather.wind * 0.55;
    g.strokeStyle = "rgba(195,216,255,0.48)";
    g.lineWidth = 1.2;
    g.beginPath();
    for (const d of drops) {
      const speed = (520 + weather.rain * 420) * d.z;
      d.y += speed * dt;
      d.x += speed * slant * dt;
      if (d.y > H * 0.72) {
        d.y = rnd(-80, -10);
        d.x = rnd(-W * 0.4, W * 1.1);
      }
      const len = (9 + weather.rain * 16) * d.z;
      g.moveTo(d.x, d.y);
      g.lineTo(d.x - len * slant, d.y - len);
    }
    g.stroke();
  }

  /* gotas escorrendo no vidro, só no quarto e na cabana */
  function updateBeads(dt) {
    if (place !== "quarto" && place !== "cabana") return;
    const bottom = place === "quarto" ? H * 0.65 : H * 0.46;
    const top = place === "quarto" ? 0 : H * 0.11;
    const x0 = place === "quarto" ? W * 0.06 : W * 0.17;
    const want = Math.round(weather.rain * 34);
    while (beads.length < want) beads.push({ x: rnd(x0, W - x0), y: rnd(top, bottom), s: rnd(1.2, 2.8), v: 0 });
    if (beads.length > want) beads.length = want;
    for (const b of beads) {
      if (b.v === 0 && Math.random() < dt * 0.12) b.v = rnd(30, 110);
      b.y += b.v * dt;
      if (b.v && Math.random() < dt * 1.5) b.v = 0;
      if (b.y > bottom) { b.y = top; b.x = rnd(x0, W - x0); b.v = 0; }
      if (b.v) {
        g.fillStyle = "rgba(200,220,255,0.12)";
        g.fillRect(b.x - 0.5, b.y - b.v * 0.22, 1, b.v * 0.22);
      }
      g.fillStyle = "rgba(215,230,255,0.45)";
      g.beginPath();
      g.arc(b.x, b.y, b.s, 0, 6.28);
      g.fill();
    }
  }

  function flames(t) {
    const power = 0.35 + weather.fire * 0.65;
    const fx = W * 0.5, fy = H * 0.64;
    glow(g, fx, fy - 10, W * (0.5 + 0.05 * Math.sin(t * 7) + 0.03 * Math.sin(t * 13)),
      "rgba(255,120,40," + (0.22 * power).toFixed(3) + ")");
    if (weather.fire <= 0.01) {
      g.fillStyle = "#c4471c";
      for (let i = -3; i <= 3; i++) g.fillRect(fx + i * 12, fy - 2, 7, 3);
      return;
    }
    ["#e2531b", "#ff9327", "#ffd36b"].forEach((color, k) => {
      g.fillStyle = color;
      for (let i = -1; i <= 1; i++) {
        const x = fx + i * (26 - k * 7);
        const hh = (44 - k * 11 - Math.abs(i) * 9) * power * (1 + 0.18 * Math.sin(t * (8 + i * 2 + k) + i * 2));
        const ww = 17 - k * 4;
        g.beginPath();
        g.moveTo(x - ww, fy + 3);
        g.quadraticCurveTo(x - ww, fy - hh * 0.5, x + Math.sin(t * 5 + i + k) * 5, fy - hh);
        g.quadraticCurveTo(x + ww, fy - hh * 0.4, x + ww, fy + 3);
        g.fill();
      }
    });
  }

  function makeBolt() {
    const pts = [[rnd(W * 0.2, W * 0.8), 0]];
    const end = H * rnd(0.28, 0.46);
    while (pts[pts.length - 1][1] < end) {
      const p = pts[pts.length - 1];
      pts.push([p[0] + rnd(-26, 26), p[1] + rnd(16, 40)]);
    }
    return { pts, life: 0.22 };
  }

  function draw(dt) {
    if (!back) return;
    const t = performance.now() / 1000;
    g.drawImage(back, 0, 0, W, H);

    if (weather.rain < 0.45) {
      const clear = 1 - weather.rain / 0.45;
      g.fillStyle = "#fff";
      for (const s of stars) {
        g.globalAlpha = clear * (0.35 + 0.3 * Math.sin(t * 1.3 + s.p));
        g.fillRect(s.x, s.y, 1.5, 1.5);
      }
      g.globalAlpha = 1;
    }

    clouds(t);
    if (nights >= 30) aurora(t);
    if (nights >= 7) shootingStar(t);

    const now = performance.now();
    while (flashQueue.length && flashQueue[0].at <= now) {
      const f = flashQueue.shift();
      flashLevel = f.power;
      if (f.power > 0.7) bolt = makeBolt();
    }
    if (flashLevel > 0.01) {
      g.fillStyle = "rgba(190,205,255," + (flashLevel * 0.55).toFixed(3) + ")";
      g.fillRect(0, 0, W, H);
      flashLevel *= Math.pow(0.012, dt);
    }
    if (bolt) {
      g.strokeStyle = "rgba(240,244,255," + Math.min(1, bolt.life * 6).toFixed(2) + ")";
      g.lineWidth = 2.2;
      g.beginPath();
      bolt.pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])));
      g.stroke();
      bolt.life -= dt;
      if (bolt.life <= 0) bolt = null;
    }

    if (place === "praia") {
      g.strokeStyle = "rgba(190,215,255,0.22)";
      g.lineWidth = 1.5;
      for (let i = 0; i < 4; i++) {
        const p = (t * 0.07 + i / 4) % 1;
        const y = H * 0.47 + p * p * H * 0.17;
        g.globalAlpha = Math.sin(p * Math.PI);
        g.beginPath();
        for (let x = 0; x <= W; x += 18) g.lineTo(x, y + Math.sin(x * 0.03 + i * 2 + t) * (2 + p * 4));
        g.stroke();
      }
      g.globalAlpha = 1;
    }

    updateDrops(dt);
    g.drawImage(front, 0, 0, W, H);
    splashes(dt);
    updateBeads(dt);
    if (place === "cabana") flames(t);
    else if (weather.fire > 0.01) glow(g, W * 0.9, H * 0.66, W * 0.6,
      "rgba(255,125,40," + (weather.fire * (0.22 + 0.04 * Math.sin(t * 9))).toFixed(3) + ")");

    const spot = SPOTS[place];
    if (nights >= 1) cat(...spot.cat(), t);
    if (nights >= 14) owl(...spot.owl(), t);

    if (nights >= 3 || weather.crickets > 0.01 || (place === "floresta" && weather.rain < 0.4)) {
      for (const f of flies) {
        const a = Math.max(0, Math.sin(t * 1.4 + f.p));
        const x = f.x + Math.sin(t * 0.35 + f.p) * 24, y = f.y + Math.cos(t * 0.5 + f.p * 2) * 14;
        g.fillStyle = "rgba(220,255,140," + (a * 0.9).toFixed(2) + ")";
        g.fillRect(x, y, 2.5, 2.5);
        if (a > 0.6) glow(g, x, y, 11, "rgba(200,255,120,0.22)");
      }
    }

    /* ao trocar de lugar, o anterior se desfaz suavemente */
    if (fading > 0 && previous) {
      g.globalAlpha = fading;
      g.drawImage(previous, 0, 0, W, H);
      g.globalAlpha = 1;
      fading -= dt * 1.6;
    }
  }

  /* onde o gato e a coruja se acomodam em cada lugar: [x, y] em fração da tela */
  const SPOTS = {
    quarto: { cat: () => [W * 0.74, H * 0.66], owl: () => [W * 0.17, H * 0.34] },
    telhado: { cat: () => [W * 0.3, H * 0.462], owl: () => [W * 0.86, H * 0.41] },
    barraca: { cat: () => [W * 0.74, H * 0.645], owl: () => [W * 0.5, H * 0.07] },
    cabana: { cat: () => [W * 0.5 + 40, H * 0.64 - 89], owl: () => [W * 0.26, H * 0.47] },
    floresta: { cat: () => [W * 0.7, H * 0.63], owl: () => [W * 0.2, H * 0.4] },
    praia: { cat: () => [W * 0.31, H * 0.592], owl: () => [W * 0.14, H * 0.52 - 74] }
  };

  function aurora(t) {
    g.lineCap = "round";
    ["rgba(90,255,180,", "rgba(110,200,255,", "rgba(190,130,255,"].forEach((color, i) => {
      for (const [width, alpha] of [[54, 0.045], [22, 0.07]]) {
        g.strokeStyle = color + alpha + ")";
        g.lineWidth = width;
        g.beginPath();
        for (let x = -20; x <= W + 20; x += 24) {
          g.lineTo(x, H * (0.17 + i * 0.045) + Math.sin(x * 0.014 + t * 0.22 + i * 1.7) * H * 0.035);
        }
        g.stroke();
      }
    });
    g.lineCap = "butt";
  }

  function shootingStar(t) {
    const p = (t % 11) / 0.9;
    if (p > 1) return;
    const k = Math.floor(t / 11);
    const x = W * (0.15 + ((k * 0.37) % 0.6)) + p * W * 0.3;
    const y = H * (0.08 + ((k * 0.23) % 0.14)) + p * H * 0.09;
    g.strokeStyle = "rgba(255,250,225," + Math.sin(p * Math.PI).toFixed(2) + ")";
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x - 38, y - 15);
    g.stroke();
  }

  function oval(x, y, rx, ry, color) {
    g.fillStyle = color;
    g.beginPath();
    g.ellipse(x, y, rx, ry, 0, 0, 6.29);
    g.fill();
  }

  function triangle(a, b, c, color) {
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(a[0], a[1]);
    g.lineTo(b[0], b[1]);
    g.lineTo(c[0], c[1]);
    g.fill();
  }

  /* gato enrolado, respirando; (x, y) é onde ele encosta */
  function cat(x, y, t) {
    const breath = 1 + Math.sin(t * 1.8) * 0.06;
    oval(x, y - 13 * breath, 27, 13 * breath, "#d58d4c");
    g.strokeStyle = "#a9632e";
    g.lineWidth = 2.5;
    for (const dx of [-12, -3, 6]) {
      g.beginPath();
      g.moveTo(x + dx, y - 24 * breath);
      g.lineTo(x + dx + 3, y - 17 * breath);
      g.stroke();
    }
    triangle([x + 11, y - 18], [x + 12, y - 33], [x + 21, y - 24], "#d58d4c");
    triangle([x + 22, y - 24], [x + 31, y - 32], [x + 31, y - 17], "#d58d4c");
    oval(x + 21, y - 14, 12, 11, "#e09b59");
    g.strokeStyle = "#4a2710";
    g.lineWidth = 1.4;
    for (const dx of [17, 26]) {
      g.beginPath();
      g.arc(x + dx, y - 16, 2.8, 0.2, Math.PI - 0.2);
      g.stroke();
    }
    oval(x + 21.5, y - 11, 1.6, 1.2, "#7a3d24");
    g.strokeStyle = "#b9743a";
    g.lineWidth = 7;
    g.lineCap = "round";
    g.beginPath();
    g.moveTo(x - 24, y - 7);
    g.quadraticCurveTo(x - 6, y + 3, x + 13, y - 3);
    g.stroke();
    g.lineCap = "butt";
  }

  function owl(x, y, t) {
    g.fillStyle = "#3a2a22";
    g.fillRect(x - 24, y - 1, 48, 4);
    triangle([x - 12, y - 24], [x - 11, y - 40], [x - 2, y - 31], "#8a684c");
    triangle([x + 12, y - 24], [x + 11, y - 40], [x + 2, y - 31], "#8a684c");
    oval(x, y - 17, 13, 18, "#8a684c");
    oval(x, y - 12, 8, 11, "#c3a27f");
    const blink = t % 5 < 0.18;
    for (const dx of [-5.5, 5.5]) {
      if (blink) {
        g.fillStyle = "#2a1c12";
        g.fillRect(x + dx - 4, y - 26, 8, 1.5);
      } else {
        oval(x + dx, y - 25, 4.8, 4.8, "#ffd45c");
        oval(x + dx, y - 25, 2.1, 2.1, "#1a1008");
      }
    }
    triangle([x - 2.5, y - 21], [x + 2.5, y - 21], [x, y - 16], "#e8a13c");
  }

  /* nuvens passando: uma imagem pronta, só mudando de lugar */
  function clouds(t) {
    if (!cloud) {
      cloud = document.createElement("canvas");
      cloud.width = 260;
      cloud.height = 90;
      const c = cloud.getContext("2d");
      [[80, 52, 55], [135, 40, 62], [185, 55, 50]].forEach(([x, y, r]) => glow(c, x, y, r, "rgba(150,165,205,0.2)"));
    }
    [[7, 0.07, 1.3, 0], [11, 0.2, 1, 0.45], [4.5, 0.29, 1.7, 0.75]].forEach(([speed, y, size, start]) => {
      const w = cloud.width * size;
      const x = ((t * speed + start * (W + w)) % (W + w)) - w;
      g.drawImage(cloud, x, H * y, w, cloud.height * size);
    });
  }

  /* respingos onde a chuva encontra o chão, o telhado ou o mar */
  const GROUND = { telhado: [0.47, 0.535], barraca: [0.56, 0.64], floresta: [0.6, 0.66], praia: [0.49, 0.58] };
  function splashes(dt) {
    const area = GROUND[place];
    if (!area) return;
    if (ripples.length < 24 && Math.random() < weather.rain * dt * 38) {
      ripples.push({ x: rnd(W * 0.12, W * 0.88), y: H * rnd(area[0], area[1]), age: 0 });
    }
    g.lineWidth = 1;
    ripples = ripples.filter((r) => (r.age += dt) < 0.5);
    for (const r of ripples) {
      const p = r.age / 0.5;
      g.strokeStyle = "rgba(205,225,255," + ((1 - p) * 0.65).toFixed(2) + ")";
      g.beginPath();
      g.ellipse(r.x, r.y, 2 + p * 11, 0.8 + p * 3.2, 0, 0, 6.29);
      g.stroke();
    }
  }

  function loop(now) {
    if (!running) return;
    raf = requestAnimationFrame(loop);
    const dt = (now - last) / 1000;
    if (dt < 0.031) return;
    last = now;
    draw(Math.min(dt, 0.05));
  }

  return {
    init(el) {
      canvas = el;
      g = canvas.getContext("2d", { alpha: false });
      let timer = 0;
      window.addEventListener("resize", () => {
        clearTimeout(timer);
        timer = setTimeout(paint, 150);
      });
      paint();
    },
    setMotion(on) {
      motion = on;
      if (!on) {
        this.stop();
        fading = 0;
        draw(0.016);
      }
    },
    setNights(n) {
      if (n === nights) return;
      nights = n;
      if (!running) draw(0.016);
    },
    setPlace(p) {
      if (p === place && back) return;
      fading = 0;
      if (back && motion && running) {
        previous = previous || document.createElement("canvas");
        previous.width = canvas.width;
        previous.height = canvas.height;
        previous.getContext("2d").drawImage(canvas, 0, 0);
        fading = 1;
      }
      place = PAINT[p] ? p : "quarto";
      ripples = [];
      paint();
    },
    setWeather(w) {
      Object.assign(weather, w);
      if (!running) draw(0.016);
    },
    flash(power, delayMs) {
      if (!running) return;
      const at = performance.now() + (delayMs || 0);
      const p = reduced ? power * 0.25 : power;
      flashQueue.push({ at, power: p }, { at: at + 140, power: p * 0.7 });
    },
    start() {
      if (running || !motion) return;
      running = true;
      last = performance.now();
      raf = requestAnimationFrame(loop);
    },
    stop() {
      running = false;
      cancelAnimationFrame(raf);
      flashQueue = [];
      flashLevel = 0;
    },
    /* figura quadrada do lugar, usada no player da tela de bloqueio */
    artwork(p) {
      const el = document.createElement("canvas");
      el.width = el.height = 360;
      this.thumbnail(el, p);
      return el.toDataURL("image/jpeg", 0.85);
    },
    thumbnail(el, p) {
      const w = 360, h = 640;
      const a = layer(w, h, 1), b = layer(w, h, 1);
      PAINT[p](a.getContext("2d"), b.getContext("2d"), w, h);
      const c = el.getContext("2d");
      const sh = w * (el.height / el.width);
      const sy = h * 0.43 - sh / 2;
      c.drawImage(a, 0, sy, w, sh, 0, 0, el.width, el.height);
      c.drawImage(b, 0, sy, w, sh, 0, 0, el.width, el.height);
    }
  };
})();

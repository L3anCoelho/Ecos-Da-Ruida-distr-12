// Iluminação: hora do dia, sol e sombras, postes, janelas acesas, faróis e lanterna.
// Funciona com um "mapa de luz": uma folha pequena pintada com a cor do ambiente, onde
// cada luz é somada. No fim ela é multiplicada sobre a cena. Lanternas, faróis e postes
// são barrados pelas paredes (o alcance é calculado com raios) e clareiam as fachadas.
const Luz = (() => {
  'use strict';
  // cor do ambiente em cada hora (multiplica a cena)
  const CEU = [
    [0, 60, 74, 124],
    [4.8, 60, 74, 124],
    [5.8, 150, 118, 134],
    [7, 255, 220, 188],
    [9, 255, 250, 242],
    [15.5, 255, 249, 236],
    [17.2, 255, 208, 152],
    [18.3, 204, 132, 118],
    [19.2, 92, 88, 138],
    [20.4, 60, 74, 124],
    [24, 60, 74, 124],
  ];
  const mapa = document.createElement('canvas'),
    m = mapa.getContext('2d');
  const sodio = [255, 190, 112],
    branca = [255, 240, 206],
    casa = [255, 196, 112];

  function ambiente(h = Mundo.hora) {
    let i = 1;
    while (CEU[i][0] < h && i < CEU.length - 1) i++;
    const a = CEU[i - 1],
      b = CEU[i],
      k = Math.max(0, Math.min(1, (h - a[0]) / (b[0] - a[0])));
    return [1, 2, 3].map((n) => Math.round(a[n] + (b[n] - a[n]) * k));
  }
  /** 0 de dia, 1 na noite fechada. */
  function escuro() {
    const [r, v] = ambiente();
    return Math.max(0, Math.min(1, 1 - (r * 0.5 + v * 0.5 - 68) / 145));
  }
  function relogio() {
    const h = Mundo.hora,
      mm = Math.floor((h % 1) * 6) * 10;
    return (
      String(Math.floor(h)).padStart(2, '0') +
      ':' +
      String(mm).padStart(2, '0') +
      (h < 5.5 || h >= 19 ? ' · noite' : h < 12 ? ' · manhã' : h < 17.5 ? ' · tarde' : ' · anoitecendo')
    );
  }
  /** Para onde (e quão longe) as sombras caem, já na vista atual. */
  function sol() {
    const t = (Mundo.hora - 5.8) / 12.8;
    if (t <= 0 || t >= 1) {
      const [x, y] = vista(0.5, 0.45);
      return { x, y, forca: 0.24 }; // luar
    }
    const alto = Math.sin(Math.PI * t),
      longe = Math.min(2, 0.3 + 0.42 / Math.max(0.18, alto)),
      [x, y] = vista(-Math.cos(Math.PI * t) * longe, 0.4 * longe);
    return { x, y, forca: 0.5 * Math.min(1, alto * 2.6 + 0.12) };
  }
  const cor = ([r, v, a], k = 1) =>
    `rgb(${Math.round(Math.min(255, r * k))},${Math.round(Math.min(255, v * k))},${Math.round(Math.min(255, a * k))})`;
  const corA = ([r, v, a], k) => `rgba(${r},${v},${a},${Math.max(0, Math.min(1, k)).toFixed(3)})`;
  function corDoCeu() {
    const a = ambiente();
    return cor([a[0] * 0.62, a[1] * 0.74, a[2] * 0.82]);
  }

  // alguns postes estão queimados e uns poucos piscam
  const sorte = (id) => ((id * 2654435761) >>> 0) % 100;
  function posteAceso(o) {
    if (escuro() < 0.35) return false;
    const n = sorte(o.id);
    if (n < 18) return false;
    if (n < 25) return Math.sin(time * 23 + n) + Math.sin(time * 7.3 + n) > -0.5;
    return true;
  }

  // ------------------------------------------------------------ raios e paredes
  /** Paredes (na vista atual) que podem barrar uma luz em (x, y) com alcance R. */
  function paredes(wx, wy, R, comCarros, menos) {
    const l = [];
    for (const o of nearby([wx - R, wy - R, wx + R, wy + R])) {
      if (o.type === 'house') {
        const p = viewObject(o).p;
        for (let i = 0; i < p.length; i++) l.push({ a: p[i], b: p[(i + 1) % p.length], casa: o });
      } else if (
        comCarros &&
        (o.type === 'car' || o.type === 'carroca') &&
        o !== menos &&
        o.i !== menos?.reboque
      ) {
        const { a, l: b } = Veiculos.MEDIDA[o.type],
          c = [
            [-a, -b],
            [a, -b],
            [a, b],
            [-a, b],
          ].map(([u, v]) => vista(...Veiculos.noMundo(o, u, v)));
        for (let i = 0; i < 4; i++) l.push({ a: c[i], b: c[(i + 1) % 4], casa: null });
      }
    }
    return l;
  }
  /** Até onde a luz chega em cada direção. Devolve o contorno e as paredes tocadas. */
  function alcance(x, y, R, segs, ang = null, meia = Math.PI) {
    const angs = [],
      n = ang === null ? 40 : 26;
    const base = ang ?? 0;
    for (let i = 0; i <= n; i++) angs.push(-meia + (2 * meia * i) / n);
    for (const s of segs)
      for (const [px, py] of [s.a, s.b]) {
        if (Math.hypot(px - x, py - y) > R * 1.4) continue;
        let d = Math.atan2(py - y, px - x) - base;
        d = Math.atan2(Math.sin(d), Math.cos(d));
        if (Math.abs(d) < meia) angs.push(d - 0.0008, d + 0.0008);
      }
    angs.sort((a, b) => a - b);
    const pts = [],
      toques = new Map();
    for (const d of angs) {
      const dx = Math.cos(base + d),
        dy = Math.sin(base + d);
      let t = R,
        seg = null,
        su = 0;
      for (const s of segs) {
        const ex = s.b[0] - s.a[0],
          ey = s.b[1] - s.a[1],
          det = dx * ey - dy * ex;
        if (Math.abs(det) < 1e-9) continue;
        const ax = s.a[0] - x,
          ay = s.a[1] - y,
          k = (ax * ey - ay * ex) / det,
          u = (ax * dy - ay * dx) / det;
        if (k > 0.02 && k < t && u >= 0 && u <= 1) {
          t = k;
          seg = s;
          su = u;
        }
      }
      pts.push([x + dx * t, y + dy * t]);
      if (seg?.casa) {
        const q = toques.get(seg);
        if (q) {
          q[0] = Math.min(q[0], su);
          q[1] = Math.max(q[1], su);
        } else toques.set(seg, [su, su]);
      }
    }
    return { pts, toques };
  }

  const guardados = new Map(); // postes não se mexem: o contorno é calculado uma vez
  let giroGuardado = -1;

  function mancha(c, x, y, R, rgb, forca, pts) {
    const f = c.createRadialGradient(x, y, 0, x, y, R);
    f.addColorStop(0, corA(rgb, forca));
    f.addColorStop(0.25, corA(rgb, forca * 0.72));
    f.addColorStop(0.6, corA(rgb, forca * 0.24));
    f.addColorStop(1, corA(rgb, 0));
    c.fillStyle = f;
    c.beginPath();
    if (pts) pts.forEach(([a, b], i) => (i ? c.lineTo(a, b) : c.moveTo(a, b)));
    else c.arc(x, y, R, 0, 7);
    c.closePath();
    c.fill();
  }

  /** Clareia o pedaço de fachada que a luz alcança. */
  function parede(c, o, l) {
    const { seg, de, ate, luz } = l,
      ex = seg.b[0] - seg.a[0],
      ey = seg.b[1] - seg.a[1],
      len = Math.hypot(ex, ey);
    if (len < 0.2 || ate - de < 0.01) return;
    const u0 = ((luz.x - seg.a[0]) * ex + (luz.y - seg.a[1]) * ey) / len,
      D = Math.abs((luz.x - seg.a[0]) * ey - (luz.y - seg.a[1]) * ex) / len;
    // só a face que está de frente para a câmera
    let ny = ex / len;
    if ((luz.x - seg.a[0]) * -ey + (luz.y - seg.a[1]) * ex < 0) ny = -ny;
    if (ny < 0.03 || D > luz.R) return;
    const R = Math.sqrt(luz.R * luz.R - D * D),
      forca = luz.forca * (1 - D / luz.R) * 0.95;
    c.save();
    c.transform(ex / len, (ey / len) * Y, 0, 1, seg.a[0], seg.a[1] * Y);
    const f = c.createRadialGradient(u0, -luz.alto, 0, u0, -luz.alto, R);
    f.addColorStop(0, corA(luz.rgb, forca));
    f.addColorStop(0.35, corA(luz.rgb, forca * 0.6));
    f.addColorStop(1, corA(luz.rgb, 0));
    c.fillStyle = f;
    if (luz.cone) {
      // farol e lanterna são baixos: a parte de cima da parede fica escura
      c.fillRect(de * len, -Math.min(o.h, 1.9), (ate - de) * len, Math.min(o.h, 1.9));
      c.globalAlpha = 0.45;
      if (o.h > 1.9) c.fillRect(de * len, -Math.min(o.h, 2.9), (ate - de) * len, Math.min(o.h, 2.9) - 1.9);
    } else c.fillRect(de * len, -o.h, (ate - de) * len, o.h);
    c.restore();
  }

  /** Retângulos das janelas (mesma conta da fachada em jogo.js). */
  function janelas(c, o, fill) {
    const fr = frontage(o);
    c.fillStyle = fill;
    o.p.forEach((a, i) => {
      const b = o.p[(i + 1) % o.p.length],
        len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len <= 2.8) return;
      let ny = (b[0] - a[0]) / len;
      const mx = (a[0] + b[0]) / 2,
        my = (a[1] + b[1]) / 2,
        nx = -(b[1] - a[1]) / len;
      if (inside(o.p, mx + nx * 0.1, my + ny * 0.1)) ny = -ny;
      if (ny < 0.05) return;
      const vaos = Math.max(1, Math.floor(len / 3.1)),
        andares = Math.max(1, Math.floor(o.h / 2.8));
      c.save();
      c.transform((b[0] - a[0]) / len, ((b[1] - a[1]) / len) * Y, 0, 1, a[0], a[1] * Y);
      for (let j = 0; j < andares; j++)
        for (let k = 0; k < vaos; k++) {
          if (!j && !k && fr.has(i)) continue;
          if (fr.has(i) && !j && [1, 3, 5].includes(o.id % 7)) continue; // portão na frente
          if ((o.id * 7 + i * 5 + j * 3 + k) % 4 === 0) continue; // nem todo cômodo aceso
          const x = ((k + 0.5) * len) / vaos,
            base = (-j * o.h) / andares,
            w = Math.min(2.3, (len / vaos) * 0.72);
          c.fillRect(x - w / 2, base - 2, w * 0.48, 1.1);
          c.fillRect(x + w * 0.04, base - 2, w * 0.46, 1.1);
        }
      c.restore();
    });
  }

  function preparar(W, H, div) {
    const w = Math.max(1, Math.ceil(W / div)),
      h = Math.max(1, Math.ceil(H / div));
    if (mapa.width !== w || mapa.height !== h) {
      mapa.width = w;
      mapa.height = h;
    }
    m.setTransform(1, 0, 0, 1, 0, 0);
    m.globalCompositeOperation = 'source-over';
    m.globalAlpha = 1;
  }
  function aplicarMapa(c, W, H, div) {
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalCompositeOperation = 'multiply';
    c.imageSmoothingEnabled = true;
    c.drawImage(mapa, 0, 0, mapa.width * div, mapa.height * div);
    c.imageSmoothingEnabled = false;
    c.globalCompositeOperation = 'source-over';
  }

  // ------------------------------------------------------------ rua
  function rua({ W, H, s, ox, oy, items, worldBox: wb }) {
    const esc = escuro(),
      nivel = Graficos.v.luz,
      amb = ambiente();
    if (esc < 0.12) {
      // de dia basta tingir a cena com a cor do sol
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.globalCompositeOperation = 'multiply';
      rect(g, 0, 0, W, H, cor(amb));
      g.globalCompositeOperation = 'source-over';
    } else {
      const div = nivel ? 2 : 3;
      preparar(W, H, div);
      const k = s / div;
      rect(m, 0, 0, mapa.width, mapa.height, cor(amb));

      // ---- junta as luzes que aparecem
      const luzes = [];
      if (giroGuardado !== giro || guardados.size > 900) {
        guardados.clear();
        giroGuardado = giro;
      }
      const por = (l) => luzes.push(l);
      for (const o of nearby([wb[0] - 9, wb[1] - 9, wb[2] + 9, wb[3] + 9]))
        if (o.type === 'pole' && posteAceso(o)) {
          const [x, y] = vista(o.x, o.y);
          const l = { x: x + 0.8, y, R: 10.5, rgb: sodio, forca: 0.95 * esc, alto: 5.8, poste: true };
          if (nivel === 2) {
            if (!guardados.has(o.id)) {
              const [wx, wy] = paraMundo(l.x, l.y);
              guardados.set(o.id, alcance(l.x, l.y, l.R, paredes(wx, wy, l.R, false)));
            }
            Object.assign(l, guardados.get(o.id));
          }
          por(l);
        }
      const cone = (wx, wy, dx, dy, R, meia, rgb, forca, alto, menos) => {
        if (wx < wb[0] - R || wx > wb[2] + R || wy < wb[1] - R || wy > wb[3] + R) return;
        const [x, y] = vista(wx, wy),
          [vx, vy] = vista(dx, dy),
          ang = Math.atan2(vy, vx),
          segs = nivel ? paredes(wx, wy, R, true, menos) : [];
        // três fachos um dentro do outro: o meio é mais forte
        for (const [f, p] of [
          [1, 0.34],
          [0.72, 0.33],
          [0.42, 0.33],
        ]) {
          const { pts, toques } = alcance(x, y, R, segs, ang, meia * f);
          por({ x, y, R, rgb, forca: forca * p, alto, cone: true, pts: [[x, y], ...pts], toques });
        }
      };
      for (const c of Veiculos.lista)
        if (c.farol && c.vida > 0) {
          for (const v of [-0.6, 0.6]) {
            const [x, y] = Veiculos.noMundo(c, 2.3, v);
            cone(x, y, c.dx, c.dy, 27, 0.36, branca, 0.72 * esc, 0.75, c);
          }
          const [x, y] = vista(...Veiculos.noMundo(c, -2.6, 0));
          por({
            x,
            y,
            R: c.freando ? 5 : 2.8,
            rgb: [255, 60, 40],
            forca: (c.freando ? 0.8 : 0.4) * esc,
            alto: 0.7,
          });
        }
      for (const j of Mundo.jogadores()) {
        if (j.casa !== null || j.carro !== null) continue;
        const [x, y] = vista(j.x, j.y);
        por({ x, y, R: 3.4, rgb: [150, 168, 215], forca: 0.3 * esc, alto: 1 });
        if (!j.luz) continue;
        const [dx, dy] = j.eu ? paraMundo(...face) : [j.fx, j.fy];
        cone(j.x, j.y, dx, dy, 17, 0.42, branca, 1.05 * esc, 1.2, null);
      }
      const casas = items.filter((o) => o.type === 'house');
      const acesas = new Set();
      for (const o of casas)
        if (Mundo.porta(o.id).luz) {
          acesas.add(o);
          const e = Mundo.entrada(o);
          if (e) {
            const [x, y] = vista(e.px + e.nx * 0.4, e.py + e.ny * 0.4);
            por({
              x,
              y,
              R: Mundo.porta(o.id).aberta ? 7 : 4.6,
              rgb: casa,
              forca: (Mundo.porta(o.id).aberta ? 0.85 : 0.5) * esc,
              alto: 1.4,
            });
          }
        }

      // ---- luz no chão
      m.globalCompositeOperation = 'lighter';
      m.setTransform(k, 0, 0, k * Y, ox / div, oy / div);
      const nasParedes = new Map();
      for (const l of luzes) {
        mancha(m, l.x, l.y, l.R, l.rgb, l.forca, l.pts);
        if (l.toques)
          for (const [seg, [de, ate]] of l.toques) {
            if (!nasParedes.has(seg.casa.id)) nasParedes.set(seg.casa.id, []);
            nasParedes.get(seg.casa.id).push({ seg, de, ate, luz: l });
          }
      }
      // ---- casas: tampam a luz do chão de trás, recebem luz na fachada e no telhado
      m.setTransform(k, 0, 0, k, ox / div, oy / div);
      const postes = luzes.filter((l) => l.poste);
      for (const o of casas) {
        m.globalCompositeOperation = 'source-over';
        m.globalAlpha = o.oculta ? 0.35 : 1;
        m.fillStyle = cor(amb);
        for (let i = 0; i < o.p.length; i++) {
          const a = o.p[i],
            b = o.p[(i + 1) % o.p.length];
          m.beginPath();
          m.moveTo(a[0], a[1] * Y);
          m.lineTo(b[0], b[1] * Y);
          m.lineTo(b[0], b[1] * Y - o.h);
          m.lineTo(a[0], a[1] * Y - o.h);
          m.fill();
        }
        polygon(m, projected(o.p, o.h), cor(amb));
        m.globalCompositeOperation = 'lighter';
        for (const l of nasParedes.get(o.id) || []) parede(m, o, l);
        if (o.h < 6.5)
          for (const l of postes) {
            if (l.x < o.b[0] - 7 || l.x > o.b[2] + 7 || l.y < o.b[1] - 7 || l.y > o.b[3] + 7) continue;
            m.save();
            polygon(m, projected(o.p, o.h));
            m.clip();
            m.transform(1, 0, 0, Y, 0, -o.h);
            mancha(m, l.x, l.y, 7.5, l.rgb, l.forca * 0.6);
            m.restore();
          }
        if (acesas.has(o)) janelas(m, o, corA([255, 246, 220], esc));
        m.globalAlpha = 1;
      }
      aplicarMapa(g, W, H, div);

      // ---- brilho em volta das lâmpadas
      g.setTransform(s, 0, 0, s, ox, oy);
      g.globalCompositeOperation = 'lighter';
      for (const l of luzes) {
        if (l.poste) mancha(g, l.x, l.y * Y - 5.95, 1.7, sodio, 0.5 * esc);
        else if (l.cone && l.alto < 1) mancha(g, l.x, l.y * Y - 0.75, 0.8, branca, 0.16 * esc);
      }
      g.globalCompositeOperation = 'source-over';
    }
    // ar dourado de manhã cedo e no fim da tarde
    const h = Mundo.hora,
      dourado = Math.max(0, 1 - Math.abs(h - 17.3) / 1.6, 1 - Math.abs(h - 6.8) / 1.4);
    if (dourado > 0.02 && nivel) {
      g.setTransform(1, 0, 0, 1, 0, 0);
      const { x } = sol(),
        f = g.createLinearGradient(x > 0 ? 0 : W, 0, x > 0 ? W : 0, H);
      f.addColorStop(0, corA([255, 176, 84], 0.22 * dourado));
      f.addColorStop(0.6, corA([255, 176, 84], 0.03 * dourado));
      f.addColorStop(1, corA([60, 40, 110], 0.1 * dourado));
      rect(g, 0, 0, W, H, f);
    }
  }

  // ------------------------------------------------------------ dentro das casas
  function comodo(c, { w, h, p, porta }) {
    const W = screenCanvas.width,
      H = screenCanvas.height,
      t = c.getTransform(),
      esc = escuro(),
      amb = ambiente(),
      div = 2;
    preparar(W, H, div);
    // de dia a janela clareia um pouco; de noite só o luar
    rect(m, 0, 0, mapa.width, mapa.height, cor([amb[0] * 0.78, amb[1] * 0.78, amb[2] * 0.82]));
    m.globalCompositeOperation = 'lighter';
    m.setTransform(t.a / div, 0, 0, t.d / div, t.e / div, t.f / div);
    const [cx0, cy0] = p(w * 0.47, h * 0.47, 2.3);
    if (porta.luz) {
      const treme = 1 - 0.03 * Math.max(0, Math.sin(time * 13) * Math.sin(time * 3.7));
      mancha(m, cx0, cy0 + 1.2, Math.max(w, h) * 1.25, [255, 214, 150], (0.4 + 0.5 * esc) * treme);
      mancha(m, cx0, cy0 + 0.6, 4, [255, 226, 170], 0.45 * treme);
    }
    const [jx, jy] = p(0.4, h * 0.44, 0.5);
    mancha(m, jx, jy, 4.5, esc > 0.5 ? [120, 150, 220] : [255, 226, 170], esc > 0.5 ? 0.32 : 0.35);
    if (porta.aberta) {
      const [a, b] = p(w * 0.35, h, 0.3);
      mancha(m, a, b, 3.5, esc > 0.5 ? [120, 145, 205] : [255, 236, 196], 0.4);
    }
    // lanternas: o facho corre pelo chão e sobe na parede
    m.transform(1, 0.5, -1, 0.5, 0, 0);
    const fachos = light
      ? [[player.x, player.y, (face[0] + face[1]) / Math.SQRT2, (face[1] - face[0]) / Math.SQRT2]]
      : [];
    for (const o of window.onlineActors ? onlineActors(indoors.id) : []) {
      if (o.luz) fachos.push([o.x, o.y, o.fx, o.fy]);
      mancha(m, o.x, o.y, 1.6, [150, 168, 215], 0.25 * esc);
    }
    mancha(m, player.x, player.y, 1.8, [150, 168, 215], 0.3 * esc);
    for (const [x, y, dx, dy] of fachos) {
      const a = Math.atan2(dy, dx);
      for (const f of [0.5, 0.36, 0.22]) {
        const pts = [[x, y]];
        for (let i = -5; i <= 5; i++)
          pts.push([x + Math.cos(a + (f * i) / 5) * 11, y + Math.sin(a + (f * i) / 5) * 11]);
        mancha(m, x, y, 11, branca, 0.36 * (0.35 + esc), pts);
      }
    }
    aplicarMapa(c, W, H, div);
    c.setTransform(t);
    // lâmpada pendurada
    const [tx, ty] = p(w * 0.47, h * 0.47, 2.95);
    line(
      c,
      [
        [tx, ty],
        [cx0, cy0],
      ],
      '#2c2a24',
      0.03,
    );
    rect(c, cx0 - 0.07, cy0 - 0.05, 0.14, 0.17, porta.luz ? '#fff0c0' : '#6f6c5e');
    if (porta.luz) {
      c.globalCompositeOperation = 'lighter';
      mancha(c, cx0, cy0, 0.9, casa, 0.55);
      c.globalCompositeOperation = 'source-over';
    }
  }

  return { escuro, sol, relogio, corDoCeu, posteAceso, rua, comodo, janelas, ambiente };
})();

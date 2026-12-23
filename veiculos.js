// Veículos do Várzea: carros dirigíveis, carroças, engate e guincho.
// Física em metros, segundos e quilos: motor, freio, atrito dos pneus (dá para
// derrapar), piso, batidas com impulso e reboque. Quem dirige faz as contas do
// carro; os outros jogadores só recebem o resultado (veja sala.js e mundo.js).
const Veiculos = (() => {
  'use strict';
  const MEDIDA = {
    car: { a: 2.32, l: 0.95, massa: 1050, eixo: 2.9, carga: 3 },
    carroca: { a: 1.35, l: 0.85, massa: 220, eixo: 2.45, carga: 8 },
  };
  const FRENTE = 1.2, // distância do centro até cada eixo
    TRAS = 1.3;
  const lista = [];
  const soltos = new Set(); // empurrados: continuam rolando até parar
  let sacudida = 0;

  function novo(o, r) {
    Object.assign(o, {
      i: lista.length,
      v: 0, // velocidade para a frente
      lat: 0, // velocidade de lado (derrapagem)
      giro: 0, // rotação (rad/s)
      volante: 0,
      ocup: [null, null], // [motorista, carona]
      reboque: null,
      puxadoPor: null,
      farol: false,
      freando: false,
      carga: [],
      vida: 100,
      quebrado: o.type === 'car' && r() < 0.18,
      mexido: false,
      alvo: null,
    });
    lista.push(o);
    return o;
  }

  const normal = (c) => [-c.dy, c.dx];
  const noMundo = (c, u, v) => [c.x + c.dx * u - c.dy * v, c.y + c.dy * u + c.dx * v];
  const noCarro = (c, x, y) => [(x - c.x) * c.dx + (y - c.y) * c.dy, (y - c.y) * c.dx - (x - c.x) * c.dy];
  /** Distância de um ponto até a lataria (0 = encostado ou dentro). */
  function distancia(c, x, y) {
    const [u, v] = noCarro(c, x, y),
      m = MEDIDA[c.type];
    return Math.hypot(Math.max(0, Math.abs(u) - m.a), Math.max(0, Math.abs(v) - m.l));
  }
  const cabe = (c) => MEDIDA[c.type].carga;

  function massaTotal(c) {
    let m = MEDIDA[c.type].massa + c.carga.length * 45;
    if (c.reboque !== null) m += massaTotal(lista[c.reboque]);
    return m;
  }

  // ------------------------------------------------------------ batidas
  function pontos(c) {
    const { a, l } = MEDIDA[c.type];
    return [
      [a, l],
      [a, -l],
      [-a, l],
      [-a, -l],
      [a, 0],
      [-a, 0],
      [0, l],
      [0, -l],
      [a / 2, l],
      [a / 2, -l],
      [-a / 2, l],
      [-a / 2, -l],
    ];
  }
  /** Aplica um choque no ponto (px, py), com a normal (nx, ny) empurrando o veículo. */
  function impulso(c, px, py, nx, ny, prof, outro) {
    c.x += nx * prof;
    c.y += ny * prof;
    const m = MEDIDA[c.type].massa,
      I = m * 1.9,
      rx = px - c.x,
      ry = py - c.y,
      [ex, ey] = normal(c);
    let vx = c.dx * c.v + ex * c.lat,
      vy = c.dy * c.v + ey * c.lat;
    let ox = 0,
      oy = 0,
      inv = 0;
    if (outro) {
      const [qx, qy] = normal(outro);
      ox = outro.dx * outro.v + qx * outro.lat;
      oy = outro.dy * outro.v + qy * outro.lat;
      inv = 1 / massaTotal(outro);
    }
    const vn = (vx - c.giro * ry - ox) * nx + (vy + c.giro * rx - oy) * ny;
    if (vn >= 0) return 0;
    const rn = rx * ny - ry * nx,
      j = (-1.18 * vn) / (1 / m + (rn * rn) / I + inv);
    vx += (j * nx) / m;
    vy += (j * ny) / m;
    // raspar na parede também segura um pouco
    const tx = -ny,
      ty = nx,
      vt = vx * tx + vy * ty;
    vx -= tx * vt * 0.06;
    vy -= ty * vt * 0.06;
    c.giro += (rn * j) / I;
    c.giro = Math.max(-3, Math.min(3, c.giro));
    c.v = vx * c.dx + vy * c.dy;
    c.lat = vx * ex + vy * ey;
    if (outro) {
      const [qx, qy] = normal(outro);
      ox -= j * nx * inv;
      oy -= j * ny * inv;
      outro.v = ox * outro.dx + oy * outro.dy;
      outro.lat = ox * qx + oy * qy;
      outro.giro -= ((px - outro.x) * ny - (py - outro.y) * nx) * j * inv * 0.35;
      outro.mexido = true;
      if (outro.ocup[0] === null) soltos.add(outro);
    }
    return -vn;
  }

  function colidir(c, trem) {
    let pancada = 0;
    const { a, l } = MEDIDA[c.type];
    for (const o of nearby([c.x - 4, c.y - 4, c.x + 4, c.y + 4])) {
      if (o === c || trem.includes(o)) continue;
      if (o.type === 'house') {
        for (const [u, v] of pontos(c)) {
          const [x, y] = noMundo(c, u, v);
          if (x < o.b[0] || x > o.b[2] || y < o.b[1] || y > o.b[3] || !inside(o.p, x, y)) continue;
          const q = nearest([...o.p, o.p[0]], x, y),
            d = q.d || 1e-6;
          pancada = Math.max(
            pancada,
            impulso(c, x, y, (q.point[0] - x) / d, (q.point[1] - y) / d, Math.min(q.d, 0.6)),
          );
        }
      } else if (o.type === 'tree' || o.type === 'pole') {
        const [u, v] = noCarro(c, o.x, o.y),
          fu = a + 0.22 - Math.abs(u),
          fv = l + 0.22 - Math.abs(v);
        if (fu <= 0 || fv <= 0) continue;
        const [ex, ey] = normal(c),
          s = fu < fv ? -Math.sign(u || 1) : -Math.sign(v || 1);
        const n = fu < fv ? [c.dx * s, c.dy * s] : [ex * s, ey * s];
        pancada = Math.max(pancada, impulso(c, o.x, o.y, n[0], n[1], Math.min(fu, fv)));
      } else if (o.type === 'car' || o.type === 'carroca') {
        if (Math.hypot(o.x - c.x, o.y - c.y) > a + MEDIDA[o.type].a + 0.5) continue;
        const m = MEDIDA[o.type];
        const toca = (dono, alvo, lim, sentido) => {
          for (const [u, v] of pontos(dono)) {
            const [x, y] = noMundo(dono, u, v),
              [p, q] = noCarro(alvo, x, y),
              fp = lim.a - Math.abs(p),
              fq = lim.l - Math.abs(q);
            if (fp <= 0 || fq <= 0) continue;
            const [ex, ey] = normal(alvo),
              s = (fp < fq ? Math.sign(p || 1) : Math.sign(q || 1)) * sentido;
            const n = fp < fq ? [alvo.dx * s, alvo.dy * s] : [ex * s, ey * s];
            pancada = Math.max(pancada, impulso(c, x, y, n[0], n[1], Math.min(fp, fq) * 0.6, o));
            return;
          }
        };
        toca(c, o, m, 1);
        toca(o, c, { a, l }, -1);
      }
    }
    // borda do mapa e água
    const fora = c.x < bounds[0] + 5 || c.x > bounds[2] - 5 || c.y < bounds[1] + 5 || c.y > bounds[3] - 5;
    if (fora || onWater(...noMundo(c, a, 0)) || onWater(...noMundo(c, -a, 0))) {
      const s = c.ultimoSeco;
      if (s) [c.x, c.y] = s;
      pancada = Math.max(pancada, Math.abs(c.v) * 0.5);
      c.v *= -0.15;
      c.lat = 0;
    } else c.ultimoSeco = [c.x, c.y];
    return pancada;
  }

  // ------------------------------------------------------------ física
  const naPista = (x, y) =>
    roads.some((r) => overlaps(r.b, [x - 6, y - 6, x + 6, y + 6]) && nearest(r.p, x, y).d < r.w / 2 + 1);

  function passo(c, ctl, dt) {
    const m0 = MEDIDA[c.type].massa,
      total = massaTotal(c),
      motorOk = !c.quebrado && c.vida > 0 && c.type === 'car';
    c.pisoT = (c.pisoT || 0) - dt;
    if (c.pisoT <= 0) {
      c.pisoT = 0.15;
      c.pista = naPista(c.x, c.y);
    }
    const mu = c.pista === false ? 0.52 : 0.92;
    const maxV = 0.62 / (1 + Math.abs(c.v) / 8);
    c.volante += Math.max(-2.8 * dt, Math.min(2.8 * dt, ctl.vira * maxV - c.volante));
    // motor, freio e resistências
    let F = 0;
    c.freando = false;
    if (ctl.acelera > 0) {
      if (c.v < -0.4) {
        F += 8500;
        c.freando = true;
      } else if (motorOk) F += Math.min(5600, 30000 / Math.max(3, c.v)) * ctl.acelera;
    } else if (ctl.acelera < 0) {
      if (c.v > 0.5) {
        F -= 8500;
        c.freando = true;
      } else if (motorOk && c.v > -5.5) F -= 3300;
    }
    if (ctl.freioMao) c.freando = true;
    const resist = (total * (c.pista === false ? 0.55 : 0.16) + 1.05 * c.v * c.v) * Math.sign(c.v);
    const parado = ctl.solto || (!ctl.acelera && Math.abs(c.v) < 0.6) ? total * 2.6 * Math.sign(c.v) : 0;
    const mao = ctl.freioMao ? total * mu * 4.2 * Math.sign(c.v) : 0;
    const freia = resist + parado + mao,
      limite = total * mu * 9.8;
    F = Math.max(-limite, Math.min(limite, F));
    const antes = c.v;
    c.v += (F / total) * dt;
    const perda = (freia / total) * dt;
    c.v = Math.abs(perda) >= Math.abs(c.v) && !F ? 0 : c.v - perda;
    if (c.freando && antes * c.v < 0) c.v = 0;

    // pneus: devagar o carro segue as rodas; rápido, a aderência tem limite e ele derrapa
    const v = Math.max(0.1, Math.abs(c.v)),
      I = m0 * 1.9,
      sentido = Math.sign(c.v) || 1;
    const kin = (c.v / (FRENTE + TRAS)) * Math.tan(c.volante),
      k = Math.max(0, Math.min(1, (v - 3) / 4));
    const g = mu * m0 * 9.8 * 0.5,
      rig = 46000;
    const af = Math.atan2(c.lat + FRENTE * c.giro, v) - c.volante * sentido,
      ar = Math.atan2(c.lat - TRAS * c.giro, v);
    const Ff = -Math.max(-g, Math.min(g, rig * af)),
      gr = g * (ctl.freioMao ? 0.42 : 1.08),
      Fr = -Math.max(-gr, Math.min(gr, rig * ar));
    const latDin = c.lat + ((Ff + Fr) / m0 - c.v * c.giro) * dt,
      giroDin = c.giro + ((FRENTE * Ff - TRAS * Fr) / I) * dt;
    c.giro = kin * (1 - k) + giroDin * k;
    c.lat = c.lat * Math.exp(-dt * 14) * (1 - k) + latDin * k;
    c.giro = Math.max(-2.6, Math.min(2.6, c.giro));
    c.derrapa = k > 0.3 && (Math.abs(ar) > 0.16 || (ctl.freioMao && v > 4));

    // anda e gira
    const [ex, ey] = normal(c),
      dx = c.dx * c.v + ex * c.lat,
      dy = c.dy * c.v + ey * c.lat;
    c.x += dx * dt;
    c.y += dy * dt;
    girar(c, c.giro * dt);
    c.roda = (c.roda || 0) + c.v * dt;
  }
  function girar(c, a) {
    const s = Math.sin(a),
      k = Math.cos(a),
      x = c.dx * k - c.dy * s,
      y = c.dx * s + c.dy * k,
      n = Math.hypot(x, y) || 1;
    c.dx = x / n;
    c.dy = y / n;
  }

  const engateDe = (c) => noMundo(c, -MEDIDA[c.type].a - 0.25, 0);
  const pontaDe = (c) => noMundo(c, MEDIDA[c.type].a + (c.type === 'carroca' ? 1.1 : 0.7), 0);

  /** O reboque segue o engate: as rodas dele só rolam para a frente. */
  function puxar(c, dt) {
    if (c.reboque === null) return null;
    const t = lista[c.reboque],
      [hx, hy] = engateDe(c),
      L = MEDIDA[t.type].a + (t.type === 'carroca' ? 1.1 : 0.7);
    let dx = hx - t.x,
      dy = hy - t.y,
      d = Math.hypot(dx, dy) || 1;
    dx /= d;
    dy /= d;
    // não deixa dobrar demais (efeito "L")
    const cos = dx * c.dx + dy * c.dy,
      sen = c.dx * dy - c.dy * dx,
      ang = Math.atan2(sen, cos),
      max = 1.15;
    if (Math.abs(ang) > max) {
      const a = Math.sign(ang) * max,
        s = Math.sin(a),
        k = Math.cos(a);
      [dx, dy] = [c.dx * k - c.dy * s, c.dx * s + c.dy * k];
      c.v *= 1 - Math.min(1, dt * 3);
    }
    const ax = t.x,
      ay = t.y;
    t.dx = dx;
    t.dy = dy;
    t.x = hx - dx * L;
    t.y = hy - dy * L;
    t.v = ((t.x - ax) * dx + (t.y - ay) * dy) / Math.max(dt, 1e-3);
    t.lat = t.giro = 0;
    t.roda = (t.roda || 0) + t.v * dt;
    t.mexido = true;
    return t;
  }

  function simular(c, ctl, dt) {
    const partes = Math.max(1, Math.ceil(dt / 0.017)),
      h = dt / partes;
    let pancada = 0;
    for (let n = 0; n < partes; n++) {
      passo(c, ctl, h);
      const t = puxar(c, h),
        trem = t ? [c, t] : [c];
      if (c.puxadoPor !== null) trem.push(lista[c.puxadoPor]);
      pancada = Math.max(pancada, colidir(c, trem));
      if (t) {
        // reboque que encosta em algo segura o carro
        const x = t.x,
          y = t.y,
          p = colidir(t, trem);
        const ex = t.x - x,
          ey = t.y - y;
        if (ex || ey) {
          c.x += ex;
          c.y += ey;
          c.v *= 0.82;
          pancada = Math.max(pancada, p * 0.6);
        }
      }
    }
    c.mexido = true;
    realocar(c);
    if (c.reboque !== null) realocar(lista[c.reboque]);
    if (pancada > 2.2) {
      if (!c.batidaT || time - c.batidaT > 0.25) {
        c.batidaT = time;
        Som.tocar('batida', c.x, c.y);
        Zumbis.ruido(c.x, c.y, 16);
        Mundo.barulho(c.x, c.y, 16);
        if (pancada > 4) c.vida = Math.max(0, c.vida - (pancada - 3) * 2.6);
        if (Mundo.carro() === c) sacudida = Math.min(1, pancada / 9);
        if (c.vida === 0) Mundo.aviso('O motor morreu de vez. Agora só no guincho.');
      }
    }
    return pancada;
  }

  /** Atropela os infectados que estão no caminho. */
  function atropelar(c) {
    const vel = Math.hypot(c.v, c.lat);
    if (vel < 2.2) return;
    const m = MEDIDA[c.type];
    for (const z of infected) {
      if (z.estado === 'morto' || z.casa != null) continue;
      if (Math.abs(z.x - c.x) > 4 || Math.abs(z.y - c.y) > 4) continue;
      const [u, v] = noCarro(c, z.x, z.y);
      if (Math.abs(u) > m.a + 0.3 || Math.abs(v) > m.l + 0.25) continue;
      if (time - (z.atropT ?? -9) < 0.45) continue;
      z.atropT = time;
      Mundo.golpear(z, Math.round(vel * 11), c.dx * Math.sign(c.v || 1), c.dy * Math.sign(c.v || 1));
      Som.tocar('golpe', z.x, z.y);
      c.v *= z.tipo === 'resistente' ? 0.72 : 0.9;
      c.vida = Math.max(1, c.vida - 0.4);
    }
  }

  function atualizar(dt) {
    sacudida = Math.max(0, sacudida - dt * 2.5);
    const meu = Mundo.carro();
    for (const c of lista) {
      if (c === meu && c.ocup[0] === Mundo.meuId) {
        const t = (a, b) => Number(a.some((k) => keys.has(k))) - Number(b.some((k) => keys.has(k)));
        simular(
          c,
          {
            acelera: t(['w', 'arrowup'], ['s', 'arrowdown']),
            vira: t(['d', 'arrowright'], ['a', 'arrowleft']),
            freioMao: keys.has(' '),
          },
          dt,
        );
        atropelar(c);
        c.alvo = null;
        soltos.delete(c);
      } else if (c.alvo) {
        // carro de outro jogador: suaviza entre os avisos da rede
        const k = 1 - Math.exp(-dt * 13),
          a = c.alvo;
        a.t += dt;
        const px = a.x + a.dx * a.v * Math.min(0.2, a.t),
          py = a.y + a.dy * a.v * Math.min(0.2, a.t);
        if (Math.hypot(px - c.x, py - c.y) > 12) [c.x, c.y] = [px, py];
        c.x += (px - c.x) * k;
        c.y += (py - c.y) * k;
        c.dx += (a.dx - c.dx) * k;
        c.dy += (a.dy - c.dy) * k;
        const n = Math.hypot(c.dx, c.dy) || 1;
        c.dx /= n;
        c.dy /= n;
        c.v = a.v;
        c.roda = (c.roda || 0) + c.v * dt;
        realocar(c);
        if (a.t > 1.5) c.alvo = null;
      }
    }
    for (const c of soltos) {
      if (c.ocup[0] !== null || c.puxadoPor !== null) {
        soltos.delete(c);
        continue;
      }
      simular(c, { acelera: 0, vira: 0, solto: true }, dt);
      if (Math.abs(c.v) + Math.abs(c.lat) + Math.abs(c.giro) < 0.08) {
        c.v = c.lat = c.giro = 0;
        soltos.delete(c);
        c.enviarFim = true;
      }
    }
    const dirijo = meu && meu.ocup[0] === Mundo.meuId;
    Som.ronco(
      meu && !meu.quebrado && meu.vida > 0 ? Math.abs(meu.v) : null,
      dirijo && (keys.has('w') || keys.has('arrowup')),
    );
  }

  // ------------------------------------------------------------ rede
  const n2 = (v) => Math.round(v * 100) / 100;
  const n3 = (v) => Math.round(v * 1000) / 1000;
  const mov = (c) => [
    c.i,
    n2(c.x),
    n2(c.y),
    n3(c.dx),
    n3(c.dy),
    n2(c.v),
    n2(c.lat),
    Math.round(c.vida),
    c.freando ? 1 : 0,
  ];
  /** O que eu estou movendo agora e os outros precisam ver. */
  function paraEnviar() {
    const out = new Set();
    const meu = Mundo.carro();
    if (meu && meu.ocup[0] === Mundo.meuId) {
      out.add(meu);
      if (meu.reboque !== null) out.add(lista[meu.reboque]);
    }
    for (const c of soltos) {
      out.add(c);
      if (c.reboque !== null) out.add(lista[c.reboque]);
    }
    for (const c of lista)
      if (c.enviarFim) {
        c.enviarFim = false;
        out.add(c);
      }
    return [...out].map(mov);
  }
  function receberMov(l) {
    for (const m of l) {
      if (!Array.isArray(m) || m.length < 9 || !m.every(Number.isFinite)) continue;
      const c = lista[m[0]];
      if (!c || (c === Mundo.carro() && c.ocup[0] === Mundo.meuId)) continue;
      soltos.delete(c);
      const dentro = (v, a, b) => Math.max(a, Math.min(b, v));
      c.alvo = {
        x: dentro(m[1], bounds[0], bounds[2]),
        y: dentro(m[2], bounds[1], bounds[3]),
        dx: dentro(m[3], -1, 1),
        dy: dentro(m[4], -1, 1),
        v: dentro(m[5], -40, 40),
        t: 0,
      };
      c.vida = dentro(m[7], 0, 100);
      c.freando = !!m[8];
      c.mexido = true;
    }
  }

  // ------------------------------------------------------------ desenho
  function reboqueLinha(c, o) {
    if (o.reboque === null || o.reboque === undefined) return;
    const t = viewObject(lista[o.reboque]),
      [a, b] = noMundo(o, -MEDIDA[o.type].a, 0),
      [d, e] = noMundo(t, MEDIDA[t.type].a - 0.1, 0);
    line(
      c,
      [
        [a, b * Y - 0.42],
        [d, e * Y - 0.42],
      ],
      t.type === 'carroca' ? '#5d4630' : '#2b2f2d',
      0.13,
    );
  }

  const CARGA = {
    mantimento: { nome: 'mantimentos', top: '#c79a5c', lado: '#9a7340', h: 0.5 },
    agua: { nome: 'galão de água', top: '#8fc0d2', lado: '#5f93aa', h: 0.6 },
    gas: { nome: 'botijão de gás', top: '#4f7fae', lado: '#365d85', h: 0.62 },
    madeira: { nome: 'madeira', top: '#a5784a', lado: '#7a5633', h: 0.34 },
  };
  function cubo(c, quad, u, v, a, b, z0, z1, top, lado) {
    const f = [
      [u - a, v - b],
      [u + a, v - b],
      [u + a, v + b],
      [u - a, v + b],
    ];
    const base = f.map((p, i) => [p, f[(i + 1) % 4]]);
    quad.ordenar(base).forEach(([p, q], i) =>
      quad(
        [
          [...p, z0],
          [...q, z0],
          [...q, z1],
          [...p, z1],
        ],
        tint(lado, i % 2 ? -12 : 6),
      ),
    );
    quad(
      f.map((p) => [...p, z1]),
      top,
    );
  }
  function pincel(c, o) {
    const p = (u, v, h) => [o.x + o.dx * u - o.dy * v, (o.y + o.dy * u + o.dx * v) * Y - h];
    const quad = (pts, col) =>
      polygon(
        c,
        pts.map((a) => p(...a)),
        col,
      );
    quad.p = p;
    quad.ordenar = (l) =>
      l.sort((a, b) => p(...a[0], 0)[1] + p(...a[1], 0)[1] - p(...b[0], 0)[1] - p(...b[1], 0)[1]);
    return quad;
  }
  /** Volumes empilhados na caçamba da carroça ou no teto do carro. */
  function desenharCarga(c, o, piso) {
    if (!o.carga.length) return;
    const quad = pincel(c, o);
    const vagas =
      o.type === 'carroca'
        ? [
            [-0.85, -0.4],
            [-0.85, 0.4],
            [-0.05, -0.4],
            [-0.05, 0.4],
            [0.75, -0.4],
            [0.75, 0.4],
            [-0.45, 0],
            [0.4, 0],
          ]
        : [
            [-0.75, 0],
            [-0.1, 0],
            [0.4, 0],
          ];
    o.carga
      .map((t, n) => ({ t, v: vagas[n % vagas.length], z: piso + (n >= 6 ? 0.52 : 0) }))
      .sort((a, b) => a.z - b.z || quad.p(...a.v, 0)[1] - quad.p(...b.v, 0)[1])
      .forEach(({ t, v, z }) => {
        const k = CARGA[t] || CARGA.mantimento;
        cubo(c, quad, v[0], v[1], 0.3, 0.3, z, z + k.h, k.top, k.lado);
      });
  }
  function desenharCarroca(c, o) {
    const quad = pincel(c, o),
      p = quad.p;
    // varal
    for (const v of [-0.45, 0.45]) line(c, [p(1.3, v, 0.6), p(2.4, v * 0.25, 0.45)], '#6e5236', 0.1);
    const roda = (v) => {
      const q = p(-0.15, v, 0.42);
      c.fillStyle = '#2a2622';
      c.beginPath();
      c.ellipse(...q, 0.42, 0.42, 0, 0, 7);
      c.fill();
      c.strokeStyle = '#8a6a45';
      c.lineWidth = 0.07;
      c.stroke();
      for (let k = 0; k < 4; k++) {
        const a = (o.roda || 0) / 0.42 + (k * Math.PI) / 4;
        line(
          c,
          [
            [q[0] - Math.cos(a) * 0.36, q[1] - Math.sin(a) * 0.36],
            [q[0] + Math.cos(a) * 0.36, q[1] + Math.sin(a) * 0.36],
          ],
          '#8a6a45',
          0.05,
        );
      }
    };
    const perto = o.dx >= 0 ? 1 : -1;
    roda(-perto * 0.86);
    quad(
      [
        [-1.3, -0.78, 0.62],
        [1.3, -0.78, 0.62],
        [1.3, 0.78, 0.62],
        [-1.3, 0.78, 0.62],
      ],
      '#8a6640',
    );
    const lados = quad.ordenar([
      [
        [-1.3, -0.78],
        [1.3, -0.78],
      ],
      [
        [1.3, -0.78],
        [1.3, 0.78],
      ],
      [
        [1.3, 0.78],
        [-1.3, 0.78],
      ],
      [
        [-1.3, 0.78],
        [-1.3, -0.78],
      ],
    ]);
    const tabua = ([a, b], cor) => {
      quad(
        [
          [...a, 0.55],
          [...b, 0.55],
          [...b, 1.02],
          [...a, 1.02],
        ],
        cor,
      );
      line(c, [p(...a, 0.78), p(...b, 0.78)], '#5d4229', 0.05);
      line(c, [p(...a, 1.02), p(...b, 1.02)], '#c39a63', 0.07);
    };
    tabua(lados[0], '#7d5b38');
    tabua(lados[1], '#7d5b38');
    desenharCarga(c, o, 0.64);
    tabua(lados[2], '#a07847');
    tabua(lados[3], '#946d40');
    roda(perto * 0.86);
  }

  return {
    MEDIDA,
    CARGA,
    lista,
    soltos,
    novo,
    atualizar,
    distancia,
    cabe,
    noMundo,
    engateDe,
    pontaDe,
    simular,
    paraEnviar,
    receberMov,
    reboqueLinha,
    desenharCarroca,
    desenharCarga,
    cubo,
    pincel,
    massaTotal,
    get sacudida() {
      return sacudida;
    },
  };
})();

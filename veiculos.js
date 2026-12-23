// Veículos: carros dirigíveis, carroças, engate e guincho.
// Física em metros, segundos e quilos: motor, freio, atrito dos pneus (dá para
// derrapar), piso, batidas com impulso e reboque. Quem dirige faz as contas do
// carro; os outros jogadores só recebem o resultado (veja sala.js e mundo.js).
const Veiculos = (() => {
  'use strict';
  const CARROCA = { a: 1.35, l: 0.85, massa: 220, carga: 8, ponta: 1.1, tras: 0, frente: 0, forca: 0 };
  // Medidas de cada modelo do arte.js: metade do comprimento e da largura, massa, volumes
  // que carrega, distância até os eixos e força do motor.
  const CARGA_DE = { pickup: 6, van: 6, cargo: 10, school: 6, micro: 8, bus: 12, coupe: 2 };
  const MODELOS = art.vehicles.map(([nome, comp, larg, alt, , tipo]) => {
    const massa = Math.round(comp * larg * alt * 98);
    return {
      nome,
      a: comp / 2,
      l: larg / 2 + 0.04,
      alt,
      massa,
      carga: CARGA_DE[tipo] || 3,
      ponta: 0.7,
      frente: comp * 0.27,
      tras: comp * 0.27,
      forca: tipo === 'coupe' ? 6.2 : tipo === 'bus' || tipo === 'micro' ? 3.1 : tipo === 'cargo' ? 4 : 5.2,
    };
  });
  const lista = [];
  const soltos = new Set(); // empurrados: continuam rolando até parar
  let sacudida = 0;

  /** o: objeto do mapa. modelo: posição na lista do arte.js (carroça não tem). */
  function novo(o, modelo = -1, quebrado = false) {
    Object.assign(o, {
      m: modelo < 0 ? CARROCA : MODELOS[modelo],
      modelo,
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
      quebrado,
      mexido: false,
      alvo: null,
    });
    lista.push(o);
    return o;
  }

  // resistência a girar: cresce com o comprimento
  const inercia = (c) => Math.max(1.1, c.m.a * c.m.a * 0.36);
  const normal = (c) => [-c.dy, c.dx];
  const noMundo = (c, u, v) => [c.x + c.dx * u - c.dy * v, c.y + c.dy * u + c.dx * v];
  const noCarro = (c, x, y) => [(x - c.x) * c.dx + (y - c.y) * c.dy, (y - c.y) * c.dx - (x - c.x) * c.dy];
  /** Distância de um ponto até a lataria (0 = encostado ou dentro). */
  function distancia(c, x, y) {
    const [u, v] = noCarro(c, x, y),
      { m } = c;
    return Math.hypot(Math.max(0, Math.abs(u) - m.a), Math.max(0, Math.abs(v) - m.l));
  }
  const cabe = (c) => c.m.carga;

  function massaTotal(c) {
    let m = c.m.massa + c.carga.length * 45;
    if (c.reboque !== null) m += massaTotal(lista[c.reboque]);
    return m;
  }

  // ------------------------------------------------------------ batidas
  function pontos(c) {
    const { a, l } = c.m;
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
    const m = c.m.massa,
      I = m * inercia(c),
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
    const { a, l } = c.m;
    for (const o of nearby([c.x - a - 1, c.y - a - 1, c.x + a + 1, c.y + a + 1])) {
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
        if (Math.hypot(o.x - c.x, o.y - c.y) > a + o.m.a + 0.5) continue;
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
        toca(c, o, o.m, 1);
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
    const { massa: m0, forca, frente: FRENTE, tras: TRAS } = c.m,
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
        F += m0 * 8.1;
        c.freando = true;
      } else if (motorOk) F += m0 * Math.min(forca, (forca * 5.6) / Math.max(3, c.v)) * ctl.acelera;
    } else if (ctl.acelera < 0) {
      if (c.v > 0.5) {
        F -= m0 * 8.1;
        c.freando = true;
      } else if (motorOk && c.v > -5.5) F -= m0 * forca * 0.6;
    }
    if (ctl.freioMao) c.freando = true;
    const resist = (total * (c.pista === false ? 0.55 : 0.16) + 0.001 * m0 * c.v * c.v) * Math.sign(c.v);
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
      I = m0 * inercia(c),
      sentido = Math.sign(c.v) || 1;
    const kin = (c.v / (FRENTE + TRAS)) * Math.tan(c.volante),
      k = Math.max(0, Math.min(1, (v - 3) / 4));
    const g = mu * m0 * 9.8 * 0.5,
      rig = m0 * 44;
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

  const engateDe = (c) => noMundo(c, -c.m.a - 0.25, 0);
  const pontaDe = (c) => noMundo(c, c.m.a + c.m.ponta, 0);

  /** O reboque segue o engate: as rodas dele só rolam para a frente. */
  function puxar(c, dt) {
    if (c.reboque === null) return null;
    const t = lista[c.reboque],
      [hx, hy] = engateDe(c),
      L = t.m.a + t.m.ponta;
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
    const { m } = c;
    for (const z of infected) {
      if (z.estado === 'morto' || z.casa != null) continue;
      if (Math.abs(z.x - c.x) > m.a + 2 || Math.abs(z.y - c.y) > m.a + 2) continue;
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
        const dedos = Toque.carro(),
          t = (a, b) => Number(a.some((k) => keys.has(k))) - Number(b.some((k) => keys.has(k)));
        simular(
          c,
          {
            acelera: t(['w', 'arrowup'], ['s', 'arrowdown']) || dedos.acelera,
            vira: t(['d', 'arrowright'], ['a', 'arrowleft']) || dedos.vira,
            freioMao: keys.has(' ') || dedos.freioMao,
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
      dirijo && (keys.has('w') || keys.has('arrowup') || Toque.carro().acelera > 0),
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
  const CARGA = {
    mantimento: { nome: 'mantimentos', h: 0.5 },
    agua: { nome: 'galão de água', h: 0.61 },
    gas: { nome: 'botijão de gás', h: 0.62 },
    madeira: { nome: 'madeira', h: 0.3 },
  };
  /** Onde fica cada volume: [de lado, para a frente, altura]. */
  function vaga(c, n) {
    if (c.type === 'carroca')
      return [n % 2 ? 0.4 : -0.4, 0.9 - (Math.floor(n / 2) % 3) * 0.8, n < 6 ? 0.62 : 1.12];
    const { a, alt } = c.m;
    if (art.vehicles[c.modelo][5] === 'pickup')
      return [
        n % 2 ? 0.36 : -0.36,
        -a * 0.35 - (Math.floor(n / 2) % 2) * 0.72,
        alt * 0.54 + (n < 4 ? 0.05 : 0.55),
      ];
    return [n % 2 ? 0.34 : -0.34, a * 0.15 - (Math.floor(n / 2) % 5) * 0.7, alt + 0.02];
  }
  /** Peças do veículo para a cena: lataria, volumes e corda do reboque. */
  function objetos(c) {
    const ang = Math.atan2(-c.dx, c.dy),
      m =
        c.type === 'carroca'
          ? Cena.modelo('carroca', art.carroca)
          : Cena.modelo(`carro-${c.modelo}-${+c.quebrado}`, () => art.vehicle(c.modelo, c.quebrado));
    const l = [{ m, x: c.x, y: c.y, z: 0.03, a: ang, carro: true }];
    c.carga.forEach((t, n) => {
      const [lado, frente, z] = vaga(c, n),
        [x, y] = noMundo(c, frente, -lado);
      l.push({ m: Cena.modelo('carga-' + t, () => art.carga(t)), x, y, z, a: ang });
    });
    if (c.reboque !== null) {
      const t = lista[c.reboque],
        [x, y] = noMundo(c, -c.m.a, 0),
        [u, v] = noMundo(t, t.m.a + (t.type === 'carroca' ? 0.95 : 0), 0),
        d = Math.hypot(u - x, v - y);
      if (d > 0.05 && d < 4)
        l.push({
          m: Cena.modelo('corda', () => {
            const q = [];
            art.box(q, 0, 0.25, 0, 0.08, 0.5, 0.06, '#2b2f2d');
            return q;
          }),
          x,
          y,
          z: 0.45,
          a: Math.atan2(-(u - x), v - y),
          escala: Math.max(0.6, d * 2),
        });
    }
    return l;
  }

  return {
    MODELOS,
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
    objetos,
    massaTotal,
    get sacudida() {
      return sacudida;
    },
  };
})();

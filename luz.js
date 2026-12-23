// Iluminação: hora do dia, cor do céu, posição do sol e a lista de luzes acesas
// (postes, faróis, lanternas, casas e tiros). Quem pinta é a cena.js; aqui também
// se calcula até onde cada luz chega antes de bater numa parede ou num carro.
const Luz = (() => {
  'use strict';
  // cor do ambiente em cada hora (multiplica a cena)
  const CEU = [
    [0, 66, 80, 128],
    [4.8, 66, 80, 128],
    [5.8, 150, 120, 136],
    [7, 255, 222, 192],
    [9, 262, 256, 246],
    [15.5, 262, 255, 240],
    [17.2, 255, 210, 158],
    [18.3, 204, 136, 122],
    [19.2, 98, 94, 142],
    [20.4, 66, 80, 128],
    [24, 66, 80, 128],
  ];
  const sodio = [1, 0.72, 0.4],
    branca = [1, 0.94, 0.8],
    casa = [1, 0.77, 0.45],
    vermelha = [1, 0.2, 0.12];

  function ambiente(h = Mundo.hora) {
    let i = 1;
    while (CEU[i][0] < h && i < CEU.length - 1) i++;
    const a = CEU[i - 1],
      b = CEU[i],
      k = Math.max(0, Math.min(1, (h - a[0]) / (b[0] - a[0])));
    return [1, 2, 3].map((n) => (a[n] + (b[n] - a[n]) * k) / 255);
  }
  /** 0 de dia, 1 na noite fechada. */
  function escuro() {
    const [r, v] = ambiente();
    return Math.max(0, Math.min(1, 1 - (r * 0.5 + v * 0.5 - 0.29) / 0.56));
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
  /** Direção até o sol (ou até a lua) e o quanto a sombra escurece. */
  function sol() {
    const t = (Mundo.hora - 5.8) / 12.8;
    let x = 0.5,
      y = 0.45,
      forca = 0.3;
    if (t > 0 && t < 1) {
      const alto = Math.sin(Math.PI * t),
        longe = Math.min(2, 0.3 + 0.42 / Math.max(0.18, alto));
      x = -Math.cos(Math.PI * t) * longe;
      y = 0.4 * longe;
      forca = 0.52 * Math.min(1, alto * 2.6 + 0.12);
    }
    const n = Math.hypot(x, y, 1);
    return { dir: [-x / n, -y / n, 1 / n], forca };
  }
  function corDoCeu() {
    const a = ambiente();
    return [a[0] * 0.62, a[1] * 0.72, a[2] * 0.8].map((v) => Math.min(1, v));
  }

  // alguns postes estão queimados e uns poucos piscam
  function posteAceso(o) {
    if (escuro() < 0.35) return false;
    const n = ((o.id * 2654435761) >>> 0) % 100;
    if (n < 18) return false;
    if (n < 25) return Math.sin(time * 23 + n) + Math.sin(time * 7.3 + n) > -0.5;
    return true;
  }

  // ------------------------------------------------------------ paredes que barram a luz
  function paredes(x, y, R, comCarros, menos) {
    const l = [];
    for (const o of nearby([x - R, y - R, x + R, y + R])) {
      if (o.type === 'house') {
        for (let i = 0; i < o.p.length; i++) l.push([o.p[i], o.p[(i + 1) % o.p.length]]);
      } else if (comCarros && o.m && o !== menos && o.i !== menos?.reboque) {
        const { a, l: b } = o.m,
          c = [
            [-a, -b],
            [a, -b],
            [a, b],
            [-a, b],
          ].map(([u, v]) => Veiculos.noMundo(o, u, v));
        for (let i = 0; i < 4; i++) l.push([c[i], c[(i + 1) % 4]]);
      }
    }
    return l;
  }
  /** Distância livre em cada direção em volta de (x, y). */
  function alcance(x, y, R, segs) {
    const N = Cena.RAIOS,
      volta = Math.PI * 2,
      d = new Float32Array(N).fill(R);
    for (const [a, b] of segs) {
      const ax = a[0] - x,
        ay = a[1] - y,
        ex = b[0] - a[0],
        ey = b[1] - a[1];
      const l2 = ex * ex + ey * ey || 1,
        t = Math.max(0, Math.min(1, -(ax * ex + ay * ey) / l2));
      if (Math.hypot(ax + ex * t, ay + ey * t) > R) continue;
      const i0 = Math.atan2(ay, ax),
        i1 = Math.atan2(ay + ey, ax + ex);
      let arco = i1 - i0;
      if (arco > Math.PI) arco -= volta;
      if (arco < -Math.PI) arco += volta;
      const de = arco > 0 ? i0 : i0 + arco,
        k0 = Math.ceil(((de + Math.PI) / volta) * N - 0.5),
        k1 = Math.floor(((de + Math.abs(arco) + Math.PI) / volta) * N - 0.5);
      for (let k = k0; k <= k1; k++) {
        const g = ((k + 0.5) / N) * volta - Math.PI,
          dx = Math.cos(g),
          dy = Math.sin(g),
          det = dx * ey - dy * ex;
        if (Math.abs(det) < 1e-9) continue;
        const q = (ax * ey - ay * ex) / det,
          n = ((k % N) + N) % N;
        if (q > 0.02 && q < d[n]) d[n] = q;
      }
    }
    return d;
  }
  const guardados = new Map(); // postes não se mexem: conta feita uma vez

  // ------------------------------------------------------------ luzes do quadro
  const tiros = []; // clarões da pistola: { x, y, t }
  const clarao = (x, y) => tiros.push({ x, y, t: time });
  /** Todas as luzes que importam agora, das mais próximas para as mais distantes. */
  function coletar(foco, raio) {
    const esc = escuro(),
      nivel = Graficos.v.luz,
      novo = !!window.Cenario3D?.ativo(),
      luzes = [],
      brilhos = [];
    const por = (l, peso = 0) => {
      const d = Math.hypot(l.x - foco.x, l.y - foco.y);
      if (d < raio + l.R) luzes.push(Object.assign(l, { nota: d - peso }));
    };
    const brilha = (x, y, z, tam, cor, forca) => brilhos.push([x, y, z, tam, ...cor, forca]);
    while (tiros.length && time - tiros[0].t > 0.09) tiros.shift();
    for (const t of tiros) {
      por({ x: t.x, y: t.y, z: 1.5, R: 11, cor: branca, forca: 1.6 }, 200);
      brilha(t.x, t.y, 1.4, 1.5, branca, 1);
    }
    const dentro = indoors && Mundo.comodo(indoors.id);
    if (dentro && Mundo.porta(indoors.id).luz) {
      const [x, y] = dentro.centro,
        R = Math.max(7, Math.hypot(indoors.b[2] - indoors.b[0], indoors.b[3] - indoors.b[1]) * 0.8);
      por(
        {
          x,
          y,
          z: 2.5,
          R,
          cor: casa,
          forca: (0.3 + 0.95 * esc) * (1 - 0.03 * Math.max(0, Math.sin(time * 13) * Math.sin(time * 3.7))),
          paredes: alcance(x, y, R, paredes(x, y, R, false)),
        },
        300,
      );
    }
    if (esc > 0.05) {
      const r = raio + 12;
      for (const o of nearby([foco.x - r, foco.y - r, foco.x + r, foco.y + r])) {
        if (o.type === 'pole' && posteAceso(o)) {
          // no visual novo o braço do poste aponta para a rua
          const [lx, ly, lz] = novo ? Cenario3D.lampada(o) : [o.x + 0.78, o.y, 5.1],
            l = { x: lx, y: ly, z: lz, R: 14, cor: sodio, forca: 1.25 * esc };
          if (nivel === 2) {
            if (guardados.size > 1500) guardados.clear();
            const k = o.id * 2 + Number(novo);
            if (!guardados.has(k)) guardados.set(k, alcance(l.x, l.y, l.R, paredes(l.x, l.y, l.R, false)));
            l.paredes = guardados.get(k);
          }
          por(l);
          brilha(l.x, l.y, l.z + 0.02, 1.9, sodio, 0.75 * esc);
        } else if (o.type === 'house' && Mundo.porta(o.id).luz && (!indoors || o !== indoors)) {
          const e = Mundo.entrada(o),
            aberta = Mundo.porta(o.id).aberta;
          if (e)
            por(
              {
                x: e.px,
                y: e.py,
                z: 1.9,
                R: aberta ? 8 : 5,
                cor: casa,
                forca: (aberta ? 1 : 0.6) * esc,
              },
              -6,
            );
        }
      }
      const facho = (x, y, z, dx, dy, R, abre, forca, menos, peso) => {
        const l = { x, y, z, R, dx, dy, abre: Math.cos(abre), cor: branca, forca: forca * esc };
        if (nivel) l.paredes = alcance(x, y, R, paredes(x, y, R, true, menos));
        por(l, peso);
      };
      for (const c of Veiculos.lista)
        if (c.farol && c.vida > 0 && Math.hypot(c.x - foco.x, c.y - foco.y) < raio + 34) {
          const [x, y] = Veiculos.noMundo(c, c.m.a + 0.12, 0);
          facho(x, y, 0.85, c.dx, c.dy, 32, 0.5, 1.15, c, 40);
          for (const v of [-0.66, 0.66]) {
            const f = Veiculos.noMundo(c, c.m.a + 0.05, v * c.m.l),
              t = Veiculos.noMundo(c, -c.m.a - 0.05, v * c.m.l);
            brilha(...f, 0.75, 0.9, branca, 0.8 * esc);
            brilha(...t, 0.75, c.freando ? 1 : 0.55, vermelha, (c.freando ? 1 : 0.6) * esc);
          }
          const [tx, ty] = Veiculos.noMundo(c, -c.m.a - 0.5, 0);
          por({ x: tx, y: ty, z: 0.7, R: c.freando ? 6 : 3.5, cor: vermelha, forca: 0.7 * esc });
        }
      for (const j of Mundo.jogadores()) {
        if (j.carro !== null || (j.casa !== null && j.casa !== (indoors ? indoors.id : null))) continue;
        por({ x: j.x, y: j.y, z: 1.4, R: 4.5, cor: [0.6, 0.68, 0.9], forca: 0.35 * esc }, 60);
        if (j.luz) facho(j.x + j.fx * 0.4, j.y + j.fy * 0.4, 1.25, j.fx, j.fy, 19, 0.52, 1.3, null, 100);
      }
    }
    luzes.sort((a, b) => a.nota - b.nota);
    luzes.length = Math.min(luzes.length, [8, 14, Cena.MAX_LUZES][nivel]);
    return { luzes, brilhos };
  }

  return { ambiente, escuro, relogio, sol, corDoCeu, posteAceso, alcance, clarao, coletar };
})();

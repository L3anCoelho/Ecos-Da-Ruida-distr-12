// Modelos do cenário 3D: casas, paróquia, veículos, árvores, postes, muros, pontes e entulho.
// Tudo nasce dos mesmos dados do jogo (planta de cada casa, porta, árvores, carros), por
// isso as colisões continuam valendo: o que é parede no jogo é parede aqui.
// Cada casa sai em duas versões: a completa e a "leve", usada para o que está longe.
// Unidades: metros. No Three.js, X = x do mapa, Y = altura, Z = y do mapa.
const Modelos3D = (() => {
  'use strict';
  const { CAMADA } = Texturas3D;
  // tipo de superfície: diz ao material como envelhecer e iluminar
  const TIPO = {
    liso: 0,
    parede: 1,
    telhado: 2,
    vidro: 3,
    lataria: 4,
    farol: 5,
    freio: 6,
    piso: 7,
    lampada: 8,
    vao: 9,
    poca: 10,
    porta: 11,
  };
  const CHAO = 0.13; // altura da calçada e dos terrenos acima do asfalto

  // Cores das casas: cada uma sorteia a sua, sempre a mesma.
  const PINTURA = {
    '#a79b79': '#e8bf5e',
    '#aaa692': '#ece4d4',
    '#a5775f': '#e0805a',
    '#8baba2': '#63b3a4',
    '#afb19e': '#a9c98c',
    '#a48c70': '#e2a4a0',
    '#929b9a': '#7ea9cf',
  };
  const TELHADO = {
    '#a05e43': '#d06a42',
    '#93553d': '#bd5638',
    '#a97952': '#d98d50',
    '#8c8877': '#b4ae98',
    '#89918a': '#a2b0ae',
    '#857965': '#b3a084',
  };
  const PAREDES = Object.keys(PINTURA),
    TELHAS = Object.keys(TELHADO);
  const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  /** Mesma cor, mais viva: combina com a luz do cenário. */
  const viva = (h) => {
    const c = rgb(h),
      m = (c[0] + c[1] + c[2]) / 3;
    return c.map((v) => Math.max(0, Math.min(255, (m + (v - m) * 1.75) * 1.22)));
  };
  const luz = (c, k) => c.map((v) => Math.max(0, Math.min(255, v * k)));
  const mistura = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);

  // ============================================================================
  // MASSA: junta milhares de faces numa malha só (um desenho por região)
  // ============================================================================
  class Massa {
    constructor(cap = 6000) {
      this.n = 0;
      this.nf = 0;
      this.reservar(cap, cap * 1.6);
      this.pincel('liso', [255, 255, 255]);
      this.casa = 0;
      this.semente = 0;
      this.ao = 1;
      this.topo = 99;
      this.leve = false; // versão para longe: sem miudezas
      this.mudo = false; // sorteia mas não desenha (mantém a versão leve igual à completa)
    }
    reservar(v, f) {
      const cresce = (T, n, velho) => {
        const a = new T(n);
        if (velho) a.set(velho);
        return a;
      };
      v = Math.ceil(v);
      f = Math.ceil(f / 3) * 3;
      this.pos = cresce(Float32Array, v * 3, this.pos);
      this.nor = cresce(Int8Array, v * 4, this.nor);
      this.uv = cresce(Float32Array, v * 3, this.uv);
      this.cor = cresce(Uint8Array, v * 4, this.cor);
      this.dado = cresce(Uint16Array, v * 4, this.dado);
      this.idx = cresce(Uint32Array, f, this.idx);
      this.capV = v;
      this.capF = f;
    }
    /** Escolhe acabamento, cor e tipo do que vem a seguir. */
    pincel(camada, cor, tipo = 0) {
      this.camada = CAMADA[camada];
      this.tinta = cor;
      this.tipo = tipo;
      return this;
    }
    vert(p, n, u, v, topo, ao) {
      const i = this.n++;
      this.pos[i * 3] = p[0];
      this.pos[i * 3 + 1] = p[1];
      this.pos[i * 3 + 2] = p[2];
      this.nor[i * 4] = n[0] * 127;
      this.nor[i * 4 + 1] = n[1] * 127;
      this.nor[i * 4 + 2] = n[2] * 127;
      this.uv[i * 3] = u;
      this.uv[i * 3 + 1] = v;
      this.uv[i * 3 + 2] = topo;
      this.cor[i * 4] = this.tinta[0];
      this.cor[i * 4 + 1] = this.tinta[1];
      this.cor[i * 4 + 2] = this.tinta[2];
      this.cor[i * 4 + 3] = ao * 255;
      this.dado[i * 4] = this.camada;
      this.dado[i * 4 + 1] = this.tipo;
      this.dado[i * 4 + 2] = this.casa;
      this.dado[i * 4 + 3] = this.semente;
      return i;
    }
    /** Polígono convexo (3 ou 4 pontos, anti-horário visto de fora). */
    face(pts, op = {}) {
      if (this.mudo) return;
      const [a, b] = pts,
        c = pts[2],
        d = pts[pts.length - 1];
      const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
        e2 = [d[0] - a[0], d[1] - a[1], d[2] - a[2]],
        e3 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      const x = (p, q) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
      let n = x(e1, pts.length > 3 ? e2 : e3),
        m = Math.hypot(...n);
      if (m < 1e-7) {
        n = x(e1, e3);
        m = Math.hypot(...n);
        if (m < 1e-7) return;
      }
      n = n.map((v) => v / m);
      if (this.n + 4 > this.capV || this.nf + 6 > this.capF) this.reservar(this.capV * 1.7, this.capF * 1.7);
      let uvs = op.uv;
      if (!uvs) {
        // textura em metros, alinhada com a primeira aresta
        const l = Math.hypot(...e1) || 1,
          s = e1.map((v) => v / l),
          t = x(n, s),
          o = op.origem || [0, 0];
        uvs = pts.map((p) => {
          const q = [p[0] - a[0], p[1] - a[1], p[2] - a[2]];
          return [
            o[0] + q[0] * s[0] + q[1] * s[1] + q[2] * s[2],
            o[1] + q[0] * t[0] + q[1] * t[1] + q[2] * t[2],
          ];
        });
      }
      const ao = op.ao ?? this.ao,
        i = this.n;
      pts.forEach((p, k) =>
        this.vert(
          p,
          op.n || n,
          uvs[k][0],
          uvs[k][1],
          op.topo ? op.topo[k] : this.topo,
          Array.isArray(ao) ? ao[k] : ao,
        ),
      );
      for (let k = 2; k < pts.length; k++) {
        this.idx[this.nf++] = i;
        this.idx[this.nf++] = i + k - 1;
        this.idx[this.nf++] = i + k;
      }
    }
    /** Caixa: centro da base, direção no chão, meia-medida para a frente e para o lado. */
    caixa(x, z, y0, y1, dx, dz, a, l, op = {}) {
      const p = (u, v, y) => [x + dx * u - dz * v, y, z + dz * u + dx * v],
        b = op.afina ?? 1,
        s = op.semTampa;
      const q = (u0, v0, u1, v1) =>
        this.face(
          [
            p(u0 * a, v0 * l, y0),
            p(u1 * a, v1 * l, y0),
            p(u1 * a * b, v1 * l * b, y1),
            p(u0 * a * b, v0 * l * b, y1),
          ],
          { ao: op.ao ?? [this.ao * 0.72, this.ao * 0.72, this.ao, this.ao] },
        );
      q(-1, 1, 1, 1);
      q(1, 1, 1, -1);
      q(1, -1, -1, -1);
      q(-1, -1, -1, 1);
      if (!s)
        this.face([p(-a * b, l * b, y1), p(a * b, l * b, y1), p(a * b, -l * b, y1), p(-a * b, -l * b, y1)]);
      if (op.fundo) this.face([p(-a, -l, y0), p(a, -l, y0), p(a, l, y0), p(-a, l, y0)], { ao: 0.5 });
    }
    /** Tubo de n lados entre dois pontos. */
    tubo(p0, p1, r0, r1, lados = 6, tampa = false) {
      if (this.mudo) return;
      if (this.leve) {
        if (Math.max(r0, r1) < 0.075) return;
        lados = Math.min(lados, 5);
      }
      const d = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]],
        m = Math.hypot(...d) || 1,
        k = d.map((v) => v / m),
        a = Math.abs(k[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
      const cr = (p, q) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
      let s = cr(a, k);
      const sm = Math.hypot(...s);
      s = s.map((v) => v / sm);
      const t = cr(k, s),
        anel = (p, r, i) => {
          const g = (i / lados) * Math.PI * 2,
            c = Math.cos(g) * r,
            e = Math.sin(g) * r;
          return [p[0] + s[0] * c + t[0] * e, p[1] + s[1] * c + t[1] * e, p[2] + s[2] * c + t[2] * e];
        };
      for (let i = 0; i < lados; i++)
        this.face([anel(p0, r0, i), anel(p0, r0, i + 1), anel(p1, r1, i + 1), anel(p1, r1, i)], {
          origem: [i * r0, 0],
        });
      if (tampa)
        for (let i = 1; i < lados - 1; i++)
          this.face([anel(p1, r1, 0), anel(p1, r1, i), anel(p1, r1, i + 1)]);
    }
    geometria() {
      const g = new THREE.BufferGeometry(),
        T = THREE.BufferAttribute;
      g.setAttribute('position', new T(this.pos.slice(0, this.n * 3), 3));
      g.setAttribute('normal', new T(this.nor.slice(0, this.n * 4), 4, true));
      g.setAttribute('aUv', new T(this.uv.slice(0, this.n * 3), 3));
      g.setAttribute('aCor', new T(this.cor.slice(0, this.n * 4), 4, true));
      g.setAttribute('aDado', new T(this.dado.slice(0, this.n * 4), 4));
      g.setIndex(
        new T(
          this.n < 65536 ? Uint16Array.from(this.idx.subarray(0, this.nf)) : this.idx.slice(0, this.nf),
          1,
        ),
      );
      g.computeBoundingSphere();
      return g;
    }
  }

  // ============================================================================
  // FOLHAGEM: cada planta é uma placa com desenho em pixel art (instancing)
  // ============================================================================
  const CELAS = [
    'copa',
    'copa2',
    'copa3',
    'hera',
    'hera2',
    'flor',
    'fronde',
    'mato',
    'mato2',
    'mato3',
    'capim',
    'capim2',
    'samambaia',
    'banana',
    'mamona',
    'rasteira',
    'florzinha',
    'cipo',
    'seca',
    'galho',
  ];
  const ESC = { mato: 0, copa: 1, palha: 2, hera: 3, primavera: 4, ipe: 5, seco: 6, branca: 7 };
  class Folhagem {
    constructor(leve = false) {
      this.l = [];
      this.leve = leve; // para longe: um terço das placas, maiores
      this.k = 0;
      this.casa = 0;
    }
    /**
     * Uma placa: base em (x, y, z), largura e altura em metros.
     * giro: ângulo fixo na horizontal (sem giro, a placa sempre encara a câmera).
     * centro: gira pelo meio, para a copa das árvores ser redonda de qualquer altura.
     * n: para onde a folhagem "olha" (define a luz); tom: mais clara ou escura.
     */
    por(x, y, z, larg, alt, cela, escala, op = {}) {
      if (this.leve) {
        if (this.k++ % 3) return;
        if (op.centro) y -= alt * 0.25;
        larg *= 1.5;
        alt *= op.centro ? 1.5 : 1.15;
      }
      this.l.push([
        x,
        y,
        z,
        larg,
        alt,
        CELAS.indexOf(cela),
        op.giro ?? 99,
        op.n || [0, 1, 0],
        ESC[escala],
        ESC[op.flor || 'branca'],
        op.tom ?? 0,
        op.balanco ?? 0.5,
        this.casa * 2 + (op.centro ? 1 : 0),
      ]);
    }
    /** Uma copa redonda feita de várias placas em volta de um centro. */
    copa(x, y, z, R, n, r, cela, escala, op = {}) {
      for (let k = 0; k < n; k++) {
        // espiral de Fibonacci com um pouco de desordem: cobre a esfera por igual
        const h = 1 - (2 * (k + 0.5)) / n,
          a = k * 2.39996 + r() * 0.5,
          q = Math.sqrt(1 - h * h),
          d = [Math.cos(a) * q, h * (op.achata ?? 0.78), Math.sin(a) * q],
          T = R * (op.tam ?? 1.05) * (0.8 + r() * 0.4),
          m = R * 0.72;
        if (h < -0.72) continue;
        const cel = Array.isArray(cela) ? cela[(r() * cela.length) | 0] : cela;
        this.por(x + d[0] * m, y + d[1] * m - T / 2, z + d[2] * m, T, T, cel, escala, {
          n: [d[0], d[1] * 0.9 + 0.35, d[2]],
          tom: (op.tom ?? 0) + h * 0.1 + (r() - 0.5) * 0.1,
          balanco: op.balanco ?? 0.6,
          flor: op.flor,
          centro: true,
        });
      }
    }
  }

  // ============================================================================
  // PLANTA DA CASA: lados, vizinhos e retângulos para o telhado
  // ============================================================================
  const areaDe = (p) =>
    p.reduce((a, q, i) => {
      const r = p[(i + 1) % p.length];
      return a + q[0] * r[1] - r[0] * q[1];
    }, 0) / 2;
  /** Lados da planta com a normal para fora; "orig" é o número do lado no polígono do mapa. */
  function lados(poly) {
    const n = poly.length,
      inverte = areaDe(poly) > 0,
      p = inverte ? [...poly].reverse() : poly;
    return p.map((a, i) => {
      const b = p[(i + 1) % n],
        L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-6,
        ux = (b[0] - a[0]) / L,
        uy = (b[1] - a[1]) / L;
      return { a, b, L, ux, uy, nx: -uy, ny: ux, orig: inverte ? mod(n - 2 - i, n) : i };
    });
  }
  const mod = (v, n) => ((v % n) + n) % n;
  /** Parte de um polígono em que f(ponto) é positivo (f é a distância até uma reta). */
  function cortar(p, f) {
    const s = [];
    p.forEach((a, i) => {
      const b = p[(i + 1) % p.length],
        fa = f(a),
        fb = f(b);
      if (fa >= 0) s.push([a[0], a[1]]);
      if (fa >= 0 !== fb >= 0) {
        const t = fa / (fa - fb);
        s.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      }
    });
    return s;
  }
  /** Casa encostada neste ponto (fora a própria), ou null. */
  function encostada(id, x, y) {
    for (const o of nearby([x - 0.2, y - 0.2, x + 0.2, y + 0.2]))
      if (o.type === 'house' && o.id !== id && inside(o.p, x, y)) return o;
    return null;
  }
  /** Altura do vizinho colado neste lado (0 = livre). */
  function vizinho(o, l) {
    const h = [];
    for (const t of [0.15, 0.5, 0.85]) {
      const v = encostada(o.id, l.a[0] + l.ux * l.L * t + l.nx * 0.35, l.a[1] + l.uy * l.L * t + l.ny * 0.35);
      if (v) h.push(v.h);
    }
    return h.length >= 2 ? Math.min(...h) : 0;
  }
  /**
   * Cobre a planta com retângulos alinhados ao lado mais comprido. Eles podem se
   * sobrepor: cada um vira um telhado e o encontro deles (a água-furtada) se resolve sozinho.
   */
  function retangulos(p) {
    const ls = lados(p),
      maior = ls.reduce((a, b) => (b.L > a.L ? b : a)),
      c = maior.ux,
      s = maior.uy;
    const loc = p.map(([x, y]) => [x * c + y * s, -x * s + y * c]);
    const cortes = (k) => {
      const v = loc.map((q) => q[k]).sort((a, b) => a - b),
        g = [];
      for (const x of v) {
        const u = g[g.length - 1];
        if (u && x - u[0] / u[1] < 0.55) {
          u[0] += x;
          u[1]++;
        } else g.push([x, 1]);
      }
      return g.map(([t, n]) => t / n);
    };
    const X = cortes(0),
      Z = cortes(1),
      nx = X.length - 1,
      nz = Z.length - 1,
      cheio = [],
      livre = [];
    let total = 0;
    for (let i = 0; i < nx; i++)
      for (let j = 0; j < nz; j++) {
        const d = inside(loc, (X[i] + X[i + 1]) / 2, (Z[j] + Z[j + 1]) / 2);
        cheio[i * nz + j] = d;
        livre[i * nz + j] = d;
        if (d) total += (X[i + 1] - X[i]) * (Z[j + 1] - Z[j]);
      }
    const saida = [];
    for (let k = 0; k < 6; k++) {
      let m = null,
        nota = 0.8;
      for (let i0 = 0; i0 < nx; i0++)
        for (let j0 = 0; j0 < nz; j0++) {
          let jm = nz;
          for (let i1 = i0; i1 < nx; i1++) {
            let j = j0;
            while (j < jm && cheio[i1 * nz + j]) j++;
            jm = j;
            if (jm === j0) break;
            const w = X[i1 + 1] - X[i0],
              d = Z[jm] - Z[j0];
            let novo = 0;
            for (let i = i0; i <= i1; i++)
              for (let q = j0; q < jm; q++)
                if (livre[i * nz + q]) novo += (X[i + 1] - X[i]) * (Z[q + 1] - Z[q]);
            const v = novo * (Math.min(w, d) < 1.2 ? 0.3 : 1);
            if (v > nota) {
              nota = v;
              m = { i0, i1, j0, j1: jm - 1, x0: X[i0], x1: X[i1 + 1], z0: Z[j0], z1: Z[jm] };
            }
          }
        }
      if (!m) break;
      for (let i = m.i0; i <= m.i1; i++) for (let q = m.j0; q <= m.j1; q++) livre[i * nz + q] = false;
      saida.push(m);
    }
    const A = Math.abs(areaDe(p));
    return { r: saida, c, s, certo: saida.length > 0 && Math.abs(total - A) < A * 0.1 };
  }

  // ============================================================================
  // PAREDES, JANELAS E PORTÕES
  // ============================================================================
  /** Régua de uma parede: ponto a "u" metros do canto, altura "v", "n" para fora. */
  const regua =
    (l) =>
    (u, v, n = 0) => [l.a[0] + l.ux * u + l.nx * n, v, l.a[1] + l.uy * u + l.ny * n];

  /** Parede com buracos de verdade: o vão tem profundidade. */
  function parede(M, l, y0, y1, vaos, op = {}) {
    if (M.leve && !op.furos) vaos = [];
    const P = regua(l),
      us = [0, l.L],
      vs = [y0, y1];
    for (const v of vaos) {
      us.push(v.u0, v.u1);
      vs.push(v.v0, v.v1);
    }
    const unico = (a) => [...new Set(a.map((v) => Math.round(v * 1000) / 1000))].sort((p, q) => p - q);
    const U = unico(us),
      V = unico(vs),
      fora = op.n ?? 0;
    for (let i = 0; i < U.length - 1; i++)
      for (let j = 0; j < V.length - 1; j++) {
        const u = (U[i] + U[i + 1]) / 2,
          v = (V[j] + V[j + 1]) / 2;
        if (vaos.some((q) => u > q.u0 && u < q.u1 && v > q.v0 && v < q.v1)) continue;
        M.face(
          [
            P(U[i], V[j], fora),
            P(U[i + 1], V[j], fora),
            P(U[i + 1], V[j + 1], fora),
            P(U[i], V[j + 1], fora),
          ],
          {
            origem: [U[i] + (op.du || 0), V[j]],
            topo: [y1 - V[j], y1 - V[j], y1 - V[j + 1], y1 - V[j + 1]],
          },
        );
      }
    const tinta = M.tinta;
    for (const q of vaos) {
      // batentes: as quatro faces de dentro do buraco
      const f = q.fundo ?? 0.14,
        a = 0.62;
      M.tinta = luz(tinta, 0.92);
      M.face([P(q.u0, q.v0, fora), P(q.u0, q.v0, -f), P(q.u0, q.v1, -f), P(q.u0, q.v1, fora)].reverse(), {
        ao: a,
      });
      M.face([P(q.u1, q.v0, fora), P(q.u1, q.v0, -f), P(q.u1, q.v1, -f), P(q.u1, q.v1, fora)], { ao: a });
      M.face([P(q.u0, q.v1, fora), P(q.u0, q.v1, -f), P(q.u1, q.v1, -f), P(q.u1, q.v1, fora)].reverse(), {
        ao: 0.45,
      });
      M.face([P(q.u0, q.v0, fora), P(q.u0, q.v0, -f), P(q.u1, q.v0, -f), P(q.u1, q.v0, fora)], { ao: 0.9 });
    }
    M.tinta = tinta;
  }
  /** Ripa colada na parede: retângulo com espessura (frente, em cima e dos lados). */
  function ripa(M, P, u0, u1, v0, v1, n0, n1) {
    if (M.leve && n1 - n0 < 0.5) return;
    const f = (p) => M.face(p);
    f([P(u0, v0, n1), P(u1, v0, n1), P(u1, v1, n1), P(u0, v1, n1)]);
    f([P(u0, v1, n1), P(u1, v1, n1), P(u1, v1, n0), P(u0, v1, n0)]);
    f([P(u1, v0, n1), P(u1, v0, n0), P(u1, v1, n0), P(u1, v1, n1)]);
    f([P(u0, v0, n0), P(u0, v0, n1), P(u0, v1, n1), P(u0, v1, n0)]);
  }
  const CAIXILHO = ['#c9d0cf', '#8a5a38', '#4f7a70', '#e9e4d6', '#6a6f78'].map(rgb);
  function janela(M, l, q, r, op) {
    const P = regua(l),
      f = M.leve ? -0.04 : 0.1,
      w = q.u1 - q.u0,
      caix = CAIXILHO[op.caixilho];
    M.pincel('liso', rgb('#5d7f8c'), TIPO.vidro);
    const s = M.semente;
    M.semente = (r() * 250) | 0;
    M.face([P(q.u0, q.v0, -f), P(q.u1, q.v0, -f), P(q.u1, q.v1, -f), P(q.u0, q.v1, -f)], {
      uv: [
        [0, 0],
        [w, 0],
        [w, q.v1 - q.v0],
        [0, q.v1 - q.v0],
      ],
    });
    M.semente = s;
    if (M.leve) {
      M.pincel('liso', op.moldura);
      const e = 0.1;
      M.face([
        P(q.u0 - e, q.v0 - e, 0.02),
        P(q.u1 + e, q.v0 - e, 0.02),
        P(q.u1 + e, q.v1 + e, 0.02),
        P(q.u0 - e, q.v1 + e, 0.02),
      ]);
      M.mudo = true;
    }
    // caixilho
    M.pincel('liso', caix);
    const e = 0.055,
      tr = (a, b, c, d) =>
        M.face([P(a, c, -f + 0.03), P(b, c, -f + 0.03), P(b, d, -f + 0.03), P(a, d, -f + 0.03)]);
    tr(q.u0, q.u1, q.v1 - e, q.v1);
    tr(q.u0, q.u1, q.v0, q.v0 + e);
    tr(q.u0, q.u0 + e, q.v0, q.v1);
    tr(q.u1 - e, q.u1, q.v0, q.v1);
    if (w > 0.8) tr((q.u0 + q.u1) / 2 - 0.035, (q.u0 + q.u1) / 2 + 0.035, q.v0, q.v1);
    if (q.v1 - q.v0 > 0.8) tr(q.u0, q.u1, q.v0 + (q.v1 - q.v0) * 0.66, q.v0 + (q.v1 - q.v0) * 0.66 + 0.05);
    // peitoril e moldura
    M.pincel('concreto', op.moldura);
    ripa(M, P, q.u0 - 0.1, q.u1 + 0.1, q.v0 - 0.1, q.v0, 0, 0.09);
    if (op.temMoldura) {
      ripa(M, P, q.u0 - 0.12, q.u0, q.v0, q.v1 + 0.12, 0, 0.035);
      ripa(M, P, q.u1, q.u1 + 0.12, q.v0, q.v1 + 0.12, 0, 0.035);
      ripa(M, P, q.u0, q.u1, q.v1, q.v1 + 0.12, 0, 0.035);
    }
    const k = r();
    if (k < 0.24) {
      // tábuas pregadas
      M.pincel('madeira', [255, 240, 220]);
      const n = 2 + ((r() * 2) | 0);
      for (let i = 0; i < n; i++) {
        const v = q.v0 + ((i + 0.5) * (q.v1 - q.v0)) / n + (r() - 0.5) * 0.1,
          t = (r() - 0.5) * 0.36,
          a = [
            P(q.u0 - 0.1, v - 0.1 - t, 0.05),
            P(q.u1 + 0.1, v - 0.1 + t, 0.05),
            P(q.u1 + 0.1, v + 0.1 + t, 0.05),
            P(q.u0 - 0.1, v + 0.1 - t, 0.05),
          ];
        M.face(a, {
          uv: [
            [0, 0],
            [0, w],
            [0.2, w],
            [0.2, 0],
          ],
        });
      }
    } else if (k < 0.62) {
      M.pincel('grade', op.ferro);
      M.face(
        [
          P(q.u0 - 0.04, q.v0 - 0.02, 0.05),
          P(q.u1 + 0.04, q.v0 - 0.02, 0.05),
          P(q.u1 + 0.04, q.v1 + 0.02, 0.05),
          P(q.u0 - 0.04, q.v1 + 0.02, 0.05),
        ],
        {
          uv: [
            [0, 0.1],
            [w + 0.08, 0.1],
            [w + 0.08, 1.5],
            [0, 1.5],
          ],
        },
      );
    }
    M.mudo = false;
  }
  /** Portão de garagem: chapa, porta de enrolar ou grade com a garagem à mostra. */
  function portao(M, l, q, r, op) {
    const P = regua(l),
      w = q.u1 - q.u0,
      f = q.fundo;
    if (M.leve) {
      if (op.tipo === 'gradeX') M.pincel('liso', [58, 58, 64]);
      else {
        if (r() < 0.28) r();
        r();
        M.pincel(op.tipo, op.cor, TIPO.parede);
      }
      M.face([P(q.u0, q.v0, 0.02), P(q.u1, q.v0, 0.02), P(q.u1, q.v1, 0.02), P(q.u0, q.v1, 0.02)], {
        topo: [q.v1 - q.v0, q.v1 - q.v0, 0.3, 0.3],
      });
      return;
    }
    if (op.tipo === 'gradeX') {
      // garagem escura atrás da grade
      M.pincel('concreto', [150, 146, 140], TIPO.piso);
      M.face(
        [
          P(q.u0, q.v0 + 0.01, 0),
          P(q.u1, q.v0 + 0.01, 0),
          P(q.u1, q.v0 + 0.01, -f),
          P(q.u0, q.v0 + 0.01, -f),
        ],
        {
          ao: [0.8, 0.8, 0.35, 0.35],
        },
      );
      M.pincel('reboco', [120, 116, 112]);
      M.face([P(q.u0, q.v0, -f), P(q.u1, q.v0, -f), P(q.u1, q.v1, -f), P(q.u0, q.v1, -f)], {
        ao: [0.4, 0.4, 0.2, 0.2],
      });
      M.pincel('gradeX', op.cor);
      const e = 3.2 / 2.35; // a folha desenhada tem 2,35 m
      const alto = (q.v1 - q.v0) / e;
      M.face([P(q.u0, q.v0, -0.04), P(q.u1, q.v0, -0.04), P(q.u1, q.v1, -0.04), P(q.u0, q.v1, -0.04)], {
        uv: [
          [0, 0],
          [w, 0],
          [w, Math.min(2.35, alto * e)],
          [0, Math.min(2.35, alto * e)],
        ],
      });
      return;
    }
    const abre = r() < 0.28 ? 0.35 + r() * 0.5 : 0; // alguns ficaram emperrados pela metade
    if (abre) {
      M.pincel('liso', [26, 28, 34], TIPO.vao);
      M.face(
        [
          P(q.u0, q.v0, -f),
          P(q.u1, q.v0, -f),
          P(q.u1, q.v0 + abre + 0.1, -f),
          P(q.u0, q.v0 + abre + 0.1, -f),
        ],
        { ao: 0.5 },
      );
    }
    M.pincel(op.tipo, op.cor, TIPO.parede);
    M.face(
      [P(q.u0, q.v0 + abre, -0.07), P(q.u1, q.v0 + abre, -0.07), P(q.u1, q.v1, -0.07), P(q.u0, q.v1, -0.07)],
      {
        origem: [r() * 3, 0],
        topo: [q.v1 - q.v0, q.v1 - q.v0, 0.3, 0.3],
      },
    );
    if (op.tipo === 'portao') {
      M.pincel('liso', luz(op.cor, 0.7));
      for (const v of [q.v0 + abre, q.v0 + (q.v1 - q.v0) * 0.55])
        ripa(M, P, q.u0, q.u1, v, v + 0.07, -0.07, -0.02);
      ripa(M, P, (q.u0 + q.u1) / 2 - 0.04, (q.u0 + q.u1) / 2 + 0.04, q.v0 + abre, q.v1, -0.07, -0.02);
    }
  }
  /** Vão escuro da porta de casa. A folha (aberta, fechada, trancada) é a malha "portas". */
  function vaoDaPorta(M, l, q) {
    const P = regua(l),
      n = M.leve ? 0.02 : -q.fundo;
    if (M.leve) M.pincel('madeira', [206, 160, 122]);
    else M.pincel('liso', [40, 40, 46], TIPO.vao);
    M.face([P(q.u0, q.v0, n), P(q.u1, q.v0, n), P(q.u1, q.v1, n), P(q.u0, q.v1, n)], { ao: 0.6 });
  }

  // ============================================================================
  // TELHADOS E LAJES
  // ============================================================================
  /** Telhado de duas ou quatro águas sobre um retângulo da planta. */
  function telhado(M, o, ret, q, y, cor, tipo, paredeCor, cam, r, unico) {
    const { c, s } = ret,
      W = (x, z, h) => [x * c - z * s, h, x * s + z * c];
    let { x0, x1, z0, z1 } = q;
    // a cumeeira corre pelo lado mais comprido
    const troca = z1 - z0 > x1 - x0,
      G = troca ? (u, v, h) => W(v, u, h) : (u, v, h) => W(u, v, h);
    if (troca) [x0, x1, z0, z1] = [z0, z1, x0, x1];
    const meio = (z0 + z1) / 2,
      vao = z1 - z0,
      sobe = tipo === 'telha' ? 0.46 : 0.17,
      H = Math.min(2.3, (vao / 2) * sobe) + 0.05,
      livre = (u, v) => {
        const [x, , z] = G(u, v, 0);
        return !encostada(o.id, x, z);
      };
    const beira = 0.42,
      bz0 = [0.2, 0.5, 0.8].every((t) => livre(x0 + (x1 - x0) * t, z0 - 0.45)) ? beira : 0.02,
      bz1 = [0.2, 0.5, 0.8].every((t) => livre(x0 + (x1 - x0) * t, z1 + 0.45)) ? beira : 0.02,
      bx0 = [0.2, 0.5, 0.8].every((t) => livre(x0 - 0.4, z0 + vao * t)) ? 0.32 : 0.02,
      bx1 = [0.2, 0.5, 0.8].every((t) => livre(x1 + 0.4, z0 + vao * t)) ? 0.32 : 0.02;
    const incl = H / (vao / 2),
      yz = (b) => y + 0.06 - b * incl,
      e = 0.09;
    const quatro = unico && tipo === 'telha' && x1 - x0 > vao * 1.12 && bx0 > 0.1 && bx1 > 0.1 && r() < 0.55,
      rec = quatro ? vao / 2 : 0;
    // a ordem dos pontos muda quando os eixos trocam (para a face olhar para fora)
    const F = (pts, op) => {
      M.face(troca ? [...pts].reverse() : pts, op);
    };
    const uvAgua = (pts, x) => {
      const u = pts.map((p) => p);
      return u.map(([a, b]) => [a - x, b]);
    };
    const agua = (sinal) => {
      const zb = sinal < 0 ? z0 - bz0 : z1 + bz1,
        bb = sinal < 0 ? bz0 : bz1,
        comp = Math.hypot(vao / 2 + bb, H + bb * incl),
        a0 = x0 - bx0,
        a1 = x1 + bx1,
        c0 = quatro ? x0 + rec : a0,
        c1 = quatro ? x1 - rec : a1;
      const pts = [
        G(a0, zb, yz(bb)),
        G(a1, zb, yz(bb)),
        G(c1, meio, y + 0.06 + H),
        G(c0, meio, y + 0.06 + H),
      ];
      const uv = uvAgua(
        [
          [a0, 0],
          [a1, 0],
          [c1, comp],
          [c0, comp],
        ],
        a0,
      );
      M.pincel(tipo, cor, TIPO.telhado);
      if (sinal > 0) F(pts, { uv, topo: [comp, comp, 0, 0] });
      else F([...pts].reverse(), { uv: [...uv].reverse(), topo: [0, 0, comp, comp] });
      // testeira e forro do beiral
      M.pincel(tipo === 'telha' ? 'madeira' : 'liso', tipo === 'telha' ? [190, 150, 120] : luz(cor, 0.7));
      const b0 = G(a0, zb, yz(bb) - e),
        b1 = G(a1, zb, yz(bb) - e);
      if (sinal > 0) F([b0, b1, pts[1], pts[0]]);
      else F([b1, b0, pts[0], pts[1]]);
      if (bb > 0.1 && !M.leve) {
        const zi = sinal < 0 ? z0 : z1,
          i0 = G(a0, zi, y - e),
          i1 = G(a1, zi, y - e);
        if (sinal > 0) F([i0, i1, b1, b0], { ao: 0.35 });
        else F([i1, i0, b0, b1], { ao: 0.35 });
      }
      if (tipo === 'telha' && bb > 0.1 && !M.leve) {
        // pontas das telhas aparecendo na beirada
        M.pincel('liso', luz(cor, 0.86));
        for (let u = a0 + 0.06; u < a1 - 0.1; u += 0.4) {
          const z = zb + sinal * 0.035,
            h = yz(bb),
            p = [G(u, z, h - 0.05), G(u + 0.2, z, h - 0.05), G(u + 0.2, z, h + 0.07), G(u, z, h + 0.07)];
          F(sinal > 0 ? p : [...p].reverse());
          const t = [
            G(u, z, h + 0.07),
            G(u + 0.2, z, h + 0.07),
            G(u + 0.2, z - sinal * 0.35, h + 0.07 + 0.35 * incl),
            G(u, z - sinal * 0.35, h + 0.07 + 0.35 * incl),
          ];
          F(sinal > 0 ? t : [...t].reverse());
        }
      }
    };
    agua(1);
    agua(-1);
    for (const lado of [-1, 1]) {
      const xe = lado < 0 ? x0 - bx0 : x1 + bx1,
        xp = lado < 0 ? x0 : x1;
      if (quatro) {
        const comp = Math.hypot(rec + (lado < 0 ? bx0 : bx1), H),
          pts = [
            G(xe, z1 + bz1, yz(bz1)),
            G(xe, z0 - bz0, yz(bz0)),
            G(lado < 0 ? x0 + rec : x1 - rec, meio, y + 0.06 + H),
          ],
          uv = [
            [0, 0],
            [vao + bz0 + bz1, 0],
            [vao / 2 + bz1, comp],
          ];
        M.pincel(tipo, luz(cor, 0.97), TIPO.telhado);
        if (lado > 0) F(pts, { uv, topo: [comp, comp, 0] });
        else F([...pts].reverse(), { uv: [...uv].reverse(), topo: [0, comp, comp] });
        M.pincel('madeira', [190, 150, 120]);
        const b = [G(xe, z1 + bz1, yz(bz1) - e), G(xe, z0 - bz0, yz(bz0) - e), pts[1], pts[0]];
        F(lado > 0 ? b : [...b].reverse());
        continue;
      }
      // oitão: o triângulo da parede embaixo do telhado
      M.pincel(cam, paredeCor, TIPO.parede);
      const tri = [G(xp, z1, y), G(xp, z0, y), G(xp, meio, y + H)];
      F(lado > 0 ? tri : [...tri].reverse(), {
        topo: lado > 0 ? [0.4, 0.4, 0.4] : [0.4, 0.4, 0.4],
        origem: [0, y],
      });
      // borda lateral das telhas
      M.pincel(tipo === 'telha' ? 'madeira' : 'liso', tipo === 'telha' ? [190, 150, 120] : luz(cor, 0.7));
      for (const z of [-1, 1]) {
        const zb = z < 0 ? z0 - bz0 : z1 + bz1,
          bb = z < 0 ? bz0 : bz1;
        const p = [
          G(xe, zb, yz(bb) - e),
          G(xe, meio, y + 0.06 + H - e),
          G(xe, meio, y + 0.06 + H),
          G(xe, zb, yz(bb)),
        ];
        F(lado * z > 0 ? p : [...p].reverse());
      }
    }
    // cumeeira: fileira de telhas viradas
    if (tipo === 'telha') {
      M.pincel('telha', luz(cor, 1.12), TIPO.telhado);
      const a = quatro ? x0 + rec : x0 - bx0,
        b = quatro ? x1 - rec : x1 + bx1,
        t = y + 0.06 + H,
        L = 0.16;
      const perfil = [
        [-L, -0.04],
        [-L * 0.55, 0.1],
        [L * 0.55, 0.1],
        [L, -0.04],
      ];
      for (let k = 0; k < 3; k++) {
        const [p, h] = perfil[k],
          [p2, h2] = perfil[k + 1];
        F([G(a, meio + p2, t + h2), G(b, meio + p2, t + h2), G(b, meio + p, t + h), G(a, meio + p, t + h)], {
          uv: [
            [0, 0],
            [0, b - a],
            [0.2, b - a],
            [0.2, 0],
          ],
        });
      }
      if (quatro)
        for (const [x, z, bz] of [
          [x0 - bx0, z0 - bz0, bz0],
          [x0 - bx0, z1 + bz1, bz1],
          [x1 + bx1, z0 - bz0, bz0],
          [x1 + bx1, z1 + bz1, bz1],
        ])
          M.tubo(
            G(x, z, yz(bz) + 0.03),
            G(x < meio && x === x0 - bx0 ? x0 + rec : x1 - rec, meio, t + 0.03),
            0.1,
            0.1,
            5,
          );
    }
    return H;
  }

  function caixaDagua(M, x, z, y, r) {
    const a = r() * 6.28;
    if (r() < 0.75) {
      M.pincel('bloco', [235, 230, 225], TIPO.parede);
      M.caixa(x, z, y, y + 0.55, Math.cos(a), Math.sin(a), 0.62, 0.62);
      M.pincel('liso', rgb('#3f7fb8'));
      const h = y + 0.55;
      M.tubo([x, h, z], [x, h + 0.75, z], 0.56, 0.7, 10);
      M.pincel('liso', rgb('#62a3d3'));
      M.tubo([x, h + 0.75, z], [x, h + 0.86, z], 0.75, 0.72, 10);
      M.tubo([x, h + 0.86, z], [x, h + 1.0, z], 0.72, 0.16, 10, true);
    } else {
      M.pincel('fibro', [225, 225, 220], TIPO.telhado);
      M.caixa(x, z, y, y + 1.05, Math.cos(a), Math.sin(a), 0.75, 0.6, { afina: 1.1 });
      M.pincel('concreto', [205, 205, 200]);
      M.caixa(x, z, y + 1.05, y + 1.14, Math.cos(a), Math.sin(a), 0.9, 0.73);
    }
  }
  function parabolica(M, x, z, y, r) {
    M.pincel('liso', [128, 130, 134]);
    M.tubo([x, y, z], [x, y + 0.7, z], 0.035, 0.035, 4);
    const a = 2.4 + r() * 0.8,
      d = [Math.cos(a) * 0.72, 0.69, Math.sin(a) * 0.72],
      c = [x + d[0] * 0.12, y + 0.78, z + d[2] * 0.12];
    M.pincel('liso', [214, 214, 206]);
    const f = [c[0] + d[0] * 0.2, c[1] + d[1] * 0.2, c[2] + d[2] * 0.2];
    M.tubo(c, f, 0.12, 0.62, 9);
    M.pincel('liso', [150, 152, 152]);
    M.tubo(f, c, 0.6, 0.1, 9, true);
  }
  function varal(M, a, b, y, r) {
    M.pincel('liso', [120, 116, 110]);
    for (const p of [a, b]) M.tubo([p[0], y, p[1]], [p[0], y + 1.7, p[1]], 0.035, 0.035, 4);
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]),
      ux = (b[0] - a[0]) / L,
      uz = (b[1] - a[1]) / L,
      cores = ['#d9d3c0', '#b8483c', '#4f7fa6', '#e0b24a', '#6d9a7a', '#c9a6b4'].map(rgb);
    M.pincel('liso', [70, 70, 74]);
    M.tubo([a[0], y + 1.62, a[1]], [b[0], y + 1.62, b[1]], 0.012, 0.012, 3);
    for (let u = 0.25; u < L - 0.6; u += 0.55 + r() * 0.25) {
      if (r() < 0.25) continue;
      const w = 0.32 + r() * 0.24,
        h = 0.4 + r() * 0.45,
        t = 0.05;
      M.pincel('liso', cores[(r() * 6) | 0]);
      const p = (k, v, n) => [a[0] + ux * k - uz * n, y + v, a[1] + uz * k + ux * n];
      const q = [p(u, 1.6 - h, t), p(u + w, 1.6 - h, t), p(u + w, 1.62, 0), p(u, 1.62, 0)];
      M.face(q);
      M.face([...q].reverse());
    }
  }

  /** Fecha um polígono na horizontal (piso, laje ou forro). */
  function tampar(M, p, y, ao) {
    const tri = THREE.ShapeUtils.triangulateShape(
      p.map((q) => new THREE.Vector2(q[0], q[1])),
      [],
    );
    for (const t of tri) {
      const q = t.map((i) => [p[i][0], y, p[i][1]]);
      // vista de cima tem de ser a frente da face
      if ((q[1][0] - q[0][0]) * (q[2][2] - q[0][2]) - (q[2][0] - q[0][0]) * (q[1][2] - q[0][2]) > 0)
        q.reverse();
      M.face(q, { uv: q.map((v) => [v[0], v[2]]), ao });
    }
  }
  /** Laje com platibanda e tudo o que o povo guarda em cima dela. */
  function laje(M, F, o, p, ls, viz, y, corParede, cam, r, ret, loja) {
    const alta = loja ? 1.05 : r() < 0.62 ? 0.5 + r() * 0.5 : 0.16,
      esp = 0.14;
    M.pincel('concreto', luz([186, 184, 180], 0.88 + r() * 0.16), TIPO.piso);
    tampar(M, p, y, 0.92);
    ls.forEach((l, i) => {
      if (viz[i] > y + 0.2) return;
      const P = regua(l);
      M.pincel(cam, corParede, TIPO.parede);
      M.face([P(0, y, 0), P(l.L, y, 0), P(l.L, y + alta, 0), P(0, y + alta, 0)], {
        origem: [0, y],
        topo: [alta, alta, 0, 0],
      });
      M.pincel('reboco', luz(corParede, 0.86), TIPO.parede);
      M.face([P(l.L - esp, y, -esp), P(esp, y, -esp), P(esp, y + alta, -esp), P(l.L - esp, y + alta, -esp)], {
        topo: [alta, alta, 0, 0],
        ao: [0.6, 0.6, 1, 1],
      });
      M.pincel('concreto', [196, 190, 180]);
      ripa(M, P, -0.04, l.L + 0.04, y + alta, y + alta + 0.07, -esp - 0.04, 0.05);
      M.face([
        P(l.L, y + alta, -esp - 0.04),
        P(0, y + alta, -esp - 0.04),
        P(0, y + alta + 0.07, -esp - 0.04),
        P(l.L, y + alta + 0.07, -esp - 0.04),
      ]);
    });
    // esperas: colunas com o ferro à mostra, aguardando o próximo andar
    M.mudo = M.leve;
    if (r() < 0.6)
      ls.forEach((l) => {
        if (l.L < 2.4 || r() < 0.35) return;
        const x = l.a[0] + l.ux * 0.32 - l.nx * 0.32,
          z = l.a[1] + l.uy * 0.32 - l.ny * 0.32;
        if (!inside(p, x, z)) return;
        const h = y + 0.3 + r() * 0.8;
        M.pincel('concreto', [190, 186, 178], TIPO.parede);
        M.caixa(x, z, y, h, l.ux, l.uy, 0.12, 0.12);
        M.pincel('liso', rgb('#7a4430'));
        for (const [a, b] of [
          [-1, -1],
          [1, -1],
          [1, 1],
          [-1, 1],
        ])
          M.tubo(
            [x + a * 0.07, h, z + b * 0.07],
            [x + a * 0.09 + (r() - 0.5) * 0.1, h + 0.45 + r() * 0.3, z + b * 0.09],
            0.018,
            0.018,
            3,
          );
      });
    M.mudo = false;
    // coisas guardadas em cima, dentro do maior retângulo da planta
    const q = ret.r[0];
    if (!q) return;
    const W = (x, z) => [x * ret.c - z * ret.s, x * ret.s + z * ret.c],
      w = q.x1 - q.x0,
      d = q.z1 - q.z0,
      ok = (x, z, m = 0.8) => {
        const [a, b] = W(x, z);
        return x > q.x0 + m && x < q.x1 - m && z > q.z0 + m && z < q.z1 - m && inside(p, a, b);
      };
    let usado = q.x0;
    if (w > 6.5 && d > 3.6 && r() < 0.5) {
      // puxadinho de tijolo sem reboco
      const lw = Math.min(3.4, w * 0.4),
        ld = Math.min(3, d - 1.2),
        [cx, cz] = W(q.x0 + 0.5 + lw / 2, (q.z0 + q.z1) / 2),
        H = 2.3;
      M.pincel('tijolo', [255, 255, 255], TIPO.parede);
      const cantos = [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ].map(([a, b]) => [
        cx + (ret.c * a * lw) / 2 - (ret.s * b * ld) / 2,
        cz + (ret.s * a * lw) / 2 + (ret.c * b * ld) / 2,
      ]);
      lados(cantos).forEach((l) => {
        const v =
          l.L > 2.5 ? [{ u0: l.L / 2 - 0.45, u1: l.L / 2 + 0.45, v0: y + 1, v1: y + 1.8, fundo: 0.12 }] : [];
        M.pincel('tijolo', [255, 255, 255], TIPO.parede);
        parede(M, l, y, y + H, v);
        for (const k of v) vaoDaPorta(M, l, { ...k, fundo: 0.11 });
      });
      M.pincel('fibro', [212, 214, 208], TIPO.telhado);
      const e = 0.3,
        G = (a, b, h) => [
          cx + ret.c * a * (lw / 2 + e) - ret.s * b * (ld / 2 + e),
          h,
          cz + ret.s * a * (lw / 2 + e) + ret.c * b * (ld / 2 + e),
        ];
      M.face([G(-1, 1, y + H + 0.02), G(1, 1, y + H + 0.02), G(1, -1, y + H + 0.4), G(-1, -1, y + H + 0.4)], {
        uv: [
          [0, 0],
          [lw, 0],
          [lw, ld],
          [0, ld],
        ],
        topo: [2, 2, 0, 0],
      });
      M.pincel('liso', [120, 124, 122]);
      M.face([G(-1, 1, y + H - 0.03), G(1, 1, y + H - 0.03), G(1, 1, y + H + 0.02), G(-1, 1, y + H + 0.02)]);
      M.face([G(1, 1, y + H - 0.03), G(1, -1, y + H + 0.35), G(1, -1, y + H + 0.4), G(1, 1, y + H + 0.02)]);
      M.face([
        G(-1, -1, y + H + 0.35),
        G(-1, 1, y + H - 0.03),
        G(-1, 1, y + H + 0.02),
        G(-1, -1, y + H + 0.4),
      ]);
      usado = q.x0 + 0.5 + lw;
      if (r() < 0.8) {
        const [a, b] = W(q.x0 + 0.5 + lw * 0.5, (q.z0 + q.z1) / 2 - ld * 0.2);
        caixaDagua(M, a, b, y + H + 0.18, r);
      }
    } else if (ok(q.x0 + 1.4, q.z0 + 1.4)) {
      const [a, b] = W(q.x0 + 1.4, q.z0 + 1.4);
      caixaDagua(M, a, b, y, r);
      usado = q.x0 + 2.4;
    }
    M.mudo = M.leve;
    if (q.x1 - usado > 3.4 && r() < 0.24) {
      const z = q.z0 + d * (0.3 + r() * 0.4),
        a = W(usado + 0.9, z),
        b = W(q.x1 - 0.8, z);
      varal(M, a, b, y, r);
    }
    if (r() < 0.5 && ok(q.x1 - 1.2, q.z1 - 1.2)) parabolica(M, ...W(q.x1 - 1.2, q.z1 - 1.2), y, r);
    if (r() < 0.55) {
      // pilha de tijolos e entulho
      const [a, b] = W(q.x1 - 1.1, q.z0 + 1);
      if (inside(p, a, b)) {
        M.pincel('tijolo', [255, 255, 255]);
        M.caixa(a, b, y, y + 0.42, ret.c, ret.s, 0.5, 0.3);
        M.caixa(a + 0.1, b, y + 0.42, y + 0.62, ret.c, ret.s, 0.28, 0.3);
      }
    }
    M.mudo = false;
    // mato que nasceu na laje
    for (let k = 0; k < 10; k++) {
      const x = q.x0 + r() * w,
        z = r() < 0.5 ? q.z0 + 0.25 + r() * 0.4 : q.z1 - 0.25 - r() * 0.4,
        [a, b] = W(x, z);
      if (inside(p, a, b))
        F.por(
          a,
          y,
          b,
          0.9 + r() * 0.5,
          0.7 + r() * 0.5,
          r() < 0.6 ? 'mato3' : 'mato',
          r() < 0.35 ? 'palha' : 'mato',
          { tom: r() * 0.1 - 0.05 },
        );
    }
  }

  // ============================================================================
  // PLANTAS NAS PAREDES
  // ============================================================================
  /** Trepadeira que sobe do chão numa ponta da parede. */
  function hera(F, l, y0, y1, r, op = {}) {
    const P = regua(l),
      larg = Math.min(l.L, op.larg ?? 1.6 + r() * 2.2),
      lado = op.u ?? (r() < 0.5 ? 0 : l.L),
      sentido = lado > l.L / 2 ? -1 : 1,
      alto = (y1 - y0) * (op.sobe ?? 0.55 + r() * 0.55),
      giro = Math.atan2(l.uy, l.ux),
      n = Math.ceil(larg * alto * (op.densa ?? 1.5)) + 3;
    for (let k = 0; k < n; k++) {
      const q = r() ** 1.5,
        u = lado + sentido * q * larg,
        cabe = alto * (1 - (q * 0.75) ** 1.3),
        v = y0 + r() * cabe,
        T = 0.85 + r() * 0.55;
      if (u < -0.1 || u > l.L + 0.1) continue;
      F.por(...P(u, v - T * 0.35, 0.07 + r() * 0.12), T, T, r() < 0.3 ? 'hera2' : 'hera', 'hera', {
        giro,
        n: [l.nx * 0.75, 0.55, l.ny * 0.75],
        tom: ((v - y0) / (y1 - y0)) * 0.14 - 0.06 + (r() - 0.5) * 0.12,
        balanco: 0.15,
      });
    }
  }
  /** Planta pendurada do alto da parede (cipó ou primavera florida). */
  function pendurada(F, l, y, r, u0, u1, tipo) {
    const P = regua(l),
      giro = Math.atan2(l.uy, l.ux);
    if (tipo === 'cipo') {
      for (let u = u0; u < u1; u += 0.55)
        F.por(...P(u, y - 1.3 - r() * 0.35, 0.09 + r() * 0.08), 1.2, 1.6, 'cipo', 'hera', {
          giro,
          n: [l.nx * 0.7, 0.6, l.ny * 0.7],
          tom: (r() - 0.5) * 0.14,
          balanco: 0.35,
        });
      return;
    }
    const c = (u0 + u1) / 2,
      w = (u1 - u0) / 2;
    for (let k = 0; k < 6; k++) {
      const u = c + (r() - 0.5) * 2 * w,
        q = 1 - Math.abs(u - c) / w;
      F.copa(
        ...P(u, y + 0.25 + q * 0.45 - r() * 0.5, 0.1 + r() * 0.3),
        0.55 + q * 0.35,
        9,
        r,
        r() < 0.68 ? 'flor' : 'copa',
        r() < 0.68 ? 'primavera' : 'copa',
        {
          balanco: 0.4,
          tom: 0.06,
        },
      );
    }
    for (let k = 0; k < 7; k++) {
      const u = c + (r() - 0.5) * 1.8 * w;
      F.por(
        ...P(u, y - 0.9 - r() * 0.7, 0.12 + r() * 0.15),
        1,
        1,
        r() < 0.6 ? 'flor' : 'hera',
        r() < 0.6 ? 'primavera' : 'hera',
        {
          giro,
          n: [l.nx * 0.7, 0.6, l.ny * 0.7],
          balanco: 0.4,
        },
      );
    }
  }

  // ============================================================================
  // CASA COMPLETA
  // ============================================================================
  const NEGOCIOS = 4; // letreiros desenhados na camada "placas"
  /** Lados da casa voltados para a rua mais próxima. */
  const guardadas = new Map();
  function frentes(o) {
    if (guardadas.has(o.id)) return guardadas.get(o.id);
    const faixa = 55;
    let dist = Infinity,
      rua = null;
    for (const q of roads) {
      if (q.w < 3 || !overlaps(q.b, [o.x - faixa, o.y - faixa, o.x + faixa, o.y + faixa])) continue;
      const k = nearest(q.p, o.x, o.y);
      if (k.d < dist) {
        dist = k.d;
        rua = q;
      }
    }
    const d = o.p.map((a, i) => {
      if (!rua) return Infinity;
      const b = o.p[(i + 1) % o.p.length],
        x = (a[0] + b[0]) / 2,
        y = (a[1] + b[1]) / 2,
        q = nearest(rua.p, x, y),
        L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1,
        reto =
          Math.abs((b[0] - a[0]) * (q.point[0] - x) + (b[1] - a[1]) * (q.point[1] - y)) / (L * (q.d || 1));
      return q.d + reto * 4 + (L < 1 ? 5 : 0);
    });
    const min = Math.min(...d),
      s = new Set(d.flatMap((v, i) => (v <= min + 1.35 ? [i] : [])));
    guardadas.set(o.id, s);
    return s;
  }
  function casa(M, F, o, extra) {
    M.casa = F.casa = extra.vaga;
    if (o.id === 5767) return paroquia(M, F, o);
    if (o.ruin) return ruina(M, F, o);
    const src = o,
      marca = o.special || {}, // casas de verdade conferidas no panorama (cidade.js)
      r = rng(o.id * 501 + 2026);
    const corVelha = o.id === 5400 ? '#929b9a' : choice(PAREDES, r),
      telhaVelha = o.id === 5400 ? '#a97952' : choice(TELHAS, r);
    let pintura = mistura(
        marca.wall ? viva(marca.wall) : rgb(PINTURA[corVelha]),
        rgb('#e4ded2'),
        r() * (marca.wall ? 0.12 : 0.3),
      ),
      h = src.h;
    const corTelha = luz(rgb(TELHADO[telhaVelha]), 0.94 + r() * 0.12),
      frente = frentes(src),
      e = Mundo.entrada(src);
    M.semente = o.id & 255;
    let p = src.p.map((q) => [...q]),
      ls = lados(p);
    const area = Math.abs(areaDe(p));

    // casa sem acabamento: tijolo baiano ou bloco à mostra
    const sorte = r();
    let cam = sorte < 0.13 ? 'tijolo' : sorte < 0.18 ? 'bloco' : 'reboco';
    if (marca.wall) cam = 'reboco';
    if (cam !== 'reboco') pintura = cam === 'tijolo' ? [255, 255, 255] : [226, 224, 220];
    const azulejo = cam === 'reboco' && r() < 0.16;

    const achaPorta = (l) => {
      if (!e) return -1;
      const u = (e.x - l.a[0]) * l.ux + (e.y - l.a[1]) * l.uy,
        d = Math.abs((e.x - l.a[0]) * l.nx + (e.y - l.a[1]) * l.ny);
      return d < 0.12 && u > -0.05 && u < l.L + 0.05 && l.nx * e.nx + l.ny * e.ny > 0.9 ? u : -1;
    };
    const op = {
      caixilho: (r() * CAIXILHO.length) | 0,
      moldura: mistura(pintura, [240, 236, 226], 0.65),
      temMoldura: r() < 0.55 && cam === 'reboco',
      ferro: rgb(choice(['#3d4a50', '#e6e2d8', '#5a3b34', '#2f5a52'], r)),
    };
    const y0 = CHAO - 0.03;

    // ---- quintal na frente: muro com portão e a casa recuada
    let muroFeito = null;
    const iF = ls.findIndex((l) => achaPorta(l) >= 0);
    if (iF >= 0 && h < 4.6 && o.id !== 5400 && area > 45 && ls[iF].L > 4 && frente.has(ls[iF].orig)) {
      // corta o lote com uma reta paralela à rua: na frente fica o quintal, atrás a casa
      const l = ls[iF],
        rec = 2.4 + r() * 1.2,
        fundo = (q) => -((q[0] - l.a[0]) * l.nx + (q[1] - l.a[1]) * l.ny),
        d = ls.map((q) => fundo(q.a)),
        corpo = cortar(
          ls.map((q) => q.a),
          (q) => fundo(q) - rec,
        ),
        frentePoli = cortar(
          ls.map((q) => q.a),
          (q) => rec - fundo(q),
        );
      if (
        r() < 0.62 &&
        Math.min(...d) > -0.8 &&
        Math.max(...d) > rec + 3.4 &&
        Math.abs(areaDe(corpo)) > area * 0.5 &&
        retangulos(corpo).certo
      ) {
        const beira = lados(frentePoli).filter(
            (q) => q.L > 0.3 && !(fundo(q.a) > rec - 0.05 && fundo(q.b) > rec - 0.05),
          ),
          porta = beira.find((q) => achaPorta(q) >= 0);
        if (porta && porta.L > 2.2) {
          muroFeito = {
            l: porta,
            outros: beira.filter((q) => q !== porta),
            poli: frentePoli,
            u: achaPorta(porta),
            rec,
          };
          p = corpo;
          ls = lados(p);
        }
      }
    }

    const viz = ls.map((l) => vizinho(src, l)),
      ret = retangulos(p);
    const andares = Math.max(1, Math.floor(h / 2.8));
    // o telhado: de barro, de fibrocimento ou laje
    const cinza = ['#8c8877', '#89918a', '#857965'].includes(telhaVelha);
    const tipoTelha = cinza ? 'fibro' : 'telha';

    // ---- comércio: só na frente, térreo largo e sem quintal
    let loja = -1;
    ls.forEach((l, i) => {
      if (
        loja < 0 &&
        !muroFeito &&
        frente.has(l.orig) &&
        l.L > (marca.shop ? 3.4 : 6) &&
        !viz[i] &&
        extra.loja !== undefined
      )
        loja = i;
    });
    const plana = !ret.certo || (h > 5 ? r() < 0.62 : r() < 0.26) || o.id === 5400 || loja >= 0;

    ls.forEach((l, i) => {
      if (viz[i] >= h - 0.15) return; // parede colada em vizinho mais alto não aparece
      if (l.L < 0.12) return;
      const vaos = [],
        up = muroFeito ? -1 : achaPorta(l),
        // com quintal, a frente é a parede recuada, virada para o mesmo lado do muro
        naFrente = muroFeito ? l.nx * muroFeito.l.nx + l.ny * muroFeito.l.ny > 0.95 : frente.has(l.orig);
      if (up >= 0)
        vaos.push({
          u0: Math.max(0.05, up - 0.5),
          u1: Math.min(l.L - 0.05, up + 0.5),
          v0: y0,
          v1: y0 + 2.12,
          fundo: 0.34,
          porta: true,
        });
      const colide = (u0, u1, v0, v1) =>
        vaos.some((q) => u0 < q.u1 + 0.18 && u1 > q.u0 - 0.18 && v0 < q.v1 + 0.15 && v1 > q.v0 - 0.15);
      const estilo = o.id % 7;
      // garagem ou porta de comércio no lado que sobrar da porta
      if (naFrente && !muroFeito && !viz[i] && l.L > 3.6) {
        const espacos =
            up >= 0
              ? [
                  [0.25, up - 0.75],
                  [up + 0.75, l.L - 0.25],
                ]
              : [[0.25, l.L - 0.25]],
          [g0, g1] = espacos.reduce((a, b) => (b[1] - b[0] > a[1] - a[0] ? b : a)),
          g = Math.min(g1 - g0, loja === i ? 5 : 3.6);
        if (
          g > 1.9 &&
          (loja === i || o.id === 5400 || estilo === 1 || estilo === 3 || estilo === 5 || estilo === 0)
        ) {
          const c = up >= 0 ? (g0 < up ? g1 - g : g0) : (g0 + g1 - g) / 2;
          vaos.push({
            u0: c,
            u1: c + g,
            v0: y0,
            v1: y0 + Math.min(2.45, h - 0.5),
            fundo: estilo === 5 && loja !== i ? 2.4 : 0.3,
            garagem: true,
          });
        }
      }
      // janelas: mesma divisão da fachada 2D
      const vaosN = l.L > 1.7 ? Math.max(1, Math.floor(l.L / 3.1)) : 0;
      for (let j = 0; j < andares; j++)
        for (let k = 0; k < vaosN; k++) {
          const base = y0 + (j * (h - y0)) / andares,
            c = ((k + 0.5) * l.L) / vaosN,
            pequena = !naFrente && r() < 0.4,
            w = pequena ? 0.62 : Math.min(1.7, (l.L / vaosN) * 0.6),
            v0 = base + (pequena ? 1.5 : 1.02),
            v1 = v0 + (pequena ? 0.55 : 1.08);
          if (v1 > h - 0.18 || viz[i] > v0 - 0.2) continue;
          if (!naFrente && r() < 0.24) continue;
          if (colide(c - w / 2, c + w / 2, v0, v1)) continue;
          vaos.push({ u0: c - w / 2, u1: c + w / 2, v0, v1, janela: true });
        }
      const deCima = naFrente || !viz[i];
      const camL = !deCima || (cam === 'reboco' && viz[i] && r() < 0.7) ? 'bloco' : cam,
        corL = camL === 'bloco' && cam === 'reboco' ? [222, 218, 210] : pintura;
      M.pincel(camL, corL, TIPO.parede);
      const base = viz[i] ? Math.max(y0, viz[i] - 0.5) : y0;
      if (naFrente && azulejo && up >= 0) {
        // meia parede de azulejo na fachada
        const meia = 1.05;
        M.pincel(
          'azulejo',
          mistura(pintura, rgb(choice(['#7fa8b8', '#b8846a', '#8aa07a'], r)), 0.7),
          TIPO.parede,
        );
        parede(
          M,
          l,
          base,
          base + meia,
          vaos.filter((q) => q.v0 < base + meia).map((q) => ({ ...q, v1: Math.min(q.v1, base + meia) })),
        );
        M.pincel(camL, corL, TIPO.parede);
        parede(
          M,
          l,
          base + meia,
          h,
          vaos.filter((q) => q.v1 > base + meia).map((q) => ({ ...q, v0: Math.max(q.v0, base + meia) })),
        );
      } else parede(M, l, base, h, vaos);
      const P = regua(l);
      for (const q of vaos) {
        if (q.janela) janela(M, l, q, r, op);
        else if (q.porta) {
          vaoDaPorta(M, l, q);
          M.pincel('concreto', op.moldura);
          ripa(M, P, q.u0 - 0.1, q.u0, q.v0, q.v1 + 0.1, 0, 0.04);
          ripa(M, P, q.u1, q.u1 + 0.1, q.v0, q.v1 + 0.1, 0, 0.04);
          ripa(M, P, q.u0, q.u1, q.v1, q.v1 + 0.1, 0, 0.04);
        } else if (q.garagem) {
          portao(M, l, q, r, {
            tipo:
              loja === i || o.id === 5400 || estilo === 0 ? 'portaAco' : estilo === 5 ? 'gradeX' : 'portao',
            cor:
              loja === i || o.id === 5400
                ? [196, 200, 200]
                : rgb(choice(['#8fa39c', '#b9b2a2', '#7d6a5e', '#5f8a83', '#c2c4bd', '#8c4a3c'], r)),
          });
          if (loja === i) {
            letreiro(M, l, q, h, extra.loja, r);
          }
        }
      }
      // rodapé escuro, coluna e cinta de concreto nas casas de tijolo
      if (!viz[i]) {
        if (cam === 'reboco' && !azulejo) {
          M.pincel('concreto', luz(mistura(pintura, [96, 92, 90], 0.55), 0.92), TIPO.parede);
          let u = 0;
          for (const q of [
            ...vaos.filter((v) => v.v0 < y0 + 0.1).sort((a, b) => a.u0 - b.u0),
            { u0: l.L, u1: l.L },
          ]) {
            if (q.u0 - u > 0.05) ripa(M, P, u, q.u0, y0, y0 + 0.42, 0, 0.03);
            u = q.u1;
          }
        } else if (cam !== 'reboco') {
          M.pincel('concreto', [200, 196, 188], TIPO.parede);
          ripa(M, P, 0, 0.2, y0, h, 0, 0.03);
          ripa(M, P, l.L - 0.2, l.L, y0, h, 0, 0.03);
          for (let j = 1; j <= andares; j++) {
            const v = y0 + (j * (h - y0)) / andares;
            ripa(M, P, 0, l.L, v - 0.22, v, 0, 0.035);
          }
        } else if (andares > 1) {
          M.pincel('concreto', op.moldura);
          ripa(M, P, 0, l.L, y0 + (h - y0) / andares - 0.08, y0 + (h - y0) / andares + 0.04, 0, 0.05);
        }
        // sacada no sobrado
        if (naFrente && andares > 1 && (estilo === 2 || estilo === 6) && l.L > 3 && loja !== i) {
          const v = y0 + (h - y0) / andares + 0.02,
            fora = 0.75;
          M.pincel('concreto', [205, 198, 186]);
          const a = 0.3,
            b = l.L - 0.3;
          ripa(M, P, a, b, v - 0.14, v, 0, fora);
          M.face([P(a, v - 0.14, 0), P(b, v - 0.14, 0), P(b, v - 0.14, fora), P(a, v - 0.14, fora)], {
            ao: 0.35,
          });
          M.pincel('grade', op.ferro);
          const gr = (x0, x1, n0, n1) => {
            const w = Math.hypot(x1 - x0, n1 - n0),
              pts = [P(x0, v, n0), P(x1, v, n1), P(x1, v + 0.95, n1), P(x0, v + 0.95, n0)],
              uv = [
                [0, 0.1],
                [w, 0.1],
                [w, 1.5],
                [0, 1.5],
              ];
            M.face(pts, { uv });
            M.face([...pts].reverse(), { uv: [...uv].reverse() });
          };
          gr(a, b, fora - 0.04, fora - 0.04);
          gr(a, a, 0, fora - 0.04);
          gr(b, b, 0, fora - 0.04);
        }
        // caixa de luz, cartaz, pichação
        if (naFrente && up >= 0 && !colide(up + 0.75, up + 1.15, y0 + 1.1, y0 + 1.7) && up + 1.2 < l.L) {
          M.pincel('liso', [150, 152, 150]);
          ripa(M, P, up + 0.75, up + 1.15, y0 + 1.15, y0 + 1.68, 0, 0.12);
        }
        if (naFrente && r() < 0.5) {
          const u = 0.4 + r() * Math.max(0.1, l.L - 2),
            picho = r() < 0.6,
            n = (r() * 8) | 0;
          if (u + 1.6 < l.L && !colide(u, u + 1.6, y0 + 0.4, y0 + 2)) {
            M.pincel('cartaz', [255, 255, 255]);
            const a = (n % 4) * 1.6,
              b = picho ? 6.4 - 3.2 - (n >> 2) * 1.6 - 1.6 : 6.4 - (n >> 2) * 1.6 - 1.6;
            M.face(
              [
                P(u, y0 + 0.45, 0.02),
                P(u + 1.6, y0 + 0.45, 0.02),
                P(u + 1.6, y0 + 2.05, 0.02),
                P(u, y0 + 2.05, 0.02),
              ],
              {
                uv: [
                  [a, b],
                  [a + 1.6, b],
                  [a + 1.6, b + 1.6],
                  [a, b + 1.6],
                ],
              },
            );
          }
        }
        // plantas subindo e descendo
        const k = r();
        if (l.L > 1.6 && k < (naFrente ? 0.34 : 0.5)) hera(F, l, y0, h, r);
        else if (k < 0.62 && l.L > 2.4 && plana)
          pendurada(F, l, h + 0.3, r, l.L * 0.15, l.L * (0.4 + r() * 0.4), 'cipo');
        if (naFrente && plana && loja !== i && l.L > 4 && r() < 0.16)
          pendurada(F, l, h + 0.5, r, l.L * 0.55, l.L * 0.95, 'primavera');
        // mato no pé da parede
        for (let u = 0.2; u < l.L; u += 0.45 + r() * 0.7) {
          if (vaos.some((q) => q.v0 < y0 + 0.1 && u > q.u0 - 0.25 && u < q.u1 + 0.25)) continue;
          if (r() < 0.36) continue;
          const [x, , z] = P(u, 0, 0.16 + r() * 0.2);
          F.por(
            x,
            CHAO - 0.02,
            z,
            0.9 + r() * 0.7,
            0.6 + r() * 0.8,
            choice(['mato', 'mato3', 'mato2', 'rasteira', 'capim'], r),
            r() < 0.25 ? 'palha' : 'mato',
            { tom: (r() - 0.5) * 0.14 - 0.04 },
          );
        }
        // cano de descida
        if (r() < 0.4 && l.L > 2) {
          M.pincel('liso', [170, 172, 168]);
          const a = P(l.L - 0.22, y0, 0.07),
            b = P(l.L - 0.22, h - 0.1, 0.07);
          M.tubo(a, b, 0.05, 0.05, 5);
        }
      }
    });

    // ---- cobertura
    if (plana) laje(M, F, o, p, ls, viz, h, pintura, cam, r, ret, loja >= 0);
    else {
      // tampa por baixo do telhado, para nunca aparecer o vazio
      M.pincel('concreto', [120, 112, 104]);
      tampar(M, p, h - 0.02, 0.5);
      ret.r.forEach((q) =>
        telhado(M, src, ret, q, h, corTelha, tipoTelha, pintura, cam, r, ret.r.length === 1),
      );
      const q = ret.r[0],
        W = (x, z) => [x * ret.c - z * ret.s, x * ret.s + z * ret.c];
      // antena de TV
      if (r() < 0.5) {
        const [x, z] = W(q.x0 + 1, (q.z0 + q.z1) / 2),
          H = h + 1 + Math.min(2, (q.z1 - q.z0) * 0.23);
        M.pincel('liso', [150, 152, 156]);
        M.tubo([x, h, z], [x, H + 1.2, z], 0.03, 0.03, 4);
        for (let k = 0; k < 4; k++)
          M.caixa(x + (k - 1.5) * 0.18, z, H + 1.12, H + 1.16, 0, 1, 0.42 - k * 0.07, 0.02);
        M.caixa(x, z, H + 1.13, H + 1.17, 1, 0, 0.45, 0.02);
      }
      // folhas e mato em cima do telhado
      if (r() < 0.45)
        for (let k = 0; k < 5; k++) {
          const u = q.x0 + r() * (q.x1 - q.x0),
            [x, z] = W(u, r() < 0.5 ? q.z0 + 0.2 : q.z1 - 0.2);
          F.por(x, h - 0.05, z, 1, 0.7, r() < 0.5 ? 'mato3' : 'seca', r() < 0.5 ? 'mato' : 'seco', {});
        }
    }
    if (muroFeito) quintal(M, F, o, muroFeito, pintura, op, r);
  }

  function letreiro(M, l, q, h, n, r) {
    const P = regua(l),
      W = Math.min(5.6, l.L - 0.4),
      H = W / 4,
      c = Math.max(W / 2 + 0.15, Math.min(l.L - W / 2 - 0.15, (q.u0 + q.u1) / 2)),
      v0 = Math.max(q.v1 + 0.3, h + 0.95 - H),
      cai = r() < 0.5 ? 0.1 : 0; // letreiro meio torto
    {
      M.pincel('placas', [255, 255, 255]);
      const b = 6.4 - (n + 1) * 1.6,
        f = 0.16,
        uv = [
          [0, b],
          [6.4, b],
          [6.4, b + 1.6],
          [0, b + 1.6],
        ];
      M.face(
        [
          P(c - W / 2, v0 - cai, f),
          P(c + W / 2, v0 + cai, f),
          P(c + W / 2, v0 + H + cai, f),
          P(c - W / 2, v0 + H - cai, f),
        ],
        { uv },
      );
      M.pincel('liso', [90, 88, 92]);
      M.face([
        P(c - W / 2, v0 + H - cai, f),
        P(c + W / 2, v0 + H + cai, f),
        P(c + W / 2, v0 + H + cai, 0),
        P(c - W / 2, v0 + H - cai, 0),
      ]);
      M.face([
        P(c + W / 2, v0 + cai, f),
        P(c + W / 2, v0 + cai, 0),
        P(c + W / 2, v0 + H + cai, 0),
        P(c + W / 2, v0 + H + cai, f),
      ]);
      M.face([
        P(c - W / 2, v0 - cai, 0),
        P(c - W / 2, v0 - cai, f),
        P(c - W / 2, v0 + H - cai, f),
        P(c - W / 2, v0 + H - cai, 0),
      ]);
    }
    // toldo listrado, rasgado num pedaço
    const cores = [
      [rgb('#c9543f'), rgb('#efe3c6')],
      [rgb('#3f8a68'), rgb('#efe3c6')],
      [rgb('#4a6fa0'), rgb('#efe3c6')],
      [rgb('#d9a13a'), rgb('#efe3c6')],
    ][n];
    const falta = q.u0 + (0.2 + r() * 0.5) * (q.u1 - q.u0);
    let k = 0;
    for (let u = q.u0 - 0.15; u < q.u1 + 0.1; u += 0.35, k++) {
      if (Math.abs(u - falta) < 0.4) continue;
      M.pincel('liso', cores[k & 1]);
      const u1 = Math.min(u + 0.35, q.u1 + 0.15),
        y = q.v1 + 0.2,
        d = 0.05 * Math.sin(k * 1.7);
      const a = [P(u, y - 0.42 - d, 0.95), P(u1, y - 0.42 - d, 0.95), P(u1, y, 0.03), P(u, y, 0.03)];
      M.face(a);
      M.face([...a].reverse(), { ao: 0.5 });
      M.face([
        P(u, y - 0.62 - d, 0.95),
        P(u1, y - 0.62 - d, 0.95),
        P(u1, y - 0.42 - d, 0.95),
        P(u, y - 0.42 - d, 0.95),
      ]);
    }
  }

  /** Muro, portão e quintal entre a calçada e a casa recuada. */
  function quintal(M, F, o, q, pintura, op, r) {
    const { l, outros, poli, u } = q,
      y0 = CHAO - 0.03,
      H = y0 + 1.95 + r() * 0.35,
      esp = 0.16,
      P = regua(l);
    const camM = r() < 0.4 ? (r() < 0.5 ? 'bloco' : 'tijolo') : 'reboco',
      corM = camM === 'reboco' ? mistura(pintura, [235, 226, 206], 0.3) : [240, 236, 230];
    // chão
    M.pincel(r() < 0.5 ? 'ladrilho' : 'concreto', [215, 208, 198], TIPO.piso);
    tampar(M, poli, y0 + 0.05, 0.85);
    // porta social e portão da garagem
    const vaos = [
        {
          u0: Math.max(0.2, u - 0.5),
          u1: Math.min(l.L - 0.2, u + 0.5),
          v0: y0,
          v1: y0 + 2.12 > H ? H - 0.02 : y0 + 2.12,
          fundo: esp,
          porta: true,
        },
      ],
      livre = u > l.L / 2 ? [0.3, u - 0.85] : [u + 0.85, l.L - 0.3],
      w = Math.min(3, livre[1] - livre[0]);
    if (w > 1.9) {
      const c = u > l.L / 2 ? livre[1] - w : livre[0];
      vaos.push({ u0: c, u1: c + w, v0: y0, v1: H - 0.02, fundo: esp, portao: true });
    }
    const pedaco = (lado, buracos) => {
      const Q = regua(lado);
      M.pincel(camM, corM, TIPO.parede);
      parede(M, lado, y0, H, buracos, { furos: true });
      // costas do muro
      M.pincel(camM, luz(corM, 0.85), TIPO.parede);
      const tras = {
        ...lado,
        a: Q(lado.L, 0, -esp).filter((_, i) => i !== 1),
        b: Q(0, 0, -esp).filter((_, i) => i !== 1),
        ux: -lado.ux,
        uy: -lado.uy,
        nx: -lado.nx,
        ny: -lado.ny,
      };
      parede(
        M,
        tras,
        y0,
        H,
        buracos.map((v) => ({ ...v, u0: lado.L - v.u1, u1: lado.L - v.u0, fundo: 0.01 })),
        { furos: true },
      );
      M.pincel('concreto', [205, 200, 190]);
      let ini = -0.02;
      for (const v of [
        ...buracos.filter((b) => b.v1 > H - 0.1).sort((a, b) => a.u0 - b.u0),
        { u0: lado.L + 0.02, u1: 0 },
      ]) {
        if (v.u0 - ini > 0.05) {
          ripa(M, Q, ini, v.u0, H, H + 0.08, -esp - 0.05, 0.05);
          M.face([
            Q(v.u0, H, -esp - 0.05),
            Q(ini, H, -esp - 0.05),
            Q(ini, H + 0.08, -esp - 0.05),
            Q(v.u0, H + 0.08, -esp - 0.05),
          ]);
        }
        ini = v.u1;
      }
    };
    pedaco(l, vaos);
    for (const lado of outros) if (vizinho(o, lado) < H) pedaco(lado, []);
    for (const v of vaos)
      if (v.portao) {
        // sempre fechado: no jogo o lote inteiro é sólido, só se entra pela porta
        const w = v.u1 - v.u0,
          pts = [
            P(v.u0, y0 + 0.04, -esp / 2),
            P(v.u1, y0 + 0.04, -esp / 2),
            P(v.u1, H - 0.02, -esp / 2),
            P(v.u0, H - 0.02, -esp / 2),
          ],
          t = [
            [0, 0],
            [w, 0],
            [w, 2.35],
            [0, 2.35],
          ];
        M.pincel('gradeX', op.ferro);
        M.face(pts, { uv: t });
        M.face([...pts].reverse(), { uv: [...t].reverse() });
      }
    M.mudo = M.leve;
    // cacos de vidro ou lanças em cima do muro
    if (r() < 0.55) {
      M.pincel('liso', rgb('#5f9a86'));
      for (let k = 0.1; k < l.L; k += 0.22) {
        if (vaos.some((v) => v.v1 > H - 0.1 && k > v.u0 - 0.1 && k < v.u1 + 0.05)) continue;
        const a = P(k, H + 0.08, -0.12),
          b = P(k + 0.13, H + 0.08, -0.02),
          c = P(k + 0.05 + r() * 0.05, H + 0.19 + r() * 0.09, -0.07);
        M.face([a, b, c]);
        M.face([b, a, c]);
      }
    }
    M.mudo = false;
    // coberta de fibrocimento da garagem
    const meio = (k, d) => {
      const x = l.a[0] + l.ux * k - l.nx * d,
        z = l.a[1] + l.uy * k - l.ny * d;
      return [x, z];
    };
    const g = vaos.find((v) => v.portao);
    if (g && r() < 0.42) {
      const a = meio(g.u0 - 0.2, 0.3),
        b = meio(g.u1 + 0.2, 0.3),
        c = meio(g.u1 + 0.2, q.rec),
        d = meio(g.u0 - 0.2, q.rec);
      M.pincel('fibro', [214, 214, 206], TIPO.telhado);
      M.face(
        [
          [a[0], H + 0.35, a[1]],
          [b[0], H + 0.35, b[1]],
          [c[0], H + 0.75, c[1]],
          [d[0], H + 0.75, d[1]],
        ],
        {
          uv: [
            [0, 0],
            [3, 0],
            [3, q.rec],
            [0, q.rec],
          ],
          topo: [2, 2, 0, 0],
        },
      );
      M.pincel('liso', [120, 122, 122]);
      M.face([
        [a[0], H + 0.28, a[1]],
        [b[0], H + 0.28, b[1]],
        [b[0], H + 0.35, b[1]],
        [a[0], H + 0.35, a[1]],
      ]);
      M.pincel('liso', [110, 100, 96]);
      for (const k of [a, b]) M.tubo([k[0], y0, k[1]], [k[0], H + 0.32, k[1]], 0.05, 0.05, 5);
    }
    // o quintal virou mato
    const cx = box(poli);
    for (let k = 0; k < (cx[2] - cx[0]) * (cx[3] - cx[1]) * 1.3; k++) {
      const x = cx[0] + r() * (cx[2] - cx[0]),
        z = cx[1] + r() * (cx[3] - cx[1]),
        t = r();
      if (!inside(poli, x, z)) continue;
      F.por(
        x,
        y0 + 0.03,
        z,
        0.9 + r() * 0.6,
        0.6 + r() * 0.7,
        t < 0.35 ? 'mato' : t < 0.6 ? 'mato2' : t < 0.8 ? 'mato3' : 'capim',
        r() < 0.2 ? 'palha' : 'mato',
        { tom: (r() - 0.5) * 0.16 },
      );
    }
    const [bx, bz] = meio(l.L * (u > l.L / 2 ? 0.85 : 0.15), q.rec * 0.55),
      s = r();
    if (s < 0.4) {
      for (let k = 0; k < 3; k++)
        F.por(
          bx + (r() - 0.5) * 1.1,
          y0,
          bz + (r() - 0.5) * 1.1,
          1.9 + r() * 0.5,
          3 + r() * 1.3,
          'banana',
          'mato',
          { tom: (r() - 0.5) * 0.12, balanco: 0.5 },
        );
    } else if (s < 0.75)
      F.copa(bx, y0 + 0.7, bz, 0.8 + r() * 0.4, 14, r, ['copa', 'copa2'], r() < 0.5 ? 'copa' : 'mato');
    if (r() < 0.5) hera(F, l, y0, H + 0.2, r, { sobe: 1, larg: 1.6 + r() * 1.6, u: u > l.L / 2 ? l.L : 0 });
    if (r() < 0.4)
      pendurada(
        F,
        l,
        H,
        r,
        u > l.L / 2 ? 0.1 : l.L * 0.6,
        u > l.L / 2 ? l.L * 0.4 : l.L - 0.1,
        r() < 0.6 ? 'primavera' : 'cipo',
      );
  }

  // ============================================================================
  // PARÓQUIA SÃO JOSÉ OPERÁRIO (mesmas medidas do marco desenhado no jogo 2D)
  // ============================================================================
  const FRENTE_IGREJA = (() => {
    const a = [250.4, -54.9],
      b = [236.6, -67.8],
      L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return { a, b, L, dx: (b[0] - a[0]) / L, dy: (b[1] - a[1]) / L };
  })();
  /** Altura da escadaria e do adro num ponto do mapa (0 fora dela). */
  function degrauIgreja(x, y) {
    const { a, dx, dy, L } = FRENTE_IGREJA,
      px = x - a[0],
      py = y - a[1],
      u = px * dx + py * dy,
      v = -px * dy + py * dx,
      m = L / 2;
    if (v < 0 || v > 2.7 || Math.abs(u - m) > 2.8) return 0;
    return v < 0.5 ? 0.67 : Math.max(0, 0.67 - Math.ceil((v - 0.5) / 0.44) * 0.134);
  }
  function paroquia(M, F, o) {
    const { a, dx, dy, L } = FRENTE_IGREJA,
      r = rng(5767),
      m = L / 2,
      y0 = CHAO - 0.03,
      parH = 7.1,
      cume = 11.7,
      fim = -19.5;
    const P = (u, h, v) => [a[0] + dx * u - dy * v, h, a[1] + dy * u + dx * v],
      Q = (u, v) => [a[0] + dx * u - dy * v, a[1] + dy * u + dx * v];
    const creme = rgb('#e8dfb4'),
      oliva = rgb('#b9bf86'),
      claro = rgb('#f6efce');
    M.semente = 7;
    const lado = (p, q) => {
      const l = Math.hypot(q[0] - p[0], q[1] - p[1]),
        ux = (q[0] - p[0]) / l,
        uy = (q[1] - p[1]) / l;
      return { a: p, b: q, L: l, ux, uy, nx: -uy, ny: ux };
    };
    // ---- nave: paredes laterais com vitrais altos
    const ogiva = (l, c, z, w, h) => {
      const R = regua(l),
        pt = (k, s) => [
          [c - w * k, z + 0.1 * s],
          [c + w * k, z + 0.1 * s],
          [c + w * k, z + h * 0.72],
          [c, z + h * (0.72 + 0.28 * (k / 0.5))],
          [c - w * k, z + h * 0.72],
        ];
      const pinta = (pts, n) => {
        const q = pts.map(([u, v]) => R(u, v, n));
        M.face([q[0], q[1], q[2], q[4]], { origem: [0, 0] });
        M.face([q[4], q[2], q[3]], { origem: [0, 1] });
      };
      M.pincel('liso', claro);
      pinta(pt(0.5, 0), 0.05);
      for (const s of [-1, 1])
        M.face([
          R(c + s * w * 0.5, z, s > 0 ? 0.05 : 0),
          R(c + s * w * 0.5, z, s > 0 ? 0 : 0.05),
          R(c + s * w * 0.5, z + h * 0.72, s > 0 ? 0 : 0.05),
          R(c + s * w * 0.5, z + h * 0.72, s > 0 ? 0.05 : 0),
        ]);
      M.pincel('liso', rgb('#4f7c98'), TIPO.vidro);
      pinta(pt(0.36, 1), 0.065);
      M.pincel('liso', rgb('#d8cfae'));
      M.face([
        R(c - 0.03, z + 0.1, 0.08),
        R(c + 0.03, z + 0.1, 0.08),
        R(c + 0.03, z + h * 0.88, 0.08),
        R(c - 0.03, z + h * 0.88, 0.08),
      ]);
      for (let v = z + 0.7; v < z + h * 0.75; v += 0.62)
        M.face([
          R(c - w * 0.36, v, 0.08),
          R(c + w * 0.36, v, 0.08),
          R(c + w * 0.36, v + 0.05, 0.08),
          R(c - w * 0.36, v + 0.05, 0.08),
        ]);
    };
    for (const [p, q] of [
      [Q(0, fim), Q(0, 0)],
      [Q(L, 0), Q(L, fim)],
    ]) {
      const l = lado(p, q);
      M.pincel('reboco', creme, TIPO.parede);
      parede(M, l, y0, parH, []);
      M.pincel('concreto', luz(oliva, 0.85), TIPO.parede);
      ripa(M, regua(l), 0, l.L, y0, y0 + 0.7, 0, 0.05);
      M.pincel('reboco', oliva, TIPO.parede);
      for (let u = 0.2; u < l.L; u += l.L / 5 - 0.08) ripa(M, regua(l), u, u + 0.42, y0, parH, 0, 0.22);
      for (let k = 0; k < 5; k++) ogiva(l, (k + 0.5) * (l.L / 5) + 0.12, 1.9, 1.15, 3.9);
      hera(F, l, y0, parH, r, { larg: 5, sobe: 0.8 });
      for (let u = 0.3; u < l.L; u += 0.6)
        F.por(
          ...regua(l)(u, CHAO - 0.02, 0.3 + r() * 0.4),
          1.2,
          0.9 + r() * 0.5,
          choice(['mato', 'mato2', 'capim'], r),
          'mato',
          { tom: (r() - 0.5) * 0.14 },
        );
    }
    // ---- fachada
    const f = lado(Q(0, 0), Q(L, 0)),
      R = regua(f);
    M.pincel('reboco', creme, TIPO.parede);
    M.face([R(0, y0), R(L, y0), R(L, parH), R(0, parH)], { topo: [parH, parH, 1, 1] });
    M.face([R(0, parH), R(L, parH), R(m, cume)], { origem: [0, parH], topo: [1.5, 1.5, 0] });
    M.pincel('reboco', oliva, TIPO.parede);
    const c0 = L * 0.19,
      c1 = L * 0.81,
      hb = 8.1;
    M.face([R(c0, y0, 0.12), R(c1, y0, 0.12), R(c1, hb, 0.12), R(c0, hb, 0.12)], { topo: [hb, hb, 1, 1] });
    M.face([R(c0, hb, 0.12), R(c1, hb, 0.12), R(m, cume - 0.1, 0.12)], { origem: [0, hb] });
    for (const [u, s] of [
      [c0, -1],
      [c1, 1],
    ])
      M.face(
        s > 0
          ? [R(u, y0, 0.12), R(u, y0, 0), R(u, hb, 0), R(u, hb, 0.12)]
          : [R(u, y0, 0), R(u, y0, 0.12), R(u, hb, 0.12), R(u, hb, 0)],
      );
    M.pincel('liso', claro);
    const empena = (u0, h0, u1, h1) => {
      const e = 0.32;
      M.face([R(u0, h0 - e, 0.32), R(u1, h1 - e, 0.32), R(u1, h1, 0.32), R(u0, h0, 0.32)]);
      M.face([R(u0, h0, 0.32), R(u1, h1, 0.32), R(u1, h1, -0.3), R(u0, h0, -0.3)]);
    };
    empena(-0.35, parH + 0.12, m, cume + 0.3);
    empena(m, cume + 0.3, L + 0.35, parH + 0.12);
    ogiva({ ...f, a: Q(0, 0.12) }, m, 4, 1.5, 5.5);
    ogiva({ ...f, a: Q(0, 0.12) }, m - 1.75, 4, 1.15, 4.65);
    ogiva({ ...f, a: Q(0, 0.12) }, m + 1.75, 4, 1.15, 4.65);
    ogiva(f, L * 0.09, 1.2, 1.15, 3.9);
    ogiva(f, L * 0.91, 1.2, 1.15, 3.9);
    // cruz
    M.pincel('concreto', claro);
    const [cx, , cz] = R(m, 0, 0);
    M.caixa(cx, cz, cume, cume + 1.9, dx, dy, 0.11, 0.11);
    M.caixa(cx, cz, cume + 1.15, cume + 1.36, dx, dy, 0.55, 0.11);
    // porta de madeira
    M.pincel('madeira', [205, 165, 135], TIPO.parede);
    M.face([R(m - 1.3, 0.67, 0.16), R(m + 1.3, 0.67, 0.16), R(m + 1.3, 3.1, 0.16), R(m - 1.3, 3.1, 0.16)], {
      topo: [2.4, 2.4, 0.2, 0.2],
    });
    M.pincel('liso', claro);
    ripa(M, R, m - 1.6, m - 1.3, 0.6, 3.35, 0.12, 0.26);
    ripa(M, R, m + 1.3, m + 1.6, 0.6, 3.35, 0.12, 0.26);
    ripa(M, R, m - 1.3, m + 1.3, 3.1, 3.35, 0.12, 0.26);
    M.pincel('liso', [40, 34, 34]);
    M.face([
      R(m - 0.03, 0.67, 0.18),
      R(m + 0.03, 0.67, 0.18),
      R(m + 0.03, 3.1, 0.18),
      R(m - 0.03, 3.1, 0.18),
    ]);
    // telhado da nave
    M.pincel('telha', rgb('#c8704a'), TIPO.telhado);
    const comp = Math.hypot(m, cume - parH);
    for (const s of [-1, 1]) {
      const b = s < 0 ? -0.5 : L + 0.5,
        yb = parH - 0.18,
        pts = [P(b, yb, fim - 0.2), P(b, yb, 0.05), P(m, cume + 0.06, 0.05), P(m, cume + 0.06, fim - 0.2)],
        uv = [
          [0, 0],
          [19.8, 0],
          [19.8, comp],
          [0, comp],
        ],
        t = [comp, comp, 0, 0];
      if (s < 0) M.face(pts, { uv, topo: t });
      else M.face([...pts].reverse(), { uv: [...uv].reverse(), topo: [...t].reverse() });
      M.pincel('madeira', [190, 150, 120]);
      const e = [P(b, yb - 0.14, fim), P(b, yb - 0.14, 0.05), P(b, yb, 0.05), P(b, yb, fim)];
      M.face(s < 0 ? e : [...e].reverse());
      M.pincel('telha', rgb('#c8704a'), TIPO.telhado);
    }
    M.pincel('telha', rgb('#d98058'), TIPO.telhado);
    M.tubo(P(m, cume + 0.05, 0), P(m, cume + 0.05, fim), 0.17, 0.17, 6);
    // ---- salão paroquial nos fundos
    const fundos = [Q(-3, -31.9), Q(-3, -19.6), Q(20, -19.5), Q(20, -30.6), Q(0.7, -30.6), Q(0.7, -31.9)];
    const lsF = lados(fundos),
      hS = o.h;
    lsF.forEach((l) => {
      const vaos = [];
      if (l.L > 3 && l.ny * dx - l.nx * dy < 0.9)
        for (let j = 0; j < 3; j++)
          for (let u = 1.6; u < l.L - 1; u += 2.6)
            vaos.push({ u0: u - 0.65, u1: u + 0.65, v0: 1.2 + j * 3.2, v1: 2.4 + j * 3.2, janela: true });
      M.pincel('reboco', luz(creme, 0.97), TIPO.parede);
      parede(M, l, y0, hS, vaos);
      for (const v of vaos)
        janela(M, l, v, r, { caixilho: 3, moldura: claro, temMoldura: false, ferro: rgb('#3d4a50') });
      M.pincel('reboco', oliva, TIPO.parede);
      for (let j = 1; j < 3; j++) ripa(M, regua(l), 0, l.L, j * 3.2 + 0.1, j * 3.2 + 0.36, 0, 0.06);
      if (l.L > 4) hera(F, l, y0, hS, r, { larg: 4, sobe: 0.6 });
    });
    laje(
      M,
      F,
      o,
      fundos,
      lsF,
      lsF.map(() => 0),
      hS,
      creme,
      'reboco',
      r,
      { r: [], c: 1, s: 0 },
    );
    // ---- adro: piso, escadaria, marquise, grade e palmeiras
    M.pincel('calcada', [232, 224, 208], TIPO.piso);
    M.face(
      [P(0, CHAO + 0.02, 5.2), P(0, CHAO + 0.02, 0), P(L, CHAO + 0.02, 0), P(L, CHAO + 0.02, 5.2)].reverse(),
      {
        uv: [
          [0, 0],
          [L, 0],
          [L, 5.2],
          [0, 5.2],
        ],
      },
    );
    M.pincel('concreto', [226, 214, 194]);
    for (let k = 0; k < 6; k++) {
      const v1 = k === 0 ? 0.5 : 0.5 + k * 0.44,
        v0 = k === 0 ? 0.1 : v1 - 0.44,
        h = 0.67 - k * 0.134;
      if (h <= CHAO) break;
      M.face([P(m - 2.8, h, v1), P(m - 2.8, h, v0), P(m + 2.8, h, v0), P(m + 2.8, h, v1)].reverse());
      M.face([P(m - 2.8, h - 0.14, v1), P(m + 2.8, h - 0.14, v1), P(m + 2.8, h, v1), P(m - 2.8, h, v1)], {
        ao: 0.7,
      });
      for (const u of [m - 2.8, m + 2.8]) {
        const q = [P(u, CHAO, v0), P(u, CHAO, v1), P(u, h, v1), P(u, h, v0)];
        M.face(u < m ? q : [...q].reverse(), { ao: 0.75 });
      }
    }
    M.pincel('concreto', [205, 205, 192]);
    const mq = (u, v, h) => P(u, h, v);
    M.face(
      [mq(m - 3.9, 2.8, 3.31), mq(m + 3.9, 2.8, 3.31), mq(m + 3.9, 0.12, 3.65), mq(m - 3.9, 0.12, 3.65)],
      { ao: 0.95 },
    );
    M.face([mq(m - 3.9, 2.8, 3.13), mq(m + 3.9, 2.8, 3.13), mq(m + 3.9, 2.8, 3.31), mq(m - 3.9, 2.8, 3.31)]);
    M.face([
      mq(m + 3.9, 2.8, 3.13),
      mq(m + 3.9, 0.12, 3.47),
      mq(m + 3.9, 0.12, 3.65),
      mq(m + 3.9, 2.8, 3.31),
    ]);
    M.face([
      mq(m - 3.9, 0.12, 3.47),
      mq(m - 3.9, 2.8, 3.13),
      mq(m - 3.9, 2.8, 3.31),
      mq(m - 3.9, 0.12, 3.65),
    ]);
    for (const u of [m - 3.7, m + 3.7]) M.tubo(P(u, CHAO, 2.6), P(u, 3.2, 2.6), 0.09, 0.09, 6);
    // grade com um portão largo aberto no meio
    M.pincel('concreto', luz(oliva, 0.9), TIPO.parede);
    for (const [u0, u1] of [
      [0, m - 2.6],
      [m + 2.6, L],
    ]) {
      const [x, z] = Q((u0 + u1) / 2, 5.1);
      M.pincel('concreto', luz(oliva, 0.9), TIPO.parede);
      M.caixa(x, z, y0, y0 + 0.48, dx, dy, (u1 - u0) / 2, 0.1);
      M.pincel('grade', rgb('#5d6660'));
      const w = u1 - u0,
        q = [P(u0, y0 + 0.46, 5.1), P(u1, y0 + 0.46, 5.1), P(u1, y0 + 1.95, 5.1), P(u0, y0 + 1.95, 5.1)],
        uv = [
          [0, 0.05],
          [w, 0.05],
          [w, 1.55],
          [0, 1.55],
        ];
      M.face(q, { uv });
      M.face([...q].reverse(), { uv: [...uv].reverse() });
      for (let u = u0; u < u1; u += 0.55)
        F.por(
          ...P(u, CHAO - 0.02, 5.35 + r() * 0.2),
          1,
          0.7 + r() * 0.5,
          choice(['mato', 'mato3', 'capim', 'florzinha'], r),
          'mato',
          { tom: (r() - 0.5) * 0.14, flor: 'branca' },
        );
      for (let u = u0; u < u1; u += 1.1)
        if (r() < 0.55)
          F.por(...P(u, y0 + 0.2, 5.2), 1.3, 1.3, 'hera2', 'hera', {
            giro: Math.atan2(dy, dx),
            n: [-dy * 0.7, 0.6, dx * 0.7],
            balanco: 0.15,
          });
    }
    M.pincel('concreto', luz(oliva, 0.95), TIPO.parede);
    for (const u of [0, m - 2.6, m + 2.6, L]) {
      const [x, z] = Q(u, 5.1);
      M.caixa(x, z, y0, y0 + 2.2, dx, dy, 0.2, 0.2);
      M.pincel('concreto', claro);
      M.caixa(x, z, y0 + 2.2, y0 + 2.32, dx, dy, 0.27, 0.27);
      M.pincel('concreto', luz(oliva, 0.95), TIPO.parede);
    }
    for (const u of [L * 0.18, L * 0.78]) palmeira(M, F, ...Q(u, 1.9), 7.4, r);
    // canteiros tomados pelo mato
    for (let k = 0; k < 70; k++) {
      const u = r() * L;
      if (Math.abs(u - m) < 3.2) continue;
      const [x, z] = Q(u, 0.4 + r() * 4.3),
        t = r();
      F.por(
        x,
        CHAO,
        z,
        1.1 + r() * 0.5,
        0.7 + r() * 0.7,
        t < 0.4 ? 'mato' : t < 0.65 ? 'mato2' : t < 0.8 ? 'samambaia' : t < 0.9 ? 'florzinha' : 'capim',
        'mato',
        { tom: (r() - 0.5) * 0.16, flor: r() < 0.5 ? 'branca' : 'ipe' },
      );
    }
    for (const [u, v, R2] of [
      [1.6, 1.4, 0.9],
      [3.1, 3.2, 0.7],
      [L - 1.8, 1.5, 1],
      [L - 3.2, 3.4, 0.7],
    ]) {
      const [x, z] = Q(u, v);
      F.copa(x, CHAO + R2 * 0.6, z, R2, 16, r, ['copa', 'copa2'], r() < 0.5 ? 'copa' : 'mato', {});
    }
  }

  // ============================================================================
  // ÁRVORES
  // ============================================================================
  function palmeira(M, F, x, z, H, r) {
    M.pincel('casca', [226, 214, 196]);
    let a = [x, CHAO - 0.05, z];
    const t = r() * 6.28;
    for (let k = 1; k <= 5; k++) {
      const q = k / 5,
        b = [x + Math.cos(t) * 0.35 * q * q, CHAO + H * q, z + Math.sin(t) * 0.35 * q * q];
      M.tubo(a, b, 0.26 - q * 0.08 + (k === 1 ? 0.08 : 0.02), 0.24 - q * 0.08, 7);
      a = b;
    }
    // folhas em leque: as de baixo caem mais; há sempre algumas de lado para a câmera
    for (let k = 0; k < 16; k++) {
      const g = k < 8 ? (k * Math.PI) / 4 : ((k - 8) * Math.PI) / 4 + 0.39,
        T = k < 8 ? 3.1 + r() * 0.4 : 2.5 + r() * 0.5,
        dx = Math.cos(g),
        dz = Math.sin(g);
      F.por(
        a[0] + dx * T * 0.5,
        a[1] - (k < 8 ? 1.05 : 0.45) - r() * 0.15,
        a[2] + dz * T * 0.5,
        T,
        T * 0.55,
        'fronde',
        'mato',
        {
          giro: g,
          n: [dx * 0.4, 0.9, dz * 0.4],
          tom: k < 8 ? -0.05 : 0.06,
          balanco: 0.5,
        },
      );
    }
    F.copa(a[0], a[1] + 0.05, a[2], 0.5, 9, r, 'samambaia', 'mato', { balanco: 0.5, tam: 1.9 });
  }
  /** Árvore do jogo, no lugar em que o cidade.js a plantou. */
  function arvore(M, F, o) {
    const r0 = rng((o.id % 48) * 7919 + 5),
      h = 2.7 + r0() * 3.6,
      r = rng(o.id * 13 + 7),
      s = r();
    const { x, y: z } = o;
    if (s < 0.08) {
      // bananeiras
      for (let k = 0; k < 4; k++)
        F.por(
          x + (r() - 0.5) * 1.3,
          CHAO - 0.05,
          z + (r() - 0.5) * 1.3,
          2 + r() * 0.5,
          3 + r() * 1.4,
          'banana',
          'mato',
          { tom: (r() - 0.5) * 0.14 },
        );
      return;
    }
    const morta = s > 0.93,
      ipe = s > 0.84 && s < 0.93,
      escala = ipe ? 'ipe' : r() < 0.7 ? 'copa' : 'mato',
      alto = h + 0.6;
    M.pincel('casca', luz([232, 220, 204], 0.85 + r() * 0.3));
    const t = r() * 6.28,
      meio = [x + Math.cos(t) * 0.22, CHAO + alto * 0.42, z + Math.sin(t) * 0.22],
      topo = [x - Math.cos(t) * 0.12, CHAO + alto * 0.68, z - Math.sin(t) * 0.12];
    M.tubo([x, CHAO - 0.08, z], [x + Math.cos(t) * 0.05, CHAO + 0.5, z + Math.sin(t) * 0.05], 0.34, 0.2, 7);
    M.tubo([x + Math.cos(t) * 0.05, CHAO + 0.5, z + Math.sin(t) * 0.05], meio, 0.2, 0.16, 7);
    M.tubo(meio, topo, 0.16, 0.12, 6);
    // raízes levantando a calçada
    for (let k = 0; k < 4; k++) {
      const a = t + k * 1.6 + r() * 0.5;
      M.tubo(
        [x, CHAO + 0.28, z],
        [x + Math.cos(a) * 0.75, CHAO - 0.04, z + Math.sin(a) * 0.75],
        0.12,
        0.05,
        4,
      );
    }
    const pontas = [];
    const n = 5;
    for (let k = 0; k < n; k++) {
      const a = t + (k * 6.28) / n + r() * 0.5,
        b = k % 2 ? meio : topo,
        R = alto * (0.24 + r() * 0.12),
        p = [b[0] + Math.cos(a) * R, b[1] + alto * (0.12 + r() * 0.16), b[2] + Math.sin(a) * R];
      M.tubo(b, p, 0.09, 0.045, 5);
      pontas.push(p);
      if (morta) {
        const q = [p[0] + Math.cos(a + 0.6) * 0.7, p[1] + 0.6 + r() * 0.4, p[2] + Math.sin(a + 0.6) * 0.7];
        M.tubo(p, q, 0.045, 0.02, 4);
        F.por(q[0], q[1] - 0.6, q[2], 1.2, 1.2, 'galho', 'seco', { tom: 0.1, balanco: 0.3 });
      }
    }
    if (morta) return;
    pontas.push([topo[0], topo[1] + alto * 0.2, topo[2]]);
    const dens = extraFolhas();
    for (const p of pontas) {
      const R = alto * (0.2 + r() * 0.06);
      F.copa(
        p[0],
        p[1] + 0.15,
        p[2],
        R,
        Math.round(13 * dens),
        r,
        ['copa', 'copa2', 'copa', 'copa3'],
        escala,
        {
          tom: ipe ? 0.08 : (r() - 0.5) * 0.1,
          balanco: 0.7,
        },
      );
    }
    // folhas caídas em volta do pé
    for (let k = 0; k < 5; k++) {
      const a = r() * 6.28,
        d = 0.4 + r() * 1.3;
      F.por(
        x + Math.cos(a) * d,
        CHAO - 0.03,
        z + Math.sin(a) * d,
        0.9,
        0.6,
        'mato3',
        r() < 0.4 ? 'palha' : 'mato',
        { tom: -0.06 },
      );
    }
  }
  const extraFolhas = () => ({ baixa: 0.7, media: 1, alta: 1.15, ultra: 1.3 })[Graficos.v.nivel] || 1;

  // ============================================================================
  // POSTES E FIOS
  // ============================================================================
  /** Para que lado fica a rua (o braço da lâmpada aponta para lá). */
  function ladoDaRua(o) {
    if (o.rua3d) return o.rua3d;
    let d = Infinity,
      p = null;
    for (const q of roads) {
      if (q.w < 4 || !overlaps(q.b, [o.x - 12, o.y - 12, o.x + 12, o.y + 12])) continue;
      const k = nearest(q.p, o.x, o.y);
      if (k.d < d) {
        d = k.d;
        p = k.point;
      }
    }
    if (!p || d < 0.1) return [1, 0];
    return (o.rua3d = [(p[0] - o.x) / d, (p[1] - o.y) / d]);
  }
  const LAMPADA = 5.9;
  function lampadaDe(o) {
    if (!o.lamp3d) {
      const [a, b] = ladoDaRua(o);
      o.lamp3d = [o.x + a * 1.35, LAMPADA - 0.1, o.y + b * 1.35];
    }
    return o.lamp3d;
  }
  function poste(M, F, o) {
    const r = rng(o.id),
      { x, y: z } = o,
      [rx, rz] = ladoDaRua(o),
      H = 7.6;
    M.pincel('concreto', [214, 208, 196], TIPO.parede);
    M.tubo([x, CHAO - 0.05, z], [x, H, z], 0.17, 0.11, 7, true);
    // cruzeta e isoladores
    M.pincel('madeira', [170, 150, 135]);
    M.caixa(x, z, H - 0.75, H - 0.6, rx, rz, 0.95, 0.06, { fundo: true });
    M.pincel('liso', [210, 214, 210]);
    for (const k of [-0.85, -0.4, 0.4, 0.85])
      M.tubo([x + rx * k, H - 0.6, z + rz * k], [x + rx * k, H - 0.42, z + rz * k], 0.05, 0.035, 5, true);
    // braço e luminária
    const [lx, ly, lz] = lampadaDe(o);
    M.pincel('liso', [128, 130, 128]);
    M.tubo([x, 5.35, z], [x + rx * 0.7, 5.95, z + rz * 0.7], 0.045, 0.04, 5);
    M.tubo([x + rx * 0.7, 5.95, z + rz * 0.7], [lx, ly + 0.14, lz], 0.04, 0.04, 5);
    M.caixa(lx, lz, ly, ly + 0.14, rx, rz, 0.3, 0.12, { afina: 0.7 });
    M.pincel('liso', [255, 238, 190], TIPO.lampada);
    const s = M.semente;
    M.semente = o.i3d ?? 0;
    M.casa = o.vaga3d ?? 0;
    M.caixa(lx, lz, ly - 0.05, ly + 0.005, rx, rz, 0.24, 0.1, { fundo: true });
    M.semente = s;
    M.casa = 0;
    if (r() < 0.32) {
      // transformador
      M.pincel('liso', [132, 140, 142], TIPO.parede);
      const tx = x - rx * 0.38,
        tz = z - rz * 0.38;
      M.tubo([tx, 5.7, tz], [tx, 6.6, tz], 0.27, 0.27, 9, true);
      M.pincel('liso', [98, 106, 110]);
      for (let k = 0; k < 6; k++)
        M.caixa(
          tx + Math.cos(k) * 0.3,
          tz + Math.sin(k) * 0.3,
          5.8,
          6.45,
          Math.cos(k),
          Math.sin(k),
          0.07,
          0.02,
        );
    }
    // relógio de luz e cartaz de poste
    M.pincel('liso', [140, 142, 140]);
    M.caixa(x - rx * 0.2, z - rz * 0.2, 1.35, 1.85, rx, rz, 0.1, 0.16);
    for (let k = 0; k < 5; k++)
      F.por(
        x + (r() - 0.5) * 0.9,
        CHAO - 0.03,
        z + (r() - 0.5) * 0.9,
        0.9 + r() * 0.4,
        0.7 + r() * 0.9,
        choice(['mato', 'capim', 'mato2', 'capim2'], r),
        r() < 0.35 ? 'palha' : 'mato',
        { tom: (r() - 0.5) * 0.1 },
      );
    if (r() < 0.4)
      for (let k = 0; k < 9; k++)
        F.por(
          x + (r() - 0.5) * 0.25,
          CHAO + k * 0.42,
          z + (r() - 0.5) * 0.25,
          0.8,
          0.8,
          r() < 0.3 ? 'hera2' : 'hera',
          'hera',
          { tom: k * 0.015 - 0.05, balanco: 0.1 },
        );
  }
  /** Fio com barriga entre dois pontos. */
  function fio(M, a, b, barriga, g = 0.022) {
    const n = Math.max(3, Math.ceil(Math.hypot(b[0] - a[0], b[2] - a[2]) / 3.2));
    let p = a;
    for (let k = 1; k <= n; k++) {
      const t = k / n,
        q = [
          a[0] + (b[0] - a[0]) * t,
          a[1] + (b[1] - a[1]) * t - barriga * 4 * t * (1 - t),
          a[2] + (b[2] - a[2]) * t,
        ];
      M.tubo(p, q, g, g, 3);
      p = q;
    }
  }
  function fiacao(M, o) {
    const [rx, rz] = ladoDaRua(o),
      dx = -rz, // ao longo da rua
      dy = rx,
      r = rng(o.id + 3),
      H = 7.6;
    // próximo poste da mesma calçada
    let alvo = null,
      melhor = 74;
    for (const q of nearby([o.x - 75, o.y - 75, o.x + 75, o.y + 75])) {
      if (q.type !== 'pole' || q === o) continue;
      const a = (q.x - o.x) * dx + (q.y - o.y) * dy,
        l = Math.abs((q.y - o.y) * dx - (q.x - o.x) * dy),
        [qx, qz] = ladoDaRua(q);
      if (a > 3 && a < melhor && l < 9 && Math.abs(qx * rx + qz * rz) > 0.9) {
        melhor = a;
        alvo = q;
      }
    }
    M.pincel('liso', [38, 38, 46]);
    if (alvo) {
      const [qx, qz] = ladoDaRua(alvo),
        s = qx * rx + qz * rz < 0 ? -1 : 1;
      for (const k of [-0.85, -0.4, 0.4, 0.85])
        fio(
          M,
          [o.x + rx * k, H - 0.42, o.y + rz * k],
          [alvo.x + qx * k * s, H - 0.42, alvo.y + qz * k * s],
          0.35 + melhor * 0.012,
        );
      // cabos de telefone e internet, embolados mais embaixo
      for (let k = 0; k < 3; k++)
        fio(
          M,
          [o.x, 5.6 - k * 0.22, o.y],
          [alvo.x, 5.6 - k * 0.22, alvo.y],
          0.5 + r() * 0.7 + melhor * 0.01,
          0.026 + (k === 0 ? 0.014 : 0),
        );
    }
    // ligação até as casas vizinhas
    let n = 0;
    for (const q of nearby([o.x - 15, o.y - 15, o.x + 15, o.y + 15])) {
      if (q.type !== 'house' || n >= 3) continue;
      const e = Mundo.entrada(q);
      if (!e || Math.hypot(e.x - o.x, e.y - o.y) > 16) continue;
      n++;
      M.casa = q.id + 1; // some junto com a casa quando se entra nela
      fio(
        M,
        [o.x, 5.5, o.y],
        [e.x + e.ux * 0.8 - e.nx * 0.1, Math.min(q.h, 5.2) - 0.05, e.y + e.uy * 0.8 - e.ny * 0.1],
        0.35,
      );
      M.casa = 0;
    }
  }

  // ============================================================================
  // VEÍCULOS: formas genéricas de carro popular, sem marca
  // ============================================================================
  // u = para a frente, v = para a direita; medidas dentro da caixa de colisão (4,64 x 1,9)
  const CARROS = [
    {
      nome: 'hatch',
      casco: [
        [-1.98, 0.36, 0.86, 0.76],
        [-1.9, 0.26, 0.94, 0.8],
        [0.78, 0.26, 0.92, 0.82],
        [1.86, 0.28, 0.8, 0.78],
        [1.98, 0.36, 0.7, 0.72],
      ],
      cab: [-1.84, 0.98, -1.5, 0.26, 1.46],
      coluna: -0.42,
      rodas: [-1.28, 1.3],
    },
    {
      nome: 'seda',
      casco: [
        [-2.26, 0.38, 0.8, 0.74],
        [-2.16, 0.27, 0.92, 0.8],
        [-1.2, 0.26, 0.95, 0.82],
        [0.92, 0.26, 0.92, 0.82],
        [2.12, 0.28, 0.79, 0.78],
        [2.26, 0.38, 0.68, 0.72],
      ],
      cab: [-1.36, 1.06, -0.86, 0.36, 1.42],
      coluna: -0.24,
      rodas: [-1.4, 1.42],
    },
    {
      nome: 'perua',
      casco: [
        [-2.24, 0.38, 0.9, 0.76],
        [-2.16, 0.27, 0.95, 0.8],
        [0.92, 0.26, 0.93, 0.82],
        [2.1, 0.28, 0.8, 0.78],
        [2.22, 0.38, 0.7, 0.72],
      ],
      cab: [-2.12, 1.06, -1.92, 0.38, 1.47],
      coluna: -0.24,
      rodas: [-1.4, 1.4],
      rack: true,
    },
    {
      nome: 'furgao',
      casco: [
        [-2.16, 0.4, 1.06, 0.8],
        [-2.08, 0.3, 1.12, 0.84],
        [1.86, 0.3, 1.12, 0.84],
        [2.12, 0.42, 1.02, 0.78],
      ],
      cab: [-2.1, 2.02, -2.0, 1.62, 1.88],
      coluna: 0.75,
      rodas: [-1.3, 1.36],
    },
    {
      nome: 'picape',
      casco: [
        [-2.26, 0.42, 0.88, 0.78],
        [-2.2, 0.32, 0.9, 0.82],
        [0.86, 0.32, 0.94, 0.82],
        [2.06, 0.34, 0.84, 0.78],
        [2.2, 0.44, 0.74, 0.72],
      ],
      cab: [-0.52, 1.0, -0.4, 0.36, 1.52],
      coluna: 9,
      rodas: [-1.42, 1.38],
      cacamba: true,
    },
  ];
  function carro(d, capoAberto) {
    const M = new Massa(900),
      p = (u, h, v) => [u, h, v],
      // no modelo: X para a frente, Z para a direita
      B = [255, 255, 255];
    const lat = () => M.pincel('liso', B, TIPO.lataria);
    // casco: lateral em duas dobras (saia e linha de cintura)
    const s = d.casco;
    lat();
    for (let i = 0; i < s.length - 1; i++) {
      const [u0, b0, t0, w0] = s[i],
        [u1, b1, t1, w1] = s[i + 1],
        m0 = b0 + (t0 - b0) * 0.62,
        m1 = b1 + (t1 - b1) * 0.62;
      for (const k of [1, -1]) {
        const f = (a, op) => M.face(k > 0 ? a : [...a].reverse(), op);
        f([p(u0, b0, k * (w0 - 0.07)), p(u1, b1, k * (w1 - 0.07)), p(u1, m1, k * w1), p(u0, m0, k * w0)], {
          ao: [0.6, 0.6, 1, 1],
        });
        f([p(u0, m0, k * w0), p(u1, m1, k * w1), p(u1, t1, k * (w1 - 0.09)), p(u0, t0, k * (w0 - 0.09))]);
      }
      const furo = d.cacamba && i === 1;
      if (!furo)
        M.face([
          p(u0, t0, w0 - 0.09),
          p(u1, t1, w1 - 0.09),
          p(u1, t1, -(w1 - 0.09)),
          p(u0, t0, -(w0 - 0.09)),
        ]);
    }
    const ponta = (q, k) => {
      const [u, b, t, w] = q,
        m = b + (t - b) * 0.62,
        a = [p(u, b, k * (w - 0.07)), p(u, b, -k * (w - 0.07)), p(u, m, -k * w), p(u, m, k * w)],
        c = [p(u, m, k * w), p(u, m, -k * w), p(u, t, -k * (w - 0.09)), p(u, t, k * (w - 0.09))];
      M.face(a);
      M.face(c);
      return [u, b, t, w];
    };
    const tras = ponta(s[0], -1),
      frente = ponta(s[s.length - 1], 1);
    if (d.cacamba) {
      const u0 = -2.14,
        u1 = -0.56,
        w = 0.66,
        h = 0.48,
        t = 0.89;
      M.pincel('portao', [150, 148, 146], TIPO.parede);
      M.face([p(u0, h, w), p(u1, h, w), p(u1, h, -w), p(u0, h, -w)], { ao: 0.6 });
      for (const k of [1, -1]) {
        const a = [p(u0, h, k * w), p(u1, h, k * w), p(u1, t, k * w), p(u0, t, k * w)];
        M.face(k < 0 ? a : [...a].reverse(), { ao: [0.5, 0.5, 0.9, 0.9] });
      }
      M.face([p(u1, h, w), p(u1, h, -w), p(u1, t, -w), p(u1, t, w)].reverse(), { ao: 0.6 });
      M.face([p(u0, h, w), p(u0, h, -w), p(u0, t, -w), p(u0, t, w)], { ao: 0.6 });
      lat();
      for (const k of [1, -1]) {
        const a = [
          p(u0 - 0.06, t, k * w),
          p(0.86, t + 0.03, k * w),
          p(0.86, t + 0.03, k * 0.73),
          p(u0 - 0.06, t, k * 0.73),
        ];
        M.face(k < 0 ? a : [...a].reverse());
      }
      M.face([p(u0 - 0.08, t, w), p(u0, t, w), p(u0, t, -w), p(u0 - 0.08, t, -w)]);
      M.face([p(u1, t, w), p(0.86, t + 0.02, w), p(0.86, t + 0.02, -w), p(u1, t, -w)]);
    }
    // cabine
    const [c0, c1, r0, r1, H] = d.cab,
      base = d.nome === 'furgao' ? 1.1 : 0.9,
      wb = d.nome === 'furgao' ? 0.76 : 0.73,
      wr = d.nome === 'furgao' ? 0.68 : 0.58;
    lat();
    M.face([p(r0, H, wr), p(r1, H, wr), p(r1, H, -wr), p(r0, H, -wr)]);
    M.face([p(c1, base, wb), p(c1, base, -wb), p(r1, H, -wr), p(r1, H, wr)]);
    M.face([p(c0, base, -wb), p(c0, base, wb), p(r0, H, wr), p(r0, H, -wr)]);
    for (const k of [1, -1]) {
      const a = [p(c0, base, k * wb), p(c1, base, k * wb), p(r1, H, k * wr), p(r0, H, k * wr)];
      M.face(k > 0 ? a : [...a].reverse());
    }
    // vidros por cima das colunas
    const L = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
    const vidro = (q, mx, my, n, sem) => {
      M.pincel('liso', rgb('#44626e'), TIPO.vidro);
      M.semente = sem;
      const [a, b, c, e] = q,
        f = (s1, t1) => {
          const v = L(L(a, b, s1), L(e, c, s1), t1);
          return [v[0] + n[0], v[1] + n[1], v[2] + n[2]];
        };
      M.face([f(mx, my), f(1 - mx, my), f(1 - mx, 1 - my * 0.8), f(mx, 1 - my * 0.8)], {
        uv: [
          [0, 0],
          [1.2, 0],
          [1.2, 0.8],
          [0, 0.8],
        ],
      });
      M.semente = 0;
    };
    vidro([p(c1, base, wb), p(c1, base, -wb), p(r1, H, -wr), p(r1, H, wr)], 0.07, 0.1, [0.012, 0.008, 0], 11);
    vidro(
      [p(c0, base, -wb), p(c0, base, wb), p(r0, H, wr), p(r0, H, -wr)],
      0.09,
      0.14,
      [-0.012, 0.008, 0],
      23,
    );
    for (const k of [1, -1]) {
      const na = (u, t) => {
        const q = t ? r0 + ((r1 - r0) * (u - c0)) / (c1 - c0) : u;
        return p(q, t ? H : base, k * (t ? wr : wb));
      };
      const cortes =
        d.coluna > 5
          ? [[c0, c1]]
          : [
              [c0, d.coluna],
              [d.coluna, c1],
            ];
      if (d.nome === 'furgao') cortes.splice(0, 1);
      for (const [a, b] of cortes) {
        const q = [na(a), na(b), na(b, 1), na(a, 1)];
        vidro(k > 0 ? q : [q[1], q[0], q[3], q[2]], 0.09, 0.12, [0, 0.004, k * 0.012], k > 0 ? 37 : 51);
      }
    }
    // frisos, portas e maçanetas
    M.pincel('liso', [46, 46, 52]);
    const lw = (u) => {
      for (let i = 0; i < s.length - 1; i++)
        if (u >= s[i][0] && u <= s[i + 1][0]) {
          const t = (u - s[i][0]) / (s[i + 1][0] - s[i][0]);
          return s[i][3] + (s[i + 1][3] - s[i][3]) * t;
        }
      return 0.8;
    };
    const topoL = s[Math.floor(s.length / 2)][2];
    for (const k of [1, -1]) {
      for (const u of d.coluna > 5
        ? [-0.5, 0.8]
        : [d.coluna, c1 - 0.12, d.nome === 'hatch' || d.nome === 'furgao' ? 99 : c0 + 0.32]) {
        if (u > 5) continue;
        const w = lw(u) + 0.004,
          m = 0.27 + (topoL - 0.27) * 0.62,
          a = [
            p(u - 0.02, 0.36, k * (w - 0.04)),
            p(u + 0.02, 0.36, k * (w - 0.04)),
            p(u + 0.02, m, k * w),
            p(u - 0.02, m, k * w),
          ],
          b = [
            p(u - 0.02, m, k * w),
            p(u + 0.02, m, k * w),
            p(u + 0.02, topoL - 0.02, k * (w - 0.08)),
            p(u - 0.02, topoL - 0.02, k * (w - 0.08)),
          ];
        M.face(k > 0 ? a : [...a].reverse());
        M.face(k > 0 ? b : [...b].reverse());
      }
      // friso de borracha na lateral
      const f = [
        p(-1.0, 0.56, k * (0.822 + 0.008)),
        p(0.9, 0.56, k * (0.822 + 0.008)),
        p(0.9, 0.62, k * (0.822 + 0.008)),
        p(-1.0, 0.62, k * (0.822 + 0.008)),
      ];
      M.face(k > 0 ? f : [...f].reverse());
    }
    // para-choques
    M.pincel('liso', [92, 94, 100]);
    M.caixa(frente[0] + 0.03, 0, 0.32, 0.5, 1, 0, 0.09, 0.8);
    M.caixa(tras[0] - 0.03, 0, 0.32, 0.5, 1, 0, 0.09, 0.8);
    // faróis, grade, lanternas e placa
    const chapa = (u, sinal, v0, v1, h0, h1, cam, cor, tipo) => {
      M.pincel(cam, cor, tipo);
      const a = [p(u, h0, v1), p(u, h0, v0), p(u, h1, v0), p(u, h1, v1)];
      M.face(sinal > 0 ? a : [...a].reverse());
    };
    const fu = frente[0] + 0.012,
      ft = frente[2];
    chapa(fu, 1, -0.34, 0.34, ft - 0.2, ft - 0.06, 'portao', [70, 72, 78], 0);
    for (const k of [-1, 1]) {
      const a = k * 0.4,
        b = k * 0.68;
      chapa(fu, 1, Math.min(a, b), Math.max(a, b), ft - 0.22, ft - 0.04, 'liso', [232, 226, 200], TIPO.farol);
      const c = k * 0.5,
        e = k * 0.72;
      chapa(
        tras[0] - 0.012,
        -1,
        Math.min(c, e),
        Math.max(c, e),
        0.58,
        0.76,
        'liso',
        [170, 44, 38],
        TIPO.freio,
      );
    }
    chapa(tras[0] - 0.012, -1, -0.22, 0.22, 0.54, 0.68, 'liso', [196, 198, 196], 0);
    chapa(frente[0] + 0.13, 1, -0.2, 0.2, 0.35, 0.47, 'liso', [196, 198, 196], 0);
    // retrovisores
    M.pincel('liso', [60, 60, 66]);
    for (const k of [-1, 1]) M.caixa(c1 - 0.2, k * (wb + 0.13), base + 0.02, base + 0.16, 1, 0, 0.05, 0.08);
    if (d.rack) {
      M.pincel('liso', [90, 90, 94]);
      for (const k of [-1, 1])
        M.caixa((r0 + r1) / 2, k * 0.42, H + 0.05, H + 0.09, 1, 0, (r1 - r0) / 2 - 0.15, 0.02);
      for (let u = r0 + 0.3; u < r1; u += 0.5) M.caixa(u, 0, H + 0.08, H + 0.11, 0, 1, 0.5, 0.02);
    }
    if (capoAberto) {
      const u0 = d.cab[1] + 0.02,
        u1 = frente[0] - 0.12;
      M.pincel('entulho', [90, 90, 98]);
      M.face(
        [
          p(u0, 0.945, 0.62),
          p(u1, frente[2] + 0.04, 0.58),
          p(u1, frente[2] + 0.04, -0.58),
          p(u0, 0.945, -0.62),
        ],
        { ao: 0.5 },
      );
      lat();
      const c = Math.min(1.1, u1 - u0),
        q = [
          p(u0, 0.96, 0.64),
          p(u0, 0.96, -0.64),
          p(u0 + c * 0.42, 0.96 + c * 0.86, -0.6),
          p(u0 + c * 0.42, 0.96 + c * 0.86, 0.6),
        ];
      M.face(q);
      M.face([...q].reverse(), { ao: 0.55 });
    }
    // rodas e para-lamas
    for (const u of d.rodas)
      for (const k of [-1, 1]) {
        const R = 0.31,
          w = lw(u) + 0.012;
        M.pincel('liso', [30, 30, 36]);
        // arco escuro em volta da roda
        for (let i = 0; i < 6; i++) {
          const a0 = (i / 6) * Math.PI,
            a1 = ((i + 1) / 6) * Math.PI,
            A = 0.385,
            q = [
              p(u, 0.3, k * w),
              p(u + Math.cos(a0) * A, 0.3 + Math.sin(a0) * A, k * (w - 0.012 + 0.004)),
              p(u + Math.cos(a1) * A, 0.3 + Math.sin(a1) * A, k * (w - 0.012 + 0.004)),
            ];
          M.face(k > 0 ? q : [...q].reverse());
        }
        M.pincel('liso', [38, 38, 46]);
        M.tubo(p(u, R, k * (w - 0.2)), p(u, R, k * (w + 0.03)), R, R, 10);
        M.pincel('rodas', [255, 255, 255]);
        const c = w + 0.032,
          n = d.rodas.indexOf(u) + (k > 0 ? 1 : 0),
          x0 = (n % 4) * 1.6,
          q = [p(u - R, 0, k * c), p(u + R, 0, k * c), p(u + R, R * 2, k * c), p(u - R, R * 2, k * c)],
          uv = [
            [x0, 0],
            [x0 + 1.6, 0],
            [x0 + 1.6, 1.6],
            [x0, 1.6],
          ];
        M.face(k > 0 ? q : [...q].reverse(), { uv: k > 0 ? uv : [...uv].reverse() });
      }
    return M;
  }
  function carroca() {
    const M = new Massa(400),
      p = (u, h, v) => [u, h, v];
    M.pincel('madeira', [240, 215, 185]);
    M.caixa(0, 0, 0.56, 0.64, 1, 0, 1.3, 0.78, { fundo: true });
    for (const k of [-1, 1]) {
      M.caixa(0, k * 0.78, 0.6, 1.02, 1, 0, 1.3, 0.03);
      M.tubo(p(1.2, 0.6, k * 0.45), p(2.4, 0.48, k * 0.12), 0.05, 0.04, 5);
      M.pincel('liso', [52, 46, 46]);
      M.tubo(p(-0.15, 0.42, k * 0.86), p(-0.15, 0.42, k * 0.93), 0.42, 0.42, 12);
      M.pincel('rodas', [220, 180, 150]);
      const c = 0.935,
        q = [p(-0.57, 0, k * c), p(0.27, 0, k * c), p(0.27, 0.84, k * c), p(-0.57, 0.84, k * c)],
        uv = [
          [1.6, 0],
          [3.2, 0],
          [3.2, 1.6],
          [1.6, 1.6],
        ];
      M.face(k > 0 ? q : [...q].reverse(), { uv });
      M.face(k > 0 ? [...q].reverse() : q, { uv });
      M.pincel('madeira', [240, 215, 185]);
    }
    M.caixa(-1.28, 0, 0.6, 1.02, 0, 1, 0.78, 0.03);
    M.caixa(1.28, 0, 0.6, 1.02, 0, 1, 0.78, 0.03);
    return M;
  }

  // ============================================================================
  // CASA EM RUÍNAS: paredes quebradas, sem telhado, tomada pelo mato
  // ============================================================================
  function ruina(M, F, o) {
    const r = rng(o.id * 733 + 41),
      ls = lados(o.p),
      e = Mundo.entrada(o),
      y0 = CHAO - 0.03,
      cor = mistura(rgb(PINTURA[choice(PAREDES, r)]), [150, 140, 130], 0.45),
      esp = 0.16;
    M.semente = o.id & 255;
    M.pincel('concreto', [150, 140, 128], TIPO.piso);
    tampar(M, o.p, y0 + 0.04, 0.72);
    for (const l of ls) {
      const v = vizinho(o, l);
      if (l.L < 0.12 || v > o.h) continue;
      const P = regua(l),
        n = Math.max(1, Math.round(l.L / (M.leve ? 2 : 0.8))),
        porta =
          e && Math.abs((e.x - l.a[0]) * l.nx + (e.y - l.a[1]) * l.ny) < 0.12
            ? (e.x - l.a[0]) * l.ux + (e.y - l.a[1]) * l.uy
            : -9,
        // altura em cada ponto: cantos ficam de pé, o meio caiu
        alt = Array.from({ length: n + 1 }, (_, i) => {
          const u = (i / n) * l.L,
            canto = Math.max(0, 1 - Math.min(u, l.L - u) / 1.6);
          if (Math.abs(u - porta) < 1.15) return 2.45;
          return y0 + Math.min(o.h, 0.35 + r() * o.h * 0.5 + canto * o.h * 0.45);
        });
      for (let i = 0; i < n; i++) {
        const a = (i / n) * l.L,
          b = ((i + 1) / n) * l.L,
          ha = alt[i],
          hb = alt[i + 1];
        const cortes =
          porta > -1 && b > porta - 0.5 && a < porta + 0.5
            ? [
                [a, Math.max(a, porta - 0.5), 0],
                [Math.max(a, porta - 0.5), Math.min(b, porta + 0.5), 2.12],
                [Math.min(b, porta + 0.5), b, 0],
              ]
            : [[a, b, 0]];
        for (const [c, d, base] of cortes) {
          if (d - c < 0.02) continue;
          const h = (u) => ha + ((hb - ha) * (u - a)) / (b - a),
            hc = Math.max(h(c), y0 + base + 0.1),
            hd = Math.max(h(d), y0 + base + 0.1);
          M.pincel(r() < 0.42 ? 'tijolo' : 'reboco', r() < 0.42 ? [255, 244, 236] : cor, TIPO.parede);
          M.face([P(c, y0 + base, 0), P(d, y0 + base, 0), P(d, hd, 0), P(c, hc, 0)], {
            origem: [c, base],
            topo: [2, 2, 0, 0],
          });
          M.pincel('tijolo', [236, 214, 204], TIPO.parede);
          M.face([P(d, y0 + base, -esp), P(c, y0 + base, -esp), P(c, hc, -esp), P(d, hd, -esp)], {
            origem: [c, base],
            topo: [2, 2, 0, 0],
            ao: [0.6, 0.6, 1, 1],
          });
          M.pincel('entulho', [226, 210, 198]);
          M.face([P(c, hc, 0), P(d, hd, 0), P(d, hd, -esp), P(c, hc, -esp)]);
        }
      }
      if (r() < 0.6) hera(F, l, y0, y0 + o.h * 0.5, r);
    }
    // vigas do telhado caídas, entulho e mato por dentro
    const c = o.b;
    M.mudo = M.leve;
    for (let k = 0; k < 7; k++) {
      const x = c[0] + r() * (c[2] - c[0]),
        z = c[1] + r() * (c[3] - c[1]),
        g = r() * 6.28,
        L = 1.2 + r() * 1.4;
      const q = [x + Math.cos(g) * L, z + Math.sin(g) * L];
      if (!inside(o.p, x, z) || !inside(o.p, ...q)) continue;
      M.pincel('madeira', [128, 108, 96]);
      M.tubo([x, y0 + 0.1, z], [q[0], y0 + 0.3 + r() * 1.4, q[1]], 0.08, 0.07, 4, true);
    }
    M.mudo = false;
    const area = (c[2] - c[0]) * (c[3] - c[1]);
    for (let k = 0; k < Math.min(240, area * 1.3); k++) {
      const x = c[0] + r() * (c[2] - c[0]),
        z = c[1] + r() * (c[3] - c[1]),
        t = r(),
        t2 = r();
      if (!inside(o.p, x, z)) continue;
      if (t < 0.12) {
        M.pincel(t2 < 0.5 ? 'tijolo' : 'entulho', [240, 226, 214]);
        M.caixa(x, z, y0, y0 + 0.12 + t2 * 0.3, Math.cos(k), Math.sin(k), 0.16 + t2 * 0.3, 0.14, {
          afina: 0.75,
        });
      } else
        F.por(
          x,
          y0,
          z,
          0.9 + t2 * 0.7,
          0.6 + t * 1.2,
          t < 0.4 ? 'mato' : t < 0.62 ? 'mato2' : t < 0.78 ? 'capim' : t < 0.88 ? 'mamona' : 'mato3',
          t2 < 0.25 ? 'palha' : 'mato',
          { tom: (t2 - 0.5) * 0.16 },
        );
    }
  }

  // ============================================================================
  // LINHA DO TREM, POSTE CAÍDO E RUA ALAGADA
  // ============================================================================
  /** Trecho dos trilhos dentro de um quadrado do mapa. "meu" diz se o ponto é dele. */
  function trilhos(M, p, meu) {
    const passo = 0.62;
    let resto = 0;
    for (let i = 1; i < p.length; i++) {
      const [a, b] = p[i - 1],
        [c, d] = p[i],
        L = Math.hypot(c - a, d - b);
      if (L < 0.05) continue;
      const ux = (c - a) / L,
        uy = (d - b) / L;
      for (let t = 0; t < L; t += 3) {
        const m = Math.min(L, t + 3),
          x = a + ux * (t + m) * 0.5,
          y = b + uy * (t + m) * 0.5;
        if (!meu(x, y)) continue;
        const e = (m - t) / 2 + 0.03;
        M.pincel('entulho', [214, 204, 196]);
        M.caixa(x, y, CHAO - 0.06, CHAO + 0.1, ux, uy, e, 1.75, { afina: 1 });
        M.pincel('liso', [150, 104, 78]);
        for (const k of [-0.72, 0.72])
          M.caixa(x - uy * k, y + ux * k, CHAO + 0.15, CHAO + 0.28, ux, uy, e, 0.045);
      }
      if (!M.leve) {
        M.pincel('madeira', [172, 146, 128]);
        for (let t = resto; t < L; t += passo) {
          const x = a + ux * t,
            y = b + uy * t;
          if (meu(x, y)) M.caixa(x, y, CHAO + 0.06, CHAO + 0.17, ux, uy, 0.12, 1.15);
        }
      }
      resto = (passo - ((L - resto) % passo)) % passo;
    }
  }
  /** Poste tombado: "angle" é a direção guardada pelo cidade.js. */
  function posteCaido(M, F, o) {
    const r = rng(o.seed),
      dx = Math.sin(o.angle),
      dz = -Math.cos(o.angle),
      P = (t, h, n = 0) => [o.x + dx * t - dz * n, h, o.y + dz * t + dx * n];
    M.pincel('concreto', [206, 200, 188], TIPO.parede);
    M.tubo(P(0, 0.26), P(6.2, 0.2), 0.17, 0.11, 7, true);
    M.pincel('entulho', [214, 204, 196]);
    for (let k = 0; k < 5; k++)
      M.caixa(
        ...P((r() - 0.5) * 0.9, 0, (r() - 0.5) * 0.9).filter((_, i) => i !== 1),
        0.02,
        0.2 + r() * 0.2,
        1,
        0,
        0.15,
        0.12,
        {
          afina: 0.7,
        },
      );
    M.pincel('madeira', [170, 150, 135]);
    const c = P(5.5, 0);
    M.caixa(c[0], c[2], 0.16, 0.28, -dz, dx, 0.95, 0.06);
    M.pincel('liso', [40, 40, 48]);
    for (const k of [-0.8, 0.8]) {
      let a = P(5.5, 0.25, k);
      for (let i = 1; i < 6; i++) {
        const b = P(5.5 + i * 0.7, 0.05 + r() * 0.05, k + Math.sin(i * 1.3 + k) * 0.5);
        M.tubo(a, b, 0.025, 0.025, 3);
        a = b;
      }
    }
    for (let k = 0; k < 6; k++)
      F.por(
        ...P(r() * 5, CHAO - 0.12, (r() - 0.5) * 0.7),
        1,
        0.6 + r() * 0.5,
        r() < 0.5 ? 'mato' : 'capim',
        'mato',
        {},
      );
  }
  /** Água de enchente parada no meio da rua. */
  function alagado(M, o) {
    const r = rng(o.seed),
      n = 14,
      c = Math.cos(o.angle),
      s = Math.sin(o.angle),
      f = [r() * 6, r() * 6];
    const p = Array.from({ length: n }, (_, i) => {
      const a = (i * Math.PI * 2) / n,
        R = 1.5 + 0.45 * Math.sin(a * 2 + f[0]) + 0.3 * Math.sin(a * 3 + f[1]),
        u = Math.cos(a) * R * 0.95,
        v = Math.sin(a) * R * 1.9;
      return [o.x + c * u - s * v, o.y + s * u + c * v];
    });
    M.pincel('liso', [70, 92, 98], TIPO.poca);
    tampar(M, p, 0.014, 1);
  }

  // ============================================================================
  // OS 15 VEÍCULOS DA VERSÃO ATUAL (medidas do arte.js, as mesmas da física)
  // ============================================================================
  const FORMA = {
    hatch: 'hatch',
    coupe: 'cupe',
    sedan: 'seda',
    wagon: 'perua',
    pickup: 'picape',
    van: 'furgao',
    cargo: 'furgao',
    school: 'furgao',
  };
  CARROS.push({
    ...CARROS[0],
    nome: 'cupe',
    cab: [-1.66, 0.86, -0.9, 0.18, 1.3],
    coluna: -0.2,
  });
  /** Modelo de um veículo, com x para a esquerda, y para cima e z para a frente. */
  function veiculo(i, quebrado) {
    // i = -1 é a carroça, que já está nas medidas certas
    const [, comp, larg, alt, , tipo] = art.vehicles[i] || [0, 1, 1, 1, 0, 'carroca'],
      onibusDe = tipo === 'micro' || tipo === 'bus';
    let M,
      L = 1,
      W = 1,
      H = 1;
    if (tipo === 'carroca') M = carroca();
    else if (onibusDe) {
      M = onibus(comp, larg, alt, quebrado);
      [L, W, H] = [comp, larg, alt];
    } else {
      const d = CARROS.find((c) => c.nome === FORMA[tipo]);
      M = carro(d, quebrado && tipo !== 'van' && tipo !== 'cargo' && tipo !== 'school');
      const u = d.casco.map((c) => Math.abs(c[0]));
      [L, W, H] = [Math.max(...u) * 2 + 0.24, 1.72, d.cab[4]];
      if (tipo === 'school') {
        // faixa de transporte escolar
        M.pincel('liso', [40, 40, 46]);
        for (const k of [1, -1]) {
          const q = [
            [-2.06, 0.86, k * 0.853],
            [1.84, 0.86, k * 0.853],
            [1.84, 1.02, k * 0.83],
            [-2.06, 1.02, k * 0.83],
          ];
          M.face(k > 0 ? q : q.reverse());
        }
      }
    }
    const su = comp / L,
      sv = larg / W,
      sh = alt / H;
    for (let k = 0; k < M.n; k++) {
      const u = M.pos[k * 3] * su,
        h = M.pos[k * 3 + 1] * sh,
        v = M.pos[k * 3 + 2] * sv,
        nu = M.nor[k * 4],
        nv = M.nor[k * 4 + 2];
      M.pos[k * 3] = -v;
      M.pos[k * 3 + 1] = h;
      M.pos[k * 3 + 2] = u;
      M.nor[k * 4] = -nv;
      M.nor[k * 4 + 2] = nu;
    }
    return M;
  }
  /** Ônibus e micro-ônibus: caixa com janelas corridas, portas à direita e letreiro. */
  function onibus(L, W, H, quebrado) {
    const M = new Massa(1600),
      f = L / 2,
      w = W / 2,
      b0 = 0.36,
      cinta = H * 0.42,
      jan = H * 0.76,
      B = [255, 255, 255];
    const lado = (k, u0, u1, h0, h1, fora = 0, op) => {
      const q = [
        [u0, h0, k * (w + fora)],
        [u1, h0, k * (w + fora)],
        [u1, h1, k * (w + fora)],
        [u0, h1, k * (w + fora)],
      ];
      M.face(k > 0 ? q : q.reverse(), op);
    };
    const ponta = (s, v0, v1, h0, h1, fora = 0, recuo = 0) => {
      const u = s * (f + fora),
        q = [
          [u, h0, v1],
          [u, h0, v0],
          [u - s * recuo, h1, v0],
          [u - s * recuo, h1, v1],
        ];
      M.face(s > 0 ? q : q.reverse());
    };
    M.pincel('liso', B, TIPO.lataria);
    for (const k of [1, -1]) {
      lado(k, -f, f, b0, H - 0.12, 0, { ao: [0.7, 0.7, 1, 1] });
      const q = [
        [-f, H - 0.12, k * w],
        [f, H - 0.12, k * w],
        [f, H, k * (w - 0.14)],
        [-f, H, k * (w - 0.14)],
      ];
      M.face(k > 0 ? q : q.reverse());
    }
    ponta(1, -w, w, b0, H - 0.12);
    ponta(-1, -w, w, b0, H - 0.12);
    ponta(1, -w + 0.14, w - 0.14, H - 0.12, H, 0, 0.1);
    ponta(-1, -w + 0.14, w - 0.14, H - 0.12, H, 0, 0.1);
    M.face([
      [-f + 0.1, H, w - 0.14],
      [f - 0.1, H, w - 0.14],
      [f - 0.1, H, -w + 0.14],
      [-f + 0.1, H, -w + 0.14],
    ]);
    // faixas de pintura
    M.pincel('liso', [72, 128, 96]);
    for (const k of [1, -1]) {
      lado(k, -f, f, cinta - 0.34, cinta - 0.1, 0.008);
      M.tinta = [210, 164, 72];
      lado(k, -f, f, cinta - 0.42, cinta - 0.36, 0.009);
      M.tinta = [72, 128, 96];
    }
    // janelas corridas; as portas ficam do lado direito
    const passo = 1.18,
      n = Math.floor((L - 1) / passo),
      ini = -((n * passo) / 2),
      portas = L > 8 ? [n - 1, Math.floor(n / 2)] : [n - 1];
    for (const k of [1, -1])
      for (let j = 0; j < n; j++) {
        const a = ini + j * passo + 0.06,
          c = a + passo - 0.12,
          ehPorta = k > 0 && portas.includes(j);
        M.pincel('liso', [44, 46, 52]);
        lado(k, a - 0.05, c + 0.05, ehPorta ? b0 + 0.06 : cinta, jan + 0.05, 0.012);
        M.pincel('liso', rgb('#44626e'), TIPO.vidro);
        M.semente = (j * 37 + (k > 0 ? 11 : 90)) & 255;
        const v0 = ehPorta ? b0 + 0.2 : cinta + 0.05,
          pecas = ehPorta
            ? [
                [a + 0.02, (a + c) / 2 - 0.03],
                [(a + c) / 2 + 0.03, c - 0.02],
              ]
            : [[a, c]];
        for (const [x0, x1] of pecas)
          lado(k, x0, x1, v0, jan, 0.018, {
            uv: [
              [0, 0],
              [x1 - x0, 0],
              [x1 - x0, jan - v0],
              [0, jan - v0],
            ],
          });
        M.semente = 0;
      }
    // para-brisa, vigia, letreiro do destino
    M.pincel('liso', rgb('#44626e'), TIPO.vidro);
    M.semente = quebrado ? 11 : 200;
    ponta(1, -w + 0.12, w - 0.12, cinta - 0.12, jan + 0.02, 0.014);
    M.semente = 77;
    ponta(-1, -w + 0.35, w - 0.35, cinta + 0.1, jan, 0.014);
    M.semente = 0;
    M.pincel('liso', [34, 34, 40]);
    ponta(1, -w + 0.2, w - 0.2, jan + 0.08, H - 0.16, 0.016);
    ponta(1, -0.03, 0.03, cinta - 0.12, jan + 0.02, 0.02);
    M.pincel('liso', [236, 172, 70]);
    for (let j = 0; j < 7; j++) {
      const v = -0.62 + j * 0.2;
      if (j !== 3) ponta(1, v, v + 0.11, jan + 0.16, H - 0.26, 0.022);
    }
    // faróis, lanternas, para-choques e placas
    for (const k of [-1, 1]) {
      M.pincel('liso', [232, 226, 200], TIPO.farol);
      ponta(
        1,
        Math.min(k * 0.55, k * 0.9) * (w / 1.1),
        Math.max(k * 0.55, k * 0.9) * (w / 1.1),
        0.62,
        0.82,
        0.016,
      );
      M.pincel('liso', [170, 44, 38], TIPO.freio);
      ponta(
        -1,
        Math.min(k * 0.68, k * 0.92) * (w / 1.1),
        Math.max(k * 0.68, k * 0.92) * (w / 1.1),
        0.66,
        1.0,
        0.016,
      );
    }
    M.pincel('liso', [84, 86, 92]);
    M.caixa(f + 0.02, 0, 0.32, 0.54, 1, 0, 0.1, w * 0.98);
    M.caixa(-f - 0.02, 0, 0.32, 0.54, 1, 0, 0.1, w * 0.98);
    // teto: respiros e caixa do ar
    M.pincel('concreto', [214, 214, 206]);
    M.caixa(-L * 0.12, 0, H, H + 0.16, 1, 0, L * 0.14, w * 0.55, { afina: 0.9 });
    for (const u of [L * 0.2, L * 0.34]) M.caixa(u, 0, H, H + 0.08, 1, 0, 0.28, 0.28);
    // retrovisores e rodas
    M.pincel('liso', [40, 40, 46]);
    for (const k of [-1, 1]) M.caixa(f - 0.05, k * (w + 0.12), cinta + 0.2, cinta + 0.62, 1, 0, 0.05, 0.09);
    const R = 0.46;
    for (const u of [-f + L * 0.23, f - L * 0.23])
      for (const k of [-1, 1]) {
        M.pincel('liso', [30, 30, 36]);
        for (let i = 0; i < 6; i++) {
          const a0 = (i / 6) * Math.PI,
            a1 = ((i + 1) / 6) * Math.PI,
            A = R * 1.24,
            q = [
              [u, 0.36, k * (w + 0.014)],
              [u + Math.cos(a0) * A, 0.36 + Math.sin(a0) * A, k * (w + 0.014)],
              [u + Math.cos(a1) * A, 0.36 + Math.sin(a1) * A, k * (w + 0.014)],
            ];
          M.face(k > 0 ? q : q.reverse());
        }
        M.pincel('liso', [38, 38, 46]);
        M.tubo([u, R, k * (w - 0.3)], [u, R, k * (w + 0.03)], R, R, 12);
        M.pincel('rodas', [255, 255, 255]);
        const c = w + 0.034,
          q = [
            [u - R, 0, k * c],
            [u + R, 0, k * c],
            [u + R, R * 2, k * c],
            [u - R, R * 2, k * c],
          ],
          uv = [
            [0, 0],
            [1.6, 0],
            [1.6, 1.6],
            [0, 1.6],
          ];
        M.face(k > 0 ? q : q.reverse(), { uv: k > 0 ? uv : uv.reverse() });
      }
    return M;
  }

  // ============================================================================
  // PORTA E INTERIOR
  // ============================================================================
  /**
   * Peças da porta, no mesmo encaixe das do arte.js: x acompanha a parede, z aponta para a
   * rua e a dobradiça fica em x = 0. A folha entra no vão da parede.
   */
  function porta(parte) {
    const M = new Massa(260),
      madeira = (k = 1) => M.pincel('madeira', [255 * k, 236 * k, 214 * k], TIPO.porta);
    if (parte === 'marco' || parte === 'acesa') {
      // só a soleira âmbar: o batente e o vão já fazem parte da casa
      M.pincel('concreto', [240, 186, 92]);
      M.caixa(0, 0.28, -0.04, 0.055, 1, 0, 0.6, 0.26);
    } else if (parte === 'cacos') {
      madeira();
      M.caixa(-0.42, -0.1, 0, 1.5, 1, 0, 0.08, 0.03);
      for (const [x, z, g] of [
        [-0.2, 0.7, 0.3],
        [0.3, 1.1, -0.7],
        [0.05, 1.25, 1.3],
      ])
        M.caixa(x, z, 0.02, 0.07, Math.cos(g), Math.sin(g), 0.5, 0.12);
    } else {
      const z = -0.24;
      madeira();
      M.caixa(0.5, z, 0.02, 2.08, 1, 0, 0.485, 0.03);
      madeira(0.78);
      for (const s of [-1, 1])
        for (const [x, y, h] of [
          [0.28, 0.2, 0.72],
          [0.72, 0.2, 0.72],
          [0.28, 1.12, 0.78],
          [0.72, 1.12, 0.78],
        ])
          M.caixa(x, z + s * 0.033, y, y + h, 1, 0, 0.16, 0.006);
      M.pincel('liso', [240, 214, 140]);
      for (const s of [-1, 1]) M.caixa(0.88, z + s * 0.06, 0.98, 1.08, 1, 0, 0.045, 0.03);
      if (parte === 'trancada')
        for (const s of [-1, 1]) {
          M.pincel('liso', [255, 205, 96]);
          M.caixa(0.85, z + s * 0.06, 1.14, 1.32, 1, 0, 0.09, 0.03);
          M.pincel('liso', [160, 164, 160]);
          M.caixa(0.85, z + s * 0.05, 1.32, 1.42, 1, 0, 0.055, 0.015);
        }
    }
    return M;
  }
  /** Interior da casa: as mesmas faces do cidade.js, com os acabamentos do cenário. */
  function comodo(faces) {
    const M = new Massa(faces.length * 4 + 64);
    // as tábuas e os ladrilhos seguem a parede mais comprida
    let maior = 0,
      c = 1,
      s = 0;
    for (const [[a, b]] of faces) {
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (L > maior && Math.abs(a[2] - b[2]) < 0.01) {
        maior = L;
        c = (b[0] - a[0]) / L;
        s = (b[1] - a[1]) / L;
      }
    }
    for (const [pts, cor, mat = 1] of faces) {
      const [r, g, b] = cor.map((v) => v * 255),
        m = Math.max(r, g, b),
        sat = (m - Math.min(r, g, b)) / (m || 1),
        marrom = r > g && g > b && sat > 0.27 && m < 210,
        P = pts.map(([x, y, z]) => [x, z, y]),
        L = Math.hypot(P[1][0] - P[0][0], P[1][1] - P[0][1], P[1][2] - P[0][2]),
        alturas = P.map((v) => v[1]),
        // paredes: sobem do chão até 1,12 m (cidade.js)
        muro = mat === 1 && Math.min(...alturas) <= 0.1 && Math.abs(Math.max(...alturas) - 1.12) < 0.01;
      const claro = (k) => [Math.min(255, r * k), Math.min(255, g * k), Math.min(255, b * k)];
      if (mat === 6) M.pincel(sat > 0.3 && r > g * 1.3 ? 'liso' : 'ladrilho', claro(1.3), TIPO.piso);
      else if (mat === 2) M.pincel('madeira', claro(1.12), 0);
      else if (mat === 3) M.pincel('liso', claro(1), 0);
      else if (muro) M.pincel('reboco', claro(1.3), 0);
      else if (marrom) M.pincel('madeira', claro(1.3), 0);
      else if (L > 1.4 && mat === 1) M.pincel('reboco', claro(1.25), 0);
      else M.pincel('liso', claro(1.22), 0);
      M.semente = 0;
      const deitada = Math.max(...alturas) - Math.min(...alturas) < 0.001,
        uv = deitada ? P.map(([x, , z]) => [x * c + z * s, z * c - x * s]) : undefined;
      if (P.length <= 4) M.face(P, { uv });
      else for (let i = 1; i < P.length - 1; i++) M.face([P[0], P[i], P[i + 1]]);
    }
    return M;
  }

  // ============================================================================
  // ENTULHO DE CALÇADA (baixo e fosco, para não ser confundido com item de pegar)
  // ============================================================================
  function entulho(M, F, x, z, a, r) {
    const c = Math.cos(a),
      s = Math.sin(a),
      y = CHAO,
      k = r();
    if (k < 0.28) {
      // sacos de lixo
      for (let i = 0; i < 2 + r() * 3; i++) {
        const px = x + (r() - 0.5) * 0.9,
          pz = z + (r() - 0.5) * 0.6,
          t = 0.2 + r() * 0.12;
        M.pincel('liso', r() < 0.7 ? [46, 48, 58] : [84, 96, 120]);
        M.tubo([px, y, pz], [px, y + t * 0.7, pz], t * 0.8, t, 7);
        M.tubo([px, y + t * 0.7, pz], [px, y + t * 1.5, pz], t, t * 0.2, 7, true);
      }
    } else if (k < 0.5) {
      // tijolos e reboco caído
      M.pincel('tijolo', [255, 255, 255]);
      for (let i = 0; i < 6; i++) {
        const g = r() * 6.28;
        M.caixa(
          x + (r() - 0.5) * 1.1,
          z + (r() - 0.5) * 0.8,
          y,
          y + 0.1 + r() * 0.08,
          Math.cos(g),
          Math.sin(g),
          0.13,
          0.08,
        );
      }
      M.pincel('concreto', [205, 198, 186]);
      for (let i = 0; i < 4; i++) {
        const g = r() * 6.28;
        M.caixa(
          x + (r() - 0.5) * 1.3,
          z + (r() - 0.5) * 0.9,
          y,
          y + 0.06 + r() * 0.12,
          Math.cos(g),
          Math.sin(g),
          0.1 + r() * 0.14,
          0.08,
          { afina: 0.7 },
        );
      }
    } else if (k < 0.66) {
      // pneus
      for (let i = 0; i < 1 + r() * 2; i++) {
        M.pincel('liso', [40, 40, 48]);
        const h = y + i * 0.18;
        M.tubo([x, h, z], [x, h + 0.17, z], 0.32, 0.32, 10);
        M.face(
          [0, 1, 2, 3].map((n) => [x + Math.cos(-n * 1.57) * 0.3, h + 0.172, z + Math.sin(-n * 1.57) * 0.3]),
          { ao: 0.6 },
        );
      }
    } else if (k < 0.82) {
      // tábuas soltas e uma caixa de feira quebrada
      M.pincel('madeira', [215, 190, 165]);
      for (let i = 0; i < 3; i++) {
        const g = a + (r() - 0.5);
        M.caixa(
          x + (r() - 0.5) * 0.5,
          z + (r() - 0.5) * 0.5,
          y + i * 0.03,
          y + 0.04 + i * 0.03,
          Math.cos(g),
          Math.sin(g),
          0.6 + r() * 0.3,
          0.09,
        );
      }
      M.caixa(x + c * 0.6, z + s * 0.6, y, y + 0.3, c, s, 0.26, 0.19, { semTampa: true });
    } else {
      // vaso quebrado virou canteiro
      M.pincel('telha', rgb('#c06a45'));
      M.tubo([x, y, z], [x, y + 0.34, z], 0.17, 0.25, 8);
      F.copa(x, y + 0.5, z, 0.34, 8, r, 'samambaia', 'mato', {});
    }
  }

  return {
    TIPO,
    CHAO,
    CELAS,
    NEGOCIOS,
    Massa,
    Folhagem,
    casa,
    arvore,
    poste,
    posteCaido,
    alagado,
    trilhos,
    fiacao,
    lampadaDe,
    ladoDaRua,
    veiculo,
    porta,
    comodo,
    entulho,
    degrauIgreja,
    rgb,
    viva,
    ripa,
  };
})();

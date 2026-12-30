// Xavier em 3D que vira sprite na hora (página teste-xavier.html).
//
// 1. MODELO   o corpo é feito de peças arredondadas, medidas em pixels da folha original
//             (sprites/originais/xavier-folha.png). x = lado, y = frente, z = altura.
// 2. POSE     13 ossos; a pose sai de poucas contas (parado, andando, correndo).
// 3. DESENHO  o boneco é desenhado bem pequeno, 3 vezes maior que o sprite, e a segunda etapa junta
//             cada 3 x 3 pontos num pixel, troca pela cor mais próxima da paleta e faz o contorno.
const Xavier360 = (() => {
  'use strict';

  // ====================================================================== paleta (tons da folha)
  const TONS = {
    cabelo: ['#070606', '#100f0f', '#191717', '#242121', '#322d2c'],
    jaqueta: ['#0c0e10', '#151a1d', '#1f272b', '#2a353b', '#384850', '#4b5c64'],
    camisa: ['#0f1114', '#181c20', '#22282d', '#2d353b', '#394249'],
    calca: ['#0d0c0d', '#171617', '#222022', '#2d2b2d', '#3a3739', '#4c4849'],
    pele: ['#3c1e14', '#6a3a28', '#98583f', '#bd7757', '#d99272', '#ebac8c'],
    luva: ['#090909', '#131314', '#1e1e20', '#2a2b2d', '#3a3b3e'],
    bota: ['#0c0b0b', '#1b1a1a', '#2d2b2b', '#443f3e', '#605856', '#857a75'],
    mochila: ['#17110f', '#29201c', '#3c302a', '#513f35', '#67544a', '#7f6b5e'],
    ferrugem: ['#33211a', '#4a3126', '#614031', '#7d5540'],
    olhos: ['#14181d', '#4c5f6e', '#c9c4b8'],
    metal: ['#8d8069', '#b9a57e'],
  };
  const NOMES = Object.keys(TONS);
  const CORES = NOMES.flatMap((n) => TONS[n]);
  const INICIO = Object.fromEntries(NOMES.map((n) => [n, CORES.indexOf(TONS[n][0])]));
  const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);

  // ====================================================================== modelo
  const MAT = {
    cabelo: 0,
    tronco: 1,
    manga: 2,
    rosto: 3,
    pele: 4,
    luva: 5,
    calca: 6,
    bota: 7,
    mochila: 8,
    alca: 9,
    capuz: 10,
  };
  const OSSO = {
    quadril: 0,
    tronco: 1,
    cabeca: 2,
    bracoE: 3,
    maoE: 4,
    bracoD: 5,
    maoD: 6,
    coxaE: 7,
    canelaE: 8,
    peE: 9,
    coxaD: 10,
    canelaD: 11,
    peD: 12,
  };

  function modelo() {
    const v = [],
      idx = [];
    /** Peça a partir de uma função (volta, subida) -> ponto. As duas vão de 0 a 1. */
    function peca(osso, mat, nu, nv, f) {
      const base = v.length / 8,
        p = [];
      for (let j = 0; j <= nv; j++) for (let i = 0; i < nu; i++) p.push(f(i / nu, j / nv));
      const n = p.map(() => [0, 0, 0]),
        tri = [];
      for (let j = 0; j < nv; j++)
        for (let i = 0; i < nu; i++) {
          const a = j * nu + i,
            b = j * nu + ((i + 1) % nu);
          tri.push([a, b, b + nu], [a, b + nu, a + nu]);
        }
      const meio = [0, 1, 2].map((k) => p.reduce((s, q) => s + q[k], 0) / p.length);
      let fora = 0;
      for (const [a, b, c] of tri) {
        const u = p[b].map((x, k) => x - p[a][k]),
          w = p[c].map((x, k) => x - p[a][k]),
          x = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
        for (const q of [a, b, c]) for (let k = 0; k < 3; k++) n[q][k] += x[k];
        for (let k = 0; k < 3; k++) fora += x[k] * (p[a][k] - meio[k]);
      }
      // nas pontas os pontos coincidem: todos ficam com a mesma direção
      for (const j of [0, nv]) {
        const s = [0, 0, 0];
        for (let i = 0; i < nu; i++) for (let k = 0; k < 3; k++) s[k] += n[j * nu + i][k];
        for (let i = 0; i < nu; i++) n[j * nu + i] = s;
      }
      const lado = fora < 0 ? -1 : 1;
      p.forEach((q, i) => {
        const t = (Math.hypot(...n[i]) || 1) * lado;
        v.push(...q, n[i][0] / t, n[i][1] / t, n[i][2] / t, osso, mat);
      });
      for (const t of tri) idx.push(...t.map((q) => q + base));
    }
    const pot = (x, e) => Math.sign(x) * Math.abs(x) ** e;
    /** Bola achatada. quad: 1 = redonda, menor = mais quadrada. */
    function bola(osso, mat, [cx, cy, cz], [rx, ry, rz], quad = 1, mexe = null) {
      peca(osso, mat, 28, 18, (u, w) => {
        const a = u * Math.PI * 2,
          b = (w - 0.5) * Math.PI,
          c = pot(Math.cos(b), quad);
        const d = [pot(Math.cos(a), quad) * c, pot(Math.sin(a), quad) * c, pot(Math.sin(b), quad)];
        const k = mexe ? mexe(d) : 1;
        return [cx + d[0] * rx * k, cy + d[1] * ry * k, cz + d[2] * rz * k];
      });
    }
    /** Tubo por anéis [x, y, z, largura, fundo], com as pontas arredondadas. deitado: segue o y. */
    function tubo(osso, mat, aneis, quad = 0.85, ponta = 0.5, deitado = false) {
      const fim = (r, s) =>
        [0.35, 0.7, 0.92].map((t) => {
          const k = Math.sqrt(1 - t * t),
            c = [r[0], r[1], r[2], r[3] * k, r[4] * k];
          c[deitado ? 1 : 2] += s * t * Math.min(r[3], r[4]) * ponta;
          return c;
        });
      const a = aneis[0],
        b = aneis[aneis.length - 1],
        eixo = deitado ? 1 : 2,
        s = Math.sign(b[eixo] - a[eixo]);
      const zero = (l) => [...l[2].slice(0, 3), 0.01, 0.01];
      const ini = fim(a, -s),
        f = fim(b, s),
        todos = [zero(ini), ...ini.reverse(), ...aneis, ...f, zero(f)];
      peca(osso, mat, 24, todos.length - 1, (u, w) => {
        const r = todos[Math.round(w * (todos.length - 1))],
          c = pot(Math.cos(u * Math.PI * 2), quad),
          d = pot(Math.sin(u * Math.PI * 2), quad);
        return deitado ? [r[0] + c * r[3], r[1], r[2] + d * r[4]] : [r[0] + c * r[3], r[1] + d * r[4], r[2]];
      });
    }

    // cabeça: rosto, orelhas, nariz e o cabelo black power
    tubo(
      OSSO.cabeca,
      MAT.rosto,
      [
        [0, 2.2, 53.6, 3.9, 4.2],
        [0, 1.6, 55.4, 5.4, 5.7],
        [0, 1, 58.5, 6.5, 6.8],
        [0, 0.8, 62, 6.9, 7.2],
        [0, 0.4, 66, 6.2, 6.4],
      ],
      0.88,
      0.35,
    );
    for (const s of [-1, 1]) bola(OSSO.cabeca, MAT.pele, [s * 6.9, -0.2, 59.6], [1.1, 1.7, 2.3]);
    bola(OSSO.cabeca, MAT.rosto, [0, 7.6, 58.5], [1.1, 1.3, 1.5]);
    const cachos = (d) =>
      1 +
      0.028 * Math.sin(d[0] * 13 + d[2] * 5) +
      0.028 * Math.sin(d[1] * 14 - d[2] * 9 + 2) +
      0.02 * Math.sin(d[2] * 21 + d[0] * 9);
    bola(OSSO.cabeca, MAT.cabelo, [0, -0.9, 69.8], [11.2, 10.7, 8], 0.9, cachos);
    bola(OSSO.cabeca, MAT.cabelo, [0, -3.8, 63], [8.4, 6.2, 8], 0.95, cachos);
    tubo(
      OSSO.cabeca,
      MAT.pele,
      [
        [0, 0, 49, 3.8, 3.8],
        [0, 0.6, 55, 3.8, 3.8],
      ],
      1,
    );

    // tronco: jaqueta aberta com camisa, capuz caído atrás, alças e mochila
    tubo(
      OSSO.tronco,
      MAT.tronco,
      [
        [0, 0, 29, 9.3, 6.5],
        [0, 0, 32, 9.7, 6.9],
        [0, 0, 38, 9.9, 7],
        [0, 0, 44, 10.8, 7.2],
        [0, 0, 49, 10.9, 6.8],
        [0, 0, 52, 8.6, 5.8],
        [0, 0, 54, 6, 5],
      ],
      0.8,
      0.25,
    );
    peca(OSSO.tronco, MAT.capuz, 30, 12, (u, w) => {
      const a = u * Math.PI * 2,
        b = w * Math.PI * 2,
        tras = 0.5 - 0.5 * Math.sin(a), // 0 na frente, 1 atrás
        r = 1.9 + tras * 1.5;
      return [
        Math.cos(a) * (6.3 + Math.cos(b) * r),
        Math.sin(a) * (5.9 + Math.cos(b) * r) - 0.1,
        49.6 + tras * 4.4 + Math.sin(b) * r,
      ];
    });
    bola(OSSO.tronco, MAT.mochila, [0, -11, 42.4], [7.6, 5.2, 10.6], 0.62);
    bola(OSSO.tronco, MAT.mochila, [0, -15.6, 37.4], [5.7, 2, 5], 0.6);
    for (const s of [-1, 1]) {
      bola(OSSO.tronco, MAT.mochila, [s * 7.8, -11, 37], [1.5, 3, 4.2], 0.7);
      // alça: sai de trás, passa no ombro e desce pela frente
      const linha = [
        [-6.6, 50],
        [-4.5, 53.2],
        [-1, 54],
        [3, 53],
        [6.3, 49.8],
        [7.7, 45],
        [7.6, 39.5],
      ];
      peca(OSSO.tronco, MAT.alca, 10, linha.length + 1, (u, w) => {
        const i = Math.round(w * (linha.length + 1)) - 1,
          q = linha[Math.max(0, Math.min(linha.length - 1, i))],
          k = i < 0 || i >= linha.length ? 0.01 : 1,
          a = u * Math.PI * 2;
        return [s * 7 + Math.cos(a) * 1.6 * k, q[0] + Math.sin(a) * 0.7 * k, q[1] + Math.sin(a) * 0.7 * k];
      });
    }

    for (const [s, br, ma, co, ca, pe] of [
      [-1, OSSO.bracoE, OSSO.maoE, OSSO.coxaE, OSSO.canelaE, OSSO.peE],
      [1, OSSO.bracoD, OSSO.maoD, OSSO.coxaD, OSSO.canelaD, OSSO.peD],
    ]) {
      const b = s * 12;
      tubo(
        br,
        MAT.manga,
        [
          [b - s * 0.8, 0, 50, 4.5, 5],
          [b, 0, 46, 4.6, 5],
          [b + s * 0.3, 0, 40, 4.2, 4.6],
        ],
        0.95,
        0.8,
      );
      tubo(
        ma,
        MAT.manga,
        [
          [b + s * 0.3, 0, 40.5, 4.2, 4.5],
          [b + s * 0.3, 0.2, 36, 4.2, 4.4],
          [b + s * 0.3, 0.3, 33.4, 4.4, 4.6],
        ],
        0.95,
        0.4,
      );
      tubo(
        ma,
        MAT.pele,
        [
          [b + s * 0.3, 0.3, 34, 2.8, 3],
          [b + s * 0.3, 0.4, 30, 2.7, 3],
        ],
        1,
        0.3,
      );
      tubo(
        ma,
        MAT.luva,
        [
          [b + s * 0.3, 0.5, 30.4, 3, 3.3],
          [b + s * 0.2, 0.8, 27.4, 3, 3.9],
          [b, 1.2, 24.6, 2.5, 3.5],
        ],
        0.85,
        0.6,
      );
      bola(ma, MAT.luva, [b - s * 2.3, 3, 27.4], [1.3, 1.6, 2.2]);
      const p = s * 4.9;
      tubo(
        co,
        MAT.calca,
        [
          [p, 0, 31, 4.9, 6],
          [p, 0, 26, 5, 5.7],
          [p, 0.1, 20, 4.6, 5],
          [p, 0.2, 17, 4.4, 4.8],
        ],
        0.88,
        0.5,
      );
      tubo(
        ca,
        MAT.calca,
        [
          [p, 0.2, 17.4, 4.4, 4.8],
          [p, -0.1, 12, 4.4, 4.7],
          [p, -0.2, 7.5, 4.3, 4.6],
          [p, -0.2, 5, 4.5, 4.7],
        ],
        0.88,
        0.3,
      );
      tubo(
        pe,
        MAT.bota,
        [
          [p, -0.4, 7.5, 3.5, 3.7],
          [p, -0.3, 4, 3.7, 4],
        ],
        0.9,
        0.2,
      );
      tubo(
        pe,
        MAT.bota,
        [
          [p, -3.4, 2.5, 3.6, 2.5],
          [p, 0, 2.7, 3.7, 2.7],
          [p, 4, 2.4, 4, 2.4],
          [p, 7, 2.1, 3.7, 2.1],
        ],
        0.72,
        0.6,
        true,
      );
    }
    return { v: new Float32Array(v), idx: new Uint16Array(idx) };
  }

  // ====================================================================== pose
  // matriz 3 x 4 em linhas: [a b c x | d e f y | g h i z]
  const vezes = (a, b) => {
    const r = new Array(12);
    for (let i = 0; i < 3; i++)
      for (let j = 0; j < 4; j++)
        r[i * 4 + j] =
          a[i * 4] * b[j] + a[i * 4 + 1] * b[4 + j] + a[i * 4 + 2] * b[8 + j] + (j === 3 ? a[i * 4 + 3] : 0);
    return r;
  };
  /** Gira em volta de um ponto: x = para a frente, y = para o lado, z = torção. */
  function giro([px, py, pz], x = 0, y = 0, z = 0) {
    const [cx, sx, cy, sy, cz, sz] = [
      Math.cos(x),
      Math.sin(x),
      Math.cos(y),
      Math.sin(y),
      Math.cos(z),
      Math.sin(z),
    ];
    const m = vezes(
      vezes([cz, -sz, 0, 0, sz, cz, 0, 0, 0, 0, 1, 0], [cy, 0, sy, 0, 0, 1, 0, 0, -sy, 0, cy, 0]),
      [1, 0, 0, 0, 0, cx, -sx, 0, 0, sx, cx, 0],
    );
    for (let i = 0; i < 3; i++)
      m[i * 4 + 3] = [px, py, pz][i] - (m[i * 4] * px + m[i * 4 + 1] * py + m[i * 4 + 2] * pz);
    return m;
  }
  const MODOS = {
    parado: { ciclo: 3.2, quadros: 8, passo: 0 },
    andando: { ciclo: 1.0, quadros: 12, passo: 50 },
    correndo: { ciclo: 0.62, quadros: 10, passo: 92 },
  };

  // Medidas do esqueleto: onde ficam as juntas. O xavier-sprites.js usa as dele, mais baixas.
  const CORPO = {
    quadril: [4.9, 31],
    joelho: [0.2, 17.2],
    pe: [-0.2, 5],
    sola: [-4.5, 8],
    ombro: [11.6, 50],
    cotovelo: [12.3, 40],
    pescoco: 53,
    pulo: 2.6,
    sopro: 0.35,
  };

  /** Ossos na fase f (0 a 1 = um ciclo de dois passos). */
  /** bracos (opcional): [giro do ombro, dobra do cotovelo] do esquerdo e do direito, no lugar do balanço. */
  function pose(modo, f, c = CORPO, bracos = null) {
    const w = f * Math.PI * 2,
      corre = modo === 'correndo',
      anda = modo === 'andando' || corre,
      m = new Array(13),
      [px, pz] = c.quadril;
    const sopro = anda ? 0 : Math.sin(w);
    const perna = (g) => {
      if (!anda) return [0, 0.04, 0.04];
      const sobe = Math.max(0, Math.cos(g + 0.45));
      const coxa = corre ? 0.18 + 0.78 * Math.sin(g) : 0.05 + 0.44 * Math.sin(g);
      const joelho = corre ? 0.3 + 1.4 * sobe ** 1.2 : 0.1 + 0.88 * sobe ** 1.3;
      return [coxa, joelho, -(coxa - joelho) * (corre ? 0.5 : 0.72)];
    };
    const balanco = anda ? Math.sin(w) : 0;
    m[0] = giro([0, 0, pz], 0, 0, balanco * (corre ? 0.14 : 0.08));
    m[1] = vezes(
      m[0],
      giro([0, 0, pz], corre ? -0.24 : anda ? -0.05 : 0, 0, -balanco * (corre ? 0.3 : 0.17)),
    );
    m[1][11] += sopro * c.sopro;
    m[2] = vezes(
      m[1],
      giro([0, 0, c.pescoco], corre ? 0.16 : 0.02 + sopro * 0.01, 0, balanco * (corre ? 0.16 : 0.09)),
    );
    [
      [-1, 3, 7, w],
      [1, 5, 10, w + Math.PI],
    ].forEach(([s, b, q, g]) => {
      const vai = anda ? -Math.sin(g) * (corre ? 0.85 : 0.42) : 0.03;
      const fixo = bracos && bracos[s < 0 ? 0 : 1];
      m[b] = vezes(
        m[1],
        giro(
          [s * c.ombro[0], 0, c.ombro[1]],
          fixo ? fixo[0] : vai + (corre ? -0.1 : 0.05),
          fixo ? s * (fixo[2] || 0) : -s * (0.1 + sopro * 0.01),
        ),
      );
      m[b + 1] = vezes(
        m[b],
        giro(
          [s * c.cotovelo[0], 0, c.cotovelo[1]],
          fixo ? fixo[1] : corre ? 1.5 : anda ? 0.38 + vai * 0.35 : 0.2,
        ),
      );
      const [coxa, joelho, pe] = perna(g);
      m[q] = vezes(m[0], giro([s * px, 0, pz], coxa, anda ? 0 : -s * 0.05));
      m[q + 1] = vezes(m[q], giro([s * px, ...c.joelho], -joelho));
      m[q + 2] = c.pe ? vezes(m[q + 1], giro([s * px, ...c.pe], pe, anda ? 0 : s * 0.05)) : m[q + 1].slice();
    });
    // o pé mais baixo encosta no chão; correndo há um instante no ar
    let baixo = 99;
    for (const [q, s] of [
      [9, -1],
      [12, 1],
    ])
      for (const y of c.sola) baixo = Math.min(baixo, m[q][8] * s * px + m[q][9] * y + m[q][11]);
    const sobe = -baixo + (corre ? c.pulo * Math.max(0, Math.cos(2 * w + 0.6)) : 0);
    for (const q of m) q[11] += sobe;
    return m;
  }

  // ====================================================================== desenho
  const VS = `#version 300 es
  layout(location=0) in vec3 p; layout(location=1) in vec3 n; layout(location=2) in vec2 om;
  uniform vec4 ossos[39]; uniform vec3 dir, cima, olho, alvo; uniform vec2 esc;
  out vec3 vp, vn, vl; out float prof; flat out int mat, osso;
  void main() {
    int b = int(om.x + .5) * 3; osso = int(om.x + .5); mat = int(om.y + .5);
    vec4 q = vec4(p, 1.);
    vec3 w = vec3(dot(ossos[b], q), dot(ossos[b+1], q), dot(ossos[b+2], q)) - alvo;
    vn = vec3(dot(ossos[b].xyz, n), dot(ossos[b+1].xyz, n), dot(ossos[b+2].xyz, n));
    vp = p; vl = n; prof = dot(w, olho);
    gl_Position = vec4(dot(w, dir) * esc.x, dot(w, cima) * esc.y, -prof / 90., 1.);
  }`;
  const FS = `#version 300 es
  precision highp float; precision highp int;
  in vec3 vp, vn, vl; in float prof; flat in int mat, osso;
  uniform vec3 dir, cima, olho, cores[${CORES.length}];
  layout(location=0) out vec4 cor; layout(location=1) out vec4 info;
  float h(vec3 c) { c = fract(c * .1031 + .37); c += dot(c, c.yzx + 33.33); return fract((c.x + c.y) * c.z); }
  float grao(vec3 p) { return h(floor(p) + 90.); }
  float manchas(vec3 p) { vec3 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); i += 60.;
    return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x),mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x),f.y),
      mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x),mix(h(i+vec3(0,1,1)),h(i+vec3(1,1,1)),f.x),f.y),f.z); }
  ${NOMES.map((n) => `const ivec2 ${n} = ivec2(${INICIO[n]}, ${TONS[n].length});`).join('\n  ')}
  void main() {
    vec3 n = normalize(vn), p = vp;
    float ax = abs(p.x), g = grao(p * .95), m = manchas(p * .42), s = manchas(p * .62 + 7.);
    // luz de cima, um pouco à esquerda de quem olha, como na folha; e a luz do céu
    float l = dot(n, normalize(-dir * .5 + cima * .62 + olho * .75)) * .5 + .5;
    l = smoothstep(.12, 1.08, l) * .76 + .02 + n.z * .08;
    ivec2 t = jaqueta; float v = l, sujo = 2.;
    if (mat == ${MAT.cabelo}) {
      t = cabelo; v = l * .72 + (grao(p * .8) - .5) * .5;
    } else if (mat == ${MAT.tronco}) {
      v += (g - .5) * .24 + (m - .5) * .42 - .04; sujo = .74;
      if (p.y > 0. && ax < 2.9 + max(p.z - 46., 0.) * .25) {        // camisa pela abertura
        t = camisa; v -= .1; sujo = 2.;
        if (p.z < 31.6) { t = mochila; v = .3; if (ax < 1.2) { t = metal; v = .1; } } // cinto
      } else if (p.y > 0. && ax < 4.4) { v -= .42; if (g > .78) v += .4; } // zíper
      else if (p.z < 31.2) v -= .24;                          // barra
      else if (p.y > 0. && ax > 5.4 && ax < 9. && abs(p.z - 36.5) < .6) v -= .3; // bolso
    } else if (mat == ${MAT.manga}) {
      v += (g - .5) * .24 + (m - .5) * .46; sujo = .7;
      if (p.z < 34.4 && p.z > 33.) v -= .25;                  // dobra da manga
      if (abs(p.z - 39.6 - sin(p.y) * .6) < .6) v -= .16;
    } else if (mat == ${MAT.capuz}) {
      v += (g - .5) * .14 + (m - .5) * .25; sujo = .8;
      if (p.y > 0. && ax < 3.6) discard;                      // aberto na frente
      if (length(p.xy) < 5.6) v -= .3;
    } else if (mat == ${MAT.rosto}) {
      t = pele; v = l * .92 + .16 + (g - .5) * .05;
      if (vl.y > .15 && p.y > 1.) {
        if (ax > 1.4 && ax < 5.1 && abs(p.z - 62.1 + ax * .1) < .75) { t = cabelo; v = .5; }            // sobrancelha
        else if (ax > 1.5 && ax < 4.7 && abs(p.z - 60.2) < .85) { t = olhos; v = (ax > 2.2 && ax < 3.9) ? .1 : .5; }
        else if (ax > 1.2 && ax < 5. && abs(p.z - 59.) < .4) v -= .2;                                    // olheira
        else if (ax < 2.5 && abs(p.z - 56.9) < .5) { v = .25; }                             // bigode
        else if (ax < 1.9 && abs(p.z - 55.8) < .5) { v = .45; }                                          // boca
        else if (p.z < 55.2 && ax < 3.) { v = .08; }                                                    // cavanhaque
      }
      if (p.z < 56.5 && ax > 3.6) v -= .1;
      if (p.z > 63.) v -= .25;                                // sombra do cabelo
    } else if (mat == ${MAT.pele}) {
      t = pele; v = l * .9 + .02 + (g - .5) * .06; if (p.z > 48. && p.z < 55.) v -= .28;
    } else if (mat == ${MAT.luva}) {
      t = luva; v += (g - .5) * .2; if (p.z > 29.6) v += .16;
      if (p.z < 25.) { t = pele; v = l * .85; if (abs(fract(p.y * .55) - .5) > .36) v -= .3; }           // dedos de fora
    } else if (mat == ${MAT.calca}) {
      t = calca; v = l * .95 + .04 + (g - .5) * .24 + (m - .5) * .55; sujo = .69;
      if (p.y > 2. && abs(p.z - 17.) < 3.) v += .12;          // joelho gasto
      if (abs(p.z - 8.6 - sin(p.x * 1.4) * .7) < .55 || abs(p.z - 13.2 + sin(p.x * 1.1) * .8) < .4) v -= .16;
      if (p.z < 5.6) v -= .12;
    } else if (mat == ${MAT.bota}) {
      t = bota; v = l * .82 + (g - .5) * .16;
      if (p.z < 1.1) v = l * .4;                              // sola
      else if (p.y > 5.) v += .12;
      else if (p.y > 1.4 && fract(p.y * .5) < .4 && abs(ax - 4.9) < 1.8) v += .3; // cadarço
    } else if (mat == ${MAT.mochila}) {
      t = mochila; v = l * .95 + (g - .5) * .24 + (m - .5) * .35; sujo = .76;
      if (abs(p.z - 46.4) < .6 || (p.y < -14. && abs(p.z - 40.8) < .55)) v -= .34;                       // tampa e bolso
      if (p.y < -13. && abs(ax - 4.) < .7 && p.z > 41.) { v -= .2; if (abs(p.z - 44.6) < .8) { t = metal; v = .3; } }
    } else { t = mochila; v = l * .72 + (g - .5) * .26; if (abs(p.z - 45.5) < .6) v -= .35; }
    if (s > sujo + .035) { t = ferrugem; v = l * .7 + (g - .5) * .5; }
    int i = clamp(int(floor(v * float(t.y))), 0, t.y - 1);
    cor = vec4(cores[t.x + i], 1.);
    float d = clamp(prof / 180. + .5, 0., 1.) * 255.;
    info = vec4(floor(d) / 255., fract(d), float(osso * 11 + mat + 1) / 255., 1.);
  }`;

  const VS2 = `#version 300 es
  void main() { gl_Position = vec4(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1., 0., 1.); }`;
  const FS2 = `#version 300 es
  precision highp float; precision highp int;
  uniform sampler2D cor, info; uniform ivec2 tam; uniform float porPixel, anda, contorno;
  uniform vec3 dir, cima, olho, alvo, cores[${CORES.length}]; uniform vec4 pes; uniform vec2 alturaPes;
  out vec4 saida;
  float h(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031 + .21); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  // x: pontos cobertos, y: profundidade do mais perto, z: peça dele
  vec3 le(ivec2 c, out vec3 media) {
    float n = 0., d = -999., q = 0.; media = vec3(0);
    if (c.x >= 0 && c.y >= 0 && c.x < tam.x && c.y < tam.y)
      for (int j = 0; j < 3; j++) for (int i = 0; i < 3; i++) {
        vec4 a = texelFetch(cor, c * 3 + ivec2(i, j), 0);
        if (a.a > .5) { vec4 b = texelFetch(info, c * 3 + ivec2(i, j), 0);
          float e = ((b.x * 255. + b.y) / 255. - .5) * 180.;
          n += 1.; media += a.rgb; if (e > d) { d = e; q = floor(b.z * 255. + .5); } }
      }
    media /= max(n, 1.); return vec3(n, d, q);
  }
  void main() {
    ivec2 c = ivec2(gl_FragCoord.xy); vec3 m, lixo, eu = le(c, m); bool borda = false; float dobra = 0.;
    ivec2 viz[4] = ivec2[4](ivec2(1,0), ivec2(-1,0), ivec2(0,1), ivec2(0,-1));
    for (int i = 0; i < 4; i++) { vec3 o = le(c + viz[i], lixo);
      if (o.x >= 5.) { borda = true; if (o.z != eu.z && o.y - eu.y > 2.2) dobra = max(dobra, o.y - eu.y > 4.5 ? .62 : .36); } }
    if (eu.x >= 5.) {
      m *= 1. - dobra * contorno; float menor = 9.; vec3 fica = m;
      for (int i = 0; i < ${CORES.length}; i++) { vec3 k = cores[i] - m; float e = dot(k * k, vec3(.9, 1.2, .7)); if (e < menor) { menor = e; fica = cores[i]; } }
      saida = vec4(fica, 1.); return;
    }
    if (borda && contorno > 0.) { saida = vec4(.027, .024, .024, 1.); return; }
    saida = vec4(0);
    if (olho.z < .03) return;                                 // de baixo não há chão na frente
    vec2 t = (gl_FragCoord.xy - vec2(tam) * .5) * porPixel;
    vec3 w = alvo + dir * t.x + cima * t.y; w -= olho * (w.z / olho.z);
    float r = length(w.xy);
    if (r > 40.) return;
    vec2 q = floor(vec2(w.x, w.y + anda) / 1.5), pl = vec2(w.x, w.y + anda) / 24.;
    float f = h(q), k = .5 + (f - .5) * .5 + (h(floor(q / 4.)) - .5) * .35;
    vec2 junta = abs(fract(pl + .5) - .5) * 24.;
    vec3 a = mix(vec3(.235, .25, .235), vec3(.345, .355, .325), floor(k * 4.) / 4.);
    if (min(junta.x, junta.y) < .8) a = f > .75 ? vec3(.2, .25, .17) : vec3(.15, .165, .155);
    if (r > 38.6) a *= .6;
    float s = max(1. - length(w.xy / vec2(15., 13.)), 0.) * .5;
    s = max(s, (1. - alturaPes.x) * step(length((w.xy - pes.xy) / vec2(5.4, 8.)), 1.) * .5);
    s = max(s, (1. - alturaPes.y) * step(length((w.xy - pes.zw) / vec2(5.4, 8.)), 1.) * .5);
    saida = vec4(a * (1. - floor(s * 5.) / 5.), 1.);
  }`;

  function criar(tela) {
    const gl = tela.getContext('webgl2', {
      alpha: true,
      premultipliedAlpha: true,
      antialias: false,
      preserveDrawingBuffer: true,
    });
    if (!gl) return null;
    const programa = (a, b) => {
      const p = gl.createProgram();
      for (const [tipo, txt] of [
        [gl.VERTEX_SHADER, a],
        [gl.FRAGMENT_SHADER, b],
      ]) {
        const s = gl.createShader(tipo);
        gl.shaderSource(s, txt);
        gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
        gl.attachShader(p, s);
      }
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
      const u = {};
      for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
        const nome = gl.getActiveUniform(p, i).name.replace('[0]', '');
        u[nome] = gl.getUniformLocation(p, nome);
      }
      return { p, u };
    };
    const A = programa(VS, FS),
      B = programa(VS2, FS2),
      { v, idx } = modelo(),
      vao = gl.createVertexArray(),
      vazio = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, v, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
    [
      [3, 0],
      [3, 12],
      [2, 24],
    ].forEach(([n, de], i) => {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, n, gl.FLOAT, false, 32, de);
    });
    const alvo = {
      cor: gl.createTexture(),
      info: gl.createTexture(),
      prof: gl.createRenderbuffer(),
      fbo: gl.createFramebuffer(),
      w: 0,
      h: 0,
    };
    const paleta = new Float32Array(CORES.flatMap(rgb));

    function tamanho(w, h) {
      if (alvo.w === w && alvo.h === h) return;
      Object.assign(alvo, { w, h });
      tela.width = w;
      tela.height = h;
      gl.bindFramebuffer(gl.FRAMEBUFFER, alvo.fbo);
      [alvo.cor, alvo.info].forEach((t, i) => {
        gl.bindTexture(gl.TEXTURE_2D, t);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w * 3, h * 3, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0);
      });
      gl.bindRenderbuffer(gl.RENDERBUFFER, alvo.prof);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, w * 3, h * 3);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, alvo.prof);
      gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
    }

    /** o: { w, h: sprite em pixels, res: pixels por medida, giro, altura (radianos), ossos, chao }. */
    function desenhar(o) {
      tamanho(o.w, o.h);
      const [sa, ca, sp, cp] = [Math.sin(o.giro), Math.cos(o.giro), Math.sin(o.altura), Math.cos(o.altura)];
      const cam = {
        dir: [-ca, sa, 0],
        cima: [-sa * sp, -ca * sp, cp],
        olho: [sa * cp, ca * cp, sp],
        alvo: [0, 0, 37],
      };
      gl.bindFramebuffer(gl.FRAMEBUFFER, alvo.fbo);
      gl.viewport(0, 0, o.w * 3, o.h * 3);
      gl.clearColor(0, 0, 0, 0);
      gl.enable(gl.DEPTH_TEST);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.useProgram(A.p);
      for (const n of ['dir', 'cima', 'olho', 'alvo']) gl.uniform3fv(A.u[n], cam[n]);
      gl.uniform3fv(A.u.cores, paleta);
      gl.uniform4fv(A.u.ossos, new Float32Array(o.ossos.flat()));
      gl.uniform2f(A.u.esc, (2 * o.res) / o.w, (2 * o.res) / o.h);
      gl.bindVertexArray(vao);
      gl.drawElements(gl.TRIANGLES, idx.length, gl.UNSIGNED_SHORT, 0);

      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, o.w, o.h);
      gl.disable(gl.DEPTH_TEST);
      gl.useProgram(B.p);
      for (const n of ['dir', 'cima', 'olho', 'alvo']) gl.uniform3fv(B.u[n], cam[n]);
      gl.uniform3fv(B.u.cores, paleta);
      gl.uniform2i(B.u.tam, o.w, o.h);
      gl.uniform1f(B.u.porPixel, 1 / o.res);
      gl.uniform1f(B.u.anda, o.chao || 0);
      gl.uniform1f(B.u.contorno, 1);
      const pe = (m, s) => [
          m[0] * s * 4.9 + m[1] * 1.5 + m[3],
          m[4] * s * 4.9 + m[5] * 1.5 + m[7],
          m[8] * s * 4.9 + m[9] * 1.5 + m[11],
        ],
        e = pe(o.ossos[9], -1),
        d = pe(o.ossos[12], 1);
      gl.uniform4f(B.u.pes, e[0], e[1], d[0], d[1]);
      gl.uniform2f(B.u.alturaPes, Math.min(1, e[2] / 9), Math.min(1, d[2] / 9));
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, alvo.cor);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, alvo.info);
      gl.uniform1i(B.u.cor, 0);
      gl.uniform1i(B.u.info, 1);
      gl.bindVertexArray(vazio);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    return { desenhar };
  }

  return { criar, pose, MODOS };
})();

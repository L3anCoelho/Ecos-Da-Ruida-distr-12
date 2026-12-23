// Visão de dentro do carro: o interior de cada veículo do arte.js e a câmera do banco.
// No modelo, x+ é a esquerda de quem dirige, y+ a frente e z+ para cima, em metros, como
// nos modelos do arte.js. As peças que giram (volante, ponteiros, câmbio e enfeite do
// retrovisor) usam os ossos 5 a 9, que a cena.js gira em volta dos "eixos" daqui.
const Cabine = (() => {
  'use strict';
  const { box, quad, tint, noise } = art;
  const LISO = 9, // plástico e tecido: grão miúdo, para ver de perto
    ACESO = 10; // brilha à noite
  const VOLANTE = 5,
    VELOCIMETRO = 6,
    CONTAGIROS = 7,
    CAMBIO = 8,
    ENFEITE = 9;

  // Acabamento de cada veículo, na ordem do arte.js.
  // painel, banco e friso: cores. raios: do volante. cambio: chao, longo ou coluna.
  // radio: botoes, fitas ou tela. enfeite: o que balança no retrovisor.
  const ACABAMENTO = [
    ['#3b3f3c', '#5d6656', '#8a8f86', 2, 'chao', 'botoes', 'terco'],
    ['#35302e', '#6b4038', '#a9a294', 3, 'chao', 'fitas', 'dados'],
    ['#4a4d50', '#73787a', '#b9bdb8', 4, 'chao', 'tela', 'pinheiro'],
    ['#30383e', '#475d6b', '#93a3a8', 3, 'chao', 'fitas', 'pinheiro'],
    ['#4a4034', '#6d5a40', '#a08a62', 2, 'longo', 'botoes', 'terco'],
    ['#46392c', '#7a6a4e', '#8c5f38', 2, 'chao', 'botoes', 'dados'],
    ['#3a3c33', '#5a5a47', '#99998a', 3, 'longo', 'fitas', 'pinheiro'],
    ['#2b2528', '#6e2f3a', '#b08e56', 3, 'chao', 'tela', 'dados'],
    ['#2f3742', '#40557a', '#a1a8b0', 4, 'chao', 'fitas', 'terco'],
    ['#40382f', '#6f5a4a', '#94846e', 3, 'chao', 'botoes', 'pinheiro'],
    ['#5b513f', '#7c6a49', '#c1ad86', 2, 'longo', 'botoes', 'terco'],
    ['#3d4244', '#4c5658', '#8e9896', 4, 'longo', 'fitas', 'pinheiro'],
    ['#4b4636', '#4d5a4f', '#c7a14e', 3, 'longo', 'fitas', 'dados'],
    ['#434a49', '#3f5f66', '#86a19f', 3, 'coluna', 'botoes', 'terco'],
    ['#474a46', '#35588a', '#b3ac96', 2, 'coluna', 'botoes', 'terco'],
  ];

  // ------------------------------------------------------------ medidas
  const medidas = art.vehicles.map(([, l, w, h, cor, tipo], i) => {
    const alto = i >= 10,
      onibus = i >= 13,
      capo = h * (alto ? 0.36 : 0.54), // as mesmas contas do art.vehicle
      tras = -l / 2,
      frente = l / 2,
      a = tras + l * (tipo === 'pickup' ? 0.39 : tipo === 'sedan' ? 0.19 : 0.035),
      b = frente - l * (onibus ? 0.038 : alto ? 0.12 : 0.21),
      vidro = w * 0.46;
    const olhoZ = Math.min(h - 0.27, capo + 0.55),
      olhoY = b - (alto ? 1.02 : 1.2),
      motorista = onibus ? vidro - 0.52 : vidro * 0.5,
      painelZ = olhoZ - (alto ? 0.4 : 0.36),
      painelY = olhoY + 0.62;
    return {
      i,
      l,
      w,
      h,
      cor,
      tipo,
      alto,
      onibus,
      capo,
      tras,
      frente,
      a,
      b,
      vidro,
      olhoZ,
      olhoY,
      motorista,
      painelZ,
      painelY,
      piso: Math.max(0.35, olhoZ - 1.12),
      raio: onibus ? 0.235 : alto ? 0.21 : 0.185,
      relogioY: painelY - 0.075,
      relogioZ: painelZ + 0.04,
    };
  });
  /** Pivô e inclinação das peças que giram, na ordem dos ossos 5 a 9. */
  const eixos = medidas.map((d) => [
    [d.motorista, d.olhoY + 0.43, d.olhoZ - (d.alto ? 0.5 : 0.47), d.alto ? 0.75 : 0.36],
    [d.motorista + 0.09, d.relogioY - 0.012, d.relogioZ, 0],
    [d.motorista - 0.09, d.relogioY - 0.012, d.relogioZ, 0],
    d.onibus ? [d.motorista - 0.36, d.olhoY + 0.3, d.piso + 0.05, 0] : [0, d.olhoY + 0.34, d.piso + 0.24, 0],
    [d.onibus ? d.motorista - 0.3 : 0, d.b - (d.alto ? 0.16 : 0.5), d.olhoZ + 0.09, 0],
  ]);

  // ------------------------------------------------------------ peças básicas
  /** Barra reta entre dois pontos quaisquer. */
  function barra(m, p, q, e, cor, mat = LISO, f = e) {
    const d = q.map((v, i) => v - p[i]),
      n = Math.hypot(...d) || 1,
      [x, y, z] = d.map((v) => v / n),
      u = Math.abs(z) > 0.9 ? [1, 0, 0] : [y / Math.hypot(x, y), -x / Math.hypot(x, y), 0],
      v = [y * u[2] - z * u[1], z * u[0] - x * u[2], x * u[1] - y * u[0]];
    const canto = (o, i, j) => o.map((c, k) => c + (u[k] * i * e) / 2 + (v[k] * j * f) / 2),
      A = [canto(p, -1, -1), canto(p, 1, -1), canto(p, 1, 1), canto(p, -1, 1)],
      B = [canto(q, -1, -1), canto(q, 1, -1), canto(q, 1, 1), canto(q, -1, 1)];
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      quad(m, A[i], A[j], B[j], B[i], tint(cor, [0.78, 0.92, 1.12, 0.92][i]), mat);
    }
    quad(m, ...A, tint(cor, 0.85), mat);
    quad(m, ...B, tint(cor, 1.05), mat);
  }
  /** Disco de frente para quem está sentado. */
  function disco(m, x, y, z, r, cor, mat = LISO, n = 16) {
    m.push([
      Array.from({ length: n }, (_, i) => {
        const g = (i / n) * Math.PI * 2;
        return [x + Math.cos(g) * r, y, z + Math.sin(g) * r];
      }),
      art.rgb(cor),
      mat,
    ]);
  }
  /** Botão redondo saltado do painel. */
  function botao(m, x, y, z, r, cor, fundo = 0.02) {
    const n = 8;
    for (let i = 0; i < n; i++) {
      const g = (i / n) * Math.PI * 2,
        k = ((i + 1) / n) * Math.PI * 2,
        p = (q, v) => [x + Math.cos(q) * r, v, z + Math.sin(q) * r];
      quad(m, p(g, y), p(k, y), p(k, y - fundo), p(g, y - fundo), tint(cor, 0.8 + 0.2 * Math.sin(g)), LISO);
    }
    disco(m, x, y - fundo, z, r, tint(cor, 1.15), LISO, n);
    box(m, x, y - fundo - 0.002, z, 0.004, 0.003, r * 0.9, '#e8dfc4', LISO);
  }
  /** Marca com um osso todas as faces criadas em "fazer". */
  function comOsso(m, osso, fazer) {
    const n = m.length;
    fazer();
    for (let i = n; i < m.length; i++) m[i][3] = osso;
  }
  /** Números de luz, como nos rádios antigos (3 por 5 pontos). */
  const LETRAS = {
    1: ['.#.', '##.', '.#.', '.#.', '###'],
    2: ['##.', '..#', '.#.', '#..', '###'],
    3: ['##.', '..#', '.#.', '..#', '##.'],
    4: ['#.#', '#.#', '###', '..#', '..#'],
    5: ['###', '#..', '##.', '..#', '##.'],
    7: ['###', '..#', '.#.', '.#.', '.#.'],
    8: ['###', '#.#', '###', '#.#', '###'],
    9: ['###', '#.#', '###', '..#', '##.'],
    0: ['###', '#.#', '#.#', '#.#', '###'],
    F: ['###', '#..', '##.', '#..', '#..'],
    M: ['#.#', '###', '###', '#.#', '#.#'],
    '.': ['...', '...', '...', '...', '.#.'],
    ' ': ['...', '...', '...', '...', '...'],
  };
  function escrever(m, texto, x, y, z, ponto, cor) {
    [...texto].forEach((c, n) =>
      LETRAS[c].forEach((fila, j) =>
        [...fila].forEach((p, i) => {
          if (p !== '#') return;
          const u = x - (n * 4 + i) * ponto, // x+ é a esquerda de quem lê
            v = z - j * ponto;
          quad(
            m,
            [u, y, v],
            [u - ponto * 0.9, y, v],
            [u - ponto * 0.9, y, v - ponto * 0.9],
            [u, y, v - ponto * 0.9],
            cor,
            ACESO,
          );
        }),
      ),
    );
  }

  // ------------------------------------------------------------ partes do interior
  function lataria(m, d, quebrado) {
    const { w, h, cor, alto, capo, tras, frente, a, b, vidro, onibus, tipo } = d,
      alt = h - capo,
      recuoF = alto ? 0.1 : 0.48,
      recuoT = alto ? 0.02 : 0.25,
      pintura = tint(cor, 1.12),
      [painel, , friso] = ACABAMENTO[d.i],
      forro = tint('#a9a392', 0.95);
    const k = (z) => (z - capo) / alt,
      X = (z) => vidro * (1 - 0.07 * k(z)),
      YF = (z) => b - recuoF * k(z),
      YT = (z) => a + recuoT * k(z),
      baixo = capo + alt * 0.14,
      cima = h - alt * 0.15;
    // capô com vinco, frisos e limpadores
    box(m, 0, (b + frente) / 2, capo - 0.2, w, frente - b, 0.2, cor);
    if (!onibus) {
      box(m, 0, (b + frente) / 2 + 0.03, capo, w * 0.36, (frente - b) * 0.86, 0.018, cor);
      for (const s of [-1, 1])
        box(m, s * w * 0.46, (b + frente) / 2, capo, 0.05, (frente - b) * 0.97, 0.025, cor);
      box(m, 0, frente - 0.05, capo + 0.004, 0.09, 0.05, 0.035, friso);
    }
    for (const s of [0.62, -0.16]) {
      const n = (z) => [0, YF(z) + 0.03, z];
      const p = n(capo + 0.03),
        q = n(capo + alt * 0.13);
      barra(m, [s * vidro, p[1], p[2]], [(s - 0.62) * vidro, q[1], q[2]], 0.018, '#1c2021');
    }
    // ombro da lataria, caçamba e retrovisores de fora
    for (const s of [-1, 1]) {
      quad(
        m,
        [s * vidro, tras, capo],
        [s * w * 0.5, tras, capo],
        [s * w * 0.5, b, capo],
        [s * vidro, b, capo],
        pintura,
      );
      const mx = s * (w / 2 + 0.12);
      box(m, mx, b - 0.28, capo + 0.09, 0.2, 0.09, 0.13, cor);
      barra(m, [s * vidro, b - 0.26, capo + 0.1], [mx, b - 0.26, capo + 0.12], 0.04, '#2b3032');
      box(m, mx, b - 0.33, capo + 0.105, 0.17, 0.012, 0.1, '#8fa9b5', 3);
    }
    if (tipo === 'pickup' || tipo === 'sedan')
      quad(m, [-vidro, tras, capo], [vidro, tras, capo], [vidro, a, capo], [-vidro, a, capo], pintura);
    // colunas, janelas e portas: as janelas ficam onde o arte.js desenha as de fora
    const nj = onibus ? Math.floor(d.l / 1.45) : alto ? 3 : tipo === 'pickup' ? 1 : 2;
    for (const s of [-1, 1]) {
      const P = (y, z) => [s * X(z), y, z],
        janelas = [];
      for (let j = 0; j < nj; j++) {
        if (tipo === 'cargo' && j < nj - 1) continue;
        const u = a + ((b - a) * j) / nj + 0.09,
          v = a + ((b - a) * (j + 1)) / nj - 0.11;
        janelas.push([u, v, u + 0.06, v - (alto ? 0.07 : 0.28)]);
      }
      let u0 = YT(baixo),
        u1 = YT(cima);
      const parede = (p, q, r, t) => quad(m, P(p, baixo), P(q, baixo), P(r, cima), P(t, cima), forro, LISO);
      for (const [u, v, uu, vv] of janelas) {
        parede(u0, u, uu, u1);
        barra(m, P(u, baixo), P(uu, cima), 0.045, painel);
        barra(m, P(v, baixo), P(vv, cima), 0.045, painel);
        barra(m, P(u, baixo), P(v, baixo), 0.05, painel);
        barra(m, P(uu, cima), P(vv, cima), 0.035, painel);
        [u0, u1] = [v, vv];
      }
      parede(u0, YF(baixo), YF(cima), u1);
      quad(m, P(YT(cima), cima), P(YF(cima), cima), P(YF(h), h), P(YT(h), h), forro, LISO);
      // coluna do para-brisa
      barra(m, [s * vidro, b, capo - 0.02], [s * X(h), YF(h), h], 0.055, painel);
      // forro da porta: puxador, maçaneta, manivela, alto-falante e porta-treco
      const x = s * (vidro - 0.02),
        meio = (a + b) / 2;
      box(m, x, meio, d.piso, 0.05, b - a, baixo - d.piso, painel, LISO);
      const y = d.olhoY,
        dentro = x - s * 0.035,
        z = baixo;
      box(m, dentro, y + 0.12, z - 0.24, 0.07, 0.5, 0.05, ACABAMENTO[d.i][1], LISO);
      box(m, dentro, y + 0.12, z - 0.1, 0.02, 0.86, 0.03, friso, LISO);
      box(m, dentro - s * 0.012, y + 0.38, z - 0.075, 0.02, 0.12, 0.025, '#c9ccc4', LISO);
      barra(
        m,
        [dentro - s * 0.02, y + 0.3, z - 0.32],
        [dentro - s * 0.03, y + 0.2, z - 0.26],
        0.018,
        '#c9ccc4',
      );
      box(m, dentro - s * 0.045, y + 0.2, z - 0.27, 0.05, 0.025, 0.025, '#2a2d2d', LISO);
      box(m, dentro, y + 0.52, z - 0.46, 0.03, 0.2, 0.2, '#1f2323', LISO);
      for (let j = 0; j < 4; j++)
        box(m, dentro - s * 0.017, y + 0.52, z - 0.44 + j * 0.045, 0.006, 0.17, 0.012, '#5b615e', LISO);
      box(m, dentro - s * 0.02, y - 0.02, z - 0.5, 0.07, 0.42, 0.13, tint(painel, 0.8), LISO);
      box(m, dentro, y - 0.4, z - 0.06, 0.03, 0.03, 0.05, '#c9ccc4', LISO); // pino da trava
      // cinto na coluna do meio
      barra(
        m,
        [s * (X(cima) - 0.05), y - 0.3, cima - 0.02],
        [s * (vidro - 0.09), y - 0.3, d.piso + 0.3],
        0.045,
        '#23282a',
        LISO,
        0.012,
      );
      box(m, s * (X(cima) - 0.05), y - 0.3, cima - 0.04, 0.03, 0.06, 0.05, '#8c918c', LISO);
    }
    // teto, borda de cima do para-brisa, para-sóis e luz do teto
    quad(
      m,
      [-X(h), YT(h), h - 0.02],
      [X(h), YT(h), h - 0.02],
      [X(h), YF(h), h - 0.02],
      [-X(h), YF(h), h - 0.02],
      forro,
      LISO,
    );
    box(m, 0, YF(h) - 0.02, h - 0.075, X(h) * 2, 0.07, 0.06, painel, LISO);
    for (const s of [-1, 1]) {
      box(m, s * X(h) * 0.52, YF(h) - 0.12, h - 0.052, X(h) * 0.72, 0.15, 0.018, tint(forro, 0.86), LISO);
      box(m, s * X(h) * 0.52, YF(h) - 0.18, h - 0.056, X(h) * 0.3, 0.008, 0.02, '#8d3d32', LISO);
    }
    box(m, 0, d.olhoY - 0.05, h - 0.045, 0.16, 0.09, 0.025, '#e6dcbc', LISO);
    // traseira: vidro, ou chapa inteira no furgão
    if (tipo === 'cargo') {
      const y = d.olhoY - 0.5;
      box(m, 0, y, d.piso, vidro * 2, 0.04, h - d.piso, '#7d8380', LISO);
      for (let j = -3; j <= 3; j++)
        box(m, j * vidro * 0.27, y + 0.03, d.piso, 0.03, 0.03, h - d.piso - 0.05, '#656b69', LISO);
    } else {
      const z = baixo + 0.02,
        t = cima;
      box(m, 0, a + 0.03, d.piso, vidro * 2, 0.06, z - d.piso, painel, LISO);
      quad(m, [-X(t), YT(t), t], [X(t), YT(t), t], [X(h), YT(h), h], [-X(h), YT(h), h], forro, LISO);
      for (const s of [-1, 1]) barra(m, [s * vidro, a, capo], [s * X(h), YT(h), h], 0.09, painel);
    }
    // piso, tapetes e túnel
    box(m, 0, (a + b) / 2, d.piso - 0.03, vidro * 2, b - a, 0.03, '#3a3d39', LISO);
    for (const s of [-1, 1]) box(m, s * d.motorista, d.olhoY + 0.42, d.piso, 0.42, 0.5, 0.012, '#26292a', 6);
    if (!onibus) box(m, 0, d.olhoY + 0.1, d.piso, 0.2, 1.3, 0.12, tint(painel, 0.85), LISO);
    if (quebrado) {
      // para-brisa trincado
      const r = noise(d.i + 77),
        P = (x, z) => [x * X(z), YF(z) - 0.012, z],
        cx = -0.28,
        cz = capo + alt * 0.52;
      for (let j = 0; j < 11; j++) {
        const g = (j / 11) * Math.PI * 2 + r() * 0.4;
        let x = cx,
          z = cz;
        for (let n = 0; n < 3; n++) {
          const nx = Math.max(-0.95, Math.min(0.95, x + Math.cos(g + r() - 0.5) * 0.13)),
            nz = Math.max(
              capo + 0.05,
              Math.min(h - 0.08, z + Math.sin(g + r() - 0.5) * (alto ? 0.12 : alt * 0.17)),
            );
          barra(m, P(x, z), P(nx, nz), 0.0035, '#dce6e4');
          [x, z] = [nx, nz];
        }
      }
    }
  }

  function painelDeBordo(m, d) {
    const [painel, , friso, , , radio] = ACABAMENTO[d.i],
      { painelY: y, painelZ: z, motorista: mx, relogioY: ry, relogioZ: rz } = d,
      W = d.vidro - 0.03,
      fundo = d.b - y - 0.01,
      base = d.olhoZ - 0.82;
    // corpo: tampo macio, frente e parte de baixo recuada
    box(m, 0, y + fundo / 2, z - 0.05, W * 2, fundo, 0.05, tint(painel, 1.12), LISO);
    box(m, 0, y + 0.02 + fundo / 2, z - 0.24, W * 2, fundo, 0.19, painel, LISO);
    box(m, 0, y + 0.1 + fundo / 2, base, W * 2, fundo, z - 0.24 - base, tint(painel, 0.8), LISO);
    box(m, 0, y + 0.012, z - 0.075, W * 2, 0.02, 0.014, friso, LISO);
    for (let j = 0; j < 9; j++)
      box(m, (j - 4) * W * 0.2, d.b - 0.07, z, W * 0.16, 0.025, 0.006, '#181b1b', LISO); // desembaçador
    // quadro de instrumentos com aba
    box(m, mx, ry + 0.09, z - 0.05, 0.42, 0.17, 0.15, tint(painel, 0.92), LISO);
    box(m, mx, ry + 0.045, z + 0.1, 0.45, 0.17, 0.025, tint(painel, 1.18), LISO);
    for (const s of [-1, 1]) box(m, mx + s * 0.215, ry + 0.02, z - 0.05, 0.02, 0.07, 0.16, painel, LISO);
    box(m, mx, ry, rz - 0.087, 0.41, 0.008, 0.172, '#121617', LISO);
    const onde = ry - 0.007;
    for (const [s, n, vermelho] of [
      [0.09, 12, 99],
      [-0.09, 8, 6],
    ]) {
      disco(m, mx + s, onde, rz, 0.079, friso, LISO, 20);
      disco(m, mx + s, onde - 0.001, rz, 0.073, '#0c1011', LISO, 20);
      for (let j = 0; j <= n; j++) {
        const g = -2.3 + (4.6 * j) / n,
          p = (r) => [mx + s - Math.sin(g) * r, onde - 0.003, rz + Math.cos(g) * r];
        barra(m, p(j % 2 ? 0.063 : 0.056), p(0.07), 0.004, j >= vermelho ? '#e0533a' : '#f3dfa8', ACESO);
      }
    }
    // combustível e temperatura entre os dois relógios
    for (const [s, n, cor] of [
      [1, 5, '#9fcf8a'],
      [-1, 3, '#e9b85c'],
    ])
      for (let j = 0; j < 6; j++)
        box(
          m,
          mx + s * 0.009,
          onde - 0.004,
          rz - 0.03 + j * 0.012,
          0.011,
          0.003,
          0.008,
          j < n ? cor : '#2b3130',
          j < n ? ACESO : LISO,
        );
    escrever(m, '040', mx + 0.113, onde - 0.003, rz - 0.036, 0.004, '#8fb9c0');
    escrever(m, '8', mx - 0.084, onde - 0.003, rz - 0.036, 0.004, '#8fb9c0');
    // coluna central: saídas de ar, rádio, botões e isqueiro
    const cx = d.onibus ? mx - 0.42 : 0,
      f = y - 0.004;
    const saida = (x, w) => {
      box(m, x, f, z - 0.066, w, 0.012, 0.055, '#141818', LISO);
      for (let j = 0; j < 3; j++)
        box(m, x, f - 0.008, z - 0.058 + j * 0.017, w * 0.9, 0.008, 0.007, tint(painel, 1.5), LISO);
      box(m, x, f - 0.012, z - 0.062, 0.008, 0.01, 0.045, friso, LISO);
    };
    box(m, cx, f + 0.004, z - 0.235, 0.27, 0.02, 0.23, tint(painel, 0.72), LISO);
    saida(cx + 0.062, 0.11);
    saida(cx - 0.062, 0.11);
    if (d.motorista + 0.31 < W) saida(Math.min(W - 0.06, mx + 0.3), 0.1);
    saida(-W + 0.1, 0.14);
    const rzo = z - 0.145; // meio do rádio
    box(m, cx, f - 0.006, rzo - 0.034, 0.215, 0.014, 0.068, '#1b1f20', LISO);
    if (radio === 'tela') {
      box(m, cx, f - 0.014, rzo - 0.028, 0.19, 0.003, 0.056, '#17323a', ACESO);
      escrever(m, 'FM 98.5', cx + 0.075, f - 0.017, rzo + 0.018, 0.0055, '#a8e6ea');
      for (let j = 0; j < 9; j++)
        box(
          m,
          cx + 0.07 - j * 0.017,
          f - 0.017,
          rzo - 0.022,
          0.011,
          0.002,
          0.004 + ((j * 7) % 5) * 0.003,
          '#e9b85c',
          ACESO,
        );
    } else {
      botao(m, cx + 0.087, f - 0.012, rzo, 0.014, '#b9b6a5');
      botao(m, cx - 0.087, f - 0.012, rzo, 0.014, '#b9b6a5');
      box(m, cx, f - 0.014, rzo + 0.002, 0.13, 0.003, 0.027, '#26200f', LISO);
      escrever(
        m,
        radio === 'fitas' ? 'FM 101.7' : '98.3',
        cx + (radio === 'fitas' ? 0.06 : 0.035),
        f - 0.017,
        rzo + 0.026,
        0.0038,
        '#ffb84d',
      );
      if (radio === 'fitas') {
        box(m, cx, f - 0.015, rzo - 0.024, 0.12, 0.004, 0.018, '#050606', LISO);
        box(m, cx, f - 0.017, rzo - 0.021, 0.085, 0.004, 0.012, '#6f6a58', LISO);
      } else
        for (let j = 0; j < 5; j++)
          box(m, cx + 0.05 - j * 0.025, f - 0.018, rzo - 0.024, 0.018, 0.01, 0.012, '#d8d2b8', LISO);
    }
    for (const [j, cor] of [
      [0, '#c9c4b0'],
      [1, '#7f9fb0'],
      [2, '#b0614c'],
    ])
      botao(m, cx + 0.075 - j * 0.075, f - 0.002, z - 0.21, 0.017, cor, 0.022);
    box(m, cx, f - 0.006, z - 0.093, 0.024, 0.012, 0.014, '#c3372a', LISO); // pisca-alerta
    // porta-luvas do carona, com fecho, e papéis em cima do painel
    if (!d.onibus) {
      box(m, -mx, f + 0.004, z - 0.225, 0.36, 0.02, 0.125, tint(painel, 1.18), LISO);
      box(m, -mx, f - 0.008, z - 0.125, 0.06, 0.012, 0.014, friso, LISO);
      box(m, -mx + 0.05, y + fundo * 0.45, z, 0.2, 0.14, 0.008, '#c9bd98', LISO);
      box(m, -mx + 0.02, y + fundo * 0.45, z + 0.008, 0.13, 0.09, 0.006, '#7f4c3c', LISO);
    } else {
      // ônibus: caixa do cobrador, chaves e botão da porta
      for (let j = 0; j < 6; j++)
        box(
          m,
          cx + 0.1 - j * 0.04,
          f - 0.012,
          z - 0.235,
          0.022,
          0.014,
          0.02,
          ['#c3372a', '#d8d2b8', '#7f9f62'][j % 3],
          LISO,
        );
      box(m, -W * 0.55, y + 0.05, z, 0.3, 0.22, 0.12, '#6d736f', LISO);
      box(m, -W * 0.55, y - 0.065, z + 0.03, 0.16, 0.01, 0.05, '#1b1f20', LISO);
    }
    // hastes de seta e limpador, chave na ignição e pedais
    const [vx, vy, vz] = eixos[d.i][0];
    for (const s of [-1, 1]) {
      barra(
        m,
        [vx + s * 0.03, vy + 0.07, vz + 0.02],
        [vx + s * 0.16, vy + 0.05, vz + 0.05],
        0.013,
        '#1d2122',
      );
      barra(
        m,
        [vx + s * 0.13, vy + 0.055, vz + 0.044],
        [vx + s * 0.17, vy + 0.05, vz + 0.052],
        0.02,
        '#3a3f40',
      );
    }
    barra(m, [vx, vy, vz], [vx, y + 0.1, vz + 0.02 - 0.3 * (y + 0.1 - vy)], 0.075, tint(painel, 0.9));
    box(m, vx - 0.07, vy + 0.1, vz - 0.03, 0.025, 0.03, 0.03, '#b9b6a5', LISO);
    barra(m, [vx - 0.075, vy + 0.08, vz - 0.02], [vx - 0.085, vy + 0.07, vz - 0.1], 0.008, '#c9a24e');
    for (const [dx, w, h] of [
      [0.13, 0.06, 0.07],
      [0.01, 0.075, 0.07],
      [-0.12, 0.05, 0.12],
    ]) {
      barra(m, [mx + dx, y + 0.1, d.piso + 0.3], [mx + dx, y + 0.04, d.piso + 0.12], 0.02, '#555b58');
      box(m, mx + dx, y + 0.02, d.piso + 0.07, w, 0.025, h, '#1d2020', LISO);
      for (let j = 0; j < 3; j++)
        box(m, mx + dx, y + 0.005, d.piso + 0.085 + j * h * 0.27, w * 0.8, 0.006, 0.006, '#7b807c', LISO);
    }
  }

  function direcao(m, d) {
    const [painel, , friso, raios] = ACABAMENTO[d.i],
      [x, y, z] = eixos[d.i][0],
      r = d.raio,
      n = 20,
      cor = '#1e2223';
    const p = (g, k = r) => [x - Math.sin(g) * k, y, z + Math.cos(g) * k];
    comOsso(m, VOLANTE, () => {
      for (let i = 0; i < n; i++) {
        const g = (i / n) * Math.PI * 2,
          q = ((i + 1) / n) * Math.PI * 2,
          capa = d.i % 3 === 1 && i % 5 < 2; // volante com capa costurada
        barra(
          m,
          p(g),
          p(q),
          0.03,
          i === 0 || i === n - 1 ? tint(friso, 0.9) : capa ? '#4a3a30' : cor,
          LISO,
          0.026,
        );
      }
      const angulos = { 2: [-1.75, 1.75], 3: [-1.57, 1.57, Math.PI], 4: [-1.9, 1.9, -1.2, 1.2] }[raios];
      for (const g of angulos) {
        barra(m, p(g, 0.03), p(g, r - 0.01), 0.036, tint(painel, 0.85), LISO, 0.014);
        barra(
          m,
          [p(g, 0.07)[0], y - 0.009, p(g, 0.07)[2]],
          [p(g, r * 0.8)[0], y - 0.009, p(g, r * 0.8)[2]],
          0.012,
          friso,
          LISO,
          0.004,
        );
      }
      disco(m, x, y - 0.02, z, r * 0.36, tint(painel, 0.95), LISO, 12);
      for (let i = 0; i < 12; i++) {
        const [a, b] = [p((i / 12) * Math.PI * 2, r * 0.36), p(((i + 1) / 12) * Math.PI * 2, r * 0.36)];
        quad(m, a, b, [b[0], y - 0.02, b[2]], [a[0], y - 0.02, a[2]], tint(painel, 0.7), LISO);
      }
      disco(m, x, y - 0.022, z, r * 0.17, friso, LISO, 10);
      disco(m, x, y - 0.023, z, r * 0.13, d.cor, LISO, 10);
    });
    for (const [osso, eixo] of [
      [VELOCIMETRO, eixos[d.i][1]],
      [CONTAGIROS, eixos[d.i][2]],
    ])
      comOsso(m, osso, () => {
        const [a, b, c] = eixo;
        barra(m, [a, b, c - 0.014], [a, b, c + 0.058], 0.006, '#ff6a3c', ACESO, 0.002);
        disco(m, a, b - 0.003, c, 0.012, '#2a2f30', LISO, 8);
      });
  }

  function cambio(m, d) {
    const [painel, banco, friso, , jeito] = ACABAMENTO[d.i],
      [x, y, z] = eixos[d.i][3];
    const alto = { chao: 0.2, longo: 0.33, coluna: 0.5 }[jeito];
    // base com coifa
    if (jeito === 'coluna') box(m, x, y, z - 0.05, 0.17, 0.2, 0.05, '#2a2f2e', LISO);
    else {
      box(m, 0, y - 0.02, z - 0.12, 0.23, 0.42, 0.12, tint(painel, 0.95), LISO);
      box(m, 0, y - 0.02, z, 0.15, 0.2, 0.008, friso, LISO);
      for (const s of [-1, 1]) disco(m, s * 0.05, y - 0.235, z - 0.05, 0.03, '#141818', LISO, 10);
    }
    comOsso(m, CAMBIO, () => {
      box(m, x, y, z, 0.1, 0.12, 0.025, '#1b1e1e', LISO);
      box(m, x, y, z + 0.025, 0.07, 0.08, 0.03, '#23282a', LISO);
      box(m, x, y, z + 0.055, 0.04, 0.045, 0.02, '#1b1e1e', LISO);
      box(m, x, y, z + 0.07, 0.014, 0.014, alto - 0.07, '#b9bdb8', LISO);
      box(m, x, y, z + alto, 0.044, 0.05, 0.045, d.i === 7 ? '#8c2f2c' : '#17191a', LISO);
      box(m, x, y, z + alto + 0.045, 0.026, 0.03, 0.004, '#e6dcbc', LISO);
    });
    // freio de mão, moedas e copo
    if (jeito !== 'coluna') {
      barra(m, [0.045, y - 0.42, z - 0.05], [0.045, y - 0.2, z + 0.03], 0.028, '#1d2021');
      box(m, 0.045, y - 0.19, z + 0.02, 0.022, 0.025, 0.025, '#c9ccc4', LISO);
      box(m, -0.05, y - 0.24, z, 0.075, 0.075, 0.1, '#d5cdb4', LISO);
      box(m, -0.05, y - 0.24, z + 0.04, 0.078, 0.078, 0.03, '#a5483a', LISO);
      box(m, 0, y - 0.45, z - 0.12, 0.21, 0.24, 0.17, banco, LISO);
    }
  }

  function assento(m, x, y, z, cor, largo = 0.46, encosto = true) {
    const claro = tint(cor, 1.18);
    box(m, x, y + 0.14, z, largo, 0.5, 0.13, cor, LISO);
    box(m, x, y + 0.16, z + 0.13, largo * 0.56, 0.42, 0.012, claro, LISO);
    for (const s of [-1, 1])
      box(m, x + s * largo * 0.42, y + 0.14, z + 0.13, largo * 0.15, 0.48, 0.035, cor, LISO);
    const p = (h, r) => [x, y - 0.17 - h * 0.17 - r, z + 0.08 + h];
    barra(m, p(0, 0), p(0.56, 0), largo, cor, LISO, 0.11);
    barra(m, p(0.06, -0.06), p(0.5, -0.06), largo * 0.56, claro, LISO, 0.012);
    for (let j = 1; j < 5; j++)
      box(m, x, p(j * 0.1, -0.067)[1], p(j * 0.1, 0)[2], largo * 0.56, 0.004, 0.006, tint(cor, 0.7), LISO);
    if (!encosto) return;
    for (const s of [-1, 1])
      barra(
        m,
        [x + s * 0.06, p(0.55, 0)[1], p(0.55, 0)[2]],
        [x + s * 0.06, p(0.63, 0)[1], p(0.63, 0)[2]],
        0.012,
        '#b9bdb8',
      );
    box(m, x, p(0.63, 0)[1], p(0.62, 0)[2], largo * 0.56, 0.09, 0.14, cor, LISO);
  }
  function bancos(m, d) {
    const cor = ACABAMENTO[d.i][1],
      z = d.olhoZ - 0.79;
    assento(m, d.motorista, d.olhoY, z, cor, d.onibus ? 0.52 : 0.47);
    assento(m, -d.motorista, d.olhoY, z, cor, d.onibus ? 0.46 : 0.47);
    if (d.piso + 0.02 < z)
      for (const s of [-1, 1])
        box(m, s * d.motorista, d.olhoY + 0.1, d.piso, 0.36, 0.36, z - d.piso, '#2a2e2d', LISO);
    if (d.tipo === 'pickup' || d.tipo === 'cargo') return;
    if (!d.alto) {
      const y = Math.max(d.a + 0.42, d.olhoY - 0.92);
      if (d.olhoY - y > 0.6) assento(m, 0, y, z - 0.02, cor, d.vidro * 1.8, false);
      return;
    }
    // van e ônibus: fileiras de bancos com corredor, canos e catraca
    const passo = d.onibus ? 0.82 : 0.9;
    for (let y = d.olhoY - (d.onibus ? 1.5 : 1); y > d.a + 0.45; y -= passo)
      for (const s of [-1, 1]) {
        const largo = d.onibus ? 0.78 : 0.62,
          x = s * (d.vidro - 0.06 - largo / 2);
        assento(m, x, y, z - 0.1, s > 0 ? cor : tint(cor, 0.92), largo, false);
        box(m, x, y - 0.27, z + 0.52, largo * 0.9, 0.03, 0.03, '#d8b64a', LISO);
      }
    if (!d.onibus) return;
    for (const s of [-1, 1]) {
      const x = s * 0.3;
      barra(m, [x, d.a + 0.5, d.h - 0.28], [x, d.olhoY - 0.9, d.h - 0.28], 0.032, '#d8b64a');
      for (let y = d.olhoY - 1.1; y > d.a + 0.6; y -= 1.64)
        barra(m, [x, y, d.piso], [x, y, d.h - 0.03], 0.032, '#d8b64a');
    }
    const y = d.olhoY - 0.75;
    barra(m, [-0.18, y, d.piso], [-0.18, y, d.piso + 0.95], 0.09, '#9aa19c');
    for (const g of [0.3, 2.4, 4.5])
      barra(
        m,
        [-0.18, y, d.piso + 0.88],
        [-0.18 + 0.4 * Math.cos(g), y + 0.05, d.piso + 0.88 + 0.25 * Math.sin(g)],
        0.03,
        '#c9ccc4',
      );
    // divisória atrás do motorista
    box(m, d.motorista, d.olhoY - 0.52, d.piso, 0.62, 0.03, 0.95, '#6d736f', LISO);
    barra(
      m,
      [d.motorista - 0.31, d.olhoY - 0.52, d.piso],
      [d.motorista - 0.31, d.olhoY - 0.52, d.h - 0.03],
      0.032,
      '#d8b64a',
    );
  }

  function retrovisor(m, d) {
    const [x, y, z] = eixos[d.i][4],
      tipo = ACABAMENTO[d.i][6];
    barra(m, [x, y + 0.04, z + 0.02], [x, y + 0.06, d.h - 0.03], 0.018, '#23282a');
    box(m, x, y + 0.02, z - 0.035, 0.25, 0.035, 0.078, '#1b1f20', LISO);
    quad(
      m,
      [x - 0.115, y, z - 0.027],
      [x + 0.115, y, z - 0.027],
      [x + 0.115, y, z + 0.034],
      [x - 0.115, y, z + 0.034],
      '#7d97a3',
      3,
    );
    quad(
      m,
      [x - 0.115, y - 0.001, z - 0.027],
      [x + 0.115, y - 0.001, z - 0.027],
      [x + 0.115, y - 0.001, z - 0.004],
      [x - 0.115, y - 0.001, z - 0.004],
      '#4f5d58',
      LISO,
    );
    comOsso(m, ENFEITE, () => {
      const c = z - 0.04;
      if (tipo === 'dados') {
        for (const [s, q] of [
          [0.022, 0.1],
          [-0.024, 0.125],
        ]) {
          barra(m, [x, y, c], [x + s, y, c - q], 0.004, '#d9d2bc');
          box(m, x + s, y, c - q - 0.042, 0.042, 0.042, 0.042, '#c9463a', LISO);
          for (const [u, v] of [
            [-0.011, 0.01],
            [0.011, 0.032],
            [0, 0.021],
          ])
            box(m, x + s + u, y - 0.022, c - q - 0.045 + v, 0.007, 0.003, 0.007, '#f3ecd6', LISO);
        }
      } else if (tipo === 'pinheiro') {
        barra(m, [x, y, c], [x, y, c - 0.06], 0.004, '#d9d2bc');
        for (const [w, q] of [
          [0.02, 0.07],
          [0.036, 0.084],
          [0.052, 0.098],
          [0.034, 0.11],
          [0.056, 0.124],
          [0.07, 0.138],
        ])
          box(m, x, y, c - q, w, 0.006, 0.014, '#4f8a4a', LISO);
        box(m, x, y, c - 0.156, 0.014, 0.006, 0.018, '#7a5a38', LISO);
      } else {
        for (let j = 0; j < 7; j++)
          for (const s of [-1, 1])
            box(
              m,
              x + s * 0.022 * Math.sin((j / 7) * Math.PI),
              y,
              c - 0.012 - j * 0.015,
              0.008,
              0.008,
              0.008,
              '#8a5a36',
              LISO,
            );
        box(m, x, y, c - 0.17, 0.009, 0.007, 0.055, '#d8b64a', LISO);
        box(m, x, y, c - 0.137, 0.032, 0.007, 0.009, '#d8b64a', LISO);
      }
    });
  }

  function interior(i, quebrado) {
    const m = [],
      d = medidas[i];
    lataria(m, d, quebrado);
    painelDeBordo(m, d);
    direcao(m, d);
    cambio(m, d);
    bancos(m, d);
    retrovisor(m, d);
    return m;
  }
  /** Luzinha do painel: farol, freio ou motor. */
  function aviso(i, n, cor) {
    const m = [],
      d = medidas[i];
    box(
      m,
      d.motorista + 0.024 - n * 0.024,
      d.relogioY - 0.012,
      d.relogioZ + 0.056,
      0.015,
      0.004,
      0.012,
      cor,
      ACESO,
    );
    return m;
  }

  // ------------------------------------------------------------ câmera do banco
  let ligada = false;
  try {
    ligada = localStorage.getItem('varzea.cabine') === '1';
  } catch {
    /* sem armazenamento: começa com a câmera de fora */
  }
  const olhar = { vira: 0, sobe: 0, campo: 1.2 };
  let paradoT = 0,
    inclina = 0,
    marcha = 0,
    balanco = 0,
    balancoV = 0,
    corpo = 0,
    noCarro = null;
  const ativa = () => ligada && !!Mundo.carro();
  function trocar() {
    ligada = !ligada;
    try {
      localStorage.setItem('varzea.cabine', ligada ? '1' : '0');
    } catch {
      /* vale só para esta partida */
    }
    Som.tocar('interruptor');
  }
  const limite = (v, a, b) => Math.max(a, Math.min(b, v));
  /** Olha em volta (radianos). Mesmos sentidos de arrastar da câmera de fora. */
  function virar(dx, dy = 0) {
    olhar.vira = limite(olhar.vira + dx, -2.7, 2.7);
    olhar.sobe = limite(olhar.sobe + dy, -0.75, 0.75);
    paradoT = 0;
  }
  const aproximar = (passos) => (olhar.campo = limite(olhar.campo * Math.exp(passos * 0.07), 0.7, 1.4));
  const sentado = (c) => (c.ocup[0] === Mundo.meuId ? 1 : -1);

  /** Põe a câmera na cabeça de quem está no banco. */
  function mirar(dt, c) {
    const d = medidas[c.modelo],
      lado = sentado(c);
    if (noCarro !== c) {
      noCarro = c;
      olhar.vira = olhar.sobe = balanco = balancoV = 0;
    }
    paradoT += dt;
    if (paradoT > 1.6 && Math.abs(c.v) > 2.5) {
      // andando, a cabeça volta para a frente depois de olhar em volta
      const k = Math.min(1, dt * 2.5);
      olhar.vira -= olhar.vira * k;
      olhar.sobe -= olhar.sobe * k;
    }
    const lateral = limite(c.v * c.giro, -9, 9);
    inclina += (limite(c.volante, -0.6, 0.6) * 0.32 - inclina) * Math.min(1, dt * 4);
    corpo += (lateral * 0.006 - corpo) * Math.min(1, dt * 5);
    // enfeite do retrovisor: pêndulo empurrado pelas curvas
    balancoV += (-balanco * 60 - balancoV * 2.2 + lateral * 3.2) * Math.min(dt, 0.03);
    balanco = limite(balanco + balancoV * Math.min(dt, 0.03), -0.9, 0.9);
    const anda = Math.min(1, Math.abs(c.v) / 12),
      treme = (c.pista === false ? 0.013 : 0.003) * anda,
      pancada = Veiculos.sacudida,
      z = 0.03 + d.olhoZ + Math.sin(time * 23) * treme + Math.sin(time * 47) * pancada * 0.05;
    // olhando para trás, o corpo sai da frente do encosto
    const atras = limite((Math.abs(olhar.vira) - 1.2) / 1.1, 0, 1),
      [x, y] = Veiculos.noMundo(
        c,
        d.olhoY + pancada * 0.12 + atras * 0.24,
        -(d.motorista - atras * 0.2) * lado - corpo,
      );
    Cena.primeiraPessoa(
      [x, y, z],
      Math.atan2(c.dx, -c.dy) + inclina + olhar.vira,
      -0.27 + olhar.sobe + Math.sin(time * 41) * pancada * 0.04,
      olhar.campo,
      Graficos.v.luz ? 62 : 44,
    );
  }

  const VOLTA = 4.6, // curso dos ponteiros, em radianos
    zero = -2.3;
  /** Tudo que se vê por dentro: o interior, as luzes do painel e quem está no outro banco. */
  function objetos(c, dt) {
    const d = medidas[c.modelo],
      liga = !c.quebrado && c.vida > 0,
      base = { x: c.x, y: c.y, z: 0.03, a: Math.atan2(-c.dx, c.dy) },
      kmh = Math.abs(c.v) * 3.6;
    const faixa = c.v < -0.3 ? 6 : kmh < 1 ? 0 : 1 + Math.min(4, Math.floor(kmh / 17)),
      giro = !liga ? 0 : faixa ? 0.22 + (((kmh % 17) / 17) * 0.45 + Math.min(0.2, kmh / 400)) : 0.14;
    marcha += (faixa - marcha) * Math.min(1, dt * 9);
    // primeira para a frente, segunda para trás... como no câmbio em H
    const h = Math.sin((Math.round(marcha) % 2 ? 1 : -1) * (marcha < 0.5 ? 0 : 0.24)),
      treme = liga && kmh < 1 ? Math.sin(time * 60) * 0.006 : 0;
    const lista = [
      {
        ...base,
        m: Cena.modeloProprio(`cabine-${c.modelo}-${+c.quebrado}`, () => interior(c.modelo, c.quebrado)),
        eixos: eixos[c.modelo],
        giros: [
          [c.volante * (d.alto ? 7 : 5.5), 0],
          [zero + VOLTA * Math.min(1, kmh / 120), 0],
          [zero + VOLTA * Math.min(1, giro), 0],
          [(marcha - 2.5) * -0.035 + treme, h],
          [balanco, 0],
        ],
      },
    ];
    for (const [n, cor, acesa] of [
      [0, '#79d06a', c.farol],
      [1, '#ff4b36', c.freando],
      [2, '#ffb02e', c.quebrado || c.vida < 45],
    ])
      if (acesa)
        lista.push({
          ...base,
          m: Cena.modeloProprio(`aviso-${c.modelo}-${n}`, () => aviso(c.modelo, n, cor)),
        });
    const lado = sentado(c),
      outro = c.ocup[lado > 0 ? 1 : 0];
    if (outro !== null) {
      const pers = window.__online?.remotes.get(outro)?.pers,
        p = Personagens.pegar(pers),
        [x, y] = Veiculos.noMundo(c, d.olhoY - 0.03, d.motorista * lado);
      lista.push({
        x,
        y,
        z: d.olhoZ - 0.62 - p.altura * 0.46,
        a: base.a,
        m: Cena.modeloProprio(`gente-${p.modelo}-`, () => art.actor(p.modelo, { item: '' })),
        // sentado: pernas para a frente; quem dirige segura o volante
        ossos: [1.5, 1.5, lado > 0 ? 0.6 : 1.15, lado > 0 ? 0.6 : 1.15],
        corpo: [p.altura * 0.46, p.altura * 0.7, 0, 0],
      });
    }
    return lista;
  }
  /** Clarão fraco dos instrumentos no rosto do painel, à noite. */
  /** O carro por fora: não aparece, mas o teto e as colunas fazem sombra no interior. */
  function porFora(c) {
    return {
      m: Cena.modeloProprio(`carro-${c.modelo}-${+c.quebrado}`, () => art.vehicle(c.modelo, c.quebrado)),
      x: c.x,
      y: c.y,
      z: 0.03,
      a: Math.atan2(-c.dx, c.dy),
    };
  }
  function luz(c) {
    const d = medidas[c.modelo],
      [x, y] = Veiculos.noMundo(c, d.painelY - 0.28, -d.motorista * 0.6);
    return { x, y, z: d.painelZ + 0.12, R: 1.3, cor: [1, 0.74, 0.42], forca: 0.55 * Luz.escuro() };
  }

  return { medidas, interior, ativa, trocar, virar, aproximar, mirar, objetos, porFora, luz, olhar, eixos };
})();

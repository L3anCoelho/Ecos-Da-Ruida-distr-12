// Xavier feito de sprites por parte do corpo (no jogo e na página teste-xavier.html).
//
// É a técnica que o Stonelab Studio contou usar no EthrA: cada parte do corpo é um sprite próprio, com
// uma imagem para cada lado, sempre virado para a câmera e preso num esqueleto 3D que faz a animação.
// Por isso os pixels de um braço giram junto com o braço, em vez de seguir a grade da tela.
//
// 1. PARTES    cada parte é uma forma simples pintada com mapas de pixels (frente, lado, costas, cima)
// 2. SPRITES   cada parte vira imagem em 24 giros e 13 alturas, só quando aparece, e fica guardada
// 3. CENA      os sprites são postos nas juntas do esqueleto, do mais longe para o mais perto
const XavierSprites = (() => {
  'use strict';
  const PASSO = Math.PI / 12; // 15 graus entre uma imagem e outra

  // ====================================================================== cores
  // do contorno (0) ao brilho; o contorno é a cor da peça bem escura, nunca preto puro
  const TONS = {
    cabelo: ['#15111a', '#211a24', '#33282f', '#4a3a3d', '#665150'],
    pele: ['#5a2c2a', '#985641', '#c17c59', '#dca077', '#eebb90'],
    barba: ['#2c1a1c', '#553028', '#6d4033', '#84503d', '#99604a'],
    jaqueta: ['#0f1b2a', '#1b3246', '#26475f', '#34607a', '#4b7f97'],
    camisa: ['#10141d', '#1c2330', '#28313f', '#364151', '#485567'],
    calca: ['#1d1a26', '#383440', '#4f4a55', '#6a6369', '#857c7c'],
    bota: ['#1b1519', '#3a2e2f', '#5f4b45', '#87705f', '#b09a83'],
    luva: ['#111119', '#23232e', '#343542', '#494b59', '#636675'],
    mochila: ['#20161a', '#44302c', '#6b4c3e', '#8f6a52', '#b38a6a'],
    couro: ['#2a1a19', '#53352b', '#7b4f3a', '#a06b4c', '#c08a62'],
    metal: ['#3a3128', '#7d6b4f', '#b39b6d', '#d9c08a', '#f3e2b0'],
    branco: ['#3a2c33', '#b9a9a6', '#e6dccf', '#fbf5e6', '#ffffff'],
    iris: ['#0f0c14', '#1a1420', '#2a1c22', '#3a2a2c', '#4a3a38'],
  };
  const LUZ = {
    dia: {
      cor: [1.04, 1, 0.97],
      ceu: ['#8fb7c4', '#b9c9c4'],
      longe: ['#8aa6b2', '#6f8b99', '#566f7c'],
      chao: 1,
    },
    tarde: {
      cor: [1.1, 0.93, 0.83],
      ceu: ['#6f6d96', '#e2a183'],
      longe: ['#a98590', '#80667c', '#584c66'],
      chao: 0.92,
    },
    noite: {
      cor: [0.44, 0.54, 0.84],
      ceu: ['#0c1428', '#1c2d49'],
      longe: ['#182844', '#121f38', '#0c162a'],
      chao: 0.6,
    },
  };

  // ====================================================================== mapas pintados à mão
  // letra = material, número = tom. A primeira linha é o alto da peça.
  const LETRA = {
    h: 'cabelo',
    s: 'pele',
    m: 'barba',
    j: 'jaqueta',
    c: 'camisa',
    p: 'calca',
    b: 'bota',
    g: 'luva',
    k: 'mochila',
    o: 'couro',
    t: 'metal',
    w: 'branco',
    i: 'iris',
  };
  const mapa = (txt) =>
    txt
      .trim()
      .split('\n')
      .map((l) => l.trim().split(/\s+/));
  const ROSTO = {
    frente: mapa(`
      s1 s1 s1 s1 s1 s1 s1 s1 s1 s1
      s1 s2 s2 s2 s3 s3 s2 s2 s2 s1
      s2 h1 h1 h1 s3 s3 h1 h1 h1 s2
      s2 w2 i1 i1 s4 s3 i1 i1 w2 s2
      s2 s2 s3 s3 s4 s3 s3 s3 s2 s2
      s2 s3 s3 s3 s2 s2 s3 s3 s3 s2
      s1 s3 s3 m3 m2 m2 m3 s3 s3 s1
      s1 s2 s2 m4 s1 s1 m4 s2 s2 s1
      s1 s1 s2 m3 m2 m2 m3 s2 s1 s1`),
    lado: mapa(`
      h1 h1 h1 h1 h1 s1 s1 s1 s1 s1
      h1 h2 h1 h1 h2 s1 s2 s2 s2 s2
      h1 h1 h2 h1 s2 s2 s3 h1 h1 h1
      h2 h1 h1 s1 s2 s3 s3 w2 i1 s3
      h1 h1 h1 s3 s1 s3 s3 s3 s3 s4
      h1 h2 h1 s2 s1 s2 s3 s3 s3 s3
      h1 h1 s1 s1 s2 s2 s3 s3 m3 m2
      h1 s1 s1 s1 s2 s2 s2 s3 m4 s1
      s1 s1 s1 s1 s1 s1 s2 s2 m3 m2`),
  };
  const TRONCO = {
    frente: mapa(`
      j2 j3 j1 s1 s2 s2 s1 j1 j3 j2
      j3 o3 j3 j1 c1 c1 j1 j3 o3 j3
      j3 o3 j4 j1 c3 c2 j1 j3 o3 j2
      j2 o2 j3 j1 c3 c2 j1 j4 o2 j2
      j3 o3 j3 j1 c2 c2 j1 j3 o3 j2
      j2 o2 j2 j1 c3 c2 j1 j2 o2 j3
      j2 t2 j3 j1 c2 c1 j1 j3 t2 j2
      j3 o1 j2 j1 c2 c2 j1 j2 o1 j2
      j2 j1 j1 j1 c2 c1 j1 j1 j1 j2
      j2 j3 j2 j1 c1 c1 j1 j2 j3 j2
      j1 j1 j1 o2 t3 t2 o2 j1 j1 j1`),
    costas: mapa(`
      j2 j3 j3 j2 j2 j2 j2 j3 j3 j2
      j3 j3 j2 j2 j3 j3 j2 j2 j3 j2
      j2 j3 j3 j2 j2 j2 j2 j3 j2 j2
      j2 j2 j3 j3 j2 j3 j3 j2 j2 j2
      j3 j2 j2 j2 j2 j2 j2 j2 j3 j2
      j2 j3 j2 j2 j3 j3 j2 j2 j2 j3
      j2 j2 j2 j3 j2 j2 j2 j3 j2 j2
      j3 j2 j2 j2 j2 j2 j3 j2 j2 j2
      j2 j2 j3 j2 j2 j3 j2 j2 j3 j2
      j2 j3 j2 j2 j2 j2 j2 j2 j2 j2
      j1 j1 j1 j1 j1 j1 j1 j1 j1 j1`),
  };
  const MOCHILA = {
    costas: mapa(`
      k1 k2 k3 k3 k3 k3 k2 k1
      k2 k3 k4 k3 k3 k3 k3 k2
      k2 k3 k3 k3 k3 k2 k3 k2
      k0 k0 t2 k0 k0 t2 k0 k0
      k2 k2 o2 k2 k2 o2 k2 k1
      k2 k0 k0 k0 k0 k0 k0 k1
      k2 k0 k4 k4 k3 k3 k0 k2
      k1 k0 k3 k3 k3 k2 k0 k1
      k2 k0 k3 k2 k2 k2 k0 k1
      k1 k0 k0 k0 k0 k0 k0 k1`),
  };

  // ====================================================================== partes
  const acaso = (a, b, c) => {
    let n = (Math.imul(a + 71, 374761393) ^ Math.imul(b + 37, 668265263) ^ Math.imul(c + 13, 2147483647)) | 0;
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  };
  const doMapa = (m, u, v) => {
    const l = m[Math.max(0, Math.min(m.length - 1, Math.floor(v * m.length)))];
    return l[Math.max(0, Math.min(l.length - 1, Math.floor(u * l.length)))];
  };
  // listras em pé, claras no meio, como nas mangas e calças do EthrA
  const listra = (letra, f) => letra + [2, 3, 4, 3, 2, 1][Math.max(0, Math.min(5, Math.floor(f * 6)))];
  /** Lado da peça que o ponto mostra e a posição nele (0 a 1). */
  function face(x, y, z, a, b, c) {
    const [i, j, k] = [Math.abs(x / a), Math.abs(y / b), Math.abs(z / c)],
      v = (1 - z / c) / 2;
    if (k > i && k > j) return [z > 0 ? 'cima' : 'baixo', (x / a + 1) / 2, (1 - y / b) / 2];
    // frente e costas ganham no empate: são os lados com mais desenho
    if (j * 1.06 > i) return [y > 0 ? 'frente' : 'costas', y > 0 ? (1 - x / a) / 2 : (x / a + 1) / 2, v];
    return ['lado', (y / b + 1) / 2, v];
  }

  // forma: [centro x y z, meia largura, meia frente, meia altura, quadratura, pintura(x, y, z, face, u, v)]
  // cabelo: tufos de 2 pixels, claros no alto, que também deixam a beirada irregular
  const mecha = (x, y, z) => {
    const c = Math.floor((z + 20) / 2);
    return acaso(Math.floor((x + 20 + (c % 2)) / 2.2), Math.floor((y + 20 + (c % 3) * 0.7) / 2.2), c);
  };
  const cachos = (x, y, z) =>
    'h' + Math.max(1, Math.min(4, Math.floor(0.75 + mecha(x, y, z) * 2.9 + Math.max(-0.5, z / 6))));
  const tufo = (x, y, z) => cachos(x, y, z - 3);
  // o olho do lado só aparece quase de perfil; antes disso já se vê o da frente
  let perfil = false;
  const rosto = (f, u, v) => {
    const c = doMapa(ROSTO[f], u, v);
    return f === 'lado' && !perfil && u > 0.65 && 'hiwm'.includes(c[0]) ? 's2' : c;
  };
  const PARTES = {
    cabeca: {
      osso: 2,
      centro: [0, 0, 29.6],
      bias: 2.2,
      formas: [
        [
          0,
          0.5,
          -1.9,
          5,
          5,
          4.5,
          5,
          (x, y, z, f, u, v) =>
            f === 'costas' ? 'h1' : f === 'baixo' ? 's1' : f === 'cima' ? 'h1' : rosto(f, u, v),
        ],
        [0, 5.6, -2, 0.9, 0.8, 0.9, 4, () => 's4'],
        [0, -0.8, 5.1, 7.7, 7.1, 4.8, 2.5, cachos],
        [0, -3, 0.4, 6.5, 4, 5.6, 2.8, tufo],
      ],
    },
    tronco: {
      osso: 1,
      centro: [0, 0, 17.6],
      formas: [
        [
          0,
          0,
          0,
          5,
          3.1,
          5.6,
          7,
          (x, y, z, f, u, v) =>
            f === 'cima'
              ? 'j3'
              : f === 'baixo'
                ? 'p1'
                : f === 'lado'
                  ? v > 0.9
                    ? 'j1'
                    : 'j' + (acaso(Math.floor(y + 9), 3, Math.floor(z / 2 + 9)) > 0.6 ? 3 : 2)
                  : doMapa(TRONCO[f], u, v),
        ],
        // gola e capuz caído
        [0, -2, 5.2, 4.4, 2.6, 1.5, 3, (x, y, z) => (z > 0.5 ? 'j4' : 'j3')],
      ],
    },
    mochila: {
      osso: 1,
      centro: [0, -5.4, 17.8],
      formas: [
        [
          0,
          0,
          0,
          4,
          2.4,
          5,
          5,
          (x, y, z, f, u, v) =>
            f === 'costas'
              ? doMapa(MOCHILA.costas, u, v)
              : f === 'cima'
                ? 'k4'
                : f === 'baixo'
                  ? 'k1'
                  : f === 'frente'
                    ? 'k1'
                    : v > 0.3 && v < 0.4
                      ? 'k0'
                      : 'k' + (u > 0.75 ? 1 : v < 0.3 ? 3 : 2),
        ],
        [
          0,
          -2.6,
          -2.4,
          2.6,
          1,
          2,
          5,
          (x, y, z, f, u, v) => (f === 'costas' ? 'k' + (v < 0.3 ? 4 : u < 0.6 ? 3 : 2) : 'k1'),
        ],
      ],
    },
  };
  for (const [nome, s, o] of [
    ['E', -1, 3],
    ['D', 1, 5],
  ]) {
    PARTES['braco' + nome] = {
      osso: o,
      centro: [s * 6.5, 0, 19.3],
      impar: true,
      bias: 0.5,
      formas: [
        [
          0,
          0,
          0,
          1.5,
          1.9,
          3,
          5,
          (x, y, z, f, u, v) =>
            f === 'cima' ? 'j4' : v > 0.8 ? 'j1' : listra('j', f === 'lado' ? 1 - u : u * 0.8),
        ],
      ],
    };
    PARTES['mao' + nome] = {
      osso: o + 1,
      centro: [s * 6.7, 0.1, 13.4],
      impar: true,
      bias: 0.7,
      formas: [
        [
          0,
          0,
          0,
          1.5,
          1.7,
          3.6,
          5,
          (x, y, z, f, u, v) =>
            f === 'baixo'
              ? 's2'
              : f === 'cima'
                ? 'j3'
                : v < 0.3
                  ? v > 0.17
                    ? 'j1'
                    : listra('j', u)
                  : v < 0.42
                    ? 's3'
                    : v < 0.8
                      ? v < 0.52
                        ? 'g4'
                        : listra('g', u * 0.7)
                      : f === 'costas'
                        ? 's2'
                        : u < 0.5
                          ? 's3'
                          : 's4',
        ],
      ],
    };
    const p = o === 3 ? 7 : 10;
    PARTES['coxa' + nome] = {
      osso: p,
      centro: [s * 2.6, 0, 9.8],
      impar: true,
      bias: -1,
      formas: [[0, 0, 0, 1.9, 2.3, 3.4, 6, (x, y, z, f, u) => listra('p', f === 'lado' ? 1 - u : u * 0.85)]],
    };
    PARTES['pe' + nome] = {
      osso: p + 1,
      centro: [s * 2.6, 0.5, 3.6],
      impar: true,
      bias: -0.6,
      formas: [
        [
          0,
          -0.6,
          0.6,
          1.8,
          2.1,
          3,
          6,
          (x, y, z, f, u, v) =>
            f === 'baixo'
              ? 'b0'
              : f === 'cima'
                ? 'p2'
                : v < 0.42
                  ? listra('p', f === 'lado' ? 1 - u : u * 0.85)
                  : v < 0.56
                    ? 'b1'
                    : f === 'frente'
                      ? Math.abs(x) < 0.6
                        ? 'b3'
                        : 'b2'
                      : 'b2',
        ],
        [
          0,
          0.4,
          -2,
          1.9,
          3,
          1.5,
          5,
          (x, y, z, f, u, v) =>
            v > 0.72
              ? 'b0'
              : f === 'cima'
                ? y > 1.4
                  ? 'b4'
                  : 'b2'
                : f === 'frente'
                  ? 'b3'
                  : f === 'lado' && u > 0.7
                    ? 'b3'
                    : 'b2',
        ],
      ],
    };
  }

  // o que ele segura, preso na mão direita: só aparece quando o jogo pede
  const naMao = (centro, formas) => ({ osso: 6, centro, impar: true, bias: 1.4, formas });
  const madeira = (x, y, z, f, u) => 'o' + (f === 'cima' ? 4 : u < 0.5 ? 3 : 2);
  const taco = [0, 2, 0, 0.9, 8.5, 0.9, 6, madeira];
  const ITENS = {
    bastao: naMao([6.7, 6, 10.6], [taco]),
    pregos: naMao(
      [6.7, 6, 10.6],
      [
        [0, 7, 0, 2.2, 0.5, 0.5, 6, () => 't3'],
        [0, 9, 0, 0.5, 0.5, 2.2, 6, () => 't4'],
        [0, 5, 0, 0.5, 0.5, 2.2, 6, () => 't3'],
        taco,
      ],
    ),
    pistola: naMao(
      [6.7, 0.8, 8.4],
      [
        [0, 0.8, -1, 0.9, 1, 3.4, 6, () => 'g3'],
        [0, -0.8, 1, 0.8, 1.6, 0.9, 6, () => 'g1'],
      ],
    ),
    lanterna: naMao(
      [6.7, 0.4, 8.4],
      [
        [0, 0, 0.6, 0.9, 0.9, 2.6, 5, () => 'g3'],
        [0, 0, -2.6, 1.3, 1.3, 0.9, 5, (x, y, z, f) => (f === 'baixo' ? 'w4' : 't3')],
      ],
    ),
  };

  // ====================================================================== sprites
  const eixos = (g, a) => {
    const [sg, cg, sa, ca] = [Math.sin(g), Math.cos(g), Math.sin(a), Math.cos(a)];
    return { dir: [-cg, sg, 0], cima: [-sg * sa, -cg * sa, ca], olho: [sg * ca, cg * ca, sa] };
  };
  const L = 26; // lado da imagem de uma parte, em pixels
  let guardados = new Map(),
    luz = 'dia';
  const cores = {};
  function pintarCores() {
    const k = LUZ[luz].cor;
    for (const [n, t] of Object.entries(TONS))
      cores[n] = t.map((h) =>
        [1, 3, 5].map((i, j) => Math.min(255, Math.round(parseInt(h.slice(i, i + 2), 16) * k[j]))),
      );
  }
  /** Imagem de uma parte vista de um dos 24 giros e de uma das 13 alturas. */
  function sprite(nome, ig, ia) {
    const chave = nome + ig + '/' + ia;
    let tela = guardados.get(chave);
    if (tela) return tela;
    const parte = PARTES[nome] || ITENS[nome],
      { dir, cima, olho } = eixos(ig * PASSO, ia * PASSO),
      sol = [0, 1, 2].map((k) => -dir[k] * 0.45 + cima[k] * 0.7 + olho[k] * 0.55),
      cor = new Array(L * L).fill(null);
    perfil = Math.abs(Math.sin(ig * PASSO)) > 0.9;
    const meio = L / 2 - (parte.impar ? 0 : 0.5),
      raio2 = Math.max(
        ...parte.formas.map((f) => Math.hypot(...[0, 1, 2].map((k) => Math.abs(f[k]) + f[k + 3] * 1.2)) ** 2),
      );
    const dentro = (f, x, y, z) => {
      const q = f[6];
      const beira = f[7] === cachos || f[7] === tufo ? (mecha(x - f[0], y - f[1], z - f[2]) - 0.4) * 0.5 : 0;
      return (
        beira +
        Math.abs((x - f[0]) / f[3]) ** q +
        Math.abs((y - f[1]) / f[4]) ** q +
        Math.abs((z - f[2]) / f[5]) ** q
      );
    };
    for (let j = 0; j < L; j++)
      for (let i = 0; i < L; i++) {
        const a = i - meio,
          b = meio - j;
        if (a * a + b * b > raio2) continue;
        achou: for (let t = 12; t > -12; t -= 0.2) {
          const x = dir[0] * a + cima[0] * b + olho[0] * t,
            y = dir[1] * a + cima[1] * b + olho[1] * t,
            z = dir[2] * a + cima[2] * b + olho[2] * t;
          for (const f of parte.formas) {
            // longe da caixa da peça nem faz a conta
            if (
              Math.abs(x - f[0]) > f[3] * 1.2 ||
              Math.abs(y - f[1]) > f[4] * 1.2 ||
              Math.abs(z - f[2]) > f[5] * 1.2
            )
              continue;
            if (dentro(f, x, y, z) > 1) continue;
            const [cx, cy, cz, fa, fb, fc, q, pinta] = f,
              [px, py, pz] = [x - cx, y - cy, z - cz],
              c = pinta(px, py, pz, ...face(px, py, pz, fa, fb, fc));
            // a luz só clareia ou escurece um tom: cor chapada, sem degradê
            const n = [
              (Math.sign(px) * Math.abs(px / fa) ** (q - 1)) / fa,
              (Math.sign(py) * Math.abs(py / fb) ** (q - 1)) / fb,
              (Math.sign(pz) * Math.abs(pz / fc) ** (q - 1)) / fc,
            ];
            const l = (n[0] * sol[0] + n[1] * sol[1] + n[2] * sol[2]) / (Math.hypot(...n) || 1);
            let tom = +c[1];
            if (tom > 0 && 'wit'.indexOf(c[0]) < 0)
              tom = Math.max(1, Math.min(4, tom + (l < 0.02 ? -1 : l > 0.86 && c[0] !== 's' ? 1 : 0)));
            cor[j * L + i] = [LETRA[c[0]], tom];
            break achou;
          }
        }
      }
    tela = document.createElement('canvas');
    tela.width = tela.height = L;
    const g = tela.getContext('2d'),
      img = g.createImageData(L, L);
    for (let j = 0; j < L; j++)
      for (let i = 0; i < L; i++) {
        let c = cor[j * L + i];
        // contorno por fora, na cor escura da peça vizinha
        if (!c) {
          const v =
            (j > 0 && cor[(j - 1) * L + i]) ||
            (i > 0 && cor[j * L + i - 1]) ||
            (i < L - 1 && cor[j * L + i + 1]) ||
            (j < L - 1 && cor[(j + 1) * L + i]);
          if (!v) continue;
          c = [v[0], 0];
        }
        img.data.set([...cores[c[0]][c[1]], 255], (j * L + i) * 4);
      }
    g.putImageData(img, 0, 0);
    guardados.set(chave, tela);
    return tela;
  }

  // ====================================================================== chão e fundo
  const RAIO = 34;
  let chaoTela = null,
    fundoTela = null;
  const matos = [];
  for (let i = 0; i < 90; i++) {
    const moita = acaso(i >> 3, 5, 1) * 6.28,
      r = 15 + acaso(i >> 3, 6, 2) * 15;
    matos.push({
      x: Math.cos(moita) * r + (acaso(i, 7, 3) - 0.5) * 9,
      y: Math.sin(moita) * r + (acaso(i, 8, 4) - 0.5) * 9,
      alto: 1.6 + acaso(i, 9, 5) * 3,
      torto: (acaso(i, 1, 6) - 0.5) * 0.9,
      cor: Math.floor(acaso(i, 2, 7) * 5),
    });
  }
  const tinge = (h, k = 1) => {
    const c = LUZ[luz].cor;
    return `rgb(${[1, 3, 5].map((i, j) => Math.min(255, Math.round(parseInt(h.slice(i, i + 2), 16) * c[j] * k)))})`;
  };
  function pintarChao() {
    const n = 192; // repete a cada 96 medidas
    chaoTela = document.createElement('canvas');
    chaoTela.width = chaoTela.height = n;
    const g = chaoTela.getContext('2d');
    const nuvem = (x, y, t) => {
      const [i, j] = [Math.floor(x / t), Math.floor(y / t)],
        [u, v] = [x / t - i, y / t - j],
        m = n / t,
        p = (a, b) => acaso((a + m) % m, (b + m) % m, t);
      return (
        (p(i, j) * (1 - u) + p(i + 1, j) * u) * (1 - v) + (p(i, j + 1) * (1 - u) + p(i + 1, j + 1) * u) * v
      );
    };
    const asfalto = ['#4a4550', '#575160', '#655d6a', '#746a73'],
      terra = ['#6b4438', '#855542', '#9c6549', '#b57c52'],
      grama = ['#38503f', '#47654a', '#5b7a4c', '#7c9150'];
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const a = nuvem(x, y, 24) * 0.65 + nuvem(x, y, 8) * 0.35,
          b = nuvem(x + 50, y + 20, 32) * 0.7 + nuvem(x, y, 6) * 0.3,
          t = Math.floor((nuvem(x, y, 3) * 0.6 + acaso(x >> 1, y, 9) * 0.4) * 3.99);
        g.fillStyle = tinge((a > 0.58 ? grama : b > 0.6 ? terra : asfalto)[t], LUZ[luz].chao);
        g.fillRect(x, y, 1, 1);
      }
  }
  function pintarFundo() {
    const w = 480,
      h = 120;
    fundoTela = document.createElement('canvas');
    fundoTela.width = w;
    fundoTela.height = h;
    const g = fundoTela.getContext('2d');
    LUZ[luz].longe.forEach((cor, c) => {
      g.fillStyle = cor;
      const base = 58 + c * 14;
      g.fillRect(0, base, w, h);
      // casas, árvores e postes do bairro, só a sombra
      for (let x = 0; x < w;) {
        const q = acaso(x, c, 3),
          l = 10 + Math.floor(q * 18);
        if (x + l > w) break;
        const a = 8 + Math.floor(acaso(x, c, 4) * (18 - c * 3));
        if (acaso(x, c, 5) > 0.55) {
          for (let k = 0; k < 26; k++) {
            const [ax, ay] = [acaso(x, k, 6) - 0.5, acaso(x, k, 7) - 0.5];
            g.fillRect(Math.floor(x + l / 2 + ax * l * 0.8), Math.floor(base - a - 4 + ay * 14), 4, 3);
          }
          g.fillRect(x + (l >> 1), base - a, 2, a);
        } else {
          g.fillRect(x, base - a, l, a);
          if (q > 0.5) g.fillRect(x + 2, base - a - 4, 4, 4);
          else for (let k = 0; k < l / 2; k++) g.fillRect(x + k, base - a - (k >> 1), l - 2 * k, 1);
        }
        if (acaso(x, c, 8) > 0.8) {
          g.fillRect(x + l, base - 30, 1, 30);
          g.fillRect(x + l - 3, base - 28, 7, 1);
        }
        x += l + Math.floor(acaso(x, c, 9) * 12);
      }
    });
  }

  // ====================================================================== cena
  const CORPO = {
    quadril: [2.6, 12.6],
    joelho: [0, 6.8],
    pe: null,
    sola: [-2, 3.4],
    ombro: [6.2, 21.6],
    cotovelo: [6.6, 16.8],
    pescoco: 23,
    pulo: 1.6,
    sopro: 0.22,
  };
  const ALVO = 18;

  /** As partes do corpo vistas daqui: imagem, lugar, tombo e distância de cada uma. */
  function partes(o, ponto) {
    const { dir, cima, olho } = eixos(o.giro, o.altura),
      ossos = Xavier360.pose(o.modo, o.fase, CORPO, o.bracos),
      lista = [],
      pecas = Object.entries(PARTES);
    if (ITENS[o.item]) pecas.push([o.item, ITENS[o.item]]);
    for (const [nome, q] of pecas) {
      const B = ossos[q.osso],
        c = q.centro,
        p = ponto([0, 4, 8].map((i) => B[i] * c[0] + B[i + 1] * c[1] + B[i + 2] * c[2] + B[i + 3]));
      // de que lado a câmera vê esta parte
      const e = [0, 1, 2].map((i) => B[i] * olho[0] + B[4 + i] * olho[1] + B[8 + i] * olho[2]),
        alt = Math.asin(Math.max(-1, Math.min(1, e[2]))),
        gir = Math.atan2(e[0], e[1]),
        u = eixos(gir, alt).cima,
        // e quanto ela está tombada na tela
        w = [0, 4, 8].map((i) => B[i] * u[0] + B[i + 1] * u[1] + B[i + 2] * u[2]),
        tomba = Math.atan2(
          w[0] * dir[0] + w[1] * dir[1] + w[2] * dir[2],
          w[0] * cima[0] + w[1] * cima[1] + w[2] * cima[2],
        );
      lista.push({
        p: p[2] + (q.bias || 0) * (nome === 'cabeca' ? Math.cos(o.altura - 0.4) : 1),
        img: sprite(nome, ((Math.round(gir / PASSO) % 24) + 24) % 24, Math.round(alt / PASSO)),
        x: p[0],
        y: p[1],
        tomba,
        meio: L / 2 + (q.impar ? 0.5 : 0),
      });
    }
    return lista;
  }
  const colar = (g, i, k) => {
    const [s, c] = [Math.sin(i.tomba) * k, Math.cos(i.tomba) * k];
    g.setTransform(c, s, -s, c, i.x, i.y);
    g.drawImage(i.img, -i.meio, -i.meio);
  };

  // ====================================================================== para o jogo
  // O boneco inteiro numa imagem quadrada, sem fundo: a cena.js e o cenario3d.js mostram ela em pé,
  // virada para a câmera. LADO: medidas do boneco que cabem na imagem; METRO: metros por medida.
  const LADO = 64,
    METRO = 1.9 / 37.5;
  /** o: { giro, altura, modo, fase, bracos, item }. A tela tem k pontos por pixel do sprite. */
  function compor(tela, o, k = tela.width / LADO) {
    if (!cores.pele) pintarCores();
    const g = tela.getContext('2d'),
      { dir, cima, olho } = eixos(o.giro, o.altura);
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, tela.width, tela.height);
    g.imageSmoothingEnabled = false;
    partes(o, (p) => {
      const z = p[2] - ALVO;
      return [
        tela.width / 2 + (p[0] * dir[0] + p[1] * dir[1]) * k,
        tela.height / 2 - (p[0] * cima[0] + p[1] * cima[1] + z * cima[2]) * k,
        p[0] * olho[0] + p[1] * olho[1] + z * olho[2],
      ];
    })
      .sort((a, b) => a.p - b.p)
      .forEach((i) => colar(g, i, k));
  }
  const retratos = new Map();
  /** Endereço da imagem do retrato, num dos 24 lados. */
  function retrato(angulo) {
    if (!retratos.has(angulo)) {
      const t = document.createElement('canvas');
      t.width = t.height = 176;
      compor(t, { giro: angulo * PASSO, altura: 0.1, modo: 'parado', fase: 0 }, 4);
      retratos.set(angulo, t.toDataURL());
    }
    return retratos.get(angulo);
  }

  /** Prepara aos poucos, nas folgas, as imagens das alturas mais comuns: girar a câmera não engasga. */
  function preparar() {
    const fila = [];
    for (const ia of [1, 0, 2, 3, -1])
      for (let ig = 0; ig < 24; ig++) for (const nome of Object.keys(PARTES)) fila.push([nome, ig, ia]);
    const folga = window.requestIdleCallback || ((f) => setTimeout(f, 60));
    const passo = () => {
      const fim = performance.now() + 5;
      while (fila.length && performance.now() < fim) sprite(...fila.shift());
      if (fila.length) folga(passo);
    };
    if (!cores.pele) pintarCores();
    folga(passo);
  }

  // O que o jogo mostra: uma imagem por boneco, refeita quando aparece na tela.
  const fotos = new Map();
  /** f: { id, x, y, fx, fy, modo, fase, bracos, item }, meio: altura do meio do corpo. */
  function foto(f, meio, olhoDaCamera) {
    let t = fotos.get(f.id);
    if (!t) {
      t = { tela: document.createElement('canvas') };
      t.tela.width = t.tela.height = 256;
      fotos.set(f.id, t);
    }
    const v = [olhoDaCamera[0] - f.x, olhoDaCamera[1] - f.y, olhoDaCamera[2] - meio],
      n = Math.hypot(...v) || 1,
      lado = [-f.fy, f.fx],
      e = [(v[0] * lado[0] + v[1] * lado[1]) / n, (v[0] * f.fx + v[1] * f.fy) / n],
      giro = Math.atan2(e[0], e[1]),
      altura = Math.asin(v[2] / n),
      { dir, cima } = eixos(giro, altura),
      noMapa = (a) => [a[0] * lado[0] + a[1] * f.fx, a[0] * lado[1] + a[1] * f.fy, a[2]];
    compor(t.tela, { ...f, giro, altura });
    // R e U: para onde vão os lados da imagem no mapa; puxa: quanto vem para a frente,
    // para o chão não cortar os pés
    return Object.assign(t, {
      R: noMapa(dir),
      U: noMapa(cima),
      meia: (LADO / 2) * METRO,
      puxa: 0.18 + Math.max(0, -v[2] / n) * 0.9,
    });
  }
  let sombraEm = new Map();
  /** Luz que chega no boneco: { sol (0 a 1), luzes: [r, g, b] }, com paredes e casas barrando. */
  function claridade(f, q) {
    let s = sombraEm.get(f.id);
    if (!s || Math.abs(q.tempo - s.t) > 0.15) {
      let sol = q.menosCasa === null ? 1 : 0.08;
      if (sol === 1 && q.sol[2] > 0.03)
        for (let d = 0.5; d < 40 && sol === 1; d += 0.6) {
          const [x, y, z] = [f.x + q.sol[0] * d, f.y + q.sol[1] * d, 1 + q.sol[2] * d];
          if (z > 14) break;
          if (nearby([x, y, x, y]).some((o) => o.type === 'house' && z < o.h && inside(o.p, x, y)))
            sol = 0.12;
        }
      s = { t: q.tempo, alvo: sol, sol: s ? s.sol : sol };
      sombraEm.set(f.id, s);
    }
    s.sol += (s.alvo - s.sol) * 0.15;
    const soma = [0, 0, 0];
    for (const l of q.luzes) {
      const dx = f.x - l.x,
        dy = f.y - l.y,
        dp = Math.hypot(dx, dy) || 0.001,
        d = Math.hypot(dp, l.z - 1);
      if (d > l.R) continue;
      let k = 1 - d / l.R;
      k *= k * (1 + 1.2 * k) * 0.7;
      if (l.abre !== undefined && l.abre > -1.5) {
        const c = (dx * l.dx + dy * l.dy) / dp;
        k *= Math.max(0, Math.min(1, (c - l.abre) / ((1 - l.abre) * 0.45))) * 1.6;
      }
      if (l.paredes && k > 0) {
        const i = Math.floor((Math.atan2(dy, dx) / (Math.PI * 2) + 0.5) * Cena.RAIOS) & (Cena.RAIOS - 1);
        if (l.paredes[i] + 0.4 < dp) k = 0;
      }
      for (let i = 0; i < 3; i++) soma[i] += l.cor[i] * l.forca * k;
    }
    return { sol: s.sol, luzes: soma.map((n) => Math.min(2, n)) };
  }

  function criar(tela) {
    const g = tela.getContext('2d');
    pintarCores();
    return {
      luz(n) {
        if (!LUZ[n]) return;
        luz = n;
        guardados = new Map();
        chaoTela = fundoTela = null;
        pintarCores();
      },
      /** o: { w, h: pontos da tela, px: pontos por pixel do sprite, giro, altura, modo, fase, chao }. */
      desenhar(o) {
        if (tela.width !== o.w || tela.height !== o.h) {
          tela.width = o.w;
          tela.height = o.h;
        }
        if (!chaoTela) pintarChao();
        if (!fundoTela) pintarFundo();
        const { dir, cima, olho } = eixos(o.giro, o.altura),
          k = o.px,
          ponto = (p) => {
            const z = p[2] - ALVO;
            return [
              o.w / 2 + (p[0] * dir[0] + p[1] * dir[1]) * k,
              o.h / 2 - (p[0] * cima[0] + p[1] * cima[1] + z * cima[2]) * k,
              p[0] * olho[0] + p[1] * olho[1] + z * olho[2],
            ];
          };
        g.setTransform(1, 0, 0, 1, 0, 0);
        g.imageSmoothingEnabled = false;
        const ceu = g.createLinearGradient(0, 0, 0, o.h);
        LUZ[luz].ceu.forEach((c, i) => ceu.addColorStop(i, c));
        g.fillStyle = ceu;
        g.fillRect(0, 0, o.w, o.h);
        // fundo: dá a volta junto com o giro da câmera
        const fe = Math.max(3, Math.round(o.h / 190)),
          fw = fundoTela.width * fe,
          fy = Math.round(o.h * 0.5 - 62 * fe - Math.sin(o.altura - 0.35) * o.h * 1.1),
          volta = (((o.giro / (Math.PI * 2)) % 1) + 1) % 1;
        for (let x = -Math.round(volta * fw); x < o.w; x += fw)
          g.drawImage(fundoTela, x, fy, fw, fundoTela.height * fe);
        g.fillStyle = LUZ[luz].longe[2];
        g.fillRect(0, fy + fundoTela.height * fe - 1, o.w, o.h);

        const lista = [];
        // chão: a textura deitada, recortada em círculo
        if (olho[2] > 0.02) {
          const c = ponto([0, 0, 0]);
          g.save();
          g.setTransform(dir[0] * k, -cima[0] * k, dir[1] * k, -cima[1] * k, c[0], c[1]);
          g.beginPath();
          for (let i = 0; i < 40; i++) {
            const a = (i / 40) * Math.PI * 2,
              r = RAIO + acaso(i, 4, 4) * 2.4;
            g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
          }
          g.clip();
          const anda = o.chao % 96;
          for (const y of [-144, -48, 48])
            for (const x of [-48]) g.drawImage(chaoTela, x, y - anda + 48, 96, 96);
          g.globalAlpha = 0.42;
          g.fillStyle = luz === 'noite' ? '#050914' : '#231a33';
          for (const [x0, y0, x1, y1] of [
            [-6, -4, 6, 4],
            [-5, -5, 5, 5],
            [-4, -6, 4, 6],
          ]) {
            g.globalAlpha = 0.2;
            g.fillRect(x0, y0, x1 - x0, y1 - y0);
          }
          g.restore();
          // mato: cada folha é um retângulo em pé
          const verde = ['#4c6b45', '#648248', '#86984d', '#b98a3a', '#3a5640'];
          for (const m of matos) {
            const y = ((((m.y - o.chao + RAIO) % (RAIO * 2)) + RAIO * 2) % (RAIO * 2)) - RAIO;
            if (Math.hypot(m.x, y) > RAIO - 1 || Math.hypot(m.x, y) < 9) continue;
            const p = ponto([m.x, y, 0]);
            lista.push({ p: p[2], mato: m, x: p[0], y: p[1], cor: tinge(verde[m.cor], LUZ[luz].chao) });
          }
        }
        lista.push(...partes(o, ponto));
        lista.sort((a, b) => a.p - b.p);
        for (const i of lista) {
          if (i.mato) {
            const a = i.mato.alto * Math.max(0.25, cima[2]) * k;
            g.setTransform(1, 0, i.mato.torto * 0.5, 1, i.x, i.y);
            g.fillStyle = i.cor;
            g.fillRect(-0.5 * k, -a, k, a);
          } else {
            colar(g, i, k);
          }
        }
        g.setTransform(1, 0, 0, 1, 0, 0);
      },
    };
  }
  return { criar, preparar, retrato, foto, claridade, PARTES: Object.keys(PARTES), sprite };
})();

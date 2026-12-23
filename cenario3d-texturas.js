// Texturas e materiais do cenário 3D (cenario3d.js). Tudo é pintado aqui, pixel por
// pixel, quando o jogo abre: não há imagens para baixar. São 20 pixels por metro, a mesma
// densidade em todo o cenário, para tudo combinar.
// Cada acabamento (reboco, tijolo, telha...) é uma camada de uma única textura; por isso
// casas, carros, postes e muros usam o mesmo material e quase não custam trocas na placa.
const Texturas3D = (() => {
  'use strict';
  const N = 128, // pixels de cada camada
    DENS = 20; // pixels por metro
  const LADO = N / DENS; // metros cobertos por uma camada

  // Acabamentos. A ordem é o número da camada usado pelos modelos.
  const NOMES = [
    'reboco',
    'tijolo',
    'bloco',
    'telha',
    'fibro',
    'concreto',
    'madeira',
    'portao',
    'asfalto',
    'calcada',
    'terra',
    'grama',
    'liso',
    'azulejo',
    'casca',
    'ladrilho',
    'portaAco',
    'placas',
    'entulho',
    'grade',
    'gradeX',
    'tela',
    'rodas',
    'cartaz',
  ];
  const CAMADA = Object.fromEntries(NOMES.map((n, i) => [n, i]));
  const RECORTE = CAMADA.grade; // desta camada em diante a transparência vaza

  // ------------------------------------------------------------ pincéis
  const mod = (v, n) => ((v % n) + n) % n;
  const hexa = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  /** Ruído suave que se repete a cada "per" células (0 a 1). */
  function ruidoDe(seed) {
    const r = rng(seed),
      t = Float32Array.from({ length: 4096 }, r);
    const v = (x, y, p) => t[(mod(x, p) * 71 + mod(y, p) * 131 + p * 17) & 4095];
    return (x, y, cel) => {
      const p = N / cel,
        a = x / cel,
        b = y / cel,
        i = Math.floor(a),
        j = Math.floor(b);
      let u = a - i,
        w = b - j;
      u = u * u * (3 - 2 * u);
      w = w * w * (3 - 2 * w);
      return (
        (v(i, j, p) * (1 - u) + v(i + 1, j, p) * u) * (1 - w) +
        (v(i, j + 1, p) * (1 - u) + v(i + 1, j + 1, p) * u) * w
      );
    };
  }
  const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);
  /** Escolhe um tom da paleta com pontilhado, como se faz à mão em pixel art. */
  const tom = (pal, k, x, y) => {
    const v = Math.max(0, Math.min(pal.length - 1.001, k * (pal.length - 1)));
    return pal[Math.floor(v) + (v % 1 > BAYER[(y & 3) * 4 + (x & 3)] ? 1 : 0)];
  };
  const paleta = (...l) => l.map(hexa);

  /** Uma camada em branco: cor, transparência e altura (o relevo vira luz e sombra). */
  function folha(seed) {
    const cor = new Uint8Array(N * N * 4).fill(255),
      alt = new Float32Array(N * N).fill(0.5),
      r = rng(seed),
      nz = ruidoDe(seed + 1);
    const i = (x, y) => mod(y, N) * N + mod(x, N);
    return {
      r,
      nz,
      cor,
      alt,
      px(x, y, c, h, a = 255) {
        const k = i(x | 0, y | 0);
        cor[k * 4] = c[0];
        cor[k * 4 + 1] = c[1];
        cor[k * 4 + 2] = c[2];
        cor[k * 4 + 3] = a;
        if (h !== undefined) alt[k] = h;
      },
      somar(x, y, d, dh = 0) {
        const k = i(x | 0, y | 0);
        for (let n = 0; n < 3; n++) cor[k * 4 + n] = Math.max(0, Math.min(255, cor[k * 4 + n] + d));
        alt[k] += dh;
      },
      cada(f) {
        for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) f(x, y);
      },
      /** Marca uma trinca: fica escondida na transparência e o material decide se mostra. */
      marcar(x, y) {
        const k = i(x | 0, y | 0);
        cor[k * 4 + 3] = 0;
      },
      /** Risco torto (trinca, galho): devolve os pontos por onde passou. */
      trinca(n, passo, f) {
        for (let k = 0; k < n; k++) {
          let x = r() * N,
            y = r() * N,
            a = r() * 6.28;
          const l = passo * (0.4 + r());
          for (let j = 0; j < l; j++) {
            f(x, y, j / l);
            a += r() < 0.12 ? (r() - 0.5) * 2 : (r() - 0.5) * 0.35; // trechos retos com quinas
            x += Math.cos(a);
            y += Math.sin(a);
          }
        }
      },
      mancha(n, rmin, rmax, f) {
        for (let k = 0; k < n; k++) {
          const cx = r() * N,
            cy = r() * N,
            R = rmin + r() * (rmax - rmin),
            e = 0.6 + r() * 0.7;
          for (let y = -R; y <= R; y++)
            for (let x = -R * 1.4; x <= R * 1.4; x++) {
              const d = Math.hypot(x * e, y / e) / R + (nz(cx + x, cy + y, 4) - 0.5) * 0.9;
              if (d < 1) f(cx + x, cy + y, d);
            }
        }
      },
    };
  }

  // Letras 5x7 para as placas dos comércios.
  const LETRAS = {
    A: '01110100011000111111100011000110001',
    B: '11110100011000111110100011000111110',
    C: '01110100011000010000100001000101110',
    D: '11110100011000110001100011000111110',
    E: '11111100001000011110100001000011111',
    F: '11111100001000011110100001000010000',
    G: '01110100011000010111100011000101111',
    H: '10001100011000111111100011000110001',
    I: '11111001000010000100001000010011111',
    J: '00111000100001000010000101001001100',
    L: '10000100001000010000100001000011111',
    M: '10001110111010110101100011000110001',
    N: '10001110011010110011100011000110001',
    O: '01110100011000110001100011000101110',
    P: '11110100011000111110100001000010000',
    R: '11110100011000111110101001001010001',
    S: '01111100001000001110000010000111110',
    T: '11111001000010000100001000010000100',
    U: '10001100011000110001100011000101110',
    V: '10001100011000110001100010101000100',
    X: '10001100010101000100010101000110001',
    Z: '11111000010001000100010001000011111',
    '&': '01100100101010001000101011001001101',
    ' ': '00000000000000000000000000000000000',
  };
  function escrever(f, texto, x, y, cor, sombra) {
    for (const c of texto) {
      const l = LETRAS[c] || LETRAS[' '];
      for (let k = 0; k < 35; k++)
        if (l[k] === '1') {
          f.px(x + (k % 5) + 1, y + Math.floor(k / 5) + 1, sombra, 0.5);
        }
      for (let k = 0; k < 35; k++) if (l[k] === '1') f.px(x + (k % 5), y + Math.floor(k / 5), cor, 0.6);
      x += c === ' ' ? 3 : 6;
    }
  }

  // ------------------------------------------------------------ acabamentos
  // Cinza médio (128) = a cor do modelo sem mudança; mais claro ou escuro multiplica.
  const NEUTRO = paleta('#5c5f66', '#72757a', '#84868a', '#929396', '#9d9d9e', '#abaaa6');
  const pintar = {
    reboco(f) {
      f.cada((x, y) => {
        const n = f.nz(x, y, 16) * 0.5 + f.nz(x, y, 4) * 0.35 + f.nz(x, y, 2) * 0.25;
        f.px(x, y, tom(NEUTRO, 0.3 + n * 0.62, x, y), 0.5 + n * 0.22);
      });
      f.trinca(9, 26, (x, y) => f.somar(x, y, -46, -0.16));
      f.mancha(7, 2, 5, (x, y, d) => f.somar(x, y, d > 0.7 ? -22 : 9, -0.05));
    },
    tijolo(f) {
      const pal = paleta('#5f2b22', '#7d3a28', '#964a2e', '#ab5a34', '#bd6c3d', '#cf8350'),
        massa = paleta('#6f665c', '#887d6e', '#a09480', '#b3a68e');
      f.cada((x, y) => {
        const l = y >> 2,
          bx = (x + (l & 1) * 4) >> 3,
          u = (x + (l & 1) * 4) & 7,
          v = y & 3,
          k = f.nz(mod(bx, 16) * 8 + 1, l * 4 + 1, 1);
        const junta = v === 3 || u === 7;
        if (junta) return f.px(x, y, tom(massa, f.nz(x, y, 2) * 0.8 + (v === 3 ? 0 : 0.1), x, y), 0.3);
        const sulco = v === 1 ? -0.12 : 0; // ranhuras do tijolo baiano
        f.px(x, y, tom(pal, 0.18 + k * 0.6 + sulco + f.nz(x, y, 2) * 0.22, x, y), v === 1 ? 0.52 : 0.66);
      });
    },
    bloco(f) {
      const pal = paleta('#555a5f', '#676b6d', '#787a78', '#8a8a84', '#9b9a91');
      f.cada((x, y) => {
        const l = y >> 2,
          u = (x + (l & 1) * 4) & 7,
          v = y & 3,
          k = f.nz(mod((x + (l & 1) * 4) >> 3, 16) * 8 + 1, l * 4 + 1, 1);
        if (v === 3 || u === 7) return f.px(x, y, tom(pal, 0.72, x, y), 0.34);
        f.px(x, y, tom(pal, 0.12 + k * 0.45 + f.nz(x, y, 2) * 0.25, x, y), 0.6);
      });
    },
    telha(f) {
      // telha capa e canal: 4 pixels por coluna, 8 por fiada
      const pal = paleta('#3f3a44', '#5b525a', '#746a6c', '#8d8280', '#a39793', '#bdb0a6');
      f.cada((x, y) => {
        const u = x & 3,
          v = y & 7,
          t = f.nz((x >> 2) * 4 + 1, (y >> 3) * 8 + 1, 1),
          arco = [0.12, 0.62, 0.86, 0.5][u];
        let k = arco * 0.72 + t * 0.32 + f.nz(x, y, 16) * 0.12 - 0.05;
        if (v === 7) k -= 0.42;
        if (v === 0) k += 0.16;
        f.px(x, y, tom(pal, k, x, y), 0.25 + arco * 0.5 + (7 - v) * 0.025);
      });
      f.mancha(5, 2, 6, (x, y) => f.somar(x, y, -16));
    },
    fibro(f) {
      const pal = paleta('#4c5258', '#626970', '#777d80', '#8b8f8d', '#9ea09a', '#b3b3aa');
      f.cada((x, y) => {
        const o = [0.08, 0.3, 0.62, 0.9, 1, 0.84, 0.5, 0.2][x & 7],
          v = y % 32;
        let k = 0.08 + o * 0.44 + f.nz(x, y, 16) * 0.36 + f.nz(x, y, 4) * 0.12;
        if (v === 31) k -= 0.4;
        f.px(x, y, tom(pal, k, x, y), 0.3 + o * 0.4);
      });
      f.mancha(10, 2, 7, (x, y, d) => f.somar(x, y, d > 0.75 ? -26 : -12));
    },
    concreto(f) {
      f.cada((x, y) => {
        const n = f.nz(x, y, 32) * 0.4 + f.nz(x, y, 8) * 0.35 + f.nz(x, y, 2) * 0.3;
        f.px(x, y, tom(NEUTRO, 0.24 + n * 0.55, x, y), 0.45 + n * 0.2);
      });
      f.trinca(5, 40, (x, y) => f.marcar(x, y));
      for (let k = 0; k < 60; k++) f.somar(f.r() * N, f.r() * N, -20, -0.05);
    },
    madeira(f) {
      const pal = paleta('#2c2422', '#4a3528', '#6a4a30', '#86603a', '#a07748', '#bb935c');
      f.cada((x, y) => {
        const t = x >> 2,
          u = x & 3,
          k = f.nz(t * 4 + 1, 1, 1),
          veio = f.nz(x * 1 + k * 40, y >> 2, 1);
        if (u === 0) return f.px(x, y, pal[0], 0.2);
        const emenda = mod(y + Math.floor(k * 97), 64) === 0;
        f.px(
          x,
          y,
          emenda ? pal[0] : tom(pal, 0.3 + k * 0.35 + veio * 0.28 + (u === 1 ? 0.12 : 0), x, y),
          0.6,
        );
      });
    },
    portao(f) {
      // chapa de ferro canelada
      f.cada((x, y) => {
        const u = x & 7,
          k = [0.05, 0.75, 0.95, 0.8, 0.62, 0.58, 0.55, 0.3][u];
        f.px(x, y, tom(NEUTRO, k * 0.85 + f.nz(x, y, 16) * 0.16, x, y), 0.3 + k * 0.4);
      });
      f.cada((x, y) => {
        if (y % 64 < 2) f.somar(x, y, y % 64 ? -40 : 22);
      });
      f.mancha(9, 1, 5, (x, y, d) => {
        const c = d > 0.6 ? [112, 78, 60] : [92, 56, 44];
        f.px(x, y, c, 0.4);
      });
    },
    asfalto(f) {
      const pal = paleta('#2b353f', '#333e49', '#3c4751', '#465059', '#525a60', '#636867');
      f.cada((x, y) => {
        const n = f.nz(x, y, 32) * 0.4 + f.nz(x, y, 8) * 0.34 + f.nz(x, y, 2) * 0.22 + f.r() * 0.08;
        f.px(x, y, tom(pal, 0.16 + n * 0.58, x, y), 0.45 + n * 0.14);
      });
      f.trinca(7, 44, (x, y) => f.marcar(x, y));
      for (let k = 0; k < 170; k++) f.px(f.r() * N, f.r() * N, pal[4 + (f.r() < 0.3 ? 1 : 0)], 0.6);
    },
    calcada(f) {
      const pal = paleta('#5a5f62', '#72746f', '#878478', '#9b9583', '#ada58f', '#c0b79f');
      f.cada((x, y) => {
        const u = x & 31,
          v = y & 31,
          q = f.nz((x >> 5) * 32 + 5, (y >> 5) * 32 + 5, 1),
          junta = u === 0 || v === 0;
        const n = f.nz(x, y, 16) * 0.35 + f.nz(x, y, 2) * 0.28 + q * 0.22;
        f.px(
          x,
          y,
          junta ? pal[0] : tom(pal, 0.2 + n * 0.8 + (u === 1 || v === 1 ? 0.12 : 0), x, y),
          junta ? 0.15 : 0.55 + q * 0.12,
        );
      });
      f.trinca(5, 34, (x, y) => f.marcar(x, y));
    },
    terra(f) {
      const pal = paleta('#33302f', '#483d35', '#5c4b3a', '#715c43', '#866e4e', '#9c845e');
      f.cada((x, y) => {
        const n = f.nz(x, y, 32) * 0.35 + f.nz(x, y, 8) * 0.35 + f.nz(x, y, 2) * 0.35;
        f.px(x, y, tom(pal, 0.08 + n * 0.75, x, y), 0.35 + n * 0.3);
      });
      f.mancha(26, 0.8, 1.8, (x, y, d) => f.px(x, y, d > 0.6 ? pal[1] : pal[5], 0.7));
    },
    grama(f) {
      const pal = paleta('#1d3a36', '#284a39', '#365b3a', '#48703e', '#5f8746', '#7c9f50');
      f.cada((x, y) => {
        const n = f.nz(x, y, 32) * 0.3 + f.nz(x, y, 8) * 0.3 + f.nz(x, y >> 1, 2) * 0.45;
        f.px(x, y, tom(pal, 0.02 + n * 0.72, x, y), 0.4 + n * 0.3);
      });
      for (let k = 0; k < 900; k++) {
        const x = f.r() * N,
          y = f.r() * N,
          c = pal[2 + ((f.r() * 4) | 0)];
        f.px(x, y, c, 0.7);
        f.px(x, y + 1, pal[1], 0.45);
      }
    },
    liso(f) {
      f.cada((x, y) => {
        const n = f.nz(x, y, 32) * 0.5 + f.nz(x, y, 8) * 0.5;
        f.px(x, y, tom(NEUTRO, 0.52 + n * 0.3, x, y), 0.5);
      });
    },
    azulejo(f) {
      f.cada((x, y) => {
        const u = x & 3,
          v = y & 3,
          k = f.nz((x >> 2) * 4 + 1, (y >> 2) * 4 + 1, 1);
        if (u === 3 || v === 3) return f.px(x, y, NEUTRO[1], 0.35);
        f.px(x, y, tom(NEUTRO, 0.5 + k * 0.4 + (u === 0 && v === 0 ? 0.25 : 0), x, y), 0.6);
      });
    },
    casca(f) {
      const pal = paleta('#231f23', '#38302c', '#4d4036', '#655442', '#7e6a51');
      f.cada((x, y) => {
        const n = f.nz(x, y >> 2, 2) * 0.6 + f.nz(x, y, 8) * 0.45;
        f.px(x, y, tom(pal, n * 0.9, x, y), 0.3 + n * 0.5);
      });
    },
    ladrilho(f) {
      // ladrilho hidráulico de calçada: quadrados de 9 gomos
      const pal = paleta('#4a4147', '#64545a', '#7d6864', '#947d72', '#aa9482');
      f.cada((x, y) => {
        const u = x & 7,
          v = y & 7,
          k = f.nz((x >> 3) * 8 + 1, (y >> 3) * 8 + 1, 1);
        if (u === 7 || v === 7) return f.px(x, y, pal[0], 0.2);
        const sulco = u % 2 === 1 && v % 2 === 1 ? -0.22 : 0.06;
        f.px(
          x,
          y,
          tom(pal, 0.4 + k * 0.42 + sulco + (((x >> 3) + (y >> 3)) & 1 ? 0.1 : 0), x, y),
          0.55 + sulco,
        );
      });
    },
    portaAco(f) {
      f.cada((x, y) => {
        const v = y & 3,
          k = [0.8, 0.95, 0.55, 0.06][v];
        f.px(x, y, tom(NEUTRO, k * 0.8 + f.nz(x, y, 16) * 0.2, x, y), 0.25 + k * 0.5);
      });
      f.mancha(
        8,
        1,
        5,
        (x, y, d) => (y & 3) !== 3 && f.px(x, y, d > 0.55 ? [120, 88, 66] : [96, 62, 48], 0.5),
      );
    },
    placas(f) {
      // quatro letreiros de 6,4 x 1,6 m (de cima para baixo)
      const l = [
        ['PADARIA', 'ESTRELA DA VILA', '#d8b04a', '#7a2a24', '#fbeec2'],
        ['MERCADINHO', 'DO ITAIM', '#2f6f56', '#f0e2b0', '#f7d35a'],
        ['OFICINA', 'FREIO & MOTOR', '#38557a', '#f3e7c4', '#e4793a'],
        ['BAR E LANCHES', 'SALINAS', '#a33a2c', '#f6e6b8', '#f2c14a'],
      ];
      l.forEach(([a, b, fundo, letra, faixa], n) => {
        const base = hexa(fundo),
          y0 = n * 32;
        for (let y = 0; y < 32; y++)
          for (let x = 0; x < N; x++) {
            const borda = y < 2 || y > 29 || x < 2 || x > N - 3,
              d = (f.nz(x, y0 + y, 8) - 0.5) * 34 + (f.nz(x, y0 + y, 2) - 0.5) * 16;
            f.px(x, y0 + y, borda ? hexa(faixa).map((v) => v * 0.8 + d) : base.map((v) => v + d), 0.5);
          }
        const larg = (t) => [...t].reduce((s, c) => s + (c === ' ' ? 3 : 6), 0);
        // título em dobro
        let x = Math.round((N - larg(a) * (a.length > 10 ? 1 : 2)) / 2);
        const dobro = a.length > 10 ? 1 : 2;
        for (const c of a) {
          const g = LETRAS[c];
          for (const [dx, dy, cc] of [
            [1, 1, [28, 26, 34]],
            [0, 0, hexa(letra)],
          ])
            for (let k = 0; k < 35; k++)
              if (g[k] === '1')
                for (let e = 0; e < dobro * dobro; e++)
                  f.px(
                    x + (k % 5) * dobro + (e % dobro) + dx,
                    y0 + (dobro === 2 ? 4 : 7) + Math.floor(k / 5) * dobro + ((e / dobro) | 0) + dy,
                    cc,
                    0.6,
                  );
          x += (c === ' ' ? 3 : 6) * dobro;
        }
        escrever(f, b, Math.round((N - larg(b)) / 2), y0 + 21, hexa(faixa), [28, 26, 34]);
      });
      f.mancha(12, 1, 4, (x, y, d) => f.somar(x, y, d > 0.6 ? -20 : -48));
    },
    entulho(f) {
      const pal = paleta('#38363a', '#544c47', '#706358', '#8d7c6a', '#a8957e');
      f.cada((x, y) => f.px(x, y, tom(pal, f.nz(x, y, 4) * 0.5, x, y), 0.3));
      f.mancha(90, 1, 3, (x, y, d) =>
        f.px(x, y, d > 0.7 ? pal[0] : tom(pal, 0.5 + f.nz(x, y, 8) * 0.6, x | 0, y | 0), 0.7),
      );
      f.mancha(26, 1, 2.4, (x, y, d) => f.px(x, y, d > 0.65 ? [96, 46, 34] : [168, 88, 56], 0.75));
    },
    // ---- daqui para baixo a transparência vaza
    grade(f) {
      f.cada((x, y) => {
        const u = x & 3,
          h = y % 32;
        const cheio = u === 1 || h === 2 || h === 29;
        f.px(x, y, h === 2 || h === 29 ? NEUTRO[4] : NEUTRO[3], 0.5, cheio ? 255 : 0);
      });
    },
    gradeX(f) {
      // portão de ferro com losangos no meio e chapa embaixo
      f.cada((x, y) => {
        const u = x & 7,
          h = mod(-y - 1, 64), // altura a partir do chão, em pixels
          chapa = h < 14,
          quadro = h === 14 || h === 28 || h === 43 || h === 0 || x % 32 === 0,
          dia = h > 14 && h < 28 && (u === mod(h - 14, 8) || u === mod(28 - h, 8)),
          vara = h > 28 && h < 46 && (x & 3) === 1;
        const cheio = chapa || quadro || dia || vara;
        f.px(
          x,
          y,
          chapa ? tom(NEUTRO, 0.45 + (u === 0 ? -0.4 : f.nz(x, y, 8) * 0.3), x, y) : NEUTRO[4],
          0.5,
          cheio && h < 47 ? 255 : 0,
        );
      });
    },
    tela(f) {
      f.cada((x, y) => {
        const cheio = (x + y) % 6 === 0 || mod(x - y, 6) === 0;
        f.px(x, y, NEUTRO[4], 0.5, cheio ? 255 : 0);
      });
    },
    rodas(f) {
      // quatro rodas de 32 px (calota, aro de ferro, sem calota, furada)
      for (let n = 0; n < 16; n++) {
        const cx = (n % 4) * 32 + 15.5,
          cy = (n >> 2) * 32 + 15.5,
          tipo = n % 4;
        for (let y = -16; y < 16; y++)
          for (let x = -16; x < 16; x++) {
            const d = Math.hypot(x + 0.5, y + 0.5),
              a = Math.atan2(y + 0.5, x + 0.5);
            let c = [34, 37, 44],
              al = d < 15.6 ? 255 : 0;
            if (d > 13.5) c = [24, 26, 33];
            else if (d < 9.5) {
              const raio = Math.cos(a * (tipo === 1 ? 8 : 5)) > 0.1;
              c = tipo === 2 ? (d > 8 ? [84, 60, 50] : [58, 44, 42]) : raio ? [142, 144, 142] : [82, 86, 92];
              if (d > 8.4) c = tipo === 2 ? [48, 38, 38] : [116, 118, 118];
              if (d < 2.4) c = [54, 56, 62];
            }
            f.px(cx + x + 0.5, cy + y + 0.5, c, d < 9.5 ? 0.6 : 0.4, al);
          }
      }
    },
    cartaz(f) {
      // cartazes colados e rabiscos de parede, 32 x 32 px cada
      f.cada((x, y) => f.px(x, y, [0, 0, 0], 0.5, 0));
      const papel = ['#d9d0b4', '#c7b88f', '#cfc6b8', '#b9a67c'],
        tinta = ['#8a2f2a', '#2c4a63', '#2b2b33', '#6b5a24'];
      for (let n = 0; n < 8; n++) {
        const x0 = (n % 4) * 32,
          y0 = (n >> 2) * 32,
          p = hexa(papel[n % 4]),
          t = hexa(tinta[(n * 3) % 4]);
        for (let y = 3; y < 29; y++)
          for (let x = 6; x < 26; x++) {
            const rasgo = f.nz(x0 + x, y0 + y, 4) + (Math.min(x - 6, 25 - x, y - 3, 28 - y) < 3 ? -0.3 : 0.2);
            if (rasgo < 0.34) continue;
            const linha =
              (y % 5 < 2 && y > 14) || (y > 5 && y < 13 && Math.hypot(x - 15.5, (y - 9) * 1.4) < 5.5);
            f.px(
              x0 + x,
              y0 + y,
              (linha ? t : p).map((v) => v + (f.nz(x, y, 2) - 0.5) * 24),
              0.55,
            );
          }
      }
      const spray = ['#23232b', '#7f2434', '#1f3f66', '#23232b'];
      for (let n = 0; n < 8; n++) {
        const x0 = (n % 4) * 32,
          y0 = 64 + (n >> 2) * 32,
          c = hexa(spray[n % 4]);
        // letras altas e pontudas, sem dizer nada
        for (let l = 0; l < 4; l++) {
          const bx = x0 + 3 + l * 7,
            pts = [
              [0, 24],
              [f.r() * 3, 6],
              [5, 4 + f.r() * 8],
              [f.r() * 4, 15],
              [5, 24 - f.r() * 6],
            ];
          for (let k = 1; k < pts.length; k++)
            for (let t = 0; t <= 1; t += 0.03) {
              const x = bx + pts[k - 1][0] + (pts[k][0] - pts[k - 1][0]) * t,
                y = y0 + 3 + pts[k - 1][1] + (pts[k][1] - pts[k - 1][1]) * t;
              f.px(x, y, c, 0.5);
              f.px(x + 1, y, c, 0.5);
            }
        }
      }
    },
  };

  /** Pinta todas as camadas. Devolve cor (com transparência) e relevo já como normais. */
  function acabamentos() {
    const n = NOMES.length,
      cor = new Uint8Array(N * N * 4 * n),
      rel = new Uint8Array(N * N * 4 * n);
    NOMES.forEach((nome, k) => {
      const f = folha(4001 + k * 77);
      pintar[nome](f);
      cor.set(f.cor, k * N * N * 4);
      const h = (x, y) => f.alt[mod(y, N) * N + mod(x, N)];
      for (let y = 0; y < N; y++)
        for (let x = 0; x < N; x++) {
          const i = (k * N * N + y * N + x) * 4,
            dx = (h(x - 1, y) - h(x + 1, y)) * 2.1,
            dy = (h(x, y - 1) - h(x, y + 1)) * 2.1,
            m = 1 / Math.hypot(dx, dy, 1);
          rel[i] = (dx * m * 0.5 + 0.5) * 255;
          rel[i + 1] = (-dy * m * 0.5 + 0.5) * 255;
          rel[i + 2] = (m * 0.5 + 0.5) * 255;
          rel[i + 3] = 255;
        }
    });
    // na textura o V cresce para cima; as folhas são pintadas de cima para baixo
    const virar = (d) => {
      const linha = N * 4,
        t = new Uint8Array(linha);
      for (let k = 0; k < n; k++)
        for (let y = 0; y < N / 2; y++) {
          const a = (k * N + y) * linha,
            b = (k * N + N - 1 - y) * linha;
          t.set(d.subarray(a, a + linha));
          d.copyWithin(a, b, b + linha);
          d.set(t, b);
        }
      return d;
    };
    return { cor: virar(cor), rel: virar(rel), n };
  }

  // ------------------------------------------------------------ plantas
  // A folha das plantas guarda só o "tom" (do escuro ao claro). A cor sai de uma das
  // escalas abaixo e a luz empurra o tom para cima ou para baixo, como numa paleta.
  const ESCALAS = [
    ['#0e2c36', '#13433f', '#1c5c42', '#307a41', '#559840', '#86b745', '#b7cf52', '#dfe67c'], // mato
    ['#0a232e', '#0f3638', '#164d3e', '#24683f', '#3d8543', '#61a048', '#8fbb55', '#c2d576'], // copa
    ['#26302f', '#3f4630', '#625f33', '#8a7f3a', '#b19c47', '#d2bd5f', '#ebdc8a', '#fbf4bd'], // capim seco
    ['#08272f', '#0d3d38', '#13573c', '#1c733d', '#319141', '#57ae48', '#8cca5c', '#c8e688'], // hera
    ['#2f1236', '#55194d', '#841f61', '#b32c70', '#d84684', '#f0719e', '#fba5bd', '#ffd9e0'], // primavera
    ['#40301e', '#6d4a18', '#a06b16', '#cd931d', '#ebb92c', '#f8d54a', '#fdea82', '#fff8c4'], // ipê
    ['#1d1e25', '#33292a', '#4e3a2d', '#6b4f34', '#8b6a41', '#ab8854', '#c9a970', '#e3cb98'], // seco
    ['#2b3b48', '#4d6570', '#7b929a', '#a6b8ba', '#c9d4d0', '#e2e8df', '#f3f5ea', '#ffffff'], // flor branca
  ];
  const CELULA = 32,
    PLANTAS = {
      copa: [0, 0, 1, 1],
      copa2: [1, 0, 1, 1],
      copa3: [2, 0, 1, 1],
      hera: [3, 0, 1, 1],
      hera2: [4, 0, 1, 1],
      flor: [5, 0, 1, 1],
      fronde: [6, 0, 2, 1],
      mato: [0, 1, 1, 1],
      mato2: [1, 1, 1, 1],
      mato3: [2, 1, 1, 1],
      capim: [3, 1, 1, 1],
      capim2: [4, 1, 1, 1],
      samambaia: [5, 1, 1, 1],
      banana: [6, 1, 1, 2],
      mamona: [7, 1, 1, 1],
      rasteira: [0, 2, 1, 1],
      florzinha: [1, 2, 1, 1],
      cipo: [2, 2, 1, 1],
      seca: [3, 2, 1, 1],
      galho: [4, 2, 1, 1],
    };
  function plantas() {
    const L = CELULA * 8,
      A = CELULA * 4,
      d = new Uint8Array(L * A * 4),
      r = rng(911);
    // R = tom, G = 255 quando é flor (usa a escala das flores), A = recorte
    const cel = (nome, f) => {
      const [cx, cy, cw, ch] = PLANTAS[nome],
        w = cw * CELULA,
        h = ch * CELULA;
      f((x, y, t, flor = 0) => {
        x = Math.round(x);
        y = Math.round(y);
        if (x < 0 || y < 0 || x >= w || y >= h) return;
        const i = ((A - 1 - (cy * CELULA + y)) * L + cx * CELULA + x) * 4;
        d[i] = Math.max(0, Math.min(255, t * 255));
        d[i + 1] = flor * 255;
        d[i + 3] = 255;
      });
    };
    /** Folhinha: quadradinho com ponta clara e base escura. */
    const folhinha = (p, x, y, t, tam) => {
      const dir = r() < 0.5 ? 1 : -1;
      for (let k = 0; k < tam; k++) {
        p(x + dir * k, y + (k >> 1), t + (k === 0 ? 0.16 : -0.05 * k));
        p(x + dir * k, y + (k >> 1) + 1, t - 0.2);
      }
    };
    const tufo = (nome, n, tam, buraco) =>
      cel(nome, (p) => {
        const l = [];
        for (let k = 0; k < n; k++) {
          const a = r() * 6.28,
            q = Math.sqrt(r()) * 13.2;
          l.push([16 + Math.cos(a) * q, 15.5 + Math.sin(a) * q * 0.92]);
        }
        // de baixo (escuro) para cima (claro): já nasce com volume
        l.sort((a, b) => b[1] - a[1]);
        for (const [x, y] of l) {
          if (r() < buraco) continue;
          const t = 0.62 - ((y - 3) / 26) * 0.44 + (r() - 0.5) * 0.2;
          folhinha(p, x, y, t, tam);
        }
      });
    tufo('copa', 190, 3, 0);
    tufo('copa2', 150, 4, 0);
    tufo('copa3', 120, 3, 0.1);
    tufo('hera', 130, 3, 0);
    tufo('hera2', 90, 3, 0.1);
    tufo('flor', 170, 2, 0);
    tufo('seca', 80, 2, 0.2);
    cel('hera2', (p) => {
      for (let k = 0; k < 7; k++) {
        const x = 6 + r() * 20,
          y = 5 + r() * 20;
        for (const [a, b] of [
          [0, 0],
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ])
          p(x + a, y + b, a || b ? 0.86 : 0.55, 1);
      }
    });
    /** Mato: lâminas largas com a ponta quadrada e clara. */
    const mato = (nome, n, alto, larg, curva) =>
      cel(nome, (p) => {
        const l = [];
        for (let k = 0; k < n; k++) l.push([2 + r() * 28, alto * (0.42 + r() * 0.58)]);
        l.sort((a, b) => b[1] - a[1]);
        for (const [x, h] of l) {
          const c = (r() - 0.5) * curva,
            w = r() < 0.6 ? larg : larg - 1,
            m = (r() - 0.5) * 0.14;
          for (let y = 0; y < h; y++) {
            const q = y / h,
              xx = x + c * q * q;
            for (let a = 0; a < Math.max(1, w); a++)
              p(xx + a, 31 - y, y > h - 2.2 ? 0.7 + m : 0.12 + q * 0.42 + m + (a ? -0.05 : 0));
          }
        }
      });
    mato('mato', 24, 15, 2, 5);
    mato('mato2', 20, 20, 2, 6);
    mato('mato3', 26, 10, 2, 3);
    mato('capim', 17, 27, 1, 9);
    mato('capim2', 13, 31, 1, 10);
    cel('capim2', (p) => {
      for (let k = 0; k < 6; k++) {
        const x = 4 + r() * 24;
        for (let y = 0; y < 5; y++) p(x + (y & 1), 1 + y + r() * 4, 0.9 - y * 0.05);
      }
    });
    cel('rasteira', (p) => {
      for (let k = 0; k < 34; k++) {
        const x = 2 + r() * 28,
          y = 20 + r() * 10;
        folhinha(p, x, y, 0.66 - (y - 20) * 0.03 + r() * 0.12, 3);
      }
    });
    cel('florzinha', (p) => {
      for (let k = 0; k < 11; k++) {
        const x = 4 + r() * 24,
          h = 6 + r() * 12;
        for (let y = 0; y < h; y++) p(x, 31 - y, 0.2 + (y / h) * 0.3);
        folhinha(p, x, 31 - h * 0.4, 0.5, 3);
        p(x, 31 - h, 0.92, 1);
        p(x + 1, 31 - h, 0.8, 1);
        p(x, 30 - h, 0.98, 1);
        p(x + 1, 30 - h, 0.9, 1);
      }
    });
    /** Folha comprida com nervura, saindo do pé. */
    const pena = (p, x, y, ang, comp, larg, cai, franja) => {
      for (let k = 0; k < comp; k++) {
        const q = k / comp,
          cx = x + Math.cos(ang) * k,
          cy = y - Math.sin(ang) * k + cai * q * q * comp,
          w = larg * Math.sin(Math.min(1, q * 1.25 + 0.12) * Math.PI * 0.92);
        for (let v = -w; v <= w; v++) {
          if (franja && (k + (v < 0 ? 1 : 0)) % franja === 0 && Math.abs(v) > 0.8) continue;
          const nx = Math.sin(ang),
            ny = Math.cos(ang);
          p(cx + nx * v, cy + ny * v, Math.abs(v) < 0.6 ? 0.8 : 0.34 + q * 0.2 + (v < 0 ? 0.18 : -0.06));
        }
      }
    };
    cel('samambaia', (p) => {
      for (const a of [2.7, 0.45, 2.2, 0.95, 1.57])
        pena(p, 16, 30, a, 17 + r() * 3, 3, a > 1.2 && a < 2 ? 0 : 0.5, 2);
    });
    cel('mamona', (p) => {
      for (let y = 8; y < 32; y++) p(16, y, 0.3);
      for (const [a, b, c] of [
        [8, 12, 6],
        [23, 10, 6],
        [16, 6, 6],
        [9, 21, 5],
        [24, 20, 5],
      ])
        for (let k = 0; k < 7; k++) pena(p, a, b, (k * 6.28) / 7, c, 1.3, 0.1, 0);
    });
    cel('banana', (p) => {
      for (let y = 34; y < 64; y++)
        for (let x = 14; x < 19; x++) p(x + (y > 56 ? 0 : 0), y, x === 14 ? 0.62 : 0.42 - (x - 14) * 0.05);
      for (const [a, c, k] of [
        [2.55, 21, 0.62],
        [0.6, 21, 0.62],
        [2.05, 27, 0.3],
        [1.1, 27, 0.3],
        [1.55, 31, 0.03],
      ])
        pena(p, 16, 36, a, c, 3.6, k, 7);
    });
    cel('fronde', (p) => {
      for (let k = 0; k < 60; k++) {
        const y = 8 + (k * k) / 240;
        p(k + 2, y, 0.62);
        const w = Math.sin(Math.min(1, k / 50) * 2.7) * 9;
        for (let v = 1; v < w; v++) {
          if (k % 3 === 0) continue;
          p(k + 2 - v * 0.35, y + v, 0.44 - v * 0.02);
          if (v < w * 0.6) p(k + 2 - v * 0.4, y - v * 0.7, 0.66 - v * 0.02);
        }
      }
    });
    cel('cipo', (p) => {
      for (let k = 0; k < 7; k++) {
        const x = 3 + k * 4 + r() * 2,
          h = 12 + r() * 19;
        for (let y = 0; y < h; y++) {
          p(x + Math.sin(y * 0.4 + k) * 0.8, y, 0.3);
          if (y % 3 === 0) folhinha(p, x, y, 0.6 - (y / 31) * 0.2 + r() * 0.1, 3);
        }
      }
    });
    cel('galho', (p) => {
      const ramo = (x, y, a, c, w) => {
        for (let k = 0; k < c; k++) {
          for (let q = 0; q < w; q++) p(x + q, y, q ? 0.3 : 0.5);
          x += Math.cos(a);
          y -= Math.sin(a);
          a += (r() - 0.5) * 0.3;
        }
        if (c > 5) for (const s of [-0.6, 0.5]) ramo(x, y, a + s, c * 0.62, 1);
      };
      ramo(16, 31, 1.57, 11, 2);
    });
    return { d, L, A };
  }
  /** Onde fica uma planta na folha: [u0, v0, u1, v1]. */
  function recorte(nome) {
    const [x, y, w, h] = PLANTAS[nome],
      L = CELULA * 8,
      A = CELULA * 4;
    return [
      (x * CELULA) / L,
      1 - ((y + h) * CELULA) / A,
      ((x + w) * CELULA) / L,
      1 - (y * CELULA) / A,
      (w * CELULA) / DENS,
      (h * CELULA) / DENS,
    ];
  }

  // ------------------------------------------------------------ envio para a placa
  let feito = null;
  function criar() {
    if (feito) return feito;
    const T = THREE,
      { cor, rel, n } = acabamentos();
    const pilha = (dados, anis) => {
      const t = new T.DataArrayTexture(dados, N, N, n);
      t.format = T.RGBAFormat;
      t.type = T.UnsignedByteType;
      t.wrapS = t.wrapT = T.RepeatWrapping;
      t.magFilter = T.NearestFilter; // pixel puro
      t.minFilter = T.NearestMipmapLinearFilter;
      t.generateMipmaps = true;
      t.anisotropy = anis;
      t.needsUpdate = true;
      return t;
    };
    const chapa = (dados, w, h, filtro, repete) => {
      const t = new T.DataTexture(dados, w, h, T.RGBAFormat, T.UnsignedByteType);
      t.magFilter = t.minFilter = filtro;
      t.wrapS = t.wrapT = repete ? T.RepeatWrapping : T.ClampToEdgeWrapping;
      t.needsUpdate = true;
      return t;
    };
    const p = plantas();
    const esc = new Uint8Array(8 * ESCALAS.length * 4);
    ESCALAS.forEach((l, j) => l.forEach((h, i) => esc.set([...hexa(h), 255], (j * 8 + i) * 4)));
    // ruído de uso geral: manchas grandes, médias, pontilhado e veios
    const rn = ruidoDe(51),
      rn2 = ruidoDe(87),
      rr = rng(5),
      ru = new Uint8Array(N * N * 4);
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        const i = (y * N + x) * 4;
        ru[i] = (rn(x, y, 32) * 0.5 + rn(x, y, 16) * 0.3 + rn(x, y, 8) * 0.2) * 255;
        ru[i + 1] = (rn2(x, y, 16) * 0.5 + rn2(x, y, 8) * 0.3 + rn2(x, y, 4) * 0.2) * 255;
        ru[i + 2] = rr() * 255;
        ru[i + 3] = (rn(x, y, 8) * 0.6 + rn2(x, y, 4) * 0.4) * 255;
      }
    feito = {
      cor: pilha(cor, 4),
      rel: pilha(rel, 4),
      plantas: chapa(p.d, p.L, p.A, T.NearestFilter, false),
      escalas: chapa(esc, 8, ESCALAS.length, T.NearestFilter, false),
      ruido: chapa(ru, N, N, T.LinearFilter, true),
    };
    return feito;
  }

  return { N, DENS, LADO, CAMADA, RECORTE, ESCALAS, criar, recorte, acabamentos, plantas };
})();

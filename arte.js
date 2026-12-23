'use strict';
// Modelos 3D do Várzea 360: pessoas, zumbis, veículos, itens, cargas e portas.
// Cada modelo é uma lista de faces [vértices, cor, material, osso]. x é a largura,
// y aponta para a frente e z para cima, em metros. Usado pela cena.js e pelo
// tools/sprites.py, que gera os ícones da pasta sprites/.
const art = (() => {
  function rgb(s) {
    return typeof s === 'string' ? [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16) / 255) : s;
  }
  function tint(s, k) {
    return rgb(s).map((v) => Math.max(0, Math.min(1, v * k)));
  }
  function quad(m, a, b, c, d, col, material = 1) {
    m.push([[a, b, c, d], rgb(col), material]);
  }
  function box(m, x, y, z, w, l, h, col, material = 1) {
    const a = [x - w / 2, y - l / 2, z],
      b = [x + w / 2, y - l / 2, z],
      c = [x + w / 2, y + l / 2, z],
      d = [x - w / 2, y + l / 2, z];
    const [A, B, C, D] = [a, b, c, d].map((q) => [q[0], q[1], z + h]);
    quad(m, a, b, B, A, tint(col, 0.78), material);
    quad(m, b, c, C, B, tint(col, 0.87), material);
    quad(m, c, d, D, C, tint(col, 0.95), material);
    quad(m, d, a, A, D, tint(col, 0.71), material);
    quad(m, A, B, C, D, tint(col, 1.12), material);
  }
  function ring(m, x, y, z, rx, ry, h, col, n = 8) {
    const p = Array.from({ length: n }, (_, i) => [
      x + rx * Math.cos((i * Math.PI * 2) / n),
      y + ry * Math.sin((i * Math.PI * 2) / n),
      z,
    ]);
    const top = p.map(([x, y]) => [x, y, z + h]);
    for (let i = 0; i < n; i++) {
      let j = (i + 1) % n;
      quad(m, p[i], p[j], top[j], top[i], tint(col, 0.72 + ((i % n) / n) * 0.31));
    }
    for (let i = 1; i < n - 1; i++) m.push([[top[0], top[i], top[i + 1]], tint(col, 1.1), 1]);
  }
  function noise(seed) {
    return () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
      return (seed >>> 0) / 4294967296;
    };
  }
  const actors = [
    ['Xavier', 1.9, '#ad7454', '#555749', '#303a3c', 'curl', 'pack', 0.91],
    ['Leandro', 1.8, '#bd8767', '#803f3b', '#40434d', 'shag', 'glasses', 1],
    ['Mecânico', 1.83, '#906856', '#47696f', '#37464f', 'short', 'overalls', 1],
    ['Enfermeira', 1.67, '#b59375', '#9fa99b', '#4f686c', 'bun', 'badge', 0.88],
    ['Executivo', 1.89, '#a68b62', '#55535c', '#444047', 'short', 'tie', 0.92],
    ['Corredora', 1.72, '#976e54', '#9e5148', '#3e5a65', 'pony', 'shorts', 0.8],
    ['Feirante', 1.64, '#956c51', '#b8a367', '#605740', 'cap', 'apron', 1.18],
    ['Idosa', 1.56, '#b19f89', '#8c7c95', '#685f53', 'gray', 'skirt', 1.1],
    ['Carteiro', 1.78, '#725543', '#9c894f', '#4b5863', 'cap', 'pack', 0.9],
    ['Estudante', 1.63, '#a1806b', '#787888', '#544b68', 'long', 'pack', 0.81],
    ['Pedreiro', 1.92, '#9b775c', '#97836e', '#55615c', 'bald', 'shorts', 1.17],
    ['Motociclista', 1.74, '#966f56', '#665c63', '#454853', 'helm', 'badge', 0.95],
    ['Cozinheiro', 1.71, '#ba9172', '#bcb498', '#635d50', 'short', 'apron', 1.19],
    ['Segurança', 1.86, '#735446', '#55796a', '#465650', 'long', 'badge', 1.02],
    ['Aposentado', 1.59, '#b29c83', '#8b7b60', '#596062', 'gray', 'pack', 0.97],
    ['Jardineira', 1.7, '#8a604c', '#758550', '#566856', 'cap', 'overalls', 0.83],
    ['Entregador', 1.75, '#9d7d63', '#a18150', '#4f6671', 'hood', 'pack', 0.86],
  ];
  // Ossos do boneco: 0 corpo, 1 e 2 pernas, 3 braço direito, 4 braço esquerdo.
  // O giro de cada um é feito na placa de vídeo (cena.js), por isso o modelo é um só.
  // O item na mão aponta para baixo com o braço solto e para a frente com ele erguido.
  function actor(idx, opt = {}) {
    const { zumbi = false, item = '' } = opt;
    const [name, h, skin0, jacket0, pants, hair, kit, shape] = actors[idx],
      m = [],
      r = noise(820 + idx);
    let osso = 0;
    const skin = zumbi ? misturar(skin0, '#7d8c62', 0.68) : skin0,
      jacket = zumbi ? misturar(jacket0, '#4c4a3d', 0.32) : jacket0;
    const q = (x, y, z, w, l, k, c) => {
      const n = m.length;
      box(m, x * shape, y, z * h, w * shape, l, k * h, c);
      for (let i = n; i < m.length; i++) m[i][3] = osso;
    };
    for (const k of [-1, 1]) {
      osso = k < 0 ? 1 : 2;
      q(k * 0.097, 0, 0.028, 0.145, 0.257, 0.087, '#333534');
      q(k * 0.097, 0.013, 0.012, 0.151, 0.267, 0.022, '#b5ac92');
      q(k * 0.094, 0, 0.1, 0.137, 0.151, 0.28, pants);
      q(k * 0.085, 0, 0.32, 0.151, 0.177, 0.16, pants);
      q(k * 0.094, 0.077, 0.24, 0.11, 0.012, 0.1, tint(pants, 0.84));
      q(k * 0.098, 0.03, 0.105, 0.095, 0.018, 0.012, '#aaa38d');
      if (kit === 'shorts') {
        q(k * 0.094, 0.002, 0.13, 0.139, 0.153, 0.14, skin);
      }
    }
    osso = 0;
    if (kit === 'skirt') q(0, 0, 0.34, 0.37, 0.235, 0.185, '#776662');
    q(0, 0, 0.46, 0.345, 0.226, 0.282, jacket);
    q(0, 0.115, 0.49, 0.26, 0.014, 0.185, tint(jacket, 1.12));
    q(0, 0.125, 0.48, 0.022, 0.017, 0.242, '#3f4037');
    for (const k of [-1, 1]) {
      osso = k < 0 ? 3 : 4;
      q(k * 0.212, 0, 0.55, 0.115, 0.132, 0.175, jacket);
      q(k * 0.222, 0.029, 0.455, 0.106, 0.113, 0.151, zumbi ? tint(jacket, 0.81) : jacket);
      q(k * 0.222, 0.053, 0.43, 0.081, 0.089, 0.062, skin);
      osso = 0;
      q(k * 0.102, 0.127, 0.55, 0.095, 0.02, 0.058, tint(jacket, 0.79));
      q(k * 0.102, 0.14, 0.598, 0.092, 0.011, 0.012, tint(jacket, 1.26));
    }
    if (kit === 'apron' || kit === 'overalls')
      q(0, 0.127, 0.45, 0.237, 0.027, 0.211, kit === 'apron' ? '#b9aa8c' : pants);
    if (kit === 'tie') q(0, 0.143, 0.55, 0.057, 0.02, 0.143, '#a28b65');
    if (kit === 'badge') q(0.09, 0.142, 0.628, 0.045, 0.016, 0.036, '#c9bb91');
    if (kit === 'pack' || idx < 2) {
      q(0, -0.155, 0.475, 0.275, 0.182, 0.255, idx === 1 ? '#4d6d6a' : '#69523b');
      q(0, -0.259, 0.52, 0.22, 0.026, 0.122, '#79694d');
      for (const k of [-1, 1]) q(k * 0.112, 0.132, 0.546, 0.034, 0.024, 0.181, '#a08d64');
    }
    q(0, 0.012, 0.727, 0.109, 0.11, 0.091, skin);
    ring(m, 0, 0.009, h * 0.776, 0.135 * shape, 0.114, h * 0.16, skin, 8);
    q(0, 0.108, 0.819, 0.155, 0.042, 0.101, skin);
    for (const k of [-1, 1]) {
      q(k * 0.071, 0.134, 0.874, 0.052, 0.018, 0.015, zumbi ? '#d9dba0' : '#f3e7d6');
      q(k * 0.063, 0.145, 0.874, 0.02, 0.01, 0.013, '#373333');
      q(k * 0.069, 0.137, 0.894, 0.058, 0.012, 0.014, '#4b382e');
      q(k * 0.124, 0.012, 0.841, 0.029, 0.06, 0.044, skin);
      if (idx === 0) q(k * 0.136, 0.034, 0.834, 0.016, 0.023, 0.013, '#e0bf79');
    }
    q(0, 0.146, 0.847, 0.037, 0.035, 0.031, tint(skin, 1.14));
    q(0, 0.138, 0.82, 0.075, 0.014, 0.015, zumbi ? '#4a201b' : '#584036');
    if (idx < 2) {
      q(0, 0.145, 0.838, 0.113, 0.012, 0.015, '#382a25');
      q(0, 0.135, 0.799, 0.064, 0.016, 0.02, '#3c2e29');
    }
    const hc = hair === 'gray' ? '#8d8b81' : hair === 'helm' ? '#4a5357' : '#322926';
    if (hair !== 'bald') {
      ring(m, 0, -0.005, h * 0.902, 0.147 * shape, 0.12, h * 0.069, hc);
      if (hair === 'curl' || hair === 'shag')
        for (let n = 0; n < 23; n++) {
          const a = r() * 6.283,
            d = Math.sqrt(r()),
            xx = Math.cos(a) * 0.132 * d,
            yy = Math.sin(a) * 0.107 * d;
          q(
            xx,
            yy,
            0.946 + r() * 0.023,
            0.048 + r() * 0.037,
            0.048 + r() * 0.03,
            0.023,
            tint(hc, 0.82 + r() * 0.65),
          );
        }
      if (['long', 'shag', 'hood'].includes(hair)) q(0, -0.071, 0.8, 0.257, 0.13, 0.135, hc);
      if (hair === 'bun' || hair === 'pony') q(0, -0.133, 0.871, 0.098, 0.098, 0.104, hc);
      if (hair === 'cap') {
        q(0, 0.113, 0.922, 0.233, 0.145, 0.025, '#8d825c');
        q(0, 0, 0.922, 0.251, 0.243, 0.064, '#77694d');
      }
      if (hair === 'helm') q(0, 0.114, 0.876, 0.224, 0.044, 0.068, '#617f82');
    }
    if (kit === 'glasses') {
      for (const k of [-1, 1]) {
        for (const v of [-1, 1]) {
          q(k * 0.061, 0.153, 0.877 + v * 0.018, 0.095, 0.014, 0.008, '#322e2c');
          q(k * 0.061 + v * 0.048, 0.153, 0.86, 0.009, 0.014, 0.036, '#322e2c');
        }
      }
      q(0, 0.154, 0.883, 0.04, 0.014, 0.011, '#322e2c');
      for (let i = 0; i < 3; i++) q(0, 0.128, 0.57 + i * 0.054, 0.25, 0.012, 0.026, '#a14e44');
    }
    if (zumbi) {
      // roupa rasgada e feridas
      q(0.07, 0.128, 0.6, 0.1, 0.012, 0.075, '#5e1f1a');
      q(-0.09, 0.129, 0.5, 0.07, 0.012, 0.05, '#74302a');
      q(0.05, 0.146, 0.8, 0.05, 0.012, 0.045, '#6a221c');
      q(-0.1, -0.115, 0.55, 0.09, 0.014, 0.09, '#4f1b17');
    }
    if (item) {
      osso = 3;
      const mao = [-0.222 * shape, 0.05, 0.445 * h];
      for (const [v, col, mat] of objects[item].mesh)
        m.push([v.map(([x, y, z]) => [mao[0] + x, mao[1] + z - 0.06, mao[2] - y + 0.05]), col, mat, osso]);
    }
    return m;
  }
  function misturar(a, b, k) {
    const A = rgb(a),
      B = rgb(b);
    return A.map((v, i) => v + (B[i] - v) * k);
  }
  const vehicles = [
    ['Hatch quadrado', 3.78, 1.63, 1.46, '#85947f', 'hatch'],
    ['Hatch compacto', 3.89, 1.66, 1.49, '#a05a48', 'hatch'],
    ['Sedã prata', 4.51, 1.75, 1.45, '#a3aaa7', 'sedan'],
    ['Perua azul', 4.43, 1.74, 1.54, '#547889', 'wagon'],
    ['Picape de serviço', 4.58, 1.81, 1.63, '#a98750', 'pickup'],
    ['Sedã quadrado', 4.58, 1.76, 1.44, '#718872', 'sedan'],
    ['Utilitário', 4.37, 1.85, 1.79, '#777764', 'wagon'],
    ['Cupê vinho', 4.24, 1.74, 1.32, '#76525e', 'coupe'],
    ['Hatch azul', 3.73, 1.63, 1.52, '#536c90', 'hatch'],
    ['Picape curta', 4.19, 1.72, 1.53, '#8b7565', 'pickup'],
    ['Van antiga', 4.51, 1.85, 2.09, '#c1ad86', 'van'],
    ['Furgão teto alto', 6.22, 2.03, 2.66, '#a0a8a0', 'cargo'],
    ['Van escolar', 5.42, 1.94, 2.36, '#c7a14e', 'school'],
    ['Micro-ônibus', 7.1, 2.22, 2.85, '#6d9290', 'micro'],
    ['Ônibus urbano', 10.55, 2.55, 3.22, '#beb69e', 'bus'],
  ];
  function vehicle(i, wreck = false) {
    const [name, l, w, h, col, kind] = vehicles[i],
      m = [],
      r = noise(i + 8801),
      z0 = 0.32,
      tall = i >= 10,
      bus = i >= 13,
      hood = h * (tall ? 0.36 : 0.54),
      ax = w / 2,
      e = -l / 2,
      f = l / 2,
      glass = '#455d65';
    box(m, 0, 0, z0, w, l, hood - z0, col);
    box(m, 0, f - 0.04, 0.25, w + 0.04, 0.16, 0.14, '#495052');
    box(m, 0, e + 0.05, 0.24, w + 0.03, 0.14, 0.15, '#555550');
    const a = e + l * (kind === 'pickup' ? 0.39 : kind === 'sedan' ? 0.19 : 0.035),
      b = f - l * (bus ? 0.038 : tall ? 0.12 : 0.21),
      t = hood;
    const sw = w * 0.46,
      rise = h - t;
    const lo = [
        [-sw, a, t],
        [sw, a, t],
        [sw, b, t],
        [-sw, b, t],
      ],
      hi = [
        [-sw * 0.93, a + (tall ? 0.02 : 0.25), h],
        [sw * 0.93, a + (tall ? 0.02 : 0.25), h],
        [sw * 0.93, b - (tall ? 0.1 : 0.48), h],
        [-sw * 0.93, b - (tall ? 0.1 : 0.48), h],
      ];
    for (let j = 0; j < 4; j++)
      quad(m, lo[j], lo[(j + 1) % 4], hi[(j + 1) % 4], hi[j], j === 2 ? glass : tint(col, 0.89));
    quad(m, ...hi, tint(col, 1.16), 2);
    const nw = bus ? Math.floor(l / 1.45) : tall ? 3 : 2;
    for (const k of [-1, 1]) {
      for (let j = 0; j < nw; j++) {
        const u = a + ((b - a) * j) / nw + 0.09,
          v = a + ((b - a) * (j + 1)) / nw - 0.11,
          z = t + rise * 0.14,
          top = h - rise * 0.15,
          x = k * (sw + 0.012),
          tx = k * (sw * 0.95 + 0.013);
        if (kind !== 'cargo' || j === nw - 1) {
          quad(m, [x, u, z], [x, v, z], [tx, v - (tall ? 0.07 : 0.28), top], [tx, u + 0.06, top], glass, 3);
          box(m, tx, (u + v) / 2, top - 0.043, 0.019, Math.max(0.06, v - u - 0.26), 0.035, '#779597');
        }
        box(m, k * (ax + 0.008), v - 0.12, t - 0.14, 0.021, 0.16, 0.043, '#b6ab91');
        box(m, k * (ax + 0.013), u, (z0 + t) * 0.5, 0.017, 0.023, t * 0.38, '#4b534d');
      }
      box(m, k * (ax + 0.014), 0, 0.47, 0.022, l * 0.96, 0.074, bus ? '#536f58' : '#515650');
      box(m, k * (ax + 0.12), b - 0.28, t + 0.09, 0.16, 0.17, 0.103, '#475453');
      for (const u of [e + l * 0.23, f - l * 0.23]) {
        const rad = bus ? 0.46 : tall ? 0.37 : 0.3,
          xx = k * (ax + 0.013),
          yy = u,
          zz = rad;
        for (let n = 0; n < 12; n++) {
          const j = (n * Math.PI) / 6,
            j1 = ((n + 1) * Math.PI) / 6,
            c = [xx, yy, zz];
          m.push([
            [
              c,
              [xx, yy + rad * Math.cos(j), zz + rad * Math.sin(j)],
              [xx, yy + rad * Math.cos(j1), zz + rad * Math.sin(j1)],
            ],
            rgb('#232b2d'),
            1,
          ]);
        }
        box(m, xx + k * 0.012, yy, zz - 0.075, 0.031, 0.15, 0.15, '#93968b');
        box(m, xx + k * 0.034, yy, zz - 0.033, 0.026, 0.063, 0.064, '#525858');
      }
      box(m, k * w * 0.33, f + 0.015, t - 0.14, w * 0.23, 0.038, 0.105, '#e2c994');
      box(m, k * w * 0.36, e - 0.013, t - 0.18, w * 0.14, 0.04, 0.132, '#a55343');
    }
    box(m, 0, f + 0.045, 0.42, 0.35, 0.021, 0.11, '#c8bea3');
    if (kind === 'pickup') {
      box(m, 0, (a + e) * 0.5, t + 0.012, w * 0.83, a - e - 0.13, 0.055, '#455253');
      for (let j = -5; j <= 5; j++)
        box(m, j * w * 0.071, (a + e) * 0.5, t + 0.065, 0.025, a - e - 0.17, 0.024, '#6d756e');
    }
    if (bus) {
      box(m, 0, (a + b) * 0.5, h, w * 0.65, l * 0.24, 0.15, '#839087', 2);
      box(m, 0, b - 0.1, h - 0.31, w * 0.58, 0.1, 0.18, '#414c42');
    }
    if (wreck) {
      for (let j = 0; j < 20; j++) {
        const k = j % 2 ? 1 : -1;
        box(
          m,
          k * (ax + 0.021),
          (r() - 0.5) * l * 0.92,
          z0 + r() * (t - z0),
          0.024,
          0.12 + r() * 0.33,
          0.018 + r() * 0.04,
          ['#805a44', '#ab795e', '#544b3f'][j % 3],
        );
      }
      box(m, w * 0.14, f - l * 0.079, t + 0.037, w * 0.45, l * 0.102, 0.055, '#545650');
      quad(
        m,
        [0.06, b + 0.005, t + 0.08],
        [0.1, b - 0.1, t + rise * 0.46],
        [0.39, b - 0.22, t + rise * 0.53],
        [0.22, b - 0.09, t + rise * 0.24],
        '#a7b5aa',
        3,
      );
    }
    return m;
  }
  const objects = {};
  function item(id, name, weight, make) {
    const mesh = [];
    make(mesh);
    objects[id] = { name, weight, mesh };
  }
  item('bastao', 'Bastão', 0.9, (m) => {
    ring(m, 0, 0.27, 0, 0.055, 0.28, 0.094, '#8f6b43');
    box(m, 0, 0.052, 0.006, 0.073, 0.21, 0.081, '#55584a');
    for (let i = 0; i < 5; i++) box(m, 0, i * 0.036, 0.086, 0.065, 0.013, 0.009, '#b0a186');
  });
  item('pistola', 'Pistola', 0.85, (m) => {
    box(m, 0, 0.18, 0.14, 0.107, 0.33, 0.072, '#596366');
    box(m, 0, 0.06, 0.04, 0.086, 0.103, 0.134, '#454849');
    box(m, 0, 0.35, 0.149, 0.048, 0.024, 0.05, '#2e3537');
    box(m, 0, 0.14, 0.12, 0.07, 0.12, 0.024, '#77807b');
    for (let i = 0; i < 4; i++) box(m, 0, 0.07 + i * 0.023, 0.212, 0.094, 0.007, 0.009, '#343b3f');
  });
  item('lanterna', 'Lanterna', 0.24, (m) => {
    box(m, 0, 0.1, 0.025, 0.1, 0.28, 0.1, '#697165');
    box(m, 0, 0.26, 0.021, 0.137, 0.078, 0.124, '#303d41');
    box(m, 0, 0.304, 0.033, 0.103, 0.021, 0.094, '#dcc791');
    box(m, 0, 0.09, 0.126, 0.054, 0.06, 0.019, '#b69154');
  });
  item('agua', 'Garrafa de água', 0.55, (m) => {
    ring(m, 0, 0, 0, 0.095, 0.09, 0.28, '#69999c');
    ring(m, 0, 0, 0.09, 0.096, 0.091, 0.09, '#b8c0ad');
    ring(m, 0, 0, 0.28, 0.049, 0.047, 0.061, '#4c6f82');
  });
  item('curativo', 'Curativo', 0.12, (m) => {
    box(m, 0, 0, 0.0, 0.24, 0.173, 0.084, '#c1b597');
    box(m, 0, 0, 0.084, 0.057, 0.132, 0.01, '#a36451');
    box(m, 0, 0, 0.085, 0.133, 0.053, 0.012, '#a36451');
  });
  item('comida', 'Conserva', 0.32, (m) => {
    ring(m, 0, 0, 0, 0.084, 0.084, 0.18, '#91815b');
    ring(m, 0, 0, 0.025, 0.085, 0.085, 0.115, '#9d5a45');
    ring(m, 0, 0, 0.177, 0.086, 0.086, 0.012, '#a7a89b');
  });
  item('municao', 'Munição', 0.16, (m) => {
    box(m, 0, 0, 0, 0.2, 0.165, 0.09, '#7c7d51');
    for (let i = -2; i <= 2; i++) ring(m, i * 0.033, 0, 0.09, 0.012, 0.027, 0.043, '#c8a361', 6);
  });
  item('mochila', 'Mochila', 0.6, (m) => {
    box(m, 0, 0, 0, 0.33, 0.205, 0.39, '#77624a');
    box(m, 0, 0.126, 0.064, 0.246, 0.073, 0.22, '#927956');
    for (const i of [-1, 1]) box(m, i * 0.105, 0.171, 0.08, 0.021, 0.017, 0.207, '#625c45');
  });
  item('pregos', 'Taco com pregos', 1.3, (m) => {
    ring(m, 0, 0.27, 0, 0.058, 0.28, 0.098, '#7d5b38');
    box(m, 0, 0.052, 0.006, 0.073, 0.21, 0.081, '#4b4236');
    for (let i = 0; i < 5; i++) box(m, 0, i * 0.036, 0.086, 0.065, 0.013, 0.009, '#8c8f86');
    for (let i = 0; i < 6; i++) {
      box(m, (i % 2 ? 1 : -1) * 0.062, 0.22 + i * 0.05, 0.04, 0.09, 0.016, 0.016, '#c3c7c0');
      box(m, 0, 0.2 + i * 0.05, 0.085, 0.016, 0.016, 0.055, '#aeb3ad');
    }
  });
  item('kit', 'Kit médico', 0.7, (m) => {
    box(m, 0, 0, 0, 0.33, 0.24, 0.16, '#b8503f');
    box(m, 0, 0, 0.16, 0.335, 0.245, 0.018, '#d8cdb0');
    box(m, 0, 0, 0.178, 0.06, 0.16, 0.012, '#efe6cb');
    box(m, 0, 0, 0.179, 0.16, 0.06, 0.012, '#efe6cb');
    box(m, 0, 0.124, 0.06, 0.09, 0.018, 0.05, '#8e8a78');
  });
  item('pano', 'Pano', 0.1, (m) => {
    box(m, 0, 0, 0, 0.27, 0.2, 0.045, '#a9a792');
    box(m, 0.01, 0.004, 0.045, 0.24, 0.18, 0.04, '#bdb9a0');
    box(m, -0.01, -0.004, 0.085, 0.2, 0.15, 0.032, '#8f9d9c');
  });
  item('tabua', 'Tábua', 0.9, (m) => {
    for (let i = 0; i < 3; i++) {
      box(m, (i - 1) * 0.105, (i % 2) * 0.03, 0, 0.095, 0.46, 0.045, ['#a5784a', '#94683e', '#b08656'][i]);
      box(m, (i - 1) * 0.105, 0.17, 0.045, 0.02, 0.02, 0.012, '#6b6a62');
    }
    box(m, 0, -0.1, 0.045, 0.31, 0.07, 0.03, '#8a6038');
  });
  item('fita', 'Fita adesiva', 0.15, (m) => {
    ring(m, 0, 0, 0, 0.125, 0.125, 0.085, '#9aa19c', 12);
    ring(m, 0, 0, 0.084, 0.07, 0.07, 0.006, '#3a3f3c', 12);
  });
  item('sucata', 'Sucata', 0.4, (m) => {
    box(m, -0.06, 0.02, 0, 0.16, 0.2, 0.06, '#7e837d');
    box(m, 0.08, -0.03, 0.0, 0.12, 0.16, 0.1, '#8f6a4c');
    ring(m, -0.03, 0.02, 0.06, 0.065, 0.065, 0.05, '#a7aca4');
    box(m, 0.07, 0.06, 0.09, 0.04, 0.18, 0.035, '#5d6461');
  });
  item('polvora', 'Pólvora', 0.2, (m) => {
    ring(m, 0, 0, 0, 0.1, 0.1, 0.19, '#5a4636');
    ring(m, 0, 0, 0.05, 0.104, 0.104, 0.09, '#c8a361');
    ring(m, 0, 0, 0.19, 0.075, 0.075, 0.045, '#33302b');
  });
  item('alcool', 'Álcool', 0.45, (m) => {
    ring(m, 0, 0, 0, 0.082, 0.07, 0.25, '#c9d2cf');
    ring(m, 0, 0, 0.07, 0.086, 0.074, 0.1, '#5f7fae');
    ring(m, 0, 0, 0.25, 0.036, 0.036, 0.055, '#b8503f');
  });
  item('reparo', 'Kit de reparo', 1.1, (m) => {
    box(m, 0, 0, 0, 0.36, 0.2, 0.15, '#4f6f86');
    box(m, 0, 0, 0.15, 0.365, 0.205, 0.02, '#39505f');
    box(m, 0, 0, 0.17, 0.2, 0.04, 0.05, '#2f3636');
    box(m, 0.09, 0.106, 0.06, 0.05, 0.016, 0.05, '#d8b45f');
    box(m, -0.09, 0.106, 0.06, 0.05, 0.016, 0.05, '#d8b45f');
  });
  // ------------------------------------------------ cargas, carroça e portas
  const cargas = {
    mantimento: (m) => {
      box(m, 0, 0, 0, 0.6, 0.6, 0.5, '#a67e49');
      box(m, 0, 0, 0.5, 0.12, 0.61, 0.012, '#d8c08c');
      box(m, 0, 0, 0.2, 0.61, 0.61, 0.03, '#8a6538');
    },
    agua: (m) => {
      ring(m, 0, 0, 0, 0.27, 0.27, 0.44, '#7fb0c2');
      ring(m, 0, 0, 0.44, 0.13, 0.13, 0.12, '#5f93aa');
      ring(m, 0, 0, 0.56, 0.14, 0.14, 0.05, '#e7e6d7');
    },
    gas: (m) => {
      ring(m, 0, 0, 0, 0.26, 0.26, 0.08, '#33526c');
      ring(m, 0, 0, 0.08, 0.29, 0.29, 0.36, '#4f7fae');
      ring(m, 0, 0, 0.44, 0.16, 0.16, 0.1, '#365d85');
      ring(m, 0, 0, 0.54, 0.05, 0.05, 0.08, '#c9b26a');
    },
    madeira: (m) => {
      for (let i = 0; i < 3; i++)
        for (let j = 0; j < 2; j++)
          box(
            m,
            (i - 1) * 0.2,
            0,
            j * 0.16,
            0.18,
            0.66,
            0.14,
            ['#a5784a', '#94683e', '#b08656'][(i + j) % 3],
            6,
          );
    },
  };
  function carga(tipo) {
    const m = [];
    cargas[tipo](m);
    return m;
  }
  function roda(m, x, y, rad, lado, cor, miolo) {
    for (let n = 0; n < 12; n++) {
      const j = (n * Math.PI) / 6,
        j1 = ((n + 1) * Math.PI) / 6;
      m.push([
        [
          [x, y, rad],
          [x, y + rad * Math.cos(j), rad + rad * Math.sin(j)],
          [x, y + rad * Math.cos(j1), rad + rad * Math.sin(j1)],
        ],
        rgb(cor),
        1,
      ]);
      m.push([
        [
          [x + lado * 0.05, y, rad],
          [x + lado * 0.05, y + rad * 0.8 * Math.cos(j), rad + rad * 0.8 * Math.sin(j)],
          [x + lado * 0.05, y + rad * 0.8 * Math.cos(j + 0.14), rad + rad * 0.8 * Math.sin(j + 0.14)],
        ],
        rgb(miolo),
        1,
      ]);
    }
  }
  function carroca() {
    const m = [];
    for (const k of [-1, 1]) {
      roda(m, k * 0.86, -0.15, 0.44, k, '#2a2622', '#a07b4e');
      box(m, k * 0.28, 1.85, 0.5, 0.07, 1.15, 0.07, '#6e5236');
    }
    box(m, 0, 2.4, 0.5, 0.62, 0.07, 0.07, '#6e5236');
    box(m, 0, 0, 0.52, 1.6, 2.62, 0.1, '#8a6640', 6);
    for (const k of [-1, 1]) {
      for (const z of [0.64, 0.84]) box(m, k * 0.78, 0, z, 0.06, 2.62, 0.16, z < 0.7 ? '#94703f' : '#a88150');
      for (const y of [-1.2, 0, 1.2]) box(m, k * 0.82, y, 0.6, 0.05, 0.09, 0.46, '#6e5236');
    }
    for (const k of [-1, 1])
      for (const z of [0.64, 0.84]) box(m, 0, k * 1.29, z, 1.56, 0.06, 0.16, z < 0.7 ? '#8a6640' : '#9d7748');
    return m;
  }
  // Porta: x acompanha a parede, y aponta para a rua. A folha gira na dobradiça (x=0).
  function porta(parte) {
    const m = [];
    if (parte === 'marco' || parte === 'acesa') {
      quad(
        m,
        [-0.52, 0.09, 0],
        [0.52, 0.09, 0],
        [0.52, 0.09, 2.12],
        [-0.52, 0.09, 2.12],
        parte === 'acesa' ? '#e8b868' : '#171b18',
        parte === 'acesa' ? 10 : 0,
      );
      for (const k of [-1, 1]) box(m, k * 0.57, 0.08, 0, 0.11, 0.14, 2.2, '#c9bf9f');
      box(m, 0, 0.08, 2.12, 1.25, 0.14, 0.12, '#d8cfae');
      box(m, 0, 0.35, 0, 1.2, 0.55, 0.07, '#c8a25c', 6);
    } else if (parte === 'cacos') {
      box(m, -0.42, 0.14, 0, 0.16, 0.05, 1.5, '#6f4a2c');
      quad(m, [-0.6, 0.35, 0.09], [0.45, 0.5, 0.09], [0.35, 1.15, 0.12], [-0.5, 0.95, 0.1], '#7c5533');
      quad(m, [0.1, 0.9, 0.1], [0.8, 1.1, 0.1], [0.7, 1.5, 0.1], [0.2, 1.3, 0.12], '#8a5f38');
    } else {
      box(m, 0.5, 0, 0.02, 0.98, 0.07, 2.06, '#96683d');
      for (const [x, z, w, k] of [
        [0.28, 0.2, 0.3, 0.7],
        [0.72, 0.2, 0.3, 0.7],
        [0.28, 1.1, 0.3, 0.75],
        [0.72, 1.1, 0.3, 0.75],
      ])
        for (const y of [-0.04, 0.04]) box(m, x, y, z, w, 0.02, k, '#7c5230');
      for (const y of [-0.07, 0.07]) box(m, 0.88, y, 1, 0.07, 0.07, 0.07, '#e6cf8a');
      if (parte === 'trancada')
        for (const y of [-0.08, 0.08]) {
          box(m, 0.86, y, 1.12, 0.17, 0.06, 0.15, '#e8bf68');
          box(m, 0.86, y, 1.27, 0.11, 0.03, 0.08, '#a7aba4');
        }
    }
    return m;
  }
  return {
    rgb,
    tint,
    quad,
    box,
    ring,
    noise,
    actors,
    actor,
    vehicles,
    vehicle,
    objects,
    cargas,
    carga,
    carroca,
    porta,
  };
})();
if (typeof module !== 'undefined') module.exports = art;

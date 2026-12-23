'use strict';
// VÁRZEA · VILA ITAIM — jogo de sobrevivência zumbi na Zona Leste de São Paulo.
// Desenha o bairro real (bairro.js, OpenStreetMap) numa visão de cima com
// profundidade. Unidades: metros (mundo) e segundos (tempo).
// Arquivos ligados: zumbis.js (zumbis e golpe) e online.js (modo online).

// ============================================================================
// CONFIGURAÇÃO GERAL
// Canvas, escala vertical da projeção (Y), limites do mapa e teclas apertadas.
// ============================================================================
const $ = (id) => document.getElementById(id),
  screenCanvas = $('scene'),
  g = screenCanvas.getContext('2d');
const Y = 0.64,
  bounds = [-838, -864, 841, 791],
  unit = 6,
  keys = new Set();
// Cores de paredes e telhados sorteadas para as casas.
const walls = ['#a79b79', '#aaa692', '#a5775f', '#8baba2', '#afb19e', '#a48c70', '#929b9a'];
const roofs = ['#a05e43', '#93553d', '#a97952', '#8c8877', '#89918a', '#857965'];

// ============================================================================
// UTILITÁRIOS
// Sorteio com semente, cores, desenho de polígonos/linhas/retângulos e geometria.
// ============================================================================
const choice = (arr, r) => arr[Math.floor(r() * arr.length)];
// Gerador de números aleatórios com semente (o bairro sai sempre igual).
function rng(seed) {
  let a = seed | 0;
  return () => {
    a = (Math.imul(1664525, a) + 1013904223) | 0;
    return (a >>> 0) / 4294967296;
  };
}
// Clareia (v > 0) ou escurece (v < 0) uma cor #rrggbb.
function tint(color, v) {
  const n = parseInt(color.slice(1), 16);
  return (
    'rgb(' + [16, 8, 0].map((s) => Math.min(255, Math.max(0, (((n >> s) & 255) + v) | 0))).join(',') + ')'
  );
}
// Desenha um polígono preenchido a partir de uma lista de pontos.
function polygon(c, p, fill) {
  c.beginPath();
  p.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
  c.closePath();
  if (fill) {
    c.fillStyle = fill;
    c.fill();
  }
}
// Desenha uma linha (ou polilinha) com cor e espessura.
function line(c, p, col, w) {
  if (!p.length) return;
  c.beginPath();
  p.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
  c.lineWidth = w;
  c.strokeStyle = col;
  c.stroke();
}
// Desenha um retângulo preenchido.
function rect(c, x, y, w, h, col) {
  c.fillStyle = col;
  c.fillRect(x, y, w, h);
}
// Verdadeiro se o ponto (x, y) está dentro do polígono p.
function inside(p, x, y) {
  let hit = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const [a, b] = p[i],
      [d, e] = p[j];
    if (b > y != e > y && x < ((d - a) * (y - b)) / (e - b) + a) hit = !hit;
  }
  return hit;
}
// Ponto mais próximo de (x, y) sobre a polilinha p e a distância até ele.
function nearest(p, x, y) {
  let d = Infinity,
    point;
  for (let i = 0; i < p.length - 1; i++) {
    const [a, b] = p[i],
      [c, e] = p[i + 1],
      dx = c - a,
      dy = e - b,
      t = Math.max(0, Math.min(1, ((x - a) * dx + (y - b) * dy) / (dx * dx + dy * dy || 1))),
      u = a + t * dx,
      v = b + t * dy,
      k = Math.hypot(u - x, v - y);
    if (k < d) {
      d = k;
      point = [u, v];
    }
  }
  return { d, point };
}
// Caixa envolvente [x0, y0, x1, y1] de uma lista de pontos.
function box(p) {
  const xs = p.map((a) => a[0]),
    ys = p.map((a) => a[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}
// Verdadeiro se duas caixas se sobrepõem.
function overlaps(a, b) {
  return a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];
}
// Projeta pontos do chão na tela (achata o eixo y e sobe pela altura h).
const projected = (p, h = 0) => p.map(([x, y]) => [x, y * Y - h]);

// ============================================================================
// DADOS DO MAPA (bairro.js)
// Construções, ruas e rios convertidos para o formato usado pelo jogo.
// ============================================================================
const houses = BAIRRO.buildings.map(([p, h], id) => {
  let b = box(p);
  return {
    p,
    b,
    id,
    h: Math.min(27, Math.max(2.8, h)),
    x: (b[0] + b[2]) / 2,
    y: (b[1] + b[3]) / 2,
    type: 'house',
    depth: b[3],
  };
});
// Ruas: avenidas mais largas (10 m), vielas e trilhas estreitas (2 m), demais 6,2 m.
const roads = BAIRRO.roads.map(([p, name, type]) => ({
  p,
  name,
  type,
  b: box(p),
  w: /primary|secondary/.test(type) ? 10 : /foot|path|steps/.test(type) ? 2 : 6.2,
}));
// Rios e córregos (o Tietê tem 43 m de largura).
const rivers = BAIRRO.water.map(([p, closed, name]) => ({
  p,
  closed,
  name,
  b: box(p),
  w: name === 'Rio Tietê' ? 43 : 8,
}));

// ============================================================================
// GRADE ESPACIAL E COLISÃO
// Divide o mapa em células de 45 m para achar rápido o que está perto.
// ============================================================================
const grid = new Map();
function register(o) {
  for (let x = Math.floor(o.b[0] / 45); x <= Math.floor(o.b[2] / 45); x++)
    for (let y = Math.floor(o.b[1] / 45); y <= Math.floor(o.b[3] / 45); y++) {
      let k = x + ',' + y;
      if (!grid.has(k)) grid.set(k, []);
      grid.get(k).push(o);
    }
}
function nearby(b) {
  const all = new Set();
  for (let x = Math.floor(b[0] / 45); x <= Math.floor(b[2] / 45); x++)
    for (let y = Math.floor(b[1] / 45); y <= Math.floor(b[3] / 45); y++)
      for (const o of grid.get(x + ',' + y) || []) if (overlaps(o.b, b)) all.add(o);
  return [...all];
}
houses.forEach(register);
// Verdadeiro se o ponto está dentro da água.
function onWater(x, y) {
  return rivers.some(
    (r) =>
      overlaps(r.b, [x - 24, y - 24, x + 24, y + 24]) &&
      (r.closed ? inside(r.p, x, y) : nearest(r.p, x, y).d < r.w / 2),
  );
}
// Verdadeiro se o ponto está dentro de uma casa ou de um carro.
function blocked(x, y) {
  return nearby([x - 1, y - 1, x + 1, y + 1]).some((o) =>
    o.type === 'house'
      ? inside(o.p, x, y)
      : o.type === 'car' &&
        Math.abs((x - o.x) * o.dx + (y - o.y) * o.dy) < 2.1 &&
        Math.abs((y - o.y) * o.dx - (x - o.x) * o.dy) < 0.95,
  );
}

// ============================================================================
// POPULAÇÃO DO BAIRRO
// Carros estacionados, árvores, postes e zumbis espalhados ao longo das ruas.
// ============================================================================
const random = rng(163),
  infected = [];
function prop(type, x, y, id, dx = 1, dy = 0) {
  const o = { type, x, y, id, dx, dy, b: [x - 3, y - 3, x + 3, y + 3], depth: y };
  register(o);
  return o;
}
for (const road of roads) {
  if (road.w < 4) continue;
  let distance = 0,
    next = 7 + random() * 9;
  for (let i = 1; i < road.p.length; i++) {
    const [a, b] = road.p[i - 1],
      [c, d] = road.p[i],
      len = Math.hypot(c - a, d - b);
    if (!len) continue;
    const dx = (c - a) / len,
      dy = (d - b) / len;
    while (next < distance + len) {
      let t = next - distance,
        x = a + dx * t,
        y = b + dy * t,
        side = random() < 0.5 ? -1 : 1,
        n = side * (road.w / 2 - 0.9),
        seed = (random() * 1e8) | 0;
      if (random() < 0.56 && !blocked(x - dy * n, y + dx * n))
        prop('car', x - dy * n, y + dx * n, seed, dx, dy);
      n = side * (road.w / 2 + 1.4);
      let tx = x - dy * n,
        ty = y + dx * n;
      if (!blocked(tx, ty)) prop(random() < 0.66 ? 'tree' : 'pole', tx, ty, seed + 3, dx, dy);
      if (random() < 0.16) infected.push(Zumbis.criar(x, y, dx, dy, seed));
      next += 12 + random() * 17;
    }
    distance += len;
  }
}
// Árvores soltas nos terrenos e quintais (longe das ruas e da água).
for (let i = 0; i < 2400; i++) {
  let x = bounds[0] + random() * 1679,
    y = bounds[1] + random() * 1655;
  if (
    !blocked(x, y) &&
    !onWater(x, y) &&
    !roads.some((r) => overlaps(r.b, [x - 5, y - 5, x + 5, y + 5]) && nearest(r.p, x, y).d < 5)
  )
    prop('tree', x, y, i);
}
// Ponto de reinício quando o sobrevivente é alcançado (Rua Abacatuaja).
const start = nearest(
  roads
    .filter((r) => r.name.includes('Abacatuaja'))
    .sort((a, b) => nearest(a.p, 0, 0).d - nearest(b.p, 0, 0).d)[0].p,
  0,
  0,
).point;
// Coordenadas do panorama na pista, com modelos em metros no sistema local do bairro.

// ============================================================================
// PONTOS DE VISITA E CÂMERA
// Lugares do mapa (botões do painel M) e câmera que pode virar 180° (tecla R).
// ============================================================================
const tours = [
  { name: 'Paróquia São José Operário · 197', x: 244.8, y: -74.8, road: 'Salinas' },
  { name: 'Rua Salinas de Mossoró · 141', x: 289.4, y: -33.4, road: 'Salinas' },
  { name: 'Agostinho Alves Marinho · esquina da Rio Manuel Alves', x: -81.1, y: -71.1, road: 'Agostinho' },
];
// bearing = 1: câmera olhando para o norte; -1: virada (padrão nas fachadas dos panoramas).
let bearing = -1,
  manualBearing = null;
const reversed = new Map();
// Converte um objeto para a vista atual (espelha as coordenadas com a câmera virada).
function viewObject(o) {
  if (bearing === 1) return o;
  if (o.type === 'house' && reversed.has(o.id)) return reversed.get(o.id);
  const v = { ...o, x: -o.x, y: -o.y, dx: -o.dx, dy: -o.dy, depth: -o.y };
  if (o.type === 'house') {
    v.p = o.p.map(([x, y]) => [-x, -y]);
    v.b = box(v.p);
    v.depth = v.b[3];
    reversed.set(o.id, v);
  }
  return v;
}
function setBearing(value) {
  if (value !== bearing) {
    bearing = value;
    sprites.clear();
  }
}

// ============================================================================
// ESTADO DO SOBREVIVENTE
// Posição, câmera, vida, interior atual, lanterna e direção do olhar.
// ============================================================================
const player = { x: tours[0].x, y: tours[0].y, type: 'player', id: 0 };
let cx = player.x,
  cy = player.y,
  zoom = unit,
  indoors = null,
  door = null,
  health = 100,
  time = 0,
  light = false,
  last = 0,
  step = 0,
  face = [1, 0],
  outside = null;

// ============================================================================
// TEXTURAS DO CHÃO
// Tiles de 48 m pré-desenhados: mato, ruas com calçada, meio-fio, asfalto, rios e trilhos.
// ============================================================================
function surface(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.ceil(w));
  c.height = Math.max(1, Math.ceil(h));
  return c;
}
const tileCache = new Map(),
  TILE = 48;
// Texturas em pixel (1 px de textura = 1 px do tile) para asfalto e calçada.
const patterns = {};
function pat(kind) {
  if (patterns[kind]) return patterns[kind];
  const asf = kind === 'asfalto',
    n = asf ? 32 : 12,
    s = surface(n, n),
    k = s.getContext('2d'),
    r = rng(asf ? 77 : 91);
  if (asf) {
    rect(k, 0, 0, n, n, '#666864');
    for (let i = 0; i < 300; i++)
      rect(
        k,
        (r() * n) | 0,
        (r() * n) | 0,
        1,
        1,
        choice(['#5b5d59', '#71736e', '#545652', '#6c6e69', '#7e807a'], r),
      );
  } else {
    rect(k, 0, 0, n, n, '#a09a84');
    for (let i = 0; i < 34; i++)
      rect(k, (r() * n) | 0, (r() * n) | 0, 1, 1, choice(['#958f79', '#aaa48e', '#8f8a75'], r));
    rect(k, n - 1, 0, 1, n, '#857e6a');
    rect(k, 0, n - 1, n, 1, '#857e6a');
  }
  const p = k.createPattern(s, 'repeat');
  p.setTransform(new DOMMatrix([1 / unit, 0, 0, 1 / unit, 0, 0]));
  return (patterns[kind] = p);
}
// Gera (e guarda em cache) o desenho de um tile do chão.
function groundTile(ix, iy) {
  const key = ix + ',' + iy;
  if (tileCache.has(key)) return tileCache.get(key);
  const x = ix * TILE,
    y = iy * TILE,
    b = [x - 32, y - 32, x + TILE + 32, y + TILE + 32],
    s = surface(TILE * unit, TILE * unit),
    c = s.getContext('2d'),
    r = rng(ix * 9089 + iy * 7919);
  c.scale(unit, unit);
  c.translate(-x, -y);
  rect(c, x, y, TILE, TILE, '#666a4d');
  for (let i = 0; i < 570; i++) {
    const a = x + r() * TILE,
      d = y + r() * TILE;
    rect(
      c,
      a,
      d,
      0.2 + r() * 1.3,
      0.18 + r() * 0.7,
      choice(['#7d8059', '#71754d', '#505941', '#777451', '#626747'], r),
    );
  }
  for (const p of BAIRRO.green) if (overlaps(box(p), b)) polygon(c, p, '#525f3c');
  for (const w of rivers)
    if (overlaps(w.b, b)) {
      if (w.closed) polygon(c, w.p, '#466c68');
      else {
        line(c, w.p, '#848359', w.w + 3);
        line(c, w.p, '#466c68', w.w);
      }
    }
  const near = roads.filter((o) => overlaps(o.b, b));
  c.lineJoin = 'round';
  c.lineCap = 'round';
  for (const o of near) line(c, o.p, pat('calcada'), o.w + 2.7);
  for (const o of near) line(c, o.p, '#b7b19b', o.w + 0.55);
  for (const o of near) line(c, o.p, '#555753', o.w + 0.1);
  for (const o of near) line(c, o.p, pat('asfalto'), o.w - 0.38);
  for (const o of near) {
    if (o.w >= 10) {
      c.setLineDash([2.2, 3]);
      line(c, o.p, '#a49a69', 0.17);
      c.setLineDash([]);
    }
  }
  for (const p of BAIRRO.rail)
    if (overlaps(box(p), b)) {
      line(c, p, '#493f36', 2.4);
      c.setLineDash([0.24, 0.45]);
      line(c, p, '#928a71', 2);
      c.setLineDash([]);
    }
  for (let i = 0; i < 550; i++) {
    let a = x + r() * TILE,
      d = y + r() * TILE;
    rect(c, a, d, 0.13 + r() * 0.5, 0.13 + r() * 0.23, choice(['#242f302e', '#ece3b428', '#2e392626'], r));
  }
  for (let i = 0; i < 12; i++) {
    let a = x + r() * TILE,
      d = y + r() * TILE;
    let crack = [[a, d]];
    for (let j = 0; j < 4; j++) {
      a += r() * 1.5 - 0.35;
      d += r() * 1.6 - 0.8;
      crack.push([a, d]);
    }
    line(c, crack, '#343b32aa', 0.12);
    for (let k = 0; k < 7; k++) {
      let [u, v] = choice(crack, r);
      line(
        c,
        [
          [u, v],
          [u + r() * 0.55 - 0.3, v - r() * 0.48],
        ],
        choice(['#7b8153', '#4c603b'], r),
        0.11,
      );
    }
  }
  for (let i = 0; i < 8; i++) {
    let a = x + r() * TILE,
      d = y + r() * TILE;
    const road = near.find((o) => nearest(o.p, a, d).d < o.w * 0.54);
    if (!road) continue;
    let outline = [];
    for (let j = 0; j < 9; j++) {
      let angle = j * 0.698,
        rad = 0.54 + r() * 0.64;
      outline.push([a + Math.cos(angle) * rad, d + Math.sin(angle) * rad * 0.7]);
    }
    polygon(c, outline, '#4d5049');
    line(c, outline.slice(0, 4), '#838171', 0.13);
    for (let j = 0; j < 5; j++) rect(c, a + r() * 1.8 - 0.9, d + r() - 0.5, 0.14, 0.12, '#93917c');
  }
  if (tileCache.size > 180) tileCache.delete(tileCache.keys().next().value);
  tileCache.set(key, s);
  return s;
}

// ============================================================================
// FACHADAS
// Parede de uma casa: reboco, janelas, portas/portões, mofo, tijolo aparente,
// trepadeiras e sombras de contato. "style" escolhe o tipo de frente do lote.
// ============================================================================
function facade(c, a, b, h, paint, r, front, style = 0) {
  const dx = b[0] - a[0],
    dy = (b[1] - a[1]) * Y,
    len = Math.hypot(dx, b[1] - a[1]);
  if (len < 0.2) return;
  c.save();
  c.transform(dx / len, dy / len, 0, 1, a[0], a[1] * Y);
  rect(c, 0, -h, len, h, paint);
  rect(c, 0, -0.65, len, 0.65, '#4c5146');
  rect(c, 0, -h, len, 0.18, '#cec3a0');
  for (let k = 0; k < len * h * 1.5; k++) {
    const x = r() * len,
      y = -r() * h;
    rect(c, x, y, 0.12 + r() * 0.52, 0.09 + r() * 0.23, choice(['#332b2522', '#e2d9b32b', '#53654138'], r));
  }
  // Mofo escorrendo do beiral.
  for (let k = 0; k < len / 2.2; k++) {
    if (r() < 0.45) continue;
    const sx = r() * len,
      sw = 0.1 + r() * 0.28,
      sl = 0.5 + r() * Math.min(2.2, h * 0.55),
      st = c.createLinearGradient(0, -h, 0, -h + sl);
    st.addColorStop(0, '#26261f55');
    st.addColorStop(1, '#26261f00');
    rect(c, sx, -h, sw, sl, st);
  }
  // Reboco caído mostrando o tijolo.
  if (h > 2.4 && len > 2.6 && r() < 0.45) {
    const bw = 0.6 + r() * Math.min(1.2, len * 0.3),
      bh = 0.35 + r() * 0.55,
      bx = r() * (len - bw),
      by = -0.75 - r() * (h - 1.7);
    rect(c, bx - 0.04, by - bh - 0.04, bw + 0.08, bh + 0.08, '#d6ccae');
    rect(c, bx, by - bh, bw, bh, '#8a7a64');
    for (let yy = 0; yy < bh - 0.06; yy += 0.14)
      for (let xx = (Math.round(yy / 0.14) % 2) * 0.13; xx < bw - 0.06; xx += 0.26)
        rect(
          c,
          bx + xx,
          by - bh + yy,
          Math.min(0.22, bw - xx),
          0.1,
          choice(['#9b5a3c', '#8a4f35', '#a5653f', '#93553a'], r),
        );
  }
  if (len > 2.8) {
    const bays = Math.max(1, Math.floor(len / 3.1)),
      floors = Math.max(1, Math.floor(h / 2.8));
    for (let j = 0; j < floors; j++)
      for (let i = 0; i < bays; i++) {
        let x = ((i + 0.5) * len) / bays,
          base = (-j * h) / floors,
          w = Math.min(2.3, (len / bays) * 0.72);
        if (!j && i === 0 && style >= 0) {
          rect(c, x - w / 2, base - 2.1, w, 2.1, '#555d53');
          for (let k = 0; k < w; k += 0.25) rect(c, x - w / 2 + k, base - 2, 0.07, 1.95, '#7b8170');
          rect(c, x - w / 2, base - 2.16, w, 0.13, '#c5b49a');
        } else {
          rect(c, x - w / 2 - 0.1, base - 2.12, w + 0.2, 1.37, '#bfbaa0');
          rect(c, x - w / 2, base - 2, w, 1.1, front ? '#394d4e' : '#344547');
          rect(c, x, base - 2, 0.1, 1.1, '#9e9981');
          rect(c, x - w / 2, base - 1.51, w, 0.08, '#737e73');
          if (r() < 0.28) {
            line(
              c,
              [
                [x - w / 2, base - 0.95],
                [x + w / 2, base - 1.75],
              ],
              '#836d50',
              0.21,
            );
          }
        }
      }
  }
  if (len > 3.4) {
    const gate = Math.min(len * 0.74, 4.8),
      left = 0.2,
      high = Math.min(h - 0.2, 2.5);
    if (style === 1 || style === 3 || style === 5) {
      rect(c, left, -high, gate, high, style === 1 ? '#87918a' : style === 3 ? '#716b60' : '#94988c');
      for (let y = 0.12; y < high; y += style === 1 ? 0.15 : 0.27) rect(c, left, -y, gate, 0.045, '#4f5b54');
      if (style === 5) {
        for (let x = left; x < gate - 0.7; x += 0.86) {
          line(
            c,
            [
              [x, -1.46],
              [x + 0.76, -0.92],
              [x, -0.92],
              [x + 0.76, -1.46],
              [x, -1.46],
            ],
            '#636b60',
            0.065,
          );
        }
      }
    }
    if (h > 4.8 && (style === 2 || style === 6)) {
      const z = -2.8;
      rect(c, 0.25, z, len - 0.5, 0.22, '#b8ad95');
      rect(c, 0.38, z - 0.95, len - 0.76, 0.09, '#656b5c');
      for (let x = 0.42; x < len - 0.4; x += 0.26) rect(c, x, z - 0.93, 0.06, 0.9, '#586257');
    }
    if (style === 4) {
      for (let row = 0; row < 4; row++)
        for (let col = 0; col < Math.min(9, len); col++) {
          let x = 0.2 + col * 0.59 + (row % 2) * 0.28;
          if (x + 0.52 < len && r() > 0.18)
            rect(c, x, -h + 0.2 + row * 0.23, 0.52, 0.18, choice(['#ad7960', '#966a52', '#b78265'], r));
        }
    }
    if (style === 0) {
      rect(c, len - 0.49, -h + 0.18, 0.1, h - 0.26, '#7f8776');
      rect(c, len - 0.8, -1.5, 0.42, 0.56, '#8b8d80');
    }
  }
  // Trepadeiras ocupam algumas quinas e deixam reboco à mostra.
  if (len > 2 && r() < 0.55) {
    const end = r() < 0.5 ? 0 : len;
    for (let i = 0; i < Math.min(len, 4) * 28; i++) {
      const spread = r() ** 2 * 2.2,
        depth = r() * (1 - spread / 2.6) * Math.min(h, 3.8);
      rect(
        c,
        end === 0 ? spread : len - spread,
        -h + depth,
        0.14 + r() * 0.28,
        0.11 + r() * 0.27,
        choice(['#485437', '#59663e', '#7b8249', '#929151'], r),
      );
    }
  }
  // Sombra de contato no pé da parede, sombra do beiral e arestas.
  const ao = c.createLinearGradient(0, 0, 0, -1.6);
  ao.addColorStop(0, '#0a0f0b70');
  ao.addColorStop(1, '#0a0f0b00');
  rect(c, 0, -1.6, len, 1.6, ao);
  const eave = c.createLinearGradient(0, -h, 0, -h + 0.75);
  eave.addColorStop(0, '#0a0f0b60');
  eave.addColorStop(1, '#0a0f0b00');
  rect(c, 0, -h, len, 0.75, eave);
  rect(c, 0, -h, 0.07, h, '#fff4d814');
  rect(c, len - 0.08, -h, 0.08, h, '#0000002e');
  for (let i = 0; i < len * 0.8; i++) {
    let pos = r() * len;
    line(
      c,
      [
        [pos, 0],
        [pos + r() * 0.3 - 0.15, -r() * 0.42],
      ],
      '#56603e',
      0.1,
    );
  }
  c.restore();
}
// Agrupa segmentos da frente do lote pela distância e pelo alinhamento com a rua.

// ============================================================================
// FRENTE DO LOTE
// Descobre quais paredes de cada casa estão viradas para a rua.
// ============================================================================
const frontageCache = new Map();
function frontage(o) {
  if (frontageCache.has(o.id)) return frontageCache.get(o.id);
  const source = houses[o.id],
    range = 55;
  let dist = Infinity,
    street = null;
  for (const road of roads) {
    if (
      road.w < 3 ||
      !overlaps(road.b, [source.x - range, source.y - range, source.x + range, source.y + range])
    )
      continue;
    const q = nearest(road.p, source.x, source.y);
    if (q.d < dist) {
      dist = q.d;
      street = road;
    }
  }
  const d = source.p.map((a, i) => {
    const b = source.p[(i + 1) % source.p.length],
      x = (a[0] + b[0]) / 2,
      y = (a[1] + b[1]) / 2;
    if (!street) return Infinity;
    const q = nearest(street.p, x, y),
      len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const parallel =
      Math.abs((b[0] - a[0]) * (q.point[0] - x) + (b[1] - a[1]) * (q.point[1] - y)) / (len * (q.d || 1));
    return q.d + parallel * 4 + (len < 1 ? 5 : 0);
  });
  const min = Math.min(...d),
    ids = new Set(d.flatMap((v, i) => (v <= min + 1.35 ? [i] : [])));
  frontageCache.set(o.id, ids);
  return ids;
}

// ============================================================================
// DESENHO DAS CASAS
// Monta (e guarda em cache) o desenho completo de cada casa: paredes, telhado,
// caixa d'água e os marcos especiais (igreja e garagem da Rua Salinas).
// ============================================================================
const sprites = new Map();
function houseSprite(o) {
  if (sprites.has(o.id)) return sprites.get(o.id);
  const { p, b, h } = o,
    r = rng(o.id * 501 + 2026),
    pad = o.id === 5767 ? 14 : 2,
    x = b[0] - pad,
    y = b[1] * Y - h - pad - 2,
    w = b[2] - x + pad,
    hh = b[3] * Y - y + pad,
    s = surface(w * unit, hh * unit),
    c = s.getContext('2d');
  c.scale(unit, unit);
  c.translate(-x, -y);
  const paint = o.id === 5767 ? '#c5bf96' : o.id === 5400 ? '#817e80' : choice(walls, r),
    roof = o.id === 5400 ? '#ad7658' : choice(roofs, r),
    top = projected(p, h),
    edges = p
      .map((a, i) => [a, p[(i + 1) % p.length], i])
      .sort((a, b) => a[0][1] + a[1][1] - b[0][1] - b[1][1]);
  const fronts = frontage(o);
  for (const [a, b, index] of edges) {
    const lit = (b[1] - a[1]) * (b[0] - a[0]) > 0;
    facade(c, a, b, h, tint(paint, lit ? 4 : -26), r, lit, fronts.has(index) ? o.id % 7 : -1);
  }
  polygon(c, top, roof);
  c.save();
  c.clip();
  const longest = edges.reduce((a, b) =>
      Math.hypot(b[0][0] - b[1][0], b[0][1] - b[1][1]) > Math.hypot(a[0][0] - a[1][0], a[0][1] - a[1][1])
        ? b
        : a,
    ),
    ang = Math.atan2((longest[1][1] - longest[0][1]) * Y, longest[1][0] - longest[0][0]);
  c.translate(o.x, o.y * Y - h);
  c.rotate(ang);
  const span = w + hh;
  rect(c, -span, 0, span * 2, span, '#2e29272a');
  for (let j = -span; j < span; j += 0.47) {
    line(
      c,
      [
        [-span, j],
        [span, j],
      ],
      tint(roof, -23),
      0.14,
    );
    line(
      c,
      [
        [-span, j - 0.12],
        [span, j - 0.12],
      ],
      tint(roof, 14),
      0.1,
    );
  }
  for (let k = 0; k < w * hh * 0.85; k++) {
    const a = (r() - 0.5) * w * 1.7,
      d = (r() - 0.5) * hh;
    rect(c, a, d, 0.18 + r() * 0.74, 0.12, choice(['#d5b18688', '#433f3766', '#67734a88'], r));
  }
  line(
    c,
    [
      [-span, 0],
      [span, 0],
    ],
    tint(roof, 26),
    0.34,
  );
  c.restore();
  line(c, [...top, top[0]], '#514d42', 0.19);
  if (![5767, 5400].includes(o.id) && w > 7 && r() < 0.33 && inside(p, o.x, o.y)) {
    let u = o.x,
      v = o.y * Y - h;
    rect(c, u - 0.9, v - 1.28, 1.8, 1.3, '#526975');
    rect(c, u - 0.98, v - 1.4, 1.96, 0.28, '#97a6a3');
    rect(c, u - 0.85, v - 0.55, 1.7, 0.17, '#7e9192');
  }
  if (bearing === -1) landmark(c, o);
  const result = { s, x, y };
  if (sprites.size > 490) sprites.delete(sprites.keys().next().value);
  sprites.set(o.id, result);
  return result;
}

// ============================================================================
// CARROS
// Carro abandonado em 3D simples: lataria, vidros, rodas e faróis.
// ============================================================================
function car(c, o) {
  const { x, y, dx, dy } = o,
    r = rng(o.id),
    paint = choice(['#a69e82', '#78898a', '#a26851', '#7d8a72', '#6f778a', '#b6ad94'], r);
  const p = (u, v, h) => [x + dx * u - dy * v, (y + dy * u + dx * v) * Y - h],
    quad = (pts, col) =>
      polygon(
        c,
        pts.map((a) => p(...a)),
        col,
      );
  quad(
    [
      [-2.4, -1, 0.28],
      [2.35, -1, 0.28],
      [2.35, 1, 0.28],
      [-2.4, 1, 0.28],
    ],
    '#323b39',
  );
  const panels = [
    [
      [-2.3, -0.93],
      [2.25, -0.93],
    ],
    [
      [2.25, -0.93],
      [2.25, 0.93],
    ],
    [
      [2.25, 0.93],
      [-2.3, 0.93],
    ],
    [
      [-2.3, 0.93],
      [-2.3, -0.93],
    ],
  ].sort((a, b) => p(...a[0], 0)[1] + p(...a[1], 0)[1] - p(...b[0], 0)[1] - p(...b[1], 0)[1]);
  for (const [a, b] of panels)
    quad(
      [
        [...a, 0.25],
        [...b, 0.25],
        [...b, 0.9],
        [...a, 0.9],
      ],
      tint(paint, -30),
    );
  quad(
    [
      [-2.3, -0.94, 0.91],
      [2.25, -0.94, 0.91],
      [2.25, 0.94, 0.91],
      [-2.3, 0.94, 0.91],
    ],
    paint,
  );
  quad(
    [
      [-1.5, -0.85, 0.94],
      [1.15, -0.85, 0.94],
      [1.15, 0.85, 0.94],
      [-1.5, 0.85, 0.94],
    ],
    '#3d5359',
  );
  quad(
    [
      [-1.02, -0.69, 1.5],
      [0.62, -0.69, 1.5],
      [0.62, 0.69, 1.5],
      [-1.02, 0.69, 1.5],
    ],
    tint(paint, 12),
  );
  quad(
    [
      [0.62, -0.69, 1.5],
      [1.15, -0.85, 0.94],
      [1.15, 0.85, 0.94],
      [0.62, 0.69, 1.5],
    ],
    '#719095',
  );
  for (const side of [-1, 1]) {
    const v = side * 0.86;
    line(
      c,
      [p(-1.45, v, 0.96), p(-1, side * 0.69, 1.5), p(0.62, side * 0.69, 1.5), p(1.16, v, 0.96)],
      '#a5a899',
      0.1,
    );
    line(c, [p(-0.25, v, 0.95), p(-0.25, side * 0.69, 1.45)], '#393f39', 0.1);
  }
  for (let i = 0; i < 9; i++) {
    let a = p(1.25 + r() * 0.9, r() * 1.5 - 0.75, 0.92);
    rect(c, ...a, 0.16, 0.09, '#856d4e');
  }
  const nearSide = dx >= 0 ? 1 : -1;
  for (const u of [-1.43, 1.38]) {
    const q = p(u, nearSide * 0.95, 0.34);
    c.fillStyle = '#272e2c';
    c.beginPath();
    c.ellipse(...q, 0.34, 0.34, 0, 0, 7);
    c.fill();
    rect(c, q[0] - 0.13, q[1] - 0.12, 0.25, 0.24, '#777969');
  }
  for (const v of [-0.68, 0.68]) {
    let a = p(2.27, v, 0.73);
    rect(c, ...a, 0.35, 0.13, '#ddd0a2');
  }
}

// ============================================================================
// ÁRVORES
// Tronco e copa feita de muitas folhas com luz e sombra.
// ============================================================================
function tree(c, o) {
  const r = rng(o.id),
    x = o.x,
    y = o.y * Y,
    h = 2.7 + r() * 3.6;
  line(
    c,
    [
      [x, y],
      [x - 0.22, y - h * 0.65],
      [x + 0.3, y - h],
    ],
    '#564737',
    0.45,
  );
  for (let i = 0; i < 55; i++) {
    let a = r() * 6.28,
      rad = Math.sqrt(r()),
      xx = x + Math.cos(a) * rad * h * 0.48,
      yy = y - h + Math.sin(a) * rad * h * 0.35;
    let light = 1 - rad * 0.28 - (xx - x + yy - y + h) / h;
    let size = 0.4 + r() * 0.85;
    rect(c, xx, yy, size, size * 0.74, tint('#57653d', (light - 0.85) * 65 + r() * 20 - 8));
    rect(c, xx, yy, size * 0.56, 0.18, '#9b9d5d85');
  }
}
// Personagens: vista de frente, costas ou perfil conforme a direção; ciclo de
// caminhada e corrida, respiração parada e zumbi mancando com os braços estendidos.

// ============================================================================
// PERSONAGENS
// Sobrevivente (você) e outros sobreviventes do modo online.
// Os zumbis têm desenho próprio no zumbis.js.
// ============================================================================
const JAQUETAS = [
  ['#bd9453', '#8f6c37'],
  ['#5f8a8c', '#3f6264'],
  ['#a0524a', '#733630'],
  ['#5a6a9a', '#3c4a72'],
  ['#8a9a4a', '#64702f'],
  ['#9a7a9a', '#6e5470'],
  ['#c2c2b0', '#8f8f80'],
  ['#7a5a3a', '#553d26'],
];
function person(c, o) {
  const soco = o.type === 'player' && Zumbis.socoT > 0,
    isPlayer = o.type === 'player',
    other = o.type === 'other',
    zombie = o.type === 'zombie',
    x0 = o.x,
    y = o.y * Y;
  let fx, fy, mov, run, ph;
  if (isPlayer) {
    fx = face[0];
    fy = face[1];
    mov = moving;
    run = moving && keys.has('shift');
    ph = step;
  } else {
    fx = (o.fx ?? o.dx ?? 1) * bearing;
    fy = (o.fy ?? o.dy ?? 0) * bearing;
    mov = o.moving === true;
    run = !!o.run;
    ph = o.ph ?? time * (zombie ? 3.1 : 2) + o.id;
  }
  const side = Math.abs(fx) > Math.abs(fy) * 1.15 ? Math.sign(fx) : 0,
    back = !side && fy < 0,
    sv = mov ? Math.sin(ph) : 0,
    ab = Math.abs(sv);
  const stride = zombie ? 0.13 : run ? 0.3 : 0.19,
    bob = mov ? (run ? ab * 0.07 : ab * 0.04) : Math.sin(time * 2.2 + o.id) * 0.012,
    sway = zombie ? Math.sin(ph * 0.5) * 0.05 : 0,
    lean = (run ? 0.09 : zombie ? 0.06 : 0) * side;
  const x = x0 + sway,
    hip = y - 0.8 - bob * 0.5,
    sh = y - 1.4 - bob,
    hy = y - 1.66 - bob,
    hurt = isPlayer && contact > 0 && ((time * 18) | 0) % 2;
  const jq = other ? JAQUETAS[(o.color || 0) % JAQUETAS.length] : null;
  const C = other
    ? {
        top: jq[0],
        dark: jq[1],
        stripe: '#3a3f38',
        skin: '#c79c71',
        skinD: '#a57b55',
        hair: '#3a2e26',
        leg: '#2e3640',
        legD: '#232a32',
        shoe: '#1c1d1f',
        arm: jq[0],
        pack: '#4f4434',
      }
    : isPlayer
      ? {
          top: hurt ? '#c8604c' : '#bd9453',
          dark: hurt ? '#8a3a2c' : '#8f6c37',
          stripe: '#5a6049',
          skin: '#c79c71',
          skinD: '#a57b55',
          hair: '#503e32',
          leg: '#2e3640',
          legD: '#232a32',
          shoe: '#1c1d1f',
          arm: hurt ? '#b0503e' : '#a9916d',
          pack: '#5b4a35',
        }
      : {
          top: '#6c7663',
          dark: '#4f5848',
          stripe: '#566352',
          skin: '#949779',
          skinD: '#73775c',
          hair: '#4a4842',
          leg: '#3a3d35',
          legD: '#2c2f29',
          shoe: '#26281f',
          arm: '#86896c',
          pack: null,
        };
  const L = (a, b, d, e, col, w) => {
    c.lineCap = 'round';
    line(
      c,
      [
        [a, b],
        [d, e],
      ],
      col,
      w,
    );
  };
  if (side) {
    const d = side,
      ka = sv * stride * d,
      kb = -sv * stride * d,
      hx = x + lean * 0.5;
    if (zombie) L(x + lean + d * 0.05, sh + 0.08, x + lean + d * 0.55, sh + 0.02, C.dark, 0.13);
    else L(x + lean, sh + 0.08, x + lean - ka * 0.8, sh + (run ? 0.4 : 0.55), C.dark, 0.13);
    L(hx, hip, hx + kb * 0.6 + d * 0.03, hip + 0.42, C.legD, 0.17);
    L(hx + kb * 0.6 + d * 0.03, hip + 0.42, hx + kb, y - 0.02, C.legD, 0.15);
    rect(c, hx + kb - 0.08 + d * 0.04, y - 0.07, 0.2, 0.08, C.shoe);
    if (C.pack) rect(c, x + lean - d * 0.27 - 0.08, sh + 0.06, 0.16, 0.5, C.pack);
    rect(c, x + lean - 0.17, sh, 0.34, hip - sh + 0.06, C.top);
    rect(c, x + lean + (d > 0 ? 0.08 : -0.17), sh, 0.09, hip - sh + 0.06, C.dark);
    L(hx, hip, hx + ka * 0.6 + d * 0.03, hip + 0.42, C.leg, 0.17);
    L(hx + ka * 0.6 + d * 0.03, hip + 0.42, hx + ka, y - 0.02, C.leg, 0.15);
    rect(c, hx + ka - 0.08 + d * 0.04, y - 0.07, 0.2, 0.08, C.shoe);
    if (zombie) L(x + lean + d * 0.02, sh + 0.1, x + lean + d * 0.6, sh + 0.08, C.arm, 0.13);
    else if (soco) {
      L(x + lean, sh + 0.08, x + lean + d * 0.62, sh + 0.14, C.arm, 0.14);
      rect(c, x + lean + d * 0.62 - 0.07, sh + 0.07, 0.15, 0.15, C.skin);
    } else L(x + lean, sh + 0.08, x + lean + ka * 0.8, sh + (run ? 0.4 : 0.55), C.arm, 0.13);
    const hx2 = x + lean * 1.4 + (zombie ? d * 0.06 : 0);
    rect(c, hx2 - 0.18, hy - 0.2, 0.36, 0.4, C.skin);
    rect(c, hx2 - 0.19 + (d > 0 ? 0 : 0.2), hy - 0.23, 0.22, 0.33, C.hair);
    rect(c, hx2 - 0.19, hy - 0.24, 0.38, 0.12, C.hair);
    rect(c, hx2 + d * 0.11 - 0.03, hy - 0.04, 0.06, 0.06, '#1d1a18');
    rect(c, hx2 + d * 0.18 - 0.03, hy + 0.01, 0.05, 0.07, C.skinD);
  } else {
    const la = mov ? Math.max(0, sv) * 0.1 : 0,
      lb = mov ? Math.max(0, -sv) * 0.1 : 0;
    L(x - 0.11, hip, x - 0.12, y - 0.03 - la, back ? C.legD : C.leg, 0.17);
    L(x + 0.11, hip, x + 0.12, y - 0.03 - lb, C.legD, 0.17);
    rect(c, x - 0.22, y - 0.08 - la, 0.2, 0.09, C.shoe);
    rect(c, x + 0.03, y - 0.08 - lb, 0.2, 0.09, C.shoe);
    rect(c, x - 0.28, sh, 0.56, hip - sh + 0.07, C.top);
    rect(c, x + 0.1, sh, 0.18, hip - sh + 0.07, C.dark);
    if (back && C.pack) {
      rect(c, x - 0.2, sh + 0.08, 0.4, 0.46, C.pack);
      rect(c, x - 0.2, sh + 0.08, 0.4, 0.06, tint(C.pack, 18));
    }
    if (!back) rect(c, x - 0.03, sh + 0.03, 0.06, hip - sh, C.stripe);
    if (zombie && !back) {
      L(x - 0.27, sh + 0.06, x - 0.2, sh + 0.28, C.arm, 0.13);
      L(x + 0.27, sh + 0.06, x + 0.2, sh + 0.28, C.dark, 0.13);
      rect(c, x - 0.27, sh + 0.24, 0.14, 0.12, C.skin);
      rect(c, x + 0.13, sh + 0.24, 0.14, 0.12, C.skinD);
    } else if (soco) {
      L(x - 0.3, sh + 0.07, x - 0.33, sh + 0.5, C.arm, 0.13);
      rect(c, x - 0.39, sh + 0.48, 0.12, 0.11, C.skin);
      L(x + 0.3, sh + 0.07, x + 0.18, sh + (back ? 0.02 : 0.34), C.dark, 0.15);
      rect(c, x + 0.11, sh + (back ? -0.04 : 0.3), 0.15, 0.15, C.skin);
    } else {
      const sa = sv * 0.09 * (back ? -1 : 1);
      L(x - 0.3, sh + 0.07, x - 0.33, sh + 0.52 + sa, C.arm, 0.13);
      L(x + 0.3, sh + 0.07, x + 0.33, sh + 0.52 - sa, C.dark, 0.13);
      rect(c, x - 0.39, sh + 0.5 + sa, 0.12, 0.11, C.skin);
      rect(c, x + 0.27, sh + 0.5 - sa, 0.12, 0.11, C.skinD);
    }
    const hx2 = x + (zombie ? 0.05 : 0);
    rect(c, hx2 - 0.2, hy - 0.21, 0.4, 0.42, C.skin);
    rect(c, hx2 + 0.06, hy - 0.21, 0.14, 0.42, C.skinD);
    if (back) rect(c, hx2 - 0.21, hy - 0.24, 0.42, 0.4, C.hair);
    else {
      rect(c, hx2 - 0.21, hy - 0.25, 0.42, 0.13, C.hair);
      rect(c, hx2 - 0.12, hy - 0.03, 0.06, 0.06, '#1d1a18');
      rect(c, hx2 + 0.06, hy - 0.03, 0.06, 0.06, '#1d1a18');
      if (zombie) rect(c, hx2 - 0.08, hy + 0.1, 0.16, 0.04, '#3a2420');
    }
  }
}

// ============================================================================
// MATO E POSTES
// Tufos de mato e postes de luz com fiação.
// ============================================================================
function weeds(c, x, y, r) {
  for (let i = 0; i < 23; i++) {
    let a = x + (r() - 0.5) * 2.8,
      b = y + (r() - 0.5) * 0.85,
      h = 0.22 + r() * 0.8;
    line(
      c,
      [
        [a, b],
        [a + r() * 0.55 - 0.25, b - h],
      ],
      choice(['#56603c', '#777b48', '#93935a', '#626e43'], r),
      0.1 + r() * 0.08,
    );
  }
}
function pole(c, o) {
  let x = o.x,
    y = o.y * Y;
  weeds(c, x, y, rng(o.id));
  line(
    c,
    [
      [x, y],
      [x - 0.18, y - 6.7],
    ],
    '#817b66',
    0.35,
  );
  line(
    c,
    [
      [x - 0.89, y - 6.3],
      [x + 0.88, y - 6.55],
    ],
    '#53564c',
    0.17,
  );
  for (let n = 0; n < 2; n++)
    line(
      c,
      [
        [x + n * 0.48, y - 6.52],
        [x + o.dx * 4 + n * 0.48, y + o.dy * 4 * Y - 6.18],
        [x + o.dx * 8 + n * 0.48, y + o.dy * 8 * Y - 6.12],
      ],
      '#393f37',
      0.085,
    );
}

// ============================================================================
// SOMBRAS
// Sombra projetada das casas e sombra redonda de carros, árvores e pessoas.
// ============================================================================
function shadow(c, o) {
  if (o.type === 'house') {
    const p = projected(o.p);
    polygon(
      c,
      p.map(([x, y]) => [x + o.h * 0.68, y + o.h * 0.26]),
      '#242d3069',
    );
    for (let i = 0; i < p.length; i++) {
      const a = p[i],
        b = p[(i + 1) % p.length];
      polygon(
        c,
        [a, b, [b[0] + o.h * 0.68, b[1] + o.h * 0.26], [a[0] + o.h * 0.68, a[1] + o.h * 0.26]],
        '#30352e28',
      );
    }
  } else {
    let w = o.type === 'tree' ? 2.6 : o.type === 'car' ? 2.2 : 0.62;
    c.fillStyle = '#25302c62';
    c.beginPath();
    c.ellipse(o.x + w * 0.6, o.y * Y + 0.2, w, w * 0.37, 0.18, 0, 7);
    c.fill();
  }
}

// ============================================================================
// MINIMAPA
// Miniatura do bairro inteiro usada no radar e no mapa do setor (tecla M).
// ============================================================================
const miniature = surface(600, 600),
  mg = miniature.getContext('2d');
mg.setTransform(
  600 / (bounds[2] - bounds[0]),
  0,
  0,
  600 / (bounds[3] - bounds[1]),
  (-bounds[0] * 600) / (bounds[2] - bounds[0]),
  (-bounds[1] * 600) / (bounds[3] - bounds[1]),
);
rect(mg, ...bounds.slice(0, 2), 1680, 1656, '#28352b');
for (const w of rivers) {
  if (w.closed) polygon(mg, w.p, '#3f6462');
  else line(mg, w.p, '#3f6462', w.w);
}
for (const o of houses) polygon(mg, o.p, '#455046');
for (const o of roads) line(mg, o.p, '#89907a', o.w * 0.9);
function drawMap(canvas, full) {
  const c = canvas.getContext('2d'),
    w = canvas.width,
    h = canvas.height,
    px = outside?.x ?? player.x,
    py = outside?.y ?? player.y,
    u = ((px - bounds[0]) * 600) / 1679,
    v = ((py - bounds[1]) * 600) / 1655;
  c.fillStyle = '#263328';
  c.fillRect(0, 0, w, h);
  let dx = w / 2,
    dy = h / 2;
  if (full) {
    c.drawImage(miniature, 0, 0, w, h);
    dx = (u * w) / 600;
    dy = (v * h) / 600;
  } else c.drawImage(miniature, u - 48, v - 32, 96, 64, 0, 0, w, h);
  c.strokeStyle = '#b6b79538';
  c.lineWidth = 1;
  for (let i = 0; i < w; i += full ? 60 : 22)
    line(
      c,
      [
        [i, 0],
        [i, h],
      ],
      '#bbc49e21',
      1,
    );
  for (let j = 0; j < h; j += full ? 60 : 22)
    line(
      c,
      [
        [0, j],
        [w, j],
      ],
      '#bbc49e21',
      1,
    );
  c.fillStyle = '#e8bf68';
  c.strokeStyle = '#352f20';
  c.lineWidth = 2;
  c.beginPath();
  c.arc(dx, dy, full ? 6 : 4, 0, 7);
  c.fill();
  c.stroke();
  if (full) {
    for (const [i, spot] of tours.entries()) {
      const tx = ((spot.x - bounds[0]) * w) / 1679,
        ty = ((spot.y - bounds[1]) * h) / 1655;
      rect(c, tx - 2, ty - 2, 4, 4, '#ecce94');
      c.font = '11px monospace';
      c.fillStyle = '#f2d698';
      c.fillText(['197', '141', 'Agostinho'][i], tx + 4, ty + 9);
    }
    c.font = 'bold 15px monospace';
    c.fillText('VOCÊ', Math.min(w - 50, dx + 10), dy - 6);
  }
}

// ============================================================================
// TELA
// Ajusta a resolução do canvas ao tamanho da janela.
// ============================================================================
function resize() {
  const b = screenCanvas.getBoundingClientRect(),
    scale = innerWidth < 680 ? 1.15 : 1.55;
  screenCanvas.width = Math.ceil(b.width / scale);
  screenCanvas.height = Math.ceil(b.height / scale);
}
addEventListener('resize', resize);
resize();

// ============================================================================
// INTERIORES DAS CASAS
// Entrar e sair com E: gera um cômodo com móveis para a casa escolhida.
// ============================================================================
let started = false,
  moving = false,
  room = null,
  elapsedUI = 0,
  contact = 0;
// Casa mais próxima (até 3,1 m) para entrar.
function pickDoor() {
  let best = 3.1,
    found = null;
  for (const o of nearby([player.x - 3.2, player.y - 3.2, player.x + 3.2, player.y + 3.2]))
    if (o.type === 'house') {
      const { d } = nearest([...o.p, o.p[0]], player.x, player.y);
      if (d < best) {
        best = d;
        found = o;
      }
    }
  return found;
}
// Gera o cômodo da casa: cama, armário, pia, geladeira, sofá, mesa (ou bancos e altar na igreja).
function roomFor(house) {
  let edges = house.p.map((p, i) =>
      Math.hypot(p[0] - house.p[(i + 1) % house.p.length][0], p[1] - house.p[(i + 1) % house.p.length][1]),
    ),
    area =
      Math.abs(
        house.p.reduce((a, p, i) => {
          let q = house.p[(i + 1) % house.p.length];
          return a + p[0] * q[1] - q[0] * p[1];
        }, 0),
      ) / 2;
  const w = Math.max(5, Math.min(18, Math.max(...edges))),
    h = Math.max(5, Math.min(15, area / w)),
    mid = w * 0.53,
    r = rng(house.id + 700),
    objects = [];
  function add(x, y, a, b, z, top, side, kind) {
    objects.push({ x, y, w: a, h: b, z, top, side, kind });
  }
  add(0.3, 0.32, Math.min(2.3, w * 0.3), 1.65, 0.46, '#8b9c88', '#635c4e', 'cama');
  add(0.32, h * 0.54, 0.72, 1.45, 0.92, '#816849', '#534a3e', 'armário');
  add(mid + 0.38, 0.38, Math.min(1.6, w * 0.2), 0.7, 0.83, '#bbb49c', '#797d6a', 'pia');
  add(w - 1.15, 0.28, 0.75, 0.78, 1.65, '#b8b9a7', '#919787', 'geladeira');
  add(w - 1.31, h * 0.53, 0.97, 1.8, 0.63, choice(['#7a8772', '#a17d62'], r), '#505848', 'sofá');
  add(mid + 0.45, h * 0.63, 0.85, 0.75, 0.49, '#a28a62', '#68583e', 'mesa');
  if (house.id === 5767) {
    objects.length = 0;
    for (let y = 2.3; y < h - 2; y += 1.55) {
      add(0.5, y, w * 0.36, 0.48, 0.65, '#957957', '#644f3b', 'banco');
      add(w * 0.6, y, w * 0.34, 0.48, 0.65, '#957957', '#644f3b', 'banco');
    }
    add(w * 0.38, 0.5, w * 0.24, 0.7, 0.98, '#d1c4a6', '#9d957f', 'altar');
    return { w, h, mid: -2, objects };
  }
  if (h > 8) add(1.4, h - 2.2, 1.2, 0.65, 0.6, '#90805c', '#615843', 'mesa');
  return { w, h, mid, objects };
}
// Colisão dentro do cômodo (paredes, divisória e móveis).
function roomBlocked(x, y) {
  const { w, h, mid, objects } = room;
  if (x < 0.24 || y < 0.24 || x > w - 0.24 || y > h - 0.24) return true;
  if (Math.abs(x - mid) < 0.23 && (y < h * 0.36 || y > h * 0.62)) return true;
  return objects.some((o) => x > o.x - 0.1 && x < o.x + o.w + 0.1 && y > o.y - 0.1 && y < o.y + o.h + 0.1);
}
// Tecla E: entra na casa próxima ou sai pela porta.
function interact() {
  if ($('panel').open) return;
  if (indoors) {
    if (player.y < room.h - 1.5 || Math.abs(player.x - room.w * 0.35) > 1.8) return;
    Object.assign(player, outside);
    indoors = null;
    outside = null;
    cx = player.x;
    cy = player.y;
  } else if (door) {
    outside = { x: player.x, y: player.y };
    indoors = door;
    room = roomFor(door);
    player.x = room.w * 0.35;
    player.y = room.h - 0.55;
  }
  updateUI();
}
// Desenha o cômodo em vista isométrica com o sobrevivente.
function renderRoom(c) {
  const { w, h, mid, objects } = room,
    W = screenCanvas.width,
    H = screenCanvas.height,
    z = Math.min(W / (w + h + 5), H / ((w + h) * 0.53 + 6), 27);
  c.setTransform(1, 0, 0, 1, 0, 0);
  rect(c, 0, 0, W, H, '#242b24');
  c.translate(W / 2 - ((w - h) * z) / 2, H * 0.56 - (w + h) * 0.25 * z);
  c.scale(z, z);
  const p = (x, y, h = 0) => [x - y, (x + y) * 0.5 - h],
    quad = (pts, col) =>
      polygon(
        c,
        pts.map((a) => p(...a)),
        col,
      );
  quad(
    [
      [0, 0],
      [w, 0],
      [w, h],
      [0, h],
    ],
    '#948064',
  );
  for (let i = 0; i < w; i += 0.56) line(c, [p(i, 0), p(i, h)], '#766951', 0.035);
  for (let i = 0; i < w; i += 0.56)
    for (let j = (i * 4) % 2; j < h; j += 2.1)
      line(c, [p(i, j), p(Math.min(w, i + 0.56), j)], '#74664f', 0.03);
  quad(
    [
      [0, 0],
      [w, 0],
      [w, 0, 2.7],
      [0, 0, 2.7],
    ],
    '#a5a68e',
  );
  quad(
    [
      [0, 0],
      [0, h],
      [0, h, 2.7],
      [0, 0, 2.7],
    ],
    '#818d79',
  );
  quad(
    [
      [0, h * 0.28, 0.95],
      [0, h * 0.54, 0.95],
      [0, h * 0.54, 2.15],
      [0, h * 0.28, 2.15],
    ],
    '#647d77',
  );
  line(c, [p(0, h * 0.41, 0.95), p(0, h * 0.41, 2.15)], '#cac6a7', 0.09);
  quad(
    [
      [0, h * 0.28],
      [w * 0.43, h * 0.42],
      [w * 0.43, h * 0.68],
      [0, h * 0.54],
    ],
    '#d6bb7638',
  );
  const cube = (x, y, a, b, z, top, side) => {
    quad(
      [
        [x, y + b],
        [x + a, y + b],
        [x + a, y + b, z],
        [x, y + b, z],
      ],
      side,
    );
    quad(
      [
        [x + a, y],
        [x + a, y + b],
        [x + a, y + b, z],
        [x + a, y, z],
      ],
      tint(side, -16),
    );
    quad(
      [
        [x, y, z],
        [x + a, y, z],
        [x + a, y + b, z],
        [x, y + b, z],
      ],
      top,
    );
  };
  const items = objects.map((o) => ({ ...o, depth: o.x + o.y + o.w + o.h }));
  items.push({ kind: 'p', depth: player.x + player.y });
  if (mid >= 0)
    for (const [y, b] of [
      [0, h * 0.36],
      [h * 0.62, h * 0.38],
    ])
      items.push({
        kind: 'parede',
        x: mid,
        y,
        w: 0.13,
        h: b,
        z: 1.15,
        top: '#c4b69a',
        side: '#848b73',
        depth: mid + y + b,
      });
  for (const o of items.sort((a, b) => a.depth - b.depth)) {
    if (o.kind === 'p') {
      const [x, y] = p(player.x, player.y);
      c.save();
      c.translate(x, y);
      person(c, { ...player, x: 0, y: 0, type: 'player', id: 1 });
      c.restore();
      continue;
    }
    cube(o.x, o.y, o.w, o.h, o.z, o.top, o.side);
    const { x, y, w: a, h: b, z: k } = o;
    if (o.kind === 'banco') cube(x, y + 0.36, a, 0.12, 0.97, '#a58b66', '#735940');
    if (o.kind === 'cama')
      quad(
        [
          [x + 0.15, y + 0.14, k + 0.03],
          [x + a - 0.15, y + 0.14, k + 0.03],
          [x + a - 0.15, y + 0.64, k + 0.03],
          [x + 0.15, y + 0.64, k + 0.03],
        ],
        '#d7cbb0',
      );
    if (o.kind === 'pia')
      quad(
        [
          [x + 0.15, y + 0.12, k + 0.02],
          [x + a * 0.7, y + 0.12, k + 0.02],
          [x + a * 0.7, y + b - 0.12, k + 0.02],
          [x + 0.15, y + b - 0.12, k + 0.02],
        ],
        '#586f6f',
      );
    if (o.kind === 'sofá') cube(x + a - 0.2, y, 0.22, b, 0.96, o.top, o.side);
    if (o.kind === 'mesa') cube(x + 0.15, y + 0.2, 0.34, 0.22, k + 0.04, '#c1af83', '#927857');
    if (o.kind === 'geladeira') line(c, [p(x, y + b, 1.15), p(x + a, y + b, 1.15)], '#646d62', 0.045);
  }
  line(c, [p(w * 0.35 - 0.65, h), p(w * 0.35 + 0.65, h)], '#f2c87b', 0.19);
}

// ============================================================================
// INTERFACE (HUD)
// Nome da rua, estado do sobrevivente, barras de vida, botão de ação e radar.
// ============================================================================
function updateUI() {
  door = indoors ? null : pickDoor();
  const sx = outside?.x ?? player.x,
    sy = outside?.y ?? player.y;
  let best = Infinity,
    street = 'Margem do bairro';
  for (const o of roads) {
    if (!o.name || !overlaps(o.b, [sx - 40, sy - 40, sx + 40, sy + 40])) continue;
    const d = nearest(o.p, sx, sy).d;
    if (d < best) {
      best = d;
      street = o.name;
    }
  }
  if (!indoors) {
    const preferred = /Salinas de Mossor|Agostinho Alves Marinho/.test(street) ? -1 : 1;
    setBearing(manualBearing ?? preferred);
  }
  $('street').textContent = indoors ? 'Interior · ' + street : street;
  $('state').textContent = indoors ? 'Em abrigo' : Zumbis.estadoHUD() || 'Em exploração';
  $('health').innerHTML = Array.from(
    { length: 8 },
    (_, i) => '<i class="' + (health <= i * 12.5 ? 'off' : '') + '"></i>',
  ).join('');
  const label = indoors
    ? player.y > room.h - 1.5 && Math.abs(player.x - room.w * 0.35) < 1.8
      ? 'Sair pela porta'
      : ''
    : door
      ? 'Entrar no imóvel'
      : '';
  if ($('action').dataset.label !== label) {
    $('action').dataset.label = label;
    $('action').replaceChildren();
    if (label) {
      const btn = document.createElement('button');
      btn.textContent = '[E] ' + label;
      btn.onclick = interact;
      $('action').append(btn);
    }
  }
  drawMap($('mini'), false);
}

// ============================================================================
// DESENHO DO BAIRRO
// Chão, sombras, objetos ordenados por profundidade (casas, árvores, carros,
// zumbis, outros jogadores), silhueta atrás das casas, lanterna e brilho final.
// ============================================================================
function renderOutside() {
  const W = screenCanvas.width,
    H = screenCanvas.height,
    s = zoom,
    ox = Math.round(W / 2 - bearing * cx * s),
    oy = Math.round(H * 0.53 - bearing * cy * Y * s);
  const b = [-ox / s - 4, -oy / s / Y - 6, (W - ox) / s + 4, (H - oy) / s / Y + 48];
  g.setTransform(s, 0, 0, s, ox, oy);
  g.imageSmoothingEnabled = false;
  const worldBox = bearing === 1 ? b : [-b[2], -b[3], -b[0], -b[1]];
  g.save();
  g.scale(bearing, bearing);
  for (let i = Math.floor(worldBox[0] / TILE); i <= Math.floor(worldBox[2] / TILE); i++)
    for (let j = Math.floor(worldBox[1] / TILE); j <= Math.floor(worldBox[3] / TILE); j++)
      g.drawImage(groundTile(i, j), i * TILE, j * TILE * Y, TILE + 0.04, TILE * Y + 0.04);
  g.restore();
  const items = nearby(worldBox).map(viewObject);
  for (const o of items) shadow(g, o);
  player.depth = player.y;
  const viewedPlayer = viewObject(player);
  items.push(viewedPlayer);
  for (const o of infected)
    if (o.x > worldBox[0] && o.x < worldBox[2] && o.y > worldBox[1] && o.y < worldBox[3])
      items.push(viewObject(o));
  if (window.onlineActors)
    for (const o of onlineActors())
      if (o.x > worldBox[0] && o.x < worldBox[2] && o.y > worldBox[1] && o.y < worldBox[3])
        items.push(viewObject(o));
  let hidden = false;
  for (const o of items.sort((a, b) => a.depth - b.depth)) {
    if (o.type === 'house') {
      const a = houseSprite(o);
      if (
        viewedPlayer.y < o.b[3] &&
        viewedPlayer.y > o.b[1] - o.h / Y &&
        viewedPlayer.x > o.b[0] - 1 &&
        viewedPlayer.x < o.b[2] + 1
      ) {
        g.globalAlpha = 0.57;
        hidden = true;
      }
      g.drawImage(a.s, a.x, a.y, a.s.width / unit, a.s.height / unit);
      g.globalAlpha = 1;
    } else if (o.type === 'tree') tree(g, o);
    else if (o.type === 'pole') pole(g, o);
    else if (o.type === 'car') car(g, o);
    else if (o.type === 'zombie') Zumbis.desenhar(g, o);
    else person(g, o);
  }
  if (hidden) {
    g.globalAlpha = 0.42;
    person(g, viewedPlayer);
    g.globalAlpha = 1;
  }
  const px = viewedPlayer.x,
    py = viewedPlayer.y * Y;
  line(
    g,
    [
      [px - 0.65, py + 0.17],
      [px, py + 0.43],
      [px + 0.65, py + 0.17],
    ],
    '#f1cf85',
    0.13,
  );
  if (light) {
    const x = px + face[0] * 3,
      y = py + face[1] * 1.8;
    let glow = g.createRadialGradient(x, y, 0, x, y, 5);
    glow.addColorStop(0, '#ffdf8f66');
    glow.addColorStop(1, '#ffe4a200');
    rect(g, x - 5, y - 5, 10, 10, glow);
  }
  g.setTransform(1, 0, 0, 1, 0, 0);
  const glow = g.createLinearGradient(0, H, W, 0);
  glow.addColorStop(0, '#27334825');
  glow.addColorStop(0.7, '#dca75612');
  glow.addColorStop(1, '#ffe0a226');
  rect(g, 0, 0, W, H, glow);
  if (window.onlineDraw) onlineDraw(g, ox, oy, s);
}

// ============================================================================
// MOVIMENTO
// Move o sobrevivente respeitando colisão (eixo x e eixo y separados).
// ============================================================================
function move(dx, dy) {
  const free = (x, y) =>
    indoors
      ? !roomBlocked(x, y)
      : x > bounds[0] + 3 &&
        x < bounds[2] - 3 &&
        y > bounds[1] + 3 &&
        y < bounds[3] - 3 &&
        !blocked(x, y) &&
        !onWater(x, y);
  if (free(player.x + dx, player.y)) player.x += dx;
  if (free(player.x, player.y + dy)) player.y += dy;
}

// ============================================================================
// PAINEL (PAUSA, MAPA E DERROTA)
// Abre e fecha o diálogo central: pausa (Esc), mapa (M) ou "você foi alcançado".
// ============================================================================
function panel(mode) {
  if ($('panel').open) {
    $('panel').close();
    return;
  }
  keys.clear();
  $('panelTitle').textContent =
    mode === 'map' ? 'Mapa de Vila Itaim' : mode === 'lost' ? 'Você foi alcançado' : 'Exploração pausada';
  $('atlas').hidden = mode !== 'map';
  $('panelText').textContent =
    mode === 'map'
      ? 'Selecione um destino para explorar. A fachada do nº 141 é aproximada a partir do panorama em frente ao endereço. O ponto âmbar indica sua posição.'
      : mode === 'lost'
        ? 'O próximo percurso começa na Rua Abacatuaja.'
        : 'Use as setas ou WASD para andar. Aproxime-se de uma fachada para entrar. A soleira âmbar marca a saída do imóvel.';
  $('trips').hidden = mode !== 'map';
  if (mode === 'map') drawMap($('atlas'), true);
  $('panel').showModal();
}
$('mapButton').onclick = () => panel('map');
$('pause').onclick = () => panel('pause');
$('resume').onclick = $('close').onclick = () => $('panel').close();

// ============================================================================
// CONTROLES
// Teclado (WASD, Shift, E, F, R, M, Esc, Espaço), zoom no mouse e botões de toque.
// ============================================================================
addEventListener('keydown', (e) => {
  if (e.target && /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) return;
  const k = e.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' ', 'escape'].includes(k)) e.preventDefault();
  if (!e.repeat) {
    if (k === 'm') panel('map');
    if (k === 'escape') panel('pause');
    if (k === 'e') interact();
    if (k === 'f') light = !light;
    if (k === ' ') Zumbis.socar();
    if (k === 'r' && !indoors) {
      manualBearing = -bearing;
      setBearing(manualBearing);
    }
  }
  if (!$('panel').open) keys.add(k);
});
addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
addEventListener('blur', () => keys.clear());
screenCanvas.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    zoom = Math.max(4, Math.min(15, zoom - Math.sign(e.deltaY)));
  },
  { passive: false },
);
for (const btn of document.querySelectorAll('[data-dir]')) {
  btn.onpointerdown = (e) => {
    btn.setPointerCapture(e.pointerId);
    keys.add(btn.dataset.dir);
  };
  btn.onpointerup = btn.onpointercancel = () => keys.delete(btn.dataset.dir);
}

// ============================================================================
// LAÇO PRINCIPAL
// A cada quadro: lê as teclas, move o sobrevivente, atualiza a câmera e os zumbis,
// trata a derrota e desenha o bairro (ou o interior da casa).
// ============================================================================
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!$('panel').open) {
    time += dt;
    const axis = (a, b) => Number(a.some((k) => keys.has(k))) - Number(b.some((k) => keys.has(k)));
    let dx = axis(['d', 'arrowright'], ['a', 'arrowleft']),
      dy = axis(['s', 'arrowdown'], ['w', 'arrowup']);
    moving = !!(dx || dy);
    if (moving) {
      started = true;
      const len = Math.hypot(dx, dy),
        speed = keys.has('shift') ? 5.6 : 3.1;
      face = [dx / len, dy / len];
      if (indoors) {
        const a = (dx + dy) / Math.SQRT2,
          b = (dy - dx) / Math.SQRT2;
        dx = a;
        dy = b;
      }
      const direction = indoors ? 1 : bearing;
      move(((direction * dx) / len) * dt * speed, ((direction * dy) / len) * dt * speed);
      step += dt * speed * 4;
    }
    if (!indoors) {
      cx += (player.x - cx) * Math.min(1, dt * 9);
      cy += (player.y - cy) * Math.min(1, dt * 9);
      contact = Math.max(0, contact - dt);
      Zumbis.atualizar(dt);
      if (health <= 0) {
        health = 100;
        started = false;
        player.x = cx = start[0];
        player.y = cy = start[1];
        Zumbis.reiniciar();
        panel('lost');
      }
      renderOutside();
    } else renderRoom(g);
    elapsedUI += dt;
    if (elapsedUI > 0.2) {
      updateUI();
      elapsedUI = 0;
    }
  }
  requestAnimationFrame(frame);
}

// ============================================================================
// INÍCIO DO JOGO
// Cria os botões de viagem do mapa e inicia o laço principal.
// ============================================================================
for (const spot of tours) {
  const btn = document.createElement('button');
  btn.textContent = spot.name;
  btn.onclick = () => {
    indoors = null;
    outside = null;
    manualBearing = null;
    const road = roads.find((o) => o.name.includes(spot.road) && nearest(o.p, spot.x, spot.y).d < 16);
    const point = road ? nearest(road.p, spot.x, spot.y).point : [spot.x, spot.y];
    player.x = cx = point[0];
    player.y = cy = point[1];
    started = false;
    contact = 0;
    setBearing(-1);
    $('panel').close();
    updateUI();
  };
  $('trips').append(btn);
}
zoom = 10;
updateUI();
requestAnimationFrame(frame);

// ============================================================================
// MARCOS DO BAIRRO
// Fachadas desenhadas a partir dos panoramas: Paróquia São José Operário (arcos,
// escadaria, palmeiras) e a garagem da Rua Salinas. Aparecem com a câmera virada.
// ============================================================================
function landmark(c, o) {
  const church = o.id === 5767,
    garage = o.id === 5400;
  if (!church && !garage) return;
  const a = church ? [250.4, -54.9] : [289.2, -29.5],
    b = church ? [236.6, -67.8] : [285.6, -32.9];
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]),
    dx = (b[0] - a[0]) / len,
    dy = (b[1] - a[1]) / len;
  const pt = (u, v, h = 0) => [-(a[0] + dx * u - dy * v), -(a[1] + dy * u + dx * v) * Y - h];
  const panel = (pts, col) =>
    polygon(
      c,
      pts.map((q) => pt(...q)),
      col,
    );
  const stroke = (pts, col, w) =>
    line(
      c,
      pts.map((q) => pt(...q)),
      col,
      w,
    );
  const face = (u, v, z, w, h, col) =>
    panel(
      [
        [u, v, z],
        [u + w, v, z],
        [u + w, v, z + h],
        [u, v, z + h],
      ],
      col,
    );
  if (garage) {
    const h = 3.05;
    face(0, 0.06, 0, len, h, '#888384');
    face(0.14, 0.1, 0.03, len * 0.88, 2.48, '#535557');
    for (let k = 0.14; k < 2.46; k += 0.16)
      stroke(
        [
          [0.15, 0.13, k],
          [len * 0.91, 0.13, k],
        ],
        '#797b7b',
        0.055,
      );
    panel(
      [
        [0, -1.5, 3.9],
        [len, -1.5, 3.9],
        [len, 0.6, h],
        [0, 0.6, h],
      ],
      '#a66d4e',
    );
    for (let i = 0; i < len; i += 0.2)
      stroke(
        [
          [i, -1.5, 3.9],
          [i, 0.6, h],
        ],
        '#d49367',
        0.09,
      );
    face(len * 0.69, 0.15, 2.1, 0.38, 0.15, '#d4cbb7');
    return;
  }
  const L = len,
    m = L / 2,
    wall = 7.1,
    ridge = 11.7;
  panel(
    [
      [0, -13, wall],
      [m, -13, ridge],
      [m, 0, ridge],
      [0, 0, wall],
    ],
    '#8d8976',
  );
  panel(
    [
      [m, -13, ridge],
      [L, -13, wall],
      [L, 0, wall],
      [m, 0, ridge],
    ],
    '#aaa38c',
  );
  panel(
    [
      [0, 0, 0],
      [L, 0, 0],
      [L, 0, wall],
      [m, 0, ridge],
      [0, 0, wall],
    ],
    '#c5c096',
  );
  panel(
    [
      [L * 0.19, 0.07, 0],
      [L * 0.81, 0.07, 0],
      [L * 0.81, 0.07, 8.1],
      [m, 0.07, ridge],
      [L * 0.19, 0.07, 8.1],
    ],
    '#a1a477',
  );
  stroke(
    [
      [0, 0.08, wall],
      [m, 0.08, ridge],
      [L, 0.08, wall],
    ],
    '#eee1af',
    0.24,
  );
  function arch(u, z, w, h) {
    panel(
      [
        [u - w / 2, 0.14, z],
        [u + w / 2, 0.14, z],
        [u + w / 2, 0.14, z + h * 0.73],
        [u, 0.14, z + h],
        [u - w / 2, 0.14, z + h * 0.73],
      ],
      '#ecdfb6',
    );
    panel(
      [
        [u - w * 0.36, 0.16, z + 0.16],
        [u + w * 0.36, 0.16, z + 0.16],
        [u + w * 0.36, 0.16, z + h * 0.72],
        [u, 0.16, z + h * 0.9],
        [u - w * 0.36, 0.16, z + h * 0.72],
      ],
      '#53616a',
    );
    stroke(
      [
        [u, 0.18, z + 0.14],
        [u, 0.18, z + h * 0.87],
      ],
      '#aaa89b',
      0.065,
    );
  }
  arch(m, 4, 1.38, 5.5);
  arch(m - 1.35, 4, 1.05, 4.65);
  arch(m + 1.35, 4, 1.05, 4.65);
  arch(L * 0.09, 1.2, 1.0, 3.9);
  arch(L * 0.91, 1.2, 1.0, 3.9);
  face(m - 1.62, 0.16, 0, 3.24, 3.2, '#927e63');
  face(m - 1.3, 0.18, 0.1, 2.6, 2.85, '#644c3c');
  panel(
    [
      [0, 0],
      [L, 0],
      [L, 5.2],
      [0, 5.2],
    ],
    '#bbb6a1',
  );
  for (let k = 0; k < 5; k++)
    panel(
      [
        [m - 2.7, 0.24 + k * 0.44, 0.67 - k * 0.13],
        [m + 2.7, 0.24 + k * 0.44, 0.67 - k * 0.13],
        [m + 2.7, 0.68 + k * 0.44, 0.54 - k * 0.13],
        [m - 2.7, 0.68 + k * 0.44, 0.54 - k * 0.13],
      ],
      k % 2 ? '#aa9980' : '#d1c1a2',
    );
  for (const u of [m - 3.7, m + 3.7])
    stroke(
      [
        [u, 2.6, 0],
        [u, 2.6, 3.35],
      ],
      '#c9c7ae',
      0.1,
    );
  panel(
    [
      [m - 3.9, 0.18, 3.65],
      [m + 3.9, 0.18, 3.65],
      [m + 3.9, 2.8, 3.31],
      [m - 3.9, 2.8, 3.31],
    ],
    '#9ea999',
  );
  for (const u of [L * 0.18, L * 0.78]) {
    stroke(
      [
        [u, 1.9, 0],
        [u - 0.1, 1.9, 7.2],
      ],
      '#86795e',
      0.35,
    );
    for (let i = 0; i < 11; i++) {
      const ang = i * 2.4;
      stroke(
        [
          [u, 1.9, 7],
          [u + Math.cos(ang) * 1.2, 1.9 + Math.sin(ang) * 0.9, 7.65],
          [u + Math.cos(ang) * 2.7, 1.9 + Math.sin(ang) * 2, 6.4],
        ],
        i % 2 ? '#647649' : '#788951',
        0.25,
      );
    }
  }
  face(0, 5.1, 0, L, 0.48, '#939d6d');
  for (let i = 0; i < L; i += 0.35)
    stroke(
      [
        [i, 5.1, 0.46],
        [i, 5.1, 1.95],
      ],
      '#494d42',
      0.065,
    );
  stroke(
    [
      [0, 5.1, 1.94],
      [L, 5.1, 1.94],
    ],
    '#504e43',
    0.11,
  );
}

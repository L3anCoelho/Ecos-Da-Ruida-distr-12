// Eco das Ruínas (Distrito 12): junta o mapa, o sobrevivente, a câmera, os controles e a tela.
// Coordenadas em metros: x para leste, y para o sul e z para cima (veja cidade.js).
// A cidade vem do cidade.js, os modelos do arte.js e quem desenha é a cena.js.
'use strict';

// ============================================================================
// ATALHOS E CONTAS
// ============================================================================
const $ = (id) => document.getElementById(id),
  screenCanvas = $('scene'),
  camada = $('camada'), // nomes, balões e avisos por cima da cena
  g = camada.getContext('2d'),
  bounds = [-838, -864, 841, 791], // limites do mapa
  keys = new Set();
const choice = (arr, r) => arr[Math.floor(r() * arr.length)];
// Sorteio que dá sempre a mesma sequência para a mesma semente.
function rng(seed) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
// Linha simples num canvas (mapas).
function line(c, p, col, w) {
  c.beginPath();
  p.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
  c.strokeStyle = col;
  c.lineWidth = w;
  c.stroke();
}
function polygon(c, p, fill) {
  c.beginPath();
  p.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
  c.closePath();
  c.fillStyle = fill;
  c.fill();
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
const { houses, roads, rivers } = city;

// ============================================================================
// GRADE ESPACIAL E COLISÃO
// Divide o mapa em células de 45 m para achar rápido o que está perto.
// ============================================================================
const grid = new Map();
function register(o) {
  for (let x = Math.floor(o.b[0] / 45); x <= Math.floor(o.b[2] / 45); x++)
    for (let y = Math.floor(o.b[1] / 45); y <= Math.floor(o.b[3] / 45); y++) {
      const k = x + ',' + y;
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
      (r.loop ? inside(r.p, x, y) : nearest(r.p, x, y).d < r.w / 2),
  );
}
// Verdadeiro se o ponto está dentro de uma casa ou de um veículo.
function blocked(x, y) {
  return nearby([x - 1, y - 1, x + 1, y + 1]).some((o) =>
    o.type === 'house'
      ? inside(o.p, x, y)
      : o.m &&
        Math.abs((x - o.x) * o.dx + (y - o.y) * o.dy) < o.m.a + 0.15 &&
        Math.abs((y - o.y) * o.dx - (x - o.x) * o.dy) < o.m.l + 0.12,
  );
}
// Colisão dentro de uma casa: paredes e móveis.
function roomBlocked(x, y, comodo = room) {
  if (!inside(comodo.p, x, y) || nearest([...comodo.p, comodo.p[0]], x, y).d < 0.27) return true;
  const [u, v] = comodo.dentro(x, y);
  return comodo.moveis.some(
    (o) => o.tipo !== 'tapete' && Math.abs(u - o.u) < o.w / 2 + 0.16 && Math.abs(v - o.v) < o.l / 2 + 0.16,
  );
}

// ============================================================================
// POPULAÇÃO DO BAIRRO
// Árvores, postes, veículos e infectados que o cidade.js espalhou pelas ruas.
// ============================================================================
const infected = [];
function prop(type, x, y, id, dx = 1, dy = 0) {
  const o = { type, x, y, id, dx, dy, b: [x - 3, y - 3, x + 3, y + 3] };
  register(o);
  return o;
}
// Tira um objeto da grade.
function retirar(o) {
  for (let x = Math.floor(o.b[0] / 45); x <= Math.floor(o.b[2] / 45); x++)
    for (let y = Math.floor(o.b[1] / 45); y <= Math.floor(o.b[3] / 45); y++) {
      const l = grid.get(x + ',' + y),
        i = l ? l.indexOf(o) : -1;
      if (i >= 0) l.splice(i, 1);
    }
}
// Atualiza a grade quando um veículo anda.
function realocar(o) {
  const r = o.m ? o.m.a + 1 : 3,
    b = [o.x - r, o.y - r, o.x + r, o.y + r],
    cel = (q) => q.map((v) => Math.floor(v / 45)).join();
  if (cel(b) !== cel(o.b)) {
    retirar(o);
    o.b = b;
    register(o);
  } else o.b = b;
}
{
  let id = 0;
  for (const c of city.chunks.values())
    for (const o of c.props) {
      if (o.kind === 'arvore') prop('tree', o.x, o.y, id++);
      if (o.kind === 'poste') prop('pole', o.x, o.y, id++);
    }
  for (const o of city.parked) {
    const c = prop('car', o.x, o.y, id++, -Math.sin(o.angle), Math.cos(o.angle));
    Veiculos.novo(c, o.type, o.wreck);
    realocar(c);
  }
  for (const o of city.infected) infected.push(Zumbis.criar(o.x, o.y, o.dx, o.dy, o.seed));
}
infected.forEach((z, n) => (z.n = n)); // número fixo de cada zumbi (usado no online)

// Lugares do mapa (botões do painel M).
const tours = [
  { name: 'Salinas · paróquia', x: 245, y: -73 },
  { name: 'Salinas · nº 141 aproximado', x: 288, y: -33, baixo: true },
  { name: 'Agostinho Alves Marinho', x: -80, y: -72, nomeAntes: true },
  { name: 'Abacatuaja', x: 0, y: 0 },
  { name: 'Margem do Tietê', x: 112, y: -312 },
].map((o) => {
  // sempre no meio de uma rua livre
  const rua = roads
    .filter((r) => r.w > 4)
    .map((r) => nearest(r.p, o.x, o.y))
    .sort((a, b) => a.d - b.d)[0];
  let [x, y] = rua.point;
  for (let k = 0; k < 60 && (blocked(x, y) || onWater(x, y)); k++) {
    x = rua.point[0] + Math.cos(k * 2.4) * k * 0.12;
    y = rua.point[1] + Math.sin(k * 2.4) * k * 0.12;
  }
  return { ...o, x, y };
});
// Ponto de reinício quando o sobrevivente é alcançado (Rua Abacatuaja).
const start = [tours[3].x, tours[3].y];

// ============================================================================
// ESTADO DO SOBREVIVENTE
// ============================================================================
const player = { x: tours[0].x, y: tours[0].y, type: 'player', id: 0 };
let abertura = 0, // quanto a câmera abre com a velocidade do carro
  cx = player.x, // para onde a câmera olha
  cy = player.y,
  zoom = 36, // pixels da tela por metro (roda do mouse)
  indoors = null, // casa em que estou
  room = null, // e o interior dela
  health = 100,
  time = 0,
  light = false,
  last = 0,
  step = 0,
  face = [1, 0], // para onde olho, no mapa
  started = false,
  moving = false,
  elapsedUI = 0,
  contact = 0;
const olhar = { fx: 1, fy: 0 }; // direção desenhada, que vira aos poucos

// ============================================================================
// MAPA E RADAR
// ============================================================================
const LADO_MAPA = 1400,
  LARG = bounds[2] - bounds[0],
  ALT = bounds[3] - bounds[1],
  miniature = document.createElement('canvas');
miniature.width = miniature.height = LADO_MAPA;
{
  const c = miniature.getContext('2d');
  c.fillStyle = '#28342b';
  c.fillRect(0, 0, LADO_MAPA, LADO_MAPA);
  c.setTransform(
    LADO_MAPA / LARG,
    0,
    0,
    LADO_MAPA / ALT,
    (-bounds[0] * LADO_MAPA) / LARG,
    (-bounds[1] * LADO_MAPA) / ALT,
  );
  for (const w of rivers) {
    if (w.loop) polygon(c, w.p, '#537b78');
    else line(c, w.p, '#537b78', w.w);
  }
  for (const o of houses) polygon(c, o.p, '#525d50');
  for (const o of roads) line(c, o.p, '#a0a28a', o.w * 0.9);
}
function seta(c, x, y, ang, r, cor) {
  c.save();
  c.translate(x, y);
  c.rotate(ang);
  c.beginPath();
  c.moveTo(0, -r);
  c.lineTo(r * 0.72, r * 0.8);
  c.lineTo(0, r * 0.4);
  c.lineTo(-r * 0.72, r * 0.8);
  c.closePath();
  c.fillStyle = cor;
  c.strokeStyle = '#1c2620';
  c.lineWidth = 1.5;
  c.fill();
  c.stroke();
  c.restore();
}
/** Mapa do setor inteiro (M) ou o radar, que gira junto com a câmera. */
function drawMap(canvas, full) {
  const c = canvas.getContext('2d'),
    w = canvas.width,
    h = canvas.height,
    { x: px, y: py } = Mundo.lugar(),
    rumo = Math.atan2(face[0], -face[1]),
    outros = Mundo.jogadores().filter((q) => !q.eu);
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.fillStyle = '#28342b';
  c.fillRect(0, 0, w, h);
  if (!full) {
    const k = 0.95, // pixels por metro
      o = Cena.camera.orbita;
    c.translate(w / 2, h / 2);
    c.rotate(-o);
    c.drawImage(miniature, (bounds[0] - px) * k, (bounds[1] - py) * k, LARG * k, ALT * k);
    for (const q of outros) {
      c.fillStyle = '#bdd28a';
      const a = Math.atan2(q.y - py, q.x - px),
        d = Math.min(Math.hypot(q.x - px, q.y - py) * k, h / 2 - 6);
      c.beginPath();
      c.arc(Math.cos(a) * d, Math.sin(a) * d, 4, 0, 7);
      c.fill();
    }
    seta(c, 0, 0, rumo, 8, '#e8bf68');
    return;
  }
  c.drawImage(miniature, 0, 0, w, h);
  const em = (x, y) => [((x - bounds[0]) * w) / LARG, ((y - bounds[1]) * h) / ALT];
  c.font = '11px Consolas, monospace';
  for (const spot of tours) {
    const [x, y] = em(spot.x, spot.y);
    c.fillStyle = '#ecce94';
    c.fillRect(x - 2, y - 2, 5, 5);
    // lugares vizinhos: cada nome vai para um lado
    c.textAlign = spot.nomeAntes ? 'right' : 'left';
    c.fillText(spot.name, x + (spot.nomeAntes ? -7 : 7), y + (spot.baixo ? 14 : 4));
  }
  c.textAlign = 'left';
  for (const q of outros) {
    const [x, y] = em(q.x, q.y);
    c.fillStyle = '#bdd28a';
    c.beginPath();
    c.arc(x, y, 5, 0, 7);
    c.fill();
    c.fillText(q.nome, x + 8, y - 6);
  }
  seta(c, ...em(px, py), rumo, 10, '#e8bf68');
}

// ============================================================================
// TELA
// ============================================================================
function resize() {
  const b = $('stage').getBoundingClientRect(),
    k = Math.min(2, devicePixelRatio || 1);
  Cena.medir(b.width, b.height, Graficos.v.escala);
  camada.width = Math.max(1, Math.round(b.width * k));
  camada.height = Math.max(1, Math.round(b.height * k));
}
Graficos.aoMudar(resize);
addEventListener('resize', resize);
resize();
if (!Cena.ok) $('semGL').hidden = false;

// ============================================================================
// HUD
// ============================================================================
const ICONES = [
  [/^Ver/, 'olho'],
  [/^Descer/, 'descer'],
  [/^Dirigir/, 'volante'],
  [/carona/, 'carro'],
  [/farol/, 'farol'],
  [/Buzinar/, 'buzina'],
  [/luz/, 'luz'],
  [/rancar/, 'cadeado'],
  [/Entrar|Sair|porta/, 'porta'],
  [/ngatar|Guinchar|Soltar/, 'gancho'],
  [/Comer|Beber/, 'comida'],
];
function botaoDeAcao(a) {
  const btn = document.createElement('button'),
    i = document.createElement('i'),
    icone = ICONES.find(([q]) => q.test(a.texto));
  btn.type = 'button';
  btn.className = 'botao';
  btn.title = a.texto;
  btn.setAttribute('aria-label', a.texto);
  i.className = 'ic ic-' + (icone ? icone[1] : 'mao');
  btn.append(
    i,
    Object.assign(document.createElement('kbd'), { textContent: a.tecla }),
    Object.assign(document.createElement('span'), { textContent: a.texto }),
  );
  btn.onclick = () => {
    Mundo.usar(a.tecla.toLowerCase());
    btn.blur();
  };
  return btn;
}
function updateUI() {
  const { x: sx, y: sy } = Mundo.lugar();
  let best = Infinity,
    street = 'Margem do bairro';
  for (const o of roads) {
    if (!o.name || !overlaps(o.b, [sx - 40, sy - 40, sx + 40, sy + 40])) continue;
    const { d } = nearest(o.p, sx, sy);
    if (d < best) {
      best = d;
      street = o.name;
    }
  }
  $('street').textContent = indoors ? 'Interior · ' + street : street;
  const carro = Mundo.carro();
  $('state').textContent = indoors
    ? Mundo.porta(indoors.id).trancada
      ? 'Em abrigo · porta trancada'
      : 'Em abrigo'
    : Zumbis.estadoHUD() || (carro ? 'No carro' : 'Em exploração');
  $('hora').textContent = Luz.relogio();
  const graus = Math.round((((Cena.camera.orbita * 180) / Math.PI) % 360) + 360) % 360;
  $('norte').textContent =
    ['N', 'NE', 'L', 'SE', 'S', 'SO', 'O', 'NO'][Math.round(graus / 45) % 8] +
    ' · ' +
    String(graus).padStart(3, '0') +
    '°';
  $('painelCarro').hidden = !carro;
  if (carro) {
    $('fotoCarro').style.backgroundPosition = `${(carro.modelo / (art.vehicles.length - 1)) * 100}% 0`;
    $('nomeCarro').textContent = carro.m.nome;
    $('vel').textContent = Math.round(Math.abs(carro.v) * 3.6);
    $('motor').textContent = carro.quebrado || carro.vida <= 0 ? 'NÃO PEGA' : Math.round(carro.vida) + '%';
    $('puxando').textContent =
      carro.reboque === null
        ? ''
        : Veiculos.lista[carro.reboque].type === 'carroca'
          ? 'Puxando a carroça'
          : 'Guinchando um carro';
  }
  $('health').style.width = Math.max(0, health) + '%';
  $('health').classList.toggle('baixa', health < 35);
  $('quem').textContent = window.__online?.nome || Personagens.pegar(meuPersonagem).nome;
  Mochila.barra();
  const lista = Mundo.acoes(),
    chave = lista.map((a) => a.tecla + a.texto).join('|');
  if ($('action').dataset.label !== chave) {
    $('action').dataset.label = chave;
    $('action').replaceChildren(...lista.map(botaoDeAcao));
  }
  drawMap($('mini'), false);
}

// ============================================================================
// MOVIMENTO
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
  // um carro parou em cima de mim: deixa sair, mas não para dentro de uma casa
  const preso = !indoors && !free(player.x, player.y),
    naCasa = (x, y) => nearby([x, y, x, y]).some((o) => o.type === 'house' && inside(o.p, x, y)),
    pode = (x, y) => free(x, y) || (preso && !naCasa(x, y) && !onWater(x, y));
  if (pode(player.x + dx, player.y)) player.x += dx;
  if (pode(player.x, player.y + dy)) player.y += dy;
}
const correndo = () => keys.has('shift') || Toque.correndo();
function mover(dt) {
  const axis = (a, b) => Number(a.some((k) => keys.has(k))) - Number(b.some((k) => keys.has(k)));
  const dx = axis(['d', 'arrowright'], ['a', 'arrowleft']) || Toque.andar.x,
    dy = axis(['s', 'arrowdown'], ['w', 'arrowup']) || Toque.andar.y,
    carro = Mundo.carro();
  if (carro) {
    // sentado: o boneco vai junto com o carro
    if (dx || dy) started = true;
    moving = false;
    player.x = carro.x;
    player.y = carro.y;
    face = [carro.dx, carro.dy];
    return;
  }
  if (Olhos.ativa()) Olhos.acompanhar();
  moving = !!(dx || dy);
  if (!moving) return;
  started = true;
  // as teclas valem para a tela: W é sempre para longe da câmera
  const len = Math.hypot(dx, dy),
    c = Math.cos(Cena.camera.orbita),
    s = Math.sin(Cena.camera.orbita),
    vx = (c * dx - s * dy) / len,
    vy = (s * dx + c * dy) / len,
    peso = Mundo.maos.has(Mundo.meuId) ? 0.78 : 1, // carregando algo anda mais devagar
    // no direcional do celular, empurrar pouco anda devagar
    speed = (correndo() ? 5.6 : 3.1) * peso * Math.max(0.4, Math.min(1, len));
  if (!Mochila.mirando && !Olhos.ativa()) face = [vx, vy];
  if (Mochila.mirando && Terceira.ativa()) face = Terceira.frente();
  move(vx * dt * speed, vy * dt * speed);
  step += dt * speed * 2.6;
}

// ============================================================================
// PAINEL (PAUSA, MAPA E DERROTA)
// ============================================================================
// No online o mundo não para: abrir a pausa, o mapa ou a mochila só solta as teclas.
const janelaAberta = () => $('menu').open || $('panel').open || $('mochila').open;
const pausado = () => janelaAberta() && Mundo.papel === 'offline';
function panel(mode) {
  if ($('panel').open) {
    $('panel').close();
    return;
  }
  if ($('mochila').open) $('mochila').close();
  keys.clear();
  $('panelTitle').textContent =
    mode === 'map' ? 'Mapa de Vila Itaim' : mode === 'lost' ? 'Você foi alcançado' : 'Exploração pausada';
  $('atlas').hidden = mode !== 'map';
  $('opcoes').hidden = mode !== 'pause';
  $('panelText').textContent =
    mode === 'map'
      ? 'Escolha um destino para ir até lá. A seta amarela é você.'
      : mode === 'lost'
        ? `${caiuPara ? caiuPara + ' derrubou você. ' : ''}Você acorda na Rua Abacatuaja, com a sua mochila.`
        : Mundo.papel === 'offline'
          ? 'O jogo está parado. Aqui dá para ajustar os gráficos se estiver travando.'
          : 'No online o jogo continua rodando enquanto esta janela está aberta. Cuidado.';
  $('trips').hidden = mode !== 'map';
  $('panel').showModal();
  if (mode === 'map') drawMap($('atlas'), true);
}
$('mapButton').onclick = $('viewMap').onclick = () => panel('map');
$('pause').onclick = () => panel('pause');
$('visao').onclick = () => {
  Olhos.trocar();
  $('visao').blur();
};
$('resume').onclick = $('close').onclick = () => $('panel').close();
for (const spot of tours) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.textContent = spot.name;
  btn.onclick = () => {
    if (Mundo.carro()) Mundo.pedir({ k: 'sair' });
    indoors = room = null;
    player.x = cx = spot.x;
    player.y = cy = spot.y;
    started = false;
    contact = 0;
    $('panel').close();
    updateUI();
  };
  $('trips').append(btn);
}

// ============================================================================
// CONTROLES
// Teclado, zoom na roda, arrastar para girar, clicar para atacar e botões de toque.
// ============================================================================
const ZOOM = { min: 10, max: 64 };
let zoomAlvo = zoom,
  orbitaAlvo = Cena.camera.orbita,
  inclinaAlvo = 0.2; // quanto a câmera olha de cima (negativo: olha para o alto)
const girarCamera = (rad) => (Cabine.ativa() ? Cabine.virar(rad) : (orbitaAlvo += rad)); // a pé, nas duas câmeras
const afastar = (passos) =>
  Cabine.ativa()
    ? Cabine.aproximar(passos)
    : Olhos.ativa()
      ? Olhos.aproximar(passos)
      : (zoomAlvo = Math.max(ZOOM.min, Math.min(ZOOM.max, zoomAlvo * Math.exp(-passos * 0.12))));
addEventListener('keydown', (e) => {
  if (e.target && /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) return;
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const k = e.key.toLowerCase();
  if ($('mochila').open) {
    if ((k === 'b' || k === 'i') && !e.repeat) Mochila.alternar();
    return;
  }
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' ', 'escape'].includes(k)) e.preventDefault();
  if (!e.repeat) {
    if ($('menu').open) return;
    if (k === 'm') panel('map');
    if (k === 'escape' && !Olhos.acabouDeSoltar) panel('pause');
    if ($('panel').open) return;
    if (k === 'b' || k === 'i') {
      Mochila.alternar();
      return;
    }
    if (k === 'f') ligarLanterna();
    if (k === 'p') Olhos.trocar();
    if (k === ' ') Zumbis.socar();
    if (k === 'r') Mochila.recarregar();
    if (k === '1') Mochila.equipar(Mochila.quantos('pregos') ? 'pregos' : 'bastao');
    if (k === '2') Mochila.equipar('pistola');
    if (k === '3') Mochila.equipar(null);
    if ('ecxlghqz'.includes(k)) Mundo.usar(k);
  }
  if (!janelaAberta()) keys.add(k);
});
function ligarLanterna() {
  if (!light && !Mochila.quantos('lanterna')) {
    Mundo.aviso('Você está sem lanterna.');
    return;
  }
  light = !light;
  Som.tocar('interruptor');
}
addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
addEventListener('blur', () => keys.clear());
screenCanvas.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    // cada "clique" da roda muda uns 12%; no touchpad acompanha o dedo
    afastar(Math.max(-3, Math.min(3, (e.deltaY * (e.deltaMode === 1 ? 33 : 1)) / 100)));
  },
  { passive: false },
);
// arrastar gira e inclina a câmera; clicar sem arrastar ataca naquela direção
const dedos = new Map();
let arrastou = 0,
  pinca = 0;
screenCanvas.addEventListener('pointerdown', (e) => {
  if (Olhos.clicou(e)) return;
  screenCanvas.setPointerCapture(e.pointerId);
  dedos.set(e.pointerId, [e.clientX, e.clientY]);
  if (dedos.size === 1) arrastou = 0;
  else arrastou = 99;
  pinca = 0;
});
screenCanvas.addEventListener('pointermove', (e) => {
  const antes = dedos.get(e.pointerId);
  if (!antes) return;
  const dx = e.clientX - antes[0],
    dy = e.clientY - antes[1];
  dedos.set(e.pointerId, [e.clientX, e.clientY]);
  if (dedos.size === 2) {
    const [a, b] = [...dedos.values()],
      d = Math.hypot(a[0] - b[0], a[1] - b[1]);
    if (pinca) afastar((pinca - d) / 40);
    pinca = d;
    return;
  }
  arrastou += Math.abs(dx) + Math.abs(dy);
  if (arrastou < 6) return;
  screenCanvas.classList.add('girando');
  const gx = dx * Graficos.v.ladoX,
    gy = dy * Graficos.v.ladoY;
  if (Terceira.ativa()) {
    Terceira.virar(gx * 0.0065, gy * 0.004);
    return;
  }
  if (Cabine.ativa()) {
    Cabine.virar(gx * 0.005, gy * 0.004);
    return;
  }
  Olhos.virar(gx * 0.0055, gy * 0.0045);
});
function soltarDedo(e) {
  if (!dedos.delete(e.pointerId)) return;
  screenCanvas.classList.remove('girando');
  if (e.type !== 'pointerup' || arrastou >= 6 || dedos.size || janelaAberta()) return;
  // no celular o toque na cena é só para olhar: atacar tem botão
  if (!Mundo.carro() && e.pointerType === 'mouse') Zumbis.socar(true);
}
screenCanvas.addEventListener('pointerup', soltarDedo);
screenCanvas.addEventListener('pointercancel', soltarDedo);
screenCanvas.addEventListener('contextmenu', (e) => e.preventDefault());
for (const [id, k] of [
  ['rotateLeft', 1],
  ['rotateRight', -1],
])
  $(id).onclick = () => {
    girarCamera((k * Math.PI) / 4);
    $(id).blur();
  };

// ============================================================================
// CENA
// Junta tudo que aparece neste quadro e entrega para a cena.js.
// ============================================================================
let recorte = 0;
/** Alguma casa ou árvore está entre a câmera e o sobrevivente? */
function tapado(x, y) {
  const o = Cena.camera,
    sobe = Math.tan(o.inclina),
    fx = -Math.sin(o.orbita),
    fy = Math.cos(o.orbita),
    longe = Math.min(45, 27 / sobe),
    telhado = window.Cenario3D?.ativo() ? 1.9 : 0.8, // quanto o telhado passa da parede
    perto = nearby(
      box([
        [x - 2, y - 2],
        [x + 2, y + 2],
        [x + fx * longe, y + fy * longe],
      ]),
    ).filter((q) => (q.type === 'house' && q !== indoors) || q.type === 'tree');
  for (let t = 0.5; t < longe; t += 0.5) {
    const u = x + fx * t,
      v = y + fy * t,
      z = 0.9 + t * sobe;
    for (const q of perto)
      if (
        q.type === 'house'
          ? q.h + telhado > z && inside(q.p, u, v)
          : z < 6 && z > 1.8 && Math.hypot(q.x - u, q.y - v) < 1.5
      )
        return true;
  }
  return false;
}
const folhas = new Map(); // porta -> quanto está aberta (0 a 1), para a folha girar aos poucos
let ultimaCasa = null;
function objetosDaCena(dt, foco) {
  const lista = [],
    { largura, altura } = Cena.camera,
    casa = indoors ? indoors.id : null;
  // pedaço do chão que aparece na tela
  const cantos = [
    [0, 0],
    [largura, 0],
    [0, altura],
    [largura, altura],
  ].map(([x, y]) => {
    const [a, b] = Cena.noChao(x, y),
      d = Math.hypot(a - foco.x, b - foco.y) || 1,
      k = Math.min(1, ($('menu').open ? 130 : 190) / d);
    return [foco.x + (a - foco.x) * k, foco.y + (b - foco.y) * k];
  });
  const v = box(cantos).map((n, i) => n + (i < 2 ? -9 : 9)),
    dentro = (o) => o.x > v[0] && o.x < v[2] && o.y > v[1] && o.y < v[3];
  const porDentro = Cabine.ativa() && !$('menu').open,
    olhos = Olhos.ativa() && !$('menu').open,
    ombro = Terceira.ativa(),
    miudo = zoom > 13 || porDentro || olhos || ombro; // de longe não dá para ver itens nem maçanetas
  const noite = Luz.escuro() > 0.1;
  for (const o of nearby(v)) {
    if (o.m) {
      for (const p of Veiculos.objetos(o)) {
        p.fora = !Cena.visivel(p.x, p.y, 1, o.m.a + 1);
        p.recorta = false;
        // visto de dentro, o próprio carro só faz a sombra: o interior vem do cabine.js
        if (porDentro && o === Mundo.carro() && p.veiculo) p.fora = p.soSombra = true;
        lista.push(p);
      }
      continue;
    }
    if (o.type !== 'house') continue;
    const p = Mundo.porta(o.id);
    if (noite && p.luz && o !== indoors)
      lista.push({
        m: Cena.modelo('janelas-' + o.id, () => city.janelas(o)),
        x: 0,
        y: 0,
        semSombra: true,
        recorta: true,
      });
    if (!miudo) continue;
    const e = Mundo.entrada(o);
    if (!e || !Cena.visivel(e.x, e.y, 1, 2)) continue;
    const a = Math.atan2(-e.nx, e.ny),
      alvo = p.aberta ? 1 : 0,
      agora = folhas.get(o.id) ?? alvo,
      abre = agora + (alvo - agora) * Math.min(1, dt * 9);
    folhas.set(o.id, abre);
    const peca = (parte, x = e.x, y = e.y, ang = a) =>
      lista.push({
        m: Cena.modelo('porta-' + parte, () => art.porta(parte)),
        x,
        y,
        z: 0.04,
        a: ang,
        recorta: o !== indoors,
      });
    if (o !== indoors) peca(noite && p.luz && p.aberta ? 'acesa' : 'marco');
    if (p.quebrada) peca('cacos');
    else
      peca(
        p.trancada ? 'trancada' : 'folha',
        e.x - Math.cos(a) * 0.5 + e.nx * 0.16,
        e.y - Math.sin(a) * 0.5 + e.ny * 0.16,
        a + abre * 1.85,
      );
  }
  // em primeira pessoa a casa tem paredes inteiras, janelas e teto
  const qual = casa === null ? null : casa + (olhos || ombro ? '-inteira' : '');
  if (qual !== ultimaCasa) {
    if (ultimaCasa !== null) Cena.esquecer('comodo');
    ultimaCasa = qual;
  }
  if (indoors)
    lista.push({
      m: Cena.modelo('comodo', () => (olhos || ombro ? Mundo.casaInteira(casa) : room.malha)),
      x: 0,
      y: 0,
    });
  // cargas e itens do chão
  if (miudo) {
    for (const o of Mundo.cargas)
      if (o.on && dentro(o))
        lista.push({
          m: Cena.modelo('carga-' + o.tipo, () => art.carga(o.tipo)),
          x: o.x,
          y: o.y,
          z: 0.05,
          a: o.id,
        });
    for (const o of Mundo.chao.values())
      if (o.casa === casa && dentro(o))
        lista.push({
          m: Cena.modelo('item-' + o.tipo, () => art.objects[o.tipo].mesh),
          x: o.x,
          y: o.y,
          z: casa === null ? 0.12 : 0.16,
          a: o.id * 1.7 + time * 0.8,
          escala: 1.5,
        });
  }
  for (const z of infected)
    if (dentro(z) && (z.casa === null || z.casa === casa)) lista.push(...Zumbis.objetos(z));
  for (const o of window.onlineActors ? onlineActors(casa) : [])
    if (dentro(o)) lista.push(...Personagens.objetos(o));
  if (!Mundo.carro())
    for (const p of Personagens.objetos(euDesenhado())) {
      // com a câmera nos olhos, o próprio corpo só faz sombra
      if (olhos || (ombro && Terceira.colada)) p.fora = p.soSombra = true;
      lista.push(p);
    }
  return lista;
}
function euDesenhado() {
  return {
    x: player.x,
    y: player.y,
    z: indoors ? 0.1 : 0.03,
    fx: olhar.fx,
    fy: olhar.fy,
    pers: meuPersonagem,
    moving,
    run: correndo(),
    ph: step,
    arma: Mochila.mao,
    golpe: Zumbis.golpe,
    mira: Mochila.mirando,
    luz: light,
    mao: Mundo.maos.get(Mundo.meuId),
    ferido: contact > 0.7,
  };
}
let eraPorDentro = '';
function render(dt) {
  if (!Cena.ok) return;
  const o = Cena.camera,
    carro = Mundo.carro(),
    macio = Math.min(1, dt * 10);
  Olhos.atualizar();
  const porDentro = Cabine.ativa() && !$('menu').open,
    olhos = Olhos.ativa() && !$('menu').open,
    ombro = Terceira.ativa(),
    modo = porDentro ? 'cabine' : olhos ? 'olhos' : ombro ? 'terceira' : '';
  if (modo) {
    if (porDentro) Cabine.mirar(dt, carro);
    else if (olhos) Olhos.mirar(dt);
    else Terceira.mirar(dt);
    recorte = 0;
  } else {
    if (eraPorDentro) o.orbita = orbitaAlvo;
    o.orbita += (orbitaAlvo - o.orbita) * macio;
    o.inclina += (0.74 - o.inclina) * macio;
    Cena.mirar(cx, cy, 0.8, zoom / (1 + abertura));
  }
  if (eraPorDentro !== modo) {
    document.documentElement.classList.toggle('cabine', porDentro);
    document.documentElement.classList.toggle('olhos', olhos);
    eraPorDentro = modo;
  }
  document.documentElement.classList.toggle('terceira', ombro && !carro);
  $('ferido').style.opacity = Math.max(0, contact - 0.3);
  const foco = { x: player.x, y: player.y, z: 0 },
    // olha três pontos: o meio do corpo e um pouco para cada lado
    alvo =
      !modo &&
      [0, -0.6, 0.6].some((k) => tapado(player.x + Math.cos(o.orbita) * k, player.y + Math.sin(o.orbita) * k))
        ? (indoors ? 9 : carro ? 6 : 4) * zoom
        : 0;
  recorte += (alvo - recorte) * Math.min(1, dt * 7);
  // vira o boneco aos poucos
  const k = Math.min(1, dt * 16);
  olhar.fx += (face[0] - olhar.fx) * k;
  olhar.fy += (face[1] - olhar.fy) * k;
  const n = Math.hypot(olhar.fx, olhar.fy);
  if (n < 0.05) [olhar.fx, olhar.fy] = face;
  else {
    olhar.fx /= n;
    olhar.fy /= n;
  }
  const sol = Luz.sol(),
    { luzes, brilhos } = Luz.coletar(
      porDentro
        ? { x: carro.x + carro.dx * 14, y: carro.y + carro.dy * 14 }
        : olhos
          ? { x: player.x + face[0] * 10, y: player.y + face[1] * 10 }
          : ombro
            ? { x: cx + Math.sin(o.orbita) * 10, y: cy - Math.cos(o.orbita) * 10 }
            : { x: cx, y: cy },
      Math.min(110, o.dist * 0.9 + 8),
    );
  if (porDentro && Luz.escuro() > 0.05) {
    if (luzes.length >= 8) luzes.pop();
    luzes.unshift(Cabine.luz(carro));
  }
  // o cenario3d.js desenha o visual novo; a cena.js, o anterior. Os dois recebem o mesmo pedido
  (window.Cenario3D?.ativo() ? Cenario3D : Cena).desenhar({
    ambiente: Luz.ambiente(),
    sol: sol.dir,
    forca: sol.forca,
    noite: Luz.escuro(),
    ceu: Luz.corDoCeu(),
    tempo: time,
    lado: Graficos.v.sombras ? Graficos.v.sombra : 0,
    luzes,
    brilhos,
    objetos: objetosDaCena(dt, { x: cx, y: cy }),
    foco,
    raioRecorte: recorte,
    menosCasa: indoors ? indoors.id : null,
    cabine: porDentro ? Cabine.objetos(carro, dt) : olhos ? Olhos.maos() : null,
    maos: olhos, // o que está nas mãos acompanha o olhar
    abrigado: olhos && !!indoors,
    lataria: porDentro ? Cabine.porFora(carro) : null,
  });
  // nomes, avisos dos zumbis e riscos de tiro por cima
  const esc = camada.width / o.largura;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, camada.width, camada.height);
  g.setTransform(esc, 0, 0, esc, 0, 0);
  for (const t of Mundo.riscos) {
    const idade = time - t.t;
    if (idade > 0.12 || idade < 0) continue;
    const [a, b, perto] = Cena.naTela(t.x, t.y, 1.35),
      [c, d, longe] = Cena.naTela(t.tx, t.ty, 1.1);
    if (perto < 0.5 || longe < 0.5) continue; // passou por trás de quem olha de dentro do carro
    g.globalAlpha = 1 - idade / 0.12;
    line(
      g,
      [
        [a, b],
        [c, d],
      ],
      '#ffe9a8',
      2,
    );
    g.globalAlpha = 1;
  }
  Zumbis.marcas(g);
  const item = !carro && Mundo.itemPerto(player.x, player.y);
  if (item) etiqueta(item.x, item.y, 0.7, Mochila.ITENS[item.tipo].nome);
  if (window.onlineDraw) onlineDraw(g, indoors ? indoors.id : null);
}
function etiqueta(x, y, z, texto) {
  const [a, b] = Cena.naTela(x, y, z);
  g.font = '11px Consolas, monospace';
  g.textAlign = 'center';
  const w = g.measureText(texto).width + 10;
  g.fillStyle = '#18211ecc';
  g.fillRect(a - w / 2, b - 16, w, 16);
  g.fillStyle = '#dec086';
  g.fillText(texto, a, b - 4);
}

// ============================================================================
// LAÇO PRINCIPAL
// ============================================================================
// Um passo do jogo inteiro (também roda sem desenhar quando a aba do host está escondida).
function passo(dt) {
  time += dt;
  mover(dt);
  Veiculos.atualizar(dt);
  const carro = Mundo.carro();
  if (carro) {
    player.x = carro.x;
    player.y = carro.y;
  }
  contact = Math.max(0, contact - dt);
  Mochila.atualizar(dt);
  Zumbis.atualizar(dt);
  Mundo.atualizar(dt);
  if (health <= 0) derrota();
}
let caiuPara = null; // quem me derrubou, se foi outro jogador
function derrota() {
  caiuPara = Mundo.derrotado();
  if (Mundo.carro()) Mundo.pedir({ k: 'sair' });
  if (Mundo.maos.has(Mundo.meuId)) Mundo.pedir({ k: 'largar', x: Mundo.lugar().x, y: Mundo.lugar().y });
  health = 100;
  indoors = room = null;
  player.x = cx = start[0];
  player.y = cy = start[1];
  if (Mundo.papel === 'offline') {
    started = false;
    Zumbis.reiniciar();
  }
  if ($('mochila').open) $('mochila').close();
  if (!$('panel').open) panel('lost');
}
let desenhado = 0,
  quadros = 0,
  fpsT = 0,
  fpsMedido = 60;
function frame(now) {
  requestAnimationFrame(frame);
  const parado = pausado(),
    max = parado ? 20 : Graficos.v.fps;
  if (max && now - desenhado < 1000 / max - 3) return;
  desenhado = now;
  const dt = Math.max(0, Math.min(0.05, (now - last) / 1000));
  last = now;
  if (now - fpsT > 1000) {
    fpsMedido = Math.round((quadros * 1000) / (now - fpsT));
    $('fps').hidden = !Graficos.v.mostrarFps;
    $('fps').textContent = fpsMedido + ' FPS';
    quadros = 0;
    fpsT = now;
  }
  quadros++;
  if (parado) {
    // na tela inicial a câmera passeia devagar em volta do sobrevivente
    if ($('menu').open) orbitaAlvo += dt * 0.05;
    render(dt);
    return;
  }
  Toque.atualizar();
  passo(dt);
  zoom += (zoomAlvo - zoom) * Math.min(1, dt * 12);
  const carro = Mundo.carro(),
    v = carro ? Math.hypot(carro.v, carro.lat) : 0,
    frente = carro ? carro.v * 0.35 : 0;
  abertura += (Math.min(0.4, v / 45) - abertura) * Math.min(1, dt * 1.5);
  // longe demais (entrou numa casa, viajou): vai direto
  if (Math.hypot(player.x - cx, player.y - cy) > 30) [cx, cy] = [player.x, player.y];
  cx += (player.x + (carro ? carro.dx * frente : 0) - cx) * Math.min(1, dt * (carro ? 5 : 9));
  cy += (player.y + (carro ? carro.dy * frente : 0) - cy) * Math.min(1, dt * (carro ? 5 : 9));
  // girar com as teclas , e .
  if (keys.has(',')) girarCamera(dt * 1.9);
  if (keys.has('.')) girarCamera(-dt * 1.9);
  render(dt);
  elapsedUI += dt;
  if (elapsedUI > 0.2) {
    updateUI();
    elapsedUI = 0;
  }
}

Mundo.iniciar();
XavierSprites.preparar();
Mochila.comecar();
updateUI();
requestAnimationFrame(frame);

// Servidor do jogo: arquivos estáticos + WebSocket do modo online.
//  - Contas, posições e chat persistidos no Supabase (server/db.js)
//  - Posições sincronizadas a 15 Hz
//  - Chat de texto com histórico
//  - Sinalização WebRTC para o chat de voz (o áudio vai direto entre jogadores)
//
// Uso: npm start   (variáveis opcionais: PORT, HOST, SUPABASE_URL, SUPABASE_KEY, DB=memory, TLS_KEY, TLS_CERT)

import http from 'node:http';
import https from 'node:https';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { openDatabase } from './db.js';
// Mesmas medidas do jogo.js (coordenadas em metros do bairro.js).
const WORLD_ID = 'vila-itaim-original';
const BOUNDS = [-838, -864, 841, 791];
const SPAWN = { x: 244.8, y: -74.8 }; // Paróquia São José Operário (tours[0] do jogo)
const RUN_SPEED = 5.6; // m/s (Shift no jogo.js)
const CAR_SPEED = 38; // m/s, limite para quem está num carro (veiculos.js)
const PLAYER_COLORS = 8;
const NET = {
  protocol: 3,
  tickRate: 15,
  sendRate: 15,
  maxChat: 200,
  chatHistory: 40,
  maxPlayers: 32,
  nameMin: 3,
  nameMax: 16,
};

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '0.0.0.0';
const db = openDatabase();

// ---------------------------------------------------------------- estáticos
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ogg': 'audio/ogg',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.md': 'text/markdown; charset=utf-8',
  '.ico': 'image/x-icon',
};
// Só estas pastas são públicas: o banco e o código do servidor nunca são servidos.
const PUBLIC = [
  'index.html',
  'bairro.js',
  'jogo.js',
  'estilo.css',
  'salinas-leste.js',
  'zumbis.js',
  'online.js',
  'online.css',
  'graficos.js',
  'personagens.js',
  'arte.js',
  'cidade.js',
  'cena.js',
  'cenario3d.js',
  'cenario3d-modelos.js',
  'cenario3d-texturas.js',
  'mochila.js',
  'toque.js',
  'toque.css',
  'interface',
  'sprites',
  'som.js',
  'veiculos.js',
  'cabine.js',
  'olhos.js',
  'terceira.js',
  'xavier360.js',
  'xavier-sprites.js',
  'teste-xavier.html',
  'mundo.js',
  'luz.js',
  'sala.js',
  'menu.js',
  'lib',
];

function serveStatic(req, res) {
  let urlPath;
  try {
    urlPath = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  } catch {
    res.writeHead(400).end();
    return;
  }
  if (urlPath === '/') urlPath = '/index.html';
  if (urlPath === '/health') {
    res
      .writeHead(200, { 'content-type': 'application/json' })
      .end(JSON.stringify({ ok: true, online: hub.clients.size }));
    return;
  }
  const rel = path.normalize(urlPath).replace(/^([\\/])+/, '');
  const top = rel.split(/[\\/]/)[0];
  const file = path.join(ROOT, rel);
  if (!PUBLIC.includes(top) || !file.startsWith(ROOT)) {
    res.writeHead(404).end('404');
    return;
  }
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) {
      res.writeHead(404).end('404');
      return;
    }
    res.writeHead(200, {
      'content-type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
      'cache-control': 'no-cache',
    });
    fs.createReadStream(file).pipe(res);
  });
}

const tls =
  process.env.TLS_KEY && process.env.TLS_CERT
    ? { key: fs.readFileSync(process.env.TLS_KEY), cert: fs.readFileSync(process.env.TLS_CERT) }
    : null;
const server = tls ? https.createServer(tls, serveStatic) : http.createServer(serveStatic);

// ---------------------------------------------------------------- hub online
const NAME_RE = new RegExp(`^[A-Za-z0-9_\\-À-ÿ]{${NET.nameMin},${NET.nameMax}}$`);
const dirOf = (fx, fy) => ((Math.round(Math.atan2(fy, fx) / (Math.PI / 4)) % 8) + 8) % 8;
const fromDir = (d) => ({
  fx: Math.round(Math.cos((d * Math.PI) / 4) * 100) / 100,
  fy: Math.round(Math.sin((d * Math.PI) / 4) * 100) / 100,
});

class Hub {
  constructor() {
    this.clients = new Map(); // id do jogador -> cliente
    this.nextSnap = null;
  }

  publicInfo(c) {
    return {
      id: c.id,
      name: c.name,
      color: c.color,
      x: c.x,
      y: c.y,
      fx: c.fx,
      fy: c.fy,
      anim: c.anim,
      inside: c.inside,
      voice: c.voice,
      ...c.extra,
    };
  }

  /** Quem manda no mundo (zumbis, portas, cargas): o que está conectado há mais tempo. */
  host() {
    return this.clients.values().next().value || null;
  }

  send(c, msg) {
    if (c.ws.readyState === 1) c.ws.send(JSON.stringify(msg));
  }

  broadcast(msg, except = null) {
    const data = JSON.stringify(msg);
    for (const c of this.clients.values()) if (c !== except && c.ws.readyState === 1) c.ws.send(data);
  }

  async handleHello(ws, msg, meta) {
    const name = String(msg.name || '').trim();
    const pass = String(msg.pass || '');
    if (msg.v !== NET.protocol)
      return this.reject(ws, 'Versão do jogo diferente da do servidor. Atualize a página.');
    if (!NAME_RE.test(name))
      return this.reject(
        ws,
        `Apelido inválido: use ${NET.nameMin} a ${NET.nameMax} letras, números, _ ou -.`,
      );
    if (pass.length < 4 || pass.length > 64)
      return this.reject(ws, 'A senha precisa ter entre 4 e 64 caracteres.');
    if (this.clients.size >= NET.maxPlayers) return this.reject(ws, 'Servidor cheio.');

    let auth;
    try {
      auth = await db.login(name, pass, WORLD_ID, PLAYER_COLORS);
    } catch (e) {
      console.error('[db]', e.message);
      return this.reject(ws, 'Banco de dados indisponível. Tente de novo em instantes.');
    }
    if (!auth || !auth.ok) return this.reject(ws, auth?.error || 'Falha no login.');
    if (ws.readyState !== 1) {
      db.endSession(auth.token).catch(() => {});
      return undefined;
    }
    const p = auth.player;

    // Mesmo apelido conectado em outra aba: derruba a sessão antiga.
    const old = this.clients.get(p.id);
    if (old) {
      this.send(old, { t: 'kicked', msg: 'Você entrou em outro lugar.' });
      old.ws.close(4001, 'duplicado');
      this.remove(old);
    }

    const saved = auth.state; // posição salva neste mapa (ou null)
    const start = saved
      ? { x: saved.x, y: saved.y, ...fromDir(saved.dir) }
      : { x: SPAWN.x + (Math.random() * 4 - 2), y: SPAWN.y, fx: 0, fy: 1 };

    const c = {
      ws,
      id: p.id,
      name: p.username,
      color: p.color,
      x: start.x,
      y: start.y,
      fx: start.fx,
      fy: start.fy,
      anim: 'idle',
      inside: false,
      voice: false,
      lastMoveAt: Date.now(),
      lastChatAt: 0,
      msgBudget: 90,
      dirty: true,
      token: auth.token, // token da sessão no banco (só o servidor conhece)
    };
    meta.client = c;
    this.clients.set(c.id, c);

    c.extra = { pers: String(msg.pers || '').slice(0, 20) };
    this.send(c, {
      t: 'welcome',
      host: this.host().id,
      id: c.id,
      name: c.name,
      color: c.color,
      created: auth.created,
      x: c.x,
      y: c.y,
      fx: c.fx,
      fy: c.fy,
      world: WORLD_ID,
      players: [...this.clients.values()].filter((o) => o !== c).map((o) => this.publicInfo(o)),
      chat: (auth.chat || []).slice(-NET.chatHistory).map((m) => ({ name: m.name, text: m.text, at: m.at })),
    });
    this.broadcast({ t: 'join', player: this.publicInfo(c) }, c);
    this.system(`${c.name} entrou no bairro.`);
    if (this.host() !== c) this.send(this.host(), { t: 'estado', id: c.id });
    console.log(`[online] ${c.name} entrou (${this.clients.size} conectados)`);
  }

  reject(ws, msg) {
    if (ws.readyState === 1) ws.send(JSON.stringify({ t: 'error', msg }));
    ws.close(4000, 'rejeitado');
  }

  system(text) {
    this.broadcast({ t: 'chat', system: true, text, at: new Date().toISOString() });
  }

  handle(c, msg) {
    switch (msg.t) {
      case 'state':
        return this.onState(c, msg);
      case 'chat':
        return this.onChat(c, msg);
      case 'voice':
        return this.onVoice(c, msg);
      case 'rtc':
        return this.onRtc(c, msg);
      case 'speaking':
        c.speaking = !!msg.on;
        return this.broadcast({ t: 'speaking', id: c.id, on: c.speaking }, c);
      // Mundo compartilhado: o servidor só repassa; quem calcula é o host.
      case 'acao':
        return this.send(this.host(), { t: 'acao', de: c.id, a: msg.a });
      case 'mov':
        if (!Array.isArray(msg.l) || msg.l.length > 40) return undefined;
        return this.broadcast({ t: 'mov', l: msg.l }, c);
      case 'mundo': {
        if (this.host() !== c) return undefined;
        const alvo = msg.para ? this.clients.get(Number(msg.para)) : null;
        if (msg.para) return alvo && this.send(alvo, { t: 'mundo', d: msg.d });
        return this.broadcast({ t: 'mundo', d: msg.d }, c);
      }
      case 'ping':
        return this.send(c, { t: 'pong', c: msg.c });
      default:
        return undefined;
    }
  }

  onState(c, msg) {
    const x = Number(msg.x),
      y = Number(msg.y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    const now = Date.now();
    const dt = Math.min(1, (now - c.lastMoveAt) / 1000);
    const carro = Number.isInteger(msg.carro) ? msg.carro : null;
    const maxStep =
      (carro !== null || c.extra?.carro != null ? CAR_SPEED : RUN_SPEED) *
        Math.max(dt, 1 / NET.sendRate) *
        1.6 +
      1.5; // metros, com folga para lag
    const dist = Math.hypot(x - c.x, y - c.y);
    c.lastMoveAt = now;
    if (dist > maxStep) {
      // Movimento impossível: corrige o cliente para a última posição válida.
      this.send(c, { t: 'correct', x: c.x, y: c.y });
      return;
    }
    c.x = Math.max(BOUNDS[0], Math.min(BOUNDS[2], x));
    c.y = Math.max(BOUNDS[1], Math.min(BOUNDS[3], y));
    const fx = Number(msg.fx),
      fy = Number(msg.fy);
    if (Number.isFinite(fx) && Number.isFinite(fy) && Math.hypot(fx, fy) > 0.1) {
      c.fx = Math.round(fx * 100) / 100;
      c.fy = Math.round(fy * 100) / 100;
    }
    c.inside = !!msg.inside;
    c.anim = ['idle', 'walk', 'run'].includes(msg.anim) ? msg.anim : 'idle';
    c.extra = {
      pers: String(msg.pers || '').slice(0, 20),
      casa: Number.isInteger(msg.casa) ? msg.casa : null,
      arma: String(msg.arma || '').slice(0, 12),
      carro,
      luz: !!msg.luz,
      golpe: !!msg.golpe,
    };
    c.dirty = true;
  }

  onChat(c, msg) {
    const now = Date.now();
    if (now - c.lastChatAt < 500)
      return this.send(c, { t: 'chat', system: true, text: 'Calma: espere um instante entre mensagens.' });
    let text = String(msg.text || '')
      .replace(/[\u0000-\u001f\u007f]/g, '')
      .trim()
      .slice(0, NET.maxChat);
    if (!text) return;
    c.lastChatAt = now;
    db.addChat(c.token, text).catch((e) => console.error('[db] chat', e.message));
    this.broadcast({ t: 'chat', id: c.id, name: c.name, text, at: new Date().toISOString() });
  }

  onVoice(c, msg) {
    const on = !!msg.on;
    if (on === c.voice) return;
    c.voice = on;
    if (on) {
      // Quem entra na voz recebe a lista e faz as ofertas WebRTC (evita colisão de ofertas).
      const peers = [...this.clients.values()].filter((o) => o !== c && o.voice).map((o) => o.id);
      this.send(c, { t: 'voice-peers', ids: peers });
    }
    this.broadcast({ t: 'voice', id: c.id, on }, c);
  }

  onRtc(c, msg) {
    const target = this.clients.get(Number(msg.to));
    if (!target || !c.voice || !target.voice) return;
    const data = msg.data;
    if (!data || typeof data !== 'object' || JSON.stringify(data).length > 32000) return;
    this.send(target, { t: 'rtc', from: c.id, data });
  }

  tick() {
    const players = [];
    for (const c of this.clients.values()) {
      if (!c.dirty) continue;
      c.dirty = false;
      players.push({
        id: c.id,
        x: Math.round(c.x * 100) / 100,
        y: Math.round(c.y * 100) / 100,
        fx: c.fx,
        fy: c.fy,
        anim: c.anim,
        inside: c.inside,
        ...c.extra,
      });
    }
    if (players.length) this.broadcast({ t: 'snap', at: Date.now(), players });
    // Orçamento anti-flood: ~90 mensagens/s por cliente.
    for (const c of this.clients.values()) c.msgBudget = Math.min(180, c.msgBudget + 90 / NET.tickRate);
  }

  persist(c) {
    return db
      .saveState(c.token, WORLD_ID, c.x, c.y, dirOf(c.fx, c.fy))
      .catch((e) => console.error('[db] falha ao salvar', e.message));
  }

  remove(c) {
    if (this.clients.get(c.id) !== c) return;
    const mandava = this.host() === c;
    this.clients.delete(c.id);
    if (mandava && this.host()) this.broadcast({ t: 'host', id: this.host().id });
    this.persist(c)
      .then(() => db.endSession(c.token))
      .catch(() => {});
    this.broadcast({ t: 'leave', id: c.id });
    if (c.voice) this.broadcast({ t: 'voice', id: c.id, on: false });
    this.system(`${c.name} saiu.`);
    console.log(`[online] ${c.name} saiu (${this.clients.size} conectados)`);
  }
}

const hub = new Hub();
const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 256 * 1024 });

wss.on('connection', (ws) => {
  const meta = { client: null };
  const helloTimer = setTimeout(() => {
    if (!meta.client) ws.close(4002, 'sem login');
  }, 10000);
  ws.on('message', (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      return;
    }
    if (!msg || typeof msg.t !== 'string') return;
    if (!meta.client) {
      if (msg.t === 'hello' && !meta.pending) {
        clearTimeout(helloTimer);
        meta.pending = true;
        hub.handleHello(ws, msg, meta).catch((e) => {
          console.error('[online]', e);
          hub.reject(ws, 'Erro no servidor.');
        });
      }
      return;
    }
    const c = meta.client;
    if (--c.msgBudget < 0) return; // descarta flood
    hub.handle(c, msg);
  });
  ws.on('close', () => {
    clearTimeout(helloTimer);
    if (meta.client) hub.remove(meta.client);
  });
  ws.on('error', () => {});
});

setInterval(() => hub.tick(), 1000 / NET.tickRate);
setInterval(() => {
  for (const c of hub.clients.values()) hub.persist(c);
}, 20000);

async function shutdown() {
  console.log('\nSalvando jogadores e encerrando...');
  const guard = setTimeout(() => process.exit(0), 4000);
  await Promise.all(
    [...hub.clients.values()].map((c) =>
      hub
        .persist(c)
        .then(() => db.endSession(c.token))
        .catch(() => {}),
    ),
  );
  clearTimeout(guard);
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

server.listen(PORT, HOST, () => {
  const proto = tls ? 'https' : 'http';
  console.log(`Servidor do jogo em ${proto}://localhost:${PORT}`);
  console.log(`Banco: ${db.label}`);
  if (!tls) console.log('Dica: o chat de voz exige localhost ou HTTPS (veja o README).');
});

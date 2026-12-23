// Teste do jogo (index.html + jogo.js + online.js) no Chrome/Edge headless.
// Verifica: carrega sem erros, o sobrevivente anda e corre, o modo online
// conecta dois jogadores, sincroniza posição, chat de texto e voz WebRTC.
// Uso: npm run test:browser   (usa banco em memória; não grava no Supabase)
import { spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = process.env.OUT_DIR || path.join(tmpdir(), 'varzea-screenshots');
const PORT = 4100 + Math.floor(Math.random() * 800),
  DBG = 9500 + Math.floor(Math.random() * 400);
mkdirSync(OUT, { recursive: true });
const tmp = mkdtempSync(path.join(tmpdir(), 'varzea-'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (n, ok, extra = '') => {
  results.push(ok);
  console.log(`${ok ? 'OK  ' : 'FALHA'} ${n}${extra ? ' — ' + extra : ''}`);
};

const BROWSER = [
  process.env.BROWSER,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
]
  .filter(Boolean)
  .find((p) => existsSync(p));
if (!BROWSER) {
  console.error('Nenhum Chrome/Edge encontrado. Defina BROWSER=caminho.');
  process.exit(1);
}

const server = spawn(process.execPath, ['server/server.js'], {
  cwd: ROOT,
  env: { ...process.env, PORT: String(PORT), DB: 'memory' },
  stdio: 'ignore',
});
const chrome = spawn(
  BROWSER,
  [
    '--headless=new',
    `--remote-debugging-port=${DBG}`,
    `--user-data-dir=${path.join(tmp, 'p')}`,
    '--no-first-run',
    '--window-size=1280,720',
    '--use-fake-ui-for-media-stream',
    '--use-fake-device-for-media-stream',
    '--autoplay-policy=no-user-gesture-required',
    '--disable-renderer-backgrounding',
    '--disable-background-timer-throttling',
    'about:blank',
  ],
  { stdio: 'ignore' },
);

function rpc(url) {
  const ws = new WebSocket(url, { perMessageDeflate: false, maxPayload: 256 * 1024 * 1024 });
  const pend = new Map();
  let id = 0;
  const errors = [];
  ws.on('message', (raw) => {
    const m = JSON.parse(raw.toString());
    if (m.id && pend.has(m.id)) {
      const p = pend.get(m.id);
      pend.delete(m.id);
      m.error ? p.rej(new Error(m.error.message)) : p.res(m.result);
    }
    if (m.method === 'Runtime.exceptionThrown')
      errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
    if (
      m.method === 'Log.entryAdded' &&
      m.params.entry.level === 'error' &&
      !/favicon/.test(m.params.entry.url || '')
    )
      errors.push(m.params.entry.text);
  });
  const send = (method, params = {}) =>
    new Promise((res, rej) => {
      pend.set(++id, { res, rej });
      ws.send(JSON.stringify({ id, method, params }));
    });
  return {
    ws,
    send,
    errors,
    open: () =>
      new Promise((r, j) => {
        ws.once('open', r);
        ws.once('error', j);
      }),
  };
}

let browser;
async function newPage() {
  if (!browser) {
    const v = await (await fetch(`http://127.0.0.1:${DBG}/json/version`)).json();
    browser = rpc(v.webSocketDebuggerUrl);
    await browser.open();
  }
  const { targetId } = await browser.send('Target.createTarget', { url: 'about:blank', newWindow: true });
  const p = rpc(`ws://127.0.0.1:${DBG}/devtools/page/${targetId}`);
  await p.open();
  await p.send('Runtime.enable');
  await p.send('Log.enable');
  await p.send('Emulation.setDeviceMetricsOverride', {
    width: 1280,
    height: 720,
    deviceScaleFactor: 1,
    mobile: false,
  });
  p.eval = async (e) => {
    const r = await p.send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails)
      throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  p.waitFor = async (e, ms = 20000) => {
    const t = Date.now();
    while (Date.now() - t < ms) {
      try {
        if (await p.eval(e)) return true;
      } catch {
        /* carregando */
      }
      await sleep(150);
    }
    return false;
  };
  p.key = (key, type) =>
    p.send('Input.dispatchKeyEvent', {
      type,
      key,
      code: key.length === 1 ? 'Key' + key.toUpperCase() : key,
      windowsVirtualKeyCode: key.length === 1 ? key.toUpperCase().charCodeAt(0) : key === 'Shift' ? 16 : 13,
    });
  p.hold = async (keys, ms) => {
    for (const k of keys) await p.key(k, 'keyDown');
    await sleep(ms);
    for (const k of keys) await p.key(k, 'keyUp');
    await sleep(60);
  };
  p.shot = async (name) => {
    const r = await p.send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(path.join(OUT, name + '.png'), Buffer.from(r.data, 'base64'));
  };
  return p;
}

try {
  for (let i = 0; i < 100; i++) {
    try {
      await fetch(`http://127.0.0.1:${DBG}/json/version`);
      break;
    } catch {
      await sleep(200);
    }
  }
  for (let i = 0; i < 60; i++) {
    try {
      if ((await fetch(`http://127.0.0.1:${PORT}/health`)).ok) break;
    } catch {
      await sleep(150);
    }
  }
  const URL = `http://localhost:${PORT}/`;

  const p = await newPage();
  await p.send('Page.navigate', { url: URL });
  check(
    'jogo original carrega',
    await p.waitFor(
      "typeof player !== 'undefined' && document.getElementById('street').textContent.length > 3",
    ),
  );
  await sleep(1500);
  const isolar =
    "for(const q of infected){if(Math.hypot(q.x-player.x,q.y-player.y)<25&&q.estado!=='morto'){q.x=q.ox=q.x+400;q.y=q.oy=q.y+400}}health=100;if(document.getElementById('panel').open)document.getElementById('panel').close();true";
  const velocidade = async (teclas) => {
    await p.eval(isolar);
    for (const k of teclas) await p.key(k, 'keyDown');
    await sleep(250);
    const a0 = await p.eval('[player.x, player.y, performance.now()]');
    await sleep(1000);
    const a1 = await p.eval('[player.x, player.y, performance.now()]');
    for (const k of teclas) await p.key(k, 'keyUp');
    await sleep(100);
    return Math.hypot(a1[0] - a0[0], a1[1] - a0[1]) / ((a1[2] - a0[2]) / 1000);
  };
  const walk = await velocidade(['d']);
  check('sobrevivente anda (~3,1 m/s)', walk > 2 && walk < 3.6, `${walk.toFixed(2)} m/s`);
  const run = await velocidade(['Shift', 'a']);
  check('corre com Shift (~5,6 m/s)', run > 4 && run < 6.4, `${run.toFixed(2)} m/s`);
  check('botão ONLINE no cabeçalho', await p.eval("!!document.getElementById('onlineBtn')"));

  // ---------------------------------------------------------- Fase 2: zumbis
  const tipos = await p.eval(
    '(()=>{const n={};for(const z of infected)n[z.tipo]=(n[z.tipo]||0)+1;return n})()',
  );
  check(
    'três tipos de zumbi no mapa',
    tipos.comum > 0 && tipos.corredor > 0 && tipos.resistente > 0,
    JSON.stringify(tipos),
  );
  // utilitário: coloca um zumbi num ponto livre a uma distância do jogador, olhando para ele (ou de costas)
  await p.eval(`window.__z = (dist, deCostas, tipo) => {
    const z = infected.find(q => q.estado !== 'morto' && q.tipo === (tipo || q.tipo) && Math.hypot(q.x - player.x, q.y - player.y) > 20);
    for (let a = 0; a < 6.28; a += .2) {
      const x = player.x + Math.cos(a) * dist, y = player.y + Math.sin(a) * dist;
      if (blocked(x, y) || onWater(x, y)) continue;
      Object.assign(z, { x, y, ox: x, oy: y, estado: 'parado', timer: 99, visto: false, percep: 0, hurtT: 0, recarga: 0, vida: Zumbis.TIPOS[z.tipo].vida });
      const d = Math.hypot(player.x - x, player.y - y);
      z.fx = (player.x - x) / d * (deCostas ? -1 : 1); z.fy = (player.y - y) / d * (deCostas ? -1 : 1);
      if (deCostas || Zumbis.podeVer(z, d)) return z.id;
    }
    return null;
  }; true`);
  await p.eval(isolar);
  const zv = await p.eval('__z(6, false)');
  await sleep(700);
  check(
    'zumbi vê o jogador e persegue',
    zv !== null && (await p.eval(`['perseguir','atacar'].includes(infected.find(q=>q.id===${zv}).estado)`)),
    zv === null ? 'sem posição de teste' : await p.eval(`infected.find(q=>q.id===${zv}).estado`),
  );
  await p.eval(
    `health=100;const z=infected.find(q=>q.id===${zv});z.x=player.x+.8;z.y=player.y;z.ox=z.x;z.oy=z.y;true`,
  );
  await sleep(2500);
  const vida = await p.eval('health');
  check('zumbi ataca e causa dano', vida < 100, `vida ${Math.round(vida)}`);
  await p.eval(`health=100;infected.find(q=>q.id===${zv}).x+=400;true`);
  await p.eval(isolar);
  const zr = await p.eval('__z(5, true)');
  await p.eval('Zumbis.ruido(player.x, player.y, 7); true');
  await sleep(300);
  check(
    'zumbi de costas ouve o ruído e investiga',
    zr !== null &&
      (await p.eval(`['alerta','perseguir','procurar'].includes(infected.find(q=>q.id===${zr}).estado)`)),
    zr === null ? 'sem posição' : await p.eval(`infected.find(q=>q.id===${zr}).estado`),
  );
  await p.eval(`infected.find(q=>q.id===${zr}).x+=400;true`);
  // golpes até matar um comum (60 de vida, 15 por golpe)
  await p.eval(isolar);
  const zg = await p.eval(
    "(()=>{const z=infected.find(q=>q.estado!=='morto'&&q.tipo==='comum'&&Math.hypot(q.x-player.x,q.y-player.y)>20);face[0]=1;face[1]=0;const x=player.x+.9*bearing,y=player.y;Object.assign(z,{x,y,ox:x,oy:y,estado:'parado',timer:99,vida:60,recarga:9,hurtT:0});return z.id})()",
  );
  for (let i = 0; i < 5; i++) {
    await p.eval(
      `(()=>{const z=infected.find(q=>q.id===${zg});if(z.estado!=='morto'){z.x=player.x+.9*bearing;z.y=player.y;z.recarga=9}return true})()`,
    );
    await p.key(' ', 'keyDown');
    await sleep(40);
    await p.key(' ', 'keyUp');
    await sleep(620);
  }
  check(
    'golpe (Espaço) fere e mata o zumbi',
    await p.eval(`infected.find(q=>q.id===${zg}).estado==='morto'`),
    `vida ${await p.eval(`infected.find(q=>q.id===${zg}).vida`)}`,
  );
  // perde o jogador de vista e volta a procurar
  await p.eval(isolar);
  const zp = await p.eval('__z(5, false)');
  await sleep(500);
  const volta = await p.eval('[player.x, player.y]');
  await p.eval(
    '(()=>{for(let a=0;a<6.28;a+=.3){const x=player.x+Math.cos(a)*30,y=player.y+Math.sin(a)*30;if(!blocked(x,y)&&!onWater(x,y)){player.x=x;player.y=y;return true}}return false})()',
  );
  await sleep(4000);
  const estadoPerdido = await p.eval(`infected.find(q=>q.id===${zp}).estado`);
  await p.eval(`player.x=${volta[0]};player.y=${volta[1]};true`);
  check(
    'perde o rastro, procura e volta',
    ['procurar', 'voltar', 'parado'].includes(estadoPerdido),
    estadoPerdido,
  );
  // retrato dos três tipos + um corpo
  await p.eval(isolar);
  await p.eval(
    `(()=>{zoom=15;health=100;const ids=[];for(const t of ['comum','corredor','resistente']){const z=infected.find(q=>q.estado!=='morto'&&q.tipo===t&&Math.hypot(q.x-player.x,q.y-player.y)>20);const k=ids.length;const x=player.x+(k-1)*1.6,y=player.y+2.2;Object.assign(z,{x,y,ox:x,oy:y,estado:'parado',timer:99,fx:0,fy:-1});ids.push(z.id)}const m=infected.find(q=>q.id===${zg});m.x=player.x-1.8;m.y=player.y-1;return true})()`,
  );
  await sleep(600);
  await p.shot('01b-zumbis');
  check('sem erros no console (zumbis)', p.errors.length === 0, p.errors.slice(0, 3).join(' | '));
  check('sem erros no console (sozinho)', p.errors.length === 0, p.errors.slice(0, 3).join(' | '));
  await p.shot('01-jogo');

  const a = await newPage(),
    b = await newPage();
  for (const [pg, name] of [
    [a, 'Ana'],
    [b, 'Beto'],
  ]) {
    await pg.send('Page.navigate', { url: URL });
    await pg.waitFor("typeof player !== 'undefined' && !!document.getElementById('onlineBtn')");
    await pg.eval(
      `(()=>{document.getElementById('onlineBtn').click();document.getElementById('onName').value='${name}';document.getElementById('onPass').value='teste123';document.querySelector('#onlineDialog form').requestSubmit();return true})()`,
    );
  }
  const both =
    (await a.waitFor('__online.connected && __online.remotes.size === 1')) &&
    (await b.waitFor('__online.connected && __online.remotes.size === 1'));
  check('online: dois sobreviventes se veem', both, both ? '' : [...a.errors, ...b.errors].join(' | '));
  if (!both) throw new Error('online indisponível');
  await b.eval('player.x = player.x + 2; true');
  await a.hold(['d'], 600);
  await sleep(600);
  const seen = await b.eval('[...__online.remotes.values()][0].rx');
  const real = await a.eval('player.x');
  check(
    'online: posição sincronizada',
    Math.abs(seen - real) < 0.3,
    `remoto ${seen.toFixed(2)} vs real ${real.toFixed(2)}`,
  );
  await a.eval(
    "(()=>{__online.openChat();const i=document.querySelector('#onChat input');i.value='Alguém na padaria?';document.querySelector('#onChat form').requestSubmit();return true})()",
  );
  check(
    'online: chat de texto',
    await b.waitFor(
      "[...document.querySelectorAll('#onChat .chatLine')].some(l=>l.textContent.includes('Alguém na padaria?'))",
      5000,
    ),
  );
  check('online: balão sobre o sobrevivente', await b.eval('!![...__online.remotes.values()][0].bubble'));
  await a.eval("document.querySelector('#onPanel .onVoice button').click()");
  await sleep(700);
  await b.eval("document.querySelector('#onPanel .onVoice button').click()");
  const rtc = await a.waitFor(
    "[...__online.voice.peers.values()].some(p=>p.pc.connectionState==='connected')",
    15000,
  );
  check('online: voz WebRTC conectada', rtc);
  await a.key('v', 'keyDown');
  await sleep(150);
  const ptt = await a.eval('__online.voice.stream.getAudioTracks()[0].enabled');
  await a.key('v', 'keyUp');
  await sleep(100);
  const pttOff = await a.eval('__online.voice.stream.getAudioTracks()[0].enabled');
  check('online: segurar V para falar', ptt === true && pttOff === false);
  await sleep(1200);
  await b.shot('02-online');
  check(
    'sem erros no console (online)',
    a.errors.length === 0 && b.errors.length === 0,
    [...a.errors, ...b.errors].slice(0, 3).join(' | '),
  );
} catch (e) {
  check('execução sem exceções', false, e.message);
} finally {
  if (process.platform === 'win32')
    spawn('taskkill', ['/PID', String(chrome.pid), '/T', '/F'], { stdio: 'ignore' });
  else chrome.kill();
  server.kill('SIGINT');
  await sleep(500);
  try {
    rmSync(tmp, { recursive: true, force: true });
  } catch {
    /* perfil em uso */
  }
}
console.log(
  `\n${results.filter(Boolean).length}/${results.length} verificações passaram. Screenshots em ${OUT}`,
);
process.exit(results.includes(false) ? 1 : 0);

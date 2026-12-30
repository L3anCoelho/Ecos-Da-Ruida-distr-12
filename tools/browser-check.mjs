// Teste do jogo (index.html + jogo.js + online.js) no Chrome/Edge headless.
// Verifica: carrega sem erros, o sobrevivente anda e corre, o modo online
// conecta dois jogadores, sincroniza posição, chat de texto e voz WebRTC; câmera e
// gráficos, portas, carros, guincho e carga; mochila, armas e montagem; o visual novo no mapa inteiro;
// uma sala host + convidado (PeerJS local); os controles de celular; a câmera de dentro do carro; e a
// primeira pessoa a pé. O tiro de um jogador no outro está na parte "sala".
// Uso: npm run test:browser            (tudo; banco em memória, não grava no Supabase)
//      npm run test:browser -- base    (só uma parte: base, mundo, mochila, visual, sala, celular, cabine ou olhos)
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
const PARTE = process.argv[2] || 'tudo';
const faz = (parte) => PARTE === 'tudo' || PARTE === parte;
const chrome = spawn(
  BROWSER,
  [
    '--headless=new',
    `--remote-debugging-port=${DBG}`,
    `--user-data-dir=${path.join(tmp, 'p')}`,
    '--no-first-run',
    // sem placa de vídeo o navegador desenha o WebGL pelo processador
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--ignore-gpu-blocklist',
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

// gráficos no mínimo, para o teste não depender da velocidade do computador
const LEVE = "Graficos.mudar({ nivel: 'baixa', fps: 0 }); true";

async function testarBase(URL) {
  const p = await newPage();
  await p.send('Page.navigate', { url: URL });
  check(
    'jogo original carrega',
    await p.waitFor(
      "typeof player !== 'undefined' && document.getElementById('street').textContent.length > 3",
    ),
  );
  await p.eval(LEVE);
  await sleep(1500);
  const isolar =
    "for(const q of infected){if(Math.hypot(q.x-player.x,q.y-player.y)<25&&q.estado!=='morto'){q.x=q.ox=q.x+400;q.y=q.oy=q.y+400}}health=100;if(document.getElementById('panel').open)document.getElementById('panel').close();true";
  const velocidade = async (teclas) => {
    await p.eval(isolar);
    for (const k of teclas) await p.key(k, 'keyDown');
    await sleep(250);
    const a0 = await p.eval('[player.x, player.y, time]');
    await sleep(1000);
    const a1 = await p.eval('[player.x, player.y, time]');
    for (const k of teclas) await p.key(k, 'keyUp');
    await sleep(100);
    return Math.hypot(a1[0] - a0[0], a1[1] - a0[1]) / (a1[2] - a0[2]); // relógio do jogo: não depende da placa de vídeo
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
  // golpes de bastão até matar um comum (60 de vida, 22 por golpe)
  await p.eval(isolar);
  const zg = await p.eval(
    "(()=>{const z=infected.find(q=>q.estado!=='morto'&&q.tipo==='comum'&&Math.hypot(q.x-player.x,q.y-player.y)>20);face=[1,0];const x=player.x+.9,y=player.y;Object.assign(z,{x,y,ox:x,oy:y,estado:'parado',timer:99,vida:60,recarga:9,hurtT:0});return z.id})()",
  );
  for (let i = 0; i < 5; i++) {
    await p.eval(
      `(()=>{const z=infected.find(q=>q.id===${zg});if(z.estado!=='morto'){z.x=player.x+.9;z.y=player.y;z.recarga=9}return true})()`,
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
    `(()=>{zoom=zoomAlvo=50;health=100;const ids=[];for(const t of ['comum','corredor','resistente']){const z=infected.find(q=>q.estado!=='morto'&&q.tipo===t&&Math.hypot(q.x-player.x,q.y-player.y)>20);const k=ids.length;const x=player.x+(k-1)*1.6,y=player.y+2.2;Object.assign(z,{x,y,ox:x,oy:y,estado:'parado',timer:99,fx:0,fy:-1});ids.push(z.id)}const m=infected.find(q=>q.id===${zg});m.x=player.x-1.8;m.y=player.y-1;return true})()`,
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
    await pg.eval(LEVE);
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
}

// ---------------------------------------------------- câmera, portas e carros
async function testarMundo(URL) {
  const p = await newPage();
  await p.send('Page.navigate', { url: URL });
  await p.waitFor("typeof Menu !== 'undefined' && document.getElementById('street').textContent.length > 3");
  await p.eval("for (const z of infected) z.estado = 'morto', z.deadT = 99; Mundo.hora = 12; true");
  const roda = (deltaY) =>
    p.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 640, y: 400, deltaX: 0, deltaY });
  const z0 = await p.eval('zoom');
  for (let i = 0; i < 4; i++) await roda(-100);
  await sleep(700);
  const z1 = await p.eval('zoom');
  for (let i = 0; i < 9; i++) await roda(100);
  await sleep(700);
  const z2 = await p.eval('zoom');
  check(
    'roda do mouse aproxima e afasta',
    z1 > z0 * 1.2 && z2 < z0,
    [z0, z1, z2].map(Math.round).join(' > '),
  );
  await p.eval('zoomAlvo = 26; true');
  check(
    'gráficos mudam a resolução',
    await p.eval(
      "(()=>{Graficos.mudar({nivel:'baixa'});const a=screenCanvas.width;Graficos.mudar({nivel:'ultra'});const b=screenCanvas.width;Graficos.mudar({nivel:'media'});return a<b})()",
    ),
  );
  const o0 = await p.eval('Cena.camera.orbita');
  for (const [type, x] of [
    ['mousePressed', 500],
    ['mouseMoved', 560],
    ['mouseMoved', 640],
    ['mouseReleased', 640],
  ])
    await p.send('Input.dispatchMouseEvent', { type, x, y: 400, button: 'left', buttons: 1, clickCount: 1 });
  await sleep(900);
  // o clique prende o mouse na tela (se o navegador deixar) e mexer nele já vira a câmera
  check('mexer o mouse gira a câmera', Math.abs((await p.eval('Cena.camera.orbita')) - o0) > 0.12);
  check(
    'opção de inverter a câmera vale nos dois eixos, dentro e fora do carro, e fica salva',
    await p.eval(`(() => {
      const c = document.getElementById('scene'), ativa = Cabine.ativa, virar = Cabine.virar;
      const toca = (t, x, y) => c.dispatchEvent(new PointerEvent(t, { pointerId: 1, clientX: x, clientY: y }));
      c.setPointerCapture = () => {};
      const arrasta = () => { const a = orbitaAlvo, b = (inclinaAlvo = 0.9);
        toca('pointerdown', 300, 300); toca('pointermove', 340, 330); toca('pointerup', 340, 330);
        return [Math.sign(orbitaAlvo - a), Math.sign(inclinaAlvo - b)]; };
      const muda = (nome, valor) => { const s = [...document.querySelectorAll('label')]
        .find((l) => l.textContent.startsWith(nome)).querySelector('select'); s.value = valor; s.dispatchEvent(new Event('change')); };
      const n = arrasta(); muda('Câmera: lados', '-1'); const i = arrasta(); muda('Câmera: cima e baixo', '-1'); const j = arrasta();
      let dentro; Cabine.ativa = () => true; Cabine.virar = (x, y) => (dentro = [Math.sign(x), Math.sign(y)]); arrasta();
      Cabine.ativa = ativa; Cabine.virar = virar; delete c.setPointerCapture;
      const g = JSON.parse(localStorage.getItem('varzea.graficos')), salvo = g.ladoX === -1 && g.ladoY === -1;
      Graficos.mudar({ ladoX: 1, ladoY: 1 });
      return JSON.stringify([n, i, j, dentro]) === '[[1,-1],[-1,-1],[-1,1],[-1,-1]]' && salvo; })()`),
  );
  check(
    'ponto da tela e ponto do chão combinam',
    await p.eval(
      '(()=>{const [a,b]=Cena.naTela(player.x+4,player.y-3,0),[x,y]=Cena.noChao(a,b);return Math.hypot(x-player.x-4,y-player.y+3)<.05})()',
    ),
  );
  await p.eval(LEVE);
  // anda para longe da câmera com W, em qualquer rotação
  const w =
    await p.eval(`(() => { const [x, y] = tours[0] && [player.x, player.y], o = Cena.camera.orbita; keys.add('w'); mover(0.05); keys.delete('w');
    const d = [player.x - x, player.y - y]; return [d[0] * Math.sin(o) - d[1] * Math.cos(o), Math.hypot(...d)]; })()`);
  check('W anda para longe da câmera', w[1] > 0.05 && w[0] / w[1] > 0.99);

  // casa: entra, tranca, zumbi bate até arrombar
  await p.eval(`window.CASA = nearby([player.x-40,player.y-40,player.x+40,player.y+40])
    .filter(o => o.type === 'house' && Mundo.entrada(o)).sort((a,b) => a.id - b.id)[0];
    { const e = Mundo.entrada(CASA); player.x = e.px; player.y = e.py; } updateUI(); true`);
  await p.hold(['e'], 60);
  check('E entra na casa pela porta', await p.eval('indoors === CASA'));
  await p.hold(['x'], 60);
  check('X tranca a porta', await p.eval('Mundo.porta(CASA.id).trancada'));
  await p.hold(['e'], 60);
  check('porta trancada não deixa sair', await p.eval('indoors === CASA'));
  await p.eval(`window.ZP = infected.find(z => z.tipo === 'comum'); { const e = Mundo.entrada(CASA);
    Object.assign(ZP, { estado: 'perseguir', alvoId: 1, x: e.px + e.nx, y: e.py + e.ny, casa: null, vida: 60, recarga: 0, hurtT: 0, travado: 0, cerco: 0 }); }
    started = true; true`);
  const bateu = await p.waitFor('Mundo.porta(CASA.id).vida < 100', 8000);
  check('zumbi bate na porta trancada', bateu, 'porta em ' + (await p.eval('Mundo.porta(CASA.id).vida')));
  await p.eval('Mundo.machucarPorta(CASA.id, 500); health = 100; true');
  const entrou = await p.waitFor('ZP.casa === CASA.id', 6000);
  check('porta arrebentada: zumbi entra na casa', entrou);
  check('zumbi ataca dentro da casa', await p.waitFor('health < 100', 12000));
  await p.shot('03-casa');
  await p.eval("ZP.estado = 'morto'; ZP.casa = null; health = 100; true");
  await p.hold(['e'], 60);
  check('E sai da casa', await p.eval('indoors === null'));

  // carro: dirigir, virar, bater, engatar carroça, guinchar e levar carga
  await p.eval(`window.C = Veiculos.lista.find(c => c.type === 'car' && !c.quebrado && c.m.a < 2.4);
    Mundo.chao.clear();
    window.RUA = (() => { let m = null, l = 0; for (const r of roads) if (r.w >= 10) for (let i = 1; i < r.p.length; i++) {
      const [a, b] = [r.p[i-1], r.p[i]], d = Math.hypot(b[0]-a[0], b[1]-a[1]); const miolo = (q) => q[0] > bounds[0]+60 && q[0] < bounds[2]-60 && q[1] > bounds[1]+60 && q[1] < bounds[3]-60;
      if (d > l && miolo(a) && miolo(b)) { l = d; m = [a, b, d]; } } return m; })();
    window.pista = (c, t) => { const [a, b, d] = RUA; c.dx = (b[0]-a[0])/d; c.dy = (b[1]-a[1])/d; c.x = a[0]+c.dx*t; c.y = a[1]+c.dy*t; c.v = c.lat = c.giro = 0; realocar(c); };
    for (const o of nearby(box([RUA[0], RUA[1]]))) if (o.type === 'car' || o.type === 'carroca') { o.x = 5000; realocar(o); }
    pista(C, 8); [player.x, player.y] = Veiculos.noMundo(C, 0, C.m.l + 0.6); updateUI(); true`);
  await p.hold(['e'], 60);
  check('E entra no carro como motorista', await p.eval('Mundo.carro() === C && C.ocup[0] === 1'));
  await p.key('w', 'keyDown');
  await sleep(2500);
  await p.key('w', 'keyUp');
  const v = await p.eval('C.v');
  check('W acelera o carro', v > 5, `${(v * 3.6).toFixed(0)} km/h`);
  await p.key(' ', 'keyDown');
  const parou = await p.waitFor('Math.abs(C.v) < 0.3', 8000);
  await p.key(' ', 'keyUp');
  check('freio de mão para o carro', parou);
  await p.eval(
    `window.K = Veiculos.lista.find(c => c.type === 'carroca'); pista(C, 20); pista(K, 20 - C.m.a - 2.6); updateUI(); true`,
  );
  await p.hold(['g'], 60);
  check('G engata a carroça', await p.eval('C.reboque === K.i && K.puxadoPor === C.i'));
  await p.key('w', 'keyDown');
  await sleep(2000);
  await p.key('w', 'keyUp');
  check(
    'carroça anda atrás do carro',
    await p.eval(
      '(()=>{const [x,y]=Veiculos.engateDe(C);const d=Math.hypot(K.x-x,K.y-y);return d>2&&d<3&&C.v>2.5})()',
    ),
  );
  await p.shot('04-carroca');
  await p.eval('C.v = 0; true');
  await sleep(150);
  await p.hold(['g'], 60);
  check('G solta a carroça', await p.eval('C.reboque === null'));
  await p.eval(
    `window.Q = Veiculos.lista.find(c => c.type === 'car' && c.quebrado && c.m.a < 2.4); K.x = 5000; realocar(K); pista(C, 20); pista(Q, 20 - C.m.a - Q.m.a - 1); updateUI(); true`,
  );
  await p.hold(['g'], 60);
  await p.key('w', 'keyDown');
  await sleep(1800);
  await p.key('w', 'keyUp');
  check('guincha um carro quebrado', await p.eval('C.reboque === Q.i && Q.v > 1'));
  await p.eval('C.v = 0; true');
  await p.hold(['e'], 60);
  check('E desce do carro num lugar livre', await p.eval('!Mundo.carro() && !blocked(player.x, player.y)'));
  await p.eval(`pista(K, 40); [player.x, player.y] = Veiculos.noMundo(K, 0, 1.6);
    { const o = Mundo.cargas[0]; o.on = true; o.x = player.x; o.y = player.y; } updateUI(); true`);
  await p.hold(['q'], 60);
  const mao = await p.eval('Mundo.maos.get(1)');
  await p.hold(['q'], 60);
  check(
    'Q pega a carga e põe na carroça',
    !!mao && (await p.eval('K.carga.length === 1 && !Mundo.maos.has(1)')),
    mao,
  );
  // batida numa casa: o carro não atravessa a parede
  const dentro =
    await p.eval(`(() => { const h = CASA, e = Mundo.entrada(h); Object.assign(C, { reboque: null, x: e.px + e.nx * 3, y: e.py + e.ny * 3, dx: -e.nx, dy: -e.ny, v: 12, lat: 0, giro: 0 });
    Q.puxadoPor = null; realocar(C); const vida = C.vida; for (let i = 0; i < 90; i++) Veiculos.simular(C, { acelera: 1, vira: 0 }, 1/60);
    return [inside(h.p, C.x, C.y), vida - C.vida]; })()`);
  check(
    'batida na parede para o carro e estraga o motor',
    !dentro[0] && dentro[1] > 0,
    `dano ${dentro[1].toFixed(0)}`,
  );
  await p.eval('Mundo.hora = 22; light = true; true');
  await sleep(900);
  await p.shot('05-noite');
  check('sem erros no console (mundo)', p.errors.length === 0, p.errors.slice(0, 3).join(' | '));
}

// ------------------------------------------- mochila, armas e montagem
async function testarMochila(URL) {
  const p = await newPage();
  await p.send('Page.navigate', { url: URL });
  await p.waitFor("typeof Menu !== 'undefined' && document.getElementById('street').textContent.length > 3");
  await p.eval(LEVE);
  await p.eval("for (const z of infected) z.estado = 'morto', z.deadT = 99; Mundo.hora = 12; true");
  check(
    'todo item tem desenho, receita válida e modelo',
    await p.eval(
      'Object.keys(art.objects).every(t=>Mochila.ITENS[t]?.texto&&art.objects[t].mesh.length>0)&&Mochila.RECEITAS.every(r=>Mochila.existe(r.da)&&Object.keys(r.de).every(Mochila.existe))',
    ),
  );
  await p.hold(['b'], 60);
  check('B abre a mochila', await p.eval("document.getElementById('mochila').open"));
  await p.hold(['b'], 60);
  check('B fecha a mochila', await p.eval("!document.getElementById('mochila').open"));
  // pega do chão
  await p.eval(`Mundo.chao.clear(); Mundo.novoItem('pano', 2, player.x + 0.4, player.y); updateUI(); true`);
  await p.hold(['q'], 60);
  check('Q pega o item do chão', await p.eval("Mochila.quantos('pano') === 2 && Mundo.chao.size === 0"));
  // monta clicando na receita
  await p.eval("Mochila.alternar(); document.querySelector('.receita:not(:disabled)').click(); true");
  check(
    'montar curativo gasta 2 panos',
    await p.eval("Mochila.quantos('pano') === 0 && Mochila.quantos('curativo') === 3"),
  );
  check('sem material não monta', await p.eval('!Mochila.montar(Mochila.RECEITAS[1])'));
  await p.shot('07-mochila');
  // usa e larga pelos botões
  const clicar = (item, botao) =>
    p.eval(`(() => { const e = Mochila.espacos.findIndex(q => q && q.tipo === '${item}');
      document.querySelectorAll('.espaco')[e].click();
      [...document.querySelectorAll('#itemAcoes button')].find(b => b.textContent === '${botao}').click(); return true; })()`);
  await p.eval('health = 50; true');
  await clicar('curativo', 'Usar');
  check(
    'usar curativo recupera 30 de vida',
    await p.eval("Math.round(health) === 80 && Mochila.quantos('curativo') === 2"),
  );
  await clicar('agua', 'Largar 2');
  check(
    'largar põe o item no chão',
    await p.eval(
      "Mochila.quantos('agua') === 0 && [...Mundo.chao.values()].some(o => o.tipo === 'agua' && o.n === 2)",
    ),
  );
  await clicar('pistola', 'Equipar');
  check(
    'mochila cheia não perde nem duplica',
    await p.eval(
      `(() => { const n = Mochila.cabem('sucata'), s = Mochila.guardar('sucata', n + 5), q = Mochila.quantos('sucata'); Mochila.tirar('sucata', q); return s === 5 && q === n; })()`,
    ),
  );
  await p.eval("document.getElementById('mochila').close(); true");
  // pistola: mata de longe, gasta bala e recarrega
  await p.eval(`window.Z = infected.find(z => z.tipo === 'comum'); [player.x, player.y] = start;
    for (let a = 0; a < 6.3; a += 0.2) { const x = player.x + Math.cos(a) * 7, y = player.y + Math.sin(a) * 7;
      if (blocked(x, y)) continue; Object.assign(Z, { x, y, ox: x, oy: y, casa: null, estado: 'parado', timer: 99, vida: 60, deadT: 0, hurtT: 0, fx: Math.cos(a), fy: Math.sin(a) });
      if (Zumbis.podeVer({ ...Z, fx: -Z.fx, fy: -Z.fy }, 7)) break; } true`);
  await p.hold([' '], 40);
  await sleep(500);
  const vida = await p.eval('Z.vida');
  await p.hold([' '], 40);
  await sleep(500);
  check(
    'pistola acerta de longe e mata',
    vida === 10 && (await p.eval("Z.estado === 'morto'")),
    `vida ${vida}`,
  );
  check('cada tiro gasta uma bala', await p.eval('Mochila.pente === 4'));
  await p.hold(['r'], 60);
  check('R recarrega', await p.eval("Mochila.pente === 6 && Mochila.quantos('municao') === 10"));
  await p.hold(['1'], 60);
  check('1 volta para o bastão', await p.eval("Mochila.mao === 'bastao'"));
  // conserta carro e porta
  await p.eval(`window.Q = Veiculos.lista.find(c => c.type === 'car' && c.quebrado); [player.x, player.y] = Veiculos.noMundo(Q, 0, Q.m.l + 0.6);
    Mochila.guardar('reparo', 1); Mochila.usar(Mochila.espacos.findIndex(e => e?.tipo === 'reparo')); true`);
  check('kit de reparo faz o carro pegar', await p.eval('!Q.quebrado && Q.vida === 100'));
  await p.eval(`window.CASA = houses.find(h => Mundo.entrada(h)); { const e = Mundo.entrada(CASA); player.x = e.px; player.y = e.py; }
    Mundo.machucarPorta(CASA.id, 900); Mochila.guardar('tabua', 1); Mochila.usar(Mochila.espacos.findIndex(e => e?.tipo === 'tabua')); true`);
  check(
    'tábua conserta a porta quebrada',
    await p.eval('!Mundo.porta(CASA.id).quebrada && Mundo.porta(CASA.id).vida === 100'),
  );
  // casas: dá para entrar, andar e achar coisas em todas as sorteadas
  const ruins =
    await p.eval(`(() => { const ruins = []; for (let i = 3; i < houses.length; i += 97) { const e = Mundo.entrada(houses[i]); if (!e) continue;
    const q = Mundo.comodo(i); if (roomBlocked(e.dx, e.dy, q) || q.alcanca.length < 6) ruins.push(i); } return ruins; })()`);
  check('dá para entrar nas casas sorteadas', ruins.length === 0, ruins.join(' '));
  check('sem erros no console (mochila)', p.errors.length === 0, p.errors.slice(0, 3).join(' | '));
}

// ------------------------------------------- sala direta: host e convidado
async function testarSala(URL) {
  let PeerServer;
  try {
    ({ PeerServer } = await import('peer'));
  } catch {
    console.log('PULADO sala (rode "npm install" para ter o pacote peer)');
    return;
  }
  const porta = PORT + 1000;
  const encontro = PeerServer({ port: porta, path: '/', host: '0.0.0.0' });
  const base = URL.replace('?direto=1', `?peer=localhost:${porta}`);
  const a = await newPage(),
    b = await newPage();
  for (const [pg, nome, pers] of [
    [a, 'Xavier', 0],
    [b, 'Leandro', 2],
  ]) {
    await pg.send('Page.navigate', { url: base });
    await pg.waitFor("typeof Menu !== 'undefined' && Menu.aberto()");
    await pg.eval(
      `${LEVE}; document.getElementById('apelido').value='${nome}';document.querySelectorAll('.carta')[${pers}].click();document.querySelector('#pag-inicio [data-pag=online]').click();true`,
    );
  }
  await b.eval("document.querySelector('[data-pag=procurar]').click();true");
  check(
    'procurar sem ninguém avisa que não há sala',
    await b.waitFor("/Ninguém/.test(document.getElementById('menuAviso').textContent)", 15000),
  );
  await a.eval("document.getElementById('serHost').click();true");
  check('ser host abre a sala', await a.waitFor("Mundo.papel === 'host' && !Menu.aberto()", 15000));
  await a.eval(`for (const z of infected) if (Math.hypot(z.x-player.x, z.y-player.y) < 60) z.estado = 'morto', z.deadT = 0;
    window.CASA = nearby([player.x-40,player.y-40,player.x+40,player.y+40]).filter(o => o.type === 'house' && Mundo.entrada(o)).sort((p,q) => p.id - q.id)[0];
    Mundo.pedir({ k: 'porta', id: CASA.id, op: 'luz' }); Mundo.pedir({ k: 'porta', id: CASA.id, op: 'trancar' }); true`);
  await b.eval("document.getElementById('buscarDeNovo').click();true");
  check(
    'procurar mostra a sala do host',
    await b.waitFor("/Mapa de Xavier/.test(document.getElementById('salas').textContent)", 15000),
  );
  await b.eval("document.querySelector('#salas button').click();true");
  const juntos =
    (await b.waitFor(
      "Mundo.papel === 'convidado' && __online.remotes.size === 1 && !Menu.aberto()",
      20000,
    )) && (await a.waitFor('__online.remotes.size === 1', 5000));
  check(
    'convidado entra no mapa do host',
    juntos,
    await b.eval("document.getElementById('menuAviso').textContent"),
  );
  if (!juntos) throw new Error('sala indisponível');
  const casa = await a.eval('CASA.id');
  check('convidado recebe portas já trancadas', await b.waitFor(`Mundo.porta(${casa}).trancada`, 5000));
  check(
    'cada um vê o personagem do outro',
    (await a.waitFor("[...__online.remotes.values()][0].pers === 'motoboy'", 3000)) &&
      (await b.waitFor("[...__online.remotes.values()][0].pers === 'xavier'", 3000)),
  );
  await b.eval(
    `{ const e = Mundo.entrada(houses[${casa}]); player.x = e.px; player.y = e.py; updateUI(); } true`,
  );
  await b.hold(['e'], 60);
  check('convidado não entra em casa trancada', await b.eval('indoors === null'));
  await a.eval(`Mundo.pedir({ k: 'porta', id: ${casa}, op: 'destrancar', dentro: 1 }); true`);
  await b.waitFor(`!Mundo.porta(${casa}).trancada`, 3000);
  await b.eval('updateUI(); true');
  await b.hold(['e'], 60);
  await b.hold(['x'], 60);
  check('convidado tranca e o host vê', await a.waitFor(`Mundo.porta(${casa}).trancada`, 3000));
  await b.eval("Mundo.pedir({ k: 'porta', id: indoors.id, op: 'destrancar', dentro: 1 }); true");
  await b.waitFor(`!Mundo.porta(${casa}).trancada`, 3000);
  await b.hold(['e'], 60);

  // dois no mesmo carro: host dirige, convidado de carona
  const i =
    await a.eval(`(() => { const p = player, c = Veiculos.lista.filter(c => c.type === 'car' && !c.quebrado).sort((m,n) => Math.hypot(m.x-p.x,m.y-p.y)-Math.hypot(n.x-p.x,n.y-p.y))[0];
    [player.x, player.y] = [c.x, c.y]; Mundo.pedir({ k: 'entrar', i: c.i }); return c.i; })()`);
  await b.waitFor(`Veiculos.lista[${i}].ocup[0] === 1`, 3000);
  await b.eval(`Mundo.pedir({ k: 'entrar', i: ${i} }); true`);
  check(
    'dois no mesmo carro',
    await b.waitFor(`Mundo.carro()?.i === ${i} && Mundo.carro().ocup[1] === Mundo.meuId`, 3000),
  );
  const antes = await b.eval('[player.x, player.y]');
  await a.key('w', 'keyDown');
  await sleep(2000);
  await a.key('w', 'keyUp');
  await sleep(700);
  const [ca, cb, pb] = [
    await a.eval(`[Veiculos.lista[${i}].x, Veiculos.lista[${i}].y]`),
    await b.eval(`[Veiculos.lista[${i}].x, Veiculos.lista[${i}].y]`),
    await b.eval('[player.x, player.y]'),
  ];
  check(
    'carona vai junto com o motorista',
    Math.hypot(pb[0] - antes[0], pb[1] - antes[1]) > 1 && Math.hypot(ca[0] - cb[0], ca[1] - cb[1]) < 2.5,
    `andou ${Math.hypot(pb[0] - antes[0], pb[1] - antes[1]).toFixed(1)} m`,
  );
  await b.shot('06-carona');
  await a.eval("Mundo.pedir({ k: 'sair' }); true");
  await b.eval("Mundo.pedir({ k: 'sair' }); true");
  await b.waitFor('!Mundo.carro()', 3000);

  // zumbis: o host calcula, o convidado vê no mesmo lugar e consegue matar
  const n = await a.eval(`(() => { const r = [...__online.remotes.values()][0];
    [player.x, player.y] = start; // longe, para o zumbi escolher o convidado
    const z = infected.find(z => z.estado !== 'morto' && z.tipo === 'comum');
    for (let t = 0; t < 6.3; t += .2) { const x = r.rx + Math.cos(t) * 5, y = r.ry + Math.sin(t) * 5; if (blocked(x, y) || onWater(x, y)) continue;
      Object.assign(z, { x, y, ox: x, oy: y, estado: 'parado', timer: 99, vida: 60 }); z.fx = -Math.cos(t); z.fy = -Math.sin(t);
      if (Zumbis.podeVer(z, 5, Mundo.jogadores()[1])) break; }
    return z.n; })()`);
  await sleep(900);
  const [za, zb] = [
    await a.eval(`[infected[${n}].x, infected[${n}].y]`),
    await b.eval(`[infected[${n}].x, infected[${n}].y]`),
  ];
  check('zumbi no mesmo lugar para os dois', Math.hypot(za[0] - zb[0], za[1] - zb[1]) < 0.8);
  await b.eval('health = 100; true');
  check('zumbi do host fere o convidado', await b.waitFor('health < 100', 15000));
  await b.eval(`for (let k = 0; k < 5; k++) Mundo.golpear(infected[${n}], 15, 1, 0); true`);
  check(
    'convidado mata o zumbi para os dois',
    (await a.waitFor(`infected[${n}].estado === 'morto'`, 3000)) &&
      (await b.waitFor(`infected[${n}].estado === 'morto'`, 3000)),
  );
  await a.eval(
    "__online.openChat();document.querySelector('#onChat input').value='salve';document.querySelector('#onChat form').requestSubmit();true",
  );
  // doar: o item sai da mochila de um e entra na do outro
  await a.eval(
    `{ const r = [...__online.remotes.values()][0]; player.x = r.rx + 1; player.y = r.ry; } Mochila.guardar('kit', 1); health = 100; true`,
  );
  await sleep(500);
  await a.eval(`Mochila.alternar(); document.querySelectorAll('.espaco')[Mochila.espacos.findIndex(e => e?.tipo === 'kit')].click();
    [...document.querySelectorAll('#itemAcoes button')].find(b => /^Doar 1 para Leandro/.test(b.textContent)).click(); document.getElementById('mochila').close(); true`);
  check(
    'host doa um item para o convidado',
    (await b.waitFor("Mochila.quantos('kit') === 1", 3000)) && (await a.eval("Mochila.quantos('kit') === 0")),
  );
  await b.eval("Mochila.doar(Mochila.espacos.findIndex(e => e?.tipo === 'kit'), 1, 1); true");
  check('convidado devolve para o host', await a.waitFor("Mochila.quantos('kit') === 1", 3000));
  await b.eval("Mochila.largar(Mochila.espacos.findIndex(e => e?.tipo === 'comida'), 1); true");
  const noChao = await a.waitFor(
    "[...Mundo.chao.values()].some(o => o.id >= 5000 && o.id < 100000 && o.tipo === 'comida')",
    3000,
  );
  await a.eval(
    "Mundo.pedir({ k: 'catar', id: [...Mundo.chao.values()].find(o => o.id >= 5000 && o.id < 100000 && o.tipo === 'comida').id }); true",
  );
  check(
    'item largado por um é pego pelo outro',
    noChao &&
      (await a.eval("Mochila.quantos('comida') === 2")) &&
      (await b.waitFor(
        "![...Mundo.chao.values()].some(o => o.id >= 5000 && o.id < 100000 && o.tipo === 'comida')",
        3000,
      )),
  );
  await b.eval('Mochila.equipar("pistola"); true');
  check(
    'o outro vê a arma na mão',
    await a.waitFor("[...__online.remotes.values()][0].arma === 'pistola'", 3000),
  );
  check(
    'chat na sala',
    await b.waitFor(
      "[...document.querySelectorAll('.chatLine')].some(l=>l.textContent.includes('salve'))",
      3000,
    ),
  );
  // fogo amigo: um acerta o outro, e quem cai fica sabendo por quem
  await a.eval(`Mochila.guardar('pistola', 1); Mochila.guardar('municao', 60); true`);
  const lado = `{ const r = [...__online.remotes.values()][0]; r.rx = r.x ?? r.rx; let ok = 0;
    for (let t = 0; t < 6.3 && !ok; t += .3) { const x = r.rx + Math.cos(t) * 5, y = r.ry + Math.sin(t) * 5; if (blocked(x, y) || onWater(x, y)) continue;
      player.x = x; player.y = y; ok = Zumbis.linhaLivre ? Zumbis.linhaLivre(player, { x: r.rx, y: r.ry }) : 1; } }`;
  // mira como quem joga: vira a câmera (que fica meio metro ao lado do ombro) e atira
  const atirar = async (certo) => {
    await a.eval(`(() => { const r = [...__online.remotes.values()][0], dx = r.rx - player.x, dy = r.ry - player.y;
      inclinaAlvo = 0.1; orbitaAlvo = Math.atan2(dx, -dy) - Math.atan(0.5 / Math.hypot(dx, dy)) + ${certo ? 0 : Math.PI}; return 1; })()`);
    await sleep(700);
    await a.eval('Zumbis.socar(true); true');
  };
  await b.eval('health = 100; contact = 0; true');
  await a.eval(`Mochila.equipar('pistola'); Mochila.recarregar(); ${lado} true`);
  await sleep(1800);
  await atirar(false);
  await sleep(700);
  check('tiro para o outro lado não fere o amigo', await b.eval('health === 100'));
  await atirar(true);
  check('fogo amigo: o tiro fere o outro jogador', await b.waitFor('health <= 70 && health > 40', 3000));
  check(
    'fogo amigo: quem atirou vê o outro ferido',
    await a.waitFor('[...__online.remotes.values()][0].feridoAte > 0', 3000),
  );
  await b.eval('health = 5; true');
  await sleep(900);
  await atirar(true);
  check(
    'quem cai fica sabendo quem derrubou',
    await b.waitFor(
      "document.getElementById('panel').open && document.getElementById('panel').textContent.includes('Xavier derrubou você')",
      3000,
    ),
  );
  check(
    'todos são avisados da queda',
    await a.waitFor("document.getElementById('aviso').textContent.includes('derrubou Leandro')", 3000),
  );
  await b.eval("document.getElementById('panel').close(); health = 100; true");
  await a.eval('Mundo.pedir({ k: "ferir", para: Mundo.jogadores()[1].id, d: 30 }); true');
  await sleep(500);
  check('quem acabou de voltar fica protegido', await b.eval('health === 100'));
  // com a aba do host escondida o mundo continua andando (relógio no Worker)
  await a.eval(
    "Object.defineProperty(document, 'hidden', { get: () => true, configurable: true }); window.requestAnimationFrame = () => 0; window.T0 = time; true",
  );
  await sleep(1200);
  check('host com a aba escondida: o mundo continua', (await a.eval('time - T0')) > 0.7);
  await a.eval('__online.sair(); true');
  check(
    'host sai: convidado segue offline',
    await b.waitFor("Mundo.papel === 'offline' && !__online.connected", 20000),
  );
  check(
    'sem erros no console (sala)',
    a.errors.length === 0 && b.errors.length === 0,
    [...a.errors, ...b.errors].slice(0, 3).join(' | '),
  );
  encontro.close?.();
}

async function testarCabine(URL) {
  const a = await newPage(),
    b = await newPage();
  for (const pg of [a, b]) {
    await pg.send('Page.navigate', { url: URL });
    await pg.waitFor(
      "typeof Menu !== 'undefined' && document.getElementById('street').textContent.length > 3",
    );
    await pg.eval(LEVE);
    await pg.eval("for (const z of infected) z.estado = 'morto', z.deadT = 99; Mundo.hora = 12; true");
  }
  check(
    'cabine: os 15 veículos têm interior completo',
    await a.eval(
      'art.vehicles.every((v, i) => [false, true].every(q => { const f = Cabine.interior(i, q), ossos = new Set(f.map(x => x[3] || 0)); return [5,6,7,8,9].every(o => ossos.has(o)) && f.length > 900 && f.every(x => x[0].length > 2 && x[0].flat().every(Number.isFinite) && x[1].every(Number.isFinite)); }))',
    ),
  );
  await a.eval("__online.entrar('Motorista', 'segredo1').then(() => true)");
  await b.eval("__online.entrar('Carona', 'segredo2').then(() => true)");
  await a.waitFor('__online.remotes.size === 1');
  const entra = `(() => { const C = window.C = Veiculos.lista.find(c => c.type === 'car' && !c.quebrado && c.m.a < 2.4); [player.x, player.y] = Veiculos.noMundo(C, 0, C.m.l + 0.6); updateUI(); Mundo.usar('e'); return C.i; })()`;
  await a.eval(entra);
  await a.waitFor('Mundo.carro() === C', 4000);
  await b.eval(entra);
  await b.waitFor('Mundo.carro() === C && C.ocup[1] === Mundo.meuId', 4000);
  await a.hold(['c'], 60);
  await b.hold(['c'], 60);
  await sleep(700);
  check(
    'C mostra o carro por dentro (motorista e carona)',
    (await a.eval('Cabine.ativa()')) && (await b.eval('Cabine.ativa()')),
  );
  check(
    'cabine: o olho fica dentro do carro, cada um no seu banco',
    (await a.eval(
      '(() => { const [x, y] = [Cena.camera.x - C.x, Cena.camera.y - C.y]; return Math.abs(x * C.dx + y * C.dy) < C.m.a && x * -C.dy + y * C.dx < -0.1; })()',
    )) &&
      (await b.eval(
        '(() => { const [x, y] = [Cena.camera.x - C.x, Cena.camera.y - C.y]; return x * -C.dy + y * C.dx > 0.1; })()',
      )),
  );
  check(
    'cabine: cada um vê o outro no banco',
    (await a.eval('Cabine.objetos(C, 0.01).some(o => o.ossos)')) &&
      (await b.eval('Cabine.objetos(C, 0.01).some(o => o.ossos)')),
  );
  await a.shot('cabine-motorista');
  await b.shot('cabine-carona');
  await a.key('w', 'keyDown');
  await a.key('d', 'keyDown');
  await sleep(1300);
  const giros = await a.eval('Cabine.objetos(C, 0.01)[0].giros.map(g => g[0])');
  const noB = await b.eval('Cabine.objetos(C, 0.01)[0].giros[1][0]');
  await a.shot('cabine-curva');
  await a.key('w', 'keyUp');
  await a.key('d', 'keyUp');
  check(
    'cabine: volante e velocímetro acompanham',
    giros[0] > 0.5 && giros[1] > -2.2 && noB > -2.25,
    giros.map((g) => g.toFixed(2)).join(' '),
  );
  await a.eval('C.v = 0; Cabine.olhar.vira = 0; true');
  for (const [type, x] of [
    ['mousePressed', 500],
    ['mouseMoved', 560],
    ['mouseMoved', 700],
    ['mouseReleased', 700],
  ])
    await a.send('Input.dispatchMouseEvent', { type, x, y: 300, button: 'left', buttons: 1, clickCount: 1 });
  check('cabine: arrastar olha em volta', (await a.eval('Cabine.olhar.vira')) > 0.5);
  check(
    'cabine: todos desenham sem erro da placa de vídeo',
    await a.eval(
      `(() => { const guarda = [C.modelo, C.quebrado]; const erros = []; for (let i = 0; i < 15; i++) for (const h of [12, 23]) { C.modelo = i; C.m = Veiculos.MODELOS[i]; Mundo.hora = h; render(0.02); const e = Cena.gl.getError(); if (e) erros.push(i + ':' + e); } [C.modelo, C.quebrado] = guarda; C.m = Veiculos.MODELOS[guarda[0]]; Mundo.hora = 12; return erros.length === 0; })()`,
    ),
  );
  await a.hold(['c'], 60);
  await sleep(300);
  check(
    'C volta para a câmera de fora',
    await a.eval(
      '!Cabine.ativa() && Terceira.ativa() && Math.hypot(Cena.camera.x - player.x, Cena.camera.y - player.y) > 2',
    ),
  );
  await b.hold(['e'], 60);
  await b.waitFor('!Mundo.carro()', 3000);
  await sleep(300);
  check(
    'descer do carro volta para a câmera de fora',
    await b.eval('!Cabine.ativa() && eraPorDentro === "terceira"'),
  );
  check(
    'sem erros no console (cabine)',
    a.errors.length === 0 && b.errors.length === 0,
    [...a.errors, ...b.errors].slice(0, 3).join(' | '),
  );
}
// primeira pessoa a pé: a câmera nos olhos, a mira e as mãos
async function testarOlhos(URL) {
  const p = await newPage();
  await p.send('Page.navigate', { url: URL + '&forcar3d=1' });
  await p.waitFor("window.Cenario3D?.estado.chamadas > 0 && typeof Menu !== 'undefined'", 60000);
  await p.eval(LEVE);
  await p.eval(
    "for (const z of infected) z.estado = 'morto', z.deadT = 99; Mundo.hora = 10; Mochila.guardar('pistola', 1); true",
  );
  check(
    'a câmera normal fica atrás do personagem, que aparece em sprites',
    await p.eval(`(() => { const d = Math.hypot(Cena.camera.x - player.x, Cena.camera.y - player.y), [fx, fy] = Terceira.frente();
      const atras = (player.x - Cena.camera.x) * fx + (player.y - Cena.camera.y) * fy;
      return Terceira.ativa() && atras > 0.5 && d < 6 && Cena.camera.z < 4 && objetosDaCena(0, player).some((o) => o.foto && !o.fora); })()`),
  );
  await p.hold(['p'], 60);
  await sleep(500);
  check(
    'P liga a primeira pessoa a pé',
    await p.eval(`Olhos.ativa() && document.documentElement.classList.contains('olhos') &&
      Math.hypot(Cena.camera.x - player.x, Cena.camera.y - player.y) < 0.5 && Cena.camera.z > 1.3 && Cena.camera.z < 2`),
  );
  check(
    'o próprio corpo não aparece, só a sombra',
    await p.eval('objetosDaCena(0, player).some((o) => o.fora && o.soSombra) && Olhos.maos().length > 0'),
  );
  await p.eval('orbitaAlvo = 1; window.P0 = [player.x, player.y]; true');
  await p.eval(`for (let t = 0; t < 6.3; t += 0.3) { orbitaAlvo = t; const [fx, fy] = Olhos.frente();
    if ([1, 2, 3, 4].every((d) => !blocked(player.x + fx * d, player.y + fy * d))) break; } true`);
  await p.hold(['w'], 900);
  check(
    'W anda para onde se olha',
    await p.eval(`(() => { const [fx, fy] = Olhos.frente(), dx = player.x - P0[0], dy = player.y - P0[1], d = Math.hypot(dx, dy);
      return d > 0.4 && (dx * fx + dy * fy) / d > 0.95; })()`),
  );
  await p.shot('15-olhos-rua');
  // só acerta o que está na mira
  const tiro = (vira, sobe = 0) =>
    p.eval(`(() => { const [fx, fy] = Olhos.frente(), z = infected[0];
      Object.assign(z, { x: player.x + fx * 2.5, y: player.y + fy * 2.5, casa: null, estado: 'parado', timer: 99, vida: 60 });
      Mochila.guardar('municao', 6); Mochila.equipar('pistola'); Mochila.recarregar(); const o = orbitaAlvo;
      orbitaAlvo += ${vira}; Olhos.olhar.sobe = ${sobe}; return [o, z.vida]; })()`);
  const atira = async () => {
    await sleep(1700);
    await p.eval('Zumbis.socar(true); true');
    return p.eval("infected[0].estado === 'morto' ? 0 : infected[0].vida");
  };
  await tiro(0.5);
  check('tiro fora da mira não acerta', (await atira()) === 60);
  await p.eval('orbitaAlvo -= 0.5; true');
  await tiro(0, 0.9);
  check('tiro por cima da cabeça não acerta', (await atira()) === 60);
  await tiro(0);
  check('tiro na mira acerta', (await atira()) < 60);
  await p.eval("infected[0].estado = 'morto'; infected[0].deadT = 99; true");
  // casas
  await p.eval(`window.CASA = houses.filter((h) => Mundo.entrada(h) && h.p.length <= 24).sort((a, b) => Math.hypot(a.x - player.x, a.y - player.y) - Math.hypot(b.x - player.x, b.y - player.y))[0];
    { const e = Mundo.entrada(CASA); [player.x, player.y] = [e.px, e.py]; } updateUI(); Mundo.usar('e'); true`);
  await p.waitFor('indoors === CASA', 3000);
  await sleep(600);
  check(
    'dentro de casa há paredes inteiras e teto',
    await p.eval(`Olhos.ativa() && Math.max(...Mundo.casaInteira(CASA.id).flatMap((f) => f[0].map((v) => v[2]))) > 2.6 &&
      Cenario3D._teste.modelos.has('comodo')`),
  );
  check(
    'entrar vira o olhar para dentro',
    await p.eval(
      '{ const e = Mundo.entrada(CASA), [fx, fy] = Olhos.frente(); fx * e.nx + fy * e.ny < -0.9 }',
    ),
  );
  await p.shot('16-olhos-casa');
  await p.hold(['p'], 60);
  await sleep(300);
  check(
    'P volta para a câmera de fora',
    await p.eval(
      "!Olhos.ativa() && Terceira.ativa() && !document.documentElement.classList.contains('olhos')",
    ),
  );
  check(
    'a escolha fica guardada',
    await p.eval(
      "(() => { Olhos.trocar(); const g = localStorage.getItem('varzea.olhos'); Olhos.trocar(); return g === '1'; })()",
    ),
  );
  check('sem erros no console (olhos)', p.errors.length === 0, p.errors.slice(0, 3).join(' | '));
}

async function testarCelular(URL) {
  const p = await newPage(),
    pc = await newPage();
  const tela = (width, height) =>
    p.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2, mobile: true });
  await tela(780, 350);
  await p.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await p.send('Emulation.setEmulatedMedia', { features: [{ name: 'pointer', value: 'coarse' }] });
  for (const pg of [p, pc]) {
    await pg.send('Page.navigate', { url: URL });
    await pg.waitFor(
      "typeof Menu !== 'undefined' && document.getElementById('street').textContent.length > 3",
    );
    await pg.eval(LEVE);
    await pg.eval("for (const z of infected) z.estado = 'morto', z.deadT = 99; Mundo.hora = 12; true");
  }
  await p.waitFor("document.documentElement.dataset.modo === 'pe'");
  check(
    'celular: controles ligam no toque e não no computador',
    (await p.eval('Toque.ativo')) && !(await pc.eval('Toque.ativo')),
  );

  // dedos de verdade: vários ao mesmo tempo
  const dedos = new Map();
  const toca = (type) => p.send('Input.dispatchTouchEvent', { type, touchPoints: [...dedos.values()] });
  const poe = async (id, x, y) => {
    const novo = !dedos.has(id);
    dedos.set(id, { x, y, id });
    await toca(novo ? 'touchStart' : 'touchMove');
  };
  const tira = async (id) => {
    // aqui o Chrome quer só o dedo que saiu
    await p.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [dedos.get(id)] });
    dedos.delete(id);
  };
  const meio = (sel) =>
    p.eval(
      `(() => { const b = document.querySelector('${sel}').getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; })()`,
    );
  const bate = async (sel, id = 9) => {
    await poe(id, ...(await meio(sel)));
    await sleep(60);
    await tira(id);
    await sleep(120);
  };
  // nada importante fica fora da tela nem um em cima do outro
  const arrumado = () =>
    p.eval(`(() => { const l = [...document.querySelectorAll('header .botao, .controles button, .direcional, #toqueVolante, .action .botao, .radar, .status, .painelCarro')]
      .map(e => [e.id || e.className || e.textContent, e.getBoundingClientRect()]).filter(q => q[1].width);
      const ruins = l.filter(([, b]) => b.x < 0 || b.y < 0 || b.right > innerWidth + 0.5 || b.bottom > innerHeight + 0.5).map(q => q[0] + ' fora');
      l.forEach(([a, m], i) => l.slice(i + 1).forEach(([b, n]) => { if (Math.min(m.right, n.right) - Math.max(m.x, n.x) > 5 && Math.min(m.bottom, n.bottom) - Math.max(m.y, n.y) > 5) ruins.push(a + ' x ' + b); }));
      return ruins.join(', '); })()`);
  await p.eval(
    "Mochila.guardar('pistola', 1); Mochila.guardar('lanterna', 1); Mochila.guardar('municao', 12); Mochila.equipar('pistola'); true",
  );
  await sleep(400);
  const telas = [];
  for (const [w, h] of [
    [780, 350],
    [667, 331],
    [390, 740],
    [360, 640],
  ]) {
    await tela(w, h);
    await sleep(350);
    const r = await arrumado();
    if (r) telas.push(`${w}x${h}: ${r}`);
    await p.shot(`celular-pe-${w}x${h}`);
  }
  await tela(780, 350);
  await sleep(300);
  // direcional + atacar + correr com três dedos
  await p.eval('window.P0 = [player.x, player.y]; true');
  const [dx, dy] = await meio('.direcional');
  await poe(1, dx, dy);
  await poe(1, dx + 60, dy);
  await sleep(700);
  const andou = await p.eval('Math.hypot(player.x - P0[0], player.y - P0[1])');
  check('celular: direcional anda', andou > 0.5, andou.toFixed(2) + ' m');
  await poe(2, ...(await meio('#toqueAtacar')));
  await sleep(300);
  check('celular: atira andando', await p.eval('Mochila.pente < 6 && moving'));
  await tira(2);
  await bate('#toqueCorrer', 3);
  check('celular: segundo dedo aperta um botão', await p.eval('correndo() && moving'));
  await bate('#toqueRecarregar', 3);
  check('celular: recarrega', await p.eval('Mochila.pente === 6'));
  await tira(1);
  await sleep(100);
  check('celular: soltar o dedo para', await p.eval('!moving && Toque.andar.x === 0'));
  await bate('#toqueCorrer');
  await bate('#toqueLanterna');
  check('celular: lanterna e correr desligam e ligam', await p.eval('light && !correndo()'));
  await bate('#toqueTrocar');
  check('celular: troca de arma', await p.eval("Mochila.mao === 'bastao'"));

  // na porta de uma casa: o dedo no botão tem que chegar no botão, não no direcional
  await p.eval(`window.CASA = nearby([player.x - 60, player.y - 60, player.x + 60, player.y + 60]).find(o => o.type === 'house' && Mundo.entrada(o));
    { const e = Mundo.entrada(CASA); [player.x, player.y] = [e.px, e.py]; } updateUI(); true`);
  const cobertos = [];
  for (const [w, h] of [
    [667, 331],
    [360, 640],
    [390, 740],
    [844, 390],
    [780, 350],
  ]) {
    await tela(w, h);
    await sleep(350);
    const r =
      await p.eval(`(() => { const l = [...document.querySelectorAll('.action .botao, header .botao, .controles button')].filter(b => b.offsetWidth), ruins = [];
      if (document.querySelectorAll('.action .botao').length < 3) ruins.push('faltam ações');
      for (const b of l) { const r = b.getBoundingClientRect(); for (const [i, j] of [[0.5, 0.5], [0.15, 0.5], [0.85, 0.5], [0.5, 0.15], [0.5, 0.85]])
        if (!b.contains(document.elementFromPoint(r.x + r.width * i, r.y + r.height * j))) { ruins.push(b.textContent.trim() || b.id); break; } }
      return ruins.join(', '); })()`);
    if (r) cobertos.push(`${w}x${h}: ${r}`);
    await p.shot(`celular-porta-${w}x${h}`);
  }
  check('celular: nada cobre os botões', !cobertos.length, cobertos.join(' | '));
  await bate('.action .botao');
  check('celular: toque em Entrar entra na casa', await p.waitFor('indoors === CASA', 3000));
  await p.eval(
    'indoors = room = null; { const e = Mundo.entrada(CASA); [player.x, player.y] = [e.px, e.py]; } true',
  );

  // carro
  await p.eval(`window.C = Veiculos.lista.find(c => c.type === 'car' && !c.quebrado && c.m.a < 2.4);
    window.RUA = roads.filter(r => r.w > 7).map(r => { for (let i = 1; i < r.p.length; i++) { const a = r.p[i-1], b = r.p[i], l = Math.hypot(b[0]-a[0], b[1]-a[1]); if (l > 90) return [a, b, l]; } }).find(Boolean);
    { const [a, b, l] = RUA, x = (b[0]-a[0])/l, y = (b[1]-a[1])/l; for (const o of Veiculos.lista) if (o !== C && Math.hypot(o.x - a[0], o.y - a[1]) < 130) { o.x = 5000; realocar(o); }
      C.x = a[0] + x * 10; C.y = a[1] + y * 10; C.dx = x; C.dy = y; realocar(C); }
    [player.x, player.y] = Veiculos.noMundo(C, 0, C.m.l + 0.6); updateUI(); true`);
  await bate('.action .botao');
  await p.waitFor("document.documentElement.dataset.modo === 'dirigindo'", 3000);
  check('celular: toque em Dirigir entra no carro', await p.eval('Mundo.carro() === C'));
  await p.waitFor("document.getElementById('nomeCarro').textContent", 2000);
  for (const [w, h] of [
    [667, 331],
    [360, 640],
    [390, 740],
    [780, 350],
  ]) {
    await tela(w, h);
    await sleep(350);
    const r = await arrumado();
    if (r) telas.push(`carro ${w}x${h}: ${r}`);
    await p.shot(`celular-carro-${w}x${h}`);
  }
  check('celular: nada fora da tela nem sobreposto', !telas.length, telas.join(' | '));
  await poe(1, ...(await meio('#toqueAcelerar')));
  await sleep(1500);
  const reto = await p.eval('[C.v, C.dx, C.dy]');
  check('celular: pedal acelera', reto[0] > 2, (reto[0] * 3.6).toFixed(0) + ' km/h');
  const [vx, vy] = await meio('#toqueVolante');
  await poe(2, vx + 45, vy);
  await sleep(500);
  const curva = await p.eval(`C.dx * ${-reto[2]} + C.dy * ${reto[1]}`);
  check('celular: volante vira para a direita', curva > 0.02, curva.toFixed(3));
  await poe(2, vx + 75, vy);
  await sleep(300);
  check(
    'celular: volante gira 240 graus',
    (await p.eval("getComputedStyle(document.getElementById('volante')).rotate")) === '240deg',
  );
  await p.shot('celular-volante');
  await tira(2);
  await tira(1);
  const vel = await p.eval('C.v');
  await poe(1, ...(await meio('#toqueFrear')));
  await sleep(300);
  check('celular: pedal freia', (await p.eval('C.v')) < vel - 1);
  await tira(1);
  await p.eval('C.v = 0; true');
  await bate('.action .botao');
  check('celular: desce do carro', await p.waitFor("document.documentElement.dataset.modo === 'pe'", 3000));

  // janelas cabem e abrem no toque
  const cabe = (id) =>
    p.eval(
      `(() => { const e = document.getElementById('${id}'), b = e.getBoundingClientRect(); return e.open && b.x >= 0 && b.y >= 0 && b.right <= innerWidth && b.bottom <= innerHeight && e.scrollWidth <= e.clientWidth; })()`,
    );
  const janelas = [];
  for (const [abre, id, fecha] of [
    ['#abrirMochila', 'mochila', '#fecharMochila'],
    ['#mapButton', 'panel', '#close'],
    ['#pause', 'panel', '#close'],
  ])
    for (const t of [
      [780, 350],
      [360, 640],
    ]) {
      await tela(...t);
      await sleep(200);
      await bate(abre);
      if (!(await cabe(id))) janelas.push(`${abre} ${t}`);
      await p.shot(`celular-${abre.slice(1)}-${t[0]}`);
      await bate(fecha);
      if (await p.eval(`document.getElementById('${id}').open`)) janelas.push(`${abre} não fechou`);
    }
  await p.eval('Menu.abrir(); true');
  for (const t of [
    [360, 640],
    [780, 350],
  ]) {
    await tela(...t);
    await sleep(250);
    if (!(await cabe('menu'))) janelas.push(`menu ${t}`);
    await p.shot(`celular-menu-${t[0]}`);
  }
  await p.eval('Menu.fechar(); true');
  check('celular: mochila, mapa, pausa e menu cabem na tela', !janelas.length, janelas.join(' | '));

  // com um amigo no computador
  await p.eval("__online.entrar('Celular', 'segredo1').then(() => true)");
  await pc.eval("__online.entrar('Computador', 'segredo2').then(() => true)");
  await p.waitFor('__online.remotes.size === 1');
  await sleep(400);
  await bate('#toqueChat');
  check('celular: botão abre o chat', await p.eval('__online.chatOpen'));
  await p.shot('celular-chat');
  await p.send('Input.insertText', { text: 'oi do celular' });
  await p.key('Enter', 'rawKeyDown');
  await p.eval("document.querySelector('.chatForm')?.requestSubmit(); true");
  check(
    'celular: mensagem chega no computador',
    await pc.waitFor("/oi do celular/.test(document.getElementById('onChat').textContent)", 4000),
  );
  await bate('#onlineBtn');
  check('celular: botão Online mostra a lista', await p.eval("!document.getElementById('onPanel').hidden"));
  await p.shot('celular-online');
  await bate('.onVoice button');
  await p.waitFor("!document.getElementById('toqueFalar').hidden", 5000);
  await bate('#onlineBtn');
  await poe(1, ...(await meio('#toqueFalar')));
  await sleep(150);
  const fala = await p.eval('__online.voice.stream.getAudioTracks()[0].enabled');
  await tira(1);
  await sleep(150);
  check(
    'celular: segurar o microfone fala',
    fala && !(await p.eval('__online.voice.stream.getAudioTracks()[0].enabled')),
  );
  await bate('#toqueCorrer');
  await poe(1, dx, dy);
  await poe(1, dx - 60, dy);
  check(
    'celular: o computador vê o celular correndo',
    await pc.waitFor("[...__online.remotes.values()][0].anim === 'run'", 4000),
  );
  await p.shot('celular-online-pe');
  await tira(1);
  check(
    'sem erros no console (celular)',
    p.errors.length === 0 && pc.errors.length === 0,
    [...p.errors, ...pc.errors].slice(0, 3).join(' | '),
  );
}

// Visual novo (cenario3d.js). Sem placa de vídeo ele fica desligado; aqui é ligado à força.
async function testarVisual(URL) {
  const p = await newPage();
  await p.send('Page.navigate', { url: URL + '&forcar3d=1' });
  check(
    'visual novo liga sozinho',
    await p.waitFor("window.Cenario3D?.estado.chamadas > 0 && typeof Menu !== 'undefined'", 60000),
  );
  await p.eval(LEVE);
  await p.eval("for (const z of infected) z.estado = 'morto'; Mundo.hora = 15; true");
  // vai para um lugar e desenha: nada pode faltar na tela
  const ir = (x, y, z = 14) =>
    `player.x = cx = ${x}; player.y = cy = ${y}; zoom = zoomAlvo = ${z}; render(0.02); render(0.02);`;
  check(
    'a câmera do visual novo é a mesma da cena.js',
    await p.eval(`(() => { ${ir(262, -60, 36)}
      const c = Cenario3D._teste.camera(), m = c.projectionMatrix.clone().multiply(c.matrixWorldInverse).elements, a = Cena.camera;
      let pior = 0;
      for (const [x, y, z] of [[1, 0, 0], [8, 3, 2], [15, -4, 5], [25, 6, 1]].map(([f, l, z]) => { const [fx, fy] = Terceira.frente(); return [262 + fx * f - fy * l, -60 + fy * f + fx * l, z]; })) {
        const v = [x, z, y], q = [0, 1, 3].map((i) => m[i] * v[0] + m[4 + i] * v[1] + m[8 + i] * v[2] + m[12 + i]);
        const [u, w] = Cena.naTela(x, y, z);
        pior = Math.max(pior, Math.hypot((q[0] / q[2] / 2 + 0.5) * a.largura - u, (0.5 - q[1] / q[2] / 2) * a.altura - w));
      }
      return pior < 0.5; })()`),
  );
  const volta = await p.eval(`(() => { let n = 0, falta = 0, desligou = 0;
    for (let y = -800; y <= 740; y += 220) for (let x = -790; x <= 800; x += 265) {
      ${ir('x', 'y')}
      n++; falta += Cenario3D.estado.falta; desligou += Cenario3D.ativo() ? 0 : 1;
    }
    return { n, falta, desligou, guardados: Cenario3D.estado.pedacos }; })()`);
  check(
    'o mapa inteiro aparece no visual novo',
    volta.falta === 0 && volta.desligou === 0 && volta.guardados <= 176,
    `${volta.n} lugares, ${volta.falta} pedaços faltando`,
  );
  check(
    'dirigir a 90 km/h não abre buracos no mapa',
    await p.eval(`(() => { ${ir(-300, -60, 30)}
      const R = Cenario3D._teste.renderer(), desenha = R.render;
      R.render = () => {}; // só a montagem interessa aqui
      for (let k = 0; k < 40; k++) render(1 / 60); // parado, antes de sair
      let falta = 0;
      for (let k = 0; k < 500; k++) { player.x = cx = player.x + 25 / 60; render(1 / 60); falta += Cenario3D.estado.falta; }
      R.render = desenha;
      return falta === 0; })()`),
  );
  check(
    'todos os veículos têm modelo no visual novo',
    await p.eval(`art.vehicles.every((_, i) => ['0', '1'].every((q) =>
      Cenario3D.modelo('carro-' + i + '-' + q).malha.geometry.attributes.position.count > 200))`),
  );
  // dentro de casa: some só a casa em que se está e aparece o interior
  await p.eval(`{ ${ir(262, -60, 36)}
    const o = nearby([player.x - 30, player.y - 30, player.x + 30, player.y + 30]).find((o) => o.type === 'house' && Mundo.entrada(o));
    const e = Mundo.entrada(o); player.x = e.px; player.y = e.py; } updateUI(); true`);
  await p.hold(['e'], 60);
  check(
    'dentro de casa o telhado some e o interior aparece',
    await p.eval(`(() => { render(0.02); const T = Cenario3D._teste;
      return !!indoors && T.U.uSemCasa.value === indoors.id + 1 && T.modelos.get('comodo').n === 1; })()`),
  );
  await p.shot('10-visual-casa');
  await p.hold(['e'], 60);
  check(
    'à noite os postes acendem no visual novo',
    await p.eval(`(() => { Mundo.hora = 22; const o = nearby([150, -160, 380, 40]).find((o) => o.type === 'pole' && Luz.posteAceso(o));
      player.x = cx = o.x + 2; player.y = cy = o.y + 2; render(0.02); render(0.02); return Cenario3D._teste.U.uLuzes.value > 0; })()`),
  );
  await p.shot('11-visual-noite');
  // o interior do carro (cena.js) vai na frente da rua (cenario3d.js)
  await p.eval(`{ const C = window.C = Veiculos.lista.find((c) => c.type === 'car' && !c.quebrado && c.m.a < 2.4);
    [player.x, player.y] = Veiculos.noMundo(C, 0, C.m.l + 0.6); Mundo.hora = 10; updateUI(); Mundo.usar('e'); }; true`);
  await p.waitFor('Mundo.carro() === C', 4000);
  await p.hold(['c'], 60);
  check(
    'visual novo: a primeira pessoa mostra o interior e a rua',
    await p.eval(`(() => { for (let i = 0; i < 3; i++) render(0.02);
      const s = document.getElementById('scene'), c = document.createElement('canvas'), k = c.getContext('2d');
      c.width = s.width; c.height = s.height; k.drawImage(s, 0, 0);
      const a = (x, y) => k.getImageData(Math.floor(c.width * x), Math.floor(c.height * y), 1, 1).data[3];
      return Cabine.ativa() && Cenario3D.ativo() && a(0.5, 0.95) === 255 && a(0.4, 0.3) === 0 &&
        getComputedStyle(document.getElementById('cena3d')).zIndex === '-1' &&
        [...Cenario3D._teste.modelos.keys()].some((n) => n.startsWith('sombra-')); })()`),
  );
  await p.shot('12-visual-cabine');
  await p.hold(['c'], 60);
  check(
    'visual novo: C volta para a câmera de fora',
    await p.eval(
      `render(0.02); !Cabine.ativa() && getComputedStyle(document.getElementById('cena3d')).zIndex === 'auto'`,
    ),
  );
  check(
    'dá para voltar ao visual anterior e retornar',
    await p.eval(`(() => { const t = document.getElementById('cena3d');
      Graficos.mudar({ visual: 'anterior' }); render(0.02); const a = t.hidden && !Cenario3D.ativo() && Cena.quadras > 0;
      Graficos.mudar({ visual: 'novo' }); render(0.02); return a && !t.hidden && Cenario3D.ativo(); })()`),
  );
  check('visual novo sem erros no console', p.errors.length === 0, p.errors.slice(0, 2).join(' | '));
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
  const URL = `http://localhost:${PORT}/?direto=1`; // sem a tela inicial

  await Promise.all([
    faz('base') && testarBase(URL),
    faz('mundo') && testarMundo(URL),
    faz('mochila') && testarMochila(URL),
    faz('visual') && testarVisual(URL),
    faz('sala') && testarSala(URL),
    faz('celular') && testarCelular(URL),
    faz('cabine') && testarCabine(URL),
    faz('olhos') && testarOlhos(URL),
  ]);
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

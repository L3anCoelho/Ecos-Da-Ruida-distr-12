// Teste automatizado do servidor online: contas, banco, chat, posições
// e sinalização da voz. Usa o banco em memória (DB=memory) e uma porta própria,
// para não gravar dados de teste no Supabase.
// Uso: npm run test:server
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 3911;
const dir = mkdtempSync(path.join(tmpdir(), 'zl-test-'));
const results = [];
const check = (name, ok, extra = '') => {
  results.push({ name, ok });
  console.log(`${ok ? 'OK  ' : 'FALHA'} ${name}${extra ? ' — ' + extra : ''}`);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const server = spawn(process.execPath, ['server/server.js'], {
  cwd: ROOT,
  env: { ...process.env, PORT: String(PORT), DB: 'memory' },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let serverLog = '';
server.stdout.on('data', (d) => {
  serverLog += d;
});
server.stderr.on('data', (d) => {
  serverLog += d;
});

function client(name, pass) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws`);
    const inbox = [];
    const waiters = [];
    ws.on('message', (raw) => {
      const m = JSON.parse(raw.toString());
      inbox.push(m);
      for (const w of [...waiters])
        if (w.pred(m)) {
          waiters.splice(waiters.indexOf(w), 1);
          w.res(m);
        }
    });
    const c = {
      ws,
      inbox,
      send: (o) => ws.send(JSON.stringify(o)),
      wait: (pred, ms = 3000) =>
        new Promise((res, rej) => {
          const found = inbox.find(pred);
          if (found) {
            inbox.splice(inbox.indexOf(found), 1);
            res(found);
            return;
          }
          const w = {
            pred,
            res: (m) => {
              inbox.splice(inbox.indexOf(m), 1);
              res(m);
            },
          };
          waiters.push(w);
          setTimeout(() => {
            if (waiters.includes(w)) {
              waiters.splice(waiters.indexOf(w), 1);
              rej(new Error('timeout esperando mensagem'));
            }
          }, ms);
        }),
      close: () =>
        new Promise((r) => {
          if (ws.readyState === WebSocket.CLOSED) {
            r();
            return;
          }
          ws.once('close', r);
          ws.close();
        }),
    };
    ws.on('open', () => {
      c.send({ t: 'hello', v: 2, name, pass });
      resolve(c);
    });
    ws.on('error', reject);
  });
}

async function waitServer() {
  for (let i = 0; i < 50; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${PORT}/health`);
      if (r.ok) return true;
    } catch {
      /* aguardando */
    }
    await sleep(100);
  }
  return false;
}

try {
  check('servidor inicia', await waitServer());
  const page = await fetch(`http://127.0.0.1:${PORT}/`);
  check('serve index.html', page.ok && (await page.text()).includes('jogo.js'));
  const secret = await fetch(`http://127.0.0.1:${PORT}/server/db.js`);
  check('não expõe código do servidor', secret.status === 404);
  const trav = await fetch(`http://127.0.0.1:${PORT}/js/..%2f..%2fserver%2fdb.js`);
  check('bloqueia path traversal', trav.status === 404);

  const a = await client('Ana_Teste', 'senha123');
  const wa = await a.wait((m) => m.t === 'welcome');
  check('cria conta A', wa.created === true && wa.name === 'Ana_Teste');
  const b = await client('Beto', 'abcd');
  const wb = await b.wait((m) => m.t === 'welcome');
  check(
    'cria conta B e vê A',
    wb.players.some((p) => p.name === 'Ana_Teste'),
  );
  const join = await a.wait((m) => m.t === 'join');
  check('A recebe entrada de B', join.player.name === 'Beto');

  const bad = await client('Beto', 'errada');
  const err = await bad.wait((m) => m.t === 'error');
  check('senha errada é recusada', /Senha incorreta/.test(err.msg));
  const inv = await client('x', '1234');
  const err2 = await inv.wait((m) => m.t === 'error');
  check('apelido inválido é recusado', /Apelido inválido/.test(err2.msg));

  a.send({ t: 'state', x: wa.x + 1, y: wa.y, fx: 1, fy: 0, anim: 'walk' });
  const snap = await b.wait(
    (m) => m.t === 'snap' && m.players.some((p) => p.id === wa.id && Math.abs(p.x - (wa.x + 1)) < 0.05),
  );
  const pa = snap.players.find((p) => p.id === wa.id);
  check('B recebe posição de A', Math.abs(pa.x - (wa.x + 1)) < 0.05 && pa.anim === 'walk' && pa.fx === 1);
  await sleep(80);
  a.send({ t: 'state', x: wa.x + 900, y: wa.y, fx: 1, fy: 0, anim: 'run' });
  const corr = await a.wait((m) => m.t === 'correct');
  check('teleporte é corrigido pelo servidor', Math.abs(corr.x - (wa.x + 1)) < 0.05);

  b.send({ t: 'chat', text: 'Alguém na padaria?' });
  const chatA = await a.wait((m) => m.t === 'chat' && !m.system && m.name === 'Beto');
  check('chat chega em A', chatA.text === 'Alguém na padaria?');
  b.send({ t: 'chat', text: 'spam' });
  const slow = await b.wait((m) => m.t === 'chat' && m.system && /Calma/.test(m.text));
  check('anti-flood do chat', !!slow);

  a.send({ t: 'voice', on: true });
  const peersA = await a.wait((m) => m.t === 'voice-peers');
  check('A entra na voz (sem pares)', peersA.ids.length === 0);
  const vb = await b.wait((m) => m.t === 'voice' && m.id === wa.id);
  check('B vê A na voz', vb.on === true);
  b.send({ t: 'voice', on: true });
  const peersB = await b.wait((m) => m.t === 'voice-peers');
  check('B recebe A como par de voz', peersB.ids.includes(wa.id));
  b.send({ t: 'rtc', to: wa.id, data: { sdp: { type: 'offer', sdp: 'v=0 teste' } } });
  const rtc = await a.wait((m) => m.t === 'rtc');
  check('sinalização WebRTC repassada', rtc.from === wb.id && rtc.data.sdp.type === 'offer');
  b.send({ t: 'speaking', on: true });
  const spk = await a.wait((m) => m.t === 'speaking');
  check('indicador de fala repassado', spk.id === wb.id && spk.on === true);

  await a.close();
  const leave = await b.wait((m) => m.t === 'leave');
  check('B recebe saída de A', leave.id === wa.id);
  await sleep(150);
  const a2 = await client('ana_teste', 'senha123');
  const wa2 = await a2.wait((m) => m.t === 'welcome');
  check('login sem diferenciar maiúsculas', wa2.created === false && wa2.id === wa.id);
  check('posição restaurada do banco', Math.abs(wa2.x - (wa.x + 1)) < 0.05);
  check(
    'histórico do chat no login',
    wa2.chat.some((m) => m.text === 'Alguém na padaria?'),
  );
  await a2.close();
  await b.close();
  await bad.close().catch(() => {});
  await inv.close().catch(() => {});
  await sleep(200);
} catch (e) {
  check('execução sem exceções', false, e.message);
} finally {
  server.kill('SIGINT');
  await sleep(300);
  try {
    rmSync(dir, { recursive: true, force: true });
  } catch {
    /* arquivo ainda aberto no Windows */
  }
}

const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} verificações passaram.`);
if (failed) {
  console.log('\nLog do servidor:\n' + serverLog);
  process.exit(1);
}

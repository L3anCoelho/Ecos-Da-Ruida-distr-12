// Teste ao vivo do banco no Supabase: sobe o servidor com a configuração
// real, cria um jogador "teste_xxxxxx", anda, manda uma mensagem, sai, entra
// de novo e confere se posição e chat voltaram do banco.
// Uso: npm run test:supabase   (grava um jogador de teste no banco real)
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 3913;
const NAME = 'teste_' + randomBytes(3).toString('hex');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (n, ok, extra = '') => {
  results.push(ok);
  console.log(`${ok ? 'OK  ' : 'FALHA'} ${n}${extra ? ' — ' + extra : ''}`);
};

const server = spawn(process.execPath, ['server/server.js'], {
  cwd: ROOT,
  env: { ...process.env, PORT: String(PORT) },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let log = '';
server.stdout.on('data', (d) => {
  log += d;
});
server.stderr.on('data', (d) => {
  log += d;
});

function login(pass) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws`);
    const inbox = [];
    ws.on('message', (raw) => inbox.push(JSON.parse(raw.toString())));
    ws.on('open', () => ws.send(JSON.stringify({ t: 'hello', v: 2, name: NAME, pass })));
    ws.on('error', reject);
    const t0 = Date.now();
    const poll = setInterval(() => {
      const m = inbox.find((x) => x.t === 'welcome' || x.t === 'error');
      if (m) {
        clearInterval(poll);
        resolve({ ws, m, inbox });
      } else if (Date.now() - t0 > 15000) {
        clearInterval(poll);
        reject(new Error('sem resposta do servidor'));
      }
    }, 50);
  });
}

try {
  for (let i = 0; i < 50; i++) {
    try {
      if ((await fetch(`http://127.0.0.1:${PORT}/health`)).ok) break;
    } catch {
      await sleep(100);
    }
  }
  check(
    'servidor conectado ao Supabase',
    /Banco: Supabase/.test(log),
    log.split('\n').find((l) => l.startsWith('Banco')) || '',
  );
  const a = await login('senha-teste-123');
  check('conta criada no Supabase', a.m.t === 'welcome' && a.m.created === true, `${NAME} id=${a.m.id}`);
  const x = a.m.x + 1;
  a.ws.send(JSON.stringify({ t: 'state', x, y: a.m.y, fx: 0, fy: 1, anim: 'walk' }));
  await sleep(200);
  a.ws.send(JSON.stringify({ t: 'chat', text: `[teste automatico] ${NAME}` }));
  await sleep(800);
  a.ws.close();
  await sleep(2500); // tempo para salvar posição e encerrar a sessão
  const bad = await login('senha-errada');
  check('senha errada recusada pelo banco', bad.m.t === 'error' && /Senha incorreta/.test(bad.m.msg));
  bad.ws.close();
  const b = await login('senha-teste-123');
  check(
    'login de volta (conta existente)',
    b.m.t === 'welcome' && b.m.created === false && b.m.id === a.m.id,
  );
  check('posição restaurada do Supabase', Math.abs(b.m.x - x) < 0.05 && b.m.fy > 0.9, `x=${b.m.x}`);
  check(
    'mensagem gravada no histórico',
    b.m.chat.some((c) => c.text === `[teste automatico] ${NAME}`),
  );
  b.ws.close();
  await sleep(1500);
} catch (e) {
  check('execução sem exceções', false, e.message);
} finally {
  server.kill('SIGINT');
  await sleep(500);
}
console.log(
  `\n${results.filter(Boolean).length}/${results.length} verificações passaram. Jogador de teste: ${NAME}`,
);
if (results.includes(false)) {
  console.log(log);
  process.exit(1);
}

// Salas entre navegadores, sem servidor próprio e sem conta (funciona no link do jogo).
// O host ocupa uma das vagas fixas do serviço público do PeerJS; quem procura pergunta
// a cada vaga se tem sala aberta. Depois disso os navegadores falam direto um com o outro.
// O Hub abaixo faz no navegador do host o mesmo papel do server/server.js, com as
// mesmas mensagens, então o online.js é igual nos dois casos.
const Sala = (() => {
  'use strict';
  const VAGAS = 8,
    MAX = 8, // jogadores por sala
    VERSAO = 1; // aumente quando uma mudança impedir versões diferentes de jogarem juntas
  const local = /^(localhost|127\.|\[::1\])/.test(location.hostname);
  const PREFIXO = `varzea-itaim-v${VERSAO}-${local ? 'teste-' : ''}`;
  // ?peer=host:porta usa outro servidor de encontro (testes automáticos)
  const outro = new URLSearchParams(location.search).get('peer');
  const OPCOES =
    local && outro
      ? { host: outro.split(':')[0], port: Number(outro.split(':')[1]), path: '/', secure: false }
      : {};
  const temPeer = () => typeof Peer !== 'undefined' && !!window.RTCPeerConnection;
  const num = (v, a, b) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(a, Math.min(b, v)) : null);
  const limpar = (t, n) =>
    String(t ?? '')
      .replace(/[\u0000-\u001f\u007f]/g, '')
      .trim()
      .slice(0, n);

  // Relógio num Worker: continua batendo mesmo com a aba do host escondida.
  let relogio = null;
  function baterRelogio(fn) {
    pararRelogio();
    const url = URL.createObjectURL(
      new Blob(['setInterval(() => postMessage(0), 66)'], { type: 'text/javascript' }),
    );
    relogio = new Worker(url);
    URL.revokeObjectURL(url);
    let antes = performance.now();
    relogio.onmessage = () => {
      const agora = performance.now(),
        dt = Math.min(0.25, (agora - antes) / 1000);
      antes = agora;
      fn();
      if (document.hidden) for (let t = dt; t > 0.001; t -= 0.05) passo(Math.min(0.05, t));
    };
  }
  function pararRelogio() {
    relogio?.terminate();
    relogio = null;
  }

  // ------------------------------------------------------------ hub (no host)
  class Hub {
    constructor(nome) {
      this.nome = nome;
      this.gente = new Map();
      this.proximo = 1;
    }
    enviar(c, msg) {
      c.enviar(msg);
    }
    todos(msg, menos = null) {
      for (const c of this.gente.values()) if (c !== menos) c.enviar(msg);
    }
    publico(c) {
      const { id, name, color, voice, st } = c;
      return { id, name, color, voice, ...st };
    }
    entrar(c, msg) {
      if (this.gente.size >= MAX) return c.enviar({ t: 'error', msg: 'A sala está cheia.' });
      let nome = limpar(msg.name, 16) || 'Sobrevivente';
      const usados = new Set([...this.gente.values()].map((o) => o.name));
      for (let n = 2, base = nome.slice(0, 13); usados.has(nome); n++) nome = `${base} ${n}`;
      Object.assign(c, { id: this.proximo++, name: nome, voice: false, chatT: 0 });
      c.color = c.id % 8;
      const p = Mundo.lugar();
      c.st = { x: p.x, y: p.y, fx: 0, fy: 1, anim: 'idle', inside: false, pers: limpar(msg.pers, 20) };
      if (c.id > 1) {
        // nasce perto do host, num lugar livre
        for (let r = 2; r < 9; r += 1.5)
          for (let a = 0; a < 6.28; a += 0.5) {
            const x = p.x + Math.cos(a) * r,
              y = p.y + Math.sin(a) * r;
            if (blocked(x, y) || onWater(x, y)) continue;
            Object.assign(c.st, { x, y });
            r = 99;
            break;
          }
      }
      this.gente.set(c.id, c);
      c.enviar({
        t: 'welcome',
        sala: this.nome,
        host: 1,
        ...this.publico(c),
        players: [...this.gente.values()].filter((o) => o !== c).map((o) => this.publico(o)),
        chat: [],
      });
      this.todos({ t: 'join', player: this.publico(c) }, c);
      if (c.id > 1) {
        this.todos({ t: 'chat', system: true, text: `${c.name} entrou no bairro.` }, c);
        this.gente.get(1)?.enviar({ t: 'estado', id: c.id });
      }
      return undefined;
    }
    sair(c) {
      if (this.gente.get(c.id) !== c) return;
      this.gente.delete(c.id);
      this.todos({ t: 'leave', id: c.id });
      this.todos({ t: 'chat', system: true, text: `${c.name} saiu.` });
    }
    receber(c, m) {
      if (!m || typeof m !== 'object') return;
      if (!c.id) {
        if (m.t === 'hello') this.entrar(c, m);
        return;
      }
      switch (m.t) {
        case 'state': {
          const x = num(m.x, bounds[0], bounds[2]),
            y = num(m.y, bounds[1], bounds[3]);
          if (x === null || y === null) return;
          c.st = {
            x,
            y,
            fx: num(m.fx, -1, 1) ?? 0,
            fy: num(m.fy, -1, 1) ?? 1,
            anim: ['walk', 'run'].includes(m.anim) ? m.anim : 'idle',
            inside: !!m.inside,
            pers: limpar(m.pers, 20),
            casa: Number.isInteger(m.casa) ? m.casa : null,
            ix: num(m.ix, 0, 40) ?? 0,
            iy: num(m.iy, 0, 40) ?? 0,
            carro: Number.isInteger(m.carro) ? m.carro : null,
            luz: !!m.luz,
            golpe: !!m.golpe,
          };
          c.mudou = true;
          return;
        }
        case 'chat': {
          const text = limpar(m.text, 200),
            agora = Date.now();
          if (!text || agora - c.chatT < 400) return;
          c.chatT = agora;
          this.todos({ t: 'chat', id: c.id, name: c.name, text, at: new Date().toISOString() });
          return;
        }
        case 'voice': {
          const on = !!m.on;
          if (on === c.voice) return;
          c.voice = on;
          if (on)
            c.enviar({
              t: 'voice-peers',
              ids: [...this.gente.values()].filter((o) => o !== c && o.voice).map((o) => o.id),
            });
          this.todos({ t: 'voice', id: c.id, on }, c);
          return;
        }
        case 'speaking':
          this.todos({ t: 'speaking', id: c.id, on: !!m.on }, c);
          return;
        case 'rtc': {
          const alvo = this.gente.get(m.to);
          if (alvo && c.voice && alvo.voice && m.data) alvo.enviar({ t: 'rtc', from: c.id, data: m.data });
          return;
        }
        case 'ping':
          c.enviar({ t: 'pong', c: m.c });
          return;
        case 'acao':
          this.gente.get(1)?.enviar({ t: 'acao', de: c.id, a: m.a });
          return;
        case 'mov':
          if (Array.isArray(m.l) && m.l.length < 40) this.todos({ t: 'mov', l: m.l }, c);
          return;
        case 'mundo': // só o host manda no mundo
          if (c.id !== 1) return;
          if (m.para) this.gente.get(m.para)?.enviar({ t: 'mundo', d: m.d });
          else this.todos({ t: 'mundo', d: m.d }, c);
          return;
        default:
      }
    }
    tique() {
      const players = [];
      for (const c of this.gente.values())
        if (c.mudou) {
          c.mudou = false;
          players.push({ id: c.id, ...c.st });
        }
      if (players.length) this.todos({ t: 'snap', players });
    }
  }

  // Imita um WebSocket, que é o que o online.js espera.
  const novoCanal = () => ({ readyState: 0, onopen: null, onmessage: null, onclose: null, onerror: null });

  const erroDe = (e) =>
    ['network', 'server-error', 'socket-error', 'socket-closed'].includes(e?.type)
      ? 'Não consegui falar com o serviço de salas. Confira sua internet e tente de novo.'
      : e?.type === 'browser-incompatible'
        ? 'Este navegador não permite conexão direta. Use o Chrome ou o Edge.'
        : 'A conexão falhou. Tente de novo.';

  /** Abre uma sala numa vaga livre e devolve o canal do próprio host. */
  function hospedar(nome) {
    return new Promise((ok, falha) => {
      if (!temPeer())
        return falha(new Error('Este navegador não permite conexão direta. Use o Chrome ou o Edge.'));
      const hub = new Hub(nome),
        canal = novoCanal();
      let peer = null,
        aberta = false,
        fechada = false;
      const conexoes = new Set();
      const tentar = (vaga) => {
        if (vaga > VAGAS)
          return falha(new Error('Todas as salas estão ocupadas agora. Entre em uma ou tente mais tarde.'));
        const p = (peer = new Peer(PREFIXO + vaga, OPCOES));
        const prazo = setTimeout(() => {
          if (aberta || p !== peer) return;
          p.destroy();
          falha(new Error('O serviço de salas não respondeu. Tente de novo.'));
        }, 12000);
        p.on('open', () => {
          clearTimeout(prazo);
          if (aberta) return; // voltou depois de uma queda
          aberta = true;
          canal.readyState = 1;
          baterRelogio(() => hub.tique());
          ok(canal);
        });
        p.on('connection', receber);
        p.on('disconnected', () => {
          // quem já está jogando continua; tenta voltar a aparecer na busca
          if (aberta && !fechada && !p.destroyed)
            setTimeout(() => !fechada && !p.destroyed && p.disconnected && p.reconnect(), 3000);
        });
        p.on('error', (e) => {
          if (aberta || e.type === 'peer-unavailable') return;
          clearTimeout(prazo);
          p.destroy();
          if (e.type === 'unavailable-id') tentar(vaga + 1);
          else falha(new Error(erroDe(e)));
        });
        return undefined;
      };
      const receber = (con) => {
        const c = {
          enviar: (m) => {
            // se a rede do amigo engasgou, pula as mensagens que logo se repetem
            if (!con.open || ((con.dataChannel?.bufferedAmount || 0) > 200000 && m.t === 'snap')) return;
            con.send(m);
          },
        };
        let visto = Date.now();
        conexoes.add(con);
        const vigia = setInterval(() => {
          if (Date.now() - visto > 15000) con.close();
        }, 3000);
        con.on('data', (m) => {
          visto = Date.now();
          if (m?.t === 'info')
            con.send({ t: 'sala', nome: hub.nome, jogadores: hub.gente.size, max: MAX, hora: Mundo.hora });
          else hub.receber(c, m);
        });
        const fim = () => {
          clearInterval(vigia);
          conexoes.delete(con);
          if (c.id) hub.sair(c);
        };
        con.on('close', fim);
        con.on('error', fim);
      };
      // o próprio host fala com o hub sem passar pela rede
      const eu = { enviar: (m) => queueMicrotask(() => canal.onmessage?.({ data: JSON.stringify(m) })) };
      canal.send = (t) => hub.receber(eu, JSON.parse(t));
      canal.close = () => {
        if (fechada) return;
        fechada = true;
        canal.readyState = 3;
        pararRelogio();
        for (const con of conexoes) con.close();
        setTimeout(() => peer?.destroy(), 300);
        canal.onclose?.();
      };
      addEventListener('pagehide', () => canal.close());
      tentar(1);
      return undefined;
    });
  }

  /** Pergunta a todas as vagas quem está com sala aberta. "achou" é chamado a cada uma. */
  let busca = null;
  function procurar(achou) {
    cancelarBusca();
    return new Promise((ok, falha) => {
      if (!temPeer())
        return falha(new Error('Este navegador não permite conexão direta. Use o Chrome ou o Edge.'));
      const p = new Peer(OPCOES);
      busca = p;
      let faltam = VAGAS;
      const pronto = new Set();
      const fim = (vaga) => {
        if (pronto.has(vaga)) return;
        pronto.add(vaga);
        if (--faltam === 0) terminar();
      };
      const terminar = () => {
        clearTimeout(prazo);
        if (busca === p) busca = null;
        p.destroy();
        ok();
      };
      const prazo = setTimeout(terminar, 9000);
      p.on('open', () => {
        for (let v = 1; v <= VAGAS; v++) {
          const con = p.connect(PREFIXO + v, { serialization: 'json', reliable: true });
          con.on('open', () => con.send({ t: 'info' }));
          con.on('data', (m) => {
            if (m?.t !== 'sala' || pronto.has(v)) return;
            achou({
              vaga: v,
              nome: limpar(m.nome, 16) || 'Sobrevivente',
              jogadores: num(m.jogadores, 0, 99) ?? 1,
              max: num(m.max, 1, 99) ?? MAX,
            });
            con.close();
            fim(v);
          });
        }
      });
      p.on('error', (e) => {
        if (e.type === 'peer-unavailable') {
          const v = Number(String(e.message).match(/(\d+)\s*$/)?.[1]);
          if (v) fim(v); // vaga sem ninguém
          return;
        }
        clearTimeout(prazo);
        if (busca === p) busca = null;
        p.destroy();
        falha(new Error(erroDe(e)));
      });
      return undefined;
    });
  }
  function cancelarBusca() {
    busca?.destroy();
    busca = null;
  }

  /** Liga na sala de uma vaga e devolve o canal. */
  function entrar(vaga) {
    cancelarBusca();
    return new Promise((ok, falha) => {
      const p = new Peer(OPCOES),
        canal = novoCanal();
      let aberta = false,
        visto = 0,
        vigia = null;
      const cair = () => {
        clearInterval(vigia);
        if (canal.readyState === 3) return;
        canal.readyState = 3;
        p.destroy();
        canal.onclose?.();
      };
      const prazo = setTimeout(() => {
        if (aberta) return;
        p.destroy();
        falha(
          new Error(
            'Achei a sala, mas a conexão direta não abriu. Alguma das duas redes pode estar bloqueando. Tente trocar quem é o host ou usar outra internet.',
          ),
        );
      }, 18000);
      p.on('open', () => {
        const con = p.connect(PREFIXO + vaga, { serialization: 'json', reliable: true });
        con.on('open', () => {
          aberta = true;
          clearTimeout(prazo);
          canal.readyState = 1;
          canal.send = (t) => con.open && con.send(JSON.parse(t));
          canal.close = () => {
            con.close();
            setTimeout(cair, 200);
          };
          visto = Date.now();
          vigia = setInterval(() => {
            if (Date.now() - visto > 15000) cair();
          }, 3000);
          ok(canal);
        });
        con.on('data', (m) => {
          visto = Date.now();
          canal.onmessage?.({ data: JSON.stringify(m) });
        });
        con.on('close', cair);
        con.on('error', cair);
      });
      p.on('error', (e) => {
        if (aberta) return; // a conversa direta não depende mais do serviço
        clearTimeout(prazo);
        p.destroy();
        falha(new Error(e.type === 'peer-unavailable' ? 'Essa sala acabou de fechar.' : erroDe(e)));
      });
      addEventListener('pagehide', cair);
    });
  }

  return { hospedar, procurar, cancelarBusca, entrar };
})();

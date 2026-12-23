// Modo online do Eco das Ruínas: Distrito 12.
// Dois jeitos de entrar: sala direta entre navegadores (sala.js, sem conta) ou o
// servidor com contas no Supabase (npm start). Nos dois: outros sobreviventes no
// mapa, chat de texto (Enter) e chat de voz WebRTC (V). Quem está no comando (o host
// da sala, ou o primeiro a entrar no servidor) calcula zumbis, portas e cargas.
// Carregado depois do jogo.js; usa o estado dele (player, face...).
(() => {
  'use strict';
  const PROTOCOL = 3;
  const SEND_RATE = 15; // estados por segundo
  const INTERP = 110; // ms de atraso para suavizar os outros
  const VOICE = { full: 6, range: 35 }; // metros: volume cheio / alcance da voz
  const ICE = [{ urls: 'stun:stun.l.google.com:19302' }];

  let ws = null,
    myId = null,
    myName = null,
    connected = false,
    ping = 0,
    lastSent = null;
  let myBubble = null,
    chatOpen = false;
  const remotes = new Map();

  // ------------------------------------------------------------------ interface
  const h = (tag, props = {}, ...kids) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (k === 'class') e.className = v;
      else if (k === 'text') e.textContent = v;
      else e.setAttribute(k, v);
    }
    for (const k of kids) e.append(k);
    return e;
  };
  const main = document.querySelector('main');
  const btn = document.getElementById('onlineBtn');

  const nameIn = h('input', {
    id: 'onName',
    maxlength: '16',
    placeholder: '3 a 16 letras',
    autocomplete: 'username',
    required: '',
  });
  const passIn = h('input', {
    id: 'onPass',
    type: 'password',
    maxlength: '64',
    placeholder: 'cria a conta no 1º acesso',
    autocomplete: 'current-password',
    required: '',
  });
  const status = h('p', { class: 'onStatus' });
  const enter = h('button', { type: 'submit', class: 'onPrimary', text: 'Entrar no bairro' });
  const cancel = h('button', { type: 'button', text: 'Cancelar' });
  const form = h(
    'form',
    { class: 'onForm' },
    h('label', {}, 'Apelido', nameIn),
    h('label', {}, 'Senha', passIn),
    h('p', {
      class: 'onHelp',
      text: 'O primeiro acesso com um apelido cria a conta. Posição e chat ficam salvos.',
    }),
    enter,
    cancel,
    status,
  );
  const dialog = h(
    'dialog',
    { id: 'onlineDialog' },
    h('div', { class: 'panelHead' }, h('small', { text: 'ECO DAS RUÍNAS / ONLINE' })),
    h('h2', { text: 'Modo online' }),
    form,
  );
  document.body.append(dialog);

  const chatLog = h('div', { class: 'chatLog', 'aria-live': 'polite' });
  const chatIn = h('input', {
    maxlength: '200',
    autocomplete: 'off',
    enterkeyhint: 'send',
    placeholder: Toque.dica('Mensagem para o bairro... (Esc cancela)', 'Mensagem para o bairro...'),
  });
  const chatForm = h('form', { class: 'chatForm', hidden: '' }, chatIn);
  const chat = h('div', { id: 'onChat', hidden: '' }, chatLog, chatForm);

  const netEl = h('p', { class: 'onNet', text: 'OFFLINE' });
  const list = h('ul', { class: 'onList' });
  const voiceTxt = h('span', { text: 'Entrar na voz' });
  const voiceBtn = h('button', { type: 'button', class: 'botao' }, h('i', { class: 'ic ic-voz' }), voiceTxt);
  const modeSel = h(
    'select',
    { 'aria-label': 'Modo do microfone' },
    h('option', { value: 'ptt', text: Toque.dica('Segurar V para falar', 'Segurar o microfone') }),
    h('option', { value: 'open', text: 'Microfone aberto' }),
    h('option', { value: 'mute', text: 'Mudo' }),
  );
  const prox = h('input', { type: 'checkbox', checked: '' });
  const vol = h('input', { type: 'range', min: '0', max: '100', value: '100' });
  const mic = h('p', { class: 'onMic', text: 'Voz desligada' });
  const panel = h(
    'aside',
    { id: 'onPanel', hidden: '' },
    h('small', {}, h('i'), ' SOBREVIVENTES'),
    netEl,
    list,
    h(
      'div',
      { class: 'onVoice' },
      voiceBtn,
      modeSel,
      h('label', { class: 'onCheck' }, prox, ' Voz por proximidade'),
      h('label', { class: 'onRange' }, 'Volume ', vol),
      mic,
    ),
  );
  main.append(chat, panel);

  const saved = JSON.parse(localStorage.getItem('varzea.online') || '{}');
  nameIn.value = saved.name || '';

  btn.onclick = () => {
    if (connected) panel.hidden = !panel.hidden;
    else Menu.abrir('online');
  };
  // login do servidor com contas (o menu mostra a opção quando ele está rodando)
  function abrirConta() {
    keys.clear();
    if (location.protocol === 'file:')
      setStatus('Para jogar online, rode "npm start" na pasta do jogo e abra http://localhost:3000', true);
    dialog.showModal();
    nameIn.focus();
  }
  cancel.onclick = () => dialog.close();
  form.onsubmit = async (e) => {
    e.preventDefault();
    if (location.protocol === 'file:') {
      setStatus('Abra pelo servidor: rode "npm start" e acesse http://localhost:3000', true);
      return;
    }
    enter.disabled = true;
    setStatus('Conectando...', false);
    try {
      await connect(nameIn.value.trim(), passIn.value);
      localStorage.setItem('varzea.online', JSON.stringify({ name: nameIn.value.trim() }));
      setStatus('', false);
      dialog.close();
      Menu.fechar();
    } catch (err) {
      setStatus(err.message, true);
    } finally {
      enter.disabled = false;
    }
  };
  function setStatus(t, bad) {
    status.textContent = t;
    status.classList.toggle('bad', !!bad);
  }

  // ------------------------------------------------------------------ rede
  function send(o) {
    if (ws && ws.readyState === 1) ws.send(JSON.stringify(o));
  }

  /** "canal" é uma sala do sala.js; sem ele, usa o servidor com contas. */
  function connect(name, pass, canal = null) {
    return new Promise((resolve, reject) => {
      let done = false;
      ws = canal || new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
      const timer = setTimeout(
        () => {
          if (!done) {
            done = true;
            ws.close();
            reject(
              new Error(
                canal
                  ? 'O host não respondeu. Tente de novo.'
                  : 'Tempo esgotado. O servidor (npm start) está rodando?',
              ),
            );
          }
        },
        canal ? 20000 : 9000,
      );
      const ola = () => send({ t: 'hello', v: PROTOCOL, name, pass, pers: meuPersonagem });
      if (ws.readyState === 1) queueMicrotask(ola);
      else ws.onopen = ola;
      ws.onmessage = (ev) => {
        let m;
        try {
          m = JSON.parse(ev.data);
        } catch {
          return;
        }
        if (!done) {
          if (m.t === 'welcome') {
            done = true;
            clearTimeout(timer);
            welcome(m);
            resolve();
          } else if (m.t === 'error') {
            done = true;
            clearTimeout(timer);
            reject(new Error(m.msg));
          }
          return;
        }
        onMessage(m);
      };
      ws.onerror = () => {
        if (!done) {
          done = true;
          clearTimeout(timer);
          reject(new Error('Não foi possível conectar ao servidor.'));
        }
      };
      ws.onclose = () => {
        if (!done) {
          done = true;
          clearTimeout(timer);
          reject(new Error('Conexão recusada.'));
        }
        if (connected) disconnected();
      };
    });
  }

  function welcome(m) {
    connected = true;
    emSala = !!m.sala;
    myId = m.id;
    myName = m.name;
    lastSent = null;
    Mundo.conectar(m.host === m.id ? 'host' : 'convidado', m.id, {
      acao: (a) => send({ t: 'acao', a }),
      mundo: (d, para) => send({ t: 'mundo', d, para }),
      mov: (l) => send({ t: 'mov', l }),
    });
    if (Number.isFinite(m.x) && !indoors && !blocked(m.x, m.y) && !onWater(m.x, m.y)) {
      player.x = m.x;
      player.y = m.y;
      cx = m.x;
      cy = m.y;
    }
    for (const p of m.players) addRemote(p);
    for (const c of m.chat) addChat(c);
    addChat({
      system: true,
      text: m.sala
        ? m.host === m.id
          ? `Sala aberta, ${m.name}. Seus amigos já podem te achar em "Procurar".`
          : `Você entrou no mapa de ${m.sala}.`
        : m.created
          ? `Conta criada. Bem-vindo, ${m.name}!`
          : `Bem-vindo de volta, ${m.name}.`,
    });
    addChat({
      system: true,
      text: Toque.dica(
        'Enter para conversar · V para falar (depois de entrar na voz).',
        'Toque no balão para conversar. A lista e a voz ficam no botão Online.',
      ),
    });
    btn.classList.add('on');
    btn.title = 'Quem está jogando e chat de voz';
    chat.hidden = false;
    panel.hidden = Toque.ativo; // no celular a lista abre pelo botão Online
    refreshList();
    clearInterval(pingT);
    pingT = setInterval(() => send({ t: 'ping', c: performance.now() }), 3000);
  }

  function disconnected() {
    connected = false;
    clearInterval(pingT);
    Mundo.conectar('offline', 1);
    for (const id of [...remotes.keys()]) {
      hangup(id);
      remotes.delete(id);
    }
    voiceOff(false);
    netEl.textContent = 'DESCONECTADO';
    netEl.classList.add('bad');
    btn.classList.remove('on');
    btn.title = 'Jogar online';
    addChat({
      system: true,
      text: saindo
        ? 'Você saiu do online. O jogo continua offline.'
        : emSala
          ? 'A sala caiu ou o host saiu. O jogo continua offline.'
          : 'Conexão perdida. O jogo continua offline.',
    });
    saindo = false;
    refreshList();
  }
  let pingT = null,
    emSala = false,
    saindo = false;
  function sair() {
    if (!ws) return;
    saindo = connected;
    ws.close();
  }

  // Campos extras de cada sobrevivente (personagem, casa, carro, lanterna, carga).
  const extras = (s) => ({
    pers: typeof s.pers === 'string' ? s.pers : 'sobrevivente',
    casa: houses[s.casa] ? s.casa : null,
    arma: Mochila.existe(s.arma) ? s.arma : null,
    carro: Veiculos.lista[s.carro] ? s.carro : null,
    luz: !!s.luz,
    golpe: !!s.golpe,
  });

  function addRemote(p) {
    remotes.set(p.id, {
      ...extras(p),
      id: p.id,
      name: p.name,
      color: p.color,
      rx: p.x,
      ry: p.y,
      golpeT: 0,
      fx: p.fx ?? 0,
      fy: p.fy ?? 1,
      anim: p.anim || 'idle',
      inside: !!p.inside,
      voice: !!p.voice,
      speaking: false,
      bubble: null,
      ph: 0,
      buf: [
        {
          t: performance.now(),
          x: p.x,
          y: p.y,
          fx: p.fx ?? 0,
          fy: p.fy ?? 1,
          anim: p.anim || 'idle',
          inside: !!p.inside,
        },
      ],
    });
    refreshList();
  }

  function onMessage(m) {
    switch (m.t) {
      case 'join':
        addRemote(m.player);
        break;
      case 'leave':
        hangup(m.id);
        remotes.delete(m.id);
        Mundo.saiu(m.id);
        refreshList();
        break;
      case 'host': // quem mandava saiu: outro assume
        Mundo.mudarPapel(m.id === myId ? 'host' : 'convidado');
        break;
      case 'acao': // só o host recebe
        if (Mundo.papel === 'host') Mundo.executar(m.de, m.a);
        break;
      case 'estado': // alguém entrou e precisa do mundo como está agora
        if (Mundo.papel === 'host') send({ t: 'mundo', d: Mundo.estado(), para: m.id });
        break;
      case 'mundo':
        Mundo.aplicar(m.d);
        break;
      case 'mov':
        if (Array.isArray(m.l)) Veiculos.receberMov(m.l);
        break;
      case 'snap':
        for (const s of m.players) {
          const r = remotes.get(s.id);
          if (r) {
            const casa = r.casa,
              carro = r.carro;
            Object.assign(r, extras(s));
            r.buf.push({ ...s, t: performance.now() });
            if (casa !== r.casa || carro !== r.carro) refreshList();
            if (r.buf.length > 30) r.buf.shift();
          }
        }
        break;
      case 'correct':
        if (!indoors) {
          player.x = m.x;
          player.y = m.y;
        }
        break;
      case 'chat': {
        addChat(m);
        if (m.system) break;
        const b = { text: m.text, until: performance.now() + 4500 + m.text.length * 60 };
        if (m.id === myId) myBubble = b;
        else {
          const r = remotes.get(m.id);
          if (r) r.bubble = b;
        }
        break;
      }
      case 'voice': {
        const r = remotes.get(m.id);
        if (r) {
          r.voice = m.on;
          if (!m.on) {
            r.speaking = false;
            hangup(m.id);
          }
        }
        refreshList();
        break;
      }
      case 'speaking': {
        const r = remotes.get(m.id);
        if (r) r.speaking = m.on;
        refreshList();
        break;
      }
      case 'voice-peers':
        for (const id of m.ids) call(id);
        break;
      case 'rtc':
        signal(m.from, m.data).catch(() => {});
        break;
      case 'pong':
        ping = Math.round(performance.now() - m.c);
        break;
      case 'kicked':
        addChat({ system: true, text: m.msg });
        break;
      default:
        break;
    }
  }

  // envia a posição do sobrevivente (metros do bairro.js)
  setInterval(() => {
    if (!connected) return;
    const p = Mundo.lugar(),
      carro = Mundo.carro();
    if (!p) return;
    const st = {
      t: 'state',
      x: Math.round(p.x * 100) / 100,
      y: Math.round(p.y * 100) / 100,
      fx: Math.round(face[0] * 100) / 100,
      fy: Math.round(face[1] * 100) / 100,
      anim: moving ? (correndo() ? 'run' : 'walk') : 'idle',
      inside: !!indoors,
      pers: meuPersonagem,
      casa: indoors ? indoors.id : null,
      arma: Mochila.mao,
      carro: carro ? carro.i : null,
      luz: light,
      golpe: Zumbis.socoT > 0,
    };
    if (!lastSent || Object.keys(st).some((k) => st[k] !== lastSent[k])) {
      send(st);
      lastSent = st;
    }
  }, 1000 / SEND_RATE);

  // suaviza os outros sobreviventes entre os pacotes do servidor
  let lastT = performance.now();
  function tick(now) {
    const dt = Math.min(0.1, (now - lastT) / 1000);
    lastT = now;
    const renderT = now - INTERP;
    for (const r of remotes.values()) {
      const b = r.buf;
      while (b.length >= 3 && b[1].t <= renderT) b.shift();
      let s;
      if (b.length >= 2 && b[0].t <= renderT) {
        const [a, c] = b;
        const k = Math.min(1, (renderT - a.t) / Math.max(1, c.t - a.t));
        r.rx = a.x + (c.x - a.x) * k;
        r.ry = a.y + (c.y - a.y) * k;
        s = k < 0.5 ? a : c;
      } else {
        s = b[b.length - 1];
        r.rx += (s.x - r.rx) * Math.min(1, dt * 10);
        r.ry += (s.y - r.ry) * Math.min(1, dt * 10);
      }
      r.fx = s.fx ?? r.fx;
      r.fy = s.fy ?? r.fy;
      r.anim = s.anim;
      r.inside = !!s.inside;
      if (r.carro !== null) {
        const c = Veiculos.lista[r.carro];
        r.rx = c.x;
        r.ry = c.y;
      }
      r.golpeT = r.golpe ? Math.min(1, r.golpeT + dt / 0.3) : 0;
      if (r.anim !== 'idle') r.ph += dt * (r.anim === 'run' ? 5.6 : 3.1) * 2.6;
    }
    voiceTick(dt);
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);

  // ------------------------------------------------- integração com o jogo.js
  // Sem argumento: quem está na rua. Com o id de uma casa: quem está naquele cômodo.
  window.onlineActors = (casa = null) => {
    const out = [];
    for (const r of remotes.values()) {
      if (r.casa !== casa || (r.inside && casa === null) || r.carro !== null) continue;
      out.push({
        id: r.id,
        pers: r.pers,
        mao: Mundo.maos.get(r.id),
        arma: r.arma,
        golpe: r.golpe ? r.golpeT : null,
        mira: r.arma === 'pistola' && r.golpe,
        luz: r.luz,
        x: r.rx,
        y: r.ry,
        z: casa === null ? 0.03 : 0.1,
        fx: r.fx,
        fy: r.fy,
        moving: r.anim !== 'idle',
        run: r.anim === 'run',
        ph: r.ph,
        ferido: performance.now() < (r.feridoAte || 0),
      });
    }
    return out;
  };
  /** Um jogador levou um golpe de outro: pisca em vermelho para todos. */
  window.onlineFerido = (id) => {
    const r = remotes.get(id);
    if (r) r.feridoAte = performance.now() + 260;
  };

  // Para os zumbis e as luzes: onde está cada um dos outros.
  window.onlineJogadores = () =>
    [...remotes.values()].map((r) => ({
      id: r.id,
      eu: false,
      x: r.rx,
      y: r.ry,
      fx: r.fx,
      fy: r.fy,
      casa: r.casa,
      nome: r.name,
      carro: r.carro,
      corre: r.anim === 'run',
      luz: r.luz,
    }));

  function wrap(text, max) {
    const words = String(text).split(/\s+/),
      lines = [];
    let cur = '';
    for (const w of words) {
      const t = cur ? cur + ' ' + w : w;
      if (t.length > max && cur) {
        lines.push(cur);
        cur = w;
      } else cur = t;
    }
    if (cur) lines.push(cur);
    return lines.slice(0, 4);
  }

  function tag(g, X, Yp, name, mine, voice, speaking) {
    const w = g.measureText(name).width + 8;
    g.fillStyle = 'rgba(16,22,18,0.78)';
    g.fillRect(Math.round(X - w / 2), Math.round(Yp - 6), Math.round(w), 11);
    g.fillStyle = mine ? '#e2c382' : '#e7e6d7';
    g.fillText(name, Math.round(X), Math.round(Yp));
    if (voice || speaking) {
      g.fillStyle = speaking ? '#bdd28a' : '#6d7462';
      g.fillRect(Math.round(X - w / 2 - 6), Math.round(Yp - 3), 4, 6);
    }
  }

  function bubble(g, X, Yp, b, now) {
    if (!b || now > b.until) return;
    const lines = wrap(b.text, 26);
    const w = Math.max(...lines.map((l) => g.measureText(l).width)) + 10,
      hh = lines.length * 10 + 6;
    const x = Math.round(X - w / 2),
      y = Math.round(Yp - hh - 8);
    g.fillStyle = '#e7e6d7';
    g.fillRect(x, y, w, hh);
    g.fillRect(Math.round(X) - 2, y + hh, 4, 3);
    g.strokeStyle = '#16211d';
    g.lineWidth = 1;
    g.strokeRect(x + 0.5, y + 0.5, w - 1, hh - 1);
    g.fillStyle = '#16211d';
    lines.forEach((l, i) => g.fillText(l, Math.round(X), y + 8 + i * 10));
  }

  // no carro, o nome do carona fica acima do nome do motorista
  const alturaDoNome = (c, id) => (c ? c.m.alt + 0.5 + (c.ocup[1] === id ? 0.75 : 0) : 2.25);
  // Nomes e balões de quem está na mesma casa (ou na rua, com casa = null).
  window.onlineDraw = (g, casa) => {
    if (!connected) return;
    const now = performance.now(),
      k = 1.5;
    g.save();
    g.scale(k, k);
    g.font = 'bold 8px Consolas, monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const nome = (x, y, alto, n, meu, v, fala, balao) => {
      if (!Cena.visivel(x, y, alto, 1)) return;
      const [X, Yp] = Cena.naTela(x, y, alto),
        topo = Yp / k;
      tag(g, X / k, topo, n, meu, v, fala);
      bubble(g, X / k, topo - 6, balao, now);
    };
    for (const r of remotes.values()) {
      if (r.casa !== casa) continue;
      const alto = alturaDoNome(r.carro === null ? null : Veiculos.lista[r.carro], r.id);
      nome(r.rx, r.ry, alto, r.name, false, r.voice, r.speaking, r.bubble);
    }
    const c = Mundo.carro(),
      p = casa === null && c ? c : player;
    if (!Cabine.ativa() && !Olhos.ativa())
      nome(p.x, p.y, alturaDoNome(c, myId), myName, true, voice.enabled, voice.speaking, myBubble);
    g.restore();
  };

  // --------------------------------------------------------------- chat
  function addChat({ name, text, system, at }) {
    const line = h('div', { class: 'chatLine' + (system ? ' system' : '') });
    if (at) {
      const d = new Date(String(at).includes('T') ? at : String(at).replace(' ', 'T') + 'Z');
      if (!isNaN(d)) line.append(h('span', { class: 'chatTime', text: d.toTimeString().slice(0, 5) + ' ' }));
    }
    if (name) line.append(h('span', { class: 'chatName', text: name + ': ' }));
    line.append(document.createTextNode(text));
    chatLog.append(line);
    while (chatLog.children.length > 80) chatLog.firstChild.remove();
    chatLog.scrollTop = chatLog.scrollHeight;
  }
  function openChat() {
    if (!connected || chatOpen) return;
    chatOpen = true;
    keys.clear();
    chat.classList.add('open');
    chatForm.hidden = false;
    chatIn.focus();
  }
  function closeChat() {
    if (!chatOpen) return;
    chatOpen = false;
    chat.classList.remove('open');
    chatForm.hidden = true;
    chatIn.blur();
  }
  chatForm.onsubmit = (e) => {
    e.preventDefault();
    const text = chatIn.value.trim();
    chatIn.value = '';
    if (text) send({ t: 'chat', text });
    closeChat();
  };
  chatIn.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      chatIn.value = '';
      closeChat();
    }
  });
  chatIn.addEventListener('blur', () => closeChat());

  addEventListener('keydown', (e) => {
    if (e.target && /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) return;
    if (dialog.open || janelaAberta()) return;
    if ((e.key === 'Enter' || e.key.toLowerCase() === 't') && connected) {
      e.preventDefault();
      openChat();
    }
    if (e.key.toLowerCase() === 'v') setPtt(true);
  });
  addEventListener('keyup', (e) => {
    if (e.key.toLowerCase() === 'v') setPtt(false);
  });
  addEventListener('blur', () => setPtt(false));

  function refreshList() {
    list.replaceChildren();
    if (connected) {
      const meLi = h('li', { text: `${myName} (você)` });
      if (voice.enabled) meLi.classList.add('voice');
      if (voice.speaking) meLi.classList.add('speaking');
      list.append(meLi);
    }
    for (const r of remotes.values()) {
      const li = h('li', {
        text: r.name + (r.inside ? ' · em abrigo' : r.carro !== null ? ' · no carro' : ''),
      });
      if (r.voice) li.classList.add('voice');
      if (r.speaking) li.classList.add('speaking');
      list.append(li);
    }
  }
  setInterval(() => {
    if (connected) {
      netEl.textContent = `${remotes.size + 1} NO BAIRRO · ${ping} MS`;
      netEl.classList.remove('bad');
    }
  }, 1000);

  // --------------------------------------------------------- chat de voz
  // Malha WebRTC: cada um conecta direto aos outros; o servidor só repassa a sinalização.
  const voice = {
    enabled: false,
    stream: null,
    mode: 'ptt',
    ptt: false,
    speaking: false,
    peers: new Map(),
    ctx: null,
    an: null,
    buf: null,
    silence: 0,
  };
  const transmitting = () => voice.enabled && (voice.mode === 'open' || (voice.mode === 'ptt' && voice.ptt));
  function applyTx() {
    if (voice.stream) for (const t of voice.stream.getAudioTracks()) t.enabled = transmitting();
    refreshMic();
  }
  function setPtt(down) {
    if (voice.ptt === down) return;
    voice.ptt = down && !chatOpen;
    applyTx();
  }

  async function voiceOn() {
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia)
      throw new Error('Microfone bloqueado: use localhost ou HTTPS.');
    try {
      voice.stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        video: false,
      });
    } catch (e) {
      throw new Error(
        e.name === 'NotAllowedError' ? 'Permissão de microfone negada.' : 'Nenhum microfone encontrado.',
      );
    }
    voice.enabled = true;
    applyTx();
    try {
      voice.ctx = new AudioContext();
      voice.an = voice.ctx.createAnalyser();
      voice.an.fftSize = 512;
      voice.buf = new Float32Array(voice.an.fftSize);
      voice.ctx.createMediaStreamSource(voice.stream).connect(voice.an);
    } catch {
      voice.an = null;
    }
    send({ t: 'voice', on: true });
    refreshList();
  }
  function voiceOff(notify = true) {
    if (notify && voice.enabled) send({ t: 'voice', on: false });
    for (const id of [...voice.peers.keys()]) hangup(id);
    if (voice.stream) for (const t of voice.stream.getTracks()) t.stop();
    voice.stream = null;
    voice.enabled = false;
    if (voice.speaking) {
      voice.speaking = false;
      send({ t: 'speaking', on: false });
    }
    if (voice.ctx) {
      voice.ctx.close();
      voice.ctx = null;
    }
    refreshMic();
    refreshList();
  }
  function makePeer(id) {
    const pc = new RTCPeerConnection({ iceServers: ICE });
    const audio = new Audio();
    audio.autoplay = true;
    document.body.append(audio);
    const peer = { pc, audio, pending: [] };
    voice.peers.set(id, peer);
    if (voice.stream) for (const t of voice.stream.getTracks()) pc.addTrack(t, voice.stream);
    pc.onicecandidate = (e) => {
      if (e.candidate) send({ t: 'rtc', to: id, data: { candidate: e.candidate } });
    };
    pc.ontrack = (e) => {
      audio.srcObject = e.streams[0];
      audio.play().catch(() => {});
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed') hangup(id);
    };
    return peer;
  }
  async function call(id) {
    if (!voice.enabled) return;
    const { pc } = voice.peers.get(id) || makePeer(id);
    await pc.setLocalDescription(await pc.createOffer());
    send({ t: 'rtc', to: id, data: { sdp: pc.localDescription } });
  }
  async function signal(from, data) {
    if (!voice.enabled) return;
    const peer = voice.peers.get(from) || makePeer(from);
    if (data.sdp) {
      await peer.pc.setRemoteDescription(data.sdp);
      if (data.sdp.type === 'offer') {
        await peer.pc.setLocalDescription(await peer.pc.createAnswer());
        send({ t: 'rtc', to: from, data: { sdp: peer.pc.localDescription } });
      }
      for (const c of peer.pending.splice(0)) await peer.pc.addIceCandidate(c).catch(() => {});
    } else if (data.candidate) {
      if (peer.pc.remoteDescription) await peer.pc.addIceCandidate(data.candidate).catch(() => {});
      else peer.pending.push(data.candidate);
    }
  }
  function hangup(id) {
    const p = voice.peers.get(id);
    if (!p) return;
    p.pc.close();
    p.audio.srcObject = null;
    p.audio.remove();
    voice.peers.delete(id);
  }
  function voiceTick(dt) {
    if (!voice.enabled) return;
    const me = Mundo.lugar();
    for (const [id, peer] of voice.peers) {
      const r = remotes.get(id);
      let v = 1;
      if (prox.checked && r && me) {
        const d = Math.hypot(r.rx - me.x, r.ry - me.y);
        v = d <= VOICE.full ? 1 : Math.max(0, 1 - (d - VOICE.full) / (VOICE.range - VOICE.full));
      }
      peer.audio.volume = Math.max(0, Math.min(1, (v * Number(vol.value)) / 100));
    }
    if (!voice.an) return;
    voice.an.getFloatTimeDomainData(voice.buf);
    let sum = 0;
    for (const x of voice.buf) sum += x * x;
    const talking = transmitting() && Math.sqrt(sum / voice.buf.length) > 0.02;
    voice.silence = talking ? 0 : voice.silence + dt;
    const now = talking || (voice.speaking && voice.silence < 0.35);
    if (now !== voice.speaking) {
      voice.speaking = now;
      send({ t: 'speaking', on: now });
      refreshMic();
      refreshList();
    }
  }
  function refreshMic() {
    voiceTxt.textContent = voice.enabled ? 'Sair da voz' : 'Entrar na voz';
    voiceBtn.classList.toggle('on', voice.enabled);
    if (mic.classList.contains('bad')) return;
    mic.textContent = !voice.enabled
      ? 'Voz desligada'
      : transmitting()
        ? voice.speaking
          ? 'Transmitindo...'
          : 'Microfone aberto'
        : voice.mode === 'ptt'
          ? Toque.dica('Segure V para falar', 'Segure o botão do microfone')
          : 'Microfone mudo';
    mic.classList.toggle('live', voice.enabled && transmitting());
  }
  voiceBtn.onclick = async () => {
    voiceBtn.disabled = true;
    try {
      if (voice.enabled) voiceOff();
      else await voiceOn();
    } catch (err) {
      mic.textContent = err.message;
      mic.classList.add('bad');
      setTimeout(() => {
        mic.classList.remove('bad');
        refreshMic();
      }, 5000);
    } finally {
      voiceBtn.disabled = false;
      voiceBtn.blur();
    }
  };
  modeSel.onchange = () => {
    voice.mode = modeSel.value;
    applyTx();
    modeSel.blur();
  };
  prox.onchange = () => prox.blur();
  vol.onchange = () => vol.blur();

  // usado pelos testes automáticos
  window.__online = {
    remotes,
    voice,
    get connected() {
      return connected;
    },
    get nome() {
      return connected ? myName : null;
    },
    get chatOpen() {
      return chatOpen;
    },
    openChat,
    falar: setPtt,
    abrirConta,
    entrar: connect,
    sair,
    get emSala() {
      return emSala;
    },
  };
})();

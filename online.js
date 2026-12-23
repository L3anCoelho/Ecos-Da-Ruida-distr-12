// Modo online do Várzea · Vila Itaim.
// Contas e posições no Supabase (pelo servidor: npm start), outros
// sobreviventes no mapa, chat de texto (Enter) e chat de voz WebRTC (V).
// Carregado depois do jogo.js; usa o estado dele (player, face, bearing...).
(() => {
  'use strict';
  const PROTOCOL = 2;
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
  let lastFx = 0,
    lastFy = 1,
    myBubble = null,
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
  const btn = h('button', { id: 'onlineBtn', title: 'Jogar online', type: 'button', text: 'ONLINE' });
  document.querySelector('.headerRight').prepend(btn);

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
    h('div', { class: 'panelHead' }, h('small', { text: 'VÁRZEA / ONLINE' })),
    h('h2', { text: 'Modo online' }),
    form,
  );
  document.body.append(dialog);

  const chatLog = h('div', { class: 'chatLog', 'aria-live': 'polite' });
  const chatIn = h('input', {
    maxlength: '200',
    autocomplete: 'off',
    placeholder: 'Mensagem para o bairro... (Esc cancela)',
  });
  const chatForm = h('form', { class: 'chatForm', hidden: '' }, chatIn);
  const chat = h('div', { id: 'onChat', hidden: '' }, chatLog, chatForm);

  const netEl = h('p', { class: 'onNet', text: 'OFFLINE' });
  const list = h('ul', { class: 'onList' });
  const voiceBtn = h('button', { type: 'button', text: 'Entrar na voz' });
  const modeSel = h(
    'select',
    { 'aria-label': 'Modo do microfone' },
    h('option', { value: 'ptt', text: 'Segurar V para falar' }),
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
    if (connected) {
      panel.hidden = !panel.hidden;
      return;
    }
    keys.clear();
    if (location.protocol === 'file:')
      setStatus('Para jogar online, rode "npm start" na pasta do jogo e abra http://localhost:3000', true);
    dialog.showModal();
    nameIn.focus();
  };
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

  function connect(name, pass) {
    return new Promise((resolve, reject) => {
      let done = false;
      const url = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`;
      ws = new WebSocket(url);
      const timer = setTimeout(() => {
        if (!done) {
          done = true;
          ws.close();
          reject(new Error('Tempo esgotado. O servidor (npm start) está rodando?'));
        }
      }, 9000);
      ws.onopen = () => send({ t: 'hello', v: PROTOCOL, name, pass });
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
    myId = m.id;
    myName = m.name;
    if (!indoors && !blocked(m.x, m.y) && !onWater(m.x, m.y)) {
      player.x = m.x;
      player.y = m.y;
      cx = m.x;
      cy = m.y;
    }
    for (const p of m.players) addRemote(p);
    for (const c of m.chat) addChat(c);
    addChat({
      system: true,
      text: m.created ? `Conta criada. Bem-vindo, ${m.name}!` : `Bem-vindo de volta, ${m.name}.`,
    });
    addChat({ system: true, text: 'Enter para conversar · V para falar (depois de entrar na voz).' });
    btn.classList.add('on');
    btn.textContent = 'ONLINE ●';
    chat.hidden = false;
    panel.hidden = false;
    refreshList();
    setInterval(() => send({ t: 'ping', c: performance.now() }), 3000);
  }

  function disconnected() {
    connected = false;
    for (const id of [...remotes.keys()]) {
      hangup(id);
      remotes.delete(id);
    }
    voiceOff(false);
    netEl.textContent = 'DESCONECTADO';
    netEl.classList.add('bad');
    btn.classList.remove('on');
    btn.textContent = 'ONLINE';
    addChat({ system: true, text: 'Conexão perdida. Recarregue a página para voltar ao online.' });
    refreshList();
  }

  function addRemote(p) {
    remotes.set(p.id, {
      id: p.id,
      name: p.name,
      color: p.color,
      rx: p.x,
      ry: p.y,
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
        refreshList();
        break;
      case 'snap':
        for (const s of m.players) {
          const r = remotes.get(s.id);
          if (r) {
            r.buf.push({ t: performance.now(), ...s });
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
    const p = indoors ? outside : player;
    if (!p) return;
    if (!indoors && (face[0] || face[1])) {
      lastFx = face[0] * bearing;
      lastFy = face[1] * bearing;
    }
    const st = {
      t: 'state',
      x: Math.round(p.x * 100) / 100,
      y: Math.round(p.y * 100) / 100,
      fx: Math.round(lastFx * 100) / 100,
      fy: Math.round(lastFy * 100) / 100,
      anim: moving && !indoors ? (keys.has('shift') ? 'run' : 'walk') : 'idle',
      inside: !!indoors,
    };
    const l = lastSent;
    if (
      !l ||
      l.x !== st.x ||
      l.y !== st.y ||
      l.fx !== st.fx ||
      l.fy !== st.fy ||
      l.anim !== st.anim ||
      l.inside !== st.inside
    ) {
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
      if (r.anim !== 'idle') r.ph += dt * (r.anim === 'run' ? 5.6 : 3.1) * 4;
    }
    voiceTick(dt);
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);

  // ------------------------------------------------- integração com o jogo.js
  window.onlineActors = () => {
    const out = [];
    for (const r of remotes.values()) {
      if (r.inside) continue;
      out.push({
        type: 'other',
        id: r.id,
        color: r.color,
        x: r.rx,
        y: r.ry,
        fx: r.fx,
        fy: r.fy,
        dx: 0,
        dy: 0,
        moving: r.anim !== 'idle',
        run: r.anim === 'run',
        ph: r.ph,
        depth: r.ry,
      });
    }
    return out;
  };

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

  window.onlineDraw = (g, ox, oy, s) => {
    if (!connected) return;
    const now = performance.now();
    const sc = (x, y) => {
      const vx = bearing === 1 ? x : -x,
        vy = bearing === 1 ? y : -y;
      return [ox + vx * s, oy + vy * Y * s];
    };
    g.save();
    g.font = 'bold 8px Consolas, monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    for (const r of remotes.values()) {
      if (r.inside) continue;
      const [X, Yp] = sc(r.rx, r.ry);
      tag(g, X, Yp - 2.3 * s, r.name, false, r.voice, r.speaking);
      bubble(g, X, Yp - 2.3 * s - 6, r.bubble, now);
    }
    if (!indoors) {
      const [X, Yp] = sc(player.x, player.y);
      tag(g, X, Yp - 2.3 * s, myName, true, voice.enabled, voice.speaking);
      bubble(g, X, Yp - 2.3 * s - 6, myBubble, now);
    }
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
    if (dialog.open || document.getElementById('panel').open) return;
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
      const li = h('li', { text: r.name + (r.inside ? ' · em abrigo' : '') });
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
    const me = indoors ? outside : player;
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
    voiceBtn.textContent = voice.enabled ? 'Sair da voz' : 'Entrar na voz';
    voiceBtn.classList.toggle('on', voice.enabled);
    if (mic.classList.contains('bad')) return;
    mic.textContent = !voice.enabled
      ? 'Voz desligada'
      : transmitting()
        ? voice.speaking
          ? 'Transmitindo...'
          : 'Microfone aberto'
        : voice.mode === 'ptt'
          ? 'Segure V para falar'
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
    get chatOpen() {
      return chatOpen;
    },
    openChat,
  };
})();

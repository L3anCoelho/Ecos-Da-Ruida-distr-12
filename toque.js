// Controles do celular: direcional e botões a pé; volante, pedais e freio de mão no carro.
// Liga sozinho em tela de toque (ou com ?toque=1). O visual fica no toque.css e os desenhos
// em interface/toque/. O jogo.js e o veiculos.js leem daqui o que os dedos estão pedindo.
const Toque = (() => {
  'use strict';
  const q = (id) => document.getElementById(id),
    raiz = document.documentElement,
    forcado = new URLSearchParams(location.search).has('toque'),
    grosso = matchMedia('(pointer: coarse)');
  let ativo = false;
  // o que está sendo pedido agora
  const andar = { x: 0, y: 0 },
    apertado = new Set(); // atacar, acelerar, frear, freioMao
  let corre = false,
    vira = 0,
    travaTela = null;

  function ligar(sim) {
    if (ativo === sim) return;
    ativo = sim;
    raiz.classList.toggle('toque', sim);
    if (!sim) soltar();
    dispatchEvent(new Event('resize'));
  }
  ativo = forcado || grosso.matches;
  raiz.classList.toggle('toque', ativo);
  // notebook com tela de toque: vale o que a pessoa usou por último
  addEventListener(
    'pointerdown',
    (e) => {
      if (e.pointerType === 'touch') ligar(true);
      else if (e.pointerType === 'mouse' && !forcado && !grosso.matches) ligar(false);
    },
    true,
  );

  // ------------------------------------------------------------ peças que seguram o dedo
  /** Chama "mexeu(x, y, dedo na tela?)" enquanto um dedo está na peça; cada peça tem o seu dedo. */
  function segurar(el, mexeu) {
    let dedo = null;
    el.addEventListener('pointerdown', (e) => {
      if (dedo !== null) return;
      e.preventDefault();
      dedo = e.pointerId;
      el.setPointerCapture(dedo);
      mexeu(e.clientX, e.clientY, true, true);
    });
    el.addEventListener('pointermove', (e) => e.pointerId === dedo && mexeu(e.clientX, e.clientY, true));
    const fim = (e) => {
      if (e.pointerId !== dedo) return;
      dedo = null;
      mexeu(0, 0, false);
    };
    for (const tipo of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(tipo, fim);
    soltas.push(() => {
      dedo = null;
      mexeu(0, 0, false);
    });
  }
  const soltas = [];
  function soltar() {
    for (const f of soltas) f();
  }
  function botaoDeSegurar(id, nome) {
    const el = q(id);
    segurar(el, (x, y, em) => {
      if (em) apertado.add(nome);
      else apertado.delete(nome);
      el.classList.toggle('aceso', em);
    });
  }

  // direcional: a base vai até onde o dedo encostou e o pino acompanha
  const zona = q('toqueAndar'),
    base = q('direcional'),
    pino = q('pino');
  let ox = 0,
    oy = 0;
  segurar(zona, (x, y, em, comecou) => {
    if (!em) {
      andar.x = andar.y = 0;
      base.style.translate = pino.style.translate = '';
      return;
    }
    const raio = base.offsetWidth / 2;
    if (comecou) {
      base.style.translate = '';
      const b = base.getBoundingClientRect(),
        z = zona.getBoundingClientRect(),
        preso = (v, min, max) => Math.max(min, Math.min(Math.max(min, max), v));
      ox = preso(x, z.left + raio, z.right - raio);
      oy = preso(y, z.top + raio, z.bottom - raio);
      base.style.translate = `${ox - b.left - raio}px ${oy - b.top - raio}px`;
    }
    const dx = x - ox,
      dy = y - oy,
      d = Math.hypot(dx, dy),
      curso = raio * 0.62,
      k = d > curso ? curso / d : 1;
    pino.style.translate = `${dx * k}px ${dy * k}px`;
    // folga no meio, para o boneco não andar com o dedo parado
    const forca = Math.max(0, Math.min(1, (d / curso - 0.18) / 0.72));
    andar.x = d ? (dx / d) * forca : 0;
    andar.y = d ? (dy / d) * forca : 0;
  });

  // volante: tocar de um lado vira para aquele lado; arrastar controla o quanto
  const GIRO_VOLANTE = 240, // graus do desenho com a direção toda virada
    roda = q('volante');
  segurar(q('toqueVolante'), (x, y, em) => {
    if (em) {
      const b = q('toqueVolante').getBoundingClientRect(),
        v = (x - b.left - b.width / 2) / (b.width * 0.4);
      vira = Math.max(-1, Math.min(1, Math.abs(v) < 0.08 ? 0 : v));
    } else vira = 0;
    roda.style.rotate = vira * GIRO_VOLANTE + 'deg';
  });
  botaoDeSegurar('toqueAtacar', 'atacar');
  botaoDeSegurar('toqueAcelerar', 'acelerar');
  botaoDeSegurar('toqueFrear', 'frear');
  botaoDeSegurar('toqueFreioMao', 'freioMao');
  segurar(q('toqueFalar'), (x, y, em) => {
    window.__online?.falar(em);
    q('toqueFalar').classList.toggle('aceso', em);
  });

  // ------------------------------------------------------------ botões de um toque
  q('toqueCorrer').onclick = () => (corre = !corre);
  q('toqueRecarregar').onclick = () => Mochila.recarregar();
  q('toqueOlho').onclick = () => Olhos.trocar();
  q('toqueLanterna').onclick = () => ligarLanterna();
  q('toqueTrocar').onclick = () => {
    const tem = [Mochila.quantos('pregos') ? 'pregos' : 'bastao', 'pistola'].filter((t) =>
      Mochila.quantos(t),
    );
    const n = tem.indexOf(Mochila.mao);
    if (!tem.length) Mundo.aviso('Você está sem arma.');
    else Mochila.equipar(tem[(n + 1) % tem.length]);
  };
  q('toqueChat').onclick = () => window.__online?.openChat();
  // com outro dedo já na tela o navegador não cria o "click": criamos nós
  let feito = null;
  addEventListener('pointerup', (e) => {
    if (!ativo || e.pointerType !== 'touch' || e.isPrimary) return;
    const b = e.target.closest?.('header button, main button:not(.segura)');
    if (!b || b.disabled || document.elementFromPoint(e.clientX, e.clientY)?.closest('button') !== b) return;
    feito = { b, t: performance.now() };
    b.click();
  });
  addEventListener(
    'click',
    (e) => {
      // se o navegador criar o dele também, vale só um
      if (!e.isTrusted || !feito || performance.now() - feito.t > 500 || !feito.b.contains(e.target)) return;
      e.stopPropagation();
      e.preventDefault();
    },
    true,
  );
  addEventListener('contextmenu', (e) => {
    if (ativo && !/^(INPUT|A)$/.test(e.target.tagName)) e.preventDefault();
  });
  // Safari do iPhone: a pinça é da câmera, não da página
  addEventListener('gesturestart', (e) => e.preventDefault());

  // ------------------------------------------------------------ tela cheia e tela acesa
  const cheia = q('telaCheia');
  cheia.hidden = !document.fullscreenEnabled;
  cheia.onclick = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else {
        await raiz.requestFullscreen({ navigationUI: 'hide' });
        await screen.orientation?.lock?.('landscape');
      }
    } catch {
      /* o aparelho não deixa travar deitado: segue como está */
    }
  };
  /** Sem isso a tela do celular apaga sozinha; se for a do host, a partida para. */
  async function manterAcesa() {
    if (!ativo || travaTela || document.hidden || !navigator.wakeLock) return;
    try {
      travaTela = await navigator.wakeLock.request('screen');
      travaTela.addEventListener('release', () => (travaTela = null));
    } catch {
      /* bateria fraca ou navegador sem suporte */
    }
  }
  addEventListener('pointerup', manterAcesa);
  document.addEventListener('visibilitychange', manterAcesa);

  // ------------------------------------------------------------ a cada quadro
  /** Sem mirar, o golpe vai no infectado encostado; no celular não tem clique para apontar. */
  function atacar() {
    const casa = indoors ? indoors.id : null,
      { alcance, fogo } = Mochila.armaAtual();
    if (!fogo && !Olhos.ativa()) {
      let perto = alcance + 0.4;
      for (const z of infected) {
        const d = Math.hypot(z.x - player.x, z.y - player.y);
        if (z.estado === 'morto' || z.casa !== casa || d >= perto || d < 0.05) continue;
        perto = d;
        face = [(z.x - player.x) / d, (z.y - player.y) / d];
      }
    }
    Zumbis.socar(Olhos.ativa());
  }
  let vi = '';
  function atualizar() {
    if (!ativo) return;
    if (janelaAberta() || window.__online?.chatOpen) {
      if (apertado.size || vira || andar.x || andar.y) soltar();
      return;
    }
    const carro = Mundo.carro(),
      dirijo = !!carro && carro.ocup[0] === Mundo.meuId,
      on = window.__online,
      modo = !carro ? 'pe' : dirijo ? 'dirigindo' : 'carona',
      fala = !!on?.connected && on.voice.enabled && on.voice.mode === 'ptt',
      agora = [modo, Mochila.mao, corre, light, fala, !!on?.connected, Olhos.ativa()].join();
    if (agora !== vi) {
      if (raiz.dataset.modo !== modo) soltar();
      vi = agora;
      raiz.dataset.modo = modo;
      q('toqueCorrer').classList.toggle('aceso', corre);
      q('toqueCorrer').setAttribute('aria-pressed', corre);
      q('toqueLanterna').classList.toggle('aceso', light);
      q('toqueOlho').classList.toggle('aceso', Olhos.ativa());
      q('toqueRecarregar').hidden = Mochila.mao !== 'pistola';
      q('toqueFalar').hidden = !fala;
      q('toqueChat').hidden = !on?.connected;
      const i = q('toqueArma');
      i.className = Mochila.mao ? 'icone' : 'ic ic-mao';
      i.removeAttribute('style');
      if (Mochila.mao) Mochila.pintar(i, Mochila.mao);
    }
    if (apertado.has('atacar') && !carro) atacar();
  }

  return {
    get ativo() {
      return ativo;
    },
    andar,
    correndo: () => ativo && corre,
    /** Pedais e volante: -1 a 1. O freio manda quando os dois estão apertados. */
    carro: () => ({
      acelera: apertado.has('frear') ? -1 : apertado.has('acelerar') ? 1 : 0,
      vira,
      freioMao: apertado.has('freioMao'),
    }),
    /** Escolhe o texto da dica: com tecla no computador, com botão no celular. */
    dica: (tecla, toque) => (ativo ? toque : tecla),
    atualizar,
    soltar,
  };
})();

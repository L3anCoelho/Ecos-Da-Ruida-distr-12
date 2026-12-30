// Primeira pessoa a pé: a câmera nos olhos do sobrevivente, a mira, o mouse preso na tela
// e as mãos com o que ele carrega. De dentro do carro quem cuida disso é o cabine.js.
// A direção do olhar é a mesma "orbita" da câmera de fora: andar, radar e mapa não mudam.
const Olhos = (() => {
  'use strict';
  const tela = document.getElementById('scene'),
    limite = (v, a, b) => Math.max(a, Math.min(b, v));
  let ligada = false;
  try {
    ligada = localStorage.getItem('varzea.olhos') === '1';
  } catch {
    /* sem armazenamento: começa com a câmera de fora */
  }
  const olhar = { sobe: 0, campo: 1.22 };
  let z = 1.6,
    casaAntes = null,
    soltouEm = -1e9;

  const ativa = () => ligada && !Mundo.carro();
  /** O mouse vira o olhar aqui e na câmera de trás do ombro. */
  const comMouse = () => ativa() || Terceira.ativa();
  /** Para onde os olhos apontam no mapa. */
  const frente = () => [Math.sin(orbitaAlvo), -Math.cos(orbitaAlvo)];
  const virarPara = ([fx, fy]) => (orbitaAlvo = Math.atan2(fx, -fy));
  /** Troca entre ver de fora e em primeira pessoa (no carro, vale a câmera do banco). */
  function trocar() {
    if (Mundo.carro()) {
      Cabine.trocar();
      return;
    }
    ligada = !ligada;
    if (ligada) {
      olhar.sobe = 0;
      virarPara(face);
      casaAntes = indoors;
    }
    try {
      localStorage.setItem('varzea.olhos', ligada ? '1' : '0');
    } catch {
      /* vale só para esta partida */
    }
    Som.tocar('interruptor');
  }
  /** Vira o olhar (radianos). Mesmos sentidos de arrastar das outras câmeras. */
  function virar(dx, dy = 0) {
    orbitaAlvo += dx;
    olhar.sobe = limite(olhar.sobe + dy, -1.25, 1.25);
  }
  const aproximar = (passos) => (olhar.campo = limite(olhar.campo * Math.exp(passos * 0.07), 0.7, 1.4));

  // ------------------------------------------------------------ mouse preso na tela
  // Com o mouse preso, mexer nele já vira a cabeça e o clique ataca. Esc solta e pausa.
  let deProposito = false, // fomos nós que soltamos (abriu a mochila, entrou no carro...)
    voltar = false, // prender de novo quando a janela fechar
    semPrender = false; // o navegador não deixa: fica o arrastar
  const preso = () => document.pointerLockElement === tela;
  async function prender() {
    if (preso() || semPrender) return;
    if (!tela.requestPointerLock) {
      semPrender = true;
      return;
    }
    try {
      await tela.requestPointerLock();
    } catch (e) {
      // logo depois do Esc o navegador recusa por um instante; outro clique resolve
      if (e?.name === 'NotSupportedError') semPrender = true;
    }
  }
  function soltarMouse() {
    if (!preso()) return;
    deProposito = true;
    document.exitPointerLock();
  }
  document.addEventListener('pointerlockchange', () => {
    if (preso()) {
      voltar = false;
      return;
    }
    if (!deProposito && comMouse() && !janelaAberta() && document.hasFocus()) {
      soltouEm = performance.now();
      panel('pause');
      voltar = true;
    }
    deProposito = false;
  });
  document.addEventListener('mousemove', (e) => {
    if (!preso() || !comMouse()) return;
    // alguns navegadores mandam um salto falso ao prender o mouse
    if (Math.abs(e.movementX) > 280 || Math.abs(e.movementY) > 280) return;
    const k = 0.0022 * (olhar.campo / 1.22);
    (ativa() ? virar : Terceira.virar)(
      e.movementX * k * Graficos.v.ladoX,
      e.movementY * k * Graficos.v.ladoY,
    );
  });
  /** Clique do mouse na cena. Devolve true se já foi resolvido aqui. */
  function clicou(e) {
    if (e.pointerType !== 'mouse' || e.button !== 0 || !comMouse() || janelaAberta()) return false;
    if (preso()) {
      if (!Mundo.carro()) Zumbis.socar(true);
      return true;
    }
    if (semPrender) return false;
    prender();
    return true;
  }

  // ------------------------------------------------------------ câmera
  /** Encostado numa parede, o olho recua um pouco para não atravessar. */
  function afastado(x, y) {
    const folga = 0.3;
    for (const o of indoors ? [] : nearby([x - 1, y - 1, x + 1, y + 1])) {
      if (o.type !== 'house') continue;
      const { d, point } = nearest([...o.p, o.p[0]], x, y);
      if (d > 0.001 && d < folga) {
        x = point[0] + ((x - point[0]) / d) * folga;
        y = point[1] + ((y - point[1]) / d) * folga;
      }
    }
    return [x, y];
  }
  /** O boneco olha para onde a câmera aponta; ao entrar ou sair de casa, é a câmera que vira. */
  function acompanhar() {
    if (indoors !== casaAntes) virarPara(face);
    casaAntes = indoors;
    face = frente();
  }
  function mirar(dt) {
    const alto = Personagens.pegar(meuPersonagem).altura * 0.93,
      novo = window.Cenario3D?.ativo(),
      chao = indoors ? (novo ? 0.16 : 0.1) : 0.03 + (novo ? Cenario3D.altura(player.x, player.y) : 0),
      passo = moving ? Math.abs(Math.sin(step)) * (correndo() ? 0.05 : 0.025) : 0;
    z += (chao + alto - z) * Math.min(1, dt * 12);
    const [x, y] = afastado(player.x, player.y);
    Cena.primeiraPessoa(
      [x, y, z + passo],
      orbitaAlvo,
      olhar.sobe,
      olhar.campo,
      Graficos.v.luz ? 62 : 44,
      0.07,
    );
  }
  /** Altura em que a mira passa a "d" metros daqui, contada do chão. */
  const alturaDaMira = (d) => Personagens.pegar(meuPersonagem).altura * 0.93 + Math.tan(olhar.sobe) * d;

  // ------------------------------------------------------------ mãos
  // Medidas a partir do olho: x+ para a esquerda, y+ para a frente, z+ para cima.
  const BRACO = 3; // osso que gira para cima e para baixo no golpe e no coice
  function haste(m, a, b, la, lb, cor, mat = 1) {
    const v = b.map((n, i) => n - a[i]),
      L = Math.hypot(...v) || 1,
      d = v.map((n) => n / L),
      s = Math.hypot(d[0], d[1]) || 1,
      p = [d[1] / s, -d[0] / s, 0],
      q = [p[1] * d[2], -p[0] * d[2], p[0] * d[1] - p[1] * d[0]],
      canto = (o, l, i, j) => o.map((n, k) => n + (p[k] * i + q[k] * j) * l),
      C = [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ],
      A = C.map(([i, j]) => canto(a, la / 2, i, j)),
      B = C.map(([i, j]) => canto(b, lb / 2, i, j)),
      face = (pts, k) => m.push([pts, art.rgb(cor).map((c) => c * k), mat, BRACO]);
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      face([A[i], A[j], B[j], B[i]], [0.8, 1, 1.12, 0.92][i]);
    }
    face(B, 1.05);
    face([...A].reverse(), 0.7);
  }
  function braco(m, lado, pele, manga, mao) {
    const cotovelo = [lado * 0.3, 0.02, -0.46],
      pulso = mao.map((n, i) => n - (n - cotovelo[i]) * 0.2);
    haste(m, cotovelo, pulso, 0.13, 0.1, manga);
    haste(m, pulso, mao, 0.075, 0.08, pele);
  }
  function fazerMaos(item, luz) {
    const [, , pele, manga] = art.actors[Personagens.pegar(meuPersonagem).modelo],
      m = [];
    if (item === 'carga') {
      for (const k of [-1, 1]) braco(m, k, pele, manga, [k * 0.24, 0.46, -0.34]);
      return m;
    }
    const mao = item === 'pistola' ? [-0.12, 0.48, -0.2] : [-0.24, 0.45, -0.27],
      [x, y, z0] = mao;
    braco(m, -1, pele, manga, mao);
    if (item === 'pistola') {
      haste(m, [x, y - 0.01, z0 - 0.05], [x, y + 0.01, z0 + 0.06], 0.045, 0.045, '#2b2d2e');
      haste(m, [x, y - 0.05, z0 + 0.08], [x, y + 0.2, z0 + 0.08], 0.05, 0.05, '#4c5254');
      haste(m, [x, y + 0.2, z0 + 0.085], [x, y + 0.215, z0 + 0.085], 0.024, 0.024, '#15181a');
      haste(m, [x, y + 0.18, z0 + 0.105], [x, y + 0.19, z0 + 0.118], 0.01, 0.01, '#d8cfae');
      if (!luz) braco(m, 1, pele, manga, [x + 0.05, y - 0.02, z0 - 0.02]);
    } else if (item === 'bastao' || item === 'pregos') {
      const ponta = [x + 0.12, y + 0.3, z0 + 0.5];
      haste(m, [x - 0.03, y - 0.06, z0 - 0.12], [x, y, z0], 0.04, 0.042, '#5b3d27');
      haste(m, [x, y, z0], ponta, 0.042, 0.078, item === 'pregos' ? '#8d6a45' : '#a97b4b');
      if (item === 'pregos')
        for (let i = 0; i < 6; i++) {
          const k = 0.62 + i * 0.065,
            p = mao.map((n, j) => n + (ponta[j] - n) * k),
            l = i % 2 ? 1 : -1;
          haste(m, p, [p[0] + l * 0.075, p[1] - 0.02, p[2] + 0.01], 0.01, 0.007, '#c3c7c2');
        }
    } else if (art.objects[item]) {
      for (const [pts, cor, mat] of art.objects[item].mesh)
        m.push([
          pts.map(([a, b, c]) => [x + a * 0.8, y + 0.03 + b * 0.8, z0 + 0.04 + c * 0.8]),
          cor,
          mat,
          BRACO,
        ]);
    }
    if (luz && item !== 'lanterna') {
      braco(m, 1, pele, manga, [0.26, 0.42, -0.28]);
      haste(m, [0.26, 0.36, -0.24], [0.25, 0.54, -0.235], 0.045, 0.05, '#3c4440');
      haste(m, [0.25, 0.54, -0.235], [0.25, 0.58, -0.235], 0.065, 0.075, '#ffe9b0', 10);
    }
    return m;
  }
  /** O que aparece na frente dos olhos neste quadro. */
  function maos() {
    const [fx, fy] = frente(),
      a = Math.atan2(-fx, fy),
      carga = Mundo.maos.get(Mundo.meuId),
      item = carga ? 'carga' : Mochila.mao || 'nada',
      golpe = Zumbis.golpe,
      fogo = item === 'pistola',
      { x, y, z: alto } = Cena.camera,
      balanco = moving ? Math.sin(step) * 0.012 : 0,
      respira = Math.sin(time * 1.7) * 0.004,
      // o golpe desce o taco; o tiro dá um coice curto para cima
      giro =
        golpe === null
          ? 0
          : fogo
            ? (1 - golpe) * 0.16
            : 0.45 - Math.sin(Math.min(1, golpe * 1.15) * Math.PI) * 1.35,
      base = {
        x: x + fy * balanco,
        y: y - fx * balanco,
        z: alto - Math.abs(balanco) * 0.7 + respira,
        a: a + (golpe === null || fogo ? 0 : (0.5 - golpe) * -0.5),
      },
      pers = Personagens.pegar(meuPersonagem).modelo,
      l = [
        {
          ...base,
          m: Cena.modeloProprio(`maos-${pers}-${item}-${+light}`, () => fazerMaos(item, light)),
          ossos: [0, 0, giro, 0],
          corpo: [0, -0.42, 0, 0],
        },
      ];
    if (carga)
      l.push({
        m: Cena.modeloProprio('carga-' + carga, () => art.carga(carga)),
        x: base.x + fx * 0.72,
        y: base.y + fy * 0.72,
        z: base.z - 0.62,
        a,
        escala: 0.55,
      });
    return l;
  }

  /** Chamado a cada quadro: solta o mouse quando uma janela abre e prende quando fecha. */
  function atualizar() {
    const aberta = janelaAberta() || !comMouse();
    if (aberta && preso()) {
      voltar = true;
      soltarMouse();
    } else if (!aberta && voltar) {
      voltar = false;
      prender();
    }
  }

  return {
    ativa,
    olhar,
    frente,
    acompanhar,
    trocar,
    virar,
    aproximar,
    mirar,
    alturaDaMira,
    maos,
    clicou,
    atualizar,
    get preso() {
      return preso();
    },
    /** O Esc que soltou o mouse já abriu a pausa: não conta de novo. */
    get acabouDeSoltar() {
      return performance.now() - soltouEm < 250;
    },
  };
})();

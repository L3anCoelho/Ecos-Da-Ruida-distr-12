// Mochila (tecla B): itens, armas, montagem e doação. Cada jogador cuida da própria
// mochila; o que está no chão é do mundo (mundo.js) e é igual para todos.
const Mochila = (() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  // pilha: quantos cabem num espaço. arma: dano, alcance (m), espera entre golpes (s),
  // barulho (m). cura: vida recuperada.
  const ITENS = {
    bastao: {
      pilha: 1,
      texto: 'Golpe de perto. Silencioso.',
      arma: { dano: 22, alcance: 1.75, espera: 0.55, barulho: 5 },
    },
    pistola: {
      pilha: 1,
      texto: 'Acerta de longe, mas o barulho atrai os infectados. Usa munição.',
      arma: { dano: 50, alcance: 24, espera: 0.34, barulho: 32, fogo: true, pente: 6 },
    },
    lanterna: { pilha: 1, texto: 'De noite ilumina, mas chama atenção.', segura: true },
    agua: { pilha: 4, texto: 'Recupera 15 de vida.', cura: 15 },
    curativo: { pilha: 5, texto: 'Recupera 30 de vida.', cura: 30 },
    comida: { pilha: 4, texto: 'Recupera 20 de vida.', cura: 20 },
    municao: { pilha: 36, texto: 'Balas da pistola. Recarregue antes de precisar.' },
    mochila: { pilha: 1, texto: 'Vista para ganhar mais 6 espaços.' },
    pregos: {
      pilha: 1,
      texto: 'Bate bem mais forte que o bastão.',
      arma: { dano: 40, alcance: 1.8, espera: 0.6, barulho: 6 },
    },
    kit: { pilha: 2, texto: 'Recupera 80 de vida.', cura: 80 },
    pano: { pilha: 10, texto: 'Serve para montar curativo, kit e mochila.' },
    tabua: { pilha: 5, texto: 'Perto de uma porta quebrada, use para consertar. Também vira bastão.' },
    fita: { pilha: 6, texto: 'Segura quase tudo. Entra em várias montagens.' },
    sucata: { pilha: 10, texto: 'Pregos, molas e chapas. Entra em várias montagens.' },
    polvora: { pilha: 6, texto: 'Com sucata, vira munição.' },
    alcool: { pilha: 4, texto: 'Limpa feridas. Entra no kit médico.' },
    reparo: { pilha: 2, texto: 'Perto de um carro, conserta o motor, mesmo o que não pega.' },
  };
  const ORDEM = Object.keys(art.objects); // ordem dos ícones em sprites/itens.png
  for (const [id, i] of Object.entries(ITENS))
    Object.assign(i, { nome: art.objects[id].name, peso: art.objects[id].weight });
  const RECEITAS = [
    { da: 'curativo', n: 1, de: { pano: 2 } },
    { da: 'kit', n: 1, de: { curativo: 2, alcool: 1, fita: 1 } },
    { da: 'municao', n: 6, de: { polvora: 1, sucata: 1 } },
    { da: 'bastao', n: 1, de: { tabua: 2 } },
    { da: 'pregos', n: 1, de: { bastao: 1, sucata: 2, fita: 1 } },
    { da: 'reparo', n: 1, de: { sucata: 3, fita: 1, pano: 1 } },
    { da: 'mochila', n: 1, de: { pano: 4, fita: 2 } },
  ];
  const BASE = 12,
    LIMITE = 24;
  let espacos = Array(BASE).fill(null), // cada um: null ou { tipo, n }
    escolhido = 0,
    mao = 'bastao',
    pente = 6,
    miraT = 0;

  // ------------------------------------------------------------ contas
  const existe = (t) => typeof t === 'string' && Object.hasOwn(ITENS, t);
  const quantos = (t) => espacos.reduce((s, e) => s + (e && e.tipo === t ? e.n : 0), 0);
  /** Quantas unidades ainda cabem. */
  const cabem = (t) =>
    espacos.reduce(
      (s, e) => s + (!e ? ITENS[t].pilha : e.tipo === t ? Math.max(0, ITENS[t].pilha - e.n) : 0),
      0,
    );
  /** Guarda n unidades e devolve o que não coube. */
  function guardar(t, n) {
    for (const soVazios of [false, true])
      for (let i = 0; i < espacos.length && n > 0; i++) {
        const e = espacos[i];
        if (soVazios ? e : !e || e.tipo !== t) continue;
        const q = Math.min(n, ITENS[t].pilha - (e ? e.n : 0));
        if (q <= 0) continue;
        espacos[i] = { tipo: t, n: (e ? e.n : 0) + q };
        n -= q;
      }
    mudou();
    return n;
  }
  function tirar(t, n, primeiro = -1) {
    if (quantos(t) < n) return false;
    const ordem = [...espacos.keys()].sort((a, b) => (b === primeiro) - (a === primeiro) || b - a);
    for (const i of ordem) {
      const e = espacos[i];
      if (!n || !e || e.tipo !== t) continue;
      const q = Math.min(n, e.n);
      n -= q;
      espacos[i] = e.n > q ? { tipo: t, n: e.n - q } : null;
    }
    if (mao && !quantos(mao)) mao = null;
    if (!quantos('lanterna')) light = false;
    mudou();
    return true;
  }
  const falta = (r) => Object.entries(r.de).filter(([t, n]) => quantos(t) < n);
  function montar(r) {
    if (falta(r).length) return false;
    const antes = espacos.map((e) => e && { ...e }),
      naMao = mao,
      acesa = light;
    for (const [t, n] of Object.entries(r.de)) tirar(t, n);
    if (cabem(r.da) < r.n) {
      espacos = antes;
      mao = naMao;
      light = acesa;
      mudou();
      dizer('Não cabe. Libere um espaço.');
      return false;
    }
    guardar(r.da, r.n);
    if (ITENS[r.da].arma && !mao) mao = r.da;
    escolhido = espacos.findIndex((e) => e && e.tipo === r.da);
    Som.tocar('montar');
    dizer(`${ITENS[r.da].nome} pronto${r.n > 1 ? ' (' + r.n + ')' : ''}.`);
    mudou();
    return true;
  }
  /** Mochila de quem começa. "arma" é a escolhida na tela inicial. */
  function comecar(arma = 'bastao') {
    espacos = Array(BASE).fill(null);
    pente = ITENS.pistola.arma.pente;
    for (const [t, n] of [
      ['bastao', 1],
      ['pistola', 1],
      ['lanterna', 1],
      ['municao', 12],
      ['agua', 2],
      ['curativo', 2],
      ['comida', 1],
    ])
      guardar(t, n);
    mao = arma === 'pistola' ? 'pistola' : 'bastao';
    mudou();
  }

  // ------------------------------------------------------------ usar
  function equipar(t) {
    if (t && !quantos(t)) return aviso(`Você não tem ${ITENS[t].nome.toLowerCase()}.`);
    mao = t;
    Som.tocar('pegar');
    mudou();
    return undefined;
  }
  const aviso = (t) => Mundo.aviso(t);
  function usar(i) {
    const e = espacos[i];
    if (!e) return;
    const t = e.tipo,
      item = ITENS[t];
    if (item.arma || item.segura) {
      equipar(mao === t ? null : t);
      return;
    }
    if (item.cura) {
      if (health >= 100) return dizer('Sua vida já está cheia.');
      tirar(t, 1, i);
      health = Math.min(100, health + item.cura);
      Som.tocar('curar');
      dizer(`+${item.cura} de vida.`);
    } else if (t === 'municao') {
      mao = quantos('pistola') ? 'pistola' : mao;
      recarregar();
    } else if (t === 'mochila') {
      if (espacos.length >= LIMITE) return dizer('Você já está com a maior mochila.');
      tirar(t, 1, i);
      espacos.push(...Array(6).fill(null));
      dizer('Mais 6 espaços na mochila.');
    } else if (t === 'tabua') {
      const casa = indoors || Mundo.portaPerto(player.x, player.y, 2.6),
        p = casa && Mundo.porta(casa.id);
      if (!p || (!p.quebrada && p.vida >= 100)) return dizer('Chegue perto de uma porta quebrada.');
      tirar(t, 1, i);
      Mundo.pedir({ k: 'porta', id: casa.id, op: 'consertar' });
      dizer('Porta consertada.');
    } else if (t === 'reparo') {
      const c = Mundo.carro() || Mundo.carroPerto(player.x, player.y, 2);
      if (!c) return dizer('Chegue perto de um carro.');
      if (!c.quebrado && c.vida >= 100) return dizer('Esse motor está inteiro.');
      tirar(t, 1, i);
      Mundo.pedir({ k: 'reparar', i: c.i });
      dizer('Motor consertado.');
    }
    mudou();
    return undefined;
  }
  const serveUsar = (t) =>
    ITENS[t].arma || ITENS[t].segura
      ? mao === t
        ? 'Guardar'
        : 'Equipar'
      : ITENS[t].cura
        ? 'Usar'
        : { municao: 'Recarregar', mochila: 'Vestir', tabua: 'Consertar porta', reparo: 'Consertar carro' }[
            t
          ];
  function recarregar() {
    const max = ITENS.pistola.arma.pente;
    if (mao !== 'pistola') return;
    const n = Math.min(max - pente, quantos('municao'));
    if (!n) return dizer(pente === max ? 'O pente já está cheio.' : 'Sem munição.');
    tirar('municao', n);
    pente += n;
    Som.tocar('recarga');
    mudou();
    return undefined;
  }

  // ------------------------------------------------------------ arma
  /** Ataca com o que está na mão (chamado pelo Zumbis.socar). */
  function armaAtual() {
    return ITENS[mao]?.arma || { dano: 12, alcance: 1.45, espera: 0.5, barulho: 4 };
  }
  /** Gasta uma bala. Devolve false se o pente está vazio. */
  function gastarBala() {
    if (pente <= 0) {
      Som.tocar('interruptor');
      if (quantos('municao')) recarregar();
      else aviso(Toque.dica('Sem munição. Aperte 1 para o bastão.', 'Sem munição. Troque de arma.'));
      return false;
    }
    pente--;
    miraT = 1.1;
    mudou();
    return true;
  }
  function atualizar(dt) {
    miraT = Math.max(0, miraT - dt);
  }

  // ------------------------------------------------------------ dar e largar
  function largar(i, n) {
    const e = espacos[i];
    if (!e) return;
    const { tipo } = e;
    n = Math.min(n, e.n);
    if (!tirar(tipo, n, i)) return;
    Mundo.pedir({ k: 'soltarItem', tipo, n, ...Mundo.aFrente(0.7) });
    dizer(`${ITENS[tipo].nome} no chão.`);
  }
  const perto = () => {
    const p = Mundo.lugar(),
      casa = indoors ? indoors.id : null;
    return Mundo.jogadores().filter((j) => !j.eu && j.casa === casa && Math.hypot(j.x - p.x, j.y - p.y) < 6);
  };
  function doar(i, n, para) {
    const e = espacos[i];
    if (!e || !perto().some((j) => j.id === para)) return;
    const { tipo } = e;
    n = Math.min(n, e.n);
    if (!tirar(tipo, n, i)) return;
    Mundo.pedir({ k: 'doar', para, tipo, n });
  }
  /** Chegou item: do chão, de um amigo ou de volta de uma doação que não deu certo. */
  function receber(tipo, n, de) {
    if (!existe(tipo) || !(n > 0)) return;
    n = Math.min(99, Math.round(n));
    const sobra = guardar(tipo, n);
    if (sobra) Mundo.pedir({ k: 'soltarItem', tipo, n: sobra, ...Mundo.aFrente(0.4) });
    const nome = ITENS[tipo].nome + (n > 1 ? ' ×' + n : '');
    aviso(de ? `${de} te deu: ${nome}` : `Pegou: ${nome}`);
    Som.tocar('pegar');
  }

  // ------------------------------------------------------------ tela
  const janela = $('mochila');
  /** Põe o desenho do item num elemento da página. */
  function pintar(el, tipo) {
    el.style.backgroundPosition = `${(ORDEM.indexOf(tipo) / (ORDEM.length - 1)) * 100}% 0`;
    el.style.backgroundSize = ORDEM.length * 100 + '% 100%';
  }
  function icone(tipo) {
    const el = document.createElement('i');
    el.className = 'icone';
    pintar(el, tipo);
    return el;
  }
  const criar = (tag, classe, texto) =>
    Object.assign(document.createElement(tag), { className: classe || '', textContent: texto ?? '' });
  let recadoT = 0;
  function dizer(t) {
    if (!janela.open) return aviso(t);
    $('mochilaAviso').textContent = t;
    clearTimeout(recadoT);
    recadoT = setTimeout(() => ($('mochilaAviso').textContent = ''), 3500);
    return undefined;
  }
  function mudou() {
    if (janela.open) desenhar();
    barra();
  }
  /** Arma na mão, na ficha do sobrevivente. */
  function barra() {
    const caixa = $('naMao');
    const texto = !mao
      ? 'Mãos livres'
      : ITENS[mao].nome + (mao === 'pistola' ? ` · ${pente}/${quantos('municao')}` : '');
    if (caixa.dataset.v === mao + texto) return;
    caixa.dataset.v = mao + texto;
    caixa.replaceChildren(...(mao ? [icone(mao)] : []), criar('span', '', texto));
  }
  function desenhar() {
    const p = Personagens.pegar(meuPersonagem);
    Personagens.retrato($('mochilaRetrato'), p.id);
    $('mochilaNome').textContent = p.nome;
    $('mochilaAltura').textContent = p.altura.toFixed(2).replace('.', ',') + ' m';
    $('mochilaVida').style.width = Math.max(0, health) + '%';
    const peso = espacos.reduce((s, e) => s + (e ? ITENS[e.tipo].peso * e.n : 0), 0),
      usados = espacos.filter(Boolean).length;
    $('mochilaPeso').textContent =
      `${usados}/${espacos.length} espaços · ${peso.toFixed(1).replace('.', ',')} kg`;
    $('espacos').replaceChildren(
      ...espacos.map((e, i) => {
        const b = criar('button', 'espaco');
        b.type = 'button';
        b.setAttribute('aria-pressed', i === escolhido);
        b.setAttribute('aria-label', e ? `${ITENS[e.tipo].nome}, ${e.n}` : 'Espaço vazio');
        if (e) {
          b.append(icone(e.tipo), criar('span', '', ITENS[e.tipo].nome));
          if (e.n > 1) b.append(criar('b', '', '×' + e.n));
          if (e.tipo === mao) b.classList.add('naMao');
        }
        b.onclick = () => {
          escolhido = i;
          desenhar();
        };
        b.ondblclick = () => usar(i);
        return b;
      }),
    );
    // detalhe do item escolhido
    const e = espacos[escolhido],
      acoes = [];
    $('itemNome').textContent = e ? ITENS[e.tipo].nome : 'Escolha um item';
    $('itemTexto').textContent = e ? ITENS[e.tipo].texto : 'Clique num espaço para ver o que dá para fazer.';
    const botao = (texto, fn, desligado = false) => {
      const b = criar('button', '', texto);
      b.type = 'button';
      b.disabled = desligado;
      b.onclick = fn;
      acoes.push(b);
    };
    if (e) {
      const uso = serveUsar(e.tipo);
      if (uso) botao(uso, () => usar(escolhido));
      const amigos = perto();
      for (const j of amigos) {
        botao(`Doar 1 para ${j.nome}`, () => doar(escolhido, 1, j.id));
        if (e.n > 1) botao(`Doar ${e.n} para ${j.nome}`, () => doar(escolhido, e.n, j.id));
      }
      if (!amigos.length) botao('Doar (ninguém perto)', null, true);
      botao('Largar 1', () => largar(escolhido, 1));
      if (e.n > 1) botao(`Largar ${e.n}`, () => largar(escolhido, e.n));
    }
    $('itemAcoes').replaceChildren(...acoes);
    // montagem
    $('receitas').replaceChildren(
      ...RECEITAS.map((r) => {
        const b = criar('button', 'receita'),
          partes = criar('span', 'partes');
        b.type = 'button';
        b.disabled = falta(r).length > 0;
        for (const [t, n] of Object.entries(r.de)) {
          const q = criar('span', quantos(t) < n ? 'falta' : '');
          q.title = ITENS[t].nome;
          q.append(icone(t), `${Math.min(quantos(t), n)}/${n} ${ITENS[t].nome}`);
          partes.append(q);
        }
        b.append(icone(r.da), criar('strong', '', ITENS[r.da].nome + (r.n > 1 ? ' ×' + r.n : '')), partes);
        b.onclick = () => montar(r);
        return b;
      }),
    );
  }
  function alternar() {
    if (janela.open) return janela.close();
    if ($('panel').open || $('menu').open) return undefined;
    keys.clear();
    $('mochilaAviso').textContent = '';
    janela.showModal();
    desenhar();
    return undefined;
  }
  $('fecharMochila').onclick = () => janela.close();
  $('abrirMochila').onclick = () => {
    alternar();
    $('abrirMochila').blur();
  };
  // quem está perto muda enquanto a mochila está aberta
  let vizinhos = '';
  setInterval(() => {
    if (!janela.open) return;
    const agora = perto()
      .map((j) => j.id)
      .join();
    if (agora !== vizinhos) desenhar();
    vizinhos = agora;
    $('mochilaVida').style.width = Math.max(0, health) + '%';
  }, 400);

  return {
    ITENS,
    RECEITAS,
    existe,
    quantos,
    cabem,
    guardar,
    tirar,
    montar,
    comecar,
    equipar,
    usar,
    recarregar,
    armaAtual,
    gastarBala,
    atualizar,
    largar,
    doar,
    receber,
    alternar,
    pintar,
    barra,
    aberta: () => janela.open,
    get espacos() {
      return espacos;
    },
    get mao() {
      return mao;
    },
    get pente() {
      return pente;
    },
    get mirando() {
      return mao === 'pistola' && miraT > 0;
    },
  };
})();

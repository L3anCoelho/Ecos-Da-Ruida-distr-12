// O que muda no mapa e precisa ser igual para todos: portas, luzes das casas,
// quem está em cada carro, engates, cargas, itens no chão e a hora do dia.
// Todo pedido passa por "executar", que roda em quem manda no mundo (você mesmo no
// offline; o host no online). O resultado vira um "delta" que todos aplicam igual.
const Mundo = (() => {
  'use strict';
  const HORAS_POR_SEG = 24 / 1200; // um dia dura 20 minutos
  const NOMES = Veiculos.CARGA;
  let meuId = 1,
    papel = 'offline', // offline | host | convidado
    rede = null, // online.js: { acao(a), mundo(d, para), mov(l) }
    hora = 16.5,
    meu = null, // veículo em que estou
    avisoT = 0,
    zT = 0,
    movT = 0,
    horaT = 0;
  const portas = new Map(), // id da casa -> estado (só as que já foram mexidas)
    cargas = [],
    maos = new Map(), // id do jogador -> o que carrega
    entradas = new Map(),
    comodos = new Map();

  // ------------------------------------------------------------ portas das casas
  const acesa = (id) => ((id * 2654435761) >>> 0) % 100 < 13; // casas que já começam com luz
  const porta = (id) =>
    portas.get(id) || { aberta: false, trancada: false, quebrada: false, vida: 100, dono: 0, luz: acesa(id) };

  /** Onde fica a porta da casa: ponto na parede, direção para fora e ponto de quem entra. */
  function entrada(casa) {
    if (entradas.has(casa.id)) return entradas.get(casa.id);
    const o = houses[casa.id],
      { edges, first, porta: centro } = city.fachada(o),
      cand = [];
    edges.forEach(([a, b, len], i) => {
      if (len < 1.3) return;
      const ux = (b[0] - a[0]) / len,
        uy = (b[1] - a[1]) / len;
      for (const u of i === first ? [centro, len / 2, len * 0.8] : [len / 2, len / 4, len * 0.75]) {
        const x = a[0] + ux * u,
          y = a[1] + uy * u;
        let nx = -uy,
          ny = ux;
        if (inside(o.p, x + nx * 0.2, y + ny * 0.2)) [nx, ny] = [-nx, -ny];
        cand.push({
          x,
          y,
          nx,
          ny,
          ux,
          uy,
          px: x + nx * 0.75,
          py: y + ny * 0.75,
          // ponto de quem acabou de entrar
          dx: x - nx * 0.6,
          dy: y - ny * 0.6,
          nota: (i === first ? 0 : 50) - Math.min(len, 8) + (u === centro ? 0 : 1),
        });
      }
    });
    cand.sort((a, b) => a.nota - b.nota);
    const livre = (c) =>
      inside(o.p, c.dx, c.dy) &&
      nearest([...o.p, o.p[0]], c.dx, c.dy).d > 0.3 &&
      !nearby([c.px - 0.4, c.py - 0.4, c.px + 0.4, c.py + 0.4]).some(
        (q) =>
          q.type === 'house' &&
          (inside(q.p, c.px, c.py) || inside(q.p, c.px + c.nx * 0.5, c.py + c.ny * 0.5)),
      );
    const achada = cand.find(livre) || null;
    entradas.set(casa.id, achada);
    return achada;
  }
  /** Casa cuja porta está ao alcance de (x, y). */
  function portaPerto(x, y, alcance = 1.9) {
    let melhor = alcance,
      achada = null;
    for (const o of nearby([x - 3, y - 3, x + 3, y + 3]))
      if (o.type === 'house') {
        const e = entrada(o);
        if (!e) continue;
        const d = Math.hypot(e.px - x, e.py - y);
        if (d < melhor) {
          melhor = d;
          achada = o;
        }
      }
    return achada;
  }
  /**
   * Interior da casa: móveis, uma malha de quadradinhos livres (para os zumbis acharem
   * o caminho) e os itens que dá para pegar.
   */
  const MALHA = 0.3;
  function comodo(id) {
    if (comodos.has(id)) return comodos.get(id);
    const casa = houses[id],
      e = entrada(casa),
      porta = [e.dx, e.dy],
      q = Object.assign(city.interior(casa, porta), { id, porta });
    const [x0, y0, x1, y1] = casa.b,
      w = Math.ceil((x1 - x0) / MALHA),
      h = Math.ceil((y1 - y0) / MALHA);
    Object.assign(q, { x0, y0, w, h, rumos: new Map() });
    const medir = () => {
      q.livre = new Uint8Array(w * h);
      for (let j = 0; j < h; j++)
        for (let i = 0; i < w; i++)
          q.livre[j * w + i] = roomBlocked(x0 + (i + 0.5) * MALHA, y0 + (j + 0.5) * MALHA, q) ? 0 : 1;
      q.rumos.clear();
      const d = distancias(q, ...porta);
      q.alcanca = [];
      d.forEach((v, n) => v < 65000 && q.alcanca.push(n));
      return (
        q.alcanca.length /
        Math.max(
          1,
          q.livre.reduce((a, b) => a + b, 0),
        )
      );
    };
    // divisória que isola metade da casa sai do caminho
    if (medir() < 0.7 && q.moveis.some((o) => o.tipo === 'parede')) {
      q.semDivisoria = true;
      q.moveis = q.moveis.filter((o) => o.tipo !== 'parede');
      medir();
    }
    const celula = (n) => [x0 + ((n % w) + 0.5) * MALHA, y0 + (Math.floor(n / w) + 0.5) * MALHA];
    const meio = [(x0 + x1) / 2, (y0 + y1) / 2];
    q.centro = q.alcanca.length
      ? celula(
          q.alcanca.reduce((a, b) => {
            const [p, o] = [celula(a), celula(b)];
            return Math.hypot(o[0] - meio[0], o[1] - meio[1]) < Math.hypot(p[0] - meio[0], p[1] - meio[1])
              ? b
              : a;
          }),
        )
      : porta;
    q.malha = q.semDivisoria ? q.mesh : [...q.mesh, ...q.divisoria];
    comodos.set(id, q);
    // o que tem para pegar nesta casa (sorteio igual para todos)
    const r = rng(id * 31 + 77),
      n = q.alcanca.length < 8 ? 0 : 1 + Math.floor(r() * 3) + (q.alcanca.length > 500 ? 1 : 0);
    for (let i = 0; i < n; i++) {
      const [x, y] = celula(q.alcanca[Math.floor(r() * q.alcanca.length)]),
        [tipo, qtd] = sortear(r);
      if (!pegos.has(CASA + id * 8 + i))
        chao.set(CASA + id * 8 + i, { id: CASA + id * 8 + i, tipo, n: qtd, x, y, casa: id });
    }
    return q;
  }
  /** A mesma casa com paredes até o teto, para a câmera em primeira pessoa. */
  function casaInteira(id) {
    const { porta, semDivisoria } = comodo(id),
      q = city.interior(houses[id], porta, true);
    return semDivisoria ? q.mesh : [...q.mesh, ...q.divisoria];
  }
  /** Passos de cada quadradinho até (x, y). 65535 = não chega. */
  function distancias(q, x, y) {
    const { w, h, livre, x0, y0 } = q,
      cx = Math.max(0, Math.min(w - 1, Math.floor((x - x0) / MALHA))),
      cy = Math.max(0, Math.min(h - 1, Math.floor((y - y0) / MALHA))),
      alvo = cy * w + cx;
    if (q.rumos.has(alvo)) return q.rumos.get(alvo);
    const d = new Uint16Array(w * h).fill(65535),
      fila = [alvo];
    d[alvo] = 0;
    for (let k = 0; k < fila.length; k++) {
      const n = fila[k],
        i = n % w,
        j = (n - i) / w;
      for (const [a, b] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const u = i + a,
          v = j + b,
          m = v * w + u;
        // perto do alvo passa mesmo se ele estiver colado num móvel
        if (u < 0 || v < 0 || u >= w || v >= h || d[m] !== 65535 || (!livre[m] && d[n] > 1)) continue;
        d[m] = d[n] + 1;
        fila.push(m);
      }
    }
    if (q.rumos.size > 40) q.rumos.clear();
    q.rumos.set(alvo, d);
    return d;
  }
  /** Próximo ponto no caminho de (x, y) até (tx, ty) dentro de uma casa. */
  function rumo(id, x, y, tx, ty) {
    const q = comodo(id),
      d = distancias(q, tx, ty),
      i = Math.floor((x - q.x0) / MALHA),
      j = Math.floor((y - q.y0) / MALHA);
    let melhor = 65535,
      p = [tx, ty];
    for (let a = -2; a <= 2; a++)
      for (let b = -2; b <= 2; b++) {
        const u = i + a,
          v = j + b;
        if (u < 0 || v < 0 || u >= q.w || v >= q.h) continue;
        const k = d[v * q.w + u];
        if (k < melhor && k > 2 && !(Math.abs(a) + Math.abs(b) > 2)) {
          melhor = k;
          p = [q.x0 + (u + 0.5) * MALHA, q.y0 + (v + 0.5) * MALHA];
        }
      }
    return melhor === 65535 ? [tx, ty] : p;
  }

  // ------------------------------------------------------------ itens da mochila no chão
  const CASA = 100000; // números dos itens de dentro das casas: CASA + casa * 8 + n
  const chao = new Map(), // número -> { id, tipo, n, x, y, casa }
    pegos = new Set(); // itens do começo do jogo que alguém já levou
  let proximoItem = 5000; // itens largados durante o jogo
  // o que aparece por aí: [tipo, chance, quantidade máxima]
  const SORTE = [
    ['pano', 16, 3],
    ['sucata', 16, 3],
    ['fita', 11, 2],
    ['agua', 11, 2],
    ['comida', 11, 2],
    ['municao', 9, 8],
    ['tabua', 8, 2],
    ['curativo', 7, 1],
    ['alcool', 6, 1],
    ['polvora', 6, 2],
    ['mochila', 2, 1],
    ['kit', 1.5, 1],
    ['reparo', 1.5, 1],
    ['bastao', 1.5, 1],
    ['pistola', 0.8, 1],
  ];
  const TOTAL = SORTE.reduce((s, q) => s + q[1], 0);
  function sortear(r) {
    let k = r() * TOTAL;
    const [tipo, , max] = SORTE.find((q) => (k -= q[1]) <= 0) || SORTE[0];
    return [tipo, tipo === 'municao' ? 3 + Math.floor(r() * (max - 2)) : 1 + Math.floor(r() * max)];
  }
  function espalharItens() {
    const r = rng(5113),
      ruas = roads.filter((q) => q.w >= 6);
    for (let i = 0; i < 900; i++) {
      const rua = choice(ruas, r),
        k = Math.floor(r() * (rua.p.length - 1)),
        t = r(),
        [a, b] = [rua.p[k], rua.p[k + 1]],
        l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1,
        n = (r() < 0.5 ? -1 : 1) * (rua.w / 2 + 0.2 + r() * 0.8),
        x = a[0] + (b[0] - a[0]) * t - ((b[1] - a[1]) / l) * n,
        y = a[1] + (b[1] - a[1]) * t + ((b[0] - a[0]) / l) * n,
        [tipo, qtd] = sortear(r);
      if (!blocked(x, y) && !onWater(x, y)) chao.set(i, { id: i, tipo, n: qtd, x, y, casa: null });
    }
  }
  const linhaItem = (o, on) => [o.id, o.tipo, o.n, n2(o.x), n2(o.y), o.casa ?? -1, on];
  const n2 = (v) => Math.round(v * 100) / 100;
  /** Põe um item novo no chão (só quem manda no mundo). */
  function novoItem(tipo, n, x, y, casa = null) {
    mudar({ itens: [linhaItem({ id: proximoItem, tipo, n, x, y, casa }, 1)] });
  }

  // ------------------------------------------------------------ cargas
  function iniciar() {
    espalharItens();
    const r = rng(9041),
      tipos = Object.keys(NOMES),
      ruas = roads.filter((q) => q.w >= 6);
    for (let i = 0; i < 260; i++) {
      const rua = choice(ruas, r),
        k = Math.floor(r() * (rua.p.length - 1)),
        t = r(),
        [a, b] = [rua.p[k], rua.p[k + 1]],
        l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1,
        n = (r() < 0.5 ? -1 : 1) * (rua.w / 2 + 0.6);
      const x = a[0] + (b[0] - a[0]) * t - ((b[1] - a[1]) / l) * n,
        y = a[1] + (b[1] - a[1]) * t + ((b[0] - a[0]) / l) * n,
        tipo = r() < 0.4 ? 'mantimento' : choice(tipos, r);
      if (!blocked(x, y) && !onWater(x, y)) cargas.push(carga(cargas.length, tipo, x, y));
    }
    // carroças de catador encostadas pelo bairro (uma sempre perto do começo)
    const lugares = [];
    for (let i = 0; i < 70; i++) {
      const rua = choice(ruas, r),
        k = Math.floor(r() * (rua.p.length - 1));
      lugares.push([rua, k, r()]);
    }
    const inicio = ruas
      .map((q) => ({ q, d: nearest(q.p, tours[0].x, tours[0].y).d }))
      .sort((a, b) => a.d - b.d)[0].q;
    for (let k = 0; k < inicio.p.length - 1; k++)
      for (const t of [0.2, 0.5, 0.8]) lugares.unshift([inicio, k, t]);
    let postas = 0,
      nestaRua = 0;
    for (const [rua, k, t] of lugares) {
      if (rua === inicio && nestaRua >= 2) continue;
      const [a, b] = [rua.p[k], rua.p[k + 1]],
        l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (l < 4) continue;
      const dx = (b[0] - a[0]) / l,
        dy = (b[1] - a[1]) / l,
        n = rua.w / 2 - 1,
        x = a[0] + dx * l * t + dy * n,
        y = a[1] + dy * l * t - dx * n;
      if (
        nearby([x - 4, y - 4, x + 4, y + 4]).some(
          (o) =>
            (o.type === 'house' && nearest([...o.p, o.p[0]], x, y).d < 1.6) ||
            (o.type !== 'house' && Math.hypot(o.x - x, o.y - y) < 4),
        ) ||
        blocked(x, y) ||
        onWater(x, y)
      )
        continue;
      Veiculos.novo(prop('carroca', x, y, 7000 + postas++, dx, dy));
      if (rua === inicio) nestaRua++;
    }
    comeco = {
      veic: Veiculos.lista.map((c) => [c.x, c.y, c.dx, c.dy, c.quebrado]),
      itens: [...chao.values()].map((o) => ({ ...o })),
      cargas: cargas.map((o) => ({ ...o })),
    };
  }
  /** Volta o mapa ao começo: o convidado recebe do host só o que mudou. */
  let comeco = null;
  function zerar() {
    portas.clear();
    maos.clear();
    Veiculos.soltos.clear();
    Veiculos.lista.forEach((c, i) => {
      const [x, y, dx, dy, quebrado] = comeco.veic[i];
      Object.assign(c, {
        x,
        y,
        dx,
        dy,
        quebrado,
        v: 0,
        lat: 0,
        giro: 0,
        vida: 100,
        farol: false,
        freando: false,
      });
      Object.assign(c, {
        ocup: [null, null],
        reboque: null,
        puxadoPor: null,
        carga: [],
        alvo: null,
        mexido: false,
      });
      realocar(c);
    });
    chao.clear();
    pegos.clear();
    comodos.clear();
    for (const o of comeco.itens) chao.set(o.id, { ...o });
    proximoItem = 5000;
    if (indoors) room = comodo(indoors.id);
    cargas.splice(0, cargas.length, ...comeco.cargas.map((o) => ({ ...o })));
    Zumbis.reiniciar();
    meu = null;
  }
  const carga = (id, tipo, x, y) => ({ type: 'carga', id, tipo, x, y, dx: 1, dy: 0, depth: y, on: true });

  // ------------------------------------------------------------ quem está no mapa
  function lugar() {
    return meu || player;
  }
  function eu() {
    const p = lugar();
    return {
      id: meuId,
      eu: true,
      x: p.x,
      y: p.y,
      fx: face[0],
      fy: face[1],
      nome: window.__online?.nome || 'Você',
      casa: indoors ? indoors.id : null,
      carro: meu ? meu.i : null,
      corre: moving && correndo(),
      luz: light,
    };
  }
  const jogadores = () => [eu(), ...(window.onlineJogadores ? onlineJogadores() : [])];

  // ------------------------------------------------------------ pedidos e deltas
  function pedir(a) {
    if (papel === 'convidado') rede.acao(a);
    else executar(meuId, a);
  }
  function mudar(d) {
    aplicar(d);
    if (papel === 'host') rede.mundo(d);
  }
  const linhaPorta = (id, p) => [id, +p.aberta, +p.trancada, +p.quebrada, Math.round(p.vida), p.dono, +p.luz];
  const linhaVeic = (c) => [
    c.i,
    c.ocup[0],
    c.ocup[1],
    c.reboque,
    c.puxadoPor,
    +c.farol,
    +c.quebrado,
    c.carga,
  ];
  const mudarPorta = (id, novo, som) => {
    const e = entrada(houses[id]);
    mudar({
      portas: [linhaPorta(id, { ...porta(id), ...novo })],
      ...(som && e ? { sons: [[som, e.x, e.y]] } : {}),
    });
  };
  const falar = (q, texto) => {
    if (q === meuId) aviso(texto);
    else if (papel === 'host') rede.mundo({ aviso: texto }, q);
  };
  /** Mudança que só interessa a um jogador. */
  const soPara = (q, d) => {
    if (q === meuId) aplicar(d);
    else if (papel === 'host') rede.mundo(d, q);
  };
  const achar = (id) => jogadores().find((j) => j.id === id);
  const qtd = (n) => Number.isInteger(n) && n > 0 && n <= 99;

  /** Roda só em quem manda no mundo. "q" é o jogador que pediu. */
  function executar(q, a) {
    if (!a || typeof a !== 'object') return;
    const c = Number.isInteger(a.i) ? Veiculos.lista[a.i] : null;
    switch (a.k) {
      case 'porta': {
        if (!houses[a.id]) return;
        const p = porta(a.id);
        if (a.op === 'luz') mudarPorta(a.id, { luz: !p.luz }, 'interruptor');
        else if (a.op === 'consertar')
          mudarPorta(a.id, { quebrada: false, aberta: false, vida: 100 }, 'montar');
        else if (a.op === 'bater') {
          const e = entrada(houses[a.id]);
          if (e) mudar({ sons: [['pancada', e.x, e.y]], bateram: a.id });
          if (e) Zumbis.ruido(e.x, e.y, 9);
        } else if (p.quebrada) falar(q, 'Essa porta está arrebentada.');
        else if (a.op === 'abrir' && !p.trancada) mudarPorta(a.id, { aberta: true }, 'porta');
        else if (a.op === 'fechar') mudarPorta(a.id, { aberta: false }, 'porta');
        else if (a.op === 'trancar') mudarPorta(a.id, { aberta: false, trancada: true, dono: q }, 'tranca');
        else if (a.op === 'destrancar' && (a.dentro || p.dono === q))
          mudarPorta(a.id, { trancada: false }, 'tranca');
        else if (a.op === 'golpe') machucarPorta(a.id, 12);
        return;
      }
      case 'entrar': {
        if (!c || c.type !== 'car' || c.puxadoPor !== null || Veiculos.lista.some((v) => v.ocup.includes(q)))
          return;
        const vaga = c.ocup[0] === null ? 0 : c.ocup[1] === null ? 1 : -1;
        if (vaga < 0) return falar(q, 'O carro está cheio.');
        c.ocup[vaga] = q;
        return mudar({ veic: [linhaVeic(c)], sons: [['porta', c.x, c.y]] });
      }
      case 'sair': {
        const v = Veiculos.lista.find((o) => o.ocup.includes(q));
        if (!v) return;
        v.ocup = v.ocup.map((o) => (o === q ? null : o));
        return mudar({ veic: [linhaVeic(v)], sons: [['porta', v.x, v.y]] });
      }
      case 'farol':
        if (!c || c.ocup[0] !== q) return;
        c.farol = !c.farol;
        return mudar({ veic: [linhaVeic(c)], sons: [['interruptor', c.x, c.y]] });
      case 'engatar': {
        const t = Veiculos.lista[a.j];
        if (!c || !t || t === c || c.type !== 'car') return;
        if (c.reboque !== null || c.puxadoPor !== null || t.puxadoPor !== null || t.reboque !== null) return;
        if (t.ocup.some((o) => o !== null)) return falar(q, 'Tem gente dentro do outro carro.');
        c.reboque = t.i;
        t.puxadoPor = c.i;
        return mudar({ veic: [linhaVeic(c), linhaVeic(t)], sons: [['engate', c.x, c.y]] });
      }
      case 'soltar': {
        if (!c || c.reboque === null) return;
        const t = Veiculos.lista[c.reboque];
        c.reboque = null;
        t.puxadoPor = null;
        t.v = t.lat = t.giro = 0;
        return mudar({ veic: [linhaVeic(c), linhaVeic(t)], sons: [['engate', c.x, c.y]] });
      }
      case 'pegar': {
        const o = cargas[a.id];
        if (!o || !o.on || maos.has(q)) return;
        return mudar({
          cargas: [[o.id, o.tipo, o.x, o.y, 0]],
          maos: [[q, o.tipo]],
          sons: [['pegar', o.x, o.y]],
        });
      }
      case 'largar': {
        const t = maos.get(q);
        if (!t || !Number.isFinite(a.x) || !Number.isFinite(a.y)) return;
        let id = cargas.findIndex((o) => !o.on);
        if (id < 0) id = cargas.length;
        return mudar({ cargas: [[id, t, a.x, a.y, 1]], maos: [[q, null]], sons: [['pegar', a.x, a.y]] });
      }
      case 'por': {
        const t = maos.get(q);
        if (!c || !t) return;
        if (c.carga.length >= Veiculos.cabe(c)) return falar(q, 'Não cabe mais nada aí.');
        c.carga = [...c.carga, t];
        return mudar({ veic: [linhaVeic(c)], maos: [[q, null]], sons: [['pegar', c.x, c.y]] });
      }
      case 'tirar': {
        if (!c || !c.carga.length || maos.has(q)) return;
        const t = c.carga[c.carga.length - 1];
        c.carga = c.carga.slice(0, -1);
        return mudar({ veic: [linhaVeic(c)], maos: [[q, t]], sons: [['pegar', c.x, c.y]] });
      }
      case 'consumir': {
        const t = maos.get(q);
        if (t !== 'mantimento' && t !== 'agua') return;
        mudar({ maos: [[q, null]] });
        const d = { cura: t === 'mantimento' ? 40 : 20 };
        if (q === meuId) aplicar(d);
        else rede.mundo(d, q);
        return;
      }
      case 'golpe': {
        const z = infected[a.i];
        if (z && z.estado !== 'morto' && [a.d, a.fx, a.fy].every(Number.isFinite))
          Zumbis.ferir(z, Math.max(0, Math.min(400, a.d)), a.fx, a.fy, q);
        return;
      }
      case 'ferir': {
        // um jogador acertou outro
        const de = achar(q),
          para = achar(a.para);
        if (!de || !para || para.id === q || !num(a.d) || a.d <= 0 || de.casa !== para.casa) return;
        if (Math.hypot(de.x - para.x, de.y - para.y) > 32) return;
        // a lataria segura parte do tiro
        const dano = Math.min(40, a.d) * (para.carro === null ? 1 : 0.4);
        soPara(para.id, { dano: [dano, de.x, de.y], por: q });
        return mudar({ acerto: para.id });
      }
      case 'caiu': {
        const de = achar(a.por),
          quemCaiu = achar(q);
        if (de && quemCaiu) mudar({ aviso: `${de.nome || 'Host'} derrubou ${quemCaiu.nome || 'o host'}.` });
        return;
      }
      case 'ruido':
        if ([a.x, a.y, a.r].every(Number.isFinite)) Zumbis.ruido(a.x, a.y, Math.min(40, a.r));
        return;
      case 'tiro':
        if (![a.x, a.y, a.tx, a.ty].every(Number.isFinite)) return;
        Zumbis.ruido(a.x, a.y, 32);
        return mudar({ tiro: [a.x, a.y, a.tx, a.ty, q] });
      case 'catar': {
        // de novo o id: o pedido pode chegar antes de eu abrir essa casa
        if (Number.isInteger(a.id) && a.id >= CASA) {
          const casa = Math.floor((a.id - CASA) / 8);
          if (houses[casa] && entrada(houses[casa])) comodo(casa);
        }
        const o = chao.get(a.id);
        if (!o) return;
        mudar({ itens: [linhaItem(o, 0)] });
        return soPara(q, { ganhou: [o.tipo, o.n] });
      }
      case 'soltarItem':
        if (!Mochila.existe(a.tipo) || !qtd(a.n) || !num(a.x) || !num(a.y)) return;
        return novoItem(a.tipo, a.n, a.x, a.y, houses[a.casa] ? a.casa : null);
      case 'doar': {
        if (!Mochila.existe(a.tipo) || !qtd(a.n)) return;
        const de = achar(q),
          para = achar(a.para);
        if (!para || (de && Math.hypot(de.x - para.x, de.y - para.y) > 10)) {
          falar(q, 'Ele saiu de perto. O item voltou para você.');
          return soPara(q, { ganhou: [a.tipo, a.n] });
        }
        soPara(para.id, { ganhou: [a.tipo, a.n], de: de?.nome || 'Um amigo' });
        return falar(q, `Você deu ${Mochila.ITENS[a.tipo].nome.toLowerCase()} para ${para.nome}.`);
      }
      case 'reparar':
        if (!c || c.type !== 'car') return;
        return mudar({ reparo: c.i, sons: [['montar', c.x, c.y]] });
      case 'buzina':
        if (!c || !c.ocup.includes(q)) return;
        Zumbis.ruido(c.x, c.y, 30);
        return mudar({ sons: [['buzina', c.x, c.y]] });
      default:
    }
  }

  /** Pancada na porta (zumbi ou jogador). Devolve true se ela cedeu. */
  function machucarPorta(id, dano) {
    const p = porta(id);
    if (p.quebrada || p.aberta) return true;
    const vida = p.vida - dano * (p.trancada ? 1 : 2.2);
    if (vida > 0) mudarPorta(id, { vida }, 'pancada');
    else mudarPorta(id, { vida: 0, quebrada: true, aberta: true, trancada: false }, 'batida');
    return vida <= 0;
  }

  const num = (v) => typeof v === 'number' && Number.isFinite(v);
  const quem = (v) => (num(v) ? v : null);
  /** Aplica uma mudança (minha ou recebida do host). */
  function aplicar(d) {
    if (!d || typeof d !== 'object') return;
    for (const l of Array.isArray(d.portas) ? d.portas : [])
      if (Array.isArray(l) && houses[l[0]])
        portas.set(l[0], {
          aberta: !!l[1],
          trancada: !!l[2],
          quebrada: !!l[3],
          vida: num(l[4]) ? l[4] : 100,
          dono: quem(l[5]) ?? 0,
          luz: !!l[6],
        });
    for (const l of Array.isArray(d.veic) ? d.veic : []) {
      const c = Array.isArray(l) && Veiculos.lista[l[0]];
      if (!c) continue;
      c.ocup = [quem(l[1]), quem(l[2])];
      c.reboque = Veiculos.lista[l[3]] ? l[3] : null;
      c.puxadoPor = Veiculos.lista[l[4]] ? l[4] : null;
      c.farol = !!l[5];
      c.quebrado = !!l[6];
      c.carga = (Array.isArray(l[7]) ? l[7] : []).filter((t) => Object.hasOwn(NOMES, t)).slice(0, 12);
      c.mexido = true;
    }
    if (Array.isArray(d.mov)) Veiculos.receberMov(d.mov);
    for (const l of Array.isArray(d.cargas) ? d.cargas : [])
      if (
        Array.isArray(l) &&
        Number.isInteger(l[0]) &&
        l[0] >= 0 &&
        l[0] <= cargas.length &&
        l[0] < 4000 &&
        Object.hasOwn(NOMES, l[1]) &&
        num(l[2]) &&
        num(l[3])
      ) {
        cargas[l[0]] = carga(l[0], l[1], l[2], l[3]);
        cargas[l[0]].on = !!l[4];
        cargas[l[0]].mexida = true;
      }
    for (const l of Array.isArray(d.itens) ? d.itens : []) {
      if (!Array.isArray(l) || !Number.isInteger(l[0]) || !Mochila.existe(l[1])) continue;
      if (!l[6]) {
        pegos.add(l[0]);
        chao.delete(l[0]);
      } else if (qtd(l[2]) && num(l[3]) && num(l[4]) && chao.size < 6000) {
        chao.set(l[0], {
          id: l[0],
          tipo: l[1],
          n: l[2],
          x: l[3],
          y: l[4],
          casa: houses[l[5]] ? l[5] : null,
        });
        if (l[0] < CASA) proximoItem = Math.max(proximoItem, l[0] + 1);
      }
    }
    if (Array.isArray(d.ganhou)) Mochila.receber(d.ganhou[0], d.ganhou[1], d.de && String(d.de).slice(0, 16));
    if (Array.isArray(d.tiro) && d.tiro.slice(0, 4).every(num) && d.tiro[4] !== meuId) riscar(d.tiro);
    if (d.reparo !== undefined && Veiculos.lista[d.reparo]) {
      const c = Veiculos.lista[d.reparo];
      c.quebrado = false;
      c.vida = 100;
      c.mexido = true;
    }
    for (const l of Array.isArray(d.maos) ? d.maos : [])
      if (Array.isArray(l) && num(l[0])) {
        if (Object.hasOwn(NOMES, l[1])) maos.set(l[0], l[1]);
        else maos.delete(l[0]);
      }
    if (num(d.hora) && Math.abs(d.hora - hora) > 0.05) hora = ((d.hora % 24) + 24) % 24;
    if (Array.isArray(d.zs)) Zumbis.receber(d.zs);
    for (const l of Array.isArray(d.sons) ? d.sons : [])
      if (Array.isArray(l) && num(l[1]) && num(l[2])) Som.tocar(String(l[0]), l[1], l[2]);
    if (d.bateram !== undefined && indoors && indoors.id === d.bateram) aviso('Estão batendo na porta!');
    if (typeof d.aviso === 'string') aviso(d.aviso.slice(0, 120));
    if (num(d.cura)) {
      health = Math.min(100, health + Math.max(0, Math.min(100, d.cura)));
      Som.tocar('curar');
      aviso('Você se sente melhor.');
    }
    if (d.dano && num(d.dano[0]) && (!num(d.por) || time > protegidoAte)) {
      if (num(d.por)) agressor = { id: d.por, t: time };
      Zumbis.apanhar(d.dano[0], quem(d.dano[1]), quem(d.dano[2]));
    }
    if (num(d.acerto) && d.acerto !== meuId) window.onlineFerido?.(d.acerto);
    conferirCarro();
  }

  /** Entrei ou saí de um carro? Ajusta o boneco. */
  function conferirCarro() {
    const agora = Veiculos.lista.find((c) => c.ocup.includes(meuId)) || null;
    if (agora === meu) return;
    const antes = meu;
    meu = agora;
    if (agora) {
      moving = false;
      if (agora.ocup[0] === meuId) {
        if (agora.quebrado) aviso('O motor não pega. Só dá para levar no guincho.');
        else if (agora.vida <= 0) aviso('O motor já era. Só no guincho.');
        else {
          Som.tocar('partida');
          aviso(
            Toque.dica(
              'W acelera, S freia, ESPAÇO freio de mão.',
              'Volante na esquerda, pedais na direita. P é o freio de mão.',
            ),
          );
        }
      }
    } else if (antes) {
      if (antes.ocup[0] === null) Veiculos.soltos.add(antes); // segue rolando até parar
      // desce ao lado do carro, no primeiro lugar livre
      const { a, l } = antes.m;
      let p = null;
      for (const [u, v] of [
        [0.2, -l - 0.6],
        [0.2, l + 0.6],
        [-a - 0.8, 0],
        [a + 0.8, 0],
        [-a - 0.8, l],
        [a + 0.8, -l],
        [0, l + 1.7],
        [0, -l - 1.7],
      ]) {
        const [x, y] = Veiculos.noMundo(antes, u, v);
        if (!blocked(x, y) && !onWater(x, y)) {
          p = [x, y];
          break;
        }
      }
      [player.x, player.y] = p || [antes.x, antes.y];
    }
  }

  // ------------------------------------------------------------ ações na tela
  function pertoDeVeiculo(x, y, alcance, filtro = () => true) {
    let melhor = alcance,
      achado = null;
    for (const o of nearby([x - 5, y - 5, x + 5, y + 5]))
      if ((o.type === 'car' || o.type === 'carroca') && filtro(o)) {
        const d = Veiculos.distancia(o, x, y);
        if (d < melhor) {
          melhor = d;
          achado = o;
        }
      }
    return achado;
  }
  /** Veículo que dá para engatar atrás do carro c. */
  function paraEngatar(c) {
    const [x, y] = Veiculos.engateDe(c);
    let melhor = 3.2,
      achado = null;
    for (const o of nearby([x - 7, y - 7, x + 7, y + 7]))
      if (
        (o.type === 'car' || o.type === 'carroca') &&
        o !== c &&
        o.puxadoPor === null &&
        o.reboque === null &&
        o.ocup.every((q) => q === null)
      ) {
        const d = Veiculos.distancia(o, x, y);
        if (d < melhor) {
          melhor = d;
          achado = o;
        }
      }
    return achado;
  }
  const nomeV = (c) => (c.type === 'carroca' ? 'a carroça' : 'o carro');

  function acoes() {
    const l = [],
      por = (tecla, texto, fn) => l.some((a) => a.tecla === tecla) || l.push({ tecla, texto, fn });
    if (meu) {
      por('E', 'Descer do carro', () => pedir({ k: 'sair' }));
      if (meu.ocup[0] === meuId) {
        if (meu.reboque !== null)
          por('G', 'Soltar ' + nomeV(Veiculos.lista[meu.reboque]), () => pedir({ k: 'soltar', i: meu.i }));
        else {
          const t = paraEngatar(meu);
          if (t && Math.abs(meu.v) < 2)
            por('G', (t.type === 'carroca' ? 'Engatar ' : 'Guinchar ') + nomeV(t), () =>
              pedir({ k: 'engatar', i: meu.i, j: t.i }),
            );
        }
        por('L', meu.farol ? 'Apagar farol' : 'Acender farol', () => pedir({ k: 'farol', i: meu.i }));
      }
      por('C', Cabine.ativa() ? 'Ver de fora' : 'Ver de dentro', Cabine.trocar);
      por('H', 'Buzinar', () => pedir({ k: 'buzina', i: meu.i }));
      return l;
    }
    const mao = maos.get(meuId);
    if (indoors) {
      const id = indoors.id,
        p = porta(id);
      const e = entrada(indoors);
      if (Math.hypot(player.x - e.dx, player.y - e.dy) < 1.5) {
        if (!p.trancada) por('E', 'Sair pela porta', sairDaCasa);
        if (!p.quebrada) {
          if (!p.trancada)
            por('C', p.aberta ? 'Fechar a porta' : 'Abrir a porta', () =>
              pedir({ k: 'porta', id, op: porta(id).aberta ? 'fechar' : 'abrir' }),
            );
          por('X', p.trancada ? 'Destrancar' : 'Trancar', () =>
            pedir({ k: 'porta', id, op: porta(id).trancada ? 'destrancar' : 'trancar', dentro: 1 }),
          );
        }
      }
      por('L', p.luz ? 'Apagar a luz' : 'Acender a luz', () => pedir({ k: 'porta', id, op: 'luz' }));
      acaoDeItem(por);
    } else {
      const { x, y } = player,
        carro = pertoDeVeiculo(
          x,
          y,
          1.3,
          (o) => o.type === 'car' && o.puxadoPor === null && o.ocup.includes(null),
        ),
        casa = portaPerto(x, y);
      if (
        carro &&
        !(casa && Math.hypot(entrada(casa).px - x, entrada(casa).py - y) < Veiculos.distancia(carro, x, y))
      )
        por('E', carro.ocup[0] === null ? 'Dirigir' : 'Ir de carona', () =>
          pedir({ k: 'entrar', i: carro.i }),
        );
      if (casa) {
        const p = porta(casa.id),
          id = casa.id;
        if (p.trancada) {
          por('E', 'Bater na porta (trancada)', () => pedir({ k: 'porta', id, op: 'bater' }));
          if (p.dono === meuId) por('X', 'Destrancar', () => pedir({ k: 'porta', id, op: 'destrancar' }));
        } else {
          por('E', 'Entrar na casa', () => entrarNaCasa(casa));
          if (!p.quebrada) {
            por('C', p.aberta ? 'Fechar a porta' : 'Abrir a porta', () =>
              pedir({ k: 'porta', id, op: porta(id).aberta ? 'fechar' : 'abrir' }),
            );
            por('X', 'Trancar', () => pedir({ k: 'porta', id, op: 'trancar' }));
          }
        }
      }
      const v = pertoDeVeiculo(x, y, 1.5);
      if (mao) {
        const cabe = v && v.carga.length < Veiculos.cabe(v);
        if (cabe) por('Q', 'Pôr n' + nomeV(v), () => pedir({ k: 'por', i: v.i }));
        else por('Q', 'Largar ' + NOMES[mao].nome, () => pedir({ k: 'largar', ...aFrente(0.7) }));
      } else {
        acaoDeItem(por);
        const c = cargaPerto(x, y);
        if (c) por('Q', 'Pegar ' + NOMES[c.tipo].nome, () => pedir({ k: 'pegar', id: c.id }));
        else if (v && v.carga.length)
          por('Q', 'Tirar carga d' + nomeV(v), () => pedir({ k: 'tirar', i: v.i }));
      }
      const preso = pertoDeVeiculo(x, y, 1.5, (o) => o.reboque !== null || o.puxadoPor !== null);
      if (preso) por('G', 'Desengatar', () => pedir({ k: 'soltar', i: preso.puxadoPor ?? preso.i }));
    }
    if (mao === 'mantimento' || mao === 'agua')
      por('Z', mao === 'agua' ? 'Beber' : 'Comer', () => pedir({ k: 'consumir' }));
    return l;
  }
  function acaoDeItem(por) {
    const o = itemPerto(player.x, player.y);
    if (!o) return;
    const nome = Mochila.ITENS[o.tipo].nome + (o.n > 1 ? ' ×' + o.n : '');
    por('Q', 'Pegar ' + nome, () => {
      if (Mochila.cabem(o.tipo) < o.n) aviso('A mochila está cheia. Abra a mochila para liberar espaço.');
      else pedir({ k: 'catar', id: o.id });
    });
  }
  function itemPerto(x, y) {
    const casa = indoors ? indoors.id : null;
    let melhor = 1.5,
      achado = null;
    for (const o of chao.values()) {
      if (o.casa !== casa || Math.abs(o.x - x) > 1.6 || Math.abs(o.y - y) > 1.6) continue;
      const d = Math.hypot(o.x - x, o.y - y);
      if (d < melhor) {
        melhor = d;
        achado = o;
      }
    }
    return achado;
  }
  /** Ponto livre logo à frente, para largar coisas. */
  function aFrente(d) {
    const x = player.x + face[0] * d,
      y = player.y + face[1] * d,
      casa = indoors ? indoors.id : null,
      ruim = indoors ? roomBlocked(x, y) : blocked(x, y) || onWater(x, y);
    return ruim ? { x: player.x, y: player.y, casa } : { x, y, casa };
  }
  function cargaPerto(x, y) {
    let melhor = 1.4,
      achada = null;
    for (const o of cargas) {
      if (!o.on || Math.abs(o.x - x) > 2 || Math.abs(o.y - y) > 2) continue;
      const d = Math.hypot(o.x - x, o.y - y);
      if (d < melhor) {
        melhor = d;
        achada = o;
      }
    }
    return achada;
  }
  function usar(tecla) {
    const a = acoes().find((q) => q.tecla.toLowerCase() === tecla);
    if (a) {
      a.fn();
      updateUI();
    }
    return !!a;
  }

  function entrarNaCasa(casa) {
    const e = entrada(casa);
    room = comodo(casa.id);
    indoors = casa;
    player.x = e.dx;
    player.y = e.dy;
    face = [-e.nx, -e.ny];
    Som.tocar('porta');
    started = true;
  }
  function sairDaCasa() {
    const e = entrada(indoors);
    player.x = e.px;
    player.y = e.py;
    face = [e.nx, e.ny];
    indoors = room = null;
    Som.tocar('porta');
  }

  // ------------------------------------------------------------ avisos
  const caixa = document.getElementById('aviso');
  function aviso(texto) {
    if (caixa) caixa.textContent = texto;
    avisoT = 4;
  }

  // ------------------------------------------------------------ passo do mundo
  function atualizar(dt) {
    hora = (hora + dt * HORAS_POR_SEG) % 24;
    if (avisoT > 0 && (avisoT -= dt) <= 0 && caixa) caixa.textContent = '';
    if (!rede) return;
    if ((movT += dt) > 1 / 15) {
      movT = 0;
      const l = Veiculos.paraEnviar();
      if (l.length) rede.mov(l);
    }
    if (papel !== 'host') return;
    if ((zT += dt) > 0.12) {
      zT = 0;
      const zs = Zumbis.paraEnviar();
      if (zs.length) rede.mundo({ zs });
    }
    if ((horaT += dt) > 4) {
      horaT = 0;
      rede.mundo({ hora });
    }
  }

  /** Tudo que já mudou, para quem acabou de entrar. */
  function estado() {
    const mexidos = Veiculos.lista.filter((c) => c.mexido);
    return {
      hora,
      portas: [...portas].map(([id, p]) => linhaPorta(id, p)),
      veic: mexidos.map(linhaVeic),
      mov: mexidos.map((c) => [c.i, c.x, c.y, c.dx, c.dy, 0, 0, c.vida, 0]),
      cargas: cargas.filter((o) => o.mexida).map((o) => [o.id, o.tipo, o.x, o.y, +o.on]),
      maos: [...maos],
      itens: [
        ...[...pegos].map((id) => [id, 'pano', 1, 0, 0, -1, 0]),
        ...[...chao.values()].filter((o) => o.id >= 5000 && o.id < CASA).map((o) => linhaItem(o, 1)),
      ],
      zs: Zumbis.paraEnviar(true),
    };
  }
  /** Um jogador saiu: libera o banco do carro e o que ele carregava. */
  function saiu(id) {
    if (papel === 'convidado') return;
    const l = Veiculos.lista.filter((c) => c.ocup.includes(id));
    for (const c of l) c.ocup = c.ocup.map((o) => (o === id ? null : o));
    if (l.length || maos.has(id)) mudar({ veic: l.map(linhaVeic), maos: [[id, null]] });
  }
  /** Liga (ou desliga, sem argumentos) a parte online. */
  function conectar(novoPapel = 'offline', id = 1, novaRede = null) {
    if (papel === 'offline' && novoPapel !== 'offline') {
      if (meu) executar(meuId, { k: 'sair' });
      if (maos.has(meuId)) executar(meuId, { k: 'largar', x: lugar().x, y: lugar().y });
    }
    const antes = meuId;
    papel = novoPapel;
    meuId = id;
    rede = novaRede;
    if (novoPapel === 'convidado') zerar();
    if (novoPapel === 'offline') {
      // caiu: o mundo continua do jeito que está, só comigo
      const mao = maos.get(antes);
      maos.clear();
      if (mao) maos.set(id, mao);
      for (const c of Veiculos.lista) c.ocup = c.ocup.map((o) => (o === antes ? id : null));
      for (const p of portas.values()) if (p.dono === antes) p.dono = id;
    }
    conferirCarro();
  }
  function mudarPapel(p) {
    papel = p;
  }

  /** Golpe num zumbi: vale na hora para quem manda; o convidado pede. */
  function golpear(z, dano, fx, fy) {
    if (papel === 'convidado') {
      z.hurtT = 0.32;
      rede.acao({ k: 'golpe', i: z.n, d: dano, fx, fy });
    } else Zumbis.ferir(z, dano, fx, fy, meuId);
  }
  // ------------------------------------------------------------ um jogador contra o outro
  const DANO_EM_GENTE = 0.7; // as armas são medidas para infectados; em gente doem menos
  let agressor = null, // o último jogador que me acertou
    protegidoAte = 0; // quem acabou de voltar não leva golpe de jogador
  function ferirJogador(id, dano) {
    pedir({ k: 'ferir', para: id, d: dano * DANO_EM_GENTE });
  }
  /** Caí: devolve o nome de quem me derrubou (ou null, se foram os infectados) e avisa todos. */
  function derrotado() {
    protegidoAte = time + 5;
    const por = agressor && time - agressor.t < 0.5 ? achar(agressor.id) : null;
    agressor = null;
    if (!por) return null;
    pedir({ k: 'caiu', por: por.id });
    return por.nome || 'O outro jogador';
  }
  /** Avisa o host de um barulho feito aqui. */
  function barulho(x, y, r) {
    if (papel === 'convidado') rede.acao({ k: 'ruido', x, y, r });
  }
  function machucar(j, dano, z) {
    if (j.eu) Zumbis.apanhar(dano, z.x, z.y);
    else if (papel === 'host') rede.mundo({ dano: [dano, z.x, z.y] }, j.id);
  }

  // riscos dos tiros, desenhados por um instante
  const riscos = [];
  function riscar([x, y, tx, ty]) {
    riscos.push({ x, y, tx, ty, t: time });
    if (riscos.length > 20) riscos.shift();
    Luz.clarao(x, y);
    Som.tocar('tiro', x, y);
  }

  return {
    iniciar,
    porta,
    entrada,
    portaPerto,
    comodo,
    rumo,
    chao,
    itemPerto,
    aFrente,
    novoItem,
    sortear,
    riscos,
    riscar,
    carroPerto: (x, y, d) => pertoDeVeiculo(x, y, d, (o) => o.type === 'car'),
    cargas,
    maos,
    jogadores,
    lugar,
    pedir,
    executar,
    aplicar,
    machucarPorta,
    acoes,
    usar,
    aviso,
    atualizar,
    estado,
    saiu,
    conectar,
    mudarPapel,
    golpear,
    ferirJogador,
    derrotado,
    casaInteira,
    barulho,
    machucar,
    carro: () => meu,
    get meuId() {
      return meuId;
    },
    get papel() {
      return papel;
    },
    get hora() {
      return hora;
    },
    set hora(v) {
      hora = v;
    },
  };
})();

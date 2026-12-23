// O que muda no mapa e precisa ser igual para todos: portas, luzes das casas,
// quem está em cada carro, engates, cargas e a hora do dia.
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
      fr = frontage(o),
      cand = [];
    o.p.forEach((a, i) => {
      const b = o.p[(i + 1) % o.p.length],
        len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len < 1.3) return;
      const ux = (b[0] - a[0]) / len,
        uy = (b[1] - a[1]) / len;
      for (const t of [0.5, 0.25, 0.75]) {
        const x = a[0] + ux * len * t,
          y = a[1] + uy * len * t;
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
          nota: (fr.has(i) ? 0 : 50) - Math.min(len, 8) + (t === 0.5 ? 0 : 1),
        });
      }
    });
    cand.sort((a, b) => a.nota - b.nota);
    const livre = (c) =>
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
  function comodo(id) {
    if (!comodos.has(id)) comodos.set(id, roomFor(houses[id]));
    return comodos.get(id);
  }

  // ------------------------------------------------------------ cargas
  function iniciar() {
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
      Veiculos.novo(prop('carroca', x, y, 7000 + postas++, dx, dy), r);
      if (rua === inicio) nestaRua++;
    }
    comeco = {
      veic: Veiculos.lista.map((c) => [c.x, c.y, c.dx, c.dy, c.quebrado]),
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
    cargas.splice(0, cargas.length, ...comeco.cargas.map((o) => ({ ...o })));
    Zumbis.reiniciar();
    meu = null;
  }
  const carga = (id, tipo, x, y) => ({ type: 'carga', id, tipo, x, y, dx: 1, dy: 0, depth: y, on: true });

  // ------------------------------------------------------------ quem está no mapa
  function lugar() {
    return meu || (indoors ? outside : player);
  }
  function eu() {
    const p = lugar();
    return {
      id: meuId,
      eu: true,
      x: p.x,
      y: p.y,
      casa: indoors ? indoors.id : null,
      ix: player.x,
      iy: player.y,
      carro: meu ? meu.i : null,
      corre: moving && keys.has('shift'),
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

  /** Roda só em quem manda no mundo. "q" é o jogador que pediu. */
  function executar(q, a) {
    if (!a || typeof a !== 'object') return;
    const c = Number.isInteger(a.i) ? Veiculos.lista[a.i] : null;
    switch (a.k) {
      case 'porta': {
        if (!houses[a.id]) return;
        const p = porta(a.id);
        if (a.op === 'luz') mudarPorta(a.id, { luz: !p.luz }, 'interruptor');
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
      case 'ruido':
        if ([a.x, a.y, a.r].every(Number.isFinite)) Zumbis.ruido(a.x, a.y, Math.min(40, a.r));
        return;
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
      c.carga = (Array.isArray(l[7]) ? l[7] : []).filter((t) => Object.hasOwn(NOMES, t)).slice(0, 8);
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
    if (d.dano && num(d.dano[0])) Zumbis.apanhar(d.dano[0], quem(d.dano[1]), quem(d.dano[2]));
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
          aviso('W acelera, S freia, ESPAÇO freio de mão.');
        }
      }
    } else if (antes) {
      if (antes.ocup[0] === null) Veiculos.soltos.add(antes); // segue rolando até parar
      // desce ao lado do carro, no primeiro lugar livre
      let p = null;
      for (const [u, v] of [
        [0.2, -1.55],
        [0.2, 1.55],
        [-3, 0],
        [3, 0],
        [-3, 1.6],
        [3, -1.6],
        [0, 2.6],
        [0, -2.6],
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
      por('H', 'Buzinar', () => pedir({ k: 'buzina', i: meu.i }));
      return l;
    }
    const mao = maos.get(meuId);
    if (indoors) {
      const id = indoors.id,
        p = porta(id);
      if (player.y > room.h - 1.7 && Math.abs(player.x - room.w * 0.35) < 1.8) {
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
  function aFrente(d) {
    const [fx, fy] = paraMundo(...face),
      x = player.x + fx * d,
      y = player.y + fy * d;
    return blocked(x, y) || onWater(x, y) ? { x: player.x, y: player.y } : { x, y };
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
    outside = { x: e.px, y: e.py };
    indoors = casa;
    room = comodo(casa.id);
    player.x = room.w * 0.35;
    player.y = room.h - 0.55;
    Som.tocar('porta');
    started = true;
  }
  function sairDaCasa() {
    Object.assign(player, { x: outside.x, y: outside.y });
    indoors = outside = null;
    cx = player.x;
    cy = player.y;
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
  /** Avisa o host de um barulho feito aqui. */
  function barulho(x, y, r) {
    if (papel === 'convidado') rede.acao({ k: 'ruido', x, y, r });
  }
  function machucar(j, dano, z) {
    if (j.eu) Zumbis.apanhar(dano, z.x, z.y);
    else if (papel === 'host') rede.mundo({ dano: [dano, z.x, z.y] }, j.id);
  }

  return {
    iniciar,
    porta,
    entrada,
    portaPerto,
    comodo,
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

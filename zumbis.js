// Zumbis: tipos, inteligência artificial, animações e sprites próprios.
// Carregado antes do jogo.js; usa as funções e o estado dele (player, blocked,
// face, health...) só no momento em que é chamado.
// Unidades: metros e segundos, como no jogo.js.
const Zumbis = (() => {
  'use strict';

  // ------------------------------------------------------------ tipos
  const TIPOS = {
    comum: {
      vida: 60,
      andar: 0.55,
      correr: 1.05,
      dano: 8,
      alcance: 0.95,
      recarga: 1.25,
      visao: 11,
      audicao: 1,
      modelos: [0, 1, 3, 4, 6, 7, 8, 14, 15],
    },
    corredor: {
      vida: 40,
      andar: 0.8,
      correr: 4.2,
      dano: 6,
      alcance: 0.9,
      recarga: 0.8,
      visao: 14,
      audicao: 1.3,
      modelos: [5, 9, 11, 16],
    },
    resistente: {
      vida: 180,
      andar: 0.4,
      correr: 0.85,
      dano: 15,
      alcance: 1.05,
      recarga: 1.8,
      visao: 9,
      audicao: 0.8,
      modelos: [2, 10, 12, 13],
    },
  };
  const ATIVO = 70; // metros: só zumbis perto do jogador pensam
  const PERCEPCAO = 0.2; // segundos entre checagens de visão
  const ruidos = [];
  let socoT = 0,
    socoDura = 0.28,
    socoRec = 0,
    acertoT = 0,
    passos = 0;

  function criar(x, y, dx, dy, id) {
    const r = rng(id ^ 0x5bd1e995);
    const roll = r();
    const tipo = roll < 0.7 ? 'comum' : roll < 0.85 ? 'corredor' : 'resistente';
    const z = {
      type: 'zombie',
      tipo,
      id,
      x,
      y,
      ox: x,
      oy: y,
      dx,
      dy,
      fx: dx,
      fy: dy,
      manca: r() < 0.5 ? 1 : -1,
      bracoCaido: r() < 0.3,
      queda: r() < 0.5 ? 1 : -1,
    };
    reiniciarUm(z, r);
    return z;
  }

  function reiniciarUm(z, r = Math.random) {
    Object.assign(z, {
      x: z.ox,
      y: z.oy,
      vida: TIPOS[z.tipo].vida,
      estado: r() < 0.45 ? 'parado' : 'patrulha',
      timer: 1 + r() * 4,
      alvo: null,
      ultimo: null,
      perdido: 0,
      visto: false,
      percep: r() * PERCEPCAO,
      atkT: 0,
      golpeou: false,
      recarga: 0,
      hurtT: 0,
      deadT: 0,
      ph: r() * 6,
      mark: null,
      markT: 0,
      moving: false,
      speed: 0,
      travado: 0,
      casa: null, // id da casa em que entrou
      cerco: 0, // há quanto tempo cerca uma porta
      alvoId: null,
      rede: null,
    });
  }

  function reiniciar() {
    for (const z of infected) reiniciarUm(z);
    ruidos.length = 0;
  }

  /** Emite um ruído: zumbis dentro do raio (ajustado pela audição) vão investigar. */
  function ruido(x, y, raio) {
    ruidos.push({ x, y, raio });
  }

  // ------------------------------------------------------------ percepção
  const casaEm = (x, y) =>
    nearby([x - 0.3, y - 0.3, x + 0.3, y + 0.3]).some((o) => o.type === 'house' && inside(o.p, x, y));

  // Os jogadores deste quadro (só você no offline; todos no online).
  let gente = [];
  /** Quem este zumbi persegue: o jogador mais perto (com preferência por quem ele já seguia). */
  function alvoDe(z) {
    let melhor = Infinity,
      j = null;
    for (const p of gente) {
      const d = Math.hypot(p.x - z.x, p.y - z.y) - (p.id === z.alvoId ? 2 : 0) + (p.casa !== null ? 6 : 0);
      if (d < melhor) {
        melhor = d;
        j = p;
      }
    }
    return j;
  }

  function podeVer(z, d, j = Mundo.jogadores()[0]) {
    if (j.casa !== null || !started) return false;
    const T = TIPOS[z.tipo],
      noite = Luz.escuro(); // no escuro enxergam menos, mas a luz chama atenção
    const alcance = T.visao * (1 - noite * 0.35) * (j.luz || (j.carro !== null && noite > 0.4) ? 1.6 : 1);
    if (d > alcance) return false;
    if (d > 2.2) {
      const ax = (j.x - z.x) / d,
        ay = (j.y - z.y) / d;
      if (ax * z.fx + ay * z.fy < 0.42) return false; // fora do cone de visão (~130°)
    }
    const passos = Math.ceil(d / 0.6);
    for (let i = 1; i < passos; i++) {
      const t = i / passos;
      if (casaEm(z.x + (j.x - z.x) * t, z.y + (j.y - z.y) * t)) return false;
    }
    return true;
  }

  function marcar(z, m) {
    z.mark = m;
    z.markT = 1.2;
  }

  // ------------------------------------------------------------ movimento
  function livre(x, y) {
    return (
      !blocked(x, y) &&
      !onWater(x, y) &&
      x > bounds[0] + 3 &&
      x < bounds[2] - 3 &&
      y > bounds[1] + 3 &&
      y < bounds[3] - 3
    );
  }

  function mover(z, tx, ty, vel, dt) {
    const dx = tx - z.x,
      dy = ty - z.y,
      d = Math.hypot(dx, dy);
    if (d < 0.05) {
      z.moving = false;
      return true;
    }
    const passo = Math.min(d, vel * dt);
    const base = Math.atan2(dy, dx);
    for (const off of [0, 0.6, -0.6, 1.2, -1.2, 1.9, -1.9]) {
      const a = base + off * z.manca;
      const nx = z.x + Math.cos(a) * passo,
        ny = z.y + Math.sin(a) * passo;
      if (livre(nx, ny)) {
        z.x = nx;
        z.y = ny;
        z.fx = Math.cos(a);
        z.fy = Math.sin(a);
        z.moving = true;
        z.speed = vel;
        z.travado = off ? z.travado + dt : 0;
        return d <= passo + 0.05;
      }
    }
    z.moving = false;
    z.travado += dt;
    return false;
  }

  function encarar(z, x, y) {
    const dx = x - z.x,
      dy = y - z.y,
      d = Math.hypot(dx, dy) || 1;
    z.fx = dx / d;
    z.fy = dy / d;
  }

  function pontoDePatrulha(z) {
    const r = Math.random;
    for (let i = 0; i < 6; i++) {
      const along = (r() - 0.5) * 14,
        across = (r() - 0.5) * 3;
      const x = z.ox + z.dx * along - z.dy * across,
        y = z.oy + z.dy * along + z.dx * across;
      if (livre(x, y)) return { x, y };
    }
    return { x: z.ox, y: z.oy };
  }

  // ------------------------------------------------------------ atualização
  function atualizar(dt) {
    gente = Mundo.jogadores();
    socoT = Math.max(0, socoT - dt);
    socoRec = Math.max(0, socoRec - dt);
    // barulho dos passos: correr chama atenção, andar quase nada
    if (moving && started && !indoors && !Mundo.carro()) {
      passos -= dt;
      if (passos <= 0) {
        const corre = correndo();
        ruido(player.x, player.y, corre ? 7 : 2.2);
        Mundo.barulho(player.x, player.y, corre ? 7 : 2.2);
        passos = corre ? 0.35 : 0.6;
      }
    }
    if (Mundo.papel === 'convidado') {
      seguirRede(dt);
      return;
    }
    const ativos = [];
    for (const z of infected) {
      if (z.estado === 'morto') {
        z.deadT += dt;
        continue;
      }
      if (z.casa !== null) {
        pensarDentro(z, dt);
        continue;
      }
      const j = alvoDe(z);
      if (!j) continue;
      const d = Math.hypot(j.x - z.x, j.y - z.y);
      if (d > ATIVO) continue;
      ativos.push(z);
      pensar(z, d, dt, j);
    }
    // separação: zumbis não se empilham
    for (let i = 0; i < ativos.length; i++) {
      for (let j = i + 1; j < ativos.length; j++) {
        const a = ativos[i],
          b = ativos[j];
        const dx = b.x - a.x,
          dy = b.y - a.y,
          d = Math.hypot(dx, dy);
        if (d > 0 && d < 0.55 && a.casa === null && b.casa === null) {
          const push = (0.55 - d) * 0.5,
            ux = dx / d,
            uy = dy / d;
          if (livre(a.x - ux * push, a.y - uy * push)) {
            a.x -= ux * push;
            a.y -= uy * push;
          }
          if (livre(b.x + ux * push, b.y + uy * push)) {
            b.x += ux * push;
            b.y += uy * push;
          }
        }
      }
    }
    ruidos.length = 0;
  }

  function pensar(z, d, dt, j) {
    const T = TIPOS[z.tipo],
      alcance = T.alcance + (j.carro !== null ? 1.1 : 0);
    z.hurtT = Math.max(0, z.hurtT - dt);
    z.recarga = Math.max(0, z.recarga - dt);
    z.markT = Math.max(0, z.markT - dt);
    if (z.moving) z.ph += dt * Math.max(1.6, z.speed * 3.2);
    z.moving = false;
    if (!started) return;

    // percepção (visão escalonada; audição imediata)
    z.percep -= dt;
    if (z.percep <= 0) {
      z.percep = PERCEPCAO;
      z.visto = podeVer(z, d, j);
    }
    const caçando = z.estado === 'perseguir' || z.estado === 'atacar';
    if (z.visto) {
      if (!caçando) marcar(z, '!');
      z.ultimo = { x: j.x, y: j.y };
      z.alvoId = j.id;
      z.perdido = 0;
      if (!caçando) z.estado = 'perseguir';
    } else if (!caçando) {
      for (const n of ruidos) {
        if (Math.hypot(n.x - z.x, n.y - z.y) <= n.raio * T.audicao) {
          if (z.estado !== 'alerta') marcar(z, '?');
          z.estado = 'alerta';
          z.alvo = { x: n.x, y: n.y };
          break;
        }
      }
    }
    if (z.hurtT > 0) return; // cambaleando com o golpe

    switch (z.estado) {
      case 'parado':
        z.timer -= dt;
        if (Math.random() < dt * 0.3) {
          const a = Math.random() * Math.PI * 2;
          z.fx = Math.cos(a);
          z.fy = Math.sin(a);
        }
        if (z.timer <= 0) {
          z.estado = 'patrulha';
          z.alvo = pontoDePatrulha(z);
        }
        break;
      case 'patrulha':
        if (!z.alvo) z.alvo = pontoDePatrulha(z);
        if (mover(z, z.alvo.x, z.alvo.y, T.andar, dt) || z.travado > 1.5) {
          z.estado = 'parado';
          z.timer = 2 + Math.random() * 4;
          z.travado = 0;
        }
        break;
      case 'alerta':
        if (mover(z, z.alvo.x, z.alvo.y, T.andar * 1.7, dt) || z.travado > 2) {
          z.estado = 'procurar';
          z.timer = 3;
          z.travado = 0;
        }
        break;
      case 'perseguir': {
        // a presa se trancou em casa: vai para a porta
        if (j.casa !== null && j.id === z.alvoId) {
          cercar(z, j, T, dt);
          break;
        }
        z.cerco = 0;
        if (!z.visto) {
          z.perdido += dt;
          const chegou = mover(z, z.ultimo.x, z.ultimo.y, T.correr, dt);
          if (z.perdido > 2.5 || chegou || z.travado > 2) {
            z.estado = 'procurar';
            z.timer = 3.5;
            marcar(z, '?');
            z.travado = 0;
          }
          break;
        }
        if (d <= alcance) {
          z.estado = 'atacar';
          z.atkT = 0;
          z.golpeou = false;
          encarar(z, j.x, j.y);
          break;
        }
        mover(z, j.x, j.y, T.correr, dt);
        break;
      }
      case 'atacar':
        encarar(z, j.x, j.y);
        if (z.recarga > 0) {
          if (d > alcance + 0.35) z.estado = 'perseguir';
          break;
        }
        z.atkT += dt;
        if (z.atkT >= 0.4 && !z.golpeou) {
          z.golpeou = true;
          if (d <= alcance + 0.35 && j.casa === null) morder(z, j, T);
        }
        if (z.atkT >= 0.75) {
          z.recarga = T.recarga;
          z.atkT = 0;
          z.golpeou = false;
          if (d > alcance + 0.35) z.estado = 'perseguir';
        }
        break;
      case 'procurar':
        z.timer -= dt;
        if (Math.random() < dt * 1.2) {
          const a = Math.random() * Math.PI * 2;
          z.fx = Math.cos(a);
          z.fy = Math.sin(a);
        }
        if (z.timer <= 0) {
          z.estado = 'voltar';
        }
        break;
      case 'voltar':
        if (mover(z, z.ox, z.oy, T.andar, dt) || z.travado > 3) {
          z.estado = 'parado';
          z.timer = 2 + Math.random() * 3;
          z.travado = 0;
        }
        break;
      default:
        break;
    }
  }

  /** Vai até a porta da casa do alvo; entra se estiver aberta, senão bate até ceder. */
  function cercar(z, j, T, dt) {
    const e = Mundo.entrada(houses[j.casa]);
    if (!e) {
      z.estado = 'procurar';
      z.timer = 3;
      return;
    }
    const d = Math.hypot(e.px - z.x, e.py - z.y);
    if (d > 0.75) {
      mover(z, e.px, e.py, T.correr, dt);
      if (z.travado > 4) {
        z.estado = 'procurar';
        z.timer = 3;
        z.travado = 0;
      }
      return;
    }
    encarar(z, e.x, e.y);
    const p = Mundo.porta(j.casa);
    if (p.aberta || p.quebrada) {
      Mundo.comodo(j.casa);
      Object.assign(z, { casa: j.casa, x: e.dx, y: e.dy, cerco: 0, estado: 'perseguir' });
      return;
    }
    z.cerco += dt;
    // com a luz apagada eles desistem bem mais rápido
    if (z.cerco > (p.luz ? 40 : 14)) {
      z.cerco = 0;
      z.estado = 'voltar';
      marcar(z, '?');
      return;
    }
    if (z.recarga <= 0) {
      z.recarga = T.recarga + 0.4;
      z.atkT = 0.45;
      Mundo.machucarPorta(j.casa, T.dano * 0.7);
    } else z.atkT = Math.max(0, z.atkT - dt);
  }

  /** Zumbi dentro de uma casa: caça quem estiver no cômodo ou sai pela porta. */
  function pensarDentro(z, dt) {
    const T = TIPOS[z.tipo],
      q = Mundo.comodo(z.casa);
    z.hurtT = Math.max(0, z.hurtT - dt);
    z.recarga = Math.max(0, z.recarga - dt);
    z.markT = Math.max(0, z.markT - dt);
    if (z.moving) z.ph += dt * Math.max(1.6, z.speed * 3.2);
    z.moving = false;
    if (z.hurtT > 0) return;
    let j = null,
      d = Infinity;
    for (const p of gente)
      if (p.casa === z.casa) {
        const k = Math.hypot(p.x - z.x, p.y - z.y);
        if (k < d) {
          d = k;
          j = p;
        }
      }
    const andar = (px, py, vel) => {
      const [tx, ty] = Mundo.rumo(z.casa, z.x, z.y, px, py),
        base = Math.atan2(ty - z.y, tx - z.x);
      for (const off of [0, 0.35, -0.35, 0.7, -0.7, 1.4, -1.4, 2.1, -2.1]) {
        const a = base + off * z.manca,
          x = z.x + Math.cos(a) * vel * dt,
          y = z.y + Math.sin(a) * vel * dt;
        if (roomBlocked(x, y, q)) continue;
        Object.assign(z, { x, y, fx: Math.cos(a), fy: Math.sin(a), moving: true, speed: vel });
        return;
      }
    };
    if (!j) {
      const e = Mundo.entrada(houses[z.casa]);
      if (Math.hypot(q.porta[0] - z.x, q.porta[1] - z.y) > 0.6) andar(...q.porta, T.andar * 1.5);
      else if (Mundo.porta(z.casa).aberta && e)
        Object.assign(z, { casa: null, x: e.px, y: e.py, estado: 'procurar', timer: 3 });
      return;
    }
    if (z.atkT > 0 || (d <= T.alcance && z.recarga <= 0)) {
      z.estado = 'atacar';
      z.fx = (j.x - z.x) / (d || 1);
      z.fy = (j.y - z.y) / (d || 1);
      z.atkT += dt;
      if (z.atkT >= 0.4 && !z.golpeou) {
        z.golpeou = true;
        if (d <= T.alcance + 0.35) morder(z, j, T);
      }
      if (z.atkT >= 0.75)
        Object.assign(z, { recarga: T.recarga, atkT: 0, golpeou: false, estado: 'perseguir' });
    } else if (d > T.alcance * 0.8) andar(j.x, j.y, T.correr * 0.85);
  }

  function morder(z, j, T) {
    if (j.carro !== null) {
      // bate na lataria: machuca pouco quem está dentro
      const c = Veiculos.lista[j.carro];
      Som.tocar('pancada', c.x, c.y);
      Mundo.machucar(j, T.dano * 0.3, z);
    } else Mundo.machucar(j, T.dano, z);
  }
  /** O meu sobrevivente levou um golpe vindo de (x, y). */
  function apanhar(dano, x, y) {
    health -= Math.max(0, Math.min(60, dano));
    contact = 1;
    Som.tocar('golpe');
    if (Mundo.carro() || x === null || y === null) return;
    // empurrão leve para longe do zumbi
    const dx = player.x - x,
      dy = player.y - y,
      d = Math.hypot(dx, dy) || 1;
    if (d > 4) return;
    const nx = player.x + (dx / d) * 0.35,
      ny = player.y + (dy / d) * 0.35;
    if (indoors ? !roomBlocked(nx, ny) : !blocked(nx, ny) && !onWater(nx, ny)) {
      player.x = nx;
      player.y = ny;
    }
  }

  // ------------------------------------------------------------ online
  // O host calcula os zumbis e manda; o convidado só suaviza e desenha.
  const ESTADOS = ['parado', 'patrulha', 'alerta', 'perseguir', 'atacar', 'procurar', 'voltar', 'morto'];
  const n2 = (v) => Math.round(v * 100) / 100;
  function paraEnviar(todos = false) {
    const out = [],
      outros = gente.filter((p) => !p.eu);
    for (const z of infected) {
      if (
        z.estado === 'morto'
          ? !todos && z.deadT > 3
          : !outros.some((p) => Math.abs(p.x - z.x) < 95 && Math.abs(p.y - z.y) < 95)
      )
        continue;
      out.push([
        z.n,
        n2(z.x),
        n2(z.y),
        n2(z.fx),
        n2(z.fy),
        ESTADOS.indexOf(z.estado),
        Math.round(z.vida),
        z.casa ?? -1,
        z.moving ? n2(z.speed) : 0,
        z.markT > 0 ? (z.mark === '!' ? 2 : 1) : 0,
      ]);
    }
    return out;
  }
  function receber(l) {
    for (const m of l) {
      const z = Array.isArray(m) && m.length >= 10 && m.every(Number.isFinite) && infected[m[0]];
      if (!z || !ESTADOS[m[5]]) continue;
      const casa = houses[m[7]] ? m[7] : null;
      if (casa !== z.casa || Math.hypot(m[1] - z.x, m[2] - z.y) > 6) [z.x, z.y] = [m[1], m[2]];
      z.casa = casa;
      if (m[6] < z.vida && ESTADOS[m[5]] !== 'morto') z.hurtT = 0.32;
      if (ESTADOS[m[5]] === 'morto' && z.estado !== 'morto') z.deadT = 0;
      if (ESTADOS[m[5]] === 'atacar' && z.estado !== 'atacar') z.atkT = 0;
      z.estado = ESTADOS[m[5]];
      z.vida = m[6];
      z.fx = m[3];
      z.fy = m[4];
      z.speed = m[8];
      if (m[9]) {
        z.mark = m[9] === 2 ? '!' : '?';
        z.markT = 0.4;
      }
      z.rede = { x: m[1], y: m[2], t: 0 };
    }
  }
  function seguirRede(dt) {
    for (const z of infected) {
      if (z.estado === 'morto') z.deadT += dt;
      if (!z.rede) continue;
      const r = z.rede;
      r.t += dt;
      const k = 1 - Math.exp(-dt * 9);
      z.x += (r.x + z.fx * z.speed * Math.min(r.t, 0.2) - z.x) * k;
      z.y += (r.y + z.fy * z.speed * Math.min(r.t, 0.2) - z.y) * k;
      z.moving = z.speed > 0 && z.estado !== 'morto';
      if (z.moving) z.ph += dt * Math.max(1.6, z.speed * 3.2);
      z.hurtT = Math.max(0, z.hurtT - dt);
      z.markT = Math.max(0, z.markT - dt);
      z.atkT = z.estado === 'atacar' ? (z.atkT + dt) % 1.4 : 0;
      if (r.t > 1.5) z.rede = null;
    }
  }

  // ------------------------------------------------------------ golpe do jogador
  /**
   * Ataca com o que está na mão. "mirou": a direção veio de um clique; sem isso (tecla
   * Espaço) o tiro procura sozinho o infectado mais perto.
   */
  function socar(mirou = false) {
    if (socoRec > 0 || Mundo.carro() || janelaAberta()) return null;
    if (Mundo.maos.has(Mundo.meuId)) {
      Mundo.aviso(Toque.dica('Largue a carga antes (Q).', 'Largue a carga antes.'));
      return null;
    }
    const arma = Mochila.armaAtual();
    socoRec = arma.espera;
    started = true;
    if (arma.fogo && !Mochila.gastarBala()) return null;
    socoT = socoDura = arma.fogo ? 0.14 : 0.3;
    ruido(player.x, player.y, arma.barulho);
    Mundo.barulho(player.x, player.y, arma.barulho);
    const casa = indoors ? indoors.id : null,
      cone = arma.fogo ? 0.9 : 0.35,
      olhos = Olhos.ativa(),
      ombro = Terceira.ativa() && mirou;
    if (olhos) face = Olhos.frente();
    else if (ombro) face = Terceira.ate(arma.fogo ? 30 : 8);
    let alvo = null,
      melhor = Infinity;
    const avaliar = (z, gente) => {
      const dx = z.x - player.x,
        dy = z.y - player.y,
        d = Math.hypot(dx, dy);
      if (d > arma.alcance) return;
      const reto = d < 0.6 && !gente ? 1 : (dx * face[0] + dy * face[1]) / (d || 1);
      let certeiro = reto >= cone;
      // golpe em gente precisa de mira melhor, para não acertar o amigo ao lado sem querer
      if (gente) certeiro = reto >= (arma.fogo ? 0.95 : 0.7);
      if (olhos && arma.fogo) {
        // em primeira pessoa vale o que está na mira
        const lado = Math.abs(dx * face[1] - dy * face[0]),
          alto = Olhos.alturaDaMira(d);
        certeiro = reto > 0 && lado < (Toque.ativo ? 0.45 + d * 0.03 : 0.42) && alto > -0.15 && alto < 2.1;
      }
      if (ombro && arma.fogo) {
        const { lado, alto } = Terceira.naMira(z.x, z.y);
        certeiro = reto > 0.3 && lado < (Toque.ativo ? 0.45 + d * 0.03 : 0.42) && alto > -0.15 && alto < 2.1;
      }
      const sozinho = !gente && !olhos && arma.fogo && !mirou && d < 14;
      if (!certeiro && !sozinho) return;
      if (arma.fogo && !linhaLivre(player, z)) return;
      const nota = d + (certeiro ? 0 : 8);
      if (nota < melhor) {
        melhor = nota;
        alvo = z;
      }
    };
    for (const z of infected) if (z.estado !== 'morto' && z.casa === casa) avaliar(z, false);
    // fogo amigo: os outros jogadores também levam (dentro do carro, só de tiro)
    for (const j of Mundo.jogadores())
      if (!j.eu && j.casa === casa && (j.carro === null || arma.fogo)) avaliar(j, true);
    if (alvo) {
      const dx = alvo.x - player.x,
        dy = alvo.y - player.y,
        d = Math.hypot(dx, dy) || 1;
      if (d > 0.2 && !olhos) face = [dx / d, dy / d];
      if (alvo.eu === false) Mundo.ferirJogador(alvo.id, arma.dano);
      else Mundo.golpear(alvo, arma.dano, ...face);
      marcarAcerto();
    }
    if (arma.fogo) {
      let d = alvo ? Math.hypot(alvo.x - player.x, alvo.y - player.y) : 0;
      if (!alvo)
        while (d < arma.alcance && !casaNoCaminho(player.x + face[0] * d, player.y + face[1] * d)) d += 0.5;
      const de = [player.x + face[0] * 0.75, player.y + face[1] * 0.75],
        ate = [player.x + face[0] * d, player.y + face[1] * d];
      Mundo.riscar([...de, ...ate]);
      Mundo.pedir({ k: 'tiro', x: de[0], y: de[1], tx: ate[0], ty: ate[1] });
    } else if (alvo) Som.tocar('golpe');
    else {
      Som.tocar('vento');
      if (!indoors) {
        // sem zumbi na frente: dá para arrombar uma porta trancada
        const c = Mundo.portaPerto(player.x, player.y, 1.4);
        if (c && Mundo.porta(c.id).trancada) Mundo.pedir({ k: 'porta', id: c.id, op: 'golpe' });
      }
    }
    return alvo;
  }
  /** A mira pisca quando o golpe acerta. */
  function marcarAcerto() {
    const m = document.getElementById('mira');
    m.classList.add('acertou');
    clearTimeout(acertoT);
    acertoT = setTimeout(() => m.classList.remove('acertou'), 130);
  }
  const casaNoCaminho = (x, y) =>
    indoors
      ? !inside(indoors.p, x, y)
      : nearby([x, y, x, y]).some((o) => o.type === 'house' && inside(o.p, x, y));
  function linhaLivre(a, b) {
    const d = Math.hypot(b.x - a.x, b.y - a.y);
    for (let t = 0.5; t < d; t += 0.5)
      if (casaNoCaminho(a.x + ((b.x - a.x) * t) / d, a.y + ((b.y - a.y) * t) / d)) return false;
    return true;
  }

  function ferir(z, dano, fx, fy, autor = Mundo.meuId) {
    z.vida -= dano;
    z.hurtT = 0.32;
    const nx = z.x + fx * 0.55,
      ny = z.y + fy * 0.55;
    if (z.casa === null ? livre(nx, ny) : !roomBlocked(nx, ny, Mundo.comodo(z.casa))) {
      z.x = nx;
      z.y = ny;
    }
    if (z.vida <= 0) {
      z.estado = 'morto';
      z.deadT = 0;
      z.moving = false;
      z.queda = fx * z.fx + fy * z.fy >= 0 ? 1 : -1; // cai para o lado do golpe
      // alguns carregavam alguma coisa
      if (Math.random() < 0.3) {
        const [tipo, n] = Mundo.sortear(Math.random);
        Mundo.novoItem(tipo, n, z.x, z.y, z.casa);
      }
      return;
    }
    if (z.estado !== 'atacar') {
      const j = Mundo.jogadores().find((p) => p.id === autor) || player;
      z.estado = 'perseguir';
      z.alvoId = autor;
      z.ultimo = { x: j.x, y: j.y };
      z.visto = true;
      z.percep = PERCEPCAO;
    }
  }

  function estadoHUD() {
    let perto = false;
    for (const z of infected) {
      if (z.estado === 'morto' || z.casa !== null) continue;
      const p = Mundo.lugar(),
        d = Math.hypot(p.x - z.x, p.y - z.y);
      if (d > 35) continue;
      if (z.estado === 'perseguir' || z.estado === 'atacar') return 'Sendo perseguido';
      if (d < 12) perto = true;
    }
    if (contact > 0) return 'Ferido';
    return perto ? 'Infectado próximo' : null;
  }

  // ------------------------------------------------------------ desenho
  // Modelos do arte.js com pele de infectado: braços para a frente, um pé arrastando.
  const SOMBRA_SANGUE = () => {
    const p = [];
    for (let i = 0; i < 11; i++) {
      const a = (i / 11) * Math.PI * 2,
        l = 0.8 + 0.25 * Math.sin(i * 2.3);
      p.push([Math.cos(a) * l, Math.sin(a) * l * 0.8, 0]);
    }
    return [[p, art.rgb('#5a1a16'), 0]];
  };
  function objetos(o) {
    const { modelos } = TIPOS[o.tipo],
      i = modelos[o.id % modelos.length],
      alto = art.actors[i][1],
      morto = o.estado === 'morto',
      cai = morto ? 1 - (1 - Math.min(1, o.deadT / 0.6)) ** 2 : 0,
      corre = o.moving && o.speed > 2,
      s = o.moving && !morto ? Math.sin(o.ph) : 0,
      ataque = o.estado === 'atacar' && o.recarga <= 0 ? o.atkT : 0,
      bote = ataque ? (ataque < 0.4 ? ataque / 0.4 : Math.max(0, 1 - (ataque - 0.4) / 0.15)) : 0,
      dor = !morto && o.hurtT > 0 ? o.hurtT / 0.32 : 0,
      balanco = morto ? 0 : Math.sin(time * 1.6 + o.id) * 0.07;
    let bracoA = 1.25 + balanco + bote * 0.9,
      bracoB = (o.bracoCaido ? 0.2 : 1.1) - balanco + bote * 0.9;
    if (corre && !bote) {
      bracoA = 0.7 - s * 0.7;
      bracoB = 0.7 + s * 0.7;
    }
    if (morto) bracoA = bracoB = 0.6 + cai;
    const passada = corre ? 0.8 : 0.34,
      manca = o.manca > 0;
    const l = [];
    if (morto && o.deadT > 0.5)
      l.push({
        m: Cena.modelo('sangue', SOMBRA_SANGUE),
        x: o.x + o.fx * o.queda * 0.8,
        y: o.y + o.fy * o.queda * 0.8,
        z: o.casa === null ? 0.07 : 0.12,
        a: o.id,
        escala: 0.3 + Math.min(1, (o.deadT - 0.5) / 2.5) * 0.6,
        semSombra: true,
      });
    l.push({
      m: Cena.modelo('zumbi-' + i, () => art.actor(i, { zumbi: true })),
      x: o.x,
      y: o.y,
      z: (o.casa === null ? 0.03 : 0.1) + Math.abs(s) * 0.03,
      a: Math.atan2(-o.fx, o.fy) + balanco * 0.8,
      ossos: [s * passada * (manca ? 1 : 0.4), -s * passada * (manca ? 0.4 : 1), bracoA, bracoB],
      corpo: [
        alto * 0.46,
        alto * 0.7,
        morto ? 0 : 0.17 + (corre ? 0.15 : 0) + bote * 0.12 - dor * 0.4,
        -o.queda * cai * 1.5,
      ],
      tinta: dor ? [0.8, 0.12, 0.08, dor * 0.45] : null,
    });
    return l;
  }
  /** "!" quando te vê e "?" quando procura, por cima da cena. */
  function marcas(g) {
    g.textAlign = 'center';
    g.font = '900 24px Impact, "Arial Narrow", sans-serif';
    g.lineWidth = 4;
    g.strokeStyle = '#1a211c';
    for (const z of infected) {
      if (z.markT <= 0 || z.estado === 'morto' || z.casa !== (indoors ? indoors.id : null)) continue;
      if (!Cena.visivel(z.x, z.y, 1, 1)) continue;
      const [x, y] = Cena.naTela(z.x, z.y, 2.15);
      g.globalAlpha = Math.min(1, z.markT * 3);
      g.fillStyle = z.mark === '!' ? '#e8c35a' : '#cfd6b8';
      g.strokeText(z.mark, x, y);
      g.fillText(z.mark, x, y);
    }
    g.globalAlpha = 1;
  }

  return {
    TIPOS,
    criar,
    reiniciar,
    atualizar,
    ruido,
    socar,
    ferir,
    estadoHUD,
    objetos,
    marcas,
    podeVer,
    apanhar,
    paraEnviar,
    receber,
    get socoT() {
      return socoT;
    },
    /** Andamento do golpe, de 0 a 1 (null = parado). */
    get golpe() {
      return socoT > 0 ? 1 - socoT / socoDura : null;
    },
  };
})();

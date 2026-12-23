// Zumbis do Várzea: tipos, inteligência artificial, animações e sprites próprios.
// Carregado antes do jogo.js; usa as funções e o estado dele (player, blocked,
// line, rect, bearing, health...) só no momento em que é chamado.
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
      altura: 1,
      largura: 1,
      cores: {
        pele: '#8f9a78',
        peleD: '#6f7a5c',
        roupa: '#6d7466',
        roupaD: '#4f5649',
        calca: '#3d3f37',
        calcaD: '#2d2f29',
        cabelo: '#3a3632',
        ferida: '#5e1f1a',
        sapato: '#2a2622',
      },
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
      altura: 1.03,
      largura: 0.82,
      cores: {
        pele: '#9aa085',
        peleD: '#787e66',
        roupa: '#7a3e36',
        roupaD: '#582a24',
        calca: '#2f3a4a',
        calcaD: '#222a36',
        cabelo: '#2a2420',
        ferida: '#6a1f1a',
        sapato: '#1f1d1b',
      },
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
      altura: 1.06,
      largura: 1.35,
      cores: {
        pele: '#7f8a6a',
        peleD: '#626c50',
        roupa: '#b8682a',
        roupaD: '#8a4a1e',
        calca: '#3a3d35',
        calcaD: '#2a2c26',
        cabelo: null,
        ferida: '#5e1f1a',
        sapato: '#2a2622',
        faixa: '#cfcba6',
      },
    },
  };
  const ATIVO = 70; // metros: só zumbis perto do jogador pensam
  const PERCEPCAO = 0.2; // segundos entre checagens de visão
  const ruidos = [];
  let socoT = 0,
    socoRec = 0,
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
      depth: y,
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
      depth: z.oy,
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

  function podeVer(z, d) {
    if (indoors || !started) return false;
    const T = TIPOS[z.tipo];
    const alcance = T.visao * (light ? 1.4 : 1); // a lanterna chama atenção
    if (d > alcance) return false;
    if (d > 2.2) {
      const ax = (player.x - z.x) / d,
        ay = (player.y - z.y) / d;
      if (ax * z.fx + ay * z.fy < 0.42) return false; // fora do cone de visão (~130°)
    }
    const passos = Math.ceil(d / 0.6);
    for (let i = 1; i < passos; i++) {
      const t = i / passos;
      if (casaEm(z.x + (player.x - z.x) * t, z.y + (player.y - z.y) * t)) return false;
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
    socoT = Math.max(0, socoT - dt);
    socoRec = Math.max(0, socoRec - dt);
    // barulho dos passos: correr chama atenção, andar quase nada
    if (moving && started && !indoors) {
      passos -= dt;
      if (passos <= 0) {
        const corre = keys.has('shift');
        ruido(player.x, player.y, corre ? 7 : 2.2);
        passos = corre ? 0.35 : 0.6;
      }
    }
    const ativos = [];
    for (const z of infected) {
      if (z.estado === 'morto') {
        z.deadT += dt;
        continue;
      }
      const d = Math.hypot(player.x - z.x, player.y - z.y);
      if (d > ATIVO) continue;
      ativos.push(z);
      pensar(z, d, dt);
    }
    // separação: zumbis não se empilham
    for (let i = 0; i < ativos.length; i++) {
      for (let j = i + 1; j < ativos.length; j++) {
        const a = ativos[i],
          b = ativos[j];
        const dx = b.x - a.x,
          dy = b.y - a.y,
          d = Math.hypot(dx, dy);
        if (d > 0 && d < 0.55) {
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
    for (const z of ativos) z.depth = z.y;
    ruidos.length = 0;
  }

  function pensar(z, d, dt) {
    const T = TIPOS[z.tipo];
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
      z.visto = podeVer(z, d);
    }
    const caçando = z.estado === 'perseguir' || z.estado === 'atacar';
    if (z.visto) {
      if (!caçando) marcar(z, '!');
      z.ultimo = { x: player.x, y: player.y };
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
        if (d <= T.alcance) {
          z.estado = 'atacar';
          z.atkT = 0;
          z.golpeou = false;
          encarar(z, player.x, player.y);
          break;
        }
        mover(z, player.x, player.y, T.correr, dt);
        break;
      }
      case 'atacar':
        encarar(z, player.x, player.y);
        if (z.recarga > 0) {
          if (d > T.alcance + 0.35) z.estado = 'perseguir';
          break;
        }
        z.atkT += dt;
        if (z.atkT >= 0.4 && !z.golpeou) {
          z.golpeou = true;
          if (d <= T.alcance + 0.35 && !indoors) ferirJogador(z, T);
        }
        if (z.atkT >= 0.75) {
          z.recarga = T.recarga;
          z.atkT = 0;
          z.golpeou = false;
          if (d > T.alcance + 0.35) z.estado = 'perseguir';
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

  function ferirJogador(z, T) {
    health -= T.dano;
    contact = 1;
    // empurrão leve para longe do zumbi
    const dx = player.x - z.x,
      dy = player.y - z.y,
      d = Math.hypot(dx, dy) || 1;
    const nx = player.x + (dx / d) * 0.35,
      ny = player.y + (dy / d) * 0.35;
    if (!blocked(nx, ny) && !onWater(nx, ny)) {
      player.x = nx;
      player.y = ny;
    }
  }

  // ------------------------------------------------------------ golpe do jogador
  function socar() {
    if (socoRec > 0 || indoors || document.getElementById('panel').open) return;
    socoT = 0.28;
    socoRec = 0.55;
    started = true;
    ruido(player.x, player.y, 5);
    const fx = face[0] * bearing,
      fy = face[1] * bearing;
    let alvo = null,
      melhor = 1.5;
    for (const z of infected) {
      if (z.estado === 'morto') continue;
      const dx = z.x - player.x,
        dy = z.y - player.y,
        d = Math.hypot(dx, dy);
      if (d < melhor && (d < 0.6 || (dx * fx + dy * fy) / d > 0.35)) {
        melhor = d;
        alvo = z;
      }
    }
    if (alvo) ferir(alvo, 15, fx, fy);
    return alvo;
  }

  function ferir(z, dano, fx, fy) {
    z.vida -= dano;
    z.hurtT = 0.32;
    const nx = z.x + fx * 0.55,
      ny = z.y + fy * 0.55;
    if (livre(nx, ny)) {
      z.x = nx;
      z.y = ny;
    }
    if (z.vida <= 0) {
      z.estado = 'morto';
      z.deadT = 0;
      z.moving = false;
      z.queda = fx * -z.fy + fy * z.fx >= 0 ? 1 : -1;
      return;
    }
    if (z.estado !== 'atacar') {
      z.estado = 'perseguir';
      z.ultimo = { x: player.x, y: player.y };
      z.visto = true;
      z.percep = PERCEPCAO;
    }
  }

  function estadoHUD() {
    let perto = false;
    for (const z of infected) {
      if (z.estado === 'morto') continue;
      const d = Math.hypot(player.x - z.x, player.y - z.y);
      if (d > 35) continue;
      if (z.estado === 'perseguir' || z.estado === 'atacar') return 'Sendo perseguido';
      if (d < 12) perto = true;
    }
    if (contact > 0) return 'Ferido';
    return perto ? 'Infectado próximo' : null;
  }

  // ------------------------------------------------------------ desenho
  // Corpo próprio dos zumbis: curvado, cabeça baixa e projetada, roupa rasgada,
  // feridas, um pé arrastando. Vistas de frente, costas e perfil.
  function desenhar(c, o) {
    const T = TIPOS[o.tipo],
      x0 = o.x,
      y = o.y * Y;
    if (o.estado === 'morto') {
      const k = Math.min(1, o.deadT / 0.7),
        e = 1 - (1 - k) * (1 - k);
      if (k > 0.6) {
        // poça de sangue crescendo
        const p = Math.min(1, (o.deadT - 0.4) / 2.5);
        c.globalAlpha = 0.75;
        c.fillStyle = '#3e1512';
        c.beginPath();
        c.ellipse(x0 + o.queda * 0.7, y - 0.05, 0.35 + p * 0.55, (0.35 + p * 0.55) * 0.45, 0, 0, 7);
        c.fill();
        c.globalAlpha = 1;
      }
      c.save();
      c.translate(x0, y);
      c.rotate(((o.queda * e * Math.PI) / 2) * 0.92);
      c.translate(-x0, -y);
      corpo(c, o, T, x0, y, true);
      c.restore();
      return;
    }
    corpo(c, o, T, x0, y, false);
    if (o.markT > 0) {
      const hy = y - 2.1 * T.altura,
        a = Math.min(1, o.markT * 3);
      c.globalAlpha = a;
      if (o.mark === '!') {
        rect(c, x0 - 0.07, hy - 0.42, 0.14, 0.3, '#e8c35a');
        rect(c, x0 - 0.07, hy - 0.06, 0.14, 0.12, '#e8c35a');
      } else {
        const q = [
          [0, 0],
          [0.12, 0],
          [0.24, 0],
          [0.24, 0.12],
          [0.12, 0.24],
          [0.12, 0.36],
          [0.12, 0.54],
        ];
        for (const [qx, qy] of q) rect(c, x0 - 0.18 + qx, hy - 0.5 + qy, 0.12, 0.12, '#cfd6b8');
      }
      c.globalAlpha = 1;
    }
  }

  function corpo(c, o, T, x0, y, morto) {
    const K0 = T.cores;
    const hurt = !morto && o.hurtT > 0 ? o.hurtT / 0.32 : 0;
    const flash = hurt > 0 && ((time * 30) | 0) % 2 === 0;
    const K = {};
    for (const [k, v] of Object.entries(K0)) K[k] = v && flash ? tint(v, 70) : v;
    const L = (a, b, d, e, col, w) => {
      c.lineCap = 'round';
      line(
        c,
        [
          [a, b],
          [d, e],
        ],
        col,
        w,
      );
    };
    const fx = (o.fx ?? 1) * bearing,
      fy = (o.fy ?? 0) * bearing;
    const side = morto ? 1 : Math.abs(fx) > Math.abs(fy) * 1.15 ? Math.sign(fx) : 0;
    const back = !side && fy < 0;
    const H = T.altura,
      W = T.largura;
    const mov = !morto && o.moving,
      corre = mov && o.speed > 2;
    const sv = mov ? Math.sin(o.ph) : 0;
    const atk = !morto && o.estado === 'atacar' && o.recarga <= 0 ? o.atkT : 0;
    const prep = atk > 0 && atk < 0.4 ? atk / 0.4 : 0,
      bote = atk >= 0.4 && atk < 0.7 ? 1 : 0;
    const balanço = morto ? 0 : Math.sin(time * 1.3 + o.id) * (mov ? 0.025 : 0.045);
    const d = side || 0;
    const lean = (corre ? 0.2 : 0.08) * d + bote * 0.22 * d - prep * 0.08 * d - hurt * 0.18 * d;
    const x = x0 + balanço;
    const arrasto = o.manca * (mov ? Math.max(0, Math.sin(o.ph + 1)) * 0.05 : 0);
    const hip = y - 0.76 * H + Math.abs(arrasto) * 0.5;
    const sh = y - 1.3 * H + (corre ? 0.08 : 0.03) + Math.abs(arrasto);
    const hy = y - 1.5 * H + 0.1 + Math.abs(arrasto) - (bote ? 0.03 : 0);
    const hf = d * (0.14 + (corre ? 0.08 : 0) + bote * 0.1);
    const tw = 0.25 * W;

    if (side) {
      // passada mancando: uma perna dá o passo, a outra arrasta
      const passoA = (corre ? 0.34 : 0.17) * sv * d,
        passoB = -(corre ? 0.3 : 0.07) * sv * d;
      const hx = x + lean * 0.4;
      // braço de trás
      if (corre) L(x + lean, sh + 0.06, x + lean - sv * 0.35 * d, sh + 0.4, K.peleD, 0.12);
      else
        L(
          x + lean + d * 0.04,
          sh + 0.08,
          x + lean + d * (0.45 + prep * 0.1 + bote * 0.3),
          sh + 0.16 - prep * 0.22,
          K.peleD,
          0.12,
        );
      // perna de trás (arrastada)
      L(hx, hip, hx + passoB * 0.5 + d * 0.06, hip + 0.4, K.calcaD, 0.16);
      L(hx + passoB * 0.5 + d * 0.06, hip + 0.4, hx + passoB, y - 0.02, K.calcaD, 0.14);
      rect(c, hx + passoB - 0.07, y - 0.07, 0.17, 0.07, K.sapato);
      // tronco curvado com barra rasgada
      c.save();
      c.translate(x + lean, hip);
      c.transform(1, 0, d * -0.25, 1, 0, 0);
      rect(c, -tw * 0.75, sh - hip, tw * 1.5, hip - sh + 0.06, K.roupa);
      rect(c, d > 0 ? tw * 0.25 : -tw * 0.75, sh - hip, tw * 0.5, hip - sh + 0.06, K.roupaD);
      if (K.faixa) {
        rect(c, -tw * 0.75, (sh - hip) * 0.55, tw * 1.5, 0.06, K.faixa);
        rect(c, -tw * 0.75, (sh - hip) * 0.25, tw * 1.5, 0.06, K.faixa);
      }
      rect(c, -tw * 0.3, (sh - hip) * 0.7, tw * 0.5, 0.14, K.ferida);
      for (let i = -tw * 0.75; i < tw * 0.75; i += 0.1)
        rect(c, i, 0.02, 0.06, (i * 37) % 2 > 0 ? 0.08 : 0.04, K.roupaD);
      c.restore();
      // perna da frente
      L(hx, hip, hx + passoA * 0.5 + d * 0.08, hip + 0.38, K.calca, 0.16);
      L(hx + passoA * 0.5 + d * 0.08, hip + 0.38, hx + passoA, y - 0.02, K.calca, 0.14);
      rect(c, hx + passoA - 0.07, y - 0.07, 0.17, 0.07, K.sapato);
      // braço da frente: estendido para agarrar (ou caído / balançando na corrida)
      if (corre) L(x + lean, sh + 0.06, x + lean + sv * 0.4 * d, sh + 0.38, K.pele, 0.12);
      else if (o.bracoCaido && !atk)
        L(x + lean + d * 0.02, sh + 0.08, x + lean + d * 0.12, sh + 0.62, K.pele, 0.12);
      else
        L(
          x + lean + d * 0.02,
          sh + 0.1,
          x + lean + d * (0.55 + prep * 0.1 + bote * 0.32),
          sh + 0.12 - prep * 0.25,
          K.pele,
          0.12,
        );
      // cabeça baixa e projetada
      const cx = x + lean * 1.2 + hf;
      rect(c, cx - 0.17, hy - 0.19, 0.34, 0.38, K.pele);
      rect(c, cx - 0.17 + (d > 0 ? 0 : 0.24), hy - 0.19, 0.1, 0.38, K.peleD);
      if (K.cabelo) {
        rect(c, cx - 0.18 + (d > 0 ? 0 : 0.16), hy - 0.22, 0.2, 0.22, K.cabelo);
        rect(c, cx - 0.08, hy - 0.23, 0.16, 0.07, K.cabelo);
      } else {
        rect(c, cx - 0.05, hy - 0.16, 0.08, 0.06, K.peleD);
        rect(c, cx + 0.04, hy - 0.06, 0.05, 0.05, K.peleD);
      }
      rect(c, cx + d * 0.07 - 0.04, hy - 0.05, 0.08, 0.07, '#15110f');
      rect(c, cx + d * 0.08 - 0.015, hy - 0.035, 0.03, 0.03, '#d8d0a0');
      if (atk || (!mov && Math.sin(time * 2 + o.id) > 0.6))
        rect(c, cx + d * 0.1 - 0.05, hy + 0.08, 0.1, 0.07, '#2a1210');
      rect(c, cx + d * 0.05 - 0.05, hy + 0.1, 0.12, 0.03, K.ferida);
      return;
    }

    // vista de frente / costas
    const la = mov ? Math.max(0, sv) * (corre ? 0.14 : 0.1) : 0,
      lb = mov ? Math.max(0, -sv) * (corre ? 0.14 : 0.04) : 0;
    L(x - 0.1 * W, hip, x - 0.13 * W, y - 0.03 - la, back ? K.calcaD : K.calca, 0.16);
    L(x + 0.1 * W, hip, x + 0.12 * W, y - 0.03 - lb, K.calcaD, 0.16);
    rect(c, x - 0.13 * W - 0.09, y - 0.08 - la, 0.18, 0.08, K.sapato);
    rect(c, x + 0.12 * W - 0.09, y - 0.08 - lb, 0.18, 0.08, K.sapato);
    // tronco: ombro caído, barra rasgada
    const caida = 0.05 * o.manca;
    c.beginPath();
    c.moveTo(x - tw, sh + caida);
    c.lineTo(x + tw, sh - caida);
    c.lineTo(x + tw * 0.92, hip + 0.06);
    c.lineTo(x - tw * 0.92, hip + 0.06);
    c.closePath();
    c.fillStyle = K.roupa;
    c.fill();
    rect(c, x + tw * 0.35, sh, tw * 0.6, hip - sh + 0.06, K.roupaD);
    if (K.faixa) {
      rect(c, x - tw * 0.9, sh + (hip - sh) * 0.45, tw * 1.8, 0.06, K.faixa);
      rect(c, x - tw * 0.9, sh + (hip - sh) * 0.75, tw * 1.8, 0.06, K.faixa);
    }
    if (!back) rect(c, x - tw * 0.45, sh + (hip - sh) * 0.35, tw * 0.55, 0.16, K.ferida);
    for (let i = -tw * 0.9; i < tw * 0.9; i += 0.1)
      rect(c, x + i, hip + 0.04, 0.06, Math.round(i * 30) % 2 ? 0.08 : 0.03, K.roupaD);
    // braços estendidos para frente (encurtados pela perspectiva)
    const levanta = prep * 0.22 + bote * 0.12;
    if (back) {
      L(x - tw, sh + 0.06, x - tw * 1.1, sh + 0.02 - levanta, K.peleD, 0.12);
      L(x + tw, sh + 0.06, x + tw * 1.1, sh + 0.02 - levanta, K.peleD, 0.12);
    } else if (corre) {
      L(x - tw, sh + 0.06, x - tw * 1.3, sh + 0.45 + sv * 0.15, K.pele, 0.12);
      L(x + tw, sh + 0.06, x + tw * 1.3, sh + 0.45 - sv * 0.15, K.peleD, 0.12);
    } else {
      const alcance = 0.26 + bote * 0.08;
      L(x - tw, sh + 0.06, x - 0.2, sh + alcance - levanta, K.pele, 0.12);
      if (o.bracoCaido && !atk) L(x + tw, sh + 0.06, x + tw * 1.15, sh + 0.58, K.peleD, 0.12);
      else L(x + tw, sh + 0.06, x + 0.2, sh + alcance - levanta, K.peleD, 0.12);
      rect(c, x - 0.27, sh + alcance - levanta - 0.05, 0.13 + bote * 0.04, 0.12, K.pele);
      if (!(o.bracoCaido && !atk))
        rect(c, x + 0.14, sh + alcance - levanta - 0.05, 0.13 + bote * 0.04, 0.12, K.peleD);
    }
    // cabeça baixa, inclinada
    const cx = x + 0.04 * o.manca;
    rect(c, cx - 0.19, hy - 0.2, 0.38, 0.4, K.pele);
    rect(c, cx + 0.07, hy - 0.2, 0.12, 0.4, K.peleD);
    if (back) {
      if (K.cabelo) rect(c, cx - 0.2, hy - 0.23, 0.4, 0.32, K.cabelo);
      else rect(c, cx - 0.1, hy - 0.12, 0.1, 0.06, K.peleD);
      return;
    }
    if (K.cabelo) {
      rect(c, cx - 0.2, hy - 0.24, 0.4, 0.1, K.cabelo);
      rect(c, cx - 0.2, hy - 0.2, 0.07, 0.18, K.cabelo);
    }
    rect(c, cx - 0.13, hy - 0.05, 0.09, 0.08, '#15110f');
    rect(c, cx + 0.05, hy - 0.05, 0.09, 0.08, '#15110f');
    rect(c, cx - 0.1, hy - 0.03, 0.03, 0.03, '#d8d0a0');
    rect(c, cx + 0.08, hy - 0.03, 0.03, 0.03, '#d8d0a0');
    if (atk || (!mov && Math.sin(time * 2 + o.id) > 0.6))
      rect(c, cx - 0.07, hy + 0.08, 0.14, 0.08, '#2a1210');
    rect(c, cx + 0.02, hy + 0.1, 0.1, 0.04, K.ferida);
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
    desenhar,
    podeVer,
    get socoT() {
      return socoT;
    },
  };
})();

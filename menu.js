// Tela inicial: apelido, personagem, arma, offline ou online (ser host / procurar) e gráficos.
// O endereço com ?direto=1 pula esta tela (usado pelos testes).
const Menu = (() => {
  'use strict';
  const tela = $('menu'),
    aviso = $('menuAviso');
  let salvo = {};
  try {
    salvo = JSON.parse(localStorage.getItem('varzea.jogador') || '{}') || {};
  } catch {
    /* sem armazenamento */
  }
  meuPersonagem = Personagens.pegar(salvo.pers || 'xavier').id;
  $('apelido').value = typeof salvo.nome === 'string' ? salvo.nome.slice(0, 16) : '';
  const guardar = () => {
    try {
      localStorage.setItem(
        'varzea.jogador',
        JSON.stringify({ nome: $('apelido').value.trim(), pers: meuPersonagem, arma }),
      );
    } catch {
      /* segue sem salvar */
    }
  };
  const nome = () => $('apelido').value.trim() || Personagens.pegar(meuPersonagem).nome;

  // ------------------------------------------------------------ personagens
  const cartas = Personagens.LISTA.map((p) => {
    const b = document.createElement('button'),
      c = document.createElement('i');
    b.type = 'button';
    b.className = 'carta';
    c.className = 'retrato';
    Personagens.retrato(c, p.id);
    b.append(c, Object.assign(document.createElement('span'), { textContent: p.nome }));
    b.onclick = () => {
      meuPersonagem = p.id;
      guardar();
      marcar();
    };
    $('personagens').append(b);
    return { p, b, c };
  });
  const marcar = () => {
    for (const { p, b } of cartas) {
      b.classList.toggle('escolhido', p.id === meuPersonagem);
      b.setAttribute('aria-pressed', p.id === meuPersonagem);
    }
  };
  marcar();
  // o escolhido gira devagar
  setInterval(() => {
    if (!tela.open) return;
    for (const { p, c } of cartas)
      Personagens.retrato(c, p.id, p.id === meuPersonagem ? Math.floor(performance.now() / 130) % 24 : 2);
  }, 130);

  // ------------------------------------------------------------ arma do começo
  let arma = salvo.arma === 'pistola' ? 'pistola' : 'bastao';
  const armas = [...tela.querySelectorAll('[data-arma]')];
  function marcarArma() {
    for (const b of armas) b.setAttribute('aria-pressed', b.dataset.arma === arma);
  }
  for (const b of armas) {
    Mochila.pintar(b.querySelector('.icone'), b.dataset.arma);
    b.onclick = () => {
      arma = b.dataset.arma;
      guardar();
      marcarArma();
    };
  }
  marcarArma();
  let jaComecou = false; // a mochila só é enchida na primeira vez que se entra no jogo
  function comecar() {
    if (jaComecou) {
      if (Mochila.quantos(arma)) Mochila.equipar(arma);
      return;
    }
    jaComecou = true;
    Mochila.comecar(arma);
  }

  // ------------------------------------------------------------ páginas
  const paginas = ['inicio', 'online', 'procurar', 'graficos'];
  function pagina(p) {
    for (const n of paginas) $('pag-' + n).hidden = n !== p;
    aviso.textContent = '';
    aviso.classList.remove('ruim');
    if (p !== 'procurar') Sala.cancelarBusca();
    if (p === 'procurar') buscar();
    if (p === 'online') verServidor();
  }
  function dizer(t, ruim = false) {
    aviso.textContent = t;
    aviso.classList.toggle('ruim', ruim);
  }
  function abrir(p = 'inicio') {
    if ($('panel').open) $('panel').close();
    if ($('mochila').open) $('mochila').close();
    keys.clear();
    pagina(p);
    if (!tela.open) tela.showModal();
    if (Toque.ativo) document.activeElement?.blur(); // não abre o teclado do celular sozinho
  }
  function fechar() {
    Sala.cancelarBusca();
    if (tela.open) tela.close();
  }
  tela.addEventListener('cancel', (e) => {
    e.preventDefault();
    if ($('pag-inicio').hidden) pagina('inicio');
  });
  for (const b of tela.querySelectorAll('[data-pag]')) b.onclick = () => pagina(b.dataset.pag);

  $('jogarOffline').onclick = () => {
    guardar();
    if (__online.connected) __online.sair();
    comecar();
    fechar();
    avisarPlaca();
  };

  // ------------------------------------------------------------ online
  let ocupado = false;
  async function entrarCom(abrirCanal, texto) {
    if (ocupado) return;
    ocupado = true;
    guardar();
    tela.classList.add('ocupado');
    dizer(texto);
    let canal = null;
    try {
      if (__online.connected) __online.sair();
      canal = await abrirCanal();
      await __online.entrar(nome(), '', canal);
      comecar();
      fechar();
    } catch (e) {
      canal?.close?.();
      dizer(e.message, true);
    } finally {
      ocupado = false;
      tela.classList.remove('ocupado');
    }
  }
  $('serHost').onclick = () => entrarCom(() => Sala.hospedar(nome()), 'Abrindo sua sala...');

  async function buscar() {
    const l = $('salas');
    l.replaceChildren();
    dizer('Procurando salas abertas...');
    try {
      await Sala.procurar((s) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.append(
          Object.assign(document.createElement('strong'), { textContent: 'Mapa de ' + s.nome }),
          Object.assign(document.createElement('span'), { textContent: `${s.jogadores}/${s.max} jogando` }),
        );
        b.disabled = s.jogadores >= s.max;
        b.onclick = () => entrarCom(() => Sala.entrar(s.vaga), 'Entrando no mapa de ' + s.nome + '...');
        l.append(b);
      });
      if (!ocupado && !$('pag-procurar').hidden)
        dizer(
          l.children.length
            ? ''
            : 'Ninguém está com sala aberta agora. Peça para seu amigo clicar em "Ser host".',
        );
    } catch (e) {
      dizer(e.message, true);
    }
  }
  $('buscarDeNovo').onclick = buscar;

  // o servidor com contas (npm start) só aparece quando o jogo foi aberto por ele
  async function verServidor() {
    if (!/^http/.test(location.protocol) || /github\.io$/.test(location.hostname)) return;
    try {
      const r = await fetch('/health');
      if (r.ok && (await r.json()).ok) $('comConta').hidden = false;
    } catch {
      /* sem servidor */
    }
  }
  $('comConta').onclick = () => {
    guardar();
    comecar();
    fechar();
    __online.abrirConta();
  };

  // ------------------------------------------------------------ gráficos (no menu e na pausa)
  function avisarPlaca() {
    if (Graficos.v.visual === 'novo' && !Cenario3D.ativo())
      Mundo.aviso('O visual novo precisa de placa de vídeo. Ligue a aceleração gráfica do navegador.');
  }
  const linha = (texto, campo) => {
    const l = document.createElement('label');
    l.append(Object.assign(document.createElement('span'), { textContent: texto }), campo);
    return l;
  };
  function escolha(opcoes, valor, mudar) {
    const s = document.createElement('select');
    for (const [v, t] of opcoes) s.append(new Option(t, v));
    s.value = String(valor());
    s.onchange = () => {
      mudar(s.value);
      s.blur();
    };
    Graficos.aoMudar(() => (s.value = String(valor())));
    return s;
  }
  function montarOpcoes(caixa) {
    const v = Graficos.v,
      sn = [
        ['true', 'Ligado'],
        ['false', 'Desligado'],
      ];
    caixa.append(
      linha(
        'Visual',
        escolha(
          [
            ['novo', 'Novo (3D pixelado)'],
            ['anterior', 'Anterior (mais leve)'],
          ],
          () => v.visual,
          (x) => {
            Graficos.mudar({ visual: x });
            avisarPlaca();
          },
        ),
      ),
      linha(
        'Qualidade',
        escolha(
          Object.entries(Graficos.NIVEIS).map(([k, n]) => [k, n.nome]),
          () => v.nivel,
          (x) => Graficos.mudar({ nivel: x }),
        ),
      ),
      linha(
        'Sombras',
        escolha(
          sn,
          () => v.sombras,
          (x) => Graficos.mudar({ sombras: x === 'true' }),
        ),
      ),
      linha(
        'Iluminação',
        escolha(
          [
            [0, 'Simples'],
            [1, 'Boa'],
            [2, 'Completa'],
          ],
          () => v.luz,
          (x) => Graficos.mudar({ luz: Number(x) }),
        ),
      ),
      linha(
        'Limite de quadros',
        escolha(
          [
            [30, '30 FPS'],
            [60, '60 FPS'],
            [0, 'Sem limite'],
          ],
          () => v.fps,
          (x) => Graficos.mudar({ fps: Number(x) }),
        ),
      ),
      linha(
        'Mostrar FPS',
        escolha(
          sn,
          () => v.mostrarFps,
          (x) => Graficos.mudar({ mostrarFps: x === 'true' }),
        ),
      ),
      linha(
        'Câmera: lados',
        escolha(
          [
            [1, 'Normal'],
            [-1, 'Invertida'],
          ],
          () => v.ladoX,
          (x) => Graficos.mudar({ ladoX: Number(x) }),
        ),
      ),
      linha(
        'Câmera: cima e baixo',
        escolha(
          [
            [1, 'Normal'],
            [-1, 'Invertida'],
          ],
          () => v.ladoY,
          (x) => Graficos.mudar({ ladoY: Number(x) }),
        ),
      ),
      linha(
        'Som',
        escolha(
          [
            [0, 'Desligado'],
            [0.3, 'Baixo'],
            [0.6, 'Médio'],
            [1, 'Alto'],
          ],
          () => v.som,
          (x) => Graficos.mudar({ som: Number(x) }),
        ),
      ),
    );
  }
  montarOpcoes($('opcoes'));
  montarOpcoes($('opcoesMenu'));
  $('irMenu').onclick = () => abrir('inicio');

  // travando? avisa uma vez onde baixar a qualidade
  let baixos = 0;
  const vigia = setInterval(() => {
    if (tela.open || document.hidden) return;
    baixos = fpsMedido < 24 ? baixos + 1 : 0;
    if (baixos < 6 || Graficos.v.nivel === 'baixa') return;
    Mundo.aviso(
      Toque.dica(
        'Está travando? Aperte Esc e baixe a Qualidade.',
        'Está travando? Toque em pausa e baixe a Qualidade.',
      ),
    );
    clearInterval(vigia);
  }, 1000);

  if (!new URLSearchParams(location.search).has('direto')) abrir('inicio');
  return { abrir, fechar, aberto: () => tela.open };
})();

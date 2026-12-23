// Opções de gráficos: guarda a escolha de cada um no navegador.
// Carregado antes do jogo.js, que lê a resolução e o tamanho das sombras daqui.
const Graficos = (() => {
  'use strict';
  // escala: pixels da tela por pixel desenhado (maior = mais leve)
  // sombra: tamanho do mapa de sombras do sol
  // luz: 0 simples, 1 com sombras da lanterna e dos faróis, 2 também nos postes
  const NIVEIS = {
    baixa: { nome: 'Baixa', escala: 2.4, sombra: 768, sombras: false, luz: 0, fps: 30 },
    media: { nome: 'Média', escala: 1.6, sombra: 1024, sombras: true, luz: 1, fps: 60 },
    alta: { nome: 'Alta', escala: 1.25, sombra: 2048, sombras: true, luz: 2, fps: 60 },
    ultra: { nome: 'Ultra', escala: 1, sombra: 3072, sombras: true, luz: 2, fps: 0 },
  };
  let salvo = {};
  try {
    salvo = JSON.parse(localStorage.getItem('varzea.graficos') || '{}') || {};
  } catch {
    /* sem armazenamento: usa o padrão */
  }
  const nivel = Object.hasOwn(NIVEIS, salvo.nivel) ? salvo.nivel : 'media';
  // visual: 'novo' (cenario3d.js) ou 'anterior' (cena.js)
  const v = {
    ...NIVEIS[nivel],
    nivel,
    visual: salvo.visual === 'anterior' ? 'anterior' : 'novo',
    mostrarFps: !!salvo.mostrarFps,
    som: salvo.som ?? 0.6,
    // sentido de arrastar a câmera, com o mouse ou o dedo: 1 normal, -1 invertido
    ladoX: salvo.ladoX === -1 ? -1 : 1,
    ladoY: salvo.ladoY === -1 ? -1 : 1,
  };
  for (const k of ['sombras', 'luz', 'fps'])
    if (typeof salvo[k] === typeof v[k] && salvo.nivel === nivel) v[k] = salvo[k];
  if (!(v.som >= 0 && v.som <= 1)) v.som = 0.6;
  const ouvintes = [];
  function mudar(novo) {
    if (novo.nivel) Object.assign(v, NIVEIS[novo.nivel]);
    Object.assign(v, novo);
    try {
      const { nivel, visual, sombras, luz, fps, mostrarFps, som, ladoX, ladoY } = v;
      localStorage.setItem(
        'varzea.graficos',
        JSON.stringify({ nivel, visual, sombras, luz, fps, mostrarFps, som, ladoX, ladoY }),
      );
    } catch {
      /* segue sem salvar */
    }
    for (const f of ouvintes) f(v);
  }
  return { NIVEIS, v, mudar, aoMudar: (f) => ouvintes.push(f) };
})();

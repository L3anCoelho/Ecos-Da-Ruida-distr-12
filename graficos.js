// Opções de gráficos: guarda a escolha de cada um no navegador.
// Carregado antes do jogo.js, que lê a resolução e o detalhe das texturas daqui.
const Graficos = (() => {
  'use strict';
  // escala: pixels da tela por pixel desenhado (maior = mais leve)
  // textura: pixels por metro nas casas e no chão
  // luz: 0 simples, 1 com sombras da lanterna e dos faróis, 2 também nos postes
  const NIVEIS = {
    baixa: { nome: 'Baixa', escala: 2.4, textura: 5, sombras: false, luz: 0, fps: 30, folhas: 60 },
    media: { nome: 'Média', escala: 1.6, textura: 7, sombras: true, luz: 1, fps: 60, folhas: 100 },
    alta: { nome: 'Alta', escala: 1.25, textura: 10, sombras: true, luz: 2, fps: 60, folhas: 140 },
    ultra: { nome: 'Ultra', escala: 1, textura: 14, sombras: true, luz: 2, fps: 0, folhas: 180 },
  };
  let salvo = {};
  try {
    salvo = JSON.parse(localStorage.getItem('varzea.graficos') || '{}') || {};
  } catch {
    /* sem armazenamento: usa o padrão */
  }
  const nivel = Object.hasOwn(NIVEIS, salvo.nivel) ? salvo.nivel : 'media';
  const v = { ...NIVEIS[nivel], nivel, mostrarFps: !!salvo.mostrarFps, som: salvo.som ?? 0.6 };
  for (const k of ['sombras', 'luz', 'fps'])
    if (typeof salvo[k] === typeof v[k] && salvo.nivel === nivel) v[k] = salvo[k];
  if (!(v.som >= 0 && v.som <= 1)) v.som = 0.6;
  const ouvintes = [];
  function mudar(novo) {
    if (novo.nivel) Object.assign(v, NIVEIS[novo.nivel]);
    Object.assign(v, novo);
    try {
      const { nivel, sombras, luz, fps, mostrarFps, som } = v;
      localStorage.setItem('varzea.graficos', JSON.stringify({ nivel, sombras, luz, fps, mostrarFps, som }));
    } catch {
      /* segue sem salvar */
    }
    for (const f of ouvintes) f(v);
  }
  return { NIVEIS, v, mudar, aoMudar: (f) => ouvintes.push(f) };
})();

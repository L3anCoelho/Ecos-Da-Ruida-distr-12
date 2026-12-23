// Personagens que o jogador pode escolher.
// Com "folha": usa uma imagem com 8 linhas (direções) de 6 quadros de caminhada.
// Sem "folha": é desenhado pelo person() do jogo.js com as cores de "cores".
// Para incluir alguém novo, ponha a imagem na pasta personagens/ e some um item aqui.
const Personagens = (() => {
  'use strict';
  // linha da folha para cada direção na tela; as que faltam são espelhadas
  const LINHAS = {
    S: [0, false, 1],
    SO: [1, false, 3],
    O: [2, false, 5],
    NO: [5, false, 0],
    N: [4, false, 5],
    NE: [5, true, 0],
    L: [6, false, 2],
    SE: [1, true, 3],
  };
  const DIRECOES = ['L', 'SE', 'S', 'SO', 'O', 'NO', 'N', 'NE'];
  const LISTA = [
    { id: 'xavier', nome: 'Xavier', folha: 'personagens/xavier.png', w: 56, h: 80, altura: 1.95 },
    { id: 'sobrevivente', nome: 'Sobrevivente', cores: {} },
    {
      id: 'motoboy',
      nome: 'Motoboy',
      cores: {
        top: '#a83a30',
        dark: '#74261f',
        stripe: '#e0d6b4',
        hair: '#d8d4c4',
        leg: '#2b3a52',
        legD: '#1e2a3d',
        arm: '#a83a30',
        pack: '#c8452f',
      },
    },
    {
      id: 'enfermeira',
      nome: 'Enfermeira',
      cores: {
        top: '#dfe6e0',
        dark: '#b3c0b8',
        stripe: '#b8463c',
        skin: '#8f5f41',
        skinD: '#70482f',
        hair: '#241a18',
        leg: '#7fa3a0',
        legD: '#5f807d',
        arm: '#dfe6e0',
        pack: '#b8463c',
      },
    },
    {
      id: 'pedreiro',
      nome: 'Pedreiro',
      cores: {
        top: '#d98a2e',
        dark: '#a86520',
        stripe: '#e8dfa0',
        skin: '#a8734e',
        skinD: '#87593a',
        hair: '#e0c23c',
        leg: '#5a5648',
        legD: '#434034',
        arm: '#d98a2e',
        pack: '#4a4438',
      },
    },
    {
      id: 'estudante',
      nome: 'Estudante',
      cores: {
        top: '#3f6a94',
        dark: '#2c4d6e',
        stripe: '#e7e6d7',
        skin: '#d9a077',
        skinD: '#b57f58',
        hair: '#6b3f22',
        leg: '#3a3d45',
        legD: '#2a2c33',
        arm: '#3f6a94',
        pack: '#6e5470',
      },
    },
  ];
  for (const p of LISTA)
    if (p.folha) {
      p.img = new Image();
      p.img.src = p.folha;
    }
  const pegar = (id) => LISTA.find((p) => p.id === id) || LISTA[1];

  /** Desenha quem tem folha de sprites. Devolve false se a imagem ainda não chegou. */
  function desenhar(c, p, x, y, fx, fy, fase, andando, golpe) {
    if (!p.folha || !p.img.complete || !p.img.naturalWidth) return false;
    const setor = ((Math.round(Math.atan2(fy, fx) / (Math.PI / 4)) % 8) + 8) % 8;
    const [linha, espelho, parado] = LINHAS[DIRECOES[setor]];
    const quadro = andando ? Math.floor((fase / (Math.PI * 2)) * 6) % 6 : parado;
    const alt = (p.altura * p.h) / 74,
      larg = (alt * p.w) / p.h;
    c.save();
    c.translate(x + (golpe ? fx * 0.16 : 0), y + (golpe ? fy * 0.08 : 0));
    if (espelho) c.scale(-1, 1);
    c.imageSmoothingEnabled = c.getTransform().a * alt < p.h; // reduzido: suaviza; ampliado: pixel puro
    c.drawImage(p.img, quadro * p.w, linha * p.h, p.w, p.h, -larg / 2, -alt * (77 / 80), larg, alt);
    c.restore();
    if (golpe) {
      // rastro do golpe na frente do corpo
      c.strokeStyle = '#f3e6c4cc';
      c.lineWidth = 0.09;
      c.beginPath();
      const a = Math.atan2(fy * 0.6, fx);
      c.ellipse(x, y - 1.05, 0.85, 0.6, 0, a - 0.75, a + 0.75);
      c.stroke();
    }
    return true;
  }
  return { LISTA, pegar, desenhar };
})();

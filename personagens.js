// Personagens que o jogador pode escolher e a pose de cada boneco.
// "modelo" é a posição na lista "actors" do arte.js; "linha" é a linha dele na folha
// sprites/pessoas.png (retratos), gerada pelo tools/sprites.py na mesma ordem.
const Personagens = (() => {
  'use strict';
  const LISTA = [
    { id: 'xavier', nome: 'Xavier', modelo: 0, sprites: true }, // desenhado pelo xavier-sprites.js,
    { id: 'leandro', nome: 'Leandro', modelo: 1 },
    { id: 'motoboy', nome: 'Motoboy', modelo: 11 },
    { id: 'enfermeira', nome: 'Enfermeira', modelo: 3 },
    { id: 'pedreiro', nome: 'Pedreiro', modelo: 10 },
    { id: 'estudante', nome: 'Estudante', modelo: 9 },
    { id: 'sobrevivente', nome: 'Mecânico', modelo: 2 },
    { id: 'corredora', nome: 'Corredora', modelo: 5 },
  ].map((p, linha) => ({ ...p, linha, altura: art.actors[p.modelo][1] }));
  const pegar = (id) => LISTA.find((p) => p.id === id) || LISTA[0];

  /** Mostra o retrato num elemento da página. "angulo" vai de 0 a 23 (0 = de frente). */
  function retrato(el, id, angulo = 2) {
    const p = pegar(id);
    if (p.sprites) {
      el.style.background = `url(${XavierSprites.retrato(angulo)}) center / contain no-repeat`;
      return;
    }
    el.style.background = '';
    el.style.backgroundImage = 'url(sprites/pessoas.png)';
    el.style.backgroundSize = `2400% ${LISTA.length * 100}%`;
    el.style.backgroundPosition = `${(angulo / 23) * 100}% ${(p.linha / (LISTA.length - 1)) * 100}%`;
  }

  /**
   * Boneco pronto para a cena. o: { x, y, z, fx, fy, pers, moving, run, ph, arma, golpe
   * (0 a 1, ou null), mira, luz, mao (carga nos braços), ferido }.
   */
  function objetos(o) {
    const p = pegar(o.pers),
      altura = p.altura,
      item = o.mao ? '' : art.objects[o.arma] ? o.arma : '';
    const s = o.moving ? Math.sin(o.ph) : 0,
      passada = o.run ? 0.85 : 0.52;
    let dir = -s * passada * 0.8, // braço direito acompanha a perna esquerda
      esq = s * passada * 0.8;
    if (!o.moving) dir = esq = Math.sin(time * 2.1 + (o.id || 0)) * 0.035;
    if (o.mao) dir = esq = 1.25 + s * 0.05;
    else if (item === 'pistola') {
      dir = o.mira ? 1.55 : 0.5 + dir * 0.4;
      if (o.mira) esq = 1.35;
      if (o.golpe !== null) dir += (1 - o.golpe) * 0.35;
    } else {
      if (o.luz && (item === 'lanterna' || !item)) dir = 1.2;
      if (o.golpe !== null) dir = 2.7 - o.golpe * 2.3;
    }
    const base = {
      x: o.x,
      y: o.y,
      z: (o.z || 0) + (o.moving ? Math.abs(s) * (o.run ? 0.06 : 0.03) : 0),
      a: Math.atan2(-o.fx, o.fy),
      ossos: [s * passada, -s * passada, dir, esq],
      corpo: [altura * 0.46, altura * 0.7, o.run && o.moving ? 0.2 : o.golpe !== null ? 0.12 : 0, 0],
      tinta: o.ferido ? [0.75, 0.15, 0.1, 0.35] : null,
    };
    const l = [{ ...base, m: Cena.modelo(`gente-${p.modelo}-${item}`, () => art.actor(p.modelo, { item })) }];
    if (p.sprites) {
      // o corpo em 3D só faz a sombra; quem aparece é a imagem montada com os sprites
      l[0].fora = l[0].soSombra = true;
      const ataca = o.golpe !== null && o.golpe !== undefined;
      let bracos = null;
      if (o.mao)
        bracos = [[1.05, 0.5], [1.05, 0.5]]; // prettier-ignore
      else if (item === 'pistola' && (o.mira || ataca))
        bracos = [[1.3, 0.15, 0.35], [dir, 0]]; // prettier-ignore
      else if (ataca) bracos = [null, [dir, 0.25]];
      else if (o.luz && (item === 'lanterna' || !item)) bracos = [null, [0.75, 0.55]];
      l.push({
        foto: {
          id: o.id ?? 'eu',
          fx: o.fx,
          fy: o.fy,
          x: o.x,
          y: o.y,
          modo: !o.moving ? 'parado' : o.run ? 'correndo' : 'andando',
          fase: o.moving ? o.ph / (Math.PI * 2) : time * 0.33,
          bracos,
          item: o.mao ? '' : o.luz && !item ? 'lanterna' : item,
        },
        x: o.x,
        y: o.y,
        z: o.z || 0,
        ferido: o.ferido ? 0.45 : 0,
      });
    }
    if (o.mao)
      l.push({
        m: Cena.modelo('carga-' + o.mao, () => art.carga(o.mao)),
        x: o.x + o.fx * 0.42,
        y: o.y + o.fy * 0.42,
        z: (o.z || 0) + altura * 0.5,
        a: base.a,
        escala: 0.72,
      });
    return l;
  }
  return { LISTA, pegar, retrato, objetos };
})();
let meuPersonagem = 'xavier';

// Terceira pessoa: a câmera atrás do ombro do sobrevivente (ou atrás do carro), a que o jogo usa
// quando não se está em primeira pessoa (olhos.js) nem na cabine (cabine.js).
// A direção é a "orbitaAlvo", a altura é a "inclinaAlvo" e a distância sai do "zoom", do jogo.js.
const Terceira = (() => {
  'use strict';
  const CAMPO = 1.02,
    FOLGA = 0.22; // espaço entre a câmera e a parede
  let dist = 3,
    z = 1.5,
    rumo = null,
    casaAntes = null,
    mexeu = -1e9,
    antes = [0, 0],
    olho = [0, 0, 0],
    perto = false;

  const ativa = () => !$('menu').open && !Cabine.ativa() && !Olhos.ativa();
  const frente = () => [Math.sin(orbitaAlvo), -Math.cos(orbitaAlvo)];
  /** Vira a câmera (radianos). Mesmos sentidos de arrastar das outras. */
  function virar(dx, dy = 0) {
    mexeu = performance.now();
    orbitaAlvo += dx;
    inclinaAlvo = Math.max(Cena.INCLINA.min, Math.min(Cena.INCLINA.max, inclinaAlvo - dy));
  }
  /** Tem parede, telhado, carro ou chão neste ponto? */
  function cheio(x, y, alto, chao, vizinhos, carro) {
    if (alto < chao + 0.2) return true;
    if (indoors)
      return (
        alto > 2.55 ||
        !inside(indoors.p, x, y) ||
        nearest([...indoors.p, indoors.p[0]], x, y).d < FOLGA + 0.06 ||
        room.moveis.some((o) => {
          if (o.tipo !== 'parede') return false;
          const [u, v] = room.dentro(x, y);
          return Math.abs(u - o.u) < o.w / 2 + FOLGA && Math.abs(v - o.v) < o.l / 2 + FOLGA;
        })
      );
    return vizinhos.some((o) =>
      o.type === 'house'
        ? alto < o.h + 0.9 && (inside(o.p, x, y) || nearest([...o.p, o.p[0]], x, y).d < FOLGA)
        : o.m &&
          o !== carro &&
          alto < o.m.alt + 0.2 &&
          Math.abs((x - o.x) * o.dx + (y - o.y) * o.dy) < o.m.a + FOLGA &&
          Math.abs((y - o.y) * o.dx - (x - o.x) * o.dy) < o.m.l + FOLGA,
    );
  }
  /** Quem entra está de costas para a parede: vira para o lado mais próximo em que a câmera cabe. */
  function abrirEspaco() {
    const base = orbitaAlvo;
    let melhor = 0;
    for (const g of [0, 0.4, -0.4, 0.8, -0.8, 1.2, -1.2, 1.6, -1.6, 2.1, -2.1, 2.6, -2.6]) {
      let d = 0.1;
      while (d < 2 && !cheio(player.x - Math.sin(base + g) * d, player.y + Math.cos(base + g) * d, 1.8, 0.1)) d += 0.1; // prettier-ignore
      if (d <= melhor + 0.15) continue;
      melhor = d;
      orbitaAlvo = base + g;
      if (d >= 1.7) return;
    }
  }
  function mirar(dt) {
    const carro = Mundo.carro(),
      p = carro || player,
      novo = window.Cenario3D?.ativo(),
      relevo = (x, y) => (indoors ? 0.1 : novo ? Cenario3D.altura(x, y) : 0);
    // ao entrar ou sair de casa a câmera vira junto com o boneco
    if (indoors !== casaAntes) {
      orbitaAlvo = Math.atan2(face[0], -face[1]);
      rumo = null;
      casaAntes = indoors;
      if (indoors) abrirEspaco();
    }
    // dirigindo, volta sozinha para trás do carro
    if (carro && carro.v > 2 && performance.now() - mexeu > 1500) {
      const d = Math.atan2(carro.dx, -carro.dy) - orbitaAlvo;
      orbitaAlvo += Math.atan2(Math.sin(d), Math.cos(d)) * Math.min(1, dt * 2.6);
    }
    if (rumo === null || Math.abs(orbitaAlvo - rumo) > 3) rumo = orbitaAlvo;
    rumo += (orbitaAlvo - rumo) * (1 - Math.exp(-dt * 28));
    const a = Cena.camera;
    a.inclina += (inclinaAlvo - a.inclina) * (1 - Math.exp(-dt * 28));
    const alto = relevo(p.x, p.y) + (carro ? carro.m.alt + 0.35 : 1.62);
    // viajou pelo mapa ou voltou ao começo: a câmera já aparece no lugar
    const saltou = Math.hypot(p.x - antes[0], p.y - antes[1]) > 8;
    antes = [p.x, p.y];
    z = saltou || Math.abs(alto - z) > 3 ? alto : z + (alto - z) * Math.min(1, dt * 10);
    const s = Math.sin(rumo),
      c = Math.cos(rumo),
      ci = Math.cos(a.inclina),
      D = [s * ci, -c * ci, -Math.sin(a.inclina)],
      quero = ((carro ? carro.m.a * 1.7 + 2.6 : indoors ? 2.5 : 3.9) * 36 * (1 + abertura * 0.4)) / zoom,
      vizinhos = indoors ? [] : nearby(box([[p.x - quero - 1, p.y - quero - 1], [p.x + quero + 1, p.y + quero + 1]])), // prettier-ignore
      bate = (x, y, h) => cheio(x, y, h, relevo(x, y), vizinhos, carro);
    // primeiro para o lado do ombro, depois para trás, parando antes da parede
    const ombro = carro ? 0 : 0.5 * Math.min(1, a.largura / a.altura);
    let lado = 0;
    while (lado < ombro && !bate(p.x + c * (lado + 0.1), p.y + s * (lado + 0.1), z)) lado += 0.1;
    const x = p.x + c * lado,
      y = p.y + s * lado;
    let livre = 0.1;
    while (livre < quero && !bate(x - D[0] * livre, y - D[1] * livre, z - D[2] * livre)) livre += 0.12;
    livre = Math.min(livre, quero) - 0.1;
    dist = livre < dist || saltou ? livre : dist + (livre - dist) * Math.min(1, dt * 6);
    olho = [x - D[0] * dist, y - D[1] * dist, z - D[2] * dist];
    perto = !carro && dist < 0.75;
    Cena.primeiraPessoa(olho, rumo, -a.inclina, CAMPO, Graficos.v.luz ? 62 : 44, 0.12);
  }
  /** Quanto um ponto do mapa está longe da mira: { lado, alto (contado do chão) }. */
  function naMira(x, y) {
    const [fx, fy] = frente(),
      dx = x - olho[0],
      dy = y - olho[1],
      d = Math.max(0, dx * fx + dy * fy),
      chao = z - 1.62;
    return { lado: Math.abs(dx * fy - dy * fx), alto: olho[2] - chao - Math.tan(inclinaAlvo) * d };
  }
  /** Direção do boneco até o ponto que está na mira, a "d" metros da câmera. */
  function ate(d) {
    const [fx, fy] = frente(),
      dx = olho[0] + fx * d - player.x,
      dy = olho[1] + fy * d - player.y,
      n = Math.hypot(dx, dy) || 1;
    return [dx / n, dy / n];
  }
  return {
    ativa,
    frente,
    virar,
    mirar,
    naMira,
    ate,
    /** Câmera colada no boneco (encostada na parede): ele não aparece, só a sombra. */
    get colada() {
      return perto;
    },
  };
})();

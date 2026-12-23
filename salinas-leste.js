// Salinas, trecho da varanda amarela até a esquina. Panoramas de março de 2025
// rotulados 134, 113 e 108. As divisões do muro são visuais, sem numeração inferida.
function desenharSalinasLeste(c, o, bearing, Y) {
  if (o.id !== 5400 || bearing !== -1) return;
  // A garagem ocupa os primeiros metros da mesma cobertura.
  const inicio = [289.2, -29.5];
  const fim = [303.7, -16.4];
  const largura = Math.hypot(fim[0] - inicio[0], fim[1] - inicio[1]);
  const dx = (fim[0] - inicio[0]) / largura;
  const dy = (fim[1] - inicio[1]) / largura;
  const pt = ([u, v, z]) => [
    bearing * (inicio[0] + u * dx + v * dy),
    bearing * Y * (inicio[1] + u * dy - v * dx) - z,
  ];
  const face = (coords, color) => polygon(c, coords.map(pt), color);
  const traco = (coords, color, width) => line(c, coords.map(pt), color, width);
  function painel(x, y, z, w, h, cor) {
    face(
      [
        [x, y, z],
        [x + w, y, z],
        [x + w, y, z + h],
        [x, y, z + h],
      ],
      cor,
    );
  }
  const limiteMuro = largura - 3.25;
  painel(0, -0.95, 0, largura, 2.96, '#b19b4e');
  for (const centro of [2.1, 5.5, 8.9, 12.2, 15.2]) {
    const arco = [
      [centro - 0.66, -0.92, 0.78],
      [centro + 0.66, -0.92, 0.78],
    ];
    for (let i = 0; i <= 10; i++) {
      const ang = (Math.PI * i) / 10;
      arco.push([centro + 0.66 * Math.cos(ang), -0.92, 1.77 + 0.35 * Math.sin(ang)]);
    }
    face(arco, '#514338');
    for (let v = -0.5; v < 0.6; v += 0.19)
      traco(
        [
          [centro + v, -0.89, 0.78],
          [centro + v, -0.89, 1.9],
        ],
        '#352f2b',
        0.045,
      );
  }
  painel(0, 0.08, 0, limiteMuro, 1.68, '#85838a');
  painel(0, 0.09, 1.62, limiteMuro, 0.15, '#d2cfc3');
  for (let u = 0; u < limiteMuro; u += 3.28) painel(u, 0.11, 0, 0.16, 1.7, '#c4c3bb');
  for (let u = 0.12; u < largura; u += 0.2) {
    const loja = u >= limiteMuro;
    traco(
      [
        [u, 0.13, loja ? 0.05 : 1.74],
        [u, 0.13, 2.72],
      ],
      loja ? '#716b61' : '#625b51',
      0.056,
    );
    if (loja)
      traco(
        [
          [u, 0.13, 2.25],
          [u + 0.085, 0.13, 2.43],
          [u + 0.18, 0.13, 2.25],
        ],
        '#8d8779',
        0.035,
      );
  }
  traco(
    [
      [limiteMuro, 0.14, 0.45],
      [largura, 0.14, 0.45],
    ],
    '#6d6a63',
    0.08,
  );
  face(
    [
      [0, -3.5, 3.48],
      [largura, -3.5, 3.48],
      [largura, 0.4, 2.78],
      [0, 0.4, 2.78],
    ],
    '#ad755b',
  );
  for (let u = 0.08; u < largura; u += 0.235)
    traco(
      [
        [u, -3.5, 3.51],
        [u, 0.4, 2.81],
      ],
      '#c69572',
      0.085,
    );
  for (let v = -3.3; v < 0.41; v += 0.43) {
    const h = 3.48 - ((v + 3.5) * 0.7) / 3.9;
    traco(
      [
        [0, v, h + 0.01],
        [largura, v, h + 0.01],
      ],
      '#965f4b',
      0.04,
    );
  }
}

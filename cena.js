// Cena 3D (WebGL2): câmera, quadras da cidade, sombra do sol, luzes da noite e modelos.
// Não sabe nada das regras do jogo: o jogo.js diz o que desenhar em cada quadro.
// Sistema: x para leste, y para o sul e z para cima, em metros, como no bairro.js.
const Cena = (() => {
  'use strict';
  const tela = document.getElementById('scene');
  const gl = tela.getContext('webgl2', {
    antialias: false,
    alpha: true, // transparente só quando o cenario3d.js desenha a rua atrás do carro visto por dentro
    powerPreference: 'high-performance',
  });
  const MAX_LUZES = 24,
    RAIOS = 256, // direções medidas em volta de cada luz para saber onde há parede
    ABERTURA = 0.42; // campo de visão vertical (rad): lente longa, como na TV

  // Céu visto de dentro do carro: nuvens, sol, lua e estrelas. O cenario3d.js usa o mesmo.
  const GLSL_CEU = /* glsl */ `
  float acaso(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 4375.85); }
  float ruido(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3. - 2. * f);
    return mix(mix(acaso(i), acaso(i + vec2(1, 0)), f.x), mix(acaso(i + vec2(0, 1)), acaso(i + 1.), f.x), f.y);
  }
  vec3 pintarCeu(vec3 d, vec3 ceu, vec3 sol, float noite, float tempo) {
    float alto = max(0., d.z), degrau = floor(sqrt(alto) * 22.) / 22.;
    vec3 cor = mix(ceu * 1.08, ceu * vec3(.55, .78, 1.08), degrau);
    float perto = dot(d, sol);
    cor += mix(vec3(1., .72, .4), vec3(.5, .55, .7), noite) * (step(.9985, perto) * .8 + pow(max(perto, 0.), 40.) * .16);
    if (d.z > .02) {
      vec2 p = floor(d.xy / (d.z + .12) * 26.) / 26. + tempo * .004;
      float n = ruido(p * 1.6) * .6 + ruido(p * 4.1) * .28 + ruido(p * 9.) * .12;
      cor = mix(cor, mix(ceu * 1.45 + .06, ceu * 1.3, step(n, .62)), step(.55, n) * smoothstep(.02, .2, d.z) * .75);
      vec2 e = floor(d.xy / (d.z + .4) * 90.);
      vec3 h = fract(vec3(e.xyx) * .1031); // sorteio sem desenho repetido
      h += dot(h, h.yzx + 33.33);
      cor += step(.995, fract((h.x + h.y) * h.z)) * step(n, .55) * noite * (.3 + .5 * fract(h.x * 9.));
    }
    return cor;
  }`;

  // ------------------------------------------------------------ câmera
  // orbita: para que lado olha. inclina: altura da câmera (0 = rente ao chão).
  const camera = { x: 0, y: 0, z: 1, orbita: 3.78, inclina: 0.74, dist: 60, largura: 1, altura: 1 };
  const INCLINA = { min: -0.7, max: 1.3 };
  let R = [1, 0, 0],
    U = [0, 0, 1],
    D = [0, -1, 0],
    olho = [0, 0, 0],
    tanY = Math.tan(ABERTURA / 2),
    tanX = 1;
  /** zoom: pixels da página por metro no ponto focado. */
  function mirar(x, y, z, zoom) {
    dentroDoCarro = false;
    tanY = Math.tan(ABERTURA / 2);
    const a = camera,
      c = Math.cos(a.orbita),
      s = Math.sin(a.orbita),
      ci = Math.cos(a.inclina),
      si = Math.sin(a.inclina);
    Object.assign(a, { x, y, z, dist: a.altura / 2 / zoom / tanY });
    longe = Math.min(420, a.dist * 3.2 + 60);
    tanX = (tanY * a.largura) / a.altura;
    R = [c, s, 0];
    D = [s * ci, -c * ci, -si];
    U = [s * si, -c * si, ci];
    // o foco fica um pouco abaixo do meio da tela
    const sobe = a.dist * tanY * 0.08;
    olho = [x, y, z].map((v, i) => v - D[i] * a.dist + U[i] * sobe);
  }
  const ponto = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  /** Onde um ponto do mapa aparece na página: [x, y, distância]. */
  function naTela(x, y, z = 0) {
    const v = [x - olho[0], y - olho[1], z - olho[2]],
      d = Math.max(0.1, ponto(v, D));
    return [
      (0.5 + ponto(v, R) / d / tanX / 2) * camera.largura,
      (0.5 - ponto(v, U) / d / tanY / 2) * camera.altura,
      d,
    ];
  }
  /** Ponto do chão que está embaixo de um pixel da página. */
  function noChao(px, py, z = 0) {
    const a = ((px / camera.largura) * 2 - 1) * tanX,
      b = (1 - (py / camera.altura) * 2) * tanY,
      v = D.map((d, i) => d + R[i] * a + U[i] * b),
      t = v[2] < -0.02 ? (z - olho[2]) / v[2] : 400;
    return [olho[0] + v[0] * t, olho[1] + v[1] * t];
  }
  /** A esfera aparece na tela? */
  function visivel(x, y, z, raio) {
    const v = [x - olho[0], y - olho[1], z - olho[2]],
      d = ponto(v, D);
    if (d < -raio || d > longe + raio) return false;
    return (
      Math.abs(ponto(v, R)) < Math.max(0, d) * tanX + raio * Math.hypot(1, tanX) &&
      Math.abs(ponto(v, U)) < Math.max(0, d) * tanY + raio * 1.1
    );
  }
  let longe = 300,
    dentroDoCarro = false,
    rente = 0.35; // a menor distância que aparece em primeira pessoa
  /**
   * Câmera na cabeça de alguém: olho [x, y, z], para que lado olha (como a orbita), quanto
   * levanta o olhar, campo de visão vertical e alcance (vale como a distância da outra câmera).
   */
  function primeiraPessoa(de, rumo, sobe, campo, alcance, perto = 0.35) {
    const a = camera,
      c = Math.cos(rumo),
      s = Math.sin(rumo),
      cs = Math.cos(sobe),
      ss = Math.sin(sobe),
      proporcao = a.largura / a.altura;
    dentroDoCarro = true;
    rente = perto;
    longe = Math.min(420, alcance * 3.2 + 60);
    olho = de;
    Object.assign(a, { x: de[0], y: de[1], z: de[2], dist: alcance, orbita: rumo });
    // celular em pé: abre mais, senão só se vê o volante
    tanY = Math.max(Math.tan(campo / 2), 0.5 / proporcao);
    tanX = tanY * proporcao;
    R = [c, s, 0];
    D = [s * cs, -c * cs, ss];
    U = [-s * ss, c * ss, cs];
  }

  const api = {
    gl,
    camera,
    GLSL_CEU,
    INCLINA,
    mirar,
    primeiraPessoa,
    naTela,
    noChao,
    visivel,
    MAX_LUZES,
    RAIOS,
    ok: !!gl,
  };
  if (!gl)
    return {
      ...api,
      desenhar() {},
      medir() {},
      modelo() {},
      modeloProprio() {},
      esquecer() {},
      quadras: 0,
      frente: D,
    };

  // ------------------------------------------------------------ programas
  const VERTICE = `#version 300 es
  precision highp float;
  layout(location=0) in vec3 pos;
  layout(location=1) in vec4 cor;
  layout(location=2) in float extra; // material + 16 * osso
  uniform mat4 visao, luzSol;
  uniform vec4 lugar;   // x, y, z, escala
  uniform vec2 giro;    // cosseno e seno
  uniform vec4 ossos;   // pernas e braços (rad)
  uniform vec4 corpo;   // quadril, ombro, inclinação, queda
  uniform vec4 eixos[5]; // peças do carro por dentro (ossos 5 a 9): pivô e inclinação
  uniform vec2 giros[5]; // giro de frente e tombo de cada uma
  out vec3 mundo, local;
  out vec4 noSol;
  flat out vec3 base;
  flat out float estilo;
  void vira(inout vec3 p, float z, float a) {
    float c = cos(a), s = sin(a), h = p.z - z;
    p.yz = vec2(p.y * c - h * s, z + h * c + p.y * s);
  }
  void main() {
    vec3 p = pos;
    float osso = floor(extra / 16.);
    estilo = extra - osso * 16.;
    if (osso > .5 && osso < 4.5) {
      int i = int(osso) - 1;
      vira(p, i < 2 ? corpo.x : corpo.y, ossos[i]);
    }
    if (osso > 4.5) {
      int i = int(osso) - 5;
      float c = cos(giros[i].x), s = sin(giros[i].x);
      p -= eixos[i].xyz;
      p.xz = vec2(p.x * c - p.z * s, p.x * s + p.z * c);
      vira(p, 0., -eixos[i].w - giros[i].y);
      p += eixos[i].xyz;
    }
    if ((osso < .5 || osso > 2.5) && corpo.z != 0.) vira(p, corpo.x, -corpo.z);
    if (corpo.w != 0.) { vira(p, .1, corpo.w); p.z += abs(corpo.w) * .06; }
    p *= lugar.w;
    mundo = vec3(p.x * giro.x - p.y * giro.y, p.x * giro.y + p.y * giro.x, p.z) + lugar.xyz;
    local = pos;
    base = cor.rgb;
    noSol = luzSol * vec4(mundo, 1.);
    gl_Position = visao * vec4(mundo, 1.);
  }`;
  const CORES = `#version 300 es
  precision highp float;
  precision highp sampler2DShadow;
  in vec3 mundo, local;
  in vec4 noSol;
  flat in vec3 base;
  flat in float estilo;
  uniform sampler2DShadow sombra;
  uniform highp sampler2D paredes;
  uniform vec3 ambiente, sol, olho, frente, ceu;
  uniform vec4 recorte;  // centro e raio na tela, distância do foco
  uniform vec4 tinta;
  uniform vec3 ajuste;   // força da sombra, tem mapa de sombra, tempo
  uniform float noite, neblina, passoSombra, recorta, nevoa;
  uniform int luzes;
  uniform vec4 luzA[${MAX_LUZES}]; // posição e alcance
  uniform vec4 luzB[${MAX_LUZES}]; // cor e abertura do facho (cosseno; -2 = todos os lados)
  uniform vec3 luzC[${MAX_LUZES}]; // direção do facho e linha no mapa de paredes (-1 = nenhuma)
  out vec4 saida;
  float acaso(vec3 p) { return fract(sin(dot(p, vec3(17.37, 61.99, 37.81))) * 1847.35); }
  float xadrez(vec2 p) {
    ivec2 q = ivec2(p) & 3;
    int m[16] = int[16](0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5);
    return (float(m[q.y * 4 + q.x]) + .5) / 16.;
  }
  float textura(vec3 l) {
    // o grão some de longe para a imagem não tremer
    float fino = 1. - smoothstep(.03, .11, max(fwidth(l.x) + fwidth(l.y), fwidth(l.z)));
    vec3 p = floor(l * 24.);
    float grao = (acaso(p) * .13 - .06) * fino, tempo = acaso(floor(l * 3.8)) * .078 - .031;
    float t = grao + tempo;
    if (estilo > 1.5 && estilo < 2.5) {
      float u = fract((l.x + l.y) * 3.35), v = fract((l.x - l.y) * 4.4 + step(.5, u) * .5);
      t += (u < .12 ? -.10 : v < .10 ? -.06 : .025) * fino;
    } else if (estilo > 2.5 && estilo < 3.5) {
      t = .035 + step(.7, fract((p.x + p.y + p.z) * .088)) * .11 * fino + grao * .25;
    } else if (estilo > 3.5 && estilo < 4.5) {
      vec2 a = l.xy + vec2(ajuste.z * .25, sin(ajuste.z * .4 + l.y) * .1);
      t = tempo + step(.82, fract(a.x * .45 + floor(a.y * 5.) * .093 + acaso(vec3(floor(a * 5.), 1.)) * .15)) * .126;
    } else if (estilo > 4.5 && estilo < 5.5) {
      t += acaso(floor(l * 1.7)) * .13 - .063;
    } else if (estilo > 5.5 && estilo < 6.5) {
      vec2 q = fract(l.xy * 2.1);
      t += min(q.x, q.y) < .07 ? -.105 * fino : .01;
    } else if (estilo > 6.5 && estilo < 7.5) {
      // asfalto: remendos e manchas
      t += (acaso(vec3(floor(l.xy * .55), 3.)) * .05 - .025) + step(.93, acaso(vec3(floor(l.xy * 1.3), 7.))) * -.08;
    } else if (estilo > 7.5 && estilo < 8.5) {
      float fila = floor(l.z * 5.);
      t += (fract(l.z * 5.) < .10 || fract((l.x + l.y) * 3. + fila * .5) < .08 ? -.13 : .035) * fino;
    } else if (estilo > 8.5) {
      // por dentro do carro: grão miúdo, visto de perto
      t = (acaso(floor(l * 90.)) * .09 - .045) * (1. - smoothstep(.008, .03, max(fwidth(l.x) + fwidth(l.y), fwidth(l.z))));
    }
    return t;
  }
  float pegaSol(vec3 n) {
    if (ajuste.y < .5) return 1.;
    vec3 q = noSol.xyz * .5 + .5;
    if (any(lessThan(q, vec3(0.))) || any(greaterThan(q, vec3(1.)))) return 1.;
    float s = 0.;
    for (int i = 0; i < 4; i++)
      s += texture(sombra, vec3(q.xy + (vec2(i & 1, i >> 1) - .5) * passoSombra * 1.4, q.z));
    return s * .25;
  }
  void main() {
    float fundo = dot(mundo - olho, frente);
    if (recorta > .5 && recorte.z > 1. && fundo < recorte.w && mundo.z > .3) {
      float d = length(gl_FragCoord.xy - recorte.xy) / recorte.z;
      if (d < .82 || (d < 1. && xadrez(gl_FragCoord.xy) > (d - .82) / .18)) discard;
    }
    vec3 cor = pow(base, vec3(.94));
    if (estilo > 9.5) {
      saida = vec4(mix(cor * .55, cor * 1.15, noite), 1.);
      return;
    }
    vec3 n = normalize(cross(dFdx(mundo), dFdy(mundo)));
    if (dot(n, mundo - olho) > 0.) n = -n;
    float t = textura(local);
    cor = cor * (1. + t) + t * .19;
    float bate = smoothstep(-.02, .3, dot(n, sol));
    vec3 luz = ambiente * (1. - ajuste.x * (1. - min(bate, bate > 0. ? pegaSol(n) : 0.)));
    for (int i = 0; i < luzes; i++) {
      vec3 v = luzA[i].xyz - mundo;
      float d = length(v), alcance = luzA[i].w;
      if (d > alcance) continue;
      float f = 1. - d / alcance;
      f *= f * (1. + 1.2 * f);
      f *= .35 + .65 * max(0., dot(n, v / max(d, .05)));
      vec2 plano = -v.xy;
      float dp = max(length(plano), .001);
      if (luzB[i].w > -1.5) {
        float abre = dot(plano / dp, luzC[i].xy);
        f *= smoothstep(luzB[i].w, mix(luzB[i].w, 1., .45), abre) * smoothstep(3.6, 1.6, mundo.z) * 1.9;
      }
      if (luzC[i].z > -.5) {
        float a = (atan(plano.y, plano.x) / 6.2831853 + .5) * ${RAIOS}. - .5;
        int k = int(floor(a)) & ${RAIOS - 1}, linha = int(luzC[i].z);
        float p0 = texelFetch(paredes, ivec2(k, linha), 0).r,
          p1 = texelFetch(paredes, ivec2((k + 1) & ${RAIOS - 1}, linha), 0).r;
        f *= mix(step(dp, p0 + .3), step(dp, p1 + .3), fract(a));
      }
      luz += luzB[i].rgb * f;
    }
    vec3 sobra = max(luz - 1., 0.); // luz forte clareia sem estourar em branco
    cor *= min(luz, vec3(1.)) + sobra / (1. + sobra * 1.7);
    cor = mix(cor, tinta.rgb, tinta.a);
    cor = mix(cor, ceu, smoothstep(neblina, neblina * 2.4, fundo) * nevoa);
    saida = vec4(cor, 1.);
  }`;
  const VAZIO = `#version 300 es
  precision mediump float;
  void main() {}`;
  const BRILHO_V = `#version 300 es
  precision highp float;
  layout(location=0) in vec4 p; // posição e tamanho em metros
  layout(location=1) in vec4 c;
  uniform mat4 visao;
  uniform float alto;
  out vec4 cor;
  void main() {
    gl_Position = visao * vec4(p.xyz, 1.);
    gl_PointSize = min(240., alto * p.w / gl_Position.w);
    cor = c;
  }`;
  const BRILHO_F = `#version 300 es
  precision mediump float;
  in vec4 cor;
  out vec4 saida;
  void main() {
    float d = length(gl_PointCoord - .5) * 2., f = max(0., 1. - d);
    saida = vec4(cor.rgb * cor.a * f * f, 1.);
  }`;
  // Céu de verdade, só para quem olha de dentro do carro: horizonte, nuvens, sol e estrelas.
  const CEU_V = `#version 300 es
  precision highp float;
  uniform vec3 direita, cima, frente;
  out vec3 raio;
  void main() {
    vec2 p = vec2(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1.);
    raio = frente + direita * p.x + cima * p.y;
    gl_Position = vec4(p, 0., 1.);
  }`;
  const CEU_F = `#version 300 es
  precision highp float;
  in vec3 raio;
  uniform vec3 ceu, sol;
  uniform float noite, tempo;
  out vec4 saida;
  ${GLSL_CEU}
  void main() { saida = vec4(pintarCeu(normalize(raio), ceu, sol, noite, tempo), 1.); }`;
  function programa(vs, fs) {
    const p = gl.createProgram();
    for (const [tipo, fonte] of [
      [gl.VERTEX_SHADER, vs],
      [gl.FRAGMENT_SHADER, fs],
    ]) {
      const s = gl.createShader(tipo);
      gl.shaderSource(s, fonte);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {};
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
      const nome = gl.getActiveUniform(p, i).name.replace('[0]', '');
      u[nome] = gl.getUniformLocation(p, nome);
    }
    return { p, u };
  }
  const cores = programa(VERTICE, CORES),
    fundura = programa(VERTICE, VAZIO),
    brilho = programa(BRILHO_V, BRILHO_F),
    abobada = programa(CEU_V, CEU_F),
    vaoVazio = gl.createVertexArray();
  gl.enable(gl.DEPTH_TEST);
  gl.depthFunc(gl.LEQUAL);

  // ------------------------------------------------------------ malhas
  const POR_VERTICE = 20; // 3 floats + 4 bytes de cor + 1 float
  /** Manda um modelo (lista de faces do arte.js) para a placa de vídeo. */
  function enviar(faces, partes = null) {
    let n = 0;
    for (const f of faces) n += (f[0].length - 2) * 3;
    const dados = new ArrayBuffer(n * POR_VERTICE),
      f32 = new Float32Array(dados),
      u8 = new Uint8Array(dados),
      inicio = partes && new Map();
    let k = 0,
      raio = 0;
    const cortes = partes ? new Map([...partes].flatMap(([id, [de, ate]]) => [[de, [id, ate]]])) : null;
    const abertos = [];
    faces.forEach(([v, cor, mat = 1, osso = 0], i) => {
      if (cortes) {
        while (abertos.length && abertos[0][1] === i) inicio.get(abertos.shift()[0])[1] = k;
        const c = cortes.get(i);
        if (c) {
          inicio.set(c[0], [k, k]);
          abertos.push(c);
        }
      }
      for (let j = 1; j < v.length - 1; j++)
        for (const p of [v[0], v[j], v[j + 1]]) {
          const o = k * 5,
            b = k * POR_VERTICE + 12;
          f32[o] = p[0];
          f32[o + 1] = p[1];
          f32[o + 2] = p[2];
          for (let q = 0; q < 3; q++) u8[b + q] = Math.max(0, Math.min(255, Math.round(cor[q] * 255)));
          u8[b + 3] = 255;
          f32[o + 4] = mat + osso * 16;
          raio = Math.max(raio, p[0] * p[0] + p[1] * p[1] + p[2] * p[2]);
          k++;
        }
    });
    for (const a of abertos) inicio.get(a[0])[1] = k;
    const vao = gl.createVertexArray(),
      buffer = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, dados, gl.STATIC_DRAW);
    for (const [i, tam, tipo, norm, desl] of [
      [0, 3, gl.FLOAT, false, 0],
      [1, 4, gl.UNSIGNED_BYTE, true, 12],
      [2, 1, gl.FLOAT, false, 16],
    ]) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, tam, tipo, norm, POR_VERTICE, desl);
    }
    gl.bindVertexArray(null);
    return { vao, buffer, n, partes: inicio, raio: Math.sqrt(raio) };
  }
  function apagar(m) {
    gl.deleteVertexArray(m.vao);
    gl.deleteBuffer(m.buffer);
  }
  const modelos = new Map();
  /** Modelo guardado por nome; "fazer" só roda na primeira vez. */
  function modelo(nome, fazer) {
    // com o visual novo ligado, quem guarda e desenha os modelos é o cenario3d.js
    if (window.Cenario3D?.ativo()) return Cenario3D.modelo(nome, fazer);
    return modeloProprio(nome, fazer);
  }
  /** O interior dos carros é sempre desenhado aqui, nos dois visuais. */
  function modeloProprio(nome, fazer) {
    let m = modelos.get(nome);
    if (!m) modelos.set(nome, (m = enviar(fazer())));
    return m;
  }
  function esquecer(nome) {
    window.Cenario3D?.esquecer(nome);
    const m = modelos.get(nome);
    if (m) apagar(m);
    modelos.delete(nome);
  }

  const chao = enviar(city.ground());
  const quadras = new Map(),
    LADO = city.chunkSize,
    RAIO_QUADRA = LADO * 0.75;
  function montar(c) {
    const { mesh, partes } = city.chunkMesh(c),
      m = enviar(mesh, partes);
    quadras.set(c, m);
    if (quadras.size > 170) {
      const [velha, dela] = quadras.entries().next().value;
      apagar(dela);
      quadras.delete(velha);
    }
    return m;
  }
  /** Quadras que aparecem (ou fazem sombra) agora; monta as que faltam aos poucos. */
  function quadrasVisiveis(tudo) {
    const l = [],
      faltam = [],
      raio = camera.dist * 1.15 + 60;
    for (const c of city.chunks.values()) {
      const d = Math.hypot(c.x - camera.x, c.y - camera.y),
        v = visivel(c.x, c.y, 6, RAIO_QUADRA);
      if (!v && d > raio) continue;
      let m = quadras.get(c);
      if (m) {
        quadras.delete(c); // volta para o fim da fila de descarte
        quadras.set(c, m);
      } else {
        faltam.push([v ? d : d + 500, c]);
        continue;
      }
      l.push({ m, v, d });
    }
    faltam.sort((a, b) => a[0] - b[0]);
    const limite = performance.now() + (tudo ? 1e9 : 5);
    for (const [d, c] of faltam) {
      l.push({ m: montar(c), v: d < 500, d: d % 500 });
      if (performance.now() > limite) break;
    }
    return l;
  }

  // ------------------------------------------------------------ alvos
  let ladoSombra = 0,
    texSombra = null,
    fboSombra = null;
  function prepararSombra(lado) {
    if (lado === ladoSombra) return;
    ladoSombra = lado;
    if (texSombra) {
      gl.deleteTexture(texSombra);
      gl.deleteFramebuffer(fboSombra);
    }
    texSombra = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texSombra);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.DEPTH_COMPONENT24,
      lado,
      lado,
      0,
      gl.DEPTH_COMPONENT,
      gl.UNSIGNED_INT,
      null,
    );
    for (const [k, v] of [
      [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
      [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE],
      [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL],
    ])
      gl.texParameteri(gl.TEXTURE_2D, k, v);
    fboSombra = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fboSombra);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, texSombra, 0);
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  const texParedes = gl.createTexture();
  gl.activeTexture(gl.TEXTURE1);
  gl.bindTexture(gl.TEXTURE_2D, texParedes);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, RAIOS, MAX_LUZES, 0, gl.RED, gl.FLOAT, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);

  const vaoBrilho = gl.createVertexArray(),
    bufBrilho = gl.createBuffer();
  gl.bindVertexArray(vaoBrilho);
  gl.bindBuffer(gl.ARRAY_BUFFER, bufBrilho);
  for (const i of [0, 1]) {
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 32, i * 16);
  }
  gl.bindVertexArray(null);

  /** Ajusta a resolução. "escala": pixels da página para cada pixel desenhado. */
  function medir(largura, altura, escala) {
    camera.largura = Math.max(1, largura);
    camera.altura = Math.max(1, altura);
    tela.width = Math.max(1, Math.round(largura / escala));
    tela.height = Math.max(1, Math.round(altura / escala));
  }

  // ------------------------------------------------------------ desenho
  const ZERO = [0, 0, 0, 0],
    // cor da poça, do dano etc. só mudam quando o objeto pede
    SEM_TINTA = [0, 0, 0, 0];
  function objeto(u, o, comTinta) {
    const a = o.a || 0,
      e = o.escala || 1;
    gl.uniform4f(u.lugar, o.x, o.y, o.z || 0, e);
    gl.uniform2f(u.giro, Math.cos(a), Math.sin(a));
    gl.uniform4fv(u.ossos, o.ossos || ZERO);
    gl.uniform4fv(u.corpo, o.corpo || ZERO);
    if (comTinta) gl.uniform4fv(u.tinta, o.tinta || SEM_TINTA);
    if (o.eixos) {
      gl.uniform4fv(u.eixos, o.eixos.flat());
      gl.uniform2fv(u.giros, o.giros.flat());
    }
    gl.bindVertexArray(o.m.vao);
    gl.drawArrays(gl.TRIANGLES, 0, o.m.n);
  }
  function parado(u) {
    gl.uniform4f(u.lugar, 0, 0, 0, 1);
    gl.uniform2f(u.giro, 1, 0);
    gl.uniform4fv(u.ossos, ZERO);
    gl.uniform4fv(u.corpo, ZERO);
  }
  function quadra(m, menos) {
    const p = menos === null ? null : m.partes.get(menos);
    gl.bindVertexArray(m.vao);
    if (!p) gl.drawArrays(gl.TRIANGLES, 0, m.n);
    else {
      // a casa em que você está fica sem telhado: pula só ela
      if (p[0]) gl.drawArrays(gl.TRIANGLES, 0, p[0]);
      if (m.n > p[1]) gl.drawArrays(gl.TRIANGLES, p[1], m.n - p[1]);
    }
  }
  const matVisao = new Float32Array(16),
    matSol = new Float32Array(16);
  function calcularVisao(perto = Math.max(1, camera.dist * 0.12)) {
    const A = (longe + perto) / (longe - perto),
      B = (-2 * longe * perto) / (longe - perto);
    const linha = (v, k) => [v[0] * k, v[1] * k, v[2] * k, -ponto(v, olho) * k];
    const X = linha(R, 1 / tanX),
      Y = linha(U, 1 / tanY),
      W = linha(D, 1);
    for (let i = 0; i < 4; i++) {
      matVisao[i * 4] = X[i];
      matVisao[i * 4 + 1] = Y[i];
      matVisao[i * 4 + 2] = W[i] * A + (i === 3 ? B : 0);
      matVisao[i * 4 + 3] = W[i];
    }
  }
  function calcularSol(sol, raio) {
    // caixa em volta do foco; anda de pixel em pixel para a sombra não tremer
    const lado = Math.hypot(sol[0], sol[1]) || 1,
      a = [-sol[1] / lado, sol[0] / lado, 0],
      b = [a[1] * sol[2] - a[2] * sol[1], a[2] * sol[0] - a[0] * sol[2], a[0] * sol[1] - a[1] * sol[0]];
    const f = [camera.x + D[0] * raio * 0.25, camera.y + D[1] * raio * 0.25, 0],
      px = (raio * 2) / ladoSombra,
      trava = (v) => Math.round(v / px) * px;
    const ca = trava(ponto(f, a)),
      cb = trava(ponto(f, b)),
      cc = ponto(f, sol),
      fundo = raio * 1.6 + 60;
    for (let i = 0; i < 3; i++) {
      matSol[i * 4] = a[i] / raio;
      matSol[i * 4 + 1] = b[i] / raio;
      matSol[i * 4 + 2] = -sol[i] / fundo;
      matSol[i * 4 + 3] = 0;
    }
    matSol[12] = -ca / raio;
    matSol[13] = -cb / raio;
    matSol[14] = cc / fundo;
    matSol[15] = 1;
  }

  /** Liga o programa das cores com o sol, o céu, as luzes e o recorte deste quadro. */
  function prepararCores(q, comSombra) {
    const esc = tela.height / camera.altura;
    gl.useProgram(cores.p);
    const u = cores.u;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texSombra);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, texParedes);
    gl.uniform1i(u.sombra, 0);
    gl.uniform1i(u.paredes, 1);
    gl.uniformMatrix4fv(u.visao, false, matVisao);
    gl.uniformMatrix4fv(u.luzSol, false, matSol);
    gl.uniform3fv(u.ambiente, q.ambiente);
    gl.uniform3fv(u.sol, q.sol);
    gl.uniform3fv(u.olho, olho);
    gl.uniform3fv(u.frente, D);
    gl.uniform3fv(u.ceu, q.ceu);
    gl.uniform3f(u.ajuste, q.forca, comSombra ? 1 : 0, q.tempo % 1000);
    gl.uniform1f(u.noite, q.noite);
    gl.uniform1f(u.neblina, camera.dist * 1.35 + 25);
    gl.uniform1f(u.nevoa, dentroDoCarro ? 0.96 : 0.7);
    gl.uniform1f(u.passoSombra, 1 / Math.max(1, ladoSombra));
    const n = Math.min(MAX_LUZES, q.luzes.length);
    gl.uniform1i(u.luzes, n);
    if (n) {
      const A = new Float32Array(n * 4),
        B = new Float32Array(n * 4),
        C = new Float32Array(n * 3);
      let linhas = 0;
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
      for (let i = 0; i < n; i++) {
        const l = q.luzes[i];
        A.set([l.x, l.y, l.z, l.R], i * 4);
        B.set([l.cor[0] * l.forca, l.cor[1] * l.forca, l.cor[2] * l.forca, l.abre ?? -2], i * 4);
        C.set([l.dx || 0, l.dy || 0, l.paredes ? linhas : -1], i * 3);
        if (l.paredes) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, linhas++, RAIOS, 1, gl.RED, gl.FLOAT, l.paredes);
      }
      gl.uniform4fv(u.luzA, A);
      gl.uniform4fv(u.luzB, B);
      gl.uniform3fv(u.luzC, C);
    }
    const [fx, fy, fd] = naTela(q.foco.x, q.foco.y, q.foco.z + 0.9);
    gl.uniform4f(
      u.recorte,
      fx * esc,
      tela.height - fy * esc,
      q.raioRecorte * esc,
      fd - (q.folgaRecorte ?? 0.7),
    );
    gl.uniform4fv(u.tinta, SEM_TINTA);
    gl.uniform1f(u.recorta, 0);
    return u;
  }
  /** O carro por dentro ou as mãos: bem perto do olho, com a sua própria profundidade. */
  function interior(q, u, comSombra) {
    gl.clear(gl.DEPTH_BUFFER_BIT);
    const vista = [R, U, D];
    if (q.maos) {
      // as mãos ficam paradas na tela mesmo olhando para cima ou para baixo
      const n = Math.hypot(R[0], R[1]) || 1;
      R = [R[0] / n, R[1] / n, 0];
      D = [R[1], -R[0], 0];
      U = [0, 0, 1];
    }
    calcularVisao(0.03);
    [R, U, D] = vista;
    gl.useProgram(cores.p);
    gl.uniformMatrix4fv(u.visao, false, matVisao);
    gl.uniform1f(u.recorta, 0);
    // a luz entra pelos vidros: a sombra do teto pesa menos aqui dentro
    gl.uniform3f(u.ajuste, q.forca * (q.abrigado ? 0.05 : 0.5), comSombra ? 1 : 0, q.tempo % 1000);
    for (const o of q.cabine) objeto(u, o, true);
  }
  /**
   * Só o interior do carro, com o resto da tela transparente: no visual novo a rua é
   * desenhada pelo cenario3d.js, na tela de trás.
   */
  function desenharCabine(q) {
    const comSombra = q.lado > 0 && q.forca > 0.02 && !!q.lataria;
    calcularVisao(0.03);
    if (comSombra) {
      prepararSombra(Math.min(1024, q.lado));
      calcularSol(q.sol, 9);
      desenharSombra(() => objeto(fundura.u, q.lataria, false));
    } else if (!ladoSombra) prepararSombra(16);
    gl.viewport(0, 0, tela.width, tela.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    interior(q, prepararCores(q, comSombra), comSombra);
    gl.bindVertexArray(null);
  }
  /** Prepara o mapa de sombras do sol; "pintar" desenha nele quem faz sombra. */
  function desenharSombra(pintar) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, fboSombra);
    gl.viewport(0, 0, ladoSombra, ladoSombra);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.useProgram(fundura.p);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(2.2, 5);
    gl.uniformMatrix4fv(fundura.u.visao, false, matSol);
    pintar();
    gl.disable(gl.POLYGON_OFFSET_FILL);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  // ------------------------------------------------------------ bonecos feitos de sprites
  const cartaz = programa(
    `#version 300 es
    uniform mat4 visao; uniform vec3 meio, lado, cima, puxa;
    out vec2 uv;
    void main() {
      vec2 c = vec2(gl_VertexID & 1, gl_VertexID >> 1);
      uv = vec2(c.x, 1. - c.y);
      c = c * 2. - 1.;
      vec3 p = meio + lado * c.x + cima * c.y;
      gl_Position = visao * vec4(p, 1.);
      vec4 perto = visao * vec4(p + puxa, 1.);
      if (perto.w > .1) gl_Position.z = perto.z / perto.w * gl_Position.w;
    }`,
    `#version 300 es
    precision highp float;
    uniform sampler2D foto; uniform vec3 luz; uniform float ferido;
    in vec2 uv; out vec4 cor;
    void main() {
      vec4 t = texture(foto, uv);
      if (t.a < .5) discard;
      cor = vec4(min(mix(t.rgb / t.a, vec3(.85, .16, .1), ferido) * luz, 1.), 1.);
    }`,
  );
  const texFotos = new Map();
  function fotos(q) {
    for (const o of q.objetos) {
      if (!o.foto || o.fora) continue;
      const meio = (o.z || 0) + 0.912;
      if (!visivel(o.x, o.y, meio, 1.4)) continue;
      const f = XavierSprites.foto(o.foto, meio, olho),
        l = XavierSprites.claridade(o.foto, q);
      gl.useProgram(cartaz.p);
      gl.activeTexture(gl.TEXTURE2);
      let tx = texFotos.get(o.foto.id);
      if (!tx) texFotos.set(o.foto.id, (tx = gl.createTexture()));
      gl.bindTexture(gl.TEXTURE_2D, tx);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, f.tela);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      const u = cartaz.u,
        v = [olho[0] - o.x, olho[1] - o.y, olho[2] - meio],
        n = Math.hypot(...v) || 1;
      gl.uniformMatrix4fv(u.visao, false, matVisao);
      gl.uniform1i(u.foto, 2);
      gl.uniform3f(u.meio, o.x, o.y, meio);
      gl.uniform3fv(
        u.lado,
        f.R.map((a) => a * f.meia),
      );
      gl.uniform3fv(
        u.cima,
        f.U.map((a) => a * f.meia),
      );
      gl.uniform3fv(
        u.puxa,
        v.map((a) => (a / n) * f.puxa),
      );
      gl.uniform3fv(
        u.luz,
        q.ambiente.map((a, i) => a + q.forca * l.sol * 0.55 + l.luzes[i]),
      );
      gl.uniform1f(u.ferido, o.ferido);
      gl.bindVertexArray(vaoVazio);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
  }

  let quadroN = 0,
    ultimas = 0;
  /**
   * q: { ambiente, sol, forca, noite, ceu, tempo, lado (px da sombra ou 0), luzes, objetos,
   *      brilhos, foco: {x,y,z}, raioRecorte (px da página), menosCasa, tudo,
   *      cabine: objetos do carro visto por dentro, desenhados por cima de tudo }
   */
  function desenhar(q) {
    quadroN++;
    calcularVisao(dentroDoCarro ? rente : undefined);
    const lista = quadrasVisiveis(q.tudo),
      menos = q.menosCasa ?? null;
    ultimas = lista.length;

    // ---- sombra: a cena vista do sol
    const comSombra = q.lado > 0 && q.forca > 0.02;
    if (comSombra) {
      const mudou = q.lado !== ladoSombra;
      prepararSombra(q.lado);
      if (mudou || q.lado > 1100 || quadroN % 2 === 0) {
        calcularSol(q.sol, Math.max(38, Math.min(125, camera.dist * 0.95)));
        desenharSombra(() => {
          parado(fundura.u);
          for (const { m } of lista) quadra(m, menos);
          for (const o of q.objetos) if (!o.semSombra && !o.foto) objeto(fundura.u, o, false);
        });
      }
    } else if (!ladoSombra) prepararSombra(16);

    // ---- cena
    gl.viewport(0, 0, tela.width, tela.height);
    gl.clearColor(...q.ceu, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    if (dentroDoCarro) {
      const s = abobada.u;
      gl.useProgram(abobada.p);
      gl.disable(gl.DEPTH_TEST);
      gl.uniform3fv(
        s.direita,
        R.map((v) => v * tanX),
      );
      gl.uniform3fv(
        s.cima,
        U.map((v) => v * tanY),
      );
      gl.uniform3fv(s.frente, D);
      gl.uniform3fv(s.ceu, q.ceu);
      gl.uniform3fv(s.sol, q.sol);
      gl.uniform1f(s.noite, q.noite);
      gl.uniform1f(s.tempo, q.tempo % 5000);
      gl.bindVertexArray(vaoVazio);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.enable(gl.DEPTH_TEST);
    }
    const u = prepararCores(q, comSombra);
    parado(u);
    gl.bindVertexArray(chao.vao);
    gl.drawArrays(gl.TRIANGLES, 0, chao.n);
    gl.uniform1f(u.recorta, 1);
    for (const { m, v } of lista) if (v) quadra(m, menos);
    for (const o of q.objetos) {
      if (o.fora || o.foto) continue;
      gl.uniform1f(u.recorta, o.recorta ? 1 : 0);
      objeto(u, o, true);
    }
    fotos(q);
    // ---- brilho das lâmpadas
    if (q.brilhos.length) {
      gl.useProgram(brilho.p);
      gl.uniformMatrix4fv(brilho.u.visao, false, matVisao);
      gl.uniform1f(brilho.u.alto, tela.height / tanY / 2);
      gl.bindVertexArray(vaoBrilho);
      gl.bindBuffer(gl.ARRAY_BUFFER, bufBrilho);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(q.brilhos.flat()), gl.DYNAMIC_DRAW);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.depthMask(false);
      gl.drawArrays(gl.POINTS, 0, q.brilhos.length);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    }
    if (q.cabine?.length) interior(q, u, comSombra);
    gl.bindVertexArray(null);
  }

  return {
    ...api,
    medir,
    modelo,
    modeloProprio,
    desenharCabine,
    esquecer,
    desenhar,
    get quadras() {
      return ultimas;
    },
    get frente() {
      return D;
    },
    /** Tudo o que define a vista atual (o cenario3d.js usa a mesma câmera). */
    get vista() {
      return { R, U, D, olho, tanX, tanY, longe, dentro: dentroDoCarro, rente };
    },
  };
})();

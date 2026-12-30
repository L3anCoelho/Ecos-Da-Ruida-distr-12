// Cenário 3D em Three.js, com cara de pixel art. Vale para o mapa inteiro.
// É quem desenha o jogo quando a opção "Visual" está em "Novo"; com "Anterior" quem desenha é
// a cena.js. Nada das regras do jogo passa por aqui: o jogo.js entrega a mesma lista de
// luzes e objetos para os dois, e a câmera é a da cena.js.
//
// Como um quadro é feito:
//   1. pedaços  - o mapa é montado em quadrados de 48 m, aos poucos, perto da câmera. Cada um
//                 tem uma versão completa (perto) e uma leve (longe)
//   2. sombras  - o sol (Luz.sol) projeta casas, árvores, veículos e pessoas
//   3. cena     - chão, água, casas, plantas e o que se mexe, em baixa resolução
//   4. acabamento - contorno escuro, quinas claras, névoa e cor
// Eixos do Three.js: X = x do mapa, Y = altura, Z = y do mapa.
const Cenario3D = (() => {
  'use strict';
  // só para teste, no endereço da página: ?forcar3d=1 usa o visual novo mesmo em computador
  // sem placa de vídeo (fica lento)
  const endereco = new URLSearchParams(location.search);

  // O que cada nível de qualidade liga aqui (a resolução continua vindo do graficos.js).
  const NIVEL = {
    // sombra: lado do mapa de sombras; cada: refaz as sombras a cada n quadros;
    // mato: fração das plantas baixas; perto: pixels por metro a partir dos quais o pedaço
    // aparece completo; cheios: quantos pedaços completos ficam guardados
    baixa: { sombra: 1024, cada: 3, mato: 0.4, relevo: 0, perto: 19, cheios: 14 },
    media: { sombra: 1536, cada: 2, mato: 0.75, relevo: 1, perto: 15, cheios: 22 },
    alta: { sombra: 2048, cada: 1, mato: 1, relevo: 1, perto: 13, cheios: 30 },
    ultra: { sombra: 3072, cada: 1, mato: 1.25, relevo: 1, perto: 11, cheios: 40 },
  };

  const LADO = 48, // lado de cada pedaço do mapa, em metros
    MPM = 4, // pontos por metro no mapa do chão
    MB = 2, // borda do mapa, em pontos
    MN = LADO * MPM + MB * 2,
    CAMADAS = 176, // pedaços carregados ao mesmo tempo
    CASAS = 128, // lado do mapa de luzes acesas (uma vaga por casa ou poste)
    PONTE = 1.45, // calçada que atravessa a água junto com a rua
    NIVEL_AGUA = -0.55,
    { CHAO, TIPO } = Modelos3D;

  let ok = null, // null = ainda não tentou; false = não dá neste computador
    caiu = false, // a placa de vídeo reiniciou
    R,
    cena,
    camera,
    tela,
    mat,
    tex,
    alvo,
    pos,
    sol,
    ceu;

  // ============================================================================
  // MATERIAIS
  // ============================================================================
  const U = {
    tCor: { value: null },
    tRel: { value: null },
    tPlantas: { value: null },
    tEscalas: { value: null },
    tRuido: { value: null },
    tMapa: { value: null },
    tRumo: { value: null },
    tCasas: { value: null },
    tParedes: { value: null },
    uTempo: { value: 0 },
    uRecorte: { value: null }, // buraco em volta do sobrevivente: x, y, raio (pixels) e fundo
    uSemCasa: { value: -1 }, // vaga da casa em que se está: ela some e aparece o interior
    // paredes da casa em que se está, em primeira pessoa: galho não atravessa o cômodo
    uComodo: { value: Array.from({ length: 24 }, () => new THREE.Vector2()) },
    uComodoN: { value: 0 },
    uOlho: { value: null },
    uFrente3: { value: null },
    uDireita: { value: null },
    uCima: { value: null },
    uMeio: { value: null },
    uEscuro: { value: 0 },
    uCeu: { value: null },
    uRelevo: { value: 1 },
    uLuzes: { value: 0 },
    uLuzA: { value: null }, // posição e alcance
    uLuzB: { value: null }, // cor e abertura do facho (-2 = todos os lados)
    uLuzC: { value: null }, // direção do facho e linha no mapa de paredes (-1 = nenhuma)
  };
  const GLSL_COMUM = /* glsl */ `
    precision highp sampler2DArray;
    uniform sampler2DArray tCor, tRel, tMapa, tRumo;
    uniform sampler2D tRuido, tCasas, tPlantas, tEscalas;
    uniform highp sampler2D tParedes;
    uniform float uTempo, uEscuro, uRelevo;
    uniform vec4 uRecorte;
    uniform vec3 uCeu, uOlho, uFrente3;
    uniform int uLuzes;
    uniform vec4 uLuzA[${Cena.MAX_LUZES}], uLuzB[${Cena.MAX_LUZES}];
    uniform vec3 uLuzC[${Cena.MAX_LUZES}];
    const float LADO = ${Texturas3D.LADO.toFixed(4)};
    const float DENS = ${Texturas3D.DENS.toFixed(1)};
    float gLuz = 1., gBrilho = 0., gMascara = 1.;
    vec3 gReflexo = vec3(0.), gEmite = vec3(0.);
    vec3 linear(vec3 c) { return c * c * (c * .305306 + .682171) + c * .0125228; }
    vec4 ru(vec2 p) { return textureLod(tRuido, p, 0.); }
    float hs(vec2 p) { p = fract(p * vec2(.1031, .1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 7.31); }
    float acesa(float vaga) {
      int v = int(vaga + .5);
      return texelFetch(tCasas, ivec2(v & ${CASAS - 1}, v / ${CASAS}), 0).r;
    }
    float bayer(vec2 p) {
      ivec2 i = ivec2(mod(p, 4.));
      int k = i.x + i.y * 4;
      int v = k == 0 ? 0 : k == 1 ? 8 : k == 2 ? 2 : k == 3 ? 10 : k == 4 ? 12 : k == 5 ? 4 : k == 6 ? 14 : k == 7 ? 6 :
        k == 8 ? 3 : k == 9 ? 11 : k == 10 ? 1 : k == 11 ? 9 : k == 12 ? 15 : k == 13 ? 7 : k == 14 ? 13 : 5;
      return (float(v) + .5) / 16.;
    }
    // abre um buraco pontilhado no que está na frente do sobrevivente
    void recortar(vec3 m) {
      if (uRecorte.z < 1. || m.y < .42 || dot(m - uOlho, uFrente3) > uRecorte.w) return;
      float d = length(gl_FragCoord.xy - uRecorte.xy) / uRecorte.z;
      if ((1. - smoothstep(.8, 1., d)) * .98 > bayer(gl_FragCoord.xy)) discard;
    }
  `;
  // Luz própria: difusa simples, brilho opcional, e o céu refletido em vidro e poça.
  const GLSL_LUZ = /* glsl */ `
    varying vec3 vViewPosition;
    struct LambertMaterial { vec3 diffuseColor; float specularStrength; };
    void RE_Direct_Meu(const in IncidentLight l, const in vec3 p, const in vec3 n, const in vec3 v, const in vec3 c, const in LambertMaterial m, inout ReflectedLight r) {
      float nl = saturate(dot(n, l.direction));
      #ifdef PLANTA
        nl = saturate(dot(n, l.direction) * .62 + .38);
      #endif
      vec3 e = nl * l.color;
      r.directDiffuse += e * BRDF_Lambert(m.diffuseColor);
      if (gBrilho > 0.) r.directSpecular += min(e * pow(saturate(dot(n, normalize(l.direction + v))), 90.) * gBrilho, vec3(.15));
    }
    void RE_Indirect_Meu(const in vec3 e, const in vec3 p, const in vec3 n, const in vec3 v, const in vec3 c, const in LambertMaterial m, inout ReflectedLight r) {
      r.indirectDiffuse += e * BRDF_Lambert(m.diffuseColor);
    }
    #define RE_Direct RE_Direct_Meu
    #define RE_IndirectDiffuse RE_Indirect_Meu
  `;
  // Postes, faróis, lanterna, casas e tiros: a lista do luz.js, com as paredes barrando.
  const GLSL_NOITE = /* glsl */ `
    #include <lights_fragment_end>
    if (uLuzes > 0) {
      vec3 nM = inverseTransformDirection(normal, viewMatrix), soma = vec3(0.), brilha = vec3(0.);
      for (int i = 0; i < ${Cena.MAX_LUZES}; i++) {
        if (i >= uLuzes) break;
        vec3 v = uLuzA[i].xyz - vMundo;
        float d = length(v), alcance = uLuzA[i].w;
        if (d > alcance) continue;
        float f = 1. - d / alcance;
        f *= f * (1. + 1.2 * f);
        vec3 l = v / max(d, .05);
        #ifdef PLANTA
          f *= .8;
        #else
          f *= .3 + .7 * max(0., dot(nM, l));
        #endif
        vec2 plano = -v.xz;
        float dp = max(length(plano), .001);
        if (uLuzB[i].w > -1.5)
          f *= smoothstep(uLuzB[i].w, mix(uLuzB[i].w, 1., .45), dot(plano / dp, uLuzC[i].xy)) * smoothstep(3.8, 1.6, vMundo.y) * 1.9;
        if (uLuzC[i].z > -.5) {
          float a = (atan(plano.y, plano.x) / 6.2831853 + .5) * ${Cena.RAIOS}. - .5;
          int k = int(floor(a)) & ${Cena.RAIOS - 1}, linha = int(uLuzC[i].z);
          float p0 = texelFetch(tParedes, ivec2(k, linha), 0).r,
            p1 = texelFetch(tParedes, ivec2((k + 1) & ${Cena.RAIOS - 1}, linha), 0).r;
          f *= mix(step(dp, p0 + .32), step(dp, p1 + .32), fract(a));
        }
        soma += uLuzB[i].rgb * f;
        if (gBrilho > 0.) brilha += uLuzB[i].rgb * f * pow(max(0., dot(nM, normalize(l + normalize(uOlho - vMundo)))), 30.);
      }
      reflectedLight.directDiffuse += min(soma, vec3(2.4)) * 5.4 * BRDF_Lambert(diffuseColor.rgb);
      reflectedLight.directSpecular += brilha * gBrilho * 1.6;
    }
  `;
  // A cena é guardada já comprimida (raiz) para a noite não virar faixas de cor.
  const GLSL_SAIDA = /* glsl */ `
    vec3 cr = outgoingLight;
    cr = cr * (1. + cr * .11) / (1. + cr);
    gl_FragColor = vec4(sqrt(max(cr * 1.55, 0.)), gMascara);
  `;

  /** Material do Three.js com a superfície trocada pela nossa. */
  function material(
    nome,
    {
      vPars = '',
      vNormal = '',
      vPos = '',
      vFim = '',
      fPars = '',
      cor,
      saida,
      lado,
      corte = 'recortar(vMundo);',
      plano = false,
      defs = {},
    },
  ) {
    const m = new THREE.MeshLambertMaterial({ side: lado ?? THREE.FrontSide, flatShading: plano });
    m.defines = { ...defs };
    m.customProgramCacheKey = () => 'varzea-' + nome;
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, U);
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vMundo;\n' + vPars)
        .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n' + vNormal)
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + vPos)
        .replace(
          '#include <worldpos_vertex>',
          `#include <worldpos_vertex>
          vMundo = (modelMatrix * vec4(transformed, 1.)).xyz;
          ${vFim}`,
        );
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vMundo;\n' + GLSL_COMUM + fPars)
        .replace('#include <lights_lambert_pars_fragment>', GLSL_LUZ)
        .replace('#include <lights_fragment_end>', GLSL_NOITE)
        .replace(
          '#include <map_fragment>',
          corte + '\nvec3 relevo = vec3(0., 0., 1.);\nvec2 rel0 = vec2(1., 0.), rel1 = vec2(0., 1.);\n' + cor,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `#ifdef PLANTA
            normal = normalize(vNormal); // folha não tem avesso
          #endif
          // as derivadas ficam fora do if: dentro dele o resultado é indefinido
          vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition);
          if (uRelevo > 0. && relevo.z < .9999) {
            vec3 a = cross(q1, normal), b = cross(normal, q0);
            vec3 T = a * rel0.x + b * rel1.x, B = a * rel0.y + b * rel1.y;
            float dd = max(dot(T, T), dot(B, B));
            if (dd > 0.) normal = normalize((T * relevo.x + B * relevo.y) * inversesqrt(dd) + normal * relevo.z);
          }`,
        )
        .replace(
          '#include <aomap_fragment>',
          `reflectedLight.indirectDiffuse *= gLuz;
          reflectedLight.directDiffuse *= mix(1., gLuz, .35);`,
        )
        .replace(
          'vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;',
          saida ||
            'vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + reflectedLight.directSpecular + gReflexo * uCeu + gEmite;',
        )
        .replace('#include <opaque_fragment>', GLSL_SAIDA)
        .replace('#include <tonemapping_fragment>', '')
        .replace('#include <colorspace_fragment>', '')
        .replace('#include <fog_fragment>', '')
        .replace('#include <dithering_fragment>', '');
    };
    return m;
  }

  // Posição de cada cópia de um modelo: aLugar = x, altura, y e tamanho;
  // aGiro = cosseno, seno, tombo para o lado e "pode ser recortado".
  const GLSL_COPIA = /* glsl */ `
    attribute vec4 aLugar, aGiro;
    vec3 girar(vec3 p) { return vec3(p.x * aGiro.x - p.z * aGiro.y, p.y, p.x * aGiro.y + p.z * aGiro.x); }
    vec3 colocar(vec3 p) { p.y += p.x * aGiro.z; return girar(p * aLugar.w) + aLugar.xyz; }
  `;
  // Ossos das pessoas: as mesmas contas da cena.js, com a altura no eixo Y.
  const GLSL_OSSOS = /* glsl */ `
    attribute vec3 aCorB; attribute vec2 aMat; attribute vec4 aOssos, aCorpo;
    void vira(inout vec3 p, float z, float a) {
      float c = cos(a), s = sin(a), h = p.y - z;
      p.zy = vec2(p.z * c - h * s, z + h * c + p.z * s);
    }
    vec3 posar(vec3 p) {
      float osso = aMat.y;
      if (osso > .5 && osso < 4.5) {
        float a = osso < 1.5 ? aOssos.x : osso < 2.5 ? aOssos.y : osso < 3.5 ? aOssos.z : aOssos.w;
        vira(p, osso < 2.5 ? aCorpo.x : aCorpo.y, a);
      }
      if ((osso < .5 || osso > 2.5) && aCorpo.z != 0.) vira(p, aCorpo.x, -aCorpo.z);
      if (aCorpo.w != 0.) { vira(p, .1, aCorpo.w); p.y += abs(aCorpo.w) * .06; }
      return p;
    }
  `;

  function criarMateriais() {
    const vMassa = /* glsl */ `
      attribute vec3 aUv; attribute vec4 aCor; attribute vec4 aDado;
      uniform float uSemCasa;
      varying vec3 vUv3; varying vec4 vCor4; flat varying vec4 vDado4; varying vec3 vLocal;
      #ifdef MOVEL
        attribute vec4 aInst, aTinta;
        flat varying vec4 vInst, vTinta;
        ${GLSL_COPIA}
      #endif
    `;
    const corMassa = /* glsl */ `
      int cam = int(vDado4.x + .5), tipo = int(vDado4.y + .5);
      float sem = vDado4.w;
      vec2 uvRelevo = vUv3.xy / LADO;
      rel0 = dFdx(uvRelevo); rel1 = dFdy(uvRelevo);
      vec2 dU = rel0 * .62, dV = rel1 * .62;
      vec4 tx = textureGrad(tCor, vec3(uvRelevo, float(cam)), dU, dV);
      if (cam >= ${Texturas3D.RECORTE} && tx.a < .45) discard;
      vec3 c = vCor4.rgb * tx.rgb * 1.72; // contas em sRGB, como quem pinta
      vec2 pq = (floor(vUv3.xy * DENS) + .5) / DENS; // tudo respeita a grade de pixels
      float alto = floor((vMundo.y - .1) * DENS) / DENS, topo = vUv3.z;
      gLuz = vCor4.a;
      if (tx.a < .6 && cam < 19 && ru(pq * .043 + sem * .11).g > .52) c *= .5;
      if (uRelevo > 0. && (cam < 12 || cam == 13 || cam == 15 || cam == 16 || cam == 18)) relevo = textureGrad(tRel, vec3(uvRelevo, float(cam)), dU, dV).xyz * 2. - 1.;
      if (cam == 4) relevo.xy *= .7;
      if (tipo == 1) {
        // reboco caído mostrando o tijolo, escorrido do beiral e umidade do chão
        vec4 g = ru(pq * vec2(.11, .13) + sem * vec2(.137, .071));
        if (cam == 0 || cam == 13) {
          float cai = g.r + (g.g - .5) * .25 + smoothstep(1.3, 0., alto) * .05;
          if (cai > .705) c = textureGrad(tCor, vec3(uvRelevo, 1.), dU, dV).rgb * 1.3;
          else if (cai > .675) c = mix(c, vec3(.86, .82, .74), .55);
        }
        float esc = ru(vec2(pq.x * .33 + sem * .31, pq.y * .012 + sem * .17)).g;
        float e2 = smoothstep(.42, .72, esc) * (1. - smoothstep(.1, 1.1 + esc * 2.2, topo));
        c = mix(c, c * vec3(.52, .58, .62), e2 * .8);
        float um = smoothstep(.95, .1, alto + (g.g - .5) * 1.1);
        c = mix(c, c * vec3(.5, .62, .52), um * .72);
        c *= .94 + g.a * .14;
      } else if (tipo == 2) {
        vec4 g = ru(pq * vec2(.07, .09) + sem * vec2(.091, .053));
        float suj = smoothstep(.5, .74, g.r);
        c = mix(c, c * vec3(.62, .64, .68), suj * .7);
        float musgo = smoothstep(.56, .7, g.g + (1. - smoothstep(0., 3., topo)) * -.05);
        c = mix(c, vec3(.24, .42, .27) * (.7 + tx.g), musgo * .55);
        if (cam == 3) {
          vec2 t = floor(pq / vec2(.2, .4));
          float q = hs(t + sem);
          if (q < .014) { c = vec3(.10, .09, .12); relevo = vec3(0., 0., 1.); } // telha que faltou
          else c *= .9 + .2 * hs(t * 1.7 + 3.);
        }
      } else if (tipo == 3) {
        // vidro: céu refletido, trincas e buracos; à noite acende com a luz da casa
        float q = hs(vec2(sem, 7.));
        float faixa = step(fract((pq.x + pq.y * .8) * .8 + q), .2);
        c = mix(vec3(.14, .24, .31), vec3(.24, .40, .47), clamp(pq.y * .7, 0., 1.)) + faixa * vec3(.10, .15, .16);
        float furo = ru(pq * .55 + sem * .21).g;
        bool quebrado = q < .42 && furo > .56;
        if (quebrado) c = vec3(.07, .08, .11);
        else { gReflexo = vec3(.16 + faixa * .22); gBrilho = .5; }
        if (hs(vec2(sem, 3.)) < .74) gEmite = vec3(1.25, .74, .32) * acesa(vDado4.z) * (.15 + uEscuro) * (.75 + faixa * .3);
      } else if (tipo == 7) {
        vec4 g = ru(pq * .09 + sem * .061);
        c = mix(c, c * vec3(.56, .62, .6), smoothstep(.45, .7, g.r) * .75);
        if (g.g > .66) { c *= vec3(.6, .66, .72); gReflexo = vec3(.22); relevo = vec3(0., 0., 1.); }
      } else if (tipo == 10) {
        // enchente parada: água barrenta com o céu refletido em faixas
        float onda = ru(vec2(pq.x * .045 + uTempo * .004, pq.y * .16)).g, fino = ru(pq * .21 + .3).g;
        c = mix(vec3(.24, .25, .20), vec3(.15, .20, .21), fino);
        gReflexo = vec3(.24 + step(.6, onda) * .16);
        gBrilho = .9; relevo = vec3(0., 0., 1.); gMascara = .3;
      }
      #ifdef MOVEL
      else if (tipo == 4) {
        // lataria: tinta velha, poeira em cima, barro e ferrugem embaixo
        c *= vTinta.rgb;
        vec3 l = (floor(vLocal * DENS) + .5) / DENS;
        vec4 g = ru(l.zy * .23 + l.x * .31 + vInst.x * .173), g2 = ru(vec2(l.z * .41 + vInst.x, l.y * .5 + l.x * .2));
        float fer = g.r * .6 + g2.g * .5 + (1. - smoothstep(.2, .75, l.y)) * .12 + vInst.w * .08;
        c = mix(c, c * .82 + vec3(.09, .08, .06), smoothstep(.3, .8, g.a) * .6);
        if (fer > .69) c = mix(vec3(.46, .25, .15), vec3(.30, .16, .13), step(.76, fer)) * (.8 + g.a * .4);
        else if (fer > .665) c = mix(c, vec3(.62, .43, .30), .6);
        c = mix(c, vec3(.36, .30, .24), smoothstep(.5, .28, l.y) * .55);
        gBrilho = .35; gReflexo = vec3(.05);
      } else if (tipo == 5) { gEmite = vec3(1.9, 1.7, 1.2) * vInst.y; gReflexo = vec3(.2); }
      else if (tipo == 6) { gEmite = vec3(1.6, .16, .08) * vInst.z; }
      else if (tipo == 11) c *= vTinta.rgb;
      #endif
      if (tipo == 8) {
        float ac = acesa(vDado4.z);
        c = mix(vec3(.5, .5, .45), c, ac);
        gEmite = vec3(2.6, 1.7, .8) * ac;
      } else if (tipo == 9) gEmite = vec3(.9, .5, .2) * acesa(vDado4.z) * (.1 + uEscuro);
      if (cam >= ${Texturas3D.RECORTE} && cam < 22) gMascara = .35;
      diffuseColor.rgb = linear(clamp(c, 0., 1.4));
    `;
    const massa = (nome, defs, resto = {}) =>
      material(nome, {
        defs,
        vPars: vMassa,
        vNormal: `#ifdef MOVEL
            objectNormal = girar(objectNormal);
          #endif`,
        vPos: `vUv3 = aUv; vCor4 = aCor; vDado4 = aDado; vLocal = position;
          #ifdef MOVEL
            vInst = aInst; vTinta = vec4(aTinta.rgb, aGiro.w);
            transformed = colocar(position);
          #else
            if (abs(aDado.z - uSemCasa) < .5) transformed = vec3(0., -99., 0.);
          #endif`,
        fPars: `varying vec3 vUv3; varying vec4 vCor4; flat varying vec4 vDado4; varying vec3 vLocal;
          #ifdef MOVEL
            flat varying vec4 vInst, vTinta;
          #endif`,
        cor: corMassa,
        ...resto,
      });

    // ---------------------------------------------------------- chão
    // O mapa de cada pedaço guarda: R distância até o asfalto, G oclusão das casas,
    // B quanto mato nasce ali (perto de 0 = viela de cimento), A distância até a água.
    // O "rumo" (um ponto por metro) guarda a direção da rua, o tipo e a meia largura dela.
    const parsChao = /* glsl */ `flat varying vec3 vPed;
      vec4 mapa(vec2 m) {
        return texture(tMapa, vec3(((m - vPed.yz) * ${MPM.toFixed(1)} + ${MB.toFixed(1)}) / ${MN.toFixed(1)}, vPed.x));
      }
      float metros(float v) { return (v - .5) * 12.; }
      float gTrinca = 0.; // 1 onde a textura tem trinca
      // inclinação da textura calculada fora dos ifs (dentro deles varia de placa para placa)
      vec2 gDx, gDy;
      vec3 cam(vec2 q, float k) { vec4 t = textureGrad(tCor, vec3(q / LADO, k), gDx, gDy); gTrinca = step(t.a, .6); return t.rgb * 1.6; }
      vec3 rel(vec2 q, float k) { vec3 r = textureGrad(tRel, vec3(q / LADO, k), gDx, gDy).xyz * 2. - 1.; return vec3(r.xy * .6, r.z); }`;
    const chao = (alto) =>
      material(alto ? 'terreno' : 'pista', {
        corte: '',
        defs: alto ? { ALTO: 1 } : {},
        vPars: 'attribute vec3 aPed; flat varying vec3 vPed;',
        vPos: 'vPed = aPed;',
        fPars: parsChao,
        cor: /* glsl */ `
          vec4 rumo = texelFetch(tRumo, ivec3(ivec2(clamp(vMundo.xz - vPed.yz, 0., ${LADO - 0.01})), int(vPed.x + .5)), 0);
          float ang = rumo.r * 3.14159265;
          vec2 eixo = vec2(cos(ang), sin(ang));
          mat2 G = mat2(eixo.x, -eixo.y, eixo.y, eixo.x);
          vec2 q = G * vMundo.xz, pq = (floor(q * DENS) + .5) / DENS;
          vec2 pm = pq * G; // a mesma posição, na grade de pixels, de volta ao mapa
          vec4 mp = mapa(pm), liso = mapa(vMundo.xz);
          float dA = metros(mp.r), dAl = metros(liso.r);
          rel0 = G * dFdx(vMundo.xz) / LADO; rel1 = G * dFdy(vMundo.xz) / LADO;
          gDx = rel0 * .62; gDy = rel1 * .62;
          if (metros(liso.a) < 0. && dAl > ${PONTE.toFixed(2)}) discard; // água
          vec4 g = ru(pq * .031), h = ru(pq * .117 + .37);
          float fino = ru(pq * 1.37).b;
          vec3 c;
          gLuz = mix(.34, 1., mp.g);
          #ifdef ALTO
            if (dAl < 0.) discard;
            // calçada: cada lote fez a sua
            vec2 lote = floor(q / 7.3);
            float tipoC = hs(lote + 11.), larg = 1.42 + (h.g - .5) * .5;
            vec2 laje = floor(q / 1.6);
            float qb = hs(laje + 5.);
            float mato = smoothstep(.36, .60, mp.b + (h.r - .5) * .35 + (fino - .5) * .16);
            vec3 terra = cam(q, 10.), grama = cam(q, 11.);
            vec3 solo = mix(terra * vec3(1.02, .98, .95), grama, step(.5, mato));
            relevo = rel(q, mato > .5 ? 11. : 10.);
            if (dA < larg && rumo.g < .2 || dA < larg && rumo.g > .5) {
              float k = tipoC < .52 ? 9. : tipoC < .74 ? 15. : 5.;
              c = cam(q, k) * (k == 5. ? vec3(1.02, 1., .95) : k == 15. ? vec3(1.06, .96, .92) : vec3(1.));
              relevo = rel(q, k);
              if (gTrinca * step(.5, hs(laje + 21.)) > 0.) c *= .45;
              c *= .84 + .2 * hs(laje);
              if (qb < .10) { c = mix(cam(q, 18.), solo, step(.55, h.a)); relevo = rel(q, 18.); }
              // mato nas juntas e na beirada
              vec2 j = abs(fract(q / 1.6) - .0);
              float junta = step(min(j.x, j.y), .045);
              if (junta * step(.42, h.r) > 0. || (g.g + h.g * .5 + (fino - .5) * .08 > .93)) c = grama * (.9 + .2 * fino);
              c = mix(c, c * vec3(.66, .7, .72), smoothstep(.48, .72, h.r) * .6);
            } else if (mp.b < .085) {
              // viela: cimento velho com remendo, rachadura e lodo no canto
              c = cam(q, 5.) * vec3(.97, .95, .9) * (.82 + .24 * hs(floor(q / vec2(2.4, 1.9)) + 3.));
              relevo = rel(q, 5.);
              if (gTrinca > 0. && h.g > .45) c *= .5;
              if (mp.b > .055 || h.r + (fino - .5) * .1 > .74) c = mix(c, grama, step(.4, fino));
              c = mix(c, c * vec3(.62, .68, .64), smoothstep(.5, .75, g.g) * .6);
            } else {
              c = solo;
              // caminhos de cimento velho encostados nas casas
              if (mp.g < .72 && g.r + h.g * .35 > .52) { c = mix(cam(q, 5.) * vec3(.94, .92, .86), solo, step(.6, h.a)); relevo = rel(q, 5.); }
            }
            if (fino > .985) c = mix(c, vec3(.62, .48, .24), .8); // folha seca
          #else
            float dentro = -dA;
            if (rumo.g > .2 && rumo.g < .5) {
              // rua de terra: sulco dos pneus, cascalho e poça
              c = cam(q, 10.) * vec3(1.06, 1., .94);
              relevo = rel(q, 10.);
              c *= 1. - .22 * smoothstep(.5, 0., abs(dentro - 1.9)) + .1 * g.r;
              if (h.r > .66) { c = cam(q, 18.) * vec3(.95, .88, .8); relevo = rel(q, 18.); }
              if (dentro < .5 + h.g * .8 || g.g + h.g * .4 > .94) { c = cam(q, 11.); relevo = rel(q, 11.); }
            } else {
              c = cam(q, 8.);
              relevo = rel(q, 8.);
              if (gTrinca > 0. && g.g + h.r * .3 > .68) c *= .5;
              // manchas grandes, trilha dos pneus e remendos retangulares
              c *= .74 + g.r * .34;
              c *= 1. + .10 * smoothstep(.55, 0., abs(dentro - 1.75)) - .05 * smoothstep(.4, 0., abs(dentro - 2.9));
              vec2 cel = floor(q / vec2(5.2, 3.7));
              float s = hs(cel + 2.);
              vec2 f = q - cel * vec2(5.2, 3.7);
              vec2 a = vec2(.4 + 1.2 * hs(cel + 7.), .3 + .8 * hs(cel + 9.)), t = a + vec2(1. + 2. * hs(cel + 3.), .9 + 1.3 * hs(cel + 5.));
              vec2 d2 = min(f - a, t - f);
              float bd = min(d2.x, d2.y);
              if (s > .66 && bd > 0.) {
                c *= s > .84 ? vec3(.66, .69, .75) : vec3(1.2, 1.17, 1.1);
                if (bd < .07) c *= .55;
              }
              // faixa amarela gasta no meio das avenidas
              if (rumo.g > .5) {
                float meio = rumo.b * 8. - dentro;
                if (meio < .13 && (rumo.b * 8. > 4. || fract(q.x / 5.) < .55) && h.a + fino * .35 < .86) c = mix(c, vec3(.86, .66, .26), .78);
              }
              // buracos: borda quebrada, cascalho e água no fundo
              vec2 cb = floor(q / 6.1);
              float sb = hs(cb + 31.);
              if (sb > .45) {
                vec2 ce = (cb + .25 + .5 * vec2(hs(cb + 1.), hs(cb + 4.))) * 6.1, v = pq - ce;
                float R0 = .38 + .62 * hs(cb + 8.), r = length(v * vec2(.82, 1.1)) / R0 + (h.a - .5) * .75;
                if (r < 1.) {
                  c = r > .82 ? c * .5 : cam(q, 18.) * vec3(.72, .74, .8) * (.62 + .3 * r);
                  relevo = r > .82 ? normalize(vec3(-v / R0 * .9, .6)) : rel(q, 18.);
                  gLuz *= .7 + .3 * r;
                  if (r < .56 && sb > .62) { c = vec3(.13, .20, .25); gReflexo = vec3(.34); gBrilho = .9; relevo = vec3(0., 0., 1.); }
                } else if (r < 1.2) c *= 1.22;
              }
              // sarjeta de concreto, lodo e folhas no canto da guia
              if (dentro < .42) {
                c = cam(q, 5.) * vec3(.80, .82, .82);
                relevo = rel(q, 5.);
                if (dentro > .36) c *= .6;
                c = mix(c, vec3(.20, .24, .20), smoothstep(.34, .02, dentro) * .55 + smoothstep(.5, .7, h.r) * .35);
                gLuz *= mix(.72, 1., smoothstep(0., .3, dentro));
              }
              // poças rasas perto da guia
              float po = g.g * .75 + h.r * .35 + smoothstep(1.5, .2, dentro) * .16;
              if (po > .735 && dentro > .05) {
                float fundo = step(.755, po);
                c = mix(c * vec3(.55, .6, .66), vec3(.11, .17, .22), fundo * .7);
                // faixas claras do céu na água, na grade de pixels
                float onda = step(.62, ru(vec2(pq.x * .05, pq.y * .4 + uTempo * .004)).g);
                gReflexo = vec3(fundo * (.2 + onda * .14));
                gBrilho = .9;
                relevo = vec3(0., 0., 1.);
              }
              // mato rompendo o asfalto
              if (h.r + h.g * .6 + smoothstep(.6, .0, dentro) * .2 + (fino - .5) * .06 > 1.0) c = cam(q, 11.);
            }
            if (fino > .988) c = mix(c, vec3(.60, .46, .24), .8);
          #endif
          diffuseColor.rgb = linear(clamp(c, 0., 1.4));
        `,
      });
    // ---------------------------------------------------------- rio e córregos
    const agua = material('agua', {
      corte: '',
      vPars: 'attribute vec3 aPed; flat varying vec3 vPed;',
      vPos: 'vPed = aPed;',
      fPars: parsChao,
      cor: /* glsl */ `
        vec4 mp = mapa(vMundo.xz);
        float d = -metros(mp.a);
        if (d < -.4) discard;
        vec2 pq = (floor(vMundo.xz * 10.) + .5) / 10.;
        float dq = -metros(mapa(pq).a);
        float o1 = ru(vec2(pq.x * .021 + uTempo * .0035, pq.y * .033 + uTempo * .001)).r,
          o2 = ru(vec2(pq.x * .05 - uTempo * .006, pq.y * .12)).g, o3 = ru(pq * .19 + vec2(uTempo * .012, 0.)).g;
        vec3 c = mix(vec3(.27, .31, .22), vec3(.13, .20, .19), smoothstep(.8, 5., dq + (o1 - .5) * 3.));
        c *= .82 + o1 * .34;
        float faixa = step(.57, o2 * .62 + o3 * .42);
        gReflexo = vec3(.12 + faixa * .10 + step(.67, o2 * .6 + o3 * .42) * .15);
        // espuma e lodo encostados na margem
        if (dq < 1.05 + o3 * .55 && o3 + ru(pq * .4).b * .3 > .58) { c = vec3(.46, .50, .38); gReflexo = vec3(.05); }
        gBrilho = .8;
        gMascara = .2;
        gLuz = mix(.6, 1., mp.g);
        relevo = normalize(vec3((o3 - .5) * .5, (o2 - .5) * .5, 1.));
        diffuseColor.rgb = linear(clamp(c, 0., 1.4));
      `,
    });

    // ---------------------------------------------------------- plantas
    const vPlanta = /* glsl */ `
      attribute vec4 aPos, aNor, aDadoP; attribute vec4 aRec; attribute vec2 aTam;
      uniform vec2 uDireita; uniform float uTempo, uSemCasa; uniform vec3 uCima, uMeio;
      varying vec2 vUvP, vChaoP; flat varying vec4 vPl; varying float vAlto;
    `;
    const planta = material('planta', {
      lado: THREE.DoubleSide,
      defs: { PLANTA: 1 },
      vPars: vPlanta,
      vNormal: 'objectNormal = aNor.xyz;',
      vPos: /* glsl */ `
        bool solta = aPos.w > 50., centro = mod(aDadoP.w, 2.) > .5;
        vec3 dir = solta ? vec3(uDireita.x, 0., uDireita.y) : vec3(cos(aPos.w), 0., sin(aPos.w));
        // vista de cima, a placa deita um pouco para trás: a planta nunca vira um risco
        vec3 sobe = !solta ? vec3(0., 1., 0.) : centro ? uCima : uMeio;
        float sopro = sin(uTempo * 1.5 + aPos.x * .55 + aPos.z * .4) + .5 * sin(uTempo * 3.1 + aPos.x * 1.7);
        float bal = floor(sopro * aNor.w * 2.6 + .5) * .05 * position.y; // balança de pixel em pixel
        vec3 pe = aPos.xyz;
        float alt = position.y * aTam.y * (solta && !centro ? 1.22 : 1.);
        if (centro) { pe.y += aTam.y * .5; alt -= aTam.y * .5; }
        transformed = pe + dir * (position.x * aTam.x + bal) + sobe * alt;
        if (uSemCasa > .5 && abs(floor(aDadoP.w * .5) - uSemCasa) < .5) transformed = vec3(0., -99., 0.);
        vUvP = mix(aRec.xy, aRec.zw, vec2(position.x + .5, position.y));
        vChaoP = (modelMatrix * vec4(transformed, 1.)).xz;
        vPl = aDadoP; vAlto = position.y;`,
      vFim: `#if defined( USE_SHADOWMAP ) || NUM_SPOT_LIGHT_COORDS > 0
          worldPosition.xyz += aNor.xyz * .22;
        #endif`,
      fPars: /* glsl */ `varying vec2 vUvP, vChaoP; flat varying vec4 vPl; varying float vAlto;
        uniform vec2 uComodo[24]; uniform int uComodoN;
        bool noComodo(vec2 p) {
          bool d = false;
          for (int i = 0, j = uComodoN - 1; i < uComodoN; j = i++) {
            vec2 a = uComodo[i], b = uComodo[j];
            if ((a.y > p.y) != (b.y > p.y) && p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x) d = !d;
          }
          return d;
        }`,
      cor: /* glsl */ `
        if (uComodoN > 0 && noComodo(vChaoP)) discard;
        vec4 tp = textureLod(tPlantas, vUvP, 0.);
        if (tp.a < .5) discard;
        gMascara = .16;
        diffuseColor.rgb = vec3(1.);
      `,
      saida: /* glsl */ `
        // a luz escolhe o tom na escala da planta, como numa paleta de pixel art
        float claro = dot(reflectedLight.directDiffuse, vec3(.4, .45, .15));
        float tomP = tp.r + vPl.z + min(claro, .9) * .28 - .14;
        float linhaP = tp.g > .5 ? vPl.y : vPl.x;
        vec3 pal = linear(texelFetch(tEscalas, ivec2(int(clamp(tomP, 0., .999) * 8.), int(linhaP + .5)), 0).rgb);
        vec3 outgoingLight = pal * (reflectedLight.directDiffuse + reflectedLight.indirectDiffuse) * 1.08;
      `,
    });

    // ---------------------------------------------------------- pessoas, infectados e itens
    // Modelos do arte.js: cor por face, osso e a pose mandada pelo jogo.
    const boneco = material('boneco', {
      lado: THREE.DoubleSide,
      plano: true,
      vPars: `${GLSL_COPIA} ${GLSL_OSSOS} attribute vec4 aTinta;
        varying vec3 vLocal; flat varying vec3 vCorB; flat varying float vMat; flat varying vec4 vTinta; flat varying float vCorta;`,
      vNormal: 'objectNormal = vec3(0., 1., 0.);',
      vPos: `transformed = colocar(posar(position));
        vLocal = position; vCorB = aCorB; vMat = aMat.x; vTinta = aTinta; vCorta = aGiro.w;`,
      fPars:
        'varying vec3 vLocal; flat varying vec3 vCorB; flat varying float vMat; flat varying vec4 vTinta; flat varying float vCorta;',
      corte: 'if (vCorta > .5) recortar(vMundo);',
      cor: /* glsl */ `
        // o mesmo grão de pixels da cena.js, que some de longe para a imagem não tremer
        float perto = 1. - smoothstep(.03, .11, max(fwidth(vLocal.x) + fwidth(vLocal.z), fwidth(vLocal.y)));
        vec3 pl = floor(vLocal * 24.);
        float grao = (hs(pl.xy + pl.z * 7.3) * .15 - .07) * perto;
        vec3 c = pow(vCorB, vec3(.88)) * 1.2;
        c = c * (1. + grao) + grao * .2;
        c = mix(vec3(dot(c, vec3(.3, .55, .15))), c, 1.22);
        c = mix(c, vTinta.rgb, vTinta.a);
        if (vMat > 9.5) gEmite = c * (.3 + uEscuro);
        gEmite += linear(c) * .14; // nunca some na sombra
        diffuseColor.rgb = linear(clamp(c, 0., 1.2));
      `,
    });

    // ---------------------------------------------------------- só para o mapa de sombras
    const recorteSombra = `precision highp sampler2DArray; uniform sampler2DArray tCor; varying vec3 vU;
        void main() {
          if (vU.z > ${(Texturas3D.RECORTE - 0.5).toFixed(1)} && textureLod(tCor, vU, 0.).a < .45) discard;
          gl_FragColor = vec4(1.);
        }`;
    const sombraMassa = new THREE.ShaderMaterial({
      uniforms: { tCor: U.tCor, uSemCasa: U.uSemCasa },
      vertexShader: `attribute vec3 aUv; attribute vec4 aDado; uniform float uSemCasa; varying vec3 vU;
        void main() {
          vU = vec3(aUv.xy / ${Texturas3D.LADO.toFixed(4)}, aDado.x);
          gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.);
          if (abs(aDado.z - uSemCasa) < .5) gl_Position = vec4(9., 9., 9., 1.);
        }`,
      fragmentShader: recorteSombra,
    });
    const sombraMovel = new THREE.ShaderMaterial({
      uniforms: { tCor: U.tCor },
      vertexShader: `attribute vec3 aUv; attribute vec4 aDado; varying vec3 vU; ${GLSL_COPIA}
        void main() {
          vU = vec3(aUv.xy / ${Texturas3D.LADO.toFixed(4)}, aDado.x);
          gl_Position = projectionMatrix * viewMatrix * vec4(colocar(position), 1.);
        }`,
      fragmentShader: recorteSombra,
    });
    const sombraBoneco = new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      vertexShader: `${GLSL_COPIA} ${GLSL_OSSOS}
        void main() { gl_Position = projectionMatrix * viewMatrix * vec4(colocar(posar(position)), 1.); }`,
      fragmentShader: 'void main() { gl_FragColor = vec4(1.); }',
    });
    const sombraPlanta = new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      uniforms: { tPlantas: U.tPlantas, uSemCasa: U.uSemCasa },
      vertexShader: `attribute vec4 aPos, aRec, aDadoP; attribute vec2 aTam; uniform float uSemCasa; varying vec2 vU;
        void main() {
          // de frente para a luz: a copa projeta uma sombra cheia
          bool centro = mod(aDadoP.w, 2.) > .5;
          vec2 d = normalize(vec2(viewMatrix[0][0], viewMatrix[2][0]) + 1e-5);
          if (aPos.w < 50.) d = vec2(cos(aPos.w), sin(aPos.w));
          vec3 sobe = centro ? vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]) : vec3(0., 1., 0.);
          vec3 pe = aPos.xyz;
          float alt = position.y * aTam.y;
          if (centro) { pe.y += aTam.y * .5; alt -= aTam.y * .5; }
          vU = mix(aRec.xy, aRec.zw, vec2(position.x + .5, position.y));
          gl_Position = projectionMatrix * viewMatrix * vec4(pe + vec3(d.x, 0., d.y) * position.x * aTam.x + sobe * alt, 1.);
          if (uSemCasa > .5 && abs(floor(aDadoP.w * .5) - uSemCasa) < .5) gl_Position = vec4(9., 9., 9., 1.);
        }`,
      fragmentShader: `uniform sampler2D tPlantas; varying vec2 vU;
        void main() { if (textureLod(tPlantas, vU, 0.).a < .5) discard; gl_FragColor = vec4(1.); }`,
    });

    // ---------------------------------------------------------- acabamento
    const acabamento = new THREE.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      uniforms: {
        tCena: { value: null },
        tProf: { value: null },
        tRuido: U.tRuido,
        uPx: { value: new THREE.Vector2() },
        uPlanos: { value: new THREE.Vector2(1, 100) }, // o mais perto e o mais longe que a câmera vê
        uLente: { value: new THREE.Vector4() }, // abertura x e y, pixels por metro a 1 m, inclinação
        uOlho: U.uOlho,
        uDir: { value: new THREE.Vector3() },
        uCam: { value: new THREE.Vector3() },
        uFrente3: U.uFrente3,
        uNevoa: { value: new THREE.Color() },
        uNevoaF: { value: new THREE.Vector4() }, // começo, fim, força ao longe, força rente ao chão
        uSombraCor: { value: new THREE.Color() },
        uLuzCor: { value: new THREE.Color() },
        uTempo: U.uTempo,
        uEscuro: U.uEscuro,
        uSol: { value: new THREE.Vector3(0, 0, 1) }, // para onde fica o sol, nos eixos do mapa
        uDentro: { value: 0 }, // 1 = câmera de dentro do carro: aparece o céu
      },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
      fragmentShader: /* glsl */ `
        precision highp float; precision highp sampler2D;
        uniform sampler2D tCena, tProf, tRuido;
        uniform vec2 uPx, uPlanos;
        uniform vec4 uNevoaF, uLente;
        uniform float uTempo, uEscuro, uDentro;
        uniform vec3 uNevoa, uSombraCor, uLuzCor, uOlho, uDir, uCam, uFrente3, uSol;
        varying vec2 vUv;
        ${Cena.GLSL_CEU}
        float bruto(float x, float y) { return textureLod(tProf, vUv + vec2(x, y) * uPx, 0.).r; }
        float emMetros(float b) { return uPlanos.x * uPlanos.y / (uPlanos.y - b * (uPlanos.y - uPlanos.x)); }
        float bayer(vec2 p) {
          vec2 a = mod(floor(p), 2.), b = mod(floor(p * .5), 2.);
          return (4. * mod(a.x * 2. + a.y * 3., 4.) + mod(b.x * 2. + b.y * 3., 4.) + .5) / 16.;
        }
        void main() {
          vec4 t = textureLod(tCena, vUv, 0.);
          float b = bruto(0., 0.), d = emMetros(b);
          vec3 c = t.rgb;
          // A profundidade guardada é reta sobre um plano: o desvio mostra quinas e silhuetas.
          float ganho = d * d * (uPlanos.y - uPlanos.x) / (uPlanos.y * uPlanos.x);
          float e = bruto(-1., 0.), f = bruto(1., 0.), g = bruto(0., 1.), h = bruto(0., -1.);
          float esc = uLente.z / d, k = esc / 16.;
          float conv = (max(e + f, g + h) - 2. * b) * ganho, conc = (2. * b - min(e + f, g + h)) * ganho;
          float some = smoothstep(4., 11., esc); // de longe o contorno viraria sujeira
          float sil = smoothstep(.34, .8, conv * k) * mix(.35, 1., some), quina = smoothstep(.025, .07, conv * k) * (1. - sil) * some;
          float vinco = smoothstep(.03, .09, conc * k) * some, atras = smoothstep(.5, 2.2, conc * k);
          c *= mix(vec3(1.), vec3(.40, .43, .54), sil * t.a);
          c *= 1. + .17 * quina * t.a;
          c *= 1. - (.17 * vinco * (1. - atras) + .10 * atras) * t.a;
          // oclusão larga: quem está no pé de algo alto escurece um pouco
          float R = clamp(7. * k, 2., 14.), oc = 0., q = R / esc;
          oc += clamp(d - emMetros(bruto(0., -R)) - uLente.w * q, 0., 3.)
            + clamp(d - emMetros(bruto(R, -R * .5)) - (uLente.w * .5 + .55) * q, 0., 3.)
            + clamp(d - emMetros(bruto(-R, -R * .5)) - (uLente.w * .5 + .55) * q, 0., 3.);
          c *= 1. - min(oc * .035, .16) * t.a;
          // posição no mundo a partir da profundidade
          vec2 n2 = vUv * 2. - 1.;
          vec3 raio = uFrente3 + uDir * n2.x * uLente.x + uCam * n2.y * uLente.y, m = uOlho + raio * d;
          // névoa: mais densa ao longe e rente ao chão
          vec2 mg = floor(m.xz * 5.) / 5.;
          float n = textureLod(tRuido, mg * .017 + vec2(uTempo * .0035, uTempo * .0012), 0.).r;
          float n3 = textureLod(tRuido, mg * .041 - vec2(uTempo * .005, 0.), 0.).g;
          float lon = smoothstep(uNevoaF.x, uNevoaF.y, d), baixa = smoothstep(2.6, 0., m.y) * smoothstep(.42, .78, n * .6 + n3 * .4) * uNevoaF.w;
          float nev = clamp(lon * uNevoaF.z + baixa, 0., .82);
          nev = max(nev, smoothstep(uPlanos.y * .8, uPlanos.y * .97, d));
          nev = floor(nev * 14. + bayer(gl_FragCoord.xy)) / 14.;
          c = mix(c, uNevoa, min(nev, 1.));
          if (uDentro > .5 && b > .99999) c = pintarCeu(normalize(raio.xzy), uNevoa, uSol, uEscuro, uTempo);
          // cor: sombra puxa para o azul-petróleo, luz para o amarelo
          c = mix(c, c * c * (3. - 2. * c), .28);
          float l = dot(c, vec3(.3, .55, .15));
          c *= mix(uSombraCor, uLuzCor, smoothstep(.12, .62, l));
          c = mix(vec3(dot(c, vec3(.3, .55, .15))), c, 1.14);
          // paleta reduzida com pontilhado bem leve
          c = floor(c * 44. + bayer(gl_FragCoord.xy)) / 44.;
          gl_FragColor = vec4(clamp(c, 0., 1.), 1.);
        }`,
    });
    // mancha escura embaixo de carros e personagens
    const mancha = new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -4,
      blending: THREE.CustomBlending,
      blendSrc: THREE.ZeroFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.ZeroFactor,
      blendDstAlpha: THREE.OneFactor,
      vertexShader:
        'attribute vec3 aM; varying vec3 vM; void main() { vM = aM; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }',
      fragmentShader: `varying vec3 vM;
        void main() { float r = length(vM.xy); gl_FragColor = vec4(0., 0., 0., vM.z * (1. - smoothstep(.35, 1., r))); }`,
    });
    const brilho = new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      premultipliedAlpha: true, // soma só a cor: a máscara do contorno fica como está
      vertexShader:
        'attribute vec4 aM; varying vec2 vQ; flat varying vec4 vC; void main() { vQ = uv; vC = aM; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }',
      fragmentShader: `varying vec2 vQ; flat varying vec4 vC;
        void main() {
          float r = length(vQ), a = pow(max(0., 1. - r), 1.9) * vC.a * 1.15;
          a = floor(a * 12. + .35) / 12.;
          gl_FragColor = vec4(vC.rgb * a, 0.);
        }`,
    });
    return {
      massa: massa('massa'),
      movel: massa('movel', { MOVEL: 1 }, { corte: 'if (vTinta.w > .5) recortar(vMundo);' }),
      interior: massa(
        'interior',
        { MOVEL: 1 },
        { corte: 'if (vTinta.w > .5) recortar(vMundo);', lado: THREE.DoubleSide },
      ),
      terreno: chao(true),
      pista: chao(false),
      agua,
      planta,
      boneco,
      sombraMassa,
      sombraMovel,
      sombraBoneco,
      sombraPlanta,
      acabamento,
      mancha,
      brilho,
    };
  }

  // ============================================================================
  // MONTAGEM DO RENDERIZADOR
  // ============================================================================
  let mapaDados, rumoDados, luzDados, paredesDados;
  const luzA = new Float32Array(Cena.MAX_LUZES * 4),
    luzB = new Float32Array(Cena.MAX_LUZES * 4),
    luzC = new Float32Array(Cena.MAX_LUZES * 3);
  function iniciar() {
    if (ok !== null) return ok;
    ok = false;
    if (typeof THREE === 'undefined' || !Cena.ok) return ok;
    tela = document.createElement('canvas');
    tela.id = 'cena3d';
    tela.setAttribute('aria-hidden', 'true');
    try {
      const gl = tela.getContext('webgl2', {
        antialias: false,
        alpha: false,
        powerPreference: 'high-performance',
      });
      if (!gl) return ok;
      // sem placa de vídeo tudo seria desenhado pelo processador: fica o visual anterior, mais leve
      const info = gl.getExtension('WEBGL_debug_renderer_info'),
        placa = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : '';
      if (/swiftshader|llvmpipe|software|basic render/i.test(placa) && !endereco.has('forcar3d')) return ok;
      R = new THREE.WebGLRenderer({ canvas: tela, context: gl });
    } catch {
      return ok;
    }
    screenCanvas.after(tela);
    tela.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      caiu = true;
      mostrar();
    });
    tela.addEventListener('webglcontextrestored', () => {
      // as malhas não ficam guardadas na memória: monta tudo de novo
      obra = null;
      quadroN += 2;
      while (descartar());
      for (const nome of [...modelos.keys()]) esquecer(nome);
      aquecido = false;
      caiu = false;
      mostrar();
    });
    R.autoClear = false;
    R.info.autoReset = false;
    R.outputColorSpace = THREE.LinearSRGBColorSpace; // a conversão de cor é nossa
    R.shadowMap.enabled = true;
    R.shadowMap.type = THREE.PCFShadowMap;
    tex = Texturas3D.criar();
    U.tCor.value = tex.cor;
    U.tRel.value = tex.rel;
    U.tPlantas.value = tex.plantas;
    U.tEscalas.value = tex.escalas;
    U.tRuido.value = tex.ruido;
    U.uRecorte.value = new THREE.Vector4();
    U.uOlho.value = new THREE.Vector3();
    U.uFrente3.value = new THREE.Vector3(0, 0, 1);
    U.uDireita.value = new THREE.Vector2(1, 0);
    U.uCima.value = new THREE.Vector3(0, 1, 0);
    U.uMeio.value = new THREE.Vector3(0, 1, 0);
    U.uCeu.value = new THREE.Color();
    U.uLuzA.value = luzA;
    U.uLuzB.value = luzB;
    U.uLuzC.value = luzC;
    mapaDados = new Uint8Array(MN * MN * 4 * CAMADAS);
    const tm = new THREE.DataArrayTexture(mapaDados, MN, MN, CAMADAS);
    tm.magFilter = tm.minFilter = THREE.LinearFilter;
    tm.needsUpdate = true;
    U.tMapa.value = tm;
    rumoDados = new Uint8Array(LADO * LADO * 4 * CAMADAS);
    const tr = new THREE.DataArrayTexture(rumoDados, LADO, LADO, CAMADAS);
    tr.magFilter = tr.minFilter = THREE.NearestFilter;
    tr.needsUpdate = true;
    U.tRumo.value = tr;
    luzDados = new Uint8Array(CASAS * CASAS);
    const tl = new THREE.DataTexture(luzDados, CASAS, CASAS, THREE.RedFormat, THREE.UnsignedByteType);
    tl.needsUpdate = true;
    U.tCasas.value = tl;
    paredesDados = new Float32Array(Cena.RAIOS * Cena.MAX_LUZES).fill(999);
    const tp = new THREE.DataTexture(
      paredesDados,
      Cena.RAIOS,
      Cena.MAX_LUZES,
      THREE.RedFormat,
      THREE.FloatType,
    );
    tp.magFilter = tp.minFilter = THREE.NearestFilter;
    tp.needsUpdate = true;
    U.tParedes.value = tp;

    mat = criarMateriais();
    cena = new THREE.Scene();
    camera = new THREE.Camera();
    camera.matrixAutoUpdate = camera.matrixWorldAutoUpdate = false;
    sol = new THREE.DirectionalLight(0xffffff, 3);
    sol.castShadow = true;
    sol.shadow.camera.layers.enable(1);
    sol.shadow.radius = 1.15;
    cena.add(sol, sol.target);
    ceu = new THREE.HemisphereLight(0xffffff, 0x888888, 2);
    cena.add(ceu);

    alvo = new THREE.WebGLRenderTarget(4, 4, {
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      depthTexture: new THREE.DepthTexture(4, 4, THREE.UnsignedIntType),
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
    const cheio = new THREE.Mesh(g, mat.acabamento);
    cheio.frustumCulled = false;
    pos = { cena: new THREE.Scene(), cam: new THREE.Camera() };
    pos.cena.add(cheio);
    malhaMancha = dinamica(MANCHAS, { position: 3, aM: 3 }, mat.mancha, 5);
    malhaBrilho = dinamica(96, { position: 3, uv: 2, aM: 4 }, mat.brilho, 6);
    prepararMapa();
    separarMiudezas();
    Graficos.aoMudar(ajustarQualidade);
    ok = true;
    ajustarQualidade();
    return ok;
  }
  let nivel = NIVEL.media;
  function ajustarQualidade() {
    nivel = NIVEL[Graficos.v.nivel] || NIVEL.media;
    U.uRelevo.value = nivel.relevo;
    const n = nivel.sombra;
    if (sol.shadow.mapSize.x !== n) {
      sol.shadow.mapSize.set(n, n);
      sol.shadow.map?.dispose();
      sol.shadow.map = null;
    }
    sol.castShadow = !!Graficos.v.sombras;
    mostrar();
  }
  const ligado = () => Graficos.v.visual !== 'anterior';
  /** O visual novo está valendo? (ligado nas opções e possível neste computador) */
  const ativo = () => ligado() && iniciar() && !caiu;
  const mostrar = () => (tela.hidden = !(ligado() && ok && !caiu));

  // ============================================================================
  // CHÃO: distância até o asfalto e a água, sombra das casas e mato, por pedaço
  // ============================================================================
  let sorteio, verdes, ferrovia; // preenchidos no iniciar(): dependem de funções do jogo.js
  function prepararMapa() {
    sorteio = Float32Array.from({ length: 4096 }, rng(771));
    const comCaixa = (p) => ({ p, b: box(p) });
    verdes = BAIRRO.green.map(comCaixa); // áreas verdes: mato mais fechado
    ferrovia = BAIRRO.rail.map(comCaixa);
  }
  /** Ruído suave de 0 a 1, sempre igual no mesmo lugar do mapa. */
  function suave(x, y) {
    const v = (i, j) => sorteio[(i * 73 + j * 179) & 4095],
      i = Math.floor(x),
      j = Math.floor(y);
    let u = x - i,
      w = y - j;
    u = u * u * (3 - 2 * u);
    w = w * w * (3 - 2 * w);
    return (
      (v(i, j) * (1 - u) + v(i + 1, j) * u) * (1 - w) + (v(i, j + 1) * (1 - u) + v(i + 1, j + 1) * u) * w
    );
  }
  const matoEm = (x, y) =>
    suave(x * 0.085 + 40, y * 0.085 + 40) * 0.62 + suave(x * 0.3 + 9, y * 0.3 + 9) * 0.38;
  /** Distância até a borda do asfalto (negativa em cima da pista). */
  function ateAsfalto(x, y) {
    let d = 9;
    for (const q of roads) {
      if (q.w < 4 || !overlaps(q.b, [x - 9, y - 9, x + 9, y + 9])) continue;
      d = Math.min(d, nearest(q.p, x, y).d - q.w / 2);
    }
    return d;
  }
  const papel = document.createElement('canvas');
  papel.width = papel.height = MN;
  const pk = papel.getContext('2d', { willReadFrequently: true });
  /** Pinta polígonos num quadrado do tamanho do pedaço e devolve 0 ou 1 em cada ponto. */
  function pintarMascara(x0, y0, polis) {
    pk.setTransform(1, 0, 0, 1, 0, 0);
    pk.fillStyle = '#000';
    pk.fillRect(0, 0, MN, MN);
    pk.setTransform(MPM, 0, 0, MPM, -x0 * MPM, -y0 * MPM);
    for (const p of polis) polygon(pk, p, '#fff');
    const im = pk.getImageData(0, 0, MN, MN).data,
      m = new Float32Array(MN * MN);
    for (let i = 0; i < m.length; i++) m[i] = im[i * 4] / 255;
    return m;
  }
  /** Trechos de uma linha que passam perto de um retângulo: [x, y, dx, dy, comprimento², meia largura]. */
  function trechos(p, w, perto, volta, seg = []) {
    for (let i = volta ? 0 : 1; i < p.length; i++) {
      const a = p[(i || p.length) - 1],
        b = p[i];
      if (
        Math.max(a[0], b[0]) + w < perto[0] ||
        Math.min(a[0], b[0]) - w > perto[2] ||
        Math.max(a[1], b[1]) + w < perto[1] ||
        Math.min(a[1], b[1]) - w > perto[3]
      )
        continue;
      const dx = b[0] - a[0],
        dy = b[1] - a[1];
      seg.push([a[0], a[1], dx, dy, dx * dx + dy * dy || 1, w]);
    }
    return seg;
  }
  /** Distância de um ponto até o trecho mais próximo, descontada a meia largura. */
  let qual = null; // trecho mais próximo da última conta
  function ateTrecho(seg, x, y, max) {
    let d = max;
    qual = null;
    for (const s of seg) {
      const px = x - s[0],
        py = y - s[1],
        t = Math.max(0, Math.min(1, (px * s[2] + py * s[3]) / s[4])),
        ex = px - t * s[2],
        ey = py - t * s[3],
        k = Math.sqrt(ex * ex + ey * ey) - s[5];
      if (k < d) {
        d = k;
        qual = s;
      }
    }
    return d;
  }
  const AVENIDA = /primary|secondary|tertiary/;
  /** Em etapas curtas, como o resto da montagem. */
  function* mapearChao(p) {
    const x0 = p.ix * LADO - MB / MPM,
      y0 = p.iy * LADO - MB / MPM,
      T = MN / MPM,
      perto = [x0 - 9, y0 - 9, x0 + T + 9, y0 + T + 9],
      seg = [],
      vielas = [],
      rios = [],
      lagos = [];
    for (const q of roads)
      if (overlaps(q.b, perto)) {
        const l = trechos(q.p, q.w / 2, perto);
        for (const s of l) s.push(AVENIDA.test(q.type) ? 255 : /track/.test(q.type) ? 85 : 0);
        (q.w >= 4 ? seg : vielas).push(...l);
      }
    for (const q of rivers) {
      const m = q.loop ? 0 : q.w / 2;
      if (!overlaps(q.b, [perto[0] - m, perto[1] - m, perto[2] + m, perto[3] + m])) continue;
      if (q.loop) {
        lagos.push(q.p);
        trechos(q.p, 0, perto, true, (rios.lagos ||= []));
      } else trechos(q.p, m, perto, false, rios);
    }
    // construções: pintadas e depois borradas para virar oclusão
    const casas = nearby([x0 - 3, y0 - 3, x0 + T + 3, y0 + T + 3]).filter((o) => o.type === 'house'),
      dentro = pintarMascara(
        x0,
        y0,
        casas.map((o) => o.p),
      );
    let oc = dentro.slice();
    for (let v = 0; v < 2; v++)
      for (const [sx, sy] of [
        [1, MN],
        [MN, 1],
      ]) {
        const o2 = new Float32Array(MN * MN),
          rr = 3;
        for (let j = 0; j < MN; j++) {
          const v2 = (i) => oc[Math.max(0, Math.min(MN - 1, i)) * sx + j * sy];
          let soma = 0;
          for (let i = -rr; i < rr; i++) soma += v2(i);
          for (let i = 0; i < MN; i++) {
            soma += v2(i + rr);
            o2[i * sx + j * sy] = soma / (rr * 2 + 1);
            soma -= v2(i - rr);
          }
        }
        oc = o2;
      }
    yield;
    const lago = lagos.length ? pintarMascara(x0, y0, lagos) : null,
      moitas = verdes.filter((v) => overlaps(v.b, perto)),
      verde = moitas.length
        ? pintarMascara(
            x0,
            y0,
            moitas.map((v) => v.p),
          )
        : null,
      temAgua = rios.length > 0 || lago !== null,
      base = p.camada * MN * MN * 4;
    p.asf = new Float32Array(MN * MN);
    p.agua = temAgua ? new Float32Array(MN * MN) : null;
    p.dentro = dentro;
    let molhado = false;
    for (let j = 0; j < MN; j++) {
      if (j % 40 === 39) yield;
      for (let i = 0; i < MN; i++) {
        const x = x0 + (i + 0.5) / MPM,
          y = y0 + (j + 0.5) / MPM,
          n = j * MN + i,
          k = base + n * 4,
          d = ateTrecho(seg, x, y, 9);
        let m = matoEm(x, y),
          a = 9;
        if (temAgua) {
          a = ateTrecho(rios, x, y, 9);
          if (lago) {
            const q = ateTrecho(rios.lagos || [], x, y, 9);
            a = Math.min(a, lago[n] > 0.5 ? -q : q);
          }
          p.agua[n] = a;
          if (a < 0) molhado = true;
          m += 0.22 * Math.max(0, 1 - Math.abs(a - 1.5) / 5);
        }
        if (verde) m += verde[n] * 0.3;
        // B: 0 no meio da viela; de 0,15 para cima é a força do mato
        let b = 0.15 + 0.85 * Math.min(1, m);
        if (vielas.length) b = Math.min(b, 0.04 + Math.max(0, ateTrecho(vielas, x, y, 9) + 0.25) * 0.18);
        p.asf[n] = d;
        mapaDados[k] = Math.max(0, Math.min(255, (d / 12 + 0.5) * 255));
        mapaDados[k + 1] = (1 - Math.min(1, Math.max(0, oc[n] * 1.7 - 0.05))) * 255;
        mapaDados[k + 2] = b * 255;
        mapaDados[k + 3] = Math.max(0, Math.min(255, (a / 12 + 0.5) * 255));
      }
    }
    yield;
    if (!molhado) p.agua = null;
    // direção da rua mais próxima, um ponto por metro
    const br = p.camada * LADO * LADO * 4,
      todos = [...seg, ...vielas];
    let ultimo = p.ix * 0.37;
    for (let j = 0; j < LADO; j++)
      for (let i = 0; i < LADO; i++) {
        const x = p.ix * LADO + i + 0.5,
          y = p.iy * LADO + j + 0.5,
          k = br + (j * LADO + i) * 4;
        ateTrecho(todos, x, y, 40);
        if (qual) ultimo = Math.atan2(qual[3], qual[2]);
        const a = ((ultimo % Math.PI) + Math.PI) % Math.PI;
        rumoDados[k] = Math.round((a / Math.PI) * 255);
        rumoDados[k + 1] = qual ? qual[6] : 0;
        rumoDados[k + 2] = qual ? Math.min(255, (qual[5] / 8) * 255) : 0;
        rumoDados[k + 3] = 255;
      }
    p.mapeado = true;
    for (const t of [U.tMapa.value, U.tRumo.value]) {
      t.addLayerUpdate(p.camada);
      t.needsUpdate = true;
    }
  }
  const pedacoEm = (x, y) => pedacos.get(Math.floor(x / LADO) + ',' + Math.floor(y / LADO));
  /** Lê um dos mapas de distância de um pedaço num ponto. */
  function ler(p, m, x, y) {
    const u = (x - p.ix * LADO) * MPM + MB - 0.5,
      v = (y - p.iy * LADO) * MPM + MB - 0.5,
      i = Math.max(0, Math.min(MN - 2, Math.floor(u))),
      j = Math.max(0, Math.min(MN - 2, Math.floor(v))),
      a = u - i,
      b = v - j,
      k = j * MN + i;
    return (m[k] * (1 - a) + m[k + 1] * a) * (1 - b) + (m[k + MN] * (1 - a) + m[k + MN + 1] * a) * b;
  }
  /** Altura do chão desenhado: pista 0, calçada 13 cm, escadaria da igreja. */
  function altura(x, y) {
    const g = Modelos3D.degrauIgreja(x, y);
    if (g) return g;
    const p = pedacoEm(x, y),
      d = p?.mapeado ? ler(p, p.asf, x, y) : ateAsfalto(x, y);
    return d > 0 ? CHAO : 0;
  }

  // ============================================================================
  // O QUE CADA PEDAÇO TEM
  // ============================================================================
  const pedacos = new Map(),
    camadasLivres = Array.from({ length: CAMADAS }, (_, i) => CAMADAS - 1 - i),
    miudezas = new Map(); // postes caídos e ruas alagadas do cidade.js, por pedaço
  function separarMiudezas() {
    for (const c of city.chunks.values())
      for (const o of c.props) {
        if (o.kind !== 'caido' && o.kind !== 'alagado') continue;
        const k = Math.floor(o.x / LADO) + ',' + Math.floor(o.y / LADO);
        if (!miudezas.has(k)) miudezas.set(k, []);
        miudezas.get(k).push(o);
      }
  }
  let postesN = 0;
  /** Lugar da casa ou do poste no mapa de luzes acesas. */
  const vagaDaCasa = (id) => id + 1;
  function vagaDoPoste(o) {
    if (!o.vaga3d) o.vaga3d = Math.min(CASAS * CASAS - 1, houses.length + 1 + ++postesN);
    return o.vaga3d;
  }

  /** Percorre a curva "valor = 0" de um mapa: chama usar(a, b) com os trechos dentro do pedaço. */
  function curva(p, val, passo, usar) {
    const x0 = p.ix * LADO - MB / MPM + 0.5 / MPM,
      y0 = p.iy * LADO - MB / MPM + 0.5 / MPM;
    for (let j = 0; j + passo < MN; j += passo)
      for (let i = 0; i + passo < MN; i += passo) {
        const v0 = val(i, j),
          v1 = val(i + passo, j),
          v2 = val(i + passo, j + passo),
          v3 = val(i, j + passo);
        if (v0 > 0 === v1 > 0 && v1 > 0 === v2 > 0 && v2 > 0 === v3 > 0) continue;
        const c = [
            [i, j],
            [i + passo, j],
            [i + passo, j + passo],
            [i, j + passo],
          ],
          v = [v0, v1, v2, v3],
          pts = [];
        for (let k = 0; k < 4; k++) {
          const a = v[k],
            b = v[(k + 1) & 3];
          if (a > 0 === b > 0) continue;
          const t = a / (a - b),
            q = c[(k + 1) & 3];
          pts.push([
            x0 + (c[k][0] + (q[0] - c[k][0]) * t) / MPM,
            y0 + (c[k][1] + (q[1] - c[k][1]) * t) / MPM,
          ]);
        }
        if (pts.length !== 2) continue;
        const mx = (pts[0][0] + pts[1][0]) / 2,
          my = (pts[0][1] + pts[1][1]) / 2;
        if (mx < p.ix * LADO || mx >= (p.ix + 1) * LADO || my < p.iy * LADO || my >= (p.iy + 1) * LADO)
          continue;
        const gx = v1 + v2 - v0 - v3,
          gy = v2 + v3 - v0 - v1,
          m = Math.hypot(gx, gy) || 1,
          nx = gx / m,
          ny = gy / m;
        let [a, b] = pts;
        if ((b[0] - a[0]) * ny - (b[1] - a[1]) * nx > 0) [a, b] = [b, a];
        usar(a, b, nx, ny, mx, my);
      }
  }
  /** Guia da calçada: segue a curva "distância até o asfalto = 0". */
  function guias(M, p) {
    const r = rng(p.ix * 311 + p.iy * 97);
    curva(
      p,
      (i, j) => p.asf[j * MN + i],
      M.leve ? 4 : 2,
      (a, b, nx, ny, mx, my) => {
        const trecho = suave(mx * 0.12, my * 0.12),
          amarela = trecho > 0.68 && r() < 0.86,
          h = CHAO + 0.02,
          e = 0.02,
          w = 0.17,
          o = [a[0] * ny - a[1] * nx, 0];
        // desgaste: pedaço de guia quebrado
        if (suave(mx * 1.3 + 7, my * 1.3) > 0.86) return;
        const P = (q, n, y) => [q[0] + nx * n, y, q[1] + ny * n];
        M.pincel('concreto', amarela ? [226, 186, 84] : [196, 190, 178], 0);
        M.face([P(b, -e, -0.02), P(a, -e, -0.02), P(a, -e, h), P(b, -e, h)], {
          ao: [0.6, 0.6, 1, 1],
          origem: o,
        });
        M.pincel('concreto', amarela ? [232, 196, 104] : [214, 208, 194], 0);
        M.face([P(b, -e, h), P(a, -e, h), P(a, w, h), P(b, w, h)], { origem: o });
      },
    );
  }
  /** O rio mais próximo é um córrego canalizado? */
  function canalizado(x, y) {
    let d = 40,
      s = false;
    for (const q of rivers) {
      if (!overlaps(q.b, [x - 30, y - 30, x + 30, y + 30])) continue;
      const k = q.loop ? nearest([...q.p, q.p[0]], x, y).d : Math.abs(nearest(q.p, x, y).d - q.w / 2);
      if (k < d) {
        d = k;
        s = !q.loop && q.w < 10;
      }
    }
    return s;
  }
  /** Barrancos, paredes de concreto dos córregos e muretas das pontes. */
  function margens(M, F, p) {
    if (!p.agua) return;
    const W = (i, j) => {
        const n = Math.max(0, Math.min(MN - 1, j)) * MN + Math.max(0, Math.min(MN - 1, i));
        return Math.max(p.agua[n], PONTE - p.asf[n]);
      },
      x0 = p.ix * LADO - MB / MPM,
      y0 = p.iy * LADO - MB / MPM,
      r = rng(p.ix * 73 + p.iy * 409 + 3),
      concreto = canalizado((p.ix + 0.5) * LADO, (p.iy + 0.5) * LADO);
    // direção para a terra em cada ponto: os trechos vizinhos se encontram sem fresta
    const sobe = (q) => {
      const i = Math.round((q[0] - x0) * MPM - 0.5),
        j = Math.round((q[1] - y0) * MPM - 0.5),
        gx = W(i + 2, j) - W(i - 2, j),
        gy = W(i, j + 2) - W(i, j - 2),
        m = Math.hypot(gx, gy) || 1;
      return [gx / m, gy / m];
    };
    const cima = (pts, op) => {
      const [a, b, c] = pts;
      const ny = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
      M.face(ny > 0 ? pts : [...pts].reverse(), op);
    };
    curva(p, W, 2, (a, b, nx, ny, mx, my) => {
      const ga = sobe(a),
        gb = sobe(b),
        P = (q, g, n, y) => [q[0] + g[0] * n, y, q[1] + g[1] * n],
        ponte = PONTE - ler(p, p.asf, mx, my) > ler(p, p.agua, mx, my);
      if (ponte) {
        const g = [nx, ny];
        M.pincel('concreto', [206, 200, 190], TIPO.parede);
        M.face([P(b, g, 0, -1), P(a, g, 0, -1), P(a, g, 0, 0.95), P(b, g, 0, 0.95)], {
          ao: [0.5, 0.5, 1, 1],
          topo: [2, 2, 0, 0],
        });
        M.face([P(a, g, 0.14, 0), P(b, g, 0.14, 0), P(b, g, 0.14, 0.95), P(a, g, 0.14, 0.95)], {
          topo: [1, 1, 0, 0],
        });
        M.pincel('concreto', [224, 218, 206], 0);
        cima([P(a, g, -0.02, 0.95), P(b, g, -0.02, 0.95), P(b, g, 0.17, 0.95), P(a, g, 0.17, 0.95)]);
        return;
      }
      if (concreto) {
        M.pincel('concreto', [204, 200, 190], TIPO.piso);
        cima([
          P(a, ga, 0.4, CHAO + 0.03),
          P(b, gb, 0.4, CHAO + 0.03),
          P(b, gb, -0.02, CHAO + 0.03),
          P(a, ga, -0.02, CHAO + 0.03),
        ]);
        M.pincel('concreto', [184, 184, 176], TIPO.parede);
        cima(
          [
            P(a, ga, -0.02, CHAO + 0.03),
            P(b, gb, -0.02, CHAO + 0.03),
            P(b, gb, -0.72, -1.1),
            P(a, ga, -0.72, -1.1),
          ],
          {
            ao: [1, 1, 0.55, 0.55],
            topo: [0, 0, 1.4, 1.4],
          },
        );
      } else {
        M.pincel(r() < 0.6 ? 'grama' : 'terra', [214, 214, 190], 0);
        cima(
          [
            P(a, ga, 0.2, CHAO + 0.01),
            P(b, gb, 0.2, CHAO + 0.01),
            P(b, gb, -1.5, -0.95),
            P(a, ga, -1.5, -0.95),
          ],
          {
            ao: [1, 1, 0.5, 0.5],
          },
        );
        for (let k = 0; k < 3; k++) {
          const t = r() * 1.35,
            u = r();
          F.por(
            mx - nx * t,
            CHAO - 0.05 - (t / 1.5) * 0.95,
            my - ny * t,
            0.9 + u * 0.5,
            0.7 + r() * 0.9,
            u < 0.3 ? 'capim' : u < 0.6 ? 'mato2' : u < 0.85 ? 'mato' : 'capim2',
            r() < 0.25 ? 'palha' : 'mato',
            { tom: (u - 0.5) * 0.16 },
          );
        }
      }
      // aguapés encostados na margem
      if (r() < (concreto ? 0.04 : 0.3)) {
        const t = (concreto ? 0.9 : 1.5) + r() * 1.8;
        F.por(mx - nx * t, NIVEL_AGUA - 0.03, my - ny * t, 1.1 + r() * 0.5, 0.42, 'rasteira', 'mato', {
          tom: 0.05,
        });
      }
    });
  }

  /** Mato, arbustos e flores nos terrenos, na beira da calçada e nas rachaduras. */
  function plantar(F, M, p) {
    const x0 = p.ix * LADO,
      y0 = p.iy * LADO,
      r = rng(p.ix * 9089 + p.iy * 7919 + 17),
      base = p.camada * MN * MN * 4,
      n = 5200;
    let arbustos = 0;
    for (let k = 0; k < n; k++) {
      const x = x0 + r() * LADO,
        y = y0 + r() * LADO,
        t = r(),
        t2 = r(),
        t3 = r(),
        i = Math.min(MN - 1, Math.floor((x - x0) * MPM) + MB),
        j = Math.min(MN - 1, Math.floor((y - y0) * MPM) + MB),
        ponto = j * MN + i;
      if (p.dentro[ponto] > 0.02) continue;
      if (p.agua && p.agua[ponto] < 0.15) continue;
      const d = ler(p, p.asf, x, y),
        b = mapaDados[base + ponto * 4 + 2] / 255;
      if (d > 0 && b < 0.1) continue; // viela
      const g = Math.max(0, (b - 0.15) / 0.85);
      if (d < 0) {
        // rachaduras do asfalto e canto da sarjeta
        const chance = d > -0.35 ? 0.42 : 0.05;
        if (t > chance * (0.5 + g)) continue;
        F.por(
          x,
          0,
          y,
          0.8 + t2 * 0.4,
          0.35 + t3 * 0.45,
          t3 < 0.5 ? 'mato3' : t3 < 0.8 ? 'rasteira' : 'mato',
          t2 < 0.3 ? 'palha' : 'mato',
          { tom: (t2 - 0.5) * 0.12 },
        );
        continue;
      }
      if (d < 1.42) {
        const beira = d > 1.05 ? 0.42 : d < 0.35 && d > 0.17 ? 0.1 : 0.05;
        if (t > beira * (0.4 + g * 1.2)) continue;
        F.por(
          x,
          CHAO,
          y,
          0.8 + t2 * 0.5,
          0.4 + t3 * 0.6,
          t3 < 0.55 ? 'mato3' : t3 < 0.85 ? 'mato' : 'rasteira',
          t2 < 0.22 ? 'palha' : 'mato',
          { tom: (t2 - 0.5) * 0.14 },
        );
        continue;
      }
      if (Modelos3D.degrauIgreja(x, y)) continue;
      // terrenos: quanto mais "mato" no mapa, mais alto e fechado
      const v = g + (suave(x * 0.7, y * 0.7) - 0.5) * 0.3;
      if (v < 0.36 || t > 0.35 + (v - 0.36) * 2.6) continue;
      const alto = Math.min(1.9, 0.55 + (v - 0.36) * 2.1),
        palha = suave(x * 0.05 + 3, y * 0.05 + 80) > 0.6;
      if (t2 < 0.012 && arbustos < 16) {
        arbustos++;
        const R2 = 0.55 + t3 * 0.75;
        F.copa(x, CHAO + R2 * 0.55, y, R2, 14, r, ['copa', 'copa2', 'copa3'], t3 < 0.5 ? 'copa' : 'mato', {
          tom: (t3 - 0.5) * 0.1,
        });
        continue;
      }
      const cel =
        t2 < 0.36
          ? 'mato'
          : t2 < 0.6
            ? 'mato2'
            : t2 < 0.76
              ? 'mato3'
              : t2 < 0.86
                ? 'capim'
                : t2 < 0.91
                  ? 'capim2'
                  : t2 < 0.945
                    ? 'samambaia'
                    : t2 < 0.97
                      ? 'florzinha'
                      : 'mamona';
      F.por(
        x,
        CHAO - 0.02,
        y,
        1.05 + t3 * 0.55,
        (cel === 'capim2' ? 1.2 : cel === 'mamona' ? 1.3 : 0.75) * alto + t3 * 0.3,
        cel,
        palha && t3 < 0.6 ? 'palha' : 'mato',
        {
          tom: (t3 - 0.5) * 0.16 + (v - 0.6) * 0.12,
          flor: t3 < 0.4 ? 'branca' : t3 < 0.75 ? 'ipe' : 'primavera',
        },
      );
    }
    if (M.leve) return;
    // entulho encostado nas casas
    const ent = rng(p.ix * 51 + p.iy * 131 + 5);
    for (let k = 0; k < 26; k++) {
      const x = x0 + ent() * LADO,
        y = y0 + ent() * LADO,
        d = ler(p, p.asf, x, y);
      if (d < 0.75 || d > 4 || blocked(x + 0.5, y) || blocked(x - 0.5, y)) continue;
      if (ler(p, p.dentro, x, y) > 0.01 || (p.agua && ler(p, p.agua, x, y) < 1)) continue;
      Modelos3D.entulho(M, F, x, y, ent() * 6.28, ent);
    }
  }

  /** O que nasce neste pedaço: casas, árvores e postes cujo centro cai dentro dele. */
  function levantar(p) {
    const x0 = p.ix * LADO,
      y0 = p.iy * LADO;
    p.itens = nearby([x0, y0, x0 + LADO, y0 + LADO]).filter(
      (o) =>
        (o.type === 'house' || o.type === 'tree' || o.type === 'pole') &&
        Math.floor(o.x / LADO) === p.ix &&
        Math.floor(o.y / LADO) === p.iy,
    );
    p.casas = p.itens.filter((o) => o.type === 'house');
    p.postes = p.itens.filter((o) => o.type === 'pole');
    p.postes.forEach(vagaDoPoste);
  }
  /** Depois de mandar para a placa, a cópia na memória não serve para mais nada. */
  const soltar = (g) => {
    for (const a of [...Object.values(g.attributes), g.index])
      if (
        a &&
        a !== quadPlanta?.index &&
        a !== quadPlanta?.attributes.position &&
        a !== quadPlanta?.attributes.normal
      )
        a.onUpload(function () {
          this.array = null;
        });
  };
  /**
   * Monta um pedaço em etapas curtas (cada yield devolve a vez ao jogo).
   * leve: a versão de longe, que também é a que faz sombra.
   */
  function* montar(p, leve) {
    if (!p.mapeado) {
      yield* mapearChao(p);
      levantar(p);
      yield;
    }
    const M = new Modelos3D.Massa(leve ? 9000 : 26000),
      F = new Modelos3D.Folhagem(leve),
      grupo = new THREE.Group(),
      meu = (x, y) => Math.floor(x / LADO) === p.ix && Math.floor(y / LADO) === p.iy;
    M.leve = leve;
    guias(M, p);
    margens(M, F, p);
    const faixa = [p.ix * LADO, p.iy * LADO, (p.ix + 1) * LADO, (p.iy + 1) * LADO];
    for (const q of ferrovia) if (overlaps(q.b, faixa)) Modelos3D.trilhos(M, q.p, meu);
    for (const o of miudezas.get(p.k) || [])
      if (o.kind === 'caido') Modelos3D.posteCaido(M, F, o);
      else if (ler(p, p.asf, o.x, o.y) < -0.8) Modelos3D.alagado(M, o);
    yield;
    let feitas = 0;
    for (const o of p.itens) {
      if (o.type === 'house') {
        const e = Mundo.entrada(o),
          // um comércio a cada tantas casas de frente larga
          loja =
            e && (o.special.shop || (o.id * 7919) % 100 < 26)
              ? (o.id * 5 + (o.id >> 4)) % Modelos3D.NEGOCIOS
              : undefined;
        Modelos3D.casa(M, F, o, { vaga: vagaDaCasa(o.id), loja });
        M.casa = F.casa = 0;
        M.semente = 0;
        if (!leve || ++feitas % 4 === 0) yield;
      } else if (o.type === 'tree') Modelos3D.arvore(M, F, o);
      else {
        Modelos3D.poste(M, F, o);
        Modelos3D.fiacao(M, o);
      }
    }
    yield;
    M.semente = 3;
    plantar(F, M, p);
    yield;
    // ---- malhas
    const m = new THREE.Mesh(M.geometria(), mat.massa);
    m.receiveShadow = true;
    m.castShadow = leve;
    m.customDepthMaterial = mat.sombraMassa;
    soltar(m.geometry);
    grupo.add(m);
    if (!leve) yield;
    const f = malhaPlantas(F);
    f.castShadow = leve;
    grupo.add(f);
    grupo.visible = false;
    cena.add(grupo);
    if (leve) {
      p.leve = grupo;
      p.chao = placasDoChao(p);
      cena.add(p.chao);
    } else p.cheio = grupo;
    luzesT = 0; // confere já as luzes das casas novas
  }
  /** Pista, terreno e água: três quadrados; quem recorta cada um é o mapa do chão. */
  function placasDoChao(p) {
    const grupo = new THREE.Group(),
      a = p.ix * LADO,
      b = a + LADO,
      d = p.iy * LADO,
      e = d + LADO,
      ped = [p.camada, a, d];
    for (const [y, mt] of [
      [0, mat.pista],
      [CHAO, mat.terreno],
      ...(p.agua ? [[NIVEL_AGUA, mat.agua]] : []),
    ]) {
      const c = new THREE.BufferGeometry();
      c.setAttribute('position', new THREE.Float32BufferAttribute([a, y, e, b, y, e, b, y, d, a, y, d], 3));
      c.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
      c.setAttribute('aPed', new THREE.Float32BufferAttribute([...ped, ...ped, ...ped, ...ped], 3));
      c.setIndex([0, 1, 2, 0, 2, 3]);
      const q = new THREE.Mesh(c, mt);
      q.receiveShadow = true;
      grupo.add(q);
    }
    return grupo;
  }

  let quadPlanta = null;
  function malhaPlantas(F) {
    const l = F.l,
      n = l.length;
    // embaralha: com menos zoom dá para desenhar só uma parte sem abrir buracos
    const mato = [],
      resto = [];
    for (const q of l) (q[5] >= 7 && q[5] <= 11 ? mato : resto).push(q);
    const s = rng(99);
    for (let i = mato.length - 1; i > 0; i--) {
      const j = Math.floor(s() * (i + 1));
      [mato[i], mato[j]] = [mato[j], mato[i]];
    }
    const tudo = [...resto, ...mato],
      rec = Modelos3D.CELAS.map((c) => Texturas3D.recorte(c));
    const aPos = new Float32Array(n * 4),
      aTam = new Float32Array(n * 2),
      aRec = new Float32Array(n * 4),
      aNor = new Float32Array(n * 4),
      aDado = new Float32Array(n * 4);
    let mx = 0,
      my = 0,
      mz = 0;
    tudo.forEach((q, i) => {
      aPos.set([q[0], q[1], q[2], q[6]], i * 4);
      aTam.set([q[3], q[4]], i * 2);
      const c = rec[q[5]],
        // metade das placas espelhada: menos repetição
        vira = i % 2 && q[5] !== 6;
      aRec.set(vira ? [c[2], c[1], c[0], c[3]] : [c[0], c[1], c[2], c[3]], i * 4);
      const v = q[7],
        L = Math.hypot(v[0], v[1], v[2]) || 1;
      aNor.set([v[0] / L, v[1] / L, v[2] / L, q[11]], i * 4);
      aDado.set([q[8], q[9], q[10], q[12]], i * 4);
      mx += q[0] / n;
      my += q[1] / n;
      mz += q[2] / n;
    });
    if (!quadPlanta) {
      quadPlanta = new THREE.BufferGeometry();
      quadPlanta.setAttribute(
        'position',
        new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3),
      );
      quadPlanta.setAttribute(
        'normal',
        new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3),
      );
      quadPlanta.setIndex([0, 1, 2, 0, 2, 3]);
    }
    const g = new THREE.InstancedBufferGeometry(),
      I = THREE.InstancedBufferAttribute;
    g.index = quadPlanta.index;
    g.setAttribute('position', quadPlanta.attributes.position);
    g.setAttribute('normal', quadPlanta.attributes.normal);
    g.setAttribute('aPos', new I(aPos, 4));
    g.setAttribute('aTam', new I(aTam, 2));
    g.setAttribute('aRec', new I(aRec, 4));
    g.setAttribute('aNor', new I(aNor, 4));
    g.setAttribute('aDadoP', new I(aDado, 4));
    g.instanceCount = n;
    let raio = 0;
    for (const q of tudo) raio = Math.max(raio, Math.hypot(q[0] - mx, q[1] - my, q[2] - mz) + 2);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(mx, my, mz), raio);
    soltar(g);
    const m = new THREE.Mesh(g, mat.planta);
    m.receiveShadow = true;
    m.customDepthMaterial = mat.sombraPlanta;
    m.userData = { resto: resto.length, mato: mato.length };
    return m;
  }

  // ============================================================================
  // PEDAÇOS PERTO DA CÂMERA: montados aos poucos, os mais próximos primeiro
  // ============================================================================
  let obra = null, // [pedaço, etapas, leve] em construção
    quadroN = 0,
    focoAntes = null,
    falta = 0;
  const cheios = new Set(); // pedaços com a versão completa pronta
  function pegarPedaco(i, j) {
    const k = i + ',' + j;
    let p = pedacos.get(k);
    if (!p) {
      if (!camadasLivres.length && !descartar()) return null;
      p = { ix: i, iy: j, k, camada: camadasLivres.pop(), casas: [], postes: [], leve: null, cheio: null };
      pedacos.set(k, p);
    }
    return p;
  }
  function apagar(grupo) {
    if (!grupo) return;
    cena.remove(grupo);
    for (const m of grupo.children) m.geometry.dispose();
  }
  function descartar() {
    let pior = null;
    for (const p of pedacos.values())
      if (p.usado < quadroN - 1 && p !== obra?.[0] && (!pior || p.usado < pior.usado)) pior = p;
    if (!pior) return false;
    for (const g of [pior.leve, pior.cheio, pior.chao]) apagar(g);
    cheios.delete(pior);
    camadasLivres.push(pior.camada);
    pedacos.delete(pior.k);
    return true;
  }
  /**
   * Escolhe o que aparece neste quadro e constrói o que falta, gastando poucos
   * milissegundos. Primeiro vem a versão leve de tudo o que está na tela; depois a completa
   * do que está perto; por último o que fica logo fora da tela.
   */
  function abastecer(v, foco, entrou) {
    quadroN++;
    const pulou = entrou || !focoAntes || Math.hypot(foco.x - focoAntes[0], foco.y - focoAntes[1]) > 25;
    focoAntes = [foco.x, foco.y];
    const altoTela = Cena.camera.altura / 2 / v.tanY, // pixels por metro a 1 m da câmera
      alcance = Math.min(v.longe, 420),
      R = Math.ceil(alcance / LADO) + 1,
      ci = Math.floor(foco.x / LADO),
      cj = Math.floor(foco.y / LADO),
      naTela = [],
      fila = [];
    for (let i = ci - R; i <= ci + R; i++)
      for (let j = cj - R; j <= cj + R; j++) {
        const x = (i + 0.5) * LADO,
          y = (j + 0.5) * LADO,
          visto = Cena.visivel(x, y, 3, 37),
          dF = Math.hypot(x - foco.x, y - foco.y);
        // o que está logo fora da tela também é montado, para nada surgir de repente
        if (!visto && dF > 62 && (naTela.length > CAMADAS - 24 || !Cena.visivel(x, y, 3, 37 + LADO)))
          continue;
        const dx = x - v.olho[0],
          dy = y - v.olho[1],
          fundo = dx * v.D[0] + dy * v.D[1] - v.olho[2] * v.D[2];
        if (fundo > alcance + 30) continue;
        naTela.push([visto ? Math.max(1, fundo - 20) : 1e4 + dF, i, j, visto]);
      }
    naTela.sort((a, b) => a[0] - b[0]);
    for (const p of cheios) if (p.cheio) p.cheio.visible = false;
    for (const p of pedacos.values()) {
      if (p.leve) p.leve.visible = false;
      if (p.chao) p.chao.visible = false;
    }
    falta = 0;
    for (const [d, i, j, visto] of naTela) {
      const p = pegarPedaco(i, j);
      if (!p) break;
      p.usado = quadroN;
      const esc = altoTela / d,
        querCheio = visto && esc > nivel.perto * (p.cheio ? 0.85 : 1);
      if (!p.leve) {
        fila.push([visto ? d : d + 5000, p, true]);
        if (visto) falta++;
      }
      if (querCheio) {
        p.querido = quadroN;
        if (!p.cheio) fila.push([2000 + d, p, false]);
      }
      if (p.leve) {
        p.chao.visible = p.leve.visible = true;
        const mostra = querCheio && p.cheio;
        if (mostra) p.cheio.visible = true;
        // com a versão completa na tela, a leve só serve para fazer sombra
        for (const m of p.leve.children) m.layers.set(mostra ? 1 : 0);
        // de longe o mato vira só cor: desenha menos placas
        const dens = Math.min(1, nivel.mato * Math.min(1.1, 0.35 + esc / 26));
        for (const g of [p.leve, mostra ? p.cheio : null]) {
          const m = g?.children[1];
          if (m) m.geometry.instanceCount = m.userData.resto + Math.round(m.userData.mato * dens);
        }
      }
    }
    fila.sort((a, b) => a[0] - b[0]);
    // chegou de repente em outro lugar: vale um engasgo curto para não aparecer o vazio
    const verba = falta ? (entrou ? 350 : pulou ? 900 : 12) : 5,
      fim = performance.now() + verba;
    for (;;) {
      const urgente = fila.find(([, p, leve]) => !(leve ? p.leve : p.cheio));
      if (obra && (!pedacos.has(obra[0].k) || (urgente && urgente[2] && !obra[2]))) {
        obra[0].parada = obra[2] ? null : obra[1]; // continua depois
        obra = null;
      }
      if (!obra) {
        if (!urgente) break;
        const [, p, leve] = urgente;
        obra = [p, (!leve && p.parada) || montar(p, leve), leve];
        if (!leve) p.parada = null;
      }
      if (obra[1].next().done) {
        const [p, , leve] = obra;
        if (leve) {
          p.chao.visible = p.leve.visible = true;
          for (const m of p.leve.children) m.layers.set(0);
        } else {
          cheios.add(p);
          p.cheioEm = quadroN;
        }
        obra = null;
      }
      if (performance.now() > fim) break;
      if (pulou && verba > 100 && !fila.some(([d, p, leve]) => leve && d < 5000 && !p.leve)) break;
    }
    // versões completas que ficaram para trás
    if (cheios.size > nivel.cheios) {
      let velho = null;
      for (const p of cheios)
        if ((p.querido || 0) < quadroN - 30 && (!velho || p.querido < velho.querido)) velho = p;
      if (velho) {
        apagar(velho.cheio);
        velho.cheio = null;
        cheios.delete(velho);
      }
    }
  }

  // ============================================================================
  // O QUE SE MEXE: veículos, portas, pessoas, itens e o interior das casas
  // O jogo pede cada modelo pelo nome (Cena.modelo). Veículos, portas e interiores têm versão
  // própria aqui; pessoas, infectados e itens são os mesmos modelos do arte.js.
  // ============================================================================
  const modelos = new Map(),
    NENHUM = { nada: true };
  const ATRIB = { aLugar: 4, aGiro: 4, aInst: 4, aTinta: 4 },
    ATRIB_BONECO = { aLugar: 4, aGiro: 4, aTinta: 4, aOssos: 4, aCorpo: 4 };
  /** Modelo desenhado em várias cópias de uma vez. */
  function copias(geo, material, sombra, attrs, extra) {
    const g = new THREE.InstancedBufferGeometry();
    g.index = geo.index;
    for (const [k, a] of Object.entries(geo.attributes)) if (!(k in attrs)) g.setAttribute(k, a);
    const m = new THREE.Mesh(g, material);
    m.castShadow = m.receiveShadow = true;
    m.customDepthMaterial = sombra;
    m.frustumCulled = false;
    m.visible = false;
    cena.add(m);
    const h = { malha: m, attrs, cap: 0, n: 0, ...extra };
    crescer(h, 4);
    return h;
  }
  function crescer(h, cap) {
    const g = h.malha.geometry;
    if (h.cap) g.dispose();
    for (const [k, t] of Object.entries(h.attrs)) {
      const velho = g.attributes[k]?.array,
        a = new Float32Array(cap * t);
      if (velho) a.set(velho);
      g.setAttribute(k, new THREE.InstancedBufferAttribute(a, t).setUsage(THREE.DynamicDrawUsage));
    }
    delete g._maxInstanceCount;
    h.cap = cap;
  }
  /** Faces do arte.js (x, y para a frente, z para cima) numa malha do Three.js. */
  function geometriaBoneco(faces) {
    let n = 0;
    for (const f of faces) n += (f[0].length - 2) * 3;
    const pos = new Float32Array(n * 3),
      cor = new Uint8Array(n * 4),
      dado = new Float32Array(n * 2);
    let k = 0;
    for (const [v, c, mt = 1, osso = 0] of faces)
      for (let j = 1; j < v.length - 1; j++)
        for (const p of [v[0], v[j], v[j + 1]]) {
          pos.set([p[0], p[2], p[1]], k * 3);
          for (let q = 0; q < 3; q++) cor[k * 4 + q] = Math.max(0, Math.min(255, Math.round(c[q] * 255)));
          dado.set([mt, osso], k * 2);
          k++;
        }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aCorB', new THREE.BufferAttribute(cor, 4, true));
    g.setAttribute('aMat', new THREE.BufferAttribute(dado, 2));
    return g;
  }
  function criarModelo(nome, fazer) {
    if (nome.startsWith('janelas-')) return NENHUM; // aqui o próprio vidro da casa acende
    const massa = (M, extra, mt = mat.movel) => copias(M.geometria(), mt, mat.sombraMovel, ATRIB, extra),
      carro = /^carro-(\d+)-(\d)$/.exec(nome);
    if (carro) {
      const i = Number(carro[1]),
        ruim = carro[2] === '1',
        [, comp, larg, , cor] = art.vehicles[i];
      return massa(Modelos3D.veiculo(i, ruim), {
        tipo: 'veiculo',
        cor: Modelos3D.viva(cor).map((v) => v / 255),
        ruim,
        mancha: [comp / 2 + 0.45, larg / 2 + 0.45],
      });
    }
    if (nome === 'carroca')
      return massa(Modelos3D.veiculo(-1), { tipo: 'veiculo', cor: [1, 1, 1], mancha: [1.7, 1.1] });
    if (nome.startsWith('porta-')) return massa(Modelos3D.porta(nome.slice(6)), { tipo: 'porta' });
    if (nome === 'comodo') return massa(Modelos3D.comodo(fazer()), { tipo: 'comodo' }, mat.interior);
    return copias(geometriaBoneco(fazer()), mat.boneco, mat.sombraBoneco, ATRIB_BONECO, {
      tipo: 'boneco',
      gente: /^(gente|zumbi)-/.test(nome),
      chato: nome === 'sangue',
    });
  }
  /** Modelo guardado por nome; "fazer" só roda na primeira vez. */
  function modelo(nome, fazer) {
    let m = modelos.get(nome);
    if (!m) modelos.set(nome, (m = criarModelo(nome, fazer)));
    return m;
  }
  function esquecer(nome) {
    const m = modelos.get(nome);
    modelos.delete(nome);
    if (!m?.malha) return;
    cena.remove(m.malha);
    m.malha.geometry.dispose();
  }
  /** Cópia que só faz sombra: o próprio carro ou corpo, com a câmera em primeira pessoa. */
  function soSombra(h) {
    if (!h.sombra) {
      const { malha, attrs, tipo, cor, ruim, mancha, gente } = h;
      h.sombra = copias(malha.geometry, malha.material, malha.customDepthMaterial, attrs, {
        tipo,
        cor,
        ruim,
        mancha,
        gente,
      });
      h.sombra.malha.layers.set(1);
      modelos.set('sombra-' + modelos.size, h.sombra);
    }
    return h.sombra;
  }
  const CORES_PORTA = [
    [0.84, 0.66, 0.5],
    [0.66, 0.77, 0.75],
    [0.89, 0.86, 0.79],
    [0.6, 0.37, 0.31],
  ];
  const semOsso = [0, 0, 0, 0];
  /** Põe cada objeto do quadro na lista de cópias do modelo dele. */
  function espalhar(q) {
    for (const h of modelos.values()) h.n = 0;
    const casa = q.menosCasa === null ? null : houses[q.menosCasa];
    for (const o of q.objetos) {
      let h = o.m;
      if (!h || h.nada || !h.malha) continue;
      if (o.soSombra) h = soSombra(h);
      if (h.n >= h.cap) crescer(h, h.cap * 2);
      const n = h.n++,
        g = h.malha.geometry.attributes,
        a = o.a || 0,
        dentro = casa && (h.tipo === 'comodo' || inside(casa.p, o.x, o.y)),
        // o piso de dentro fica 3 cm acima do terreno
        chaoAqui = dentro ? CHAO - 0.07 : h.tipo === 'porta' ? CHAO - 0.07 : altura(o.x, o.y),
        y = (o.z || 0) + chaoAqui;
      let tombo = 0,
        desce = 0;
      if (h.tipo === 'veiculo') {
        const c = o.veiculo || {},
          n0 = c.i ?? 0;
        if (h.ruim && !(c.v || c.lat)) {
          // abandonado: meio torto e com pneu murcho
          tombo = ((n0 % 7) - 3) * 0.008;
          desce = 0.05;
        }
        g.aInst.setXYZW(
          n,
          (n0 * 7.13) % 31,
          c.farol && c.vida > 0 ? 1 : 0,
          c.freando ? 1 : c.farol ? 0.35 : 0,
          h.ruim ? 1 : 0.35,
        );
        g.aTinta.setXYZW(n, ...h.cor, 0);
        manchas.push([o.x, y + 0.004, o.y, Math.sin(-a), Math.cos(a), ...h.mancha, 0.62]);
      } else if (h.tipo === 'boneco') {
        const t = o.tinta || semOsso;
        g.aTinta.setXYZW(n, t[0], t[1], t[2], t[3]);
        g.aOssos.setXYZW(n, ...(o.ossos || semOsso));
        g.aCorpo.setXYZW(n, ...(o.corpo || semOsso));
        if (h.gente && !(o.corpo?.[3] && Math.abs(o.corpo[3]) > 0.4))
          manchas.push([o.x, chaoAqui + (dentro ? 0.12 : 0.02), o.y, 1, 0, 0.46, 0.4, 0.42]);
      } else {
        const c = h.tipo === 'porta' ? CORES_PORTA[Math.abs(Math.round(o.x * 3 + o.y * 5)) % 4] : [1, 1, 1];
        g.aInst.setXYZW(n, 0, 0, 0, 0);
        g.aTinta.setXYZW(n, ...c, 0);
      }
      g.aLugar.setXYZW(n, o.x, y - desce, o.y, o.escala || 1);
      g.aGiro.setXYZW(n, Math.cos(a), Math.sin(a), tombo, o.recorta ? 1 : 0);
    }
    for (const h of modelos.values()) {
      if (!h.malha) continue;
      h.malha.visible = h.n > 0;
      h.malha.castShadow = !h.chato;
      h.malha.geometry.instanceCount = h.n;
      if (h.n) for (const k of Object.keys(h.attrs)) h.malha.geometry.attributes[k].needsUpdate = true;
    }
  }

  // ---------------------------------------------------------- bonecos feitos de sprites
  const cartazes = new Map();
  function fazerCartaz(tela) {
    // a versão reduzida do Three.js só traz as texturas de dados: a comum é a classe-mãe delas
    const Textura = Object.getPrototypeOf(THREE.DataTexture),
      t = new Textura(tela);
    t.premultiplyAlpha = true;
    t.magFilter = 1003; /* NearestFilter */
    t.minFilter = 1008; /* LinearMipmapLinearFilter */
    t.generateMipmaps = true;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    const m = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({
        side: THREE.DoubleSide,
        uniforms: {
          tFoto: { value: t },
          uMeio3: { value: new THREE.Vector3() },
          uLado3: { value: new THREE.Vector3() },
          uCima3: { value: new THREE.Vector3() },
          uPuxa: { value: new THREE.Vector3() },
          uLuz3: { value: new THREE.Vector3() },
          uFerido: { value: 0 },
        },
        vertexShader: `
          uniform vec3 uMeio3, uLado3, uCima3, uPuxa; varying vec2 vUvF;
          void main() {
            vUvF = position.xy * .5 + .5;
            vec3 p = uMeio3 + uLado3 * position.x + uCima3 * position.y;
            gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
            vec4 perto = projectionMatrix * viewMatrix * vec4(p + uPuxa, 1.);
            if (perto.w > .1) gl_Position.z = perto.z / perto.w * gl_Position.w;
          }`,
        fragmentShader: `
          uniform sampler2D tFoto; uniform vec3 uLuz3; uniform float uFerido; varying vec2 vUvF;
          void main() {
            vec4 t = texture2D(tFoto, vUvF);
            if (t.a < .5) discard;
            vec3 cr = pow(mix(t.rgb / t.a, vec3(.85, .16, .1), uFerido), vec3(2.2)) * uLuz3;
            cr = cr * (1. + cr * .11) / (1. + cr);
            gl_FragColor = vec4(sqrt(max(cr * 1.55, 0.)), .2);
          }`,
      }),
    );
    m.frustumCulled = false;
    cena.add(m);
    return m;
  }
  function pintarCartazes(q, v) {
    for (const m of cartazes.values()) m.visible = false;
    for (const o of q.objetos) {
      if (!o.foto || o.fora) continue;
      const casa = q.menosCasa === null ? null : houses[q.menosCasa],
        meio = (o.z || 0) + 0.912 + (casa && inside(casa.p, o.x, o.y) ? CHAO - 0.07 : altura(o.x, o.y));
      if (!Cena.visivel(o.x, o.y, meio, 1.4)) continue;
      const f = XavierSprites.foto(o.foto, meio, v.olho),
        l = XavierSprites.claridade(o.foto, q);
      let m = cartazes.get(o.foto.id);
      if (!m) cartazes.set(o.foto.id, (m = fazerCartaz(f.tela)));
      const u = m.material.uniforms,
        e = [v.olho[0] - o.x, v.olho[2] - meio, v.olho[1] - o.y],
        n = Math.hypot(...e) || 1;
      m.visible = true;
      u.tFoto.value.needsUpdate = true;
      u.uMeio3.value.set(o.x, meio, o.y);
      u.uLado3.value.set(f.R[0], f.R[2], f.R[1]).multiplyScalar(f.meia);
      u.uCima3.value.set(f.U[0], f.U[2], f.U[1]).multiplyScalar(f.meia);
      u.uPuxa.value.set(...e).multiplyScalar(f.puxa / n);
      const luz = ['r', 'g', 'b'].map(
        (c, i) =>
          (sol.color[c] * sol.intensity * 0.5 * l.sol +
            ceu.color[c] * ceu.intensity * 0.75 +
            l.luzes[i] * 5.4) /
          Math.PI,
      );
      u.uLuz3.value.set(...luz);
      u.uFerido.value = o.ferido;
    }
  }

  // ---------------------------------------------------------- manchas no chão e brilho das lâmpadas
  const MANCHAS = 260;
  let malhaMancha, malhaBrilho;
  const manchas = [];
  function dinamica(n, attrs, material, ordem) {
    const g = new THREE.BufferGeometry();
    for (const [nome, t] of Object.entries(attrs))
      g.setAttribute(
        nome,
        new THREE.BufferAttribute(new Float32Array(n * 4 * t), t).setUsage(THREE.DynamicDrawUsage),
      );
    const idx = new Uint16Array(n * 6);
    for (let i = 0; i < n; i++)
      idx.set(
        [0, 1, 2, 0, 2, 3].map((v) => v + i * 4),
        i * 6,
      );
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    const m = new THREE.Mesh(g, material);
    m.frustumCulled = false;
    m.renderOrder = ordem;
    cena.add(m);
    return m;
  }
  const CANTOS = [
    [-1, 1],
    [1, 1],
    [1, -1],
    [-1, -1],
  ];
  function pintarManchas() {
    const g = malhaMancha.geometry.attributes,
      n = Math.min(MANCHAS, manchas.length);
    for (let i = 0; i < n; i++) {
      const [x, y, z, dx, dz, a, b, f] = manchas[i];
      CANTOS.forEach(([u, v], k) => {
        g.position.setXYZ(i * 4 + k, x + dx * u * a - dz * v * b, y, z + dz * u * a + dx * v * b);
        g.aM.setXYZ(i * 4 + k, u, v, f);
      });
    }
    malhaMancha.visible = n > 0;
    malhaMancha.geometry.setDrawRange(0, n * 6);
    g.position.needsUpdate = g.aM.needsUpdate = true;
    manchas.length = 0;
  }
  function pintarBrilhos(brilhos, v) {
    const g = malhaBrilho.geometry.attributes,
      n = Math.min(96, brilhos.length),
      [rx, , ry] = [v.R[0], 0, v.R[1]],
      u3 = [v.U[0], v.U[2], v.U[1]];
    for (let i = 0; i < n; i++) {
      const [x0, y0, z0, tam, r, gr, b, f] = brilhos[i],
        // um pouco à frente da lâmpada, para o halo não ficar escondido atrás dela
        d = Math.hypot(v.olho[0] - x0, v.olho[1] - y0, v.olho[2] - z0) || 1,
        k0 = Math.min(0.7, d / 2) / d,
        x = x0 + (v.olho[0] - x0) * k0,
        y = y0 + (v.olho[1] - y0) * k0,
        z = z0 + (v.olho[2] - z0) * k0;
      CANTOS.forEach(([u, w], k) => {
        const a = u * tam * 0.85,
          c = -w * tam * 0.85;
        g.position.setXYZ(i * 4 + k, x + rx * a + u3[0] * c, z + u3[1] * c, y + ry * a + u3[2] * c);
        g.uv.setXY(i * 4 + k, u, w);
        // o halo do próprio farol não pode tapar a rua de quem está no volante
        g.aM.setXYZW(i * 4 + k, r, gr, b, v.dentro && d < 5 ? f * 0.25 : f);
      });
    }
    malhaBrilho.visible = n > 0;
    malhaBrilho.geometry.setDrawRange(0, n * 6);
    g.position.needsUpdate = g.uv.needsUpdate = g.aM.needsUpdate = true;
  }

  // ============================================================================
  // LUZ DO DIA E DA NOITE
  // Cada linha: hora, sol (cor, força), céu, chão, névoa (cor, longe, baixa), sombra e luz.
  // ============================================================================
  const c3 = (h) => Modelos3D.rgb(h).map((v) => (v / 255) ** 2.2);
  const s3 = (h) => Modelos3D.rgb(h).map((v) => v / 255);
  const DIA = [
    [0, '#a9bdf0', 1.05, '#4a6590', 0.62, '#222b3c', '#1f2c42', 0.34, 0.22, '#c8d8f0', '#f2f0f4'],
    [4.9, '#a9bdf0', 1, '#4c6790', 0.66, '#242d40', '#243349', 0.36, 0.34, '#c4d2ff', '#eef0ff'],
    [5.7, '#ffb08a', 0.2, '#7f8fb8', 1.2, '#4a4658', '#8d92ae', 0.42, 0.46, '#c8d6f2', '#fff0e6'],
    [6.6, '#ffc48c', 3.1, '#8fa9c8', 1.7, '#6a5c58', '#d8c3b0', 0.4, 0.46, '#c6e0ee', '#fff3dc'],
    [8.5, '#ffdfae', 4.4, '#9cc0d8', 2.0, '#7d745c', '#cfdcd8', 0.24, 0.2, '#c4e6ea', '#fffae6'],
    [12, '#fff1d2', 4.7, '#a6cde0', 2.25, '#86805f', '#cfe2e2', 0.17, 0.08, '#c2e8ea', '#fffdee'],
    [15, '#ffe6b8', 4.9, '#9cc6da', 2.1, '#867a58', '#d3dfd6', 0.18, 0.08, '#bfe4ea', '#fffae4'],
    [16.7, '#ffcf8a', 4.7, '#8cb4cc', 1.85, '#7d6a50', '#e2cfa8', 0.26, 0.1, '#bcdeea', '#fff2d2'],
    [17.8, '#ff9d5c', 3.7, '#8698c0', 1.5, '#6a5450', '#e0a184', 0.36, 0.14, '#c4cdf0', '#ffe6cc'],
    [18.5, '#ff7d5a', 0.9, '#6d78b0', 1.15, '#4d4258', '#8d6f94', 0.4, 0.2, '#c6c8f4', '#ffe2da'],
    [19.2, '#93a6f4', 0.5, '#4a5f9e', 0.8, '#262c46', '#34406a', 0.38, 0.22, '#c4d0ff', '#f2eeff'],
    [20.4, '#a9bdf0', 1.05, '#4a6590', 0.62, '#222b3c', '#1f2c42', 0.34, 0.22, '#c8d8f0', '#f2f0f4'],
    [24, '#a9bdf0', 1.05, '#4a6590', 0.62, '#222b3c', '#1f2c42', 0.34, 0.22, '#c8d8f0', '#f2f0f4'],
  ].map((l) => [l[0], c3(l[1]), l[2], c3(l[3]), l[4], c3(l[5]), s3(l[6]), l[7], l[8], s3(l[9]), s3(l[10])]);
  const mistura = (a, b, k) => (Array.isArray(a) ? a.map((v, i) => v + (b[i] - v) * k) : a + (b - a) * k);
  function momento(h) {
    let i = 1;
    while (DIA[i][0] < h && i < DIA.length - 1) i++;
    const a = DIA[i - 1],
      b = DIA[i],
      k = Math.max(0, Math.min(1, (h - a[0]) / (b[0] - a[0])));
    return a.map((v, n) => mistura(v, b[n], k));
  }
  function iluminar(q, v) {
    const h = Mundo.hora,
      m = momento(h),
      D = [q.sol[0], q.sol[2], q.sol[1]],
      dist = Cena.camera.dist,
      // perto do horizonte o sol e a lua trocam de lugar: apaga um antes de acender o outro
      troca = Math.min(1, Math.min(Math.abs(h - 5.8), Math.abs(h - 18.6)) / 0.35);
    sol.color.setRGB(...m[1]);
    sol.intensity = m[2] * 1.12 * (0.08 + 0.92 * troca);
    ceu.color.setRGB(...m[3]);
    ceu.groundColor.setRGB(...m[5]);
    ceu.intensity = m[4] * 1.35;
    U.uEscuro.value = q.noite;
    U.uCeu.value.setRGB(m[3][0] * m[4] * 0.8, m[3][1] * m[4] * 0.8, m[3][2] * m[4] * 0.8);
    const u = mat.acabamento.uniforms;
    u.uSol.value.set(...q.sol);
    u.uNevoa.value.setRGB(...m[6]);
    u.uNevoaF.value.set(dist * 1.12 + 14, dist * 2.5 + 110, m[7] * 1.7, m[8]);
    u.uSombraCor.value.setRGB(...m[9]);
    u.uLuzCor.value.setRGB(...m[10]);

    // ---- sombra do sol: um quadrado em volta do foco, que anda de pixel em pixel para não tremer
    const cam = sol.shadow.camera,
      n = sol.shadow.mapSize.x,
      raio = Math.round(Math.max(40, Math.min(135, dist * 1.02)) / 5) * 5,
      px = (raio * 2) / n,
      horiz = Math.hypot(v.D[0], v.D[1]) || 1,
      fx = Cena.camera.x + (v.D[0] / horiz) * raio * 0.26,
      fz = Cena.camera.y + (v.D[1] / horiz) * raio * 0.26,
      dir = Math.hypot(D[0], D[2]) || 1,
      ex = [-D[2] / dir, 0, D[0] / dir],
      ey = [ex[1] * D[2] - ex[2] * D[1], ex[2] * D[0] - ex[0] * D[2], ex[0] * D[1] - ex[1] * D[0]],
      ca = Math.round((fx * ex[0] + fz * ex[2]) / px) * px,
      cb = Math.round((fx * ey[0] + fz * ey[2]) / px) * px,
      cd = fx * D[0] + fz * D[2],
      c = [0, 1, 2].map((i) => ex[i] * ca + ey[i] * cb + D[i] * cd);
    // nos níveis leves a sombra não é refeita em todo quadro
    sol.shadow.autoUpdate = quadroN % nivel.cada === 0 || quadroN < 4;
    if (sol.shadow.autoUpdate) {
      cam.left = cam.bottom = -raio;
      cam.right = cam.top = raio;
      cam.near = 1;
      cam.far = 170 + raio * 1.6;
      cam.updateProjectionMatrix();
      const longe = 60 + raio * 0.8;
      sol.position.set(c[0] + D[0] * longe, c[1] + D[1] * longe, c[2] + D[2] * longe);
      sol.target.position.set(c[0], c[1], c[2]);
      cam.up.set(ey[0], ey[1], ey[2]);
      sol.shadow.bias = -0.0004;
      sol.shadow.normalBias = 0.035 + px * 0.9;
      sol.shadow.intensity = Math.min(1, 0.55 + q.forca * 0.9);
    }

    // ---- luzes artificiais: a lista do luz.js, da mais próxima para a mais distante
    const L = Math.min(Cena.MAX_LUZES, q.luzes.length);
    U.uLuzes.value = L;
    let linhas = 0;
    for (let i = 0; i < L; i++) {
      const l = q.luzes[i];
      luzA.set([l.x, l.z + CHAO, l.y, l.R], i * 4);
      // de dentro do carro o farol é visto de frente: com a força toda, estouraria em branco
      const forca = l.forca * (v.dentro && l.abre !== undefined ? 0.3 : 1);
      luzB.set([l.cor[0] * forca, l.cor[1] * forca, l.cor[2] * forca, l.abre ?? -2], i * 4);
      luzC.set([l.dx || 0, l.dy || 0, l.paredes ? linhas : -1], i * 3);
      if (l.paredes) paredesDados.set(l.paredes, linhas++ * Cena.RAIOS);
    }
    if (linhas) U.tParedes.value.needsUpdate = true;
  }
  /** Janelas das casas e lâmpadas dos postes: acesas ou apagadas (conferido 5 vezes por segundo). */
  let luzesT = 0;
  function acender(agora) {
    if (agora - luzesT < 200) return;
    luzesT = agora;
    let mudou = false;
    const por = (vaga, acesa) => {
      const l = acesa ? 255 : 0;
      if (luzDados[vaga] !== l) {
        luzDados[vaga] = l;
        mudou = true;
      }
    };
    for (const p of pedacos.values()) {
      if (!p.leve || p.usado < quadroN - 1) continue;
      for (const o of p.casas) por(vagaDaCasa(o.id), Mundo.porta(o.id).luz);
      for (const o of p.postes) por(o.vaga3d, Luz.posteAceso(o));
    }
    if (mudou) U.tCasas.value.needsUpdate = true;
  }

  // ============================================================================
  // CÂMERA: a mesma da cena.js, só trocando os eixos
  // ============================================================================
  const eixo = (a) => [a[0], a[2], a[1]];
  function enquadrar(v) {
    const r = eixo(v.R),
      c = eixo(v.U),
      f = eixo(v.D),
      o = eixo(v.olho),
      perto = v.dentro ? Math.max(v.rente, Mundo.carro() ? 0.5 : 0) : Math.max(1, Cena.camera.dist * 0.12),
      longe = v.longe,
      inclina = v.dentro ? 0 : Cena.camera.inclina; // de dentro do carro o olhar é reto
    camera.projectionMatrix.set(
      1 / v.tanX,
      0,
      0,
      0,
      0,
      1 / v.tanY,
      0,
      0,
      0,
      0,
      -(longe + perto) / (longe - perto),
      (-2 * longe * perto) / (longe - perto),
      0,
      0,
      -1,
      0,
    );
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    camera.matrixWorld.set(
      r[0],
      c[0],
      -f[0],
      o[0],
      r[1],
      c[1],
      -f[1],
      o[1],
      r[2],
      c[2],
      -f[2],
      o[2],
      0,
      0,
      0,
      1,
    );
    camera.matrix.copy(camera.matrixWorld);
    camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
    U.uOlho.value.set(...o);
    U.uFrente3.value.set(...f);
    U.uDireita.value.set(r[0], r[2]);
    U.uCima.value.set(...c);
    // quanto mais a câmera olha de cima, mais as plantas baixas deitam para trás
    const k = Math.max(0, Math.min(1, (inclina - 0.3) / 0.9)) * 0.72;
    U.uMeio.value
      .set(0, 1, 0)
      .multiplyScalar(1 - k)
      .addScaledVector(U.uCima.value, k)
      .normalize();
    const u = mat.acabamento.uniforms;
    u.uPx.value.set(1 / alvo.width, 1 / alvo.height);
    u.uPlanos.value.set(perto, longe);
    u.uLente.value.set(v.tanX, v.tanY, alvo.height / 2 / v.tanY, v.dentro ? 60 : 1 / Math.tan(inclina));
    u.uDentro.value = v.dentro ? 1 : 0;
    u.uDir.value.set(...r);
    u.uCam.value.set(...c);
  }

  // ============================================================================
  // QUADRO
  // ============================================================================
  let estat = {},
    dentroAntes = false,
    aquecido = false;
  /** Prepara os programas da placa de uma vez, para nada engasgar na primeira aparição. */
  function aquecer() {
    aquecido = true;
    const g = new THREE.BufferGeometry(),
      l = [];
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, -90, 0, 0, -90, 0, 0, -90, 0], 3));
    for (const [m, s] of [
      [mat.massa, mat.sombraMassa],
      [mat.movel, mat.sombraMovel],
      [mat.interior, mat.sombraMovel],
      [mat.boneco, mat.sombraBoneco],
      [mat.planta, mat.sombraPlanta],
      [mat.agua],
      [mat.terreno],
      [mat.pista],
    ]) {
      const q = new THREE.Mesh(g, m);
      q.receiveShadow = true;
      if (s) q.customDepthMaterial = s;
      l.push(q);
      cena.add(q);
    }
    R.compile(cena, camera);
    cena.remove(...l);
  }
  /**
   * q: o mesmo pedido que a cena.js recebe do jogo.js: sol, luzes, brilhos, objetos, foco,
   * raio do recorte, casa em que o sobrevivente está...
   */
  function desenhar(q) {
    const t0 = performance.now(),
      v = Cena.vista,
      entrou = Cena.vista.dentro && !dentroAntes,
      { largura, altura: alt } = Cena.camera,
      W = Math.max(2, Math.round(largura / Graficos.v.escala)),
      H = Math.max(2, Math.round(alt / Graficos.v.escala));
    if (alvo.width !== W || alvo.height !== H) {
      R.setSize(W, H, false);
      alvo.setSize(W, H);
    }
    dentroAntes = v.dentro;
    // de dentro do carro se vê até o horizonte: a névoa fecha antes, para montar menos cidade
    if (v.dentro) v.longe = Math.min(v.longe, 205);
    U.uTempo.value = q.tempo;
    enquadrar(v);
    abastecer(v, q.foco, entrou);
    acender(t0);
    // recorte em volta do sobrevivente
    const [fx, fy, fd] = Cena.naTela(q.foco.x, q.foco.y, q.foco.z + 0.9),
      esc = H / alt;
    U.uRecorte.value.set(fx * esc, H - fy * esc, q.raioRecorte * 1.12 * esc, fd - (q.folgaRecorte ?? 0.7));
    U.uSemCasa.value = q.menosCasa === null ? -1 : vagaDaCasa(q.menosCasa);
    const paredes = v.dentro && q.menosCasa !== null ? houses[q.menosCasa].p : [];
    U.uComodoN.value = paredes.length <= 24 ? paredes.length : 0;
    if (U.uComodoN.value) paredes.forEach(([x, y], i) => U.uComodo.value[i].set(x, y));
    iluminar(q, v);
    espalhar(q);
    pintarCartazes(q, v);
    pintarManchas();
    pintarBrilhos(q.brilhos, v);
    if (!aquecido) aquecer();
    const t1 = performance.now();
    R.info.reset();
    R.setRenderTarget(alvo);
    R.setClearColor(0x243038, 0);
    R.clear();
    R.render(cena, camera);
    const chamadas = R.info.render.calls,
      triangulos = R.info.render.triangles;
    mat.acabamento.uniforms.tCena.value = alvo.texture;
    mat.acabamento.uniforms.tProf.value = alvo.depthTexture;
    R.setRenderTarget(null);
    R.render(pos.cena, pos.cam);
    // o interior do carro vai na tela da frente (a da cena.js)
    if (q.cabine) Cena.desenharCabine(q);
    estat = {
      js: t1 - t0,
      envio: performance.now() - t1,
      chamadas,
      triangulos,
      pedacos: pedacos.size,
      cheios: cheios.size,
      falta,
      geometrias: R.info.memory.geometries,
    };
  }

  return {
    ativo,
    desenhar,
    modelo,
    esquecer,
    altura,
    /** Onde fica a lâmpada de um poste: [x, y, altura]. O luz.js acende ali. */
    lampada(o) {
      const l = Modelos3D.lampadaDe(o);
      return [l[0], l[2], l[1] - 0.25];
    },
    get estado() {
      return { ok, caiu, ...estat };
    },
    _teste: {
      montar,
      pedacos,
      modelos,
      U,
      cena: () => cena,
      camera: () => camera,
      renderer: () => R,
      material: () => mat,
    },
  };
})();
window.Cenario3D = Cenario3D;

// Sons feitos na hora pelo navegador (nenhum arquivo de áudio).
const Som = (() => {
  'use strict';
  let ac = null,
    motor = null;
  const acordar = () => {
    if (ac) {
      if (ac.state === 'suspended') ac.resume().catch(() => {});
      return;
    }
    try {
      ac = new AudioContext();
    } catch {
      ac = null;
    }
  };
  addEventListener('pointerdown', acordar);
  addEventListener('keydown', acordar);

  function nota(f0, f1, dur, vol, forma = 'square') {
    const t = ac.currentTime,
      o = ac.createOscillator(),
      g = ac.createGain();
    o.type = forma;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
    o.connect(g).connect(ac.destination);
    o.start(t);
    o.stop(t + dur);
  }
  function chiado(dur, vol, corte) {
    const b = ac.createBuffer(1, Math.ceil(ac.sampleRate * dur), ac.sampleRate),
      a = b.getChannelData(0);
    for (let i = 0; i < a.length; i++) a[i] = (Math.random() * 2 - 1) * (1 - i / a.length) ** 2;
    const s = ac.createBufferSource(),
      f = ac.createBiquadFilter(),
      g = ac.createGain();
    s.buffer = b;
    f.type = 'lowpass';
    f.frequency.value = corte;
    g.gain.value = vol;
    s.connect(f).connect(g).connect(ac.destination);
    s.start();
  }
  const SONS = {
    porta: (v) => (chiado(0.16, v * 0.7, 500), nota(120, 60, 0.12, v * 0.3)),
    tranca: (v) => (nota(900, 500, 0.05, v * 0.2), chiado(0.05, v * 0.4, 3000)),
    batida: (v) => (chiado(0.35, v, 1300), nota(110, 38, 0.3, v * 0.5, 'sawtooth')),
    pancada: (v) => (chiado(0.14, v * 0.8, 420), nota(80, 45, 0.16, v * 0.4)),
    golpe: (v) => (chiado(0.1, v * 0.6, 800), nota(150, 60, 0.08, v * 0.3)),
    interruptor: (v) => nota(1300, 800, 0.03, v * 0.2),
    pegar: (v) => nota(360, 620, 0.1, v * 0.2, 'triangle'),
    curar: (v) => nota(330, 700, 0.35, v * 0.25, 'triangle'),
    vento: (v) => chiado(0.12, v * 0.25, 1800),
    montar: (v) => (nota(240, 180, 0.07, v * 0.3), chiado(0.18, v * 0.5, 2200)),
    recarga: (v) => (nota(1100, 700, 0.04, v * 0.25), chiado(0.09, v * 0.6, 3800)),
    tiro: (v) => (chiado(0.32, v * 1.1, 2600), nota(190, 42, 0.18, v * 0.6, 'sawtooth')),
    engate: (v) => (nota(500, 180, 0.08, v * 0.4), chiado(0.12, v * 0.5, 2500)),
    buzina: (v) => (nota(415, 414, 0.45, v * 0.22, 'sawtooth'), nota(523, 522, 0.45, v * 0.2, 'sawtooth')),
    partida: (v) => nota(45, 95, 0.5, v * 0.4, 'sawtooth'),
  };
  /** Toca um som; se tiver lugar no mapa, fica mais baixo com a distância. */
  function tocar(nome, x, y) {
    const vol = Graficos.v.som;
    if (!ac || !vol || ac.state !== 'running') return;
    let k = 1;
    if (x !== undefined) {
      const p = Mundo.lugar();
      k = Math.max(0, 1 - Math.hypot(x - p.x, y - p.y) / 45);
    }
    if (k > 0.02) SONS[nome]?.(vol * k);
  }
  /** Ronco do motor do carro em que o jogador está (null desliga). */
  function ronco(vel, acelera) {
    if (!ac) return;
    if (vel === null || !Graficos.v.som) {
      if (motor) {
        motor.o.stop();
        motor = null;
      }
      return;
    }
    if (!motor) {
      const o = ac.createOscillator(),
        f = ac.createBiquadFilter(),
        g = ac.createGain();
      o.type = 'sawtooth';
      f.type = 'lowpass';
      f.frequency.value = 260;
      g.gain.value = 0;
      o.connect(f).connect(g).connect(ac.destination);
      o.start();
      motor = { o, f, g };
    }
    const marcha = vel < 5 ? vel / 5 : vel < 11 ? (vel - 3) / 8 : (vel - 7) / 15;
    motor.o.frequency.setTargetAtTime(38 + marcha * 62 + (acelera ? 10 : 0), ac.currentTime, 0.08);
    motor.f.frequency.setTargetAtTime(220 + marcha * 380, ac.currentTime, 0.1);
    motor.g.gain.setTargetAtTime(Graficos.v.som * (acelera ? 0.13 : 0.07), ac.currentTime, 0.1);
  }
  return { tocar, ronco };
})();

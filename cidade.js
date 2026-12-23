'use strict';
// O bairro em 3D: transforma o mapa (bairro.js) em chão, casas, postes, árvores e
// interiores, e espalha os veículos e os infectados pelas ruas. O mapa é dividido em
// quadras de 88 m; a cena.js monta e desenha só as que estão perto.
const city = (() => {
  const { box, quad, ring, tint, rgb, noise } = art;
  const walls = ['#aea891', '#bc9b78', '#8f9c93', '#a57462', '#a7aa98', '#918c7d', '#80978c', '#a6a290'];
  const roofs = ['#985e48', '#95614c', '#898273', '#767b78', '#936c59', '#7b7970'];
  const override = {
    5767: { wall: '#b6b78d', roof: '#8c907d', pitch: 3.2, church: true },
    8515: { wall: '#597f9c', roof: '#575e62', pitch: 1.25 },
    5344: { wall: '#b2ac94', roof: '#777a73', shop: true },
    5334: { wall: '#7d8c73', roof: '#959487', gate: '#c4c3b4' },
    5400: { wall: '#aea05d', roof: '#aa7353', pitch: 0.48, porch: true },
    1232: { wall: '#a87460', roof: '#86877c', gate: '#8f8068' },
    1334: { wall: '#5892a0', roof: '#8d6859', gate: '#c3c4ba' },
    1335: { wall: '#aaa18e', roof: '#8a8580', shop: true },
  };
  function inside(p, x, y) {
    let hit = false;
    for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
      const [a, b] = p[i],
        [c, d] = p[j];
      if (b > y !== d > y && x < ((c - a) * (y - b)) / (d - b) + a) hit = !hit;
    }
    return hit;
  }
  function nearest(p, x, y) {
    let d = Infinity,
      point = null;
    for (let i = 1; i < p.length; i++) {
      const [a, b] = p[i - 1],
        [c, e] = p[i],
        dx = c - a,
        dy = e - b,
        t = Math.max(0, Math.min(1, ((x - a) * dx + (y - b) * dy) / (dx * dx + dy * dy || 1))),
        u = a + t * dx,
        v = b + t * dy;
      const dist = Math.hypot(u - x, v - y);
      if (dist < d) {
        d = dist;
        point = [u, v];
      }
    }
    return { d, point };
  }
  function bounds(p) {
    const xs = p.map((v) => v[0]),
      ys = p.map((v) => v[1]);
    return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  }
  function triangles(p) {
    const out = [],
      ids = p.map((_, i) => i);
    const area = p.reduce((s, a, i) => {
      const b = p[(i + 1) % p.length];
      return s + a[0] * b[1] - a[1] * b[0];
    }, 0);
    const sign = area > 0 ? 1 : -1,
      cross = (a, b, c) => ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) * sign;
    for (let j = 0; ids.length > 3 && j < p.length; j++) {
      let ear = false;
      for (let i = 0; i < ids.length; i++) {
        const a = ids[(i + ids.length - 1) % ids.length],
          b = ids[i],
          c = ids[(i + 1) % ids.length];
        if (cross(p[a], p[b], p[c]) <= 1e-7) continue;
        if (
          ids.some(
            (n) =>
              n !== a &&
              n !== b &&
              n !== c &&
              cross(p[a], p[b], p[n]) > 1e-7 &&
              cross(p[b], p[c], p[n]) > 1e-7 &&
              cross(p[c], p[a], p[n]) > 1e-7,
          )
        )
          continue;
        out.push([a, b, c]);
        ids.splice(i, 1);
        ear = true;
        break;
      }
      if (!ear) break;
    }
    if (ids.length === 3) out.push(ids);
    return out;
  }
  function surface(m, p, z, color, material = 0) {
    const col = rgb(color),
      height = typeof z === 'function' ? z : () => z;
    for (const t of triangles(p)) m.push([t.map((i) => [p[i][0], p[i][1], height(p[i])]), col, material]);
  }
  function ribbon(m, p, w, z, c, mat = 0) {
    for (let i = 1; i < p.length; i++) {
      const [a, b] = p[i - 1],
        [x, y] = p[i],
        l = Math.hypot(x - a, y - b);
      if (l < 0.05) continue;
      const u = ((y - b) * w * 0.5) / l,
        v = ((a - x) * w * 0.5) / l;
      quad(m, [a + u, b + v, z], [x + u, y + v, z], [x - u, y - v, z], [a - u, b - v, z], c, mat);
      if (i < p.length - 1) {
        const e = p[i + 1],
          len = Math.hypot(e[0] - x, e[1] - y) || 1,
          nu = ((e[1] - y) * w * 0.5) / len,
          nv = ((x - e[0]) * w * 0.5) / len;
        quad(m, [x + u, y + v, z], [x + nu, y + nv, z], [x - nu, y - nv, z], [x - u, y - v, z], c, mat);
      }
    }
  }
  const chunkSize = 88,
    chunks = new Map();
  function key(x, y) {
    return Math.floor(x / chunkSize) + ',' + Math.floor(y / chunkSize);
  }
  function bucket(x, y) {
    const k = key(x, y);
    if (!chunks.has(k)) {
      const [a, b] = k.split(',').map(Number);
      chunks.set(k, { x: (a + 0.5) * chunkSize, y: (b + 0.5) * chunkSize, buildings: [], props: [] });
    }
    return chunks.get(k);
  }
  const index = new Map();
  const houses = BAIRRO.buildings.map(([p, h], id) => {
    const b = bounds(p),
      x = (b[0] + b[2]) / 2,
      y = (b[1] + b[3]) / 2,
      r = noise(id * 1109),
      special = override[id] || {};
    const o = {
      type: 'house',
      depth: b[3],
      p,
      b,
      x,
      y,
      id,
      h: Math.max(2.65, Math.min(h || 3.6, 24)),
      wall: walls[Math.floor(r() * walls.length)],
      roof: roofs[Math.floor(r() * roofs.length)],
      ruin: !override[id] && r() < 0.046,
      special,
    };
    bucket(x, y).buildings.push(o);
    for (let i = Math.floor(b[0] / chunkSize); i <= Math.floor(b[2] / chunkSize); i++)
      for (let j = Math.floor(b[1] / chunkSize); j <= Math.floor(b[3] / chunkSize); j++) {
        const k = i + ',' + j;
        if (!index.has(k)) index.set(k, []);
        index.get(k).push(o);
      }
    return o;
  });
  const roads = BAIRRO.roads.map(([p, name, type]) => ({
    p,
    name,
    type,
    b: bounds(p),
    w: /primary|secondary/.test(type) ? 10 : /foot|steps|path/.test(type) ? 2 : 6.3,
  }));
  const rivers = BAIRRO.water.map(([p, loop, name]) => ({
    p,
    loop,
    name,
    b: bounds(p),
    w: name === 'Rio Tietê' ? 43 : 6,
  }));
  const inRange = (o, x, y, pad) =>
    x > o.b[0] - pad && x < o.b[2] + pad && y > o.b[1] - pad && y < o.b[3] + pad;
  function street(x, y) {
    let d = Infinity,
      found = null;
    for (const o of roads) {
      if (!inRange(o, x, y, 55)) continue;
      const q = nearest(o.p, x, y);
      if (q.d < d) {
        d = q.d;
        found = { ...q, road: o };
      }
    }
    return found;
  }
  function water(x, y) {
    return rivers.some(
      (o) => inRange(o, x, y, 24) && (o.loop ? inside(o.p, x, y) : nearest(o.p, x, y).d < o.w * 0.48),
    );
  }
  function blocked(x, y) {
    return (index.get(key(x, y)) || []).some((o) => inRange(o, x, y, 0) && inside(o.p, x, y));
  }
  function ground() {
    const m = [];
    surface(
      m,
      [
        [-930, -930],
        [930, -930],
        [930, 870],
        [-930, 870],
      ],
      -0.055,
      '#737753',
      5,
    );
    for (const p of BAIRRO.green) surface(m, p, -0.028, '#626f46', 5);
    for (const o of rivers) {
      if (o.loop) surface(m, o.p, -0.012, '#507b76', 4);
      else ribbon(m, o.p, o.w, -0.008, '#457370', 4);
    }
    for (const o of roads) {
      ribbon(m, o.p, o.w + 2.66, 0.01, '#a29d89', 6);
    }
    for (const o of roads) {
      ribbon(m, o.p, o.w + 0.18, 0.015, '#c9bb99', 0);
    }
    for (const o of roads) {
      ribbon(m, o.p, o.w, 0.023, '#646967', 7);
    }
    for (const p of BAIRRO.rail) {
      ribbon(m, p, 2.4, 0.065, '#726758', 6);
      ribbon(m, p, 1.3, 0.066, '#4a4a41', 2);
    }
    return m;
  }
  // Qual parede da casa está de frente para a rua, e onde fica o portão dela.
  const fachadas = new Map();
  const larguraPortao = (l, special) => Math.min(l * 0.65, special.shop ? 3.6 : 2.95);
  function fachada(o) {
    if (fachadas.has(o.id)) return fachadas.get(o.id);
    const { p, special } = o,
      s = street(o.x, o.y);
    let first = 0,
      best = Infinity;
    const edges = p.map((a, i) => {
      const b = p[(i + 1) % p.length],
        l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (s && l > 1.55) {
        const x = (a[0] + b[0]) / 2,
          y = (a[1] + b[1]) / 2,
          q = nearest(s.road.p, x, y),
          nx = q.point[0] - x,
          ny = q.point[1] - y,
          score = q.d + (5 * Math.abs(nx * (b[0] - a[0]) + ny * (b[1] - a[1]))) / Math.max(0.1, l * q.d);
        if (score < best) {
          best = score;
          first = i;
        }
      }
      return [a, b, l];
    });
    if (special.church) first = 6;
    const l = edges[first][2],
      r = {
        edges,
        first,
        porta: special.church || special.porch ? l / 2 : 0.19 + larguraPortao(l, special) / 2,
      };
    fachadas.set(o.id, r);
    return r;
  }
  function building(m, o) {
    const { p, h, id, ruin, special } = o,
      r = noise(id * 3011),
      foot = p.map(([x, y]) => [x, y, 0]);
    const paint = special.wall || o.wall,
      roof = special.roof || o.roof;
    const { edges, first } = fachada(o),
      [a0, b0, l0] = edges[first],
      axis = ([x, y]) => ((x - a0[0]) * (b0[0] - a0[0]) + (y - a0[1]) * (b0[1] - a0[1])) / (l0 || 1);
    const values = p.map(axis),
      min = Math.min(...values),
      max = Math.max(...values),
      mid = (max + min) / 2,
      pitch = special.pitch ?? (r() < 0.48 ? Math.min(1.65, (max - min) * 0.135) : 0);
    const zAt = (q) => h + pitch * Math.max(0, 1 - Math.abs(axis(q) - mid) / ((max - min) / 2 || 1));
    const height = ruin ? h * 0.52 : h;
    for (const [i, [a, b, l]] of edges.entries()) {
      if (l < 0.13) continue;
      const ux = (b[0] - a[0]) / l,
        uy = (b[1] - a[1]) / l,
        front = i === first;
      let nx = -uy,
        ny = ux;
      if (inside(p, (a[0] + b[0]) / 2 + nx * 0.07, (a[1] + b[1]) / 2 + ny * 0.07)) {
        nx = -nx;
        ny = -ny;
      }
      const pt = (u, z, d = 0) => [a[0] + ux * u + nx * d, a[1] + uy * u + ny * d, z];
      const panel = (u, z, w, k, c, d = 0.014, mat = 1) =>
        quad(m, pt(u, z, d), pt(u + w, z, d), pt(u + w, z + k, d), pt(u, z + k, d), c, mat);
      const shade = 0.81 + 0.19 * Math.max(0, nx * 0.45 - ny * 0.83);
      const wall = tint(paint, shade);
      if (ruin && l > 2.7) {
        const low = height * 0.28;
        quad(m, pt(0, 0), pt(l, 0), pt(l, height), pt(0, height), wall, 8);
        panel(l * 0.17, low, l * 0.54, height - low, '#46473d', 0.026, 8);
        for (let j = 0; j < 8; j++) {
          const u = r() * l,
            ds = r() * 1.1;
          box(
            m,
            a[0] + ux * u + nx * ds,
            a[1] + uy * u + ny * ds,
            0,
            0.24 + r() * 0.5,
            0.23 + r() * 0.45,
            0.15 + r() * 0.25,
            '#9a8069',
            8,
          );
        }
      } else panel(0, 0, l, height, wall, 0, special.wall === '#a87460' ? 8 : 1);
      panel(0, 0.065, l, 0.2, tint(paint, 0.66), 0.018, 8);
      if (ruin) continue;
      panel(0, h - 0.13, l, 0.12, tint(paint, 1.09), 0.025, 1);
      if (pitch > 0.01) {
        const da = axis(a) - mid,
          db = axis(b) - mid;
        const top = [pt(l, zAt(b)), pt(0, zAt(a))];
        if (da * db < 0) top.splice(1, 0, pt((l * da) / (da - db), h + pitch));
        m.push([[pt(0, h), pt(l, h), ...top], wall, 1]);
      }
      if (l < 1.39) continue;
      if (front && special.porch && l > 3) {
        panel(0, 0, l, 1.29, '#8c877c', 0.57, 6);
        panel(0, 1.25, l, 0.14, '#bab2a0', 0.59, 1);
        for (let u = 0.12; u < l; u += 0.24) panel(u, 1.37, 0.035, 0.76, '#4c554a', 0.6, 0);
        for (let u = 0.28; u < l - 0.25; u += 2.95) panel(u, 0, 0.15, 1.99, '#cbc1ab', 0.61, 1);
        quad(m, pt(0, 2.92, 0), pt(l, 2.92, 0), pt(l, 2.54, 0.82), pt(0, 2.54, 0.82), '#af7458', 2);
      }
      if (front && !special.church && !special.porch) {
        const gw = larguraPortao(l, special);
        panel(
          0.19,
          0.03,
          gw,
          Math.min(2.22, h - 0.25),
          special.shop ? '#293936' : special.gate || '#737970',
          0.056,
          special.shop ? 3 : 6,
        );
        if (special.shop) {
          panel(0.16, 2.24, gw + 0.09, 0.22, '#626961', 0.17, 1);
          quad(
            m,
            pt(0.1, 2.47, 0),
            pt(gw + 0.31, 2.47, 0),
            pt(gw + 0.31, 2.19, 1.02),
            pt(0.1, 2.19, 1.02),
            '#51564f',
            2,
          );
        }
      }
      const floors = special.church ? 1 : Math.max(1, Math.floor(h / 2.73)),
        cols = Math.max(1, Math.floor(l / (special.church ? 3.25 : 2.62)));
      for (let f = 0; f < floors; f++)
        for (let j = 0; j < cols; j++) {
          const u = ((j + 0.5) * l) / cols,
            w = Math.min((l / cols) * 0.66, special.church ? 1.42 : 1.62),
            z = special.church ? (front ? 2.95 : 1.55) : f * 2.74 + 1.08,
            k = special.church ? (front ? 3.95 : 2.9) : 0.97;
          if (
            (front && special.church) ||
            (front && !special.church && f === 0 && u < Math.min(l * 0.69, 3.25)) ||
            z + k > h - 0.14
          )
            continue;
          panel(u - w / 2 - 0.1, z - 0.1, w + 0.2, k + 0.18, '#c4b99a', 0.018, 1);
          if (special.church) {
            const vertices = [
              pt(u - w / 2, z, 0.035),
              pt(u + w / 2, z, 0.035),
              pt(u + w / 2, z + k * 0.72, 0.035),
              pt(u, z + k, 0.035),
              pt(u - w / 2, z + k * 0.72, 0.035),
            ];
            m.push([vertices, rgb('#455e67'), 3]);
          } else panel(u - w / 2, z, w, k, '#455858', 0.034, 3);
          panel(u - 0.035, z, 0.07, k * 0.86, '#a59d81', 0.04, 1);
          panel(u - w / 2, z + k * 0.45, w, 0.045, '#858c79', 0.043, 1);
        }
      if (front && special.church) {
        panel(l * 0.38, 0.0, l * 0.24, 2.56, '#aa9780', 0.09);
        panel(l * 0.4, 0.0, l * 0.2, 2.43, '#655040', 0.123);
        for (const [u, w, z, k] of [
          [0.37, 0.075, 2.9, 4.18],
          [0.5, 0.086, 2.9, 4.83],
          [0.63, 0.075, 2.9, 4.18],
          [0.11, 0.06, 1.24, 2.9],
          [0.89, 0.06, 1.24, 2.9],
        ]) {
          const x = l * u,
            ww = l * w;
          for (const [factor, d, c] of [
            [1, 0.052, '#d9cba6'],
            [0.76, 0.084, '#506672'],
          ]) {
            const a = x - (ww * factor) / 2,
              b = x + (ww * factor) / 2;
            m.push([
              [
                pt(a, z, d),
                pt(b, z, d),
                pt(b, z + k * 0.7, d),
                pt(x, z + k * factor * 0.17 + k * 0.81, d),
                pt(a, z + k * 0.7, d),
              ],
              rgb(c),
              3,
            ]);
          }
          panel(x - 0.035, z, 0.07, k * 0.74, '#959787', 0.095, 1);
        }
        for (const u of [l * 0.23, l * 0.76]) {
          const [x, y] = pt(u, 0, 1.9);
          ring(m, x, y, 0, 0.132, 0.124, 5.9, '#867c65', 8);
          for (let j = 0; j < 9; j++) {
            const a = (j * Math.PI * 2) / 9,
              dx = Math.cos(a),
              dy = Math.sin(a);
            quad(
              m,
              [x, y, 5.95],
              [x + dx * 1.13 - dy * 0.26, y + dy * 1.13 + dx * 0.26, 6.3],
              [x + dx * 2.0, y + dy * 2.0, 5.52],
              [x + dx * 1.13 + dy * 0.26, y + dy * 1.13 - dx * 0.26, 6.29],
              j % 2 ? '#748756' : '#62754c',
              5,
            );
          }
        }
        for (let j = 0; j < 6; j++) {
          const d = 0.32 + j * 0.32,
            k = 0.65 - j * 0.11;
          quad(
            m,
            pt(l * 0.26, k, d),
            pt(l * 0.74, k, d),
            pt(l * 0.74, k, d + 0.32),
            pt(l * 0.26, k, d + 0.32),
            '#b8ad91',
            6,
          );
          quad(
            m,
            pt(l * 0.26, k, d + 0.32),
            pt(l * 0.74, k, d + 0.32),
            pt(l * 0.74, k - 0.11, d + 0.32),
            pt(l * 0.26, k - 0.11, d + 0.32),
            '#9f9279',
            1,
          );
        }
        quad(
          m,
          pt(l * 0.25, 3.13, 0),
          pt(l * 0.75, 3.13, 0),
          pt(l * 0.75, 2.97, 1.7),
          pt(l * 0.25, 2.97, 1.7),
          '#88998a',
          2,
        );
        for (let u = 0.1; u < l; u += 0.32) panel(u, 0.12, 0.052, 1.34, '#596056', 3.1, 0);
        panel(0, 0.14, l, 0.11, '#787b57', 3.1);
        panel(0, 1.41, l, 0.067, '#555c53', 3.14, 0);
      }
    }
    if (ruin) {
      surface(m, p, 0.041, '#6c6658', 8);
      return;
    }
    if (!pitch) {
      surface(m, p, h, roof, 2);
      return;
    }
    for (const sign of [-1, 1]) {
      const clip = [];
      for (let i = 0; i < p.length; i++) {
        const a = p[i],
          b = p[(i + 1) % p.length],
          d = axis(a) - mid,
          e = axis(b) - mid;
        if (d * sign >= 0) clip.push(a);
        if (d * e < 0) {
          const t = d / (d - e);
          clip.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
        }
      }
      if (clip.length > 2) surface(m, clip, zAt, tint(roof, sign > 0 ? 0.91 : 1.05), 2);
    }
  }
  const r = noise(9271),
    parked = [],
    infected = [];
  const noAsfalto = (x, y) =>
    roads.some((o) => o.w > 3 && inRange(o, x, y, 6) && nearest(o.p, x, y).d < o.w / 2 + 0.25);
  /** O veículo não pode nascer dentro de uma casa, na água nem em cima de outro. */
  function cabe(c) {
    const [, l, w] = art.vehicles[c.type],
      s = Math.sin(c.angle),
      k = Math.cos(c.angle);
    for (const u of [-0.5, -0.2, 0.2, 0.5])
      for (const v of [-0.5, 0.5]) {
        const x = c.x + k * w * v - s * l * u,
          y = c.y + s * w * v + k * l * u;
        if (blocked(x, y) || water(x, y)) return false;
      }
    return !parked.some((o) => Math.hypot(o.x - c.x, o.y - c.y) < (l + art.vehicles[o.type][1]) / 2 + 0.9);
  }
  for (const road of roads) {
    if (road.w < 3) continue;
    for (let i = 1; i < road.p.length; i++) {
      const [a, b] = road.p[i - 1],
        [c, d] = road.p[i],
        l = Math.hypot(c - a, d - b),
        dx = (c - a) / (l || 1),
        dy = (d - b) / (l || 1),
        angle = Math.atan2(-dx, dy);
      for (let t = 6 + r() * 10; t < l - 3; t += 11 + r() * 18) {
        const x = a + dx * t,
          y = b + dy * t,
          k = r() < 0.5 ? -1 : 1,
          px = x - dy * k * (road.w * 0.5 + 1.35),
          py = y + dx * k * (road.w * 0.5 + 1.35),
          seed = (r() * 1e8) | 0;
        const prop = (kind, x, y) => bucket(x, y).props.push({ x, y, kind, angle, seed });
        // nada de poste ou árvore no asfalto de outra rua: travaria os carros
        const tipo = r() < 0.55 ? (seed % 11 ? 'poste' : 'caido') : 'arvore';
        if (!blocked(px, py) && !noAsfalto(px, py)) prop(tipo, px, py);
        const vx = x - dy * k * (road.w * 0.34),
          vy = y + dx * k * (road.w * 0.34);
        if (!blocked(vx, vy) && r() < 0.63) {
          const type = r() < 0.91 ? Math.floor(r() * 13) : 13 + Math.floor(r() * 2),
            carro = { x: vx, y: vy, angle, type, seed, wreck: r() < 0.34 };
          if (cabe(carro)) parked.push(carro);
        }
        if (r() < 0.32) prop(r() < 0.47 ? 'alagado' : 'buraco', x, y);
        if (r() < 0.2) infected.push({ x, y, dx, dy, seed });
      }
    }
  }
  for (let i = 0; i < 3400; i++) {
    const x = -825 + r() * 1640,
      y = -851 + r() * 1625;
    if (!blocked(x, y) && !water(x, y)) {
      const s = street(x, y);
      if (!s || s.d > s.road.w * 0.5 + 3.4)
        bucket(x, y).props.push({ x, y, seed: i, kind: r() < 0.51 ? 'arvore' : 'grama', angle: r() * 6.28 });
    }
  }
  function trees(m, x, y, r) {
    const size = 2.15 + r() * 3.6,
      green = ['#607348', '#68784a', '#526746', '#7c8654'];
    ring(m, x, y, 0, 0.13, 0.12, size * 0.69, '#695942', 6);
    for (let j = 0; j < 8; j++)
      ring(
        m,
        x + (r() - 0.5) * size * 0.53,
        y + (r() - 0.5) * size * 0.55,
        size * (0.5 + r() * 0.38),
        0.47 + r() * size * 0.22,
        0.43 + r() * size * 0.18,
        0.24 + r() * 0.85,
        green[j % 4],
        7,
      );
  }
  function prop(m, o) {
    const { x, y, kind, seed, angle } = o,
      r = noise(seed);
    if (kind === 'arvore') {
      trees(m, x, y, r);
      return;
    }
    if (kind === 'caido') {
      {
        const z = 0.2;
        const p = [
          [x, y],
          [x + Math.sin(angle) * 5.9, y - Math.cos(angle) * 5.9],
        ];
        ribbon(m, p, 0.31, z, '#77766a', 1);
        ribbon(m, p, 0.12, z + 0.043, '#a5a297', 1);
      }
      return;
    }
    if (kind === 'poste') {
      box(m, x, y, 0, 0.19, 0.18, 5.55, '#8b8774');
      box(m, x + 0.38, y, 5.2, 0.93, 0.087, 0.072, '#626762');
      box(m, x + 0.78, y, 5.16, 0.25, 0.19, 0.098, '#afa683');
      box(m, x, y, 4.43, 0.34, 0.25, 0.25, '#686d61');
      for (const z of [4.54, 4.7])
        ribbon(
          m,
          [
            [x, y],
            [x + Math.sin(-angle) * 5, y + Math.cos(angle) * 5],
            [x + Math.sin(-angle) * 11, y + Math.cos(angle) * 11],
          ],
          0.034,
          z,
          '#454943',
          0,
        );
      return;
    }
    if (kind === 'grama') {
      for (let i = 0; i < 12; i++) {
        const px = x + r() * 1.6,
          py = y + r() * 1.6;
        const col = i % 2 ? '#74804b' : '#566b44';
        m.push([
          [
            [px - 0.1, py, 0],
            [px + 0.09, py, 0],
            [px + 0.24, py + 0.1, 0.19 + r() * 0.43],
          ],
          rgb(col),
          5,
        ]);
      }
      return;
    }
    const p = Array.from({ length: 9 }, (_, i) => {
      const a = (i * Math.PI * 2) / 9,
        s = 0.55 + r() * 1.16;
      return [x + Math.cos(a) * s * (kind === 'alagado' ? 1.9 : 1), y + Math.sin(a) * s * 0.68];
    });
    surface(m, p, 0.035, kind === 'alagado' ? '#536f69' : '#424944', kind === 'alagado' ? 4 : 8);
    if (kind === 'buraco')
      for (let i = 0; i < 8; i++)
        box(
          m,
          x + (r() - 0.5) * 2.2,
          y + (r() - 0.5) * 1.25,
          0.034,
          0.07 + r() * 0.18,
          0.05 + r() * 0.15,
          0.018,
          '#8d8676',
          8,
        );
  }
  // "partes" guarda onde cada casa começa e termina: a casa em que você entrou é pulada.
  function chunkMesh(chunk) {
    const mesh = [],
      partes = new Map();
    for (const o of chunk.buildings) {
      const de = mesh.length;
      building(mesh, o);
      partes.set(o.id, [de, mesh.length]);
    }
    for (const o of chunk.props) prop(mesh, o);
    return { mesh, partes };
  }
  /** Vidros acesos de uma casa, desenhados por cima das janelas quando a luz está ligada. */
  function janelas(o) {
    const m = [],
      { edges, first } = fachada(o),
      { p, h, special } = o;
    if (o.ruin) return m;
    edges.forEach(([a, b, l], i) => {
      if (l < 1.39) return;
      const ux = (b[0] - a[0]) / l,
        uy = (b[1] - a[1]) / l,
        front = i === first;
      let nx = -uy,
        ny = ux;
      if (inside(p, (a[0] + b[0]) / 2 + nx * 0.07, (a[1] + b[1]) / 2 + ny * 0.07)) {
        nx = -nx;
        ny = -ny;
      }
      const pt = (u, z) => [a[0] + ux * u + nx * 0.05, a[1] + uy * u + ny * 0.05, z];
      const floors = special.church ? 1 : Math.max(1, Math.floor(h / 2.73)),
        cols = Math.max(1, Math.floor(l / (special.church ? 3.25 : 2.62)));
      for (let f = 0; f < floors; f++)
        for (let j = 0; j < cols; j++) {
          const u = ((j + 0.5) * l) / cols,
            w = Math.min((l / cols) * 0.66, special.church ? 1.42 : 1.62),
            z = special.church ? 1.55 : f * 2.74 + 1.08,
            k = special.church ? 2.1 : 0.97;
          if (
            (front && special.church) ||
            (front && f === 0 && u < Math.min(l * 0.69, 3.25)) ||
            z + k > h - 0.14 ||
            (o.id * 7 + i * 5 + f * 3 + j) % 4 === 0
          )
            continue;
          for (const [x, y] of [
            [u - w / 2 + 0.03, u - 0.05],
            [u + 0.05, u + w / 2 - 0.03],
          ])
            (quad(
              m,
              pt(x, z + 0.03),
              pt(y, z + 0.03),
              pt(y, z + k * 0.44),
              pt(x, z + k * 0.44),
              '#ffce78',
              10,
            ),
              quad(
                m,
                pt(x, z + k * 0.52),
                pt(y, z + k * 0.52),
                pt(y, z + k - 0.03),
                pt(x, z + k - 0.03),
                '#ffd98f',
                10,
              ));
        }
    });
    return m;
  }
  // Interior no lugar de verdade da casa: mesma planta, com parede baixa, móveis e uma
  // divisória. "porta" é o ponto de quem acaba de entrar. Os móveis usam os eixos da
  // fachada (u ao longo dela, v para dentro).
  const TETO = 2.7; // altura do teto na primeira pessoa
  /**
   * Parede inteira de um lado da casa, com vão de porta e janelas abertas para a rua.
   * n: da parede para dentro, já com a grossura. meio: metros até o centro da porta, ou null.
   */
  function paredeInteira(m, A, B, l, n, meio) {
    const u = [(B[0] - A[0]) / l, (B[1] - A[1]) / l],
      P = (t, z, k) => [A[0] + u[0] * t + n[0] * k, A[1] + u[1] * t + n[1] * k, z],
      vaos = meio === null ? [] : [[Math.max(0, meio - 0.47), Math.min(l, meio + 0.47), 0.1, 2.08]],
      quantas = Math.min(6, Math.floor((l - 0.6) / 2.4));
    for (let i = 0; i < quantas; i++) {
      const c = (l * (i + 0.5)) / quantas;
      if (meio === null || Math.abs(c - meio) > 1.35) vaos.push([c - 0.6, c + 0.6, 1.08, 2.05]);
    }
    vaos.sort((a, b) => a[0] - b[0]);
    const pano = (t0, t1, z0, z1) => {
      if (t1 - t0 < 0.01 || z1 - z0 < 0.01) return;
      quad(m, P(t0, z0, 1), P(t1, z0, 1), P(t1, z1, 1), P(t0, z1, 1), '#a9a68e', 1);
      if (z0 < 0.15)
        quad(m, P(t0, z0, 1.06), P(t1, z0, 1.06), P(t1, 0.24, 1.06), P(t0, 0.24, 1.06), '#6f5c45', 1);
    };
    let t = 0;
    for (const [a, b, z0, z1] of vaos) {
      pano(t, a, 0.1, TETO);
      pano(a, b, 0.1, z0);
      pano(a, b, z1, TETO);
      const cor = '#c9c2a6',
        fora = z0 > 0.5 ? -0.1 : -1.4;
      for (const [p, q] of [
        [
          [a, z0],
          [a, z1],
        ],
        [
          [b, z0],
          [b, z1],
        ],
        [
          [a, z1],
          [b, z1],
        ],
        [
          [a, z0],
          [b, z0],
        ],
      ])
        // o batente da porta vai até a folha, que fica do lado de fora
        quad(m, P(...p, fora), P(...q, fora), P(...q, 1.1), P(...p, 1.1), cor, 0);
      if (z0 > 0.5) {
        // caixilho em cruz
        const c = (a + b) / 2,
          h = (z0 + z1) / 2;
        quad(
          m,
          P(c - 0.025, z0, 0.4),
          P(c + 0.025, z0, 0.4),
          P(c + 0.025, z1, 0.4),
          P(c - 0.025, z1, 0.4),
          '#d8cfae',
          0,
        );
        quad(
          m,
          P(a, h - 0.02, 0.4),
          P(b, h - 0.02, 0.4),
          P(b, h + 0.02, 0.4),
          P(a, h + 0.02, 0.4),
          '#d8cfae',
          0,
        );
      }
      t = b;
    }
    pano(t, l, 0.1, TETO);
  }
  /** inteira: paredes até o teto (primeira pessoa); sem isso, cortadas para ver de cima. */
  function interior(o, porta, inteira = false) {
    const { p, id, special } = o,
      r = noise(id * 715 + 514),
      m = [],
      divisoria = [], // parede do meio, em separado: some se isolar um pedaço da casa
      moveis = [],
      piso = ['#a48c6b', '#93876e', '#aaa493', '#938c84'][id % 4];
    const { edges, first } = fachada(o),
      [a0, b0, l0] = edges[first],
      ux = (b0[0] - a0[0]) / l0,
      uy = (b0[1] - a0[1]) / l0;
    const lado = inside(p, (a0[0] + b0[0]) / 2 - uy * 0.07, (a0[1] + b0[1]) / 2 + ux * 0.07) ? 1 : -1;
    const fora = (u, v) => [a0[0] + ux * u - uy * v * lado, a0[1] + uy * u + ux * v * lado];
    const dentro = (x, y) => [
      (x - a0[0]) * ux + (y - a0[1]) * uy,
      ((y - a0[1]) * ux - (x - a0[0]) * uy) * lado,
    ];
    const planta = p.map(([x, y]) => dentro(x, y)),
      [a, e, d, f] = bounds(planta),
      w = d - a,
      h = f - e,
      anel = [...planta, planta[0]],
      [pu, pv] = dentro(...porta);
    surface(m, p, 0.1, piso, id % 2 ? 2 : 6);
    if (inteira) surface(m, p, TETO, '#b9b49f', 1);
    // o lado da casa onde fica a porta
    const daPorta = edges
      .map(([A, B]) => nearest([A, B], ...porta).d)
      .reduce((melhor, d, i, l) => (d < l[melhor] ? i : melhor), 0);
    for (const [i, [A, B, l]] of edges.entries()) {
      if (l < 0.05) continue;
      let nx = (-(B[1] - A[1]) / l) * 0.13,
        ny = ((B[0] - A[0]) / l) * 0.13;
      if (!inside(p, (A[0] + B[0]) / 2 + nx, (A[1] + B[1]) / 2 + ny)) {
        nx = -nx;
        ny = -ny;
      }
      if (inteira) {
        const meio = ((porta[0] - A[0]) * (B[0] - A[0]) + (porta[1] - A[1]) * (B[1] - A[1])) / l;
        paredeInteira(m, A, B, l, [nx, ny], i === daPorta ? meio : null);
        continue;
      }
      const C = [A[0] + nx, A[1] + ny],
        D = [B[0] + nx, B[1] + ny],
        z = 1.12;
      quad(m, [...A, 0], [...B, 0], [...B, z], [...A, z], o.special.wall || o.wall, 1);
      quad(m, [...C, 0.1], [...D, 0.1], [...D, z], [...C, z], '#a9a68e', 1);
      quad(m, [...C, 0.1], [...D, 0.1], [...D, 0.24], [...C, 0.24], '#6f5c45', 1);
      quad(m, [...A, z], [...B, z], [...D, z], [...C, z], '#c9c2a6', 0);
    }
    const cheio = (u, v, l, k, folga) =>
      moveis.some(
        (o) =>
          o.tipo !== 'tapete' &&
          Math.abs(u - o.u) < (l + o.w) / 2 + folga &&
          Math.abs(v - o.v) < (k + o.l) / 2 + folga,
      );
    const cabe = (u, v, l, k, folga = 0.5) =>
      [-1, 0, 1].every((x) =>
        [-1, 0, 1].every((y) => inside(planta, u + x * (l / 2 + 0.16), v + y * (k / 2 + 0.16))),
      ) &&
      !cheio(u, v, l, k, folga) &&
      (Math.abs(u - pu) > l / 2 + 0.75 || Math.abs(v - pv) > k / 2 + 1);
    const bloco = (u, v, z, l, k, alt, cor, mat = 1, onde = m) => {
      const t = [];
      box(t, u, v, z, l, k, alt, cor, mat);
      for (const [pts, c, q] of t) onde.push([pts.map(([x, y, z]) => [...fora(x, y), z]), c, q]);
    };
    const por = (tipo, u, v, l, k) => {
      moveis.push({ tipo, u, v, w: l, l: k });
      return true;
    };
    if (special.church) {
      if (cabe(l0 / 2, 16, 2.45, 0.9) && por('altar', l0 / 2, 16, 2.45, 0.9)) {
        bloco(l0 / 2, 16, 0.1, 2.45, 0.9, 0.9, '#c9bf9e');
        bloco(l0 / 2, 16, 1, 2.5, 0.5, 0.03, '#efe6cb');
      }
      for (let v = 3.6; v < 15; v += 1.62)
        for (const q of [0.27, 0.73])
          if (cabe(l0 * q, v, 2.45, 0.61, 0.3) && por('banco', l0 * q, v, 2.45, 0.61)) {
            bloco(l0 * q, v, 0.1, 2.45, 0.61, 0.4, '#a28760');
            bloco(l0 * q, v - 0.24, 0.48, 2.45, 0.13, 0.4, '#8a7254');
          }
      bloco(l0 / 2, 8, 0.1, 1.1, 13.5, 0.012, '#89594c', 6);
    } else {
      if (w > 5 && h > 5) {
        const v = e + h * (0.42 + r() * 0.2),
          vao = a + w * (0.35 + r() * 0.3);
        for (let u = a + 0.3; u < d - 0.25; u += 0.45)
          if (
            Math.abs(u - vao) > 0.95 &&
            inside(planta, u, v) &&
            nearest(anel, u, v).d > 0.05 &&
            (Math.abs(u - pu) > 1.1 || Math.abs(v - pv) > 1.3) &&
            por('parede', u, v, 0.46, 0.12)
          )
            bloco(u, v, 0.1, 0.462, 0.13, inteira ? TETO - 0.1 : 1.02, '#b3ae96', 1, divisoria);
      }
      const MOVEIS = {
        cama: [1.25, 1.95, 0.42, '#8d9a86'],
        sofa: [1.6, 0.72, 0.4, '#788169'],
        pia: [1.2, 0.6, 0.82, '#969f94'],
        geladeira: [0.7, 0.68, 1.5, '#b9bcae'],
        armario: [1.1, 0.5, 1.45, '#857359'],
        mesa: [1.05, 0.8, 0.72, '#937859'],
        estante: [1, 0.38, 1.2, '#85765c'],
        caixa: [0.55, 0.55, 0.45, '#a0855e'],
        cadeira: [0.48, 0.48, 0.45, '#9c8263'],
        tapete: [1.7, 1.2, 0.02, '#7d5a4c'],
      };
      for (const [tipo, [L, K, alt, cor]] of Object.entries(MOVEIS)) {
        let bom = null,
          nota = Infinity;
        for (let j = 0; j < 90; j++) {
          const vira = r() < 0.5,
            l = vira ? K : L,
            k = vira ? L : K,
            u = a + r() * w,
            v = e + r() * h;
          if (
            tipo === 'tapete'
              ? !inside(planta, u - l / 2, v - k / 2) ||
                !inside(planta, u + l / 2, v + k / 2) ||
                !inside(planta, u - l / 2, v + k / 2) ||
                !inside(planta, u + l / 2, v - k / 2)
              : !cabe(u, v, l, k)
          )
            continue;
          // móveis encostam na parede; mesa, cadeira e tapete ficam no meio
          const q = nearest(anel, u, v).d - Math.min(l, k) / 2,
            n = ['mesa', 'cadeira', 'tapete'].includes(tipo) ? -Math.min(q, 1.6) + r() * 0.5 : q;
          if (n < nota) {
            nota = n;
            bom = [u, v, l, k, vira];
          }
        }
        if (!bom) continue;
        const [u, v, l, k, vira] = bom;
        por(tipo, u, v, l, k);
        bloco(u, v, 0.1, l, k, alt, cor, tipo === 'tapete' ? 6 : 1);
        const ponta = (du, dv, z, x, y, al, c, mat) =>
          bloco(u + (vira ? dv : du), v + (vira ? du : dv), z, vira ? y : x, vira ? x : y, al, c, mat);
        if (tipo === 'cama') {
          ponta(0, -0.66, 0.52, 1.0, 0.4, 0.1, '#e1d8be');
          ponta(0, 0.2, 0.52, 1.27, 1.4, 0.05, '#a35f4e');
        }
        if (tipo === 'sofa') {
          ponta(0, -0.28, 0.5, 1.6, 0.18, 0.42, '#697259');
          for (const x of [-0.72, 0.72]) ponta(x, 0, 0.5, 0.16, 0.72, 0.2, '#697259');
        }
        if (tipo === 'pia') {
          ponta(0.2, 0, 0.92, 0.5, 0.38, 0.012, '#57716f', 3);
          ponta(-0.3, 0, 0.92, 0.45, 0.42, 0.02, '#3c4240');
        }
        if (tipo === 'geladeira') {
          ponta(0, 0.345, 1.05, 0.7, 0.012, 0.03, '#6d756b');
          ponta(0.24, 0.36, 0.75, 0.04, 0.03, 0.7, '#7e857b');
        }
        if (tipo === 'armario') {
          ponta(0, 0.255, 0.15, 0.03, 0.012, 1.35, '#5f523f');
          for (const x of [-0.1, 0.1]) ponta(x, 0.27, 0.8, 0.04, 0.03, 0.12, '#d8cfae');
        }
        if (tipo === 'mesa') {
          ponta(0.15, 0.05, 0.82, 0.3, 0.22, 0.04, '#c7b092');
          ponta(-0.3, -0.1, 0.82, 0.12, 0.12, 0.16, '#69999c');
        }
        if (tipo === 'estante')
          for (const z of [0.35, 0.65, 0.95])
            ponta(
              0,
              0.195,
              z,
              0.9,
              0.012,
              0.2,
              ['#a05a48', '#5f7f7a', '#b8a367'][Math.round((z - 0.35) / 0.3)],
            );
        if (tipo === 'cadeira') ponta(0, -0.2, 0.55, 0.46, 0.07, 0.5, '#8a7254');
      }
    }
    return { mesh: m, divisoria, moveis, dentro, fora, caixa: o.b, p };
  }
  return {
    chunks,
    houses,
    roads,
    rivers,
    ground,
    chunkMesh,
    interior,
    janelas,
    fachada,
    inside,
    nearest,
    water,
    parked,
    infected,
    chunkSize,
  };
})();

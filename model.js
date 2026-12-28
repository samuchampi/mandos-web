// Mandos 3D generados por código y animados con la entrada real.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import Delaunator from 'delaunator';
import { buildDualSense, hasDualSense, hasParts } from './asset.js';
import { buildImported } from './pads.js';
import { canvasTexture, decal, label, icon } from './decals.js';
import { addGlow, createBloom } from './glow.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const ACCENT = new THREE.Color('#ff5a00'); // contrasta con la carcasa blanca y con la negra
const SYMBOL = new THREE.Color('#ffffff');

export const LAYOUTS = {
  ps: {
    names: ['✕', '○', '□', '△', 'L1', 'R1', 'L2', 'R2', 'Create', 'Options', 'L3', 'R3', '↑', '↓', '←', '→', 'PS', 'Panel táctil'],
    face: [2.72, 0.62], dpad: [-2.72, 0.62], ls: [-1.3, -0.45], rs: [1.3, -0.45],
  },
  xbox: {
    names: ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'Vista', 'Menú', 'LS', 'RS', '↑', '↓', '←', '→', 'Xbox'],
    face: [2.55, 0.65], dpad: [-1.3, -0.55], ls: [-2.55, 0.62], rs: [1.3, -0.55],
  },
  switch: {
    names: ['B', 'A', 'Y', 'X', 'L', 'R', 'ZL', 'ZR', '−', '+', 'LS', 'RS', '↑', '↓', '←', '→', 'Home', 'Captura'],
    face: [2.55, 0.68], dpad: [-1.3, -0.52], ls: [-2.55, 0.66], rs: [1.3, -0.52],
  },
};

// Contorno de cada mando: curvas del lado derecho, de arriba-centro a abajo-centro.
const OUTLINES = {
  ps: { top: 1.62, bottom: -1.22, half: [
    [[0.7, 1.62], [1.2, 1.63], [1.65, 1.68]],
    [[2.1, 1.92], [2.9, 2.0], [3.4, 1.72]],
    [[3.72, 1.52], [3.85, 1.2], [3.98, 0.8]],
    [[4.35, -0.35], [4.72, -1.9], [4.5, -2.75]],
    [[4.3, -3.55], [3.55, -3.6], [3.2, -3.0]],
    [[2.78, -2.3], [2.55, -1.55], [1.95, -1.3]],
    [[1.6, -1.16], [0.8, -1.22], [0, -1.22]],
  ] },
  xbox: { top: 1.75, bottom: -1.4, half: [
    [[0.6, 1.75], [1.0, 1.72], [1.45, 1.8]],
    [[2.2, 2.12], [3.2, 1.95], [3.65, 1.35]],
    [[4.15, 0.6], [4.62, -1.2], [4.6, -2.15]],
    [[4.58, -3.2], [3.85, -3.4], [3.35, -2.85]],
    [[2.85, -2.3], [2.5, -1.65], [1.85, -1.48]],
    [[1.3, -1.34], [0.6, -1.4], [0, -1.4]],
  ] },
  switch: { top: 1.72, bottom: -1.5, half: [
    [[0.8, 1.72], [1.3, 1.74], [1.8, 1.82]],
    [[2.6, 2.02], [3.45, 1.82], [3.78, 1.25]],
    [[4.1, 0.6], [4.4, -1.4], [4.35, -2.35]],
    [[4.28, -3.35], [3.45, -3.45], [3.05, -2.75]],
    [[2.7, -2.15], [2.4, -1.65], [1.7, -1.55]],
    [[1.1, -1.48], [0.5, -1.5], [0, -1.5]],
  ] },
};

const FRONT = 0.78; // altura de la cara frontal plana

const mat = (color, extra = {}) =>
  new THREE.MeshPhysicalMaterial({ color, roughness: 0.42, metalness: 0.05, clearcoat: 0.35, clearcoatRoughness: 0.4, ...extra });

// ---------- geometría ----------
function outlinePoints({ top, half }) {
  const path = new THREE.Path();
  path.moveTo(0, top);
  half.forEach(([a, b, c]) => path.bezierCurveTo(...a, ...b, ...c));
  const right = path.getSpacedPoints(240); // puntos equidistantes: borde liso
  const left = right.slice(1, -1).reverse().map((p) => new THREE.Vector2(-p.x, p.y));
  return [...right, ...left];
}

function inside(poly, x, y) {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a.y > y) !== (b.y > y) && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) hit = !hit;
  }
  return hit;
}

function edgeDistance(poly, x, y) {
  let best = Infinity;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    const dx = b.x - a.x, dy = b.y - a.y;
    const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, (x - a.x - dx * t) ** 2 + (y - a.y - dy * t) ** 2);
  }
  return Math.sqrt(best);
}

const roundProfile = (d, radius) => {
  const k = Math.min(1, Math.max(0, d / radius));
  return Math.sqrt(1 - (1 - k) ** 2);
};

// Malla abombada sobre un contorno: cara delantera y, si hay back(), trasera unida por el borde.
function inflate(poly, front, back, spacing = 0.09, rings = [0.008, 0.03, 0.07, 0.13, 0.21, 0.31, 0.43]) {
  const points = poly.map((p) => [p.x, p.y, 0]);
  const clockwise = THREE.ShapeUtils.isClockWise(poly);
  poly.forEach((p, i) => {
    const prev = poly[(i + poly.length - 1) % poly.length], next = poly[(i + 1) % poly.length];
    const n = new THREE.Vector2(-(next.y - prev.y), next.x - prev.x).normalize().multiplyScalar(clockwise ? -1 : 1);
    for (const r of rings) {
      const x = p.x + n.x * r, y = p.y + n.y * r;
      if (inside(poly, x, y) && edgeDistance(poly, x, y) > r * 0.9) points.push([x, y, r]);
    }
  });
  const xs = poly.map((p) => p.x), ys = poly.map((p) => p.y);
  const margin = rings.at(-1) + spacing / 2;
  for (let row = 0, y = Math.min(...ys); y <= Math.max(...ys); row++, y += spacing * 0.87) {
    for (let x = Math.min(...xs) + (row % 2) * spacing / 2; x <= Math.max(...xs); x += spacing) {
      if (!inside(poly, x, y)) continue;
      const d = edgeDistance(poly, x, y);
      if (d > margin) points.push([x, y, d]);
    }
  }
  const tris = Delaunator.from(points).triangles;
  const position = [], uv = [], index = [], backIndex = [];
  points.forEach(([x, y, d]) => {
    position.push(x, y, front(x, y, d));
    uv.push((x + 5) / 10, (y + 4) / 7); // coordenadas de la textura
  });
  const backOf = back ? points.map(([x, y, d], i) => {
    if (i < poly.length) return i; // el borde es compartido
    position.push(x, y, back(x, y, d));
    uv.push((x + 5) / 10, (y + 4) / 7);
    return position.length / 3 - 1;
  }) : null;
  for (let t = 0; t < tris.length; t += 3) {
    let [a, b, c] = [tris[t], tris[t + 1], tris[t + 2]];
    const [p, q, r] = [points[a], points[b], points[c]];
    if (!inside(poly, (p[0] + q[0] + r[0]) / 3, (p[1] + q[1] + r[1]) / 3)) continue;
    if ((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]) < 0) [b, c] = [c, b];
    index.push(a, b, c);
    if (backOf) backIndex.push(backOf[a], backOf[c], backOf[b]);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex([...index, ...backIndex]);
  geo.addGroup(0, index.length, 0);
  geo.addGroup(index.length, backIndex.length, 1);
  geo.computeVertexNormals();
  return geo;
}

function roundedPolygon(corners, radius, steps = 8) {
  const out = [];
  corners.forEach(([x, y], i) => {
    const p = new THREE.Vector2(x, y);
    const prev = new THREE.Vector2(...corners[(i + corners.length - 1) % corners.length]);
    const next = new THREE.Vector2(...corners[(i + 1) % corners.length]);
    const a = p.clone().add(prev.sub(p).clampLength(0, radius));
    const b = p.clone().add(next.sub(p).clampLength(0, radius));
    out.push(...new THREE.QuadraticBezierCurve(a, p, b).getPoints(steps));
  });
  return out.filter((p, i) => p.distanceTo(out[(i + 1) % out.length]) > 0.005);
}

const extrude = (points, depth, bevel = 0.04) => new THREE.ExtrudeGeometry(new THREE.Shape(points), {
  depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 4, curveSegments: 20,
});

// Pintura de la carcasa, en coordenadas del modelo.
function skin(kind) {
  return canvasTexture(2000, 1400, (g) => {
    g.setTransform(200, 0, 0, -200, 1000, 600);
    g.fillStyle = { ps: '#e8eaef', xbox: '#24272f', switch: '#3b3f48' }[kind];
    g.fillRect(-5, -4, 10, 7);
    const mirrored = (draw) => [1, -1].forEach((s) => { g.save(); g.scale(s, 1); draw(); g.restore(); });
    if (kind === 'ps') {
      // Zona central negra entre las dos placas blancas.
      g.fillStyle = '#16181e';
      mirrored(() => {
        g.beginPath();
        g.moveTo(-0.01, 2.2);
        g.lineTo(1.5, 2.2);
        g.bezierCurveTo(1.38, 1.3, 1.3, 0.7, 1.22, 0.36);
        g.bezierCurveTo(1.7, 0.35, 2.2, 0.05, 2.22, -0.45);
        g.bezierCurveTo(2.24, -0.85, 2.0, -1.05, 2.02, -1.3);
        g.bezierCurveTo(2.5, -1.65, 2.75, -2.3, 3.0, -2.75);
        g.lineTo(2.4, -3.2);
        g.lineTo(-0.01, -3.2);
        g.closePath();
        g.fill();
        // Solo se perfila la unión con la placa blanca, no el eje central.
        g.strokeStyle = '#aeb4c2';
        g.lineWidth = 0.025;
        g.beginPath();
        g.moveTo(1.5, 2.2);
        g.bezierCurveTo(1.38, 1.3, 1.3, 0.7, 1.22, 0.36);
        g.bezierCurveTo(1.7, 0.35, 2.2, 0.05, 2.22, -0.45);
        g.bezierCurveTo(2.24, -0.85, 2.0, -1.05, 2.02, -1.3);
        g.bezierCurveTo(2.5, -1.65, 2.75, -2.3, 3.0, -2.75);
        g.stroke();
      });
    } else {
      // Empuñaduras con textura antideslizante.
      mirrored(() => {
        g.fillStyle = kind === 'switch' ? '#1d2027' : '#1e2128';
        g.beginPath();
        g.moveTo(3.55, 1.0);
        g.bezierCurveTo(2.9, -0.4, 2.5, -1.2, 1.9, -1.7);
        g.lineTo(3.0, -4);
        g.lineTo(5, -4);
        g.lineTo(5, 1.0);
        g.fill();
        g.fillStyle = 'rgba(255,255,255,0.05)';
        for (let y = -3.4; y < -0.4; y += 0.085) {
          for (let x = 2.9 + Math.max(0, y + 1.6) * 0.45; x < 4.7; x += 0.085) g.fillRect(x, y, 0.028, 0.028);
        }
      });
      if (kind === 'xbox') {
        g.strokeStyle = '#0e1014';
        g.lineWidth = 0.035;
        g.beginPath();
        g.moveTo(-1.5, 1.9);
        g.bezierCurveTo(-0.9, 0.9, 0.9, 0.9, 1.5, 1.9);
        g.stroke();
      }
    }
  });
}

// ---------- mando ----------
function buildPad(kind) {
  const L = LAYOUTS[kind];
  const ps = kind === 'ps';
  const outline = outlinePoints(OUTLINES[kind]);
  const root = new THREE.Group();
  const controls = new Map(); // id -> { group, mats, rest }

  const smooth = (t) => { const k = Math.min(1, Math.max(0, t)); return k * k * (3 - 2 * k); };
  const bump = (x, y) => Math.exp(-((Math.abs(x) - 3.55) ** 2 / 0.7 + (y + 1.9) ** 2 / 2.4));
  const mid = (x, y) => -0.75 * smooth((-0.3 - y) / 2.8); // las empuñaduras caen hacia atrás
  const front = (x, y, d) => mid(x, y) + (FRONT + 0.14 * bump(x, y)) * roundProfile(d, 0.5 + 0.35 * bump(x, y));
  const back = (x, y, d) => mid(x, y) - (0.55 + 0.6 * bump(x, y)) * roundProfile(d, 0.85);
  const surfaceZ = (x, y) => front(x, y, edgeDistance(outline, x, y));
  const topY = (x) => {
    let y = -Infinity;
    outline.forEach((a, i) => {
      const b = outline[(i + 1) % outline.length];
      if ((a.x - x) * (b.x - x) <= 0 && a.x !== b.x) y = Math.max(y, a.y + ((b.y - a.y) * (x - a.x)) / (b.x - a.x));
    });
    return y;
  };

  const register = (id, group, material) => {
    group.traverse((o) => { o.userData.control = id; });
    root.add(group);
    const entry = controls.get(id) || { group, mats: [], rest: group.position.z, value: 0 };
    entry.mats.push(material);
    controls.set(id, entry);
    return entry;
  };
  const put = (object, x, y, lift = 0) => {
    object.position.set(x, y, surfaceZ(x, y) + lift);
    root.add(object);
    return object;
  };

  const shellColor = { ps: '#e8eaef', xbox: '#24272f', switch: '#2a2d35' }[kind];
  const shell = new THREE.Mesh(inflate(outline, front, back), [
    mat('#ffffff', { map: skin(kind), roughness: ps ? 0.45 : 0.55, clearcoat: ps ? 0.25 : 0.12 }),
    mat(shellColor, { roughness: 0.55 }),
  ]);
  root.add(shell);

  // Botón redondo abombado, con icono o letra.
  const roundButton = (id, x, y, r, material, mark) => {
    const g = new THREE.Group();
    const profile = [[r, -0.1], [r, 0.1], [r * 0.96, 0.14], [r * 0.8, 0.165], [r * 0.45, 0.18], [0.001, 0.185]];
    const cap = new THREE.Mesh(new THREE.LatheGeometry(profile.map((p) => new THREE.Vector2(...p)), 48), material);
    cap.rotation.x = Math.PI / 2;
    g.add(cap);
    if (mark) {
      mark.position.z = 0.19;
      g.add(mark);
    }
    const socket = new THREE.Mesh(new THREE.TorusGeometry(r * 1.07, 0.022, 8, 48), mat('#0d0f13'));
    put(socket, x, y, 0.005);
    g.position.set(x, y, surfaceZ(x, y));
    register(id, g, material);
  };

  const [fx, fy] = L.face;
  const icons = ['cross', 'circle', 'square', 'triangle'];
  const xboxColors = ['#4cd16a', '#ff5a54', '#45a7ff', '#ffcb30'];
  [[0, -1], [1, 0], [-1, 0], [0, 1]].forEach(([ox, oy], i) => {
    const material = ps ? mat('#f7f8fb', { roughness: 0.12, clearcoat: 1 }) : mat('#101217', { roughness: 0.15, clearcoat: 1 });
    const mark = ps ? icon(icons[i], '#666d7e', 0.42)
      : label(L.names[i], kind === 'xbox' ? xboxColors[i] : '#e8ebf2', 0.46);
    roundButton(`b${i}`, fx + ox * 0.56, fy + oy * 0.56, 0.275, material, mark);
  });

  // Cruceta: cuatro piezas independientes.
  const [dx, dy] = L.dpad;
  if (!ps) {
    const dish = new THREE.Mesh(new THREE.CylinderGeometry(0.82, 0.86, 0.06, 56), mat('#15171d'));
    dish.rotation.x = Math.PI / 2;
    put(dish, dx, dy);
  }
  [[12, 0, 1, 0], [15, 1, 0, -Math.PI / 2], [13, 0, -1, Math.PI], [14, -1, 0, Math.PI / 2]].forEach(([i, ox, oy, turn]) => {
    const material = ps ? mat('#f3f4f8', { roughness: 0.18, clearcoat: 1 }) : mat('#343945', { roughness: 0.35 });
    const piece = ps
      ? roundedPolygon([[-0.22, 0.36], [0.22, 0.36], [0.22, -0.04], [0, -0.27], [-0.22, -0.04]], 0.09)
      : roundedPolygon([[-0.19, 0.34], [0.19, 0.34], [0.19, -0.31], [-0.19, -0.31]], 0.05);
    const g = new THREE.Group();
    const spin = new THREE.Group();
    const mesh = new THREE.Mesh(extrude(piece, 0.13), material);
    const mark = icon('arrow', ps ? '#8a90a0' : '#aab0bd', 0.22);
    mark.position.set(0, 0.17, 0.175);
    spin.add(mesh, mark);
    spin.rotation.z = turn;
    g.add(spin);
    const x = dx + ox * 0.43, y = dy + oy * 0.43;
    g.position.set(x, y, surfaceZ(x, y));
    register(`b${i}`, g, material);
  });

  if (ps) {
    // Panel táctil que sigue la curva de la carcasa, con las barras de luz a los lados.
    const pad = roundedPolygon([[-1.3, 1.5], [0, 1.54], [1.3, 1.5], [1.1, 0.42], [-1.1, 0.42]], 0.2, 14);
    const dense = [];
    pad.forEach((a, i) => {
      const b = pad[(i + 1) % pad.length];
      const n = Math.ceil(a.distanceTo(b) / 0.05);
      for (let k = 0; k < n; k++) dense.push(a.clone().lerp(b, k / n));
    });
    const material = mat('#e4e6ec', { roughness: 0.62, clearcoat: 0.1 });
    const geometry = inflate(dense, (x, y, d) => surfaceZ(x, y) + 0.01 + 0.075 * roundProfile(d, 0.09), null, 0.08, [0.012, 0.035, 0.07]);
    const g = new THREE.Group();
    g.add(new THREE.Mesh(geometry, [material, material]));
    register('b17', g, material);
    const glow = new THREE.MeshBasicMaterial({ color: '#3f86ff', toneMapped: false });
    [-1, 1].forEach((s) => {
      const points = Array.from({ length: 16 }, (_, k) => {
        const t = k / 15, x = s * (1.34 - 0.19 * t), y = 1.45 - 0.98 * t;
        return new THREE.Vector3(x, y, surfaceZ(x, y) + 0.02);
      });
      root.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 32, 0.028, 8), glow));
    });
    // Altavoz y botón de silencio.
    const hole = mat('#05060a', { roughness: 0.9 });
    [[0.075, 5], [-0.03, 4], [-0.135, 3]].forEach(([y, count]) => {
      for (let k = 0; k < count; k++) {
        put(new THREE.Mesh(new THREE.CircleGeometry(0.028, 16), hole), (k - (count - 1) / 2) * 0.095, y, 0.008);
      }
    });
    put(new THREE.Mesh(new RoundedBoxGeometry(0.34, 0.085, 0.07, 3, 0.035), mat('#2c303a')), 0, -0.93, 0.02);
  }

  // Botones pequeños centrales.
  const small = (i, x, y, r, iconName, text) => {
    const material = mat('#171a21', { roughness: 0.25 });
    const mark = iconName ? icon(iconName, '#d5dae6', r * 1.5) : text ? label(text, '#d5dae6', r * 1.7) : null;
    roundButton(`b${i}`, x, y, r, material, mark);
  };
  if (ps) {
    [[8, -1], [9, 1]].forEach(([i, s]) => {
      const material = mat('#c9ccd5', { roughness: 0.3 });
      const g = new THREE.Group();
      const pill = new THREE.Mesh(new THREE.CapsuleGeometry(0.085, 0.24, 6, 16), material);
      pill.rotation.z = s * 0.16;
      pill.scale.z = 0.7;
      g.add(pill);
      g.position.set(s * 1.72, 1.22, surfaceZ(s * 1.72, 1.22) + 0.03);
      register(`b${i}`, g, material);
    });
    small(16, 0, -0.55, 0.23, null, 'PS');
  } else if (kind === 'xbox') {
    small(8, -0.55, 0.62, 0.19, 'view');
    small(9, 0.55, 0.62, 0.19, 'menu');
    small(16, 0, 1.25, 0.34, null, 'X');
  } else {
    small(8, -0.95, 1.2, 0.18, null, '−');
    small(9, 0.95, 1.2, 0.18, null, '+');
    small(16, 0.48, 0.55, 0.18, 'home');
    small(17, -0.48, 0.55, 0.18, 'capture');
  }

  // Sticks con base, vástago y seta cóncava.
  const sticks = {};
  [['ls', 10], ['rs', 11]].forEach(([side, press]) => {
    const [x, y] = L[side];
    const base = surfaceZ(x, y);
    const well = new THREE.Mesh(new THREE.CircleGeometry(0.62, 56), mat('#08090c', { roughness: 0.8 }));
    put(well, x, y, 0.012);
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.63, 0.075, 20, 64), mat(ps ? '#22252d' : '#111318', { roughness: 0.25 }));
    put(collar, x, y, 0.02);
    const rubber = mat('#1c1f26', { roughness: 0.85, clearcoat: 0 });
    const profile = [[0.3, 0], [0.34, 0.08], [0.2, 0.2], [0.18, 0.38], [0.36, 0.45], [0.47, 0.52], [0.48, 0.6],
      [0.45, 0.655], [0.39, 0.665], [0.34, 0.625], [0.22, 0.59], [0.001, 0.575]];
    const cap = new THREE.Mesh(new THREE.LatheGeometry(profile.map((p) => new THREE.Vector2(...p)), 64), rubber);
    cap.rotation.x = Math.PI / 2;
    const grip = new THREE.Mesh(new THREE.TorusGeometry(0.425, 0.022, 8, 64), mat('#2e323c', { roughness: 0.9, clearcoat: 0 }));
    grip.position.z = 0.665;
    const pivot = new THREE.Group();
    pivot.add(cap, grip);
    const g = new THREE.Group();
    g.add(pivot);
    g.position.set(x, y, base);
    const entry = register(`b${press}`, g, rubber);
    sticks[side] = { pivot, entry };
  });

  // Botones superiores (siguen el borde) y gatillos curvos.
  const triggers = {};
  [[-1, 4, 6], [1, 5, 7]].forEach(([s, bumper, trigger]) => {
    const upper = [], lower = [];
    for (let k = 0; k <= 24; k++) {
      const x = 1.7 + (k / 24) * 1.75, y = topY(s * x);
      const taper = Math.sin((Math.PI * (k + 1.5)) / 27);
      upper.push(new THREE.Vector2(s * x, y + 0.04 + 0.16 * taper));
      lower.push(new THREE.Vector2(s * x, y - 0.14));
    }
    const bm = mat(ps ? '#1a1d24' : '#15171d', { roughness: 0.3 });
    const bg = new THREE.Group();
    const band = new THREE.Mesh(extrude([...upper, ...lower.reverse()], 0.42, 0.07), bm);
    band.position.z = -0.12;
    bg.add(band);
    register(`b${bumper}`, bg, bm).restY = 0;

    const tm = mat(ps ? '#20232b' : '#1b1e25', { roughness: 0.25, clearcoat: 0.8 });
    const side = new THREE.Shape();
    side.moveTo(0, 0);
    side.bezierCurveTo(-0.08, 0.45, 0.05, 0.78, 0.32, 0.82);
    side.bezierCurveTo(0.7, 0.85, 0.95, 0.45, 0.78, 0.1);
    side.lineTo(0, 0);
    const lever = new THREE.ExtrudeGeometry(side, { depth: 0.95, bevelEnabled: true, bevelThickness: 0.14, bevelSize: 0.09, bevelSegments: 5, curveSegments: 24 });
    lever.rotateY(Math.PI / 2);
    lever.translate(-0.475, 0, 0);
    lever.scale(1, 0.62, 1);
    const hinge = new THREE.Group();
    const name = label(L.names[trigger], '#c3cadb', 0.46);
    name.position.set(0, 0.34, 0.2);
    name.scale.setScalar(0.8);
    hinge.add(new THREE.Mesh(lever, tm), name);
    const tg = new THREE.Group();
    tg.add(hinge);
    tg.position.set(s * 2.5, topY(s * 2.5) - 0.12, -0.1);
    register(`b${trigger}`, tg, tm);
    triggers[trigger] = hinge;
  });

  const touchDots = [0, 1].map(() => {
    const d = new THREE.Mesh(new THREE.CircleGeometry(0.11, 24), new THREE.MeshBasicMaterial({ color: ACCENT }));
    d.visible = false;
    root.add(d);
    return d;
  });

  root.position.y = 0.55;
  return { root, controls, sticks, triggers, touchDots, kind, surfaceZ };
}

// still: vista fija (no se vuelca ni se balancea). gyro: sigue los sensores del mando.
export function createScene(canvas, { onPick = () => {}, still = false } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.92;

  const scene = new THREE.Scene();
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.42;
  const sun = new THREE.DirectionalLight('#ffffff', 1.8);
  sun.position.set(-6, 7, 6);
  const rimLight = new THREE.DirectionalLight('#5b8cff', 1.8);
  rimLight.position.set(6, -3, -4);
  scene.add(sun, rimLight);

  // Sombras: las piezas se proyectan unas sobre otras y el mando sobre el fondo.
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, near: 1, far: 30 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.025;
  sun.shadow.radius = 4;
  const backdrop = new THREE.Mesh(new THREE.PlaneGeometry(30, 20), new THREE.ShadowMaterial({ opacity: 0.5 }));
  backdrop.position.z = -3.4;
  backdrop.receiveShadow = true;
  scene.add(backdrop);

  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
  const bloom = createBloom(renderer);
  const view = new THREE.Group();   // inclinación de presentación y arrastre con el ratón
  const motion = new THREE.Group(); // giroscopio / reacción a los sticks
  view.add(motion);
  scene.add(view);

  let pad = null;
  let selected = null;
  const drag = { x: 0, y: 0, active: false, moved: 0, px: 0, py: 0 };
  const orientation = new THREE.Quaternion();
  let hasMotion = false;
  let kick = 0;

  let lightColor = null;
  function paintLight() {
    if (!lightColor) return;
    for (const material of pad?.lightbar || []) {
      const off = lightColor === '#000000';
      material.color.set(off ? '#3a3f4d' : lightColor);
      material.emissive.set(lightColor);
    }
  }

  function setKind(kind) {
    if (pad?.kind === kind) return;
    if (pad) {
      motion.remove(pad.root);
      pad.root.traverse((o) => { if (!o.geometry?.userData.shared) o.geometry?.dispose(); [o.material].flat().forEach((m) => { m?.map?.dispose(); m?.dispose(); }); });
    }
    pad = kind === 'ps' && hasDualSense() ? buildDualSense() : hasParts(kind) ? buildImported(kind) : buildPad(kind);
    pad.touchDots ||= [0, 1].map(() => {
      const dot = new THREE.Mesh(new THREE.CircleGeometry(0.11, 24), new THREE.MeshBasicMaterial({ color: ACCENT }));
      dot.visible = false;
      pad.root.add(dot);
      return dot;
    });
    pad.root.traverse((o) => {
      if (o.isMesh && !o.material.isMeshBasicMaterial) o.castShadow = o.receiveShadow = true;
    });
    pad.glow = addGlow(pad);
    const { env = 0.42, sun: key = 1.8, rim = 1.8 } = pad.lighting || {};
    scene.environmentIntensity = env;
    sun.intensity = key;
    rimLight.intensity = rim;
    paintLight();
    motion.add(pad.root);
    view.scale.setScalar(0.6); // pequeña animación de entrada
  }

  const ray = new THREE.Raycaster();
  canvas.addEventListener('pointerdown', (e) => {
    Object.assign(drag, { active: true, moved: 0, px: e.clientX, py: e.clientY });
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!drag.active) return;
    const mx = e.clientX - drag.px, my = e.clientY - drag.py;
    drag.moved += Math.abs(mx) + Math.abs(my);
    drag.y += mx * 0.008;
    drag.x = THREE.MathUtils.clamp(drag.x + my * 0.008, -1.4, 1.4);
    drag.px = e.clientX;
    drag.py = e.clientY;
  });
  canvas.addEventListener('pointerup', (e) => {
    drag.active = false;
    if (drag.moved > 6 || !pad) return;
    const r = canvas.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
    const hit = ray.intersectObject(pad.root, true)[0];
    if (hit?.object.userData.control) onPick(hit.object.userData.control);
  });
  canvas.addEventListener('dblclick', () => { drag.x = drag.y = 0; });

  const tip = new THREE.Quaternion();

  // Integra el giroscopio y corrige la deriva con la gravedad.
  const dq = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 0, 1);
  const g = new THREE.Vector3();
  let lastSample = 0;
  function addMotion({ gyro, accel }) {
    const now = performance.now();
    const dt = Math.min((now - lastSample) / 1000, 0.05);
    lastSample = now;
    hasMotion = true;
    const k = (Math.PI / 180) / 16.4;
    const w = new THREE.Vector3(gyro[0] * k, -gyro[2] * k, gyro[1] * k);
    const speed = w.length();
    if (speed > 0.02) orientation.multiply(dq.setFromAxisAngle(w.divideScalar(speed), speed * dt));
    g.set(accel[0], -accel[2], accel[1]);
    if (g.length() > 5000 && g.length() < 12000) {
      g.normalize().applyQuaternion(orientation);
      dq.setFromUnitVectors(g, up);
      orientation.premultiply(new THREE.Quaternion().slerp(dq, 0.02));
    }
    // La gravedad no corrige el giro horizontal: se devuelve poco a poco al centro.
    const twist = Math.atan2(orientation.z, orientation.w) * 2;
    const yaw = Math.atan2(Math.sin(twist), Math.cos(twist));
    orientation.premultiply(dq.setFromAxisAngle(up, -yaw * Math.min(1, dt * 0.6)));
    orientation.normalize();
  }
  const recenter = () => { orientation.identity(); drag.x = drag.y = 0; };

  let quality = 0;
  function lowerQuality() {
    if (quality >= 3) return;
    quality++;
    if (quality === 1) renderer.setPixelRatio(Math.min(devicePixelRatio, 1));
    if (quality === 2) { sun.castShadow = false; backdrop.visible = false; }
    if (quality === 3) renderer.setPixelRatio(Math.min(devicePixelRatio, 0.7));
  }

  // Resumen de todo lo que se ve: si no cambia, no hace falta volver a dibujar.
  let drawn = '';
  function snapshot(state, touches) {
    const short = (n) => (n || 0).toFixed(2);
    return [
      pad.root.id, quality, lightColor, canvas.width, canvas.height,
      selected ? performance.now() : '',
      state.buttons.map((b) => short(b?.value)), state.axes.map(short),
      pad.kind === 'ps' ? touches.map((p) => p && [short(p.x), short(p.y)]) : '',
      [...pad.glow.levels.values()].map(short),
      motion.quaternion.toArray().map((n) => n.toFixed(3)), motion.position.z.toFixed(3),
      view.rotation.x.toFixed(3), view.rotation.y.toFixed(3), view.scale.x.toFixed(3),
    ].join();
  }

  let previous = performance.now();
  function render(state, touches = []) {
    const dt = Math.min((performance.now() - previous) / 1000, 0.05);
    previous = performance.now();
    const ease = 1 - Math.pow(0.0001, dt);
    const t = performance.now() / 1000;
    const { clientWidth: w, clientHeight: h } = canvas;
    if (canvas.width !== Math.floor(w * renderer.getPixelRatio()) || canvas.height !== Math.floor(h * renderer.getPixelRatio())) {
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    }
    // Alejar la cámara para que el mando quepa en ventanas estrechas.
    const half = Math.tan((camera.fov * Math.PI) / 360);
    // El que gira con el giroscopio necesita más margen para no cortarse.
    camera.position.set(0, 0, Math.max(4.9 / (half * camera.aspect), 3.5 / half) * (still ? 1 : 1.3));

    const axes = state.axes;
    const value = (i) => state.buttons[i]?.value || 0;

    for (const [id, c] of pad.controls) {
      const i = Number(id.slice(1));
      const v = value(i);
      if (v > 0.5 && c.value <= 0.5) kick = 1;
      c.value = v;
      if (i === 4 || i === 5) c.group.position.y = c.restY - v * (pad.bumper ?? 0.12);
      else if (i !== 6 && i !== 7) c.group.position.z = c.rest - v * (i === 10 || i === 11 ? 0.07 : pad.travel ?? 0.1);
      const pulse = id === selected ? 0.35 + Math.sin(t * 5) * 0.18 : 0;
      // La letra de color se cambia por la blanca cuando el botón se enciende.
      if (c.labels) {
        const on = v > 0.4 || id === selected;
        c.labels[0].visible = !on;
        c.labels[1].visible = on;
      }
      c.mats.forEach((m) => {
        // Además de brillar, la pieza se tiñe para que se vea bien en blanco y en negro.
        m.userData.base ||= m.color.clone();
        const lit = Math.min(1, Math.max(v * 1.6, id === selected ? pulse : 0));
        m.color.copy(m.userData.base).lerp(m.userData.symbol ? SYMBOL : ACCENT, lit);
        m.emissive.copy(m.userData.symbol ? SYMBOL : ACCENT);
        m.emissiveIntensity = lit * (m.userData.symbol ? 0.8 : 0.2);
      });
    }
    // En los sticks con aros, moverlos también los enciende.
    const amountOf = (i) => Math.min(1, Math.hypot(axes[(i - 10) * 2] || 0, axes[(i - 10) * 2 + 1] || 0));
    const moved = (i) => (pad.stickAxes && (i === 10 || i === 11) && amountOf(i) > 0.15 ? amountOf(i) * 0.6 : 0);
    pad.glow.update((i) => Math.max(value(i), moved(i)), dt);
    const pull = pad.pull ?? 0.55;
    pad.triggers[6].rotation.x = -value(6) * pull;
    pad.triggers[7].rotation.x = -value(7) * pull;

    [['ls', 0], ['rs', 2]].forEach(([side, a]) => {
      const x = axes[a] || 0, y = axes[a + 1] || 0;
      const s = pad.sticks[side];
      const reach = pad.stickTilt ?? 0.45;
      if (pad.stickAxes) {
        const [across, along] = pad.stickAxes;
        s.pivot.quaternion.setFromAxisAngle(along, x * reach).multiply(tip.setFromAxisAngle(across, y * reach));
      } else s.pivot.rotation.set(y * reach, x * reach, 0);
      const amount = Math.min(1, Math.hypot(x, y));
      if (amount > 0.15) s.entry.mats.forEach((m) => {
        m.userData.base ||= m.color.clone();
        m.color.copy(m.userData.base).lerp(ACCENT, amount * 0.85);
        m.emissive.copy(ACCENT);
        m.emissiveIntensity = Math.max(m.emissiveIntensity, amount * 0.25);
      });
    });

    pad.touchDots.forEach((dot, i) => {
      const touch = pad.kind === 'ps' && touches[i];
      dot.visible = !!touch;
      if (!touch) return;
      if (pad.touchPoint) dot.position.set(...pad.touchPoint(touch));
      else {
        const x = (touch.x - 0.5) * 2.2, y = 0.92 + (0.5 - touch.y) * 0.9;
        dot.position.set(x, y, pad.surfaceZ(x, y) + 0.11);
      }
    });

    kick = Math.max(0, kick - dt * 6);
    if (still) {
      motion.quaternion.identity();
    } else if (hasMotion) {
      motion.quaternion.slerp(orientation, Math.min(1, ease * 2));
    } else {
      const target = new THREE.Quaternion().setFromEuler(new THREE.Euler(
        ((axes[1] || 0) + (axes[3] || 0)) * 0.11,
        ((axes[0] || 0) + (axes[2] || 0)) * 0.14,
        ((axes[0] || 0) - (axes[2] || 0)) * -0.03));
      motion.quaternion.slerp(target, ease);
    }
    if (!still) motion.position.z = THREE.MathUtils.lerp(motion.position.z, -kick * 0.12, ease);

    // Al usar gatillos o botones superiores, el mando se inclina para enseñarlos.
    const tiltX = (still ? pad.tilt ?? 0.4 : 0.22) + drag.x;
    view.rotation.x += (tiltX - view.rotation.x) * ease;
    view.rotation.y += (drag.y - view.rotation.y) * ease;
    view.scale.setScalar(view.scale.x + (1 - view.scale.x) * ease);

    const now = snapshot(state, touches);
    if (now === drawn) return false;
    drawn = now;
    renderer.render(scene, camera);
    bloom(scene, camera, pad, backdrop);
    if (still && pad.topView && [4, 5, 6, 7].some((i) => value(i) > 0.05)) renderTop(w, h);
    return true;
  }

  // En Xbox y Switch los botones de arriba no se ven de frente. En vez de volcar el
  // mando, al pulsarlos aparece a un lado una vista encuadrada en ellos.
  const shoulders = new THREE.Box3();
  const middle = new THREE.Vector3(), extent = new THREE.Vector3();
  function renderTop(w, h) {
    // Abajo a la derecha, donde no tapa los botones.
    const width = Math.min(w * 0.27, 360), height = width * 0.56;
    const x = w - width - 8, y = 8; // medido desde abajo
    const turned = view.rotation.clone();
    const eye = camera.position.clone();
    const aspect = camera.aspect;
    view.rotation.set(pad.topView, 0, 0);
    view.updateMatrixWorld(true);
    shoulders.makeEmpty();
    for (const i of [4, 5, 6, 7]) shoulders.expandByObject(pad.controls.get(`b${i}`).group);
    shoulders.getCenter(middle);
    shoulders.getSize(extent);
    const half = Math.tan((camera.fov * Math.PI) / 360);
    const distance = Math.max(extent.x / 2 / (half * width / height), extent.y / 2 / half) * 1.04 + extent.z / 4;
    camera.position.set(middle.x, middle.y, middle.z + distance);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setViewport(x, y, width, height);
    renderer.setScissor(x, y, width, height);
    renderer.setScissorTest(true);
    renderer.setClearColor('#161b28', 1);
    backdrop.visible = false;
    renderer.render(scene, camera);
    renderer.setClearColor('#000000', 0);
    bloom(scene, camera, pad, backdrop);
    backdrop.visible = quality < 2;
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, w, h);
    camera.position.copy(eye);
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    view.rotation.copy(turned);
  }

  const setLight = (hex) => { lightColor = hex; paintLight(); };
  return { setKind, render, lowerQuality, addMotion, recenter, setLight, select: (id) => { selected = id; }, get hasMotion() { return hasMotion; } };
}

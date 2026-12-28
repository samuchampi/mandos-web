// Xbox y Switch Pro a partir de models/*.bin (los genera tools/prepare-pads.mjs).
// Modelos originales de CREATRBOI y lucasmunillaclavero (Sketchfab), licencia CC BY 4.0.
// Ningún mando lleva logotipos.
import * as THREE from 'three';
import { getParts } from './asset.js';
import { label, icon } from './decals.js';
import { padStick, dpad, button } from './parts.js';

const gloss = { roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.06 };
const satin = { roughness: 0.3, clearcoat: 0.6, clearcoatRoughness: 0.3 };
const rubber = { roughness: 0.78, clearcoat: 0 };

// bump: fuerza del grano; size: grano por unidad; dots: puntos antideslizantes.
const STYLES = {
  xbox: {
    materials: {
      shell: { color: '#e4e6ea', roughness: 0.52, clearcoat: 0.12, bump: 0.09, size: 30, dots: 'grips' },
      bumper: { color: '#eceef2', ...satin },
      trigger: { color: '#d9dce3', roughness: 0.5, clearcoat: 0.15, bump: 0.12, size: 30, dots: 'all' },
      dpad: { color: '#24272f', roughness: 0.42, clearcoat: 0.35, clearcoatRoughness: 0.35 },
      button: { color: '#0b0c10', ...gloss },
      dark: { color: '#16171c', ...satin },
      stick: { color: '#1a1b20', ...rubber, bump: 0.22, size: 34 },
      cap: { color: '#232529', ...rubber, bump: 0.45, size: 30 },
      socket: { color: '#15161b', roughness: 0.55 },
      trim: { color: '#d4d7de', roughness: 0.5, clearcoat: 0.1 },
      guide: { color: '#e9edf5', metalness: 0.85, roughness: 0.16 },
      gold: { color: '#8a7632', metalness: 0.7, roughness: 0.4 },
    },
    seam: { color: '#767e90', opacity: 0.55 },
    labels: {
      b0: ['A', '#63d33f'], b1: ['B', '#ff4450'], b2: ['X', '#2fb4ff'], b3: ['Y', '#ffd12e'],
      b8: ['view', '#d7dbe6'], b9: ['menu', '#d7dbe6'],
    },
    tilt: 0.72, lamp: 0.22, glow: 0.48, pull: 0.1, topAngle: 2.25, size: 0.92, lift: -0.55,
    // La cara del mando está inclinada: los sticks se mueven sobre ese plano.
    stickNormal: [0, 0.6, 0.8], stickTilt: 0.3, collar: 0.66, collarTube: 0.06, collarColor: '#c9ccd4',
  },
  switch: {
    materials: {
      shell: { color: '#30333b', metalness: 0.02, roughness: 0.46, clearcoat: 0.5, clearcoatRoughness: 0.3, bump: 0.025, size: 45 },
      bumper: { color: '#22242c', ...satin },
      trigger: { color: '#2a2d36', roughness: 0.55, clearcoat: 0.1, bump: 0.14, size: 30, dots: 'all' },
      dpad: { color: '#202229', ...satin },
      button: { color: '#0c0d11', ...gloss },
      stick: { color: '#17181d', ...rubber, bump: 0.22, size: 34 },
      cap: { color: '#25272e', ...rubber, bump: 0.45, size: 30 },
    },
    labels: {
      b0: ['B', '#eef1f8'], b1: ['A', '#eef1f8'], b2: ['Y', '#eef1f8'], b3: ['X', '#eef1f8'],
      b8: ['minus', '#eef1f8'], b9: ['plus', '#eef1f8'], b16: ['home', '#eef1f8'], b17: ['capture', '#eef1f8'],
    },
    tilt: 0.2, lamp: 0.2, glow: 0.6, pull: 0.015, topAngle: 1.45, size: 0.98, lift: 0,
    stickNormal: [0, 0, 1], stickTilt: 0.3, collar: 0.69, collarTube: 0.065, collarColor: '#17181e',
    light: { env: 0.6, sun: 1.5, rim: 0.7 },
  },
};

// Grano del plástico (ruido suave, visible a tamaño de pantalla) y puntos antideslizantes.
function addSurface(material, { bump = 0, size = 30, dots }) {
  const where = { all: '1.0', grips: 'smoothstep(3.05, 3.3, abs(vSurface.x)) * smoothstep(0.1, -0.5, vSurface.y)' }[dots] || '0.0';
  const before = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSurface;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSurface = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vSurface;
        float hashAt(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
        float noiseAt(vec3 p) {
          vec3 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(mix(hashAt(i), hashAt(i + vec3(1,0,0)), f.x), mix(hashAt(i + vec3(0,1,0)), hashAt(i + vec3(1,1,0)), f.x), f.y),
                     mix(mix(hashAt(i + vec3(0,0,1)), hashAt(i + vec3(1,0,1)), f.x), mix(hashAt(i + vec3(0,1,1)), hashAt(i + vec3(1,1,1)), f.x), f.y), f.z);
        }
        float dotsAt() {
          // Rejilla al tresbolillo sobre los dos ejes más visibles de la cara.
          vec2 q = vec2(vSurface.x, vSurface.y + vSurface.z) * 11.0;
          q.x += 0.5 * mod(floor(q.y), 2.0);
          return (1.0 - smoothstep(0.22, 0.34, length(fract(q) - 0.5))) * (${where});
        }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        diffuseColor.rgb *= 1.0 - 0.2 * dotsAt();`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = clamp(roughnessFactor + (noiseAt(vSurface * 9.0) - 0.5) * 0.06 + dotsAt() * 0.2, 0.04, 1.0);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        vec3 g = vSurface * ${size.toFixed(1)};
        float e = 0.35;
        float base = noiseAt(g);
        vec3 slope = vec3(noiseAt(g + vec3(e,0,0)), noiseAt(g + vec3(0,e,0)), noiseAt(g + vec3(0,0,e))) - base;
        float fade = 1.0 - smoothstep(0.6, 1.4, length(fwidth(g)));
        normal = normalize(normal - slope * ${(bump * 2).toFixed(3)} * fade + vec3(dFdx(dotsAt()), dFdy(dotsAt()), 0.0) * 0.35);`);
  };
  material.customProgramCacheKey = () => `surface|${bump}|${size}|${dots}|${before.toString().length}`;
}

const px = (x, y) => [(x - 700) / 148.8, (507 - y) / 148.8];
const SWITCH = {
  sticks: { ls: px(330, 305), rs: px(868, 492) },
  dpad: { at: px(517, 494), length: 0.66, half: 0.21 },
  buttons: {
    b0: { at: px(1044, 403), r: 0.355 }, b1: { at: px(1155, 310), r: 0.355 },
    b2: { at: px(938, 314), r: 0.355 }, b3: { at: px(1043, 224), r: 0.355 },
    b8: { at: px(532, 213), r: 0.2 }, b9: { at: px(866, 215), r: 0.2 },
    b16: { at: px(791, 312), r: 0.21 }, b17: { at: px(595, 315), r: 0.19, square: true },
  },
};

const ICONS = ['view', 'menu', 'minus', 'plus', 'home', 'capture'];
const down = new THREE.Vector3(0, 0, -1);

// Contorno en cruz, para el hueco de la cruceta.
function crossShape(length, half) {
  return new THREE.Shape([[-half, length], [half, length], [half, half], [length, half], [length, -half], [half, -half],
    [half, -length], [-half, -length], [-half, -half], [-length, -half], [-length, half], [-half, half]].map(([x, y]) => new THREE.Vector2(x, y)));
}

// Hacia dónde mira la cara de un botón y dónde está su centro, siguiendo su propio eje:
// en el mando de Xbox son cúpulas inclinadas y mirando de frente el centro sale desplazado.
function face(parts) {
  const [a, b, c, cross, other] = [0, 1, 2, 3, 4].map(() => new THREE.Vector3());
  const normal = new THREE.Vector3(0, 0, 1);
  // Media de las normales de la cara; se repite para seguir la inclinación encontrada.
  for (const limit of [0.5, 0.8, 0.8]) {
    const sum = new THREE.Vector3();
    for (const { geometry } of parts) {
      const at = geometry.attributes.position, index = geometry.index;
      for (let i = 0; i < index.count; i += 3) {
        a.fromBufferAttribute(at, index.getX(i));
        b.fromBufferAttribute(at, index.getX(i + 1));
        c.fromBufferAttribute(at, index.getX(i + 2));
        cross.subVectors(b, a).cross(other.subVectors(c, a));
        if (cross.dot(normal) > limit * cross.length()) sum.add(cross);
      }
    }
    if (sum.lengthSq()) normal.copy(sum.normalize());
  }
  const u = new THREE.Vector3(1, 0, 0).addScaledVector(normal, -normal.x).normalize();
  const w = new THREE.Vector3().crossVectors(normal, u);
  const min = [Infinity, Infinity], max = [-Infinity, -Infinity];
  let height = -Infinity;
  for (const { geometry } of parts) {
    const at = geometry.attributes.position;
    for (let i = 0; i < at.count; i++) {
      a.fromBufferAttribute(at, i);
      [a.dot(u), a.dot(w)].forEach((v, k) => { min[k] = Math.min(min[k], v); max[k] = Math.max(max[k], v); });
      height = Math.max(height, a.dot(normal));
    }
  }
  const centre = u.multiplyScalar((min[0] + max[0]) / 2).addScaledVector(w, (min[1] + max[1]) / 2).addScaledVector(normal, height);
  return { centre, normal };
}

// Carcasa de la Switch: empuñaduras negras mate y aros metálicos en los sticks,
// pintados punto a punto para que el borde quede limpio.
function paintSwitch(material) {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vAt;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vAt;
        float gripAt() {
          float edge = abs(vAt.x) - (2.30 + (vAt.y + 1.07) * 0.72);
          return smoothstep(-0.015, 0.015, edge) * (1.0 - smoothstep(1.25, 1.6, vAt.y));
        }
        `)
      .replace('#include <color_fragment>', `#include <color_fragment>
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.012) * vColor.rgb * (0.75 + 0.5 * fract(sin(dot(floor(vAt * 38.0), vec3(12.9, 78.2, 37.7))) * 43758.5)), gripAt());`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.72, gripAt());`)
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
        material.clearcoat *= 1.0 - gripAt();`);
  };
  material.customProgramCacheKey = () => 'switch-shell';
}

export function buildImported(kind) {
  const style = STYLES[kind];
  const parts = getParts(kind);
  const root = new THREE.Group();
  const controls = new Map();
  const sticks = {};
  const triggers = {};
  const boxes = {};
  parts.forEach((p) => { (boxes[p.control] ||= new THREE.Box3()).union(p.geometry.boundingBox); });

  const materials = new Map();
  const meshFor = (p) => {
    const key = `${p.control}|${p.material}`;
    if (!materials.has(key)) {
      const { bump, size, dots, ...look } = style.materials[p.material];
      const material = new THREE.MeshPhysicalMaterial({ metalness: 0.05, side: THREE.DoubleSide, vertexColors: true, ...look });
      if (kind === 'switch' && p.material === 'shell') paintSwitch(material);
      if (bump || dots) addSurface(material, { bump, size, dots });
      materials.set(key, material);
    }
    return new THREE.Mesh(p.geometry, materials.get(key));
  };
  const entry = (id, group) => {
    if (!controls.has(id)) {
      root.add(group);
      controls.set(id, { group, mats: [], rest: group.position.z, restY: group.position.y, value: 0 });
    }
    return controls.get(id);
  };

  // Cada stick gira alrededor de su base; se pulsa como L3 / R3.
  for (const [side, id] of [['ls', 'b10'], ['rs', 'b11']]) {
    const group = new THREE.Group();
    const pivot = new THREE.Group();
    group.add(pivot);
    sticks[side] = { pivot, entry: entry(id, group) };
  }

  const rebuilt = (p) => kind === 'xbox' && (/^(ls|rs|b1[2-6])$/.test(p.control) || p.material === 'dpad');
  for (const p of parts) {
    if (rebuilt(p)) continue;
    const mesh = meshFor(p);
    if (p.control === 'body') {
      root.add(mesh);
      continue;
    }
    const i = Number(p.control.slice(1));
    mesh.userData.control = p.control;
    const control = entry(p.control, new THREE.Group());
    if (!control.mats.includes(mesh.material)) control.mats.push(mesh.material);
    if (i === 6 || i === 7) {
      // Los gatillos basculan desde su borde superior.
      const box = boxes[p.control];
      if (!triggers[i]) {
        triggers[i] = new THREE.Group();
        triggers[i].position.set((box.min.x + box.max.x) / 2, box.max.y, box.max.z);
        control.group.add(triggers[i]);
      }
      mesh.position.copy(triggers[i].position).negate();
      triggers[i].add(mesh);
    } else {
      control.group.add(mesh);
    }
  }

  const ray = new THREE.Raycaster();
  root.updateMatrixWorld(true);

  // Letras e iconos pegados a la superficie de cada botón.
  for (const [id, [text, color]] of kind === 'xbox' ? Object.entries(style.labels) : []) {
    const control = controls.get(id);
    const box = boxes[id];
    if (!control || !box) continue;
    // Centro e inclinación de la cara del botón (sin contar los laterales).
    const { centre, normal } = face(parts.filter((p) => p.control === id));
    const width = Math.min(box.max.x - box.min.x, box.max.y - box.min.y);
    control.labels = [color, '#ffffff'].map((tint, index) => {
      const mark = ICONS.includes(text) ? icon(text, tint, width * 0.82) : label(text, tint, width * 1.05);
      mark.position.copy(centre).addScaledVector(normal, 0.012);
      mark.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
      mark.visible = index === 0;
      control.group.add(mark);
      return mark;
    });
  }

  const normal = new THREE.Vector3(...style.stickNormal).normalize();
  const across = new THREE.Vector3(1, 0, 0);
  const along = new THREE.Vector3().crossVectors(normal, across);
  const facingZ = new THREE.Vector3(0, 0, 1);
  const tiltTo = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(across, along, normal));
  const shellMeshes = root.children.filter((o) => o.isMesh);
  const ringOf = (radius, tube, material, id) => {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(radius, tube, 14, 72), material);
    ring.userData.control = id;
    return ring;
  };
  // Punto de la carcasa bajo (x, y), mirando en la dirección de la cara.
  const onShell = (at, direction = facingZ) => {
    ray.set(at.clone().addScaledVector(direction, 6), direction.clone().negate());
    return ray.intersectObjects(shellMeshes, false)[0]?.point;
  };

  for (const [side, id] of [['ls', 'b10'], ['rs', 'b11']]) {
    const { pivot, entry: stick } = sticks[side];
    // Eje del stick: el del modelo en Xbox, la posición medida en Switch.
    const axis = kind === 'switch'
      ? new THREE.Vector3(...SWITCH.sticks[side], 0)
      : (() => {
        const box = new THREE.Box3();
        parts.filter((p) => p.control === side && p.material === 'cap').forEach((p) => box.union(p.geometry.boundingBox));
        return box.getCenter(new THREE.Vector3());
      })();
    let base;
    {
      // La altura se toma alrededor: en Xbox hay un agujero y en Switch el borde no es plano.
      const found = [];
      for (let k = 0; k < 16; k++) {
        const angle = (k / 16) * Math.PI * 2;
        const at = axis.clone().addScaledVector(across, Math.cos(angle) * style.collar).addScaledVector(along, Math.sin(angle) * style.collar);
        const hit = onShell(at, normal);
        if (hit) found.push(hit.sub(at).dot(normal));
      }
      found.sort((p, q) => p - q);
      base = axis.clone().addScaledVector(normal, found[kind === 'switch' ? found.length - 3 : (found.length * 3) >> 2]);
    }
    const glowing = new THREE.MeshStandardMaterial({ color: '#4a4f5c', roughness: 0.4 });
    stick.mats.push(glowing);
    const collar = ringOf(style.collar, style.collarTube, new THREE.MeshPhysicalMaterial({ color: style.collarColor, ...satin }), id);
    const halo = ringOf(style.collar - 0.075, 0.022, glowing, id);
    const well = new THREE.Mesh(new THREE.CircleGeometry(style.collar, 72), new THREE.MeshStandardMaterial({ color: '#0a0b0e', roughness: 0.9 }));
    collar.userData.dim = true;
    well.userData = { control: id, dim: true };
    for (const [piece, rise] of [[well, 0.004], [collar, 0.008], [halo, 0.035]]) {
      piece.position.copy(base).addScaledVector(normal, rise);
      piece.quaternion.copy(tiltTo);
      stick.group.add(piece);
    }
    const rubberLook = new THREE.MeshPhysicalMaterial({ color: '#1c1d22', ...rubber });
    addSurface(rubberLook, { bump: 0.25, size: 34 });
    const black = new THREE.MeshPhysicalMaterial({ color: '#101115', roughness: 0.28, clearcoat: 0.6 });
    const head = padStick({ id, glowing, rubber: rubberLook, black });
    pivot.position.copy(base).addScaledVector(normal, -0.12);
    head.position.copy(normal).multiplyScalar(0.12);
    head.quaternion.setFromUnitVectors(facingZ, normal);
    pivot.add(head);
  }

  const addArms = (arms) => {
    for (const { id, piece, material, labels } of arms) {
      const control = entry(id, piece);
      control.rest = piece.position.z;
      control.mats.push(material);
      control.labels = labels;
    }
  };

  if (kind === 'xbox') {
    // Posición y tamaño de la cruceta según las piezas del modelo.
    const old = parts.filter((p) => /^b1[2-5]$/.test(p.control));
    const all = new THREE.Box3();
    old.forEach((p) => all.union(p.geometry.boundingBox));
    let height = -Infinity;
    const v = new THREE.Vector3();
    for (const { geometry } of old) {
      const at = geometry.attributes.position;
      for (let i = 0; i < at.count; i++) height = Math.max(height, v.fromBufferAttribute(at, i).dot(normal));
    }
    const centre = all.getCenter(new THREE.Vector3());
    centre.addScaledVector(normal, height - 0.14 - centre.dot(normal));
    const length = (boxes.b15.max.x - boxes.b14.min.x) / 2;
    const dish = new THREE.Mesh(new THREE.CircleGeometry(length * 1.2, 72), new THREE.MeshPhysicalMaterial({ color: '#c3c7d0', roughness: 0.45 }));
    dish.position.copy(centre).addScaledVector(normal, -0.01);
    dish.quaternion.copy(tiltTo);
    root.add(dish);
    addArms(dpad({ centre, tilt: tiltTo, length, half: (boxes.b12.max.x - boxes.b12.min.x) / 2, look: style.materials.dpad }));

    // Botón central liso, sin el logotipo.
    const box = boxes.b16;
    const { centre: top, normal: facing } = face(parts.filter((p) => p.control === 'b16'));
    const material = new THREE.MeshPhysicalMaterial({ ...style.materials.guide });
    const piece = new THREE.Group();
    piece.position.copy(top).addScaledVector(facing, -0.17);
    piece.quaternion.setFromUnitVectors(facingZ, facing);
    const cap = button((box.max.x - box.min.x) / 2, material);
    cap.userData.control = 'b16';
    piece.add(cap);
    const control = entry('b16', piece);
    control.rest = piece.position.z;
    control.mats.push(material);
  } else {
    const { at, length, half } = SWITCH.dpad;
    const centre = onShell(new THREE.Vector3(...at, 0));
    const well = new THREE.Mesh(new THREE.ShapeGeometry(crossShape(length + 0.07, half + 0.07)), new THREE.MeshStandardMaterial({ color: '#0a0b0e', roughness: 0.8 }));
    well.position.copy(centre).addScaledVector(facingZ, 0.012);
    root.add(well);
    addArms(dpad({ centre, tilt: tiltTo, length, half, look: style.materials.dpad }));

    const socket = new THREE.MeshStandardMaterial({ color: '#0a0b0e', roughness: 0.7 });
    for (const [id, { at: spot, r, square }] of Object.entries(SWITCH.buttons)) {
      const surface = onShell(new THREE.Vector3(...spot, 0));
      const material = new THREE.MeshPhysicalMaterial({ ...style.materials.button });
      const piece = new THREE.Group();
      piece.position.copy(surface);
      const cap = button(r, material, square);
      cap.userData.control = id;
      piece.add(cap);
      const control = entry(id, piece);
      control.rest = piece.position.z;
      control.mats.push(material);
      const bezel = square
        ? new THREE.Mesh(new THREE.PlaneGeometry(r * 2.3, r * 2.3), socket)
        : new THREE.Mesh(new THREE.RingGeometry(r * 0.9, r * 1.14, 64), socket);
      bezel.position.copy(surface).z += 0.014;
      root.add(bezel);
      const [text, tint] = style.labels[id];
      control.labels = [tint, '#ffffff'].map((color, index) => {
        const mark = ICONS.includes(text) ? icon(text, color, r * 1.55) : label(text, color, r * 1.85);
        mark.position.z = square ? 0.172 : 0.19;
        mark.visible = index === 0;
        piece.add(mark);
        return mark;
      });
    }
  }

  // Líneas de unión de la carcasa.
  const seam = style.seam && new THREE.LineBasicMaterial({ transparent: true, ...style.seam });
  for (const p of seam ? parts : []) {
    if (p.control === 'body' && p.material === 'shell') {
      root.add(new THREE.LineSegments(new THREE.EdgesGeometry(p.geometry, 40), seam));
    }
  }

  if (kind === 'switch') {
    // Luces de jugador en el borde inferior.
    const on = new THREE.MeshBasicMaterial({ color: '#4dff7a', toneMapped: false });
    const off = new THREE.MeshBasicMaterial({ color: '#2c3a31' });
    for (let i = 0; i < 4; i++) {
      const x = (i - 1.5) * 0.17, y = -0.88;
      ray.set(new THREE.Vector3(x, y, 8), down);
      const hit = ray.intersectObject(root, true)[0];
      if (!hit) continue;
      const dot = new THREE.Mesh(new THREE.CircleGeometry(0.032, 16), i === 0 ? on : off);
      dot.position.set(x, y, hit.point.z + 0.015);
      root.add(dot);
    }
  }

  // Inclinado para enseñar los gatillos, hay que bajarlo un poco para que quepa.
  root.scale.setScalar(style.size);
  root.position.y = style.lift;

  return {
    root, controls, sticks, triggers, kind, travel: 0.04, bumper: 0.04, pull: style.pull,
    tilt: style.tilt, topView: style.topAngle, lamp: style.lamp, glowStrength: style.glow, leak: false,
    stickTilt: style.stickTilt, noLamp: [10, 11, 12, 13, 14, 15], stickAxes: [across, along], lighting: style.light,
  };
}

// DualSense a partir de models/dualsense.bin (lo genera tools/prepare-model.mjs).
// Modelo original de kawan52xd (Sketchfab), licencia CC BY 4.0.
import * as THREE from 'three';
import { button } from './parts.js';

const MATERIALS = {
  material_0: { color: '#3d4354', roughness: 0.5 },                    // símbolos
  Material: { color: '#e9ebf0', roughness: 0.42, clearcoat: 0.25 },    // carcasa blanca
  'Material.001': { color: '#15171c', roughness: 0.45 },               // carcasa negra
  'Material.002': { color: '#2f86ff', emissive: '#1668ff', roughness: 0.3 }, // barra de luz
  'Material.003': { color: '#dde1ea', roughness: 0.12, clearcoat: 1 }, // botones
  'Material.004': { color: '#1a1c22', roughness: 0.6 },                // sticks
  'Material.005': { color: '#cfd3dc', roughness: 0.25 },
  'Material.006': { color: '#7a6a2c', roughness: 0.5 },
  'Material.007': { color: '#6b7283', roughness: 0.4 },
  'Material.009': { color: '#2b2e36', roughness: 0.4 },
};

const GRAIN = { Material: 0.1, 'Material.001': 0.28, 'Material.004': 0.35 };

const parts = {}; // kind -> piezas del modelo importado

// Cada modelo se descarga solo cuando hace falta, y las dos vistas comparten la geometría.
const FILES = { ps: 'dualsense', xbox: 'xbox', switch: 'switch' };
const loading = {};
export const loadModel = (kind) => (loading[kind] ||= fetchModel(kind, `models/${FILES[kind]}.bin`));

function fetchModel(kind, url) {
  return new Promise((resolve) => {
    const request = new XMLHttpRequest();
    request.open('GET', url);
    request.responseType = 'arraybuffer';
    request.onload = () => {
      try {
        const buffer = request.response;
        const length = new DataView(buffer).getUint32(0, true);
        const header = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, length)));
        const base = 4 + length;
        parts[kind] = header.map((p) => {
          const geometry = new THREE.BufferGeometry();
          const view = (Type, [offset, count]) => new Type(buffer, base + offset, count);
          geometry.setAttribute('position', new THREE.BufferAttribute(view(Float32Array, p.position), 3));
          geometry.setAttribute('normal', new THREE.BufferAttribute(view(Int8Array, p.normal), 3, true));
          // El sombreado llega como un byte por vértice y se usa como color.
          const shade = view(Uint8Array, p.shade);
          const color = new Uint8Array(shade.length * 3);
          shade.forEach((v, i) => color.fill(v, i * 3, i * 3 + 3));
          geometry.setAttribute('color', new THREE.BufferAttribute(color, 3, true));
          geometry.setIndex(new THREE.BufferAttribute(view(Uint32Array, p.index), 1));
          geometry.computeBoundingBox();
          geometry.userData.shared = true;
          return { control: p.control, material: p.material, geometry };
        });
        resolve(true);
      } catch {
        resolve(false);
      }
    };
    request.onerror = () => resolve(false); // sin el archivo se usa el modelo dibujado por código
    request.send();
  });
}

export const hasParts = (kind) => !!parts[kind];
export const hasDualSense = () => hasParts('ps');
export const getParts = (kind) => parts[kind];

// Grano fino del plástico mate, sin necesidad de texturas.
export function addGrain(material, strength) {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGrain;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGrain = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vGrain;
        float grainHash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        vec3 cellId = floor(vGrain * 70.0);
        float fade = 1.0 - smoothstep(0.4, 1.0, length(fwidth(vGrain * 70.0)));
        normal = normalize(normal + ${strength.toFixed(3)} * fade * (vec3(grainHash(cellId), grainHash(cellId + 17.0), grainHash(cellId + 41.0)) - 0.5));`);
  };
  material.customProgramCacheKey = () => `grain${strength}`;
}

// Estriado antideslizante en el borde de los sticks.
export function addKnurl(sticks, boxes, ray) {
  const down = new THREE.Vector3(0, 0, -1);
  const knurl = new THREE.MeshStandardMaterial({ color: '#4a505e', roughness: 0.8 });
  for (const side of ['ls', 'rs']) {
    const { pivot } = sticks[side];
    const box = boxes[side];
    const c = box.getCenter(new THREE.Vector3());
    const size = (box.max.x - box.min.x) / 2;
    const bumps = [];
    for (let k = 0; k < 44; k++) {
      const a = (k / 44) * Math.PI * 2;
      const x = c.x + Math.cos(a) * size * 0.74, y = c.y + Math.sin(a) * size * 0.74;
      ray.set(new THREE.Vector3(x, y, 8), down);
      const z = ray.intersectObject(pivot, true)[0]?.point.z;
      if (z !== undefined) bumps.push([x, y, z, a]);
    }
    for (const [x, y, z, a] of bumps) {
      const bump = new THREE.Mesh(new THREE.BoxGeometry(size * 0.13, size * 0.05, 0.035), knurl);
      bump.position.set(x, y, z + 0.008).sub(pivot.position);
      bump.rotation.z = a;
      bump.userData.control = side === 'ls' ? 'b10' : 'b11';
      pivot.add(bump);
    }
  }
}

export function buildDualSense() {
  const root = new THREE.Group();
  const controls = new Map();
  const sticks = {};
  const triggers = {};
  const boxes = {};
  parts.ps.forEach((p) => { (boxes[p.control] ||= new THREE.Box3()).union(p.geometry.boundingBox); });

  const materials = new Map();
  const lightbar = [];
  const meshFor = (p) => {
    const key = `${p.control}|${p.material}`;
    if (!materials.has(key)) {
      const material = new THREE.MeshPhysicalMaterial({
        metalness: 0.05, side: THREE.DoubleSide, vertexColors: true, ...MATERIALS[p.material],
      });
      material.userData.symbol = p.material === 'material_0' || p.material === 'Material.007';
      if (GRAIN[p.material]) addGrain(material, GRAIN[p.material]);
      if (p.material === 'Material.002') lightbar.push(material);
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
    const box = boxes[side];
    const centre = box.getCenter(new THREE.Vector3());
    const group = new THREE.Group();
    const pivot = new THREE.Group();
    pivot.position.set(centre.x, centre.y, box.min.z);
    group.add(pivot);
    sticks[side] = { pivot, entry: entry(id, group) };
  }

  for (const p of parts.ps) {
    // El botón central es el logotipo de la marca: se sustituye por uno liso más abajo.
    if (p.control === 'b16') continue;
    const mesh = meshFor(p);
    const box = boxes[p.control];
    if (p.control === 'ls' || p.control === 'rs') {
      const { pivot, entry: stick } = sticks[p.control];
      mesh.position.copy(pivot.position).negate();
      pivot.add(mesh);
      mesh.userData.control = p.control === 'ls' ? 'b10' : 'b11';
      stick.mats.push(mesh.material);
      continue;
    }
    // Los rótulos de Create y Options van impresos en la carcasa: no se pulsan ni cambian de color.
    if (!/^b\d+$/.test(p.control) || p.material === 'Material.007') {
      root.add(mesh);
      continue;
    }
    const i = Number(p.control.slice(1));
    mesh.userData.control = p.control;
    const control = entry(p.control, new THREE.Group());
    if (!control.mats.includes(mesh.material)) control.mats.push(mesh.material);
    if (i === 6 || i === 7) {
      // Los gatillos basculan desde su borde superior.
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
  const down = new THREE.Vector3(0, 0, -1);
  const pad = controls.get('b17');
  const surfaceZ = (x, y) => {
    ray.set(new THREE.Vector3(x, y, 8), down);
    return ray.intersectObject(pad.group, true)[0]?.point.z ?? boxes.b17.max.z;
  };
  const touch = boxes.b17;
  const touchPoint = (t) => {
    const x = touch.min.x + (0.08 + t.x * 0.84) * (touch.max.x - touch.min.x);
    const y = touch.max.y - (0.08 + t.y * 0.84) * (touch.max.y - touch.min.y);
    return [x, y, surfaceZ(x, y) + 0.04];
  };

  // Aro oscuro alrededor de cada botón frontal, que marca su hueco en la carcasa.
  const height = (x, y) => {
    ray.set(new THREE.Vector3(x, y, 8), down);
    return ray.intersectObject(root, true)[0]?.point.z;
  };
  const gap = new THREE.MeshStandardMaterial({ color: '#2a2e38', roughness: 0.6 });
  for (const id of ['b0', 'b1', 'b2', 'b3']) {
    const box = boxes[id];
    const c = box.getCenter(new THREE.Vector3());
    const r = ((box.max.x - box.min.x) / 2) * 1.12;
    const around = Array.from({ length: 48 }, (_, k) => {
      const a = (k / 48) * Math.PI * 2;
      const x = c.x + Math.cos(a) * r, y = c.y + Math.sin(a) * r;
      return new THREE.Vector3(x, y, (height(x, y) ?? box.min.z) + 0.008);
    });
    root.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(around, true), 96, 0.016, 6, true), gap));
  }

  addKnurl(sticks, boxes, ray);

  if (boxes.b16) {
    const centre = boxes.b16.getCenter(new THREE.Vector3());
    const material = new THREE.MeshPhysicalMaterial(MATERIALS['Material.009']);
    const piece = new THREE.Group();
    piece.position.set(centre.x, centre.y, (height(centre.x, centre.y) ?? boxes.b16.min.z) - 0.1);
    const cap = button(0.14, material);
    cap.userData.control = 'b16';
    piece.add(cap);
    entry('b16', piece).mats.push(material);
    controls.get('b16').rest = piece.position.z;
  }

  // Líneas de unión entre las piezas de la carcasa.
  const seam = new THREE.LineBasicMaterial({ color: '#4b5263', transparent: true, opacity: 0.45 });
  for (const p of parts.ps) {
    if (p.control === 'body' && p.material === 'Material') {
      root.add(new THREE.LineSegments(new THREE.EdgesGeometry(p.geometry, 38), seam));
    }
  }

  // Luces de jugador bajo el panel táctil.
  const led = new THREE.MeshBasicMaterial({ color: '#eef4ff', toneMapped: false });
  for (let i = -2; i <= 2; i++) {
    const x = i * 0.13, y = touch.min.y - 0.11;
    ray.set(new THREE.Vector3(x, y, 8), down);
    const hit = ray.intersectObject(root, true)[0];
    if (!hit) continue;
    const dot = new THREE.Mesh(new THREE.CircleGeometry(Math.abs(i) === 2 || i === 0 ? 0.028 : 0.022, 16), led);
    dot.position.set(x, y, hit.point.z + 0.015);
    root.add(dot);
  }

  return { root, controls, sticks, triggers, touchPoint, lightbar, kind: 'ps', travel: 0.012, pull: 0.14 };
}

// Letras e iconos dibujados en lienzos, pegados sobre los botones.
import * as THREE from 'three';

export function canvasTexture(width, height, draw) {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  draw(c.getContext('2d'));
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

export const decal = (size, draw) => new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshBasicMaterial({
  map: canvasTexture(128, 128, draw), transparent: true, depthWrite: false, toneMapped: false,
}));

export const label = (text, color, size) => decal(size, (g) => {
  g.fillStyle = color;
  g.font = `600 ${text.length > 2 ? 48 : 80}px "Segoe UI", "Segoe UI Symbol", sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, 64, 68);
});

// Iconos dibujados a mano en un lienzo de 128 x 128.
export const icon = (name, color, size) => decal(size, (g) => {
  g.strokeStyle = g.fillStyle = color;
  g.lineWidth = 9;
  g.lineJoin = g.lineCap = 'round';
  g.beginPath();
  const line = (...p) => p.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  if (name === 'cross') { line([36, 36], [92, 92]); line([92, 36], [36, 92]); }
  if (name === 'circle') g.arc(64, 64, 32, 0, Math.PI * 2);
  if (name === 'square') g.rect(35, 35, 58, 58);
  if (name === 'triangle') { line([64, 29], [99, 89], [29, 89]); g.closePath(); }
  if (name === 'menu') [44, 64, 84].forEach((y) => line([34, y], [94, y]));
  if (name === 'view') { g.rect(32, 46, 44, 36); g.rect(52, 34, 44, 36); }
  if (name === 'home') { line([30, 62], [64, 32], [98, 62]); line([42, 58], [42, 94], [86, 94], [86, 58]); }
  if (name === 'capture') g.arc(64, 64, 22, 0, Math.PI * 2);
  if (name === 'plus') { line([30, 64], [98, 64]); line([64, 30], [64, 98]); }
  if (name === 'minus') line([30, 64], [98, 64]);
  if (name === 'arrow') { line([64, 40], [90, 80], [38, 80]); g.closePath(); g.fill(); return; }
  g.stroke();
});


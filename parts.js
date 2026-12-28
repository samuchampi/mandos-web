// Controles hechos aquí para Xbox y Switch: los de los modelos originales eran pocos polígonos,
// estaban mal cortados o llevaban logotipos.
import * as THREE from 'three';
import { icon } from './decals.js';

const facingZ = new THREE.Vector3(0, 0, 1);

const lathe = (profile, material) => {
  const geometry = new THREE.LatheGeometry(profile.map(([r, h]) => new THREE.Vector2(r, h)), 96);
  geometry.rotateX(Math.PI / 2);
  return new THREE.Mesh(geometry, material);
};

// Stick completo, con la altura medida sobre la carcasa en el eje z.
export function padStick({ id, glowing, rubber, black }) {
  const head = new THREE.Group();
  const ball = lathe([[0.5, -0.12], [0.49, 0.03], [0.43, 0.12], [0.33, 0.18], [0.2, 0.21]], black);
  const shaft = lathe([[0.25, 0.18], [0.2, 0.24], [0.19, 0.38], [0.25, 0.43]], black);
  const cap = lathe([[0.22, 0.41], [0.36, 0.44], [0.47, 0.49], [0.505, 0.56], [0.5, 0.63], [0.47, 0.675],
    [0.42, 0.69], [0.375, 0.675], [0.345, 0.645], [0.27, 0.62], [0.14, 0.605], [0.001, 0.6]], rubber);
  // Estrías del borde, donde se apoya el pulgar.
  const ridges = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.011, 0.055, 3, 8), rubber, 56);
  const at = new THREE.Object3D();
  for (let i = 0; i < ridges.count; i++) {
    const angle = (i / ridges.count) * Math.PI * 2;
    at.position.set(Math.cos(angle) * 0.425, Math.sin(angle) * 0.425, 0.69);
    at.rotation.set(0, 0, angle - Math.PI / 2);
    at.updateMatrix();
    ridges.setMatrixAt(i, at.matrix);
  }
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.355, 0.017, 12, 96), glowing);
  ring.position.z = 0.668;
  head.add(ball, shaft, cap, ridges, ring);
  head.traverse((o) => { o.userData.control = id; if (o.isMesh && o !== ring) o.userData.dim = true; });
  return head;
}

// Brazo de la cruceta apuntando hacia arriba; los cuatro juntos forman una cruz sin huecos.
export function dpadArm(length, half) {
  const gap = 0.008, round = 0.07;
  const shape = new THREE.Shape();
  shape.moveTo(0, gap);
  shape.lineTo(half, half + gap);
  shape.lineTo(half, length - round);
  shape.quadraticCurveTo(half, length, half - round, length);
  shape.lineTo(-half + round, length);
  shape.quadraticCurveTo(-half, length, -half, length - round);
  shape.lineTo(-half, half + gap);
  shape.closePath();
  return new THREE.ExtrudeGeometry(shape, {
    depth: 0.14, bevelEnabled: true, bevelThickness: 0.035, bevelSize: 0.03, bevelOffset: -0.03, bevelSegments: 5, curveSegments: 24,
  });
}

// Cruceta completa: centre es el punto de la carcasa, tilt la inclinación de la cara.
export function dpad({ centre, tilt, length, half, look }) {
  const geometry = dpadArm(length, half);
  const normal = facingZ.clone().applyQuaternion(tilt);
  return [["b12", 0], ["b13", Math.PI], ["b14", Math.PI / 2], ["b15", -Math.PI / 2]].map(([id, turn]) => {
    const material = new THREE.MeshPhysicalMaterial(look);
    const piece = new THREE.Group();
    piece.position.copy(centre).addScaledVector(normal, -0.02);
    piece.quaternion.copy(tilt).multiply(new THREE.Quaternion().setFromAxisAngle(facingZ, turn));
    piece.add(new THREE.Mesh(geometry, material));
    const labels = ["#c4cbda", "#ffffff"].map((tint, index) => {
      const mark = icon("arrow", tint, half * 0.9);
      mark.position.set(0, length * 0.68, 0.188);
      mark.visible = index === 0;
      piece.add(mark);
      return mark;
    });
    piece.traverse((o) => { o.userData.control = id; });
    return { id, piece, material, labels };
  });
}

// Botón abombado; round < 1 lo hace cuadrado con esquinas redondeadas.
export function button(radius, material, square = false) {
  if (square) {
    const r = radius, c = radius * 0.35, shape = new THREE.Shape();
    shape.moveTo(-r + c, -r);
    shape.lineTo(r - c, -r); shape.quadraticCurveTo(r, -r, r, -r + c);
    shape.lineTo(r, r - c); shape.quadraticCurveTo(r, r, r - c, r);
    shape.lineTo(-r + c, r); shape.quadraticCurveTo(-r, r, -r, r - c);
    shape.lineTo(-r, -r + c); shape.quadraticCurveTo(-r, -r, -r + c, -r);
    return new THREE.Mesh(new THREE.ExtrudeGeometry(shape, {
      depth: 0.13, bevelEnabled: true, bevelThickness: 0.035, bevelSize: 0.03, bevelOffset: -0.03, bevelSegments: 5, curveSegments: 16,
    }), material);
  }
  return lathe([[radius, -0.1], [radius, 0.09], [radius * 0.96, 0.135], [radius * 0.85, 0.162], [radius * 0.55, 0.178], [0.001, 0.185]], material);
}

// Resplandor de los botones pulsados: la pieza encendida se dibuja aparte, se difumina
// y se suma a la imagen. Así la luz nace de la propia pieza y se derrama sin bordes rectos.
import * as THREE from 'three';

const COLOR = new THREE.Color('#ff4200');
const LIGHTS = 6; // número fijo: cambiarlo obligaría a recompilar los materiales
const HIDDEN = [4, 5, 6, 7]; // L1 R1 L2 R2: quedan detrás, su luz se ve a través del borde

// Luz tenue que tiñe la carcasa alrededor, y nivel de cada botón.
export function addGlow(pad) {
  pad.root.updateWorldMatrix(true, true);
  const centres = new Map();
  for (const [id, control] of pad.controls) {
    const box = new THREE.Box3().setFromObject(control.group);
    const centre = pad.root.worldToLocal(box.getCenter(new THREE.Vector3()));
    centre.z += box.getSize(new THREE.Vector3()).z / 2 + 0.3;
    centres.set(id, centre);
  }
  const lights = Array.from({ length: LIGHTS }, () => {
    const light = new THREE.PointLight(COLOR, 0, 1.8, 2);
    pad.root.add(light);
    return light;
  });
  const levels = new Map();

  function update(value, dt) {
    for (const [id] of pad.controls) {
      const i = Number(id.slice(1));
      if (i === 17) continue;
      const target = Math.min(1, value(i) * 1.4);
      // Enciende al instante y se apaga con un pequeño resto, como un filamento.
      levels.set(id, Math.max(target, (levels.get(id) || 0) - dt * 4.5));
    }
    // Los de atrás no tiñen la carcasa: su luz la atravesaría.
    const lit = [...levels].filter(([id, v]) => v > 0.02 && !HIDDEN.includes(Number(id.slice(1))) && !pad.noLamp?.includes(Number(id.slice(1)))).sort((a, b) => b[1] - a[1]);
    const power = 0.8 * (pad.lamp ?? 1);
    lights.forEach((light, i) => {
      const [id, level] = lit[i] || [];
      light.intensity = level ? level * power : 0;
      if (id) light.position.copy(centres.get(id));
    });
  }
  return { update, levels };
}

const vertexShader = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

export function createBloom(renderer) {
  const size = new THREE.Vector2();
  const options = { type: THREE.HalfFloatType };
  const source = new THREE.WebGLRenderTarget(2, 2, options);
  // Dos radios de difuminado: uno ceñido al botón y otro amplio y suave.
  const levels = [2, 6].map((divisor) => ({
    divisor,
    a: new THREE.WebGLRenderTarget(2, 2, { ...options, depthBuffer: false }),
    b: new THREE.WebGLRenderTarget(2, 2, { ...options, depthBuffer: false }),
  }));
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  const blur = new THREE.ShaderMaterial({
    uniforms: { map: { value: null }, step: { value: new THREE.Vector2() } },
    vertexShader,
    fragmentShader: `
      uniform sampler2D map; uniform vec2 step; varying vec2 vUv;
      void main() {
        vec3 sum = texture2D(map, vUv).rgb * 0.16;
        for (int i = 1; i <= 7; i++) {
          float w = 0.16 * exp(-float(i * i) / 16.0);
          sum += (texture2D(map, vUv + step * float(i)).rgb + texture2D(map, vUv - step * float(i)).rgb) * w;
        }
        gl_FragColor = vec4(sum, 1.0);
      }`,
    depthTest: false, depthWrite: false,
  });
  const composite = new THREE.ShaderMaterial({
    uniforms: { near: { value: null }, far: { value: null }, strength: { value: 1 } },
    vertexShader,
    fragmentShader: `
      uniform sampler2D near; uniform sampler2D far; uniform float strength; varying vec2 vUv;
      void main() {
        vec3 light = texture2D(near, vUv).rgb * 0.12 + texture2D(far, vUv).rgb * 1.0;
        light *= strength;
        vec3 color = pow(1.0 - exp(-light * 1.3), vec3(1.0 / 2.2));
        gl_FragColor = vec4(color, max(color.r, max(color.g, color.b)));
      }`,
    transparent: true, depthTest: false, depthWrite: false,
    // Se suma al color que ya hay, también sobre el fondo transparente.
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcColorFactor,
    blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
  });
  const black = new THREE.MeshBasicMaterial({ color: '#000000', side: THREE.DoubleSide });
  const lamps = new Map(); // un material de luz por botón

  const pass = (material, target) => {
    quad.material = material;
    renderer.setRenderTarget(target);
    renderer.render(quad, camera);
  };

  const turn = new THREE.Quaternion();
  const normal = new THREE.Vector3();
  const up = new THREE.Vector3();

  return function bloom(scene, sceneCamera, pad, backdrop) {
    const active = pad.glow.levels;
    if (![...active.values()].some((v) => v > 0.02)) return;

    renderer.getDrawingBufferSize(size);
    source.setSize(size.x >> 1, size.y >> 1);

    // Primer paso: solo las piezas encendidas; el resto, en negro, las tapa.
    const restore = [];
    pad.root.traverse((o) => {
      if (o.isLineSegments) { restore.push([o, o.material, o.visible]); o.visible = false; return; }
      if (!o.isMesh) return;
      restore.push([o, o.material, o.visible, o.renderOrder]);
      const id = o.userData.control;
      const level = (id && active.get(id)) || 0;
      const symbol = o.material.userData?.symbol;
      if (level <= 0.02 || o.userData.dim) { o.material = black; return; }
      const key = `${id}|${!!symbol}`;
      if (!lamps.has(key)) lamps.set(key, new THREE.MeshBasicMaterial({ toneMapped: false, side: THREE.DoubleSide }));
      const lamp = lamps.get(key);
      lamp.color.copy(COLOR).multiplyScalar(level * (symbol ? 2 : 1));
      o.material = lamp;
    });
    const wasBackdrop = backdrop.visible;
    backdrop.visible = false;
    const shadows = renderer.shadowMap.enabled;
    renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(source);
    renderer.clear();
    renderer.render(scene, sceneCamera);

    // Solo de frente, L1 R1 L2 R2 dejan asomar su luz por el borde; al girar el mando
    // se apaga poco a poco para que no atraviese la carcasa.
    pad.root.getWorldQuaternion(turn);
    const facing = normal.set(0, 0, 1).applyQuaternion(turn).z;
    const tilt = up.set(1, 0, 0).applyQuaternion(turn).x;
    const leak = THREE.MathUtils.smoothstep(Math.min(facing, tilt), 0.82, 0.97);
    if (leak > 0.01 && pad.leak !== false) {
      const behind = [];
      pad.root.traverse((o) => {
        if (!o.isMesh) return;
        const id = o.userData.control;
        if (id && HIDDEN.includes(Number(id.slice(1))) && (active.get(id) || 0) > 0.02) behind.push(o);
        else if (o.visible) { o.visible = false; restore.push([o, null, true]); }
      });
      for (const o of behind) {
        o.material.depthTest = false;
        o.material.blending = THREE.AdditiveBlending;
        o.material.color.multiplyScalar(leak);
      }
      const clear = renderer.autoClear;
      renderer.autoClear = false;
      renderer.render(scene, sceneCamera);
      renderer.autoClear = clear;
      for (const o of behind) {
        o.material.depthTest = true;
        o.material.blending = THREE.NormalBlending;
      }
    }

    for (const [o, material, visible, order] of restore) {
      if (material) o.material = material; // null: solo había que devolver la visibilidad
      o.visible = visible;
      if (order !== undefined) o.renderOrder = order;
    }
    backdrop.visible = wasBackdrop;
    renderer.shadowMap.autoUpdate = shadows;

    // Difuminado en horizontal y vertical.
    let input = source.texture;
    for (const level of levels) {
      const w = Math.max(2, Math.floor(size.x / level.divisor)), h = Math.max(2, Math.floor(size.y / level.divisor));
      level.a.setSize(w, h);
      level.b.setSize(w, h);
      blur.uniforms.map.value = input;
      blur.uniforms.step.value.set(1.3 / w, 0);
      pass(blur, level.a);
      blur.uniforms.map.value = level.a.texture;
      blur.uniforms.step.value.set(0, 1.3 / h);
      pass(blur, level.b);
      input = level.b.texture;
    }

    composite.uniforms.strength.value = pad.glowStrength ?? 1;
    composite.uniforms.near.value = levels[0].b.texture;
    composite.uniforms.far.value = levels[1].b.texture;
    const autoClear = renderer.autoClear;
    renderer.autoClear = false;
    pass(composite, null);
    renderer.autoClear = autoClear;
  };
}

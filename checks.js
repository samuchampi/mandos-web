// Lógica de la revisión del mando (sin nada de pantalla, para poder probarla).

const REST_SECONDS = 3;
const MAX_WAIT = 10;      // un stick que no para de temblar no puede bloquear la partida
const BROKEN = 0.5;       // descentrado a partir del cual el stick ya no se puede compensar

const createRest = () => ({ time: 0, total: 0, ref: null, max: [0, 0], noise: [0, 0], center: [[0, 0], [0, 0]], done: false });
export const restartRest = (checks) => { checks.rest = createRest(); };
export const isBroken = (checks, i) => Math.hypot(...checks.rest.center[i]) > BROKEN;

// Dirección de un stick descontando dónde se queda en reposo.
export function readStick(checks, i, x, y) {
  if (isBroken(checks, i)) return [0, 0];
  const [dx, dy] = [x, y].map((v, a) => {
    const c = checks.rest.center[i][a];
    const d = v - c;
    return Math.max(-1, Math.min(1, d / (d > 0 ? 1 - c : 1 + c)));
  });
  const dead = Math.min(0.3, 0.07 + checks.rest.noise[i]);
  const m = Math.hypot(dx, dy);
  if (m <= dead) return [0, 0];
  const scale = Math.min(1, (m - dead) / (1 - dead)) / m;
  return [dx * scale, dy * scale];
}

export function createChecks() {
  return {
    rest: createRest(),
    buttons: new Set(),
    sectors: [new Set(), new Set()],
    triggers: [0, 0],
    gyro: false,
  };
}

export function driftVerdict(max) {
  if (max < 0.08) return 'bien';
  return max < 0.15 ? 'drift leve' : 'drift';
}

export function updateChecks(checks, state, gyro, dt) {
  const sticks = [0, 2].map((a) => [state.axes[a] || 0, state.axes[a + 1] || 0]);
  const rest = checks.rest;
  if (!rest.done) {
    rest.total += dt;
    // Lo que importa es que no se mueva, no que esté en el centro: con drift nunca lo está.
    const moved = !rest.ref || sticks.some(([x, y], i) => Math.hypot(x - rest.ref[i][0], y - rest.ref[i][1]) > 0.2);
    const touched = state.buttons.some((button) => button.pressed);
    if (touched || (moved && rest.total < MAX_WAIT)) {
      rest.ref = sticks;
      rest.time = 0;
      rest.max = [0, 0];
      rest.noise = [0, 0];
      return checks;
    }
    rest.time += dt;
    sticks.forEach(([x, y], i) => {
      rest.max[i] = Math.max(rest.max[i], Math.hypot(x, y));
      rest.noise[i] = Math.max(rest.noise[i], Math.hypot(x - rest.ref[i][0], y - rest.ref[i][1]));
    });
    if (rest.time >= REST_SECONDS || rest.total >= MAX_WAIT) {
      rest.center = rest.ref;
      rest.done = true;
    }
    return checks;
  }
  state.buttons.forEach((b, i) => { if (b.pressed) checks.buttons.add(i); });
  sticks.forEach(([x, y], i) => {
    if (Math.hypot(x, y) > 0.9) checks.sectors[i].add((Math.round(Math.atan2(y, x) / (Math.PI / 4)) + 8) % 8);
  });
  [6, 7].forEach((b, i) => { checks.triggers[i] = Math.max(checks.triggers[i], state.buttons[b]?.value || 0); });
  if (gyro && Math.hypot(...gyro) > 1500) checks.gyro = true;
  return checks;
}

export const restLeft = (checks) => Math.max(0, REST_SECONDS - checks.rest.time);

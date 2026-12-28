// Lógica de la revisión del mando (sin nada de pantalla, para poder probarla).

const REST_SECONDS = 3;

export function createChecks() {
  return {
    rest: { time: 0, max: [0, 0], done: false },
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
    const magnitudes = sticks.map(([x, y]) => Math.hypot(x, y));
    // Un empujón grande no es drift: alguien está tocando, así que se empieza de nuevo.
    if (magnitudes.some((m) => m > 0.4) || state.buttons.some((b) => b.pressed)) {
      rest.time = 0;
      rest.max = [0, 0];
    } else {
      rest.time += dt;
      rest.max = rest.max.map((m, i) => Math.max(m, magnitudes[i]));
      rest.done = rest.time >= REST_SECONDS;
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

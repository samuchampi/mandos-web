// Lógica pura: estado del mando + perfil -> teclas y ratón.

export const key = (code) => ({ type: 'key', code });
export const click = (button) => ({ type: 'mouse', button });
export const wheel = (dir) => ({ type: 'wheel', dir });
// Perfil enlazado al programa que está delante; null si no hay ninguno (se usa el elegido a mano).
export const profileFor = (apps, profiles, exe) => (apps[exe] && profiles[apps[exe]] ? apps[exe] : null);

export const NONE = { type: 'none' };

const stick = (mode, extra = {}) => ({ mode, deadzone: 0.12, speed: 900, curve: 1.6, ...extra });

export const PRESETS = {
  'Escritorio': {
    buttons: {
      0: click('left'), 1: click('right'), 2: key('Enter'), 3: key('Escape'),
      4: key('AltLeft'), 5: key('Tab'), 6: click('right'), 7: click('left'), 8: key('MetaLeft'), 9: key('Enter'), 10: click('middle'),
      12: key('ArrowUp'), 13: key('ArrowDown'), 14: key('ArrowLeft'), 15: key('ArrowRight'),
    },
    left: stick('mouse'), right: stick('scroll'), trigger: 0.35,
  },
  'Shooter': {
    buttons: {
      0: key('Space'), 1: key('ControlLeft'), 2: key('KeyR'), 3: key('KeyF'),
      4: key('KeyQ'), 5: key('KeyE'), 6: click('right'), 7: click('left'),
      8: key('Tab'), 9: key('Escape'), 10: key('ShiftLeft'), 11: key('KeyV'),
      12: key('Digit1'), 13: key('Digit2'), 14: key('Digit3'), 15: key('Digit4'),
    },
    left: stick('wasd', { deadzone: 0.3 }), right: stick('mouse', { speed: 1400 }), trigger: 0.35,
  },
  'Plataformas': {
    buttons: {
      0: key('KeyZ'), 1: key('KeyX'), 2: key('KeyC'), 3: key('KeyV'),
      4: key('KeyA'), 5: key('KeyS'), 8: key('Escape'), 9: key('Enter'),
      12: key('ArrowUp'), 13: key('ArrowDown'), 14: key('ArrowLeft'), 15: key('ArrowRight'),
    },
    left: stick('arrows', { deadzone: 0.35 }), right: stick('none'), trigger: 0.35,
  },
};

const DIRS = {
  wasd: ['KeyW', 'KeyS', 'KeyA', 'KeyD'],
  arrows: ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'],
};

// Zona muerta radial con curva de respuesta.
export function shape(x, y, deadzone, curve = 1) {
  const mag = Math.hypot(x, y);
  if (mag <= deadzone) return [0, 0];
  const out = Math.pow(Math.min(1, (mag - deadzone) / (1 - deadzone)), curve);
  return [(x / mag) * out, (y / mag) * out];
}

export function createMapper() {
  let restX = 0, restY = 0, restWheel = 0;

  return function map(pad, profile, dt) {
    const keys = new Set();
    const mouse = new Set();
    let mx = 0, my = 0, scroll = 0;

    pad.buttons.forEach((b, i) => {
      const action = profile.buttons[i];
      if (!action || action.type === 'none') return;
      const down = i === 6 || i === 7 ? b.value > profile.trigger : b.pressed;
      if (!down) return;
      if (action.type === 'key') keys.add(action.code);
      else if (action.type === 'mouse') mouse.add(action.button);
      else if (action.type === 'wheel') scroll += action.dir * 900 * dt;
    });

    [['left', 0], ['right', 2]].forEach(([side, a]) => {
      const cfg = profile[side];
      const [x, y] = shape(pad.axes[a] || 0, pad.axes[a + 1] || 0, cfg.deadzone,
        cfg.mode === 'mouse' || cfg.mode === 'scroll' ? cfg.curve : 1);
      if (cfg.mode === 'mouse') { mx += x * cfg.speed * dt; my += y * cfg.speed * dt; }
      else if (cfg.mode === 'scroll') scroll += -y * cfg.speed * dt;
      else if (DIRS[cfg.mode]) {
        const [up, down, left, right] = DIRS[cfg.mode];
        if (y < -0.2) keys.add(up);
        if (y > 0.2) keys.add(down);
        if (x < -0.2) keys.add(left);
        if (x > 0.2) keys.add(right);
      }
    });

    // Se acumulan las fracciones para que los movimientos lentos no se pierdan.
    restX += mx; restY += my; restWheel += scroll;
    const dx = Math.trunc(restX), dy = Math.trunc(restY), w = Math.trunc(restWheel);
    restX -= dx; restY -= dy; restWheel -= w;
    return { keys: [...keys], mouse: [...mouse], dx, dy, wheel: w };
  };
}

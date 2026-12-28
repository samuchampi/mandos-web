import { createScene, LAYOUTS } from './model.js';
import { loadModel, hasParts } from './asset.js';
import { createGame } from './game.js';
import { PRESETS, createMapper, key, click, wheel, shape, profileFor, NONE } from './mapping.js';
import { createSonyPad, triggerEffect } from './hid.js';

const $ = (s) => document.querySelector(s);
const pc = window.pc; // solo existe dentro de la app de escritorio

// ---------- perfiles ----------
const STORE = 'mandos.v1';
const fresh = () => ({ current: 'Escritorio', model: 'auto', profiles: structuredClone(PRESETS), apps: {} });
let data = fresh();
try { data = { ...data, ...JSON.parse(localStorage.getItem(STORE) || '{}') }; } catch { /* datos corruptos: se usan los de fábrica */ }
const save = () => localStorage.setItem(STORE, JSON.stringify(data));
// Un programa enlazado impone su perfil mientras está delante.
let auto = null;
const activeName = () => auto || data.current;
const profile = () => data.profiles[activeName()] || data.profiles[Object.keys(data.profiles)[0]];

// ---------- estado ----------
const idle = () => ({ buttons: Array.from({ length: 18 }, () => ({ pressed: false, value: 0 })), axes: [0, 0, 0, 0] });
let kind = 'ps';
let padIndex = null;
let demo = false;
let touches = [];
let editing = null;
let capturing = false;
const map = createMapper();
await loadModel(data.model === 'auto' ? 'ps' : data.model);
// El grande se queda quieto para ver las pulsaciones; el pequeño sigue al giroscopio.
const scene = createScene($('#view'), { onPick: openEditor, still: true });
const mini = createScene($('#mini'));

function detectKind(id) {
  if (/054c|dualsense|dualshock|playstation|wireless controller/i.test(id)) return 'ps';
  if (/057e|pro controller|switch/i.test(id)) return 'switch';
  return 'xbox';
}

const currentPad = () => {
  const pads = [...navigator.getGamepads()].filter(Boolean);
  return pads.find((p) => p.index === padIndex) || pads[0] || null;
};

// Los mandos de PlayStation se leen por HID; el resto, con la API Gamepad.
const sony = createSonyPad((s) => {
  if (s.gyro) mini.addMotion(s);
  touches = s.touches;
});
const readPad = () => sony.read()?.state || currentPad();

function demoState() {
  const t = performance.now() / 1000;
  const s = idle();
  s.axes = [Math.cos(t * 1.7) * 0.9, Math.sin(t * 1.7) * 0.9, Math.sin(t * 1.1) * 0.7, Math.cos(t * 2.3) * 0.5];
  const order = [0, 1, 3, 2, 12, 15, 13, 14, 4, 5, 8, 9];
  const i = order[Math.floor(t * 2.5) % order.length];
  s.buttons[i] = { pressed: true, value: 1 };
  for (const [b, phase] of [[6, 0], [7, 3]]) {
    const v = Math.max(0, Math.sin(t * 1.3 + phase));
    s.buttons[b] = { pressed: v > 0.5, value: v };
  }
  return s;
}

// ---------- interfaz ----------
const names = () => LAYOUTS[kind].names;

function describe(action) {
  if (!action || action.type === 'none') return '—';
  if (action.type === 'mouse') return { left: 'Clic izquierdo', right: 'Clic derecho', middle: 'Clic central' }[action.button];
  if (action.type === 'wheel') return action.dir > 0 ? 'Rueda arriba' : 'Rueda abajo';
  const nice = { Space: 'Espacio', ControlLeft: 'Ctrl', ShiftLeft: 'Mayús', AltLeft: 'Alt', MetaLeft: 'Windows', Escape: 'Esc', ArrowUp: 'Flecha ↑', ArrowDown: 'Flecha ↓', ArrowLeft: 'Flecha ←', ArrowRight: 'Flecha →', Enter: 'Intro' };
  return nice[action.code] || action.code.replace(/^(Key|Digit)/, '');
}

function renderList() {
  $('#list').replaceChildren(...names().map((name, i) => {
    const b = document.createElement('button');
    b.dataset.i = i;
    const left = document.createElement('span');
    const right = document.createElement('span');
    left.textContent = name;
    right.textContent = describe(profile().buttons[i]);
    b.append(left, right);
    b.onclick = () => openEditor(`b${i}`);
    return b;
  }));
  $('#nameLT').textContent = names()[6];
  $('#nameRT').textContent = names()[7];
}

function renderProfiles() {
  $('#profile').replaceChildren(...Object.keys(data.profiles).map((n) => new Option(n, n, false, n === activeName())));
  $('#delete').disabled = Object.keys(data.profiles).length < 2;
  renderApps();
}

// ---------- perfiles automáticos ----------
const recent = []; // programas vistos delante desde que se abrió la app
function renderApps() {
  const linked = Object.keys(data.apps).find((exe) => data.apps[exe] === activeName()) || '';
  const list = [...new Set([linked, ...recent, ...Object.keys(data.apps)])].filter(Boolean);
  $('#appLink').replaceChildren(new Option('Ningún programa', ''), ...list.map((exe) => new Option(exe, exe, false, exe === linked)));
  $('#appLink').disabled = !pc;
  $('#appNote').textContent = auto
    ? `«${auto}» activado automáticamente.`
    : list.length ? 'El perfil se activará solo cuando ese programa esté delante.' : 'Abre el juego o programa y vuelve aquí para elegirlo.';
}
$('#appLink').onchange = (e) => {
  const name = activeName();
  for (const [exe, linked] of Object.entries(data.apps)) if (linked === name) delete data.apps[exe];
  if (e.target.value) data.apps[e.target.value] = name;
  save();
  renderApps();
};
pc?.onApp((exe) => {
  if (!recent.includes(exe)) recent.unshift(exe);
  recent.length = Math.min(recent.length, 12);
  const next = profileFor(data.apps, data.profiles, exe);
  if (next !== auto) {
    const before = activeName();
    auto = next;
    if (activeName() !== before) {
      pc.releaseAll();
      $('#editor').close();
      renderList();
      renderSticks();
      rumble(0.25, 120); // aviso en el propio mando
    }
  }
  renderProfiles();
});

function renderSticks() {
  const modes = { mouse: 'Mover el ratón', wasd: 'Teclas WASD', arrows: 'Flechas', scroll: 'Desplazar (rueda)', none: 'Nada' };
  $('#stickcfg').replaceChildren(...[['left', 'Stick izquierdo'], ['right', 'Stick derecho']].map(([side, title]) => {
    const cfg = profile()[side];
    const box = document.createElement('fieldset');
    box.innerHTML = `<legend>${title}</legend>
      <label>Función <select>${Object.entries(modes).map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}</select></label>
      <label>Zona muerta <output></output><input type="range" data-k="deadzone" min="0" max="0.5" step="0.01"></label>
      <label>Velocidad <output></output><input type="range" data-k="speed" min="200" max="3000" step="50"></label>
      <label>Curva de precisión <output></output><input type="range" data-k="curve" min="1" max="3" step="0.1"></label>`;
    const select = box.querySelector('select');
    select.value = cfg.mode;
    select.onchange = () => { cfg.mode = select.value; save(); };
    box.querySelectorAll('input').forEach((input) => bindRange(input, cfg, input.dataset.k));
    return box;
  }));
  bindRange($('#trigger'), profile(), 'trigger');
}

function bindRange(input, obj, k) {
  const out = input.parentElement.querySelector('output');
  input.value = obj[k];
  out.textContent = obj[k];
  input.oninput = () => { obj[k] = Number(input.value); out.textContent = input.value; save(); };
}

const renderAll = () => { renderProfiles(); renderList(); renderSticks(); };

const CREDITS = { ps: 'kawan52xd', xbox: 'CREATRBOI', switch: 'lucasmunillaclavero' };

function setKind(next) {
  kind = next;
  const show = () => {
    if (kind !== next) return; // se ha cambiado de mando mientras se descargaba
    scene.setKind(next);
    mini.setKind(next);
  };
  if (hasParts(next)) show();
  else loadModel(next).then(show);
  $('#credit').textContent = `Modelo 3D: ${CREDITS[kind]} (Sketchfab), CC BY 4.0, adaptado`;
  renderList();
}

// ---------- editor de asignaciones ----------
function openEditor(id) {
  editing = Number(id.slice(1));
  if (!names()[editing]) return;
  scene.select(id);
  $('#editor h2').textContent = `${names()[editing]} · ${describe(profile().buttons[editing])}`;
  $('[data-act=capture]').textContent = 'Asignar una tecla…';
  capturing = false;
  $('#editor').showModal();
}

function assign(action) {
  profile().buttons[editing] = action;
  save();
  renderList();
  $('#editor').close();
}

$('#editor').addEventListener('close', () => { capturing = false; scene.select(null); });
$('#editor').addEventListener('click', (e) => {
  const act = e.target.dataset?.act;
  if (!act) return;
  const [type, arg] = act.split(':');
  if (type === 'capture') { capturing = true; e.target.textContent = 'Pulsa una tecla del teclado…'; }
  else if (type === 'mouse') assign(click(arg));
  else if (type === 'wheel') assign(wheel(Number(arg)));
  else if (type === 'key') assign(key(arg));
  else if (type === 'none') assign(NONE);
  else $('#editor').close();
});
window.addEventListener('keydown', (e) => {
  if (!capturing) return;
  e.preventDefault();
  if (e.code) assign(key(e.code));
}, true);

// ---------- controles generales ----------
document.querySelectorAll('nav button').forEach((b) => {
  b.onclick = () => document.querySelectorAll('nav button').forEach((o) => {
    o.classList.toggle('on', o === b);
    $(`#tab-${o.dataset.tab}`).hidden = o !== b;
  });
});
$('#profile').onchange = (e) => { auto = null; data.current = e.target.value; save(); pc?.releaseAll(); renderAll(); };
$('#new').onclick = () => {
  let n = 1;
  while (data.profiles[`Perfil ${n}`]) n++;
  data.profiles[`Perfil ${n}`] = structuredClone(profile());
  data.current = `Perfil ${n}`;
  auto = null;
  save();
  renderAll();
};
$('#delete').onclick = () => {
  const name = activeName();
  if (!confirm(`¿Borrar el perfil «${name}»?`)) return;
  delete data.profiles[name];
  for (const [exe, linked] of Object.entries(data.apps)) if (linked === name) delete data.apps[exe];
  auto = null;
  if (!data.profiles[data.current]) data.current = Object.keys(data.profiles)[0];
  save();
  renderAll();
};
$('#model').value = data.model;
$('#model').onchange = (e) => {
  data.model = e.target.value;
  save();
  const pad = currentPad();
  if (data.model === 'auto' && sony.read()) return setKind('ps');
  setKind(data.model === 'auto' ? (pad ? detectKind(pad.id) : 'ps') : data.model);
};
$('#demo').onclick = () => { demo = !demo; $('#demo').classList.toggle('on', demo); };
$('#recenter').onclick = () => { scene.recenter(); mini.recenter(); };

const active = $('#active');
if (!pc) { active.disabled = true; active.closest('label').title = 'Solo disponible en la app de escritorio'; }
active.onchange = () => { if (!active.checked) pc?.releaseAll(); };
pc?.onToggle(() => { active.checked = !active.checked; rumble(active.checked ? 0.8 : 0.3); });

function rumble(strength, ms = 350) {
  if (sony.read()) return sony.rumble(strength, ms);
  currentPad()?.vibrationActuator?.playEffect('dual-rumble', {
    duration: ms, weakMagnitude: strength, strongMagnitude: strength,
  }).catch(() => {});
}
document.querySelectorAll('[data-rumble]').forEach((b) => { b.onclick = () => rumble(b.dataset.rumble === 'strong' ? 1 : 0.25); });

let shown = '';
function connected() {
  const hid = sony.read();
  const pad = hid ? null : currentPad();
  const name = hid ? sony.name : pad ? pad.id.replace(/\s*\(.*\)/, '') : '';
  if (name === shown) return;
  shown = name;
  const status = $('#status');
  status.classList.toggle('ok', !!name);
  status.querySelector('span').textContent = name || 'Sin mando';
  $('#hint').hidden = !!name;
  if (!name) { touches = []; pc?.releaseAll(); return; }
  if (pad) padIndex = pad.index;
  demo = false;
  $('#demo').classList.remove('on');
  if (data.model === 'auto') setKind(hid ? 'ps' : detectKind(pad.id));
}
window.addEventListener('gamepadconnected', (e) => { padIndex = e.gamepad.index; connected(); });
window.addEventListener('gamepaddisconnected', () => { padIndex = null; pc?.releaseAll(); connected(); });
setInterval(connected, 250);

// ---------- gatillos adaptativos ----------
let effect = 'off';
function applyTriggers() {
  const side = $('#side').value;
  const chosen = triggerEffect(effect, Number($('#force').value));
  const off = triggerEffect('off');
  $('#force').parentElement.querySelector('output').textContent = $('#force').value;
  sony.setTriggers(side === 'right' ? off : chosen, side === 'left' ? off : chosen);
}
document.querySelectorAll('[data-effect]').forEach((b) => {
  b.onclick = () => {
    effect = b.dataset.effect;
    document.querySelectorAll('[data-effect]').forEach((o) => o.classList.toggle('on', o === b));
    applyTriggers();
  };
});
$('#side').onchange = applyTriggers;
$('#force').oninput = applyTriggers;
$('#force').parentElement.querySelector('output').textContent = $('#force').value;
// El mando recuerda el efecto, así que se quita al cerrar.
window.addEventListener('beforeunload', () => sony.setTriggers(triggerEffect('off'), triggerEffect('off')));
setInterval(() => {
  const ready = sony.adaptive && !!sony.read();
  $('#adaptive').disabled = !ready;
  $('#adaptiveNote').textContent = ready
    ? 'Elige un efecto y aprieta los gatillos. Un juego puede sustituirlo por el suyo.'
    : 'Necesita un DualSense conectado.';
}, 500);

// ---------- luz del mando ----------
const SWATCHES = ['#1668ff', '#ff1f3d', '#19e06a', '#a23bff', '#ff7a00', '#ffffff', '#000000'];
const rgb = (hex) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));
let shownLight = '';
function showLight(hex) {
  if (hex === shownLight) return;
  shownLight = hex;
  sony.setLight(rgb(hex));
  scene.setLight(hex);
  mini.setLight(hex);
}
function chooseLight(hex) {
  data.light = hex;
  save();
  $('#light').value = hex;
  for (const b of $('#swatches').children) b.classList.toggle('on', b.dataset.color === hex);
  showLight(hex);
}
$('#swatches').append(...SWATCHES.map((color) => {
  const b = document.createElement('button');
  b.dataset.color = color;
  b.style.background = color;
  b.title = color === '#000000' ? 'Apagada' : color;
  b.onclick = () => chooseLight(color);
  return b;
}));
$('#light').oninput = (e) => chooseLight(e.target.value);
chooseLight(data.light || SWATCHES[0]);

// ---------- juego de prueba ----------
const game = createGame({
  root: $('#game'),
  getState: () => (demo ? demoState() : readPad() || idle()),
  getGyro: () => sony.read()?.gyro || null,
  getNames: names,
  setTriggers: (l, r) => sony.setTriggers(l, r),
  rumble,
  // Vuelve al efecto elegido en Pruebas y a tu color.
  onClose: () => { applyTriggers(); showLight(data.light || SWATCHES[0]); },
  // Durante la partida la luz indica la vida: verde, ámbar o rojo.
  onHealth: (hp) => showLight(hp === null ? data.light || SWATCHES[0] : hp > 0.6 ? '#19e06a' : hp > 0.3 ? '#ffaa00' : '#ff1f3d'),
});
$('#play').onclick = () => { $('#play').blur(); pc?.releaseAll(); game.start(); };

// ---------- bucles ----------
// La entrada va en un temporizador (sigue funcionando con la ventana detrás); el dibujo, en rAF.
let state = idle();
let last = performance.now();
let busy = false;
setInterval(() => {
  const now = performance.now();
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;
  const pad = readPad();
  state = demo ? demoState() : pad || idle();
  if (!pc) return;
  // Durante el juego no se envía nada al PC.
  if (game.running) { if (busy) pc.releaseAll(); busy = false; return; }
  // En modo demo nunca se envían teclas.
  if (active.checked && pad && !demo) {
    const frame = map(pad, profile(), dt);
    const doing = frame.keys.length || frame.mouse.length || frame.dx || frame.dy || frame.wheel;
    if (doing || busy) pc.sendFrame(frame);
    busy = !!doing;
  } else if (busy) {
    pc.releaseAll();
    busy = false;
  }
}, 8);

function plot(canvas, x, y, deadzone, caption) {
  const g = canvas.getContext('2d');
  const c = canvas.width / 2, r = c - 10;
  g.clearRect(0, 0, canvas.width, canvas.height);
  const circle = (radius, stroke, fill) => {
    g.beginPath(); g.arc(c, c, radius, 0, Math.PI * 2);
    if (fill) { g.fillStyle = fill; g.fill(); }
    g.strokeStyle = stroke; g.stroke();
  };
  circle(r, '#2b3145');
  circle(r * deadzone, '#3a4260', '#1a2030');
  g.beginPath(); g.moveTo(c, c); g.lineTo(c + x * r, c + y * r); g.strokeStyle = '#5b8cff'; g.stroke();
  circle(0, 'transparent');
  g.beginPath(); g.arc(c + x * r, c + y * r, 6, 0, Math.PI * 2); g.fillStyle = '#5b8cff'; g.fill();
  const [sx, sy] = shape(x, y, deadzone);
  caption.textContent = `${x.toFixed(2)}, ${y.toFixed(2)}${sx || sy ? '' : ' · en reposo'}`;
}

// Si el ordenador no llega a unos 35 fotogramas por segundo, se baja la calidad por pasos.
let drawnAt = 0, slow = 0, count = 0;
function measure(now, drawn) {
  const gap = now - drawnAt;
  drawnAt = drawn ? now : 0;
  if (!drawn || gap > 250) return; // parado o en segundo plano: no cuenta
  slow += gap;
  if (++count < 40) return;
  if (slow / count > 28) { scene.lowerQuality(); mini.lowerQuality(); }
  slow = count = 0;
}

function draw(now) {
  if (game.running) return requestAnimationFrame(draw);
  const big = scene.render(state, demo ? [] : touches);
  const small = mini.render(state, demo ? [] : touches);
  measure(now, big || small);
  for (const chip of document.querySelectorAll('#shoulders div')) {
    const i = Number(chip.dataset.i);
    const v = state.buttons[i]?.value || 0;
    chip.classList.toggle('on', v > 0.05);
    chip.style.setProperty('--v', `${Math.round(v * 100)}%`);
    if (chip.textContent !== names()[i]) chip.textContent = names()[i];
  }
  for (const row of $('#list').children) row.classList.toggle('live', (state.buttons[row.dataset.i]?.value || 0) > 0.2);
  if (!$('#tab-test').hidden) {
    plot($('#plotL'), state.axes[0] || 0, state.axes[1] || 0, profile().left.deadzone, $('#readL'));
    plot($('#plotR'), state.axes[2] || 0, state.axes[3] || 0, profile().right.deadzone, $('#readR'));
    for (const [side, i] of [['LT', 6], ['RT', 7]]) {
      const v = state.buttons[i]?.value || 0;
      $(`#bar${side}`).style.width = `${v * 100}%`;
      $(`#val${side}`).textContent = `${Math.round(v * 100)}%`;
    }
  }
  requestAnimationFrame(draw);
}

setKind(data.model === 'auto' ? 'ps' : data.model);
renderAll();
connected();
requestAnimationFrame(draw);

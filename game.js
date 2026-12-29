// Juego de prueba: dibujo, sonido y mando. Las reglas están en arena.js.
import { createChecks, updateChecks, driftVerdict, restLeft, restartRest, readStick, isBroken } from './checks.js';
import { triggerEffect } from './hid.js';
import { drawEnemy } from './enemies.js';
import {
  createArena, step, updateRecords, chooseUpgrade, magOf, multiplier, levelOf, xpNeeded, auraRadius, bladePositions,
  WEAPONS, UPGRADES, RELOAD_RADIUS, PLAYER_RADIUS, DASH_COOLDOWN,
} from './arena.js';

const STORE = 'mandos.records';
const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

// Sonidos sintetizados, sin archivos.
function createSound() {
  let audio = null;
  let muted = false;
  function tone(frequency, duration, type = 'square', volume = 0.05, slide = 0.5) {
    if (muted) return;
    audio ||= new AudioContext();
    const t = audio.currentTime;
    const osc = audio.createOscillator(), gain = audio.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(frequency, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(30, frequency * slide), t + duration);
    gain.gain.setValueAtTime(volume, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + duration);
    osc.connect(gain).connect(audio.destination);
    osc.start(t);
    osc.stop(t + duration);
  }
  return { tone, toggle: () => { muted = !muted; return muted; }, get muted() { return muted; } };
}

export function createGame({ root, getState, getGyro, getNames, setTriggers, rumble, onClose, onHealth = () => {} }) {
  const canvas = root.querySelector('canvas');
  const side = root.querySelector('aside');
  const list = root.querySelector('#checks');
  const g = canvas.getContext('2d');
  const sound = createSound();
  let running = false, frame = 0, last = 0;
  let arena = null, checks = createChecks(); // la revisión se conserva entre partidas
  let records = { score: 0, time: 0 }, result = null;
  let particles = [], texts = [], trail = [], rings = [], zaps = [], blasts = [];
  let previous = [], previousR2 = 0, paused = false, optionsHeld = 0, shake = 0, hurt = 0, banner = null;
  let overFor = 0, listTimer = 0, triggerKey = '';
  let pick = 1, offerFor = 0;

  try { records = { ...records, ...JSON.parse(localStorage.getItem(STORE) || '{}') }; } catch { /* sin récords */ }

  // ---------- tamaño y nitidez ----------
  function fit() {
    const ratio = Math.min(window.devicePixelRatio || 1, 2) * 1.25; // algo de sobremuestreo
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) {
      canvas.width = Math.round(w * ratio);
      canvas.height = Math.round(h * ratio);
    }
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
    if (arena) { arena.width = w; arena.height = h; }
    return [w, h];
  }

  function reset() {
    const [w, h] = fit();
    arena = createArena(w, h);
    particles = []; texts = []; trail = []; rings = []; zaps = []; blasts = [];
    previous = []; previousR2 = 0; paused = false; optionsHeld = 0; shake = 0; hurt = 0; overFor = 0;
    result = null; banner = { text: 'Oleada 1', life: 2 }; triggerKey = '';
  }

  // El gatillo refleja el arma: sin balas o recargando se queda suelto.
  function arm() {
    const playing = running && checks.rest.done && !paused && !arena.over && !arena.offer;
    const reloading = arena.reload?.weapon === arena.weapon && arena.reload.progress !== null;
    const empty = arena.ammo[arena.weapon] === 0 || reloading;
    const key = playing ? `${arena.weapon}-${empty}` : 'off';
    if (key === triggerKey) return;
    triggerKey = key;
    const off = triggerEffect('off');
    if (!playing) setTriggers(off, off);
    else setTriggers(triggerEffect('resistance', 4), empty ? off : triggerEffect(...WEAPONS[arena.weapon].effect));
  }

  function burst(x, y, color, count, speed) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2, v = speed * (0.3 + Math.random() * 0.7);
      particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.3 + Math.random() * 0.4, color });
    }
  }

  function react(events) {
    for (const e of events) {
      if (e.type === 'fire') {
        rumble(e.strength, 70);
        sound.tone([420, 240, 300][e.weapon], e.weapon === 2 ? 0.2 : 0.07, e.weapon === 2 ? 'triangle' : 'square', 0.04, 0.3);
      }
      if (e.type === 'empty') sound.tone(120, 0.05, 'square', 0.05, 1);
      if (e.type === 'hit') texts.push({ x: e.x + Math.random() * 14 - 7, y: e.y - 16, text: e.damage, life: 0.6, color: '#fff' });
      if (e.type === 'kill') { burst(e.x, e.y, e.color, 18, 260); sound.tone(180, 0.15, 'sawtooth', 0.04, 0.25); }
      if (e.type === 'hurt') { hurt = 0.4; shake = 10; rumble(1, 250); sound.tone(90, 0.25, 'sawtooth', 0.09, 0.4); }
      if (e.type === 'dash') { rumble(0.3, 80); sound.tone(300, 0.18, 'sine', 0.07, 3); }
      if (e.type === 'bomb') { rings.push({ x: e.x, y: e.y, life: 0.5 }); shake = 16; rumble(1, 400); sound.tone(120, 0.5, 'sawtooth', 0.1, 0.2); }
      if (e.type === 'reloadStart') sound.tone(520, 0.08, 'triangle', 0.06, 1);
      if (e.type === 'reloadDone') { rumble(0.6, 120); sound.tone(520, 0.15, 'triangle', 0.08, 2); }
      if (e.type === 'heal' || e.type === 'pickup') sound.tone(660, 0.2, 'sine', 0.08, 1.6);
      if (e.type === 'wave') { banner = { text: `Oleada ${e.wave}`, life: 2 }; sound.tone(330, 0.3, 'triangle', 0.07, 1.5); }
      if (e.type === 'zap') { zaps.push({ from: e.from, to: e.to, life: 0.16 }); sound.tone(900, 0.06, 'sawtooth', 0.02, 0.3); }
      if (e.type === 'explode') { blasts.push({ x: e.x, y: e.y, life: 0.3 }); burst(e.x, e.y, '#ffb03a', 12, 220); shake = Math.max(shake, 5); sound.tone(110, 0.2, 'sawtooth', 0.05, 0.3); }
      if (e.type === 'rocket') sound.tone(240, 0.15, 'triangle', 0.03, 2.5);
      if (e.type === 'gem') sound.tone(880, 0.05, 'sine', 0.025, 1.4);
      if (e.type === 'levelUp') { rumble(0.6, 200); sound.tone(440, 0.4, 'triangle', 0.1, 2.2); }
      if (e.type === 'boss') { banner = { text: '¡JEFE!', life: 2.5 }; shake = 14; sound.tone(70, 0.9, 'sawtooth', 0.12, 0.6); }
      if (e.type === 'over') {
        result = updateRecords(records, arena);
        records = result.best;
        localStorage.setItem(STORE, JSON.stringify(records));
        rumble(1, 600);
        sound.tone(220, 0.8, 'sawtooth', 0.09, 0.2);
      }
    }
  }

  function play(state, pressed, dt) {
    const stick = (i) => readStick(checks, i, state.axes[i * 2] || 0, state.axes[i * 2 + 1] || 0);
    const held = (i) => !!state.buttons[i]?.pressed;
    // Con un stick inservible se juega igual: cruceta para moverse y puntería automática.
    const cross = () => {
      const x = held(15) - held(14), y = held(13) - held(12);
      const m = Math.hypot(x, y) || 1;
      return [x / m, y / m];
    };
    const r2 = state.buttons[7]?.value || 0;
    step(arena, {
      move: isBroken(checks, 0) ? cross() : stick(0), aim: stick(1), l2: state.buttons[6]?.value || 0, r2, previousR2, pressed,
      held: (i) => (i === 11 && isBroken(checks, 1)) || held(i),
    }, dt);
    react(arena.events);
    if (arena.dash.time > 0) trail.push({ x: arena.player.x, y: arena.player.y, life: 0.25 });
  }

  function animate(dt) {
    const alive = (list_) => list_.filter((p) => (p.life -= dt) > 0);
    particles = alive(particles); texts = alive(texts); trail = alive(trail); rings = alive(rings);
    zaps = alive(zaps); blasts = alive(blasts);
    particles.forEach((p) => { p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.92; p.vy *= 0.92; });
    texts.forEach((t) => { t.y -= 34 * dt; });
    shake = Math.max(0, shake - 45 * dt);
    hurt = Math.max(0, hurt - dt);
    if (banner && (banner.life -= dt) <= 0) banner = null;
  }

  // ---------- dibujo ----------
  const circle = (x, y, r, color, width = 0) => {
    g.beginPath();
    g.arc(x, y, Math.max(0, r), 0, Math.PI * 2);
    if (width) { g.strokeStyle = color; g.lineWidth = width; g.stroke(); } else { g.fillStyle = color; g.fill(); }
  };
  const write = (text, x, y, size = 14, color = '#e8ebf4', align = 'center', weight = 600) => {
    g.font = `${weight} ${size}px "Segoe UI", "Segoe UI Symbol", sans-serif`;
    g.fillStyle = color;
    g.textAlign = align;
    g.textBaseline = 'middle';
    g.fillText(text, x, y);
  };
  const bar = (x, y, w, h, value, color) => {
    g.fillStyle = 'rgba(255,255,255,0.1)';
    g.beginPath(); g.roundRect(x, y, w, h, h / 2); g.fill();
    if (value <= 0) return;
    g.fillStyle = color;
    g.beginPath(); g.roundRect(x, y, Math.max(h, w * Math.min(1, value)), h, h / 2); g.fill();
  };
  const glow = (color, blur) => { g.shadowColor = color; g.shadowBlur = blur; };

  function paintWorld() {
    const p = arena.player;
    for (const k of arena.pickups) {
      if (k.life < 3 && Math.floor(k.life * 6) % 2) continue;
      glow('#3ddc84', 18); circle(k.x, k.y, 13, '#173a29'); circle(k.x, k.y, 13, '#3ddc84', 2); glow('transparent', 0);
      g.fillStyle = '#3ddc84';
      g.fillRect(k.x - 7, k.y - 2.5, 14, 5);
      g.fillRect(k.x - 2.5, k.y - 7, 5, 14);
    }

    const r = arena.reload;
    if (r) {
      const inside = Math.hypot(p.x - r.x, p.y - r.y) < RELOAD_RADIUS;
      const color = inside || r.progress !== null ? '#3ddc84' : '#5b8cff';
      circle(r.x, r.y, RELOAD_RADIUS, 'rgba(91,140,255,0.12)');
      g.setLineDash([8, 7]); circle(r.x, r.y, RELOAD_RADIUS, color, 2); g.setLineDash([]);
      if (r.progress === null) {
        glow(color, 16); circle(r.x, r.y, 19, '#1b2030'); circle(r.x, r.y, 19, color, 2); glow('transparent', 0);
        write(getNames()[r.button], r.x, r.y, 22, '#fff');
        write(inside ? '¡Pulsa!' : `Recargar ${WEAPONS[r.weapon].name.toLowerCase()}`, r.x, r.y + RELOAD_RADIUS + 14, 13, color);
      } else {
        g.beginPath(); g.arc(r.x, r.y, 28, -Math.PI / 2, -Math.PI / 2 + r.progress * Math.PI * 2);
        g.strokeStyle = color; g.lineWidth = 7; g.stroke();
        write(`${Math.max(0, (1 - r.progress) * WEAPONS[r.weapon].reload * arena.mods.reload).toFixed(1)} s`, r.x, r.y, 14);
      }
    }

    if (levelOf(arena, 'aura')) {
      const r = auraRadius(arena) + Math.sin(arena.time * 4) * 3;
      circle(p.x, p.y, r, 'rgba(142,224,74,0.10)');
      circle(p.x, p.y, r, 'rgba(142,224,74,0.45)', 2);
    }
    for (const gem of arena.gems) {
      const s = gem.value > 4 ? 8 : gem.value > 1 ? 6 : 4.5;
      glow('#4de3ff', 10);
      g.fillStyle = gem.value > 4 ? '#ffd23e' : gem.value > 1 ? '#7dff9b' : '#4de3ff';
      g.beginPath(); g.moveTo(gem.x, gem.y - s * 1.3); g.lineTo(gem.x + s, gem.y); g.lineTo(gem.x, gem.y + s * 1.3); g.lineTo(gem.x - s, gem.y); g.fill();
      glow('transparent', 0);
    }
    for (const e of arena.enemies) drawEnemy(g, e, p, arena.time);
    for (const s of arena.enemyShots) { glow('#8ee04a', 14); circle(s.x, s.y, s.r, '#c8ff7a'); glow('transparent', 0); }
    for (const blade of bladePositions(arena)) {
      g.save(); g.translate(blade.x, blade.y); g.rotate(blade.angle + arena.time * 9);
      glow('#cfe0ff', 12); g.fillStyle = '#e8efff';
      g.beginPath(); g.moveTo(0, -13); g.lineTo(4, 0); g.lineTo(0, 13); g.lineTo(-4, 0); g.fill();
      glow('transparent', 0); g.restore();
    }
    for (const m of arena.rockets) {
      g.save(); g.translate(m.x, m.y); g.rotate(m.angle);
      glow('#ffb03a', 16); circle(-9, 0, 4 + Math.random() * 3, '#ffb03a'); glow('transparent', 0);
      g.fillStyle = '#e8ebf4'; g.beginPath(); g.moveTo(9, 0); g.lineTo(-6, -5); g.lineTo(-6, 5); g.fill();
      g.restore();
    }
    for (const z of zaps) {
      glow('#9fd8ff', 16); g.strokeStyle = `rgba(210,240,255,${z.life * 6})`; g.lineWidth = 2.5;
      g.beginPath(); g.moveTo(z.from.x, z.from.y);
      for (let i = 1; i < 6; i++) {
        g.lineTo(z.from.x + (z.to.x - z.from.x) * (i / 6) + Math.random() * 16 - 8, z.from.y + (z.to.y - z.from.y) * (i / 6) + Math.random() * 16 - 8);
      }
      g.lineTo(z.to.x, z.to.y); g.stroke(); glow('transparent', 0);
    }
    for (const x of blasts) circle(x.x, x.y, 70 * (1 - x.life / 0.3), `rgba(255,170,50,${x.life * 2.5})`);

    for (const s of arena.shots) {
      glow('#7fb0ff', 14);
      g.strokeStyle = '#bcd4ff';
      g.lineWidth = s.r * 1.4;
      g.lineCap = 'round';
      g.beginPath(); g.moveTo(s.x - s.vx * 0.022, s.y - s.vy * 0.022); g.lineTo(s.x, s.y); g.stroke();
      glow('transparent', 0);
    }

    for (const t of trail) circle(t.x, t.y, PLAYER_RADIUS * (0.5 + t.life * 2), `rgba(91,140,255,${t.life * 2})`);
    for (const ring of rings) circle(ring.x, ring.y, 240 * (1 - ring.life / 0.5), `rgba(255,140,40,${ring.life * 1.8})`, 8);

    const dashing = arena.dash.time > 0;
    if (arena.shield) { glow('#3ddc84', 20); circle(p.x, p.y, 36, '#3ddc84', 3); glow('transparent', 0); }
    g.save();
    g.translate(p.x, p.y);
    g.rotate(dashing ? Math.atan2(arena.dash.y, arena.dash.x) : p.aim);
    if (dashing) g.scale(1.6, 0.65); // se estira al esquivar
    if (p.invulnerable > 0 && !dashing && Math.floor(p.invulnerable * 14) % 2) g.globalAlpha = 0.35;
    g.fillStyle = '#dfe5f5';
    g.beginPath(); g.roundRect(8, -4.5, 22 - arena.draw * 10, 9, 3); g.fill();
    glow('#5b8cff', 18);
    circle(0, 0, PLAYER_RADIUS, '#5b8cff');
    glow('transparent', 0);
    circle(0, 0, 7, '#cfe0ff');
    g.restore();
    if (p.healing > 0) write('+', p.x + 20, p.y - 18 - (arena.time % 0.5) * 20, 20, '#3ddc84');
    if (arena.dash.cooldown > 0) bar(p.x - 14, p.y + 24, 28, 4, 1 - arena.dash.cooldown / DASH_COOLDOWN, '#5b8cff');

    particles.forEach((q) => circle(q.x, q.y, q.life * 6, q.color));
    texts.forEach((t) => write(t.text, t.x, t.y, 14, t.color));
  }

  function paintHud(w, h) {
    const p = arena.player;
    const names = getNames();
    // Barra de experiencia arriba y habilidades conseguidas.
    bar(w / 2 - 170, 14, 340, 10, arena.xp / xpNeeded(arena.level), '#4de3ff');
    write(`Nivel ${arena.level}`, w / 2, 36, 13, '#aab2c8');
    Object.entries(arena.levels).forEach(([id, level], i) => {
      const x = w - 30 - (i % 7) * 38, y = 66 + Math.floor(i / 7) * 36;
      g.fillStyle = 'rgba(255,255,255,0.07)';
      g.beginPath(); g.roundRect(x - 16, y - 16, 32, 32, 8); g.fill();
      write(UPGRADES.find((u) => u.id === id).icon, x, y - 1, 17);
      if (level > 1) write(String(level), x + 11, y + 10, 11, '#ffc12e', 'center', 700);
    });
    write(`${arena.score}`, 18, 26, 30, '#fff', 'left', 700);
    write(`${clock(arena.time)}  ·  Oleada ${arena.wave}`, 18, 52, 14, '#aab2c8', 'left');
    write(`Récord ${records.score} puntos  ·  ${clock(records.time)}`, w - 18, 24, 13, '#aab2c8', 'right');
    if (sound.muted) write('Sonido apagado', w - 18, 44, 12, '#858da3', 'right');

    write('Vida', 18, h - 46, 13, '#aab2c8', 'left');
    const max = arena.mods.maxHp;
    bar(78, h - 52, 200, 12, p.hp / max, p.hp / max > 0.35 ? '#3ddc84' : '#ff4d5e');
    write(`${Math.ceil(p.hp)} / ${max}`, 290, h - 46, 13, '#e8ebf4', 'left');
    write('Energía', 18, h - 24, 13, '#aab2c8', 'left');
    bar(78, h - 28, 200, 8, arena.energy, '#5b8cff');

    const weapon = WEAPONS[arena.weapon];
    const mag = magOf(arena, arena.weapon);
    if (multiplier(arena) > 1) {
      write(`x${multiplier(arena)}`, 18, 84, 26, '#ffc12e', 'left', 700);
      bar(18, 100, 60, 4, arena.comboLeft / 2.5, '#ffc12e');
    }
    const ammo = arena.ammo[arena.weapon];
    write(weapon.name, w - 18, h - 62, 18, '#fff', 'right', 700);
    write(`${ammo} / ${mag}`, w - 18, h - 38, 22, ammo ? '#e8ebf4' : '#ff4d5e', 'right', 700);
    bar(w - 198, h - 22, 180, 7, ammo / mag, ammo / mag > 0.3 ? '#bcd4ff' : '#ff4d5e');
    write(`${names[1]} Bombas ${arena.bombs}     ${names[3]} Botiquines ${arena.medkits}`, w / 2, h - 26, 14, '#e8ebf4');
    write(weapon.help, w / 2, h - 48, 12, '#858da3', 'center', 400);
  }

  function paintOffer(w, h) {
    write(`Nivel ${arena.level}: elige una mejora`, w / 2, h / 2 - 120, 28, '#fff', 'center', 700);
    const cardW = Math.min(230, (w - 80) / 3), gap = 16, left = w / 2 - (cardW * 3 + gap * 2) / 2;
    arena.offer.forEach((id, i) => {
      const upgrade = UPGRADES.find((u) => u.id === id);
      const x = left + i * (cardW + gap), y = h / 2 - 70 - (i === pick ? 8 : 0);
      g.beginPath(); g.roundRect(x, y, cardW, 150, 14);
      g.fillStyle = i === pick ? '#232c48' : '#141926';
      g.fill();
      g.strokeStyle = i === pick ? '#ff7a1a' : '#2b3145';
      g.lineWidth = i === pick ? 3 : 1;
      g.stroke();
      const level = levelOf(arena, id);
      write(upgrade.icon, x + cardW / 2, y + 32, 28);
      write(upgrade.name, x + cardW / 2, y + 66, 17, '#fff', 'center', 700);
      write(level ? `Nivel ${level} → ${level + 1}` : 'Nuevo', x + cardW / 2, y + 133, 12, level ? '#ffc12e' : '#3ddc84');
      // El texto se parte en dos líneas si no cabe.
      const words = upgrade.text.split(' ');
      g.font = '400 13px "Segoe UI"';
      const lines = words.reduce((all, word) => {
        const next = `${all.at(-1)} ${word}`.trim();
        if (g.measureText(next).width > cardW - 24) all.push(word); else all[all.length - 1] = next;
        return all;
      }, ['']);
      lines.forEach((line, n) => write(line, x + cardW / 2, y + 91 + n * 18, 13, '#aab2c8', 'center', 400));
    });
    write(`Elige con ← → y confirma con ${getNames()[0]}`, w / 2, h / 2 + 120, 15, '#aab2c8');
  }

  function paint() {
    const [w, h] = fit();
    g.clearRect(0, 0, w, h);
    if (!checks.rest.done) {
      write('Suelta el mando: no toques nada', w / 2, h / 2 - 16, 28);
      write(`Midiendo el drift… ${restLeft(checks).toFixed(1)} s`, w / 2, h / 2 + 22, 18, '#858da3', 'center', 400);
      return;
    }
    g.save();
    g.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
    g.strokeStyle = 'rgba(255,255,255,0.035)';
    g.lineWidth = 1;
    g.beginPath();
    for (let x = 0; x <= w; x += 48) { g.moveTo(x, 0); g.lineTo(x, h); }
    for (let y = 0; y <= h; y += 48) { g.moveTo(0, y); g.lineTo(w, y); }
    g.stroke();
    paintWorld();
    g.restore();
    if (hurt > 0) {
      const red = g.createRadialGradient(w / 2, h / 2, h / 4, w / 2, h / 2, w * 0.7);
      red.addColorStop(0, 'rgba(255,40,60,0)');
      red.addColorStop(1, `rgba(255,40,60,${hurt})`);
      g.fillStyle = red;
      g.fillRect(0, 0, w, h);
    }
    paintHud(w, h);
    if (banner && !arena.over) { g.globalAlpha = Math.min(1, banner.life); write(banner.text, w / 2, 70, 34, '#fff', 'center', 700); g.globalAlpha = 1; }

    if (paused || arena.over || arena.offer) {
      g.fillStyle = 'rgba(7,9,14,0.72)';
      g.fillRect(0, 0, w, h);
    }
    if (arena.over) {
      write('Fin de la partida', w / 2, h / 2 - 90, 38, '#fff', 'center', 700);
      write(`${arena.score} puntos${result?.newScore ? '  ¡Récord!' : ''}`, w / 2, h / 2 - 30, 24, result?.newScore ? '#ffc12e' : '#e8ebf4');
      write(`Sobrevivido ${clock(arena.time)}${result?.newTime ? '  ¡Récord!' : ''}`, w / 2, h / 2 + 8, 20, result?.newTime ? '#ffc12e' : '#e8ebf4');
      write(`${arena.kills} enemigos  ·  oleada ${arena.wave}`, w / 2, h / 2 + 40, 15, '#858da3');
      write(`Pulsa ${getNames()[0]} para volver a jugar`, w / 2, h / 2 + 92, 18, '#5b8cff');
    } else if (arena.offer) {
      paintOffer(w, h);
    } else if (paused) {
      write('Pausa', w / 2, h / 2 - 20, 38, '#fff', 'center', 700);
      write(`Pulsa ${getNames()[9]} para seguir. Mantenlo para salir.`, w / 2, h / 2 + 24, 16, '#aab2c8');
    }
  }

  // ---------- revisión del mando ----------
  function report(state) {
    const names = getNames();
    const row = (ok, title, detail) => `<li class="${ok ? 'ok' : ''}"><b>${ok ? '✓' : '○'} ${title}</b><span>${detail}</span></li>`;
    const percent = (v) => `${Math.round(v * 100)} %`;
    const drift = ['Stick izquierdo', 'Stick derecho'].map((title, i) => {
      if (!checks.rest.done) return row(false, `Drift ${title.toLowerCase()}`, 'midiendo…');
      const max = checks.rest.max[i];
      const fix = isBroken(checks, i) ? (i ? ': puntería automática' : ': muévete con la cruceta') : driftVerdict(max) === 'bien' ? '' : ': compensado en el juego';
      return row(driftVerdict(max) === 'bien', `Drift ${title.toLowerCase()}`, `${driftVerdict(max)} (${percent(max)})${fix}`);
    });
    const missing = names.map((n, i) => [n, i]).filter(([, i]) => !checks.buttons.has(i)).map(([n]) => n);
    list.innerHTML = [
      ...drift,
      row(!missing.length, `Botones ${names.length - missing.length}/${names.length}`, missing.length ? `Faltan: ${missing.join(' ')}` : 'todos responden'),
      ...checks.sectors.map((s, i) => row(s.size === 8, `Giro completo ${i ? 'derecho' : 'izquierdo'}`, `${s.size}/8 direcciones`)),
      ...checks.triggers.map((v, i) => row(v > 0.98, `Recorrido ${names[6 + i]}`, `máximo ${percent(v)} · ahora ${percent(state.buttons[6 + i]?.value || 0)}`)),
      row(checks.gyro, 'Giroscopio', getGyro() || checks.gyro ? (checks.gyro ? 'responde' : 'agita el mando') : 'no disponible'),
    ].join('');
  }

  // ---------- bucle ----------
  function loop(now) {
    if (!running) return;
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    const state = getState();
    const pressed = new Set(state.buttons.flatMap((b, i) => (b.pressed && !previous[i] ? [i] : [])));
    const measuring = !checks.rest.done;
    updateChecks(checks, state, getGyro(), dt);
    if (measuring && checks.rest.done) {
      const bad = [0, 1].filter((i) => isBroken(checks, i));
      if (bad.length) banner = { text: [bad.includes(0) && 'Muévete con la cruceta', bad.includes(1) && 'Puntería automática'].filter(Boolean).join(' · '), life: 4 };
    }

    // Options: toque = pausa; mantenido = salir.
    if (state.buttons[9]?.pressed) {
      optionsHeld += dt;
      if (optionsHeld > 1) return stop();
    } else {
      if (optionsHeld > 0 && optionsHeld < 0.5 && !arena.over && checks.rest.done) paused = !paused;
      optionsHeld = 0;
    }
    if (pressed.has(8)) side.hidden = !side.hidden;   // Create: panel de revisión
    if (pressed.has(17)) sound.toggle();              // panel táctil: sonido

    if (checks.rest.done && !paused) {
      if (arena.over) {
        overFor += dt;
        if (overFor > 1 && pressed.has(0)) reset();
      } else if (arena.offer) {
        // Un instante de margen para no elegir sin querer mientras se juega.
        offerFor += dt;
        if (pressed.has(14)) { pick = (pick + 2) % 3; sound.tone(400, 0.05, 'triangle', 0.05, 1); }
        if (pressed.has(15)) { pick = (pick + 1) % 3; sound.tone(400, 0.05, 'triangle', 0.05, 1); }
        if (offerFor > 0.7 && pressed.has(0) && chooseUpgrade(arena, pick)) {
          offerFor = 0;
          sound.tone(520, 0.25, 'triangle', 0.09, 2);
          rumble(0.5, 150);
        }
      } else {
        offerFor = 0;
        pick = 1;
        play(state, pressed, dt);
      }
      animate(dt);
    }
    arm();
    onHealth(checks.rest.done ? arena.player.hp / arena.mods.maxHp : null);
    paint();
    previous = state.buttons.map((b) => b.pressed);
    previousR2 = state.buttons[7]?.value || 0;
    if (!side.hidden && (listTimer -= dt) <= 0) { listTimer = 0.1; report(state); }
    frame = requestAnimationFrame(loop);
  }

  function start() {
    root.hidden = false;
    side.hidden = false;
    running = true;
    restartRest(checks); // el centro de los sticks puede haber cambiado
    reset();
    last = performance.now();
    frame = requestAnimationFrame(loop);
  }

  function stop() {
    if (!running) return;
    running = false;
    cancelAnimationFrame(frame);
    // Salir a media partida también cuenta para el récord.
    if (arena && !arena.over) {
      records = updateRecords(records, arena).best;
      localStorage.setItem(STORE, JSON.stringify(records));
    }
    root.hidden = true;
    onClose();
  }

  root.querySelector('#exit').onclick = stop;
  root.querySelector('#restart').onclick = (e) => { e.target.blur(); reset(); };
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape') stop(); });

  return { start, stop, get running() { return running; } };
}

// Reglas del juego de prueba, sin nada de pantalla ni de mando (para poder probarlas).

export const WEAPONS = [
  { name: 'Pistola', mag: 12, damage: 34, reload: 0.8, effect: ['weapon', 8], help: 'Precisa. Aprieta R2 hasta que ceda.' },
  { name: 'Metralleta', mag: 40, damage: 13, reload: 2.0, effect: ['machine', 6], help: 'Mantén R2. Mucha cadencia, poco daño, recarga lenta.' },
  { name: 'Arco', mag: 5, damage: 170, reload: 1.3, effect: ['resistance', 7], help: 'Tensa con R2 y suelta. Atraviesa enemigos.' },
];
export const ENEMIES = {
  normal: { hp: 60, speed: 62, r: 17, damage: 12, points: 10, xp: 1, color: '#ff5a00' },   // baboso
  fast: { hp: 30, speed: 130, r: 13, damage: 8, points: 15, xp: 1, color: '#ffc12e' },     // murciélago
  ghost: { hp: 75, speed: 55, r: 17, damage: 14, points: 20, xp: 2, color: '#8fe8ff' },
  spitter: { hp: 80, speed: 58, r: 17, damage: 10, points: 25, xp: 2, color: '#8ee04a' },  // escupe
  splitter: { hp: 110, speed: 50, r: 23, damage: 14, points: 25, xp: 2, color: '#ff6fb5' }, // se parte
  mini: { hp: 25, speed: 95, r: 10, damage: 6, points: 5, xp: 1, color: '#ff9fd0' },
  tank: { hp: 240, speed: 40, r: 28, damage: 25, points: 40, xp: 5, color: '#c23bff' },    // gólem
  boss: { hp: 1100, speed: 48, r: 52, damage: 34, points: 300, xp: 30, color: '#ff2d55' },
};
export const RELOAD_BUTTONS = [12, 13, 14, 15]; // la cruceta
export const RELOAD_RADIUS = 46;
export const DASH_TIME = 0.18;
export const DASH_COOLDOWN = 0.9;
export const PLAYER_RADIUS = 15;
export const ORBIT_RADIUS = 66;
const WAVE_SECONDS = 20;

const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

// Mejoras al subir de nivel. max = cuántas veces se puede coger.
export const UPGRADES = [
  { id: 'damage', icon: '💥', name: 'Balas pesadas', text: '+25 % de daño', max: 5, apply: (a) => { a.mods.damage *= 1.25; } },
  { id: 'fire', icon: '🔥', name: 'Balas de fuego', text: 'Los disparos queman durante 3 segundos', max: 3 },
  { id: 'ice', icon: '❄', name: 'Balas de hielo', text: 'Frenan; al nivel 3 a veces congelan', max: 3 },
  { id: 'chain', icon: '⚡', name: 'Balas eléctricas', text: 'La descarga salta a enemigos cercanos', max: 3 },
  { id: 'pierce', icon: '➶', name: 'Perforación', text: 'Las balas atraviesan un enemigo más', max: 3 },
  { id: 'crit', icon: '🎯', name: 'Puntería', text: '+12 % de golpe crítico (daño doble)', max: 4 },
  { id: 'spread', icon: '⁂', name: 'Disparo triple', text: 'La pistola dispara en abanico', max: 1 },
  { id: 'orbit', icon: '🗡', name: 'Cuchillas', text: 'Giran a tu alrededor cortando', max: 4 },
  { id: 'aura', icon: '☢', name: 'Aura tóxica', text: 'Daña a todo lo que se acerque', max: 4 },
  { id: 'rocket', icon: '🚀', name: 'Misiles', text: 'Disparan solos y explotan', max: 4 },
  { id: 'storm', icon: '🌩', name: 'Tormenta', text: 'Caen rayos sobre enemigos al azar', max: 4 },
  { id: 'reload', icon: '⟳', name: 'Manos rápidas', text: 'Recargas un 30 % antes', max: 3, apply: (a) => { a.mods.reload *= 0.7; } },
  { id: 'mag', icon: '▤', name: 'Cargador ampliado', text: '+50 % de balas', max: 3, apply: (a) => { a.mods.mag += 0.5; a.ammo = WEAPONS.map((_, i) => magOf(a, i)); a.reload = null; } },
  { id: 'health', icon: '♥', name: 'Corazón de hierro', text: '+25 de vida máxima y cura total', max: 5, apply: (a) => { a.mods.maxHp += 25; a.player.hp = a.mods.maxHp; } },
  { id: 'vampire', icon: '🦇', name: 'Vampiro', text: 'Cada enemigo abatido te cura', max: 3, apply: (a) => { a.mods.vampire += 1; } },
  { id: 'speed', icon: '👟', name: 'Zapatillas', text: '+12 % de velocidad', max: 3, apply: (a) => { a.mods.speed *= 1.12; } },
  { id: 'magnet', icon: '🧲', name: 'Imán', text: 'Recoges la experiencia desde más lejos', max: 3, apply: (a) => { a.mods.magnet *= 1.6; } },
  { id: 'dash', icon: '≫', name: 'Reflejos', text: 'La esquiva se recupera antes', max: 2, apply: (a) => { a.mods.dash *= 0.65; } },
  { id: 'shield', icon: '🛡', name: 'Escudo eficiente', text: 'El escudo gasta la mitad', max: 2, apply: (a) => { a.mods.shield *= 0.5; } },
  { id: 'arsenal', icon: '✚', name: 'Arsenal', text: '+1 bomba y +1 botiquín', max: 99, apply: (a) => { a.bombs = Math.min(3, a.bombs + 1); a.medkits = Math.min(3, a.medkits + 1); } },
];

export function createArena(width, height, random = Math.random) {
  return {
    width, height, random,
    time: 0, score: 0, kills: 0, wave: 1, over: false,
    player: { x: width / 2, y: height / 2, hp: 100, aim: 0, invulnerable: 0, hurtAgo: 99, healing: 0 },
    energy: 1, shield: false,
    weapon: 0, ammo: WEAPONS.map((w) => w.mag), cooldown: 0, draw: 0,
    reload: null, // { weapon, x, y, button, progress | null }
    dash: { time: 0, cooldown: 0, x: 0, y: 0 },
    bombs: 2, medkits: 1,
    enemies: [], shots: [], enemyShots: [], rockets: [], pickups: [], gems: [],
    spawnIn: 0.8, pickupIn: 12,
    mods: { damage: 1, reload: 1, mag: 1, speed: 1, dash: 1, shield: 1, vampire: 0, maxHp: 100, magnet: 80 },
    levels: {}, level: 1, xp: 0, offer: null,
    orbit: 0, rocketIn: 1, stormIn: 2,
    combo: 0, comboLeft: 0,
    events: [], // lo que ha pasado en este paso: sonidos, vibración y efectos
  };
}

export const waveFor = (time) => 1 + Math.floor(time / WAVE_SECONDS);
export const magOf = (arena, weapon) => Math.round(WEAPONS[weapon].mag * arena.mods.mag);
export const levelOf = (arena, id) => arena.levels[id] || 0;
export const xpNeeded = (level) => 3 + level * 3;
// Cada 4 abatidos seguidos suben el multiplicador, hasta x5.
export const multiplier = (arena) => Math.min(5, 1 + Math.floor(Math.max(0, arena.combo - 1) / 4));

function offerUpgrades(arena) {
  const pool = UPGRADES.filter((u) => levelOf(arena, u.id) < u.max);
  arena.offer = Array.from({ length: 3 }, () => pool.splice(Math.floor(arena.random() * pool.length), 1)[0].id);
}

export function chooseUpgrade(arena, index) {
  const id = arena.offer?.[index];
  if (!id) return false;
  arena.levels[id] = levelOf(arena, id) + 1;
  UPGRADES.find((u) => u.id === id).apply?.(arena);
  arena.offer = null;
  return true;
}

export function spawnEnemy(arena, type, x, y) {
  const spec = ENEMIES[type];
  if (x === undefined) {
    const side = Math.floor(arena.random() * 4);
    x = side < 2 ? arena.random() * arena.width : (side === 2 ? -spec.r : arena.width + spec.r);
    y = side >= 2 ? arena.random() * arena.height : (side === 0 ? -spec.r : arena.height + spec.r);
  }
  const hp = Math.round(spec.hp * (1 + (arena.wave - 1) * 0.12));
  const enemy = {
    type, x, y, hp, max: hp, flash: 0, pushX: 0, pushY: 0, age: arena.random() * 6,
    burn: 0, burnDps: 0, slow: 0, slowBy: 0, frozen: 0, orbitHit: 0, attackIn: 2,
  };
  arena.enemies.push(enemy);
  return enemy;
}

function hurtEnemy(arena, enemy, damage, quiet = false) {
  if (!arena.enemies.includes(enemy)) return false;
  enemy.hp -= damage;
  if (!quiet) {
    enemy.flash = 0.1;
    arena.events.push({ type: 'hit', x: enemy.x, y: enemy.y, damage: Math.round(damage) });
  }
  if (enemy.hp > 0) return false;
  const spec = ENEMIES[enemy.type];
  arena.enemies.splice(arena.enemies.indexOf(enemy), 1);
  arena.combo++;
  arena.comboLeft = 2.5;
  arena.score += spec.points * multiplier(arena);
  arena.kills++;
  arena.player.hp = Math.min(arena.mods.maxHp, arena.player.hp + arena.mods.vampire);
  arena.gems.push({ x: enemy.x, y: enemy.y, value: spec.xp });
  if (arena.kills % 25 === 0) arena.bombs = Math.min(3, arena.bombs + 1);
  if (enemy.type === 'boss' || arena.random() < 0.035) arena.pickups.push({ x: enemy.x, y: enemy.y, life: 14 });
  if (enemy.type === 'splitter') {
    for (const side of [-1, 1]) spawnEnemy(arena, 'mini', enemy.x + side * 18, enemy.y);
  }
  arena.events.push({ type: 'kill', x: enemy.x, y: enemy.y, color: spec.color });
  return true;
}

// Efectos que añaden las balas al impactar.
function bulletHit(arena, enemy, damage) {
  const crit = levelOf(arena, 'crit') > 0 && arena.random() < 0.12 * levelOf(arena, 'crit');
  const fire = levelOf(arena, 'fire'), ice = levelOf(arena, 'ice'), chain = levelOf(arena, 'chain');
  if (fire) { enemy.burn = 3; enemy.burnDps = 7 * fire; }
  if (ice) {
    enemy.slow = 2;
    enemy.slowBy = 0.25 + 0.12 * ice;
    if (ice >= 3 && enemy.type !== 'boss' && arena.random() < 0.15) enemy.frozen = 1.2;
  }
  if (chain) {
    const near = arena.enemies.filter((e) => e !== enemy && distance(e, enemy) < 150)
      .sort((a, b) => distance(a, enemy) - distance(b, enemy)).slice(0, chain);
    for (const other of near) {
      arena.events.push({ type: 'zap', from: { x: enemy.x, y: enemy.y }, to: { x: other.x, y: other.y } });
      hurtEnemy(arena, other, damage * 0.45);
    }
  }
  hurtEnemy(arena, enemy, crit ? damage * 2 : damage);
}

// Pone en el mapa el círculo de recarga del arma actual.
export function callReload(arena) {
  const weapon = arena.weapon;
  if (arena.ammo[weapon] >= magOf(arena, weapon) || arena.reload?.weapon === weapon) return;
  const angle = arena.random() * Math.PI * 2;
  const reach = 110 + arena.random() * 90;
  const margin = RELOAD_RADIUS + 10;
  const place = (a) => [arena.player.x + Math.cos(a) * reach, arena.player.y + Math.sin(a) * reach];
  let [x, y] = place(angle);
  if (x < margin || x > arena.width - margin || y < margin || y > arena.height - margin) {
    [x, y] = place(Math.atan2(arena.height / 2 - arena.player.y, arena.width / 2 - arena.player.x));
  }
  arena.reload = {
    weapon,
    x: clamp(x, margin, arena.width - margin),
    y: clamp(y, margin, arena.height - margin),
    button: RELOAD_BUTTONS[Math.floor(arena.random() * RELOAD_BUTTONS.length)],
    progress: null,
  };
}

function fire(arena, speed, radius, damage, pierce, strength) {
  const p = arena.player;
  const turns = arena.weapon === 0 && levelOf(arena, 'spread') ? [-0.2, 0, 0.2] : [0];
  for (const turn of turns) {
    arena.shots.push({
      x: p.x + Math.cos(p.aim) * 20, y: p.y + Math.sin(p.aim) * 20,
      vx: Math.cos(p.aim + turn) * speed, vy: Math.sin(p.aim + turn) * speed,
      r: radius, damage: damage * arena.mods.damage, pierce: pierce + levelOf(arena, 'pierce'), hit: new Set(),
    });
  }
  arena.ammo[arena.weapon]--;
  arena.events.push({ type: 'fire', weapon: arena.weapon, strength });
  if (arena.ammo[arena.weapon] === 0) callReload(arena);
}

function shoot(arena, input, dt) {
  arena.cooldown -= dt;
  const reloading = arena.reload?.weapon === arena.weapon && arena.reload.progress !== null;
  const loaded = arena.ammo[arena.weapon] > 0 && !reloading;
  const pulled = input.r2 > 0.6 && input.previousR2 <= 0.6;
  if (!loaded) {
    arena.draw = 0;
    if (pulled) { arena.events.push({ type: 'empty' }); callReload(arena); }
    return;
  }
  if (arena.weapon === 0 && pulled) fire(arena, 900, 5, WEAPONS[0].damage, 0, 0.6);
  if (arena.weapon === 1 && input.r2 > 0.4 && arena.cooldown <= 0) {
    fire(arena, 820, 3, WEAPONS[1].damage, 0, 0.3);
    arena.cooldown = 1 / 13;
  }
  if (arena.weapon === 2) {
    if (input.r2 > 0.25) arena.draw = Math.max(arena.draw, input.r2);
    else if (arena.draw) {
      const power = arena.draw;
      arena.draw = 0;
      fire(arena, 400 + power * 900, 3 + power * 5, 40 + power * power * (WEAPONS[2].damage - 40), 99, power);
    }
  }
}

export const auraRadius = (arena) => 55 + 22 * levelOf(arena, 'aura');

export function bladePositions(arena) {
  const count = levelOf(arena, 'orbit') ? levelOf(arena, 'orbit') + 1 : 0;
  return Array.from({ length: count }, (_, i) => {
    const a = arena.orbit + (i / count) * Math.PI * 2;
    return { x: arena.player.x + Math.cos(a) * ORBIT_RADIUS, y: arena.player.y + Math.sin(a) * ORBIT_RADIUS, angle: a };
  });
}

// Habilidades pasivas: atacan solas.
function passives(arena, dt) {
  const p = arena.player;
  const blades = levelOf(arena, 'orbit'), aura = levelOf(arena, 'aura');
  const rockets = levelOf(arena, 'rocket'), storm = levelOf(arena, 'storm');
  if (blades) {
    arena.orbit += dt * 3.2;
    const positions = bladePositions(arena);
    for (const e of [...arena.enemies]) {
      if (e.orbitHit > 0 || !positions.some((blade) => distance(blade, e) < ENEMIES[e.type].r + 11)) continue;
      e.orbitHit = 0.45;
      hurtEnemy(arena, e, (16 + blades * 6) * arena.mods.damage);
    }
  }
  if (aura) {
    for (const e of [...arena.enemies]) {
      if (distance(p, e) < auraRadius(arena) + ENEMIES[e.type].r) hurtEnemy(arena, e, 9 * aura * arena.mods.damage * dt, true);
    }
  }
  if (rockets) {
    arena.rocketIn -= dt;
    if (arena.rocketIn <= 0 && arena.enemies.length) {
      arena.rocketIn = 3.2 - rockets * 0.55;
      arena.rockets.push({ x: p.x, y: p.y, angle: arena.random() * Math.PI * 2, life: 3 });
      arena.events.push({ type: 'rocket' });
    }
  }
  arena.rockets = arena.rockets.filter((m) => {
    m.life -= dt;
    let target = null;
    for (const e of arena.enemies) if (!target || distance(e, m) < distance(target, m)) target = e;
    if (target) {
      const wanted = Math.atan2(target.y - m.y, target.x - m.x);
      const turn = Math.atan2(Math.sin(wanted - m.angle), Math.cos(wanted - m.angle));
      m.angle += clamp(turn, -6 * dt, 6 * dt);
    }
    m.x += Math.cos(m.angle) * 340 * dt;
    m.y += Math.sin(m.angle) * 340 * dt;
    const hit = target && distance(target, m) < ENEMIES[target.type].r + 6;
    if (!hit && m.life > 0) return true;
    arena.events.push({ type: 'explode', x: m.x, y: m.y });
    for (const e of [...arena.enemies]) if (distance(e, m) < 70) hurtEnemy(arena, e, 55 * arena.mods.damage);
    return false;
  });
  if (storm) {
    arena.stormIn -= dt;
    if (arena.stormIn <= 0 && arena.enemies.length) {
      arena.stormIn = 3.5;
      const pool = [...arena.enemies];
      for (let i = 0; i < storm && pool.length; i++) {
        const e = pool.splice(Math.floor(arena.random() * pool.length), 1)[0];
        arena.events.push({ type: 'zap', from: { x: e.x + 20, y: -10 }, to: { x: e.x, y: e.y } });
        hurtEnemy(arena, e, 75 * arena.mods.damage);
      }
    }
  }
}

function damagePlayer(arena, damage) {
  const p = arena.player;
  p.hp -= damage;
  p.invulnerable = 0.6;
  p.hurtAgo = 0;
  arena.combo = 0;
  arena.events.push({ type: 'hurt', damage });
}

function moveEnemies(arena, dt) {
  const p = arena.player;
  for (const e of [...arena.enemies]) {
    const spec = ENEMIES[e.type];
    const dx = p.x - e.x, dy = p.y - e.y;
    const d = Math.hypot(dx, dy) || 1;
    e.age += dt;
    e.flash = Math.max(0, e.flash - dt);
    e.orbitHit = Math.max(0, e.orbitHit - dt);
    e.slow = Math.max(0, e.slow - dt);
    e.frozen = Math.max(0, e.frozen - dt);
    if (e.burn > 0) {
      e.burn -= dt;
      if (hurtEnemy(arena, e, e.burnDps * dt, true)) continue;
    }
    let pace = spec.speed * (1 + (arena.wave - 1) * 0.04) * (e.slow ? 1 - e.slowBy : 1);
    if (e.frozen) pace = 0;
    let ux = dx / d, uy = dy / d;
    if (e.type === 'fast') { // vuelo en zigzag
      const wave = Math.sin(e.age * 7) * 0.8;
      [ux, uy] = [ux - uy * wave, uy + ux * wave];
    }
    // El escupidor y el jefe disparan; el escupidor se queda a distancia.
    if (e.type === 'spitter' && d < 240) pace *= d < 170 ? -0.7 : 0;
    if ((e.type === 'spitter' || e.type === 'boss') && !e.frozen) {
      e.attackIn -= dt;
      if (e.attackIn <= 0 && d < 520) {
        e.attackIn = e.type === 'boss' ? 3.5 : 2.6;
        const aim = Math.atan2(dy, dx);
        const count = e.type === 'boss' ? 10 : 1;
        for (let i = 0; i < count; i++) {
          const a = aim + (i / count) * Math.PI * 2;
          arena.enemyShots.push({ x: e.x, y: e.y, vx: Math.cos(a) * 210, vy: Math.sin(a) * 210, damage: spec.damage, r: 7 });
        }
      }
    }
    e.x += (ux * pace + e.pushX) * dt;
    e.y += (uy * pace + e.pushY) * dt;
    e.pushX *= Math.pow(0.02, dt);
    e.pushY *= Math.pow(0.02, dt);
    if (arena.shield && d < spec.r + 36) {
      e.pushX = (-dx / d) * 420;
      e.pushY = (-dy / d) * 420;
    } else if (d < spec.r + PLAYER_RADIUS && p.invulnerable === 0 && !e.frozen) {
      damagePlayer(arena, spec.damage);
      e.pushX = (-dx / d) * 300;
      e.pushY = (-dy / d) * 300;
    }
  }
  arena.enemyShots = arena.enemyShots.filter((s) => {
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    const d = distance(s, p);
    if (arena.shield && d < 36 + s.r) return false;
    if (d < PLAYER_RADIUS + s.r && p.invulnerable === 0) { damagePlayer(arena, s.damage); return false; }
    return s.x > -30 && s.y > -30 && s.x < arena.width + 30 && s.y < arena.height + 30;
  });
}

function spawnWave(arena, dt) {
  arena.spawnIn -= dt;
  const limit = 5 + arena.wave * 4;
  if (arena.spawnIn > 0 || arena.enemies.length >= limit) return;
  arena.spawnIn = Math.max(0.35, 1.9 - arena.wave * 0.18);
  const group = 1 + Math.floor(arena.random() * Math.min(4, arena.wave));
  for (let i = 0; i < group; i++) {
    const pool = ['normal', 'normal', 'normal'];
    if (arena.wave >= 2) pool.push('fast', 'fast');
    if (arena.wave >= 3) pool.push('splitter', 'spitter');
    if (arena.wave >= 4) pool.push('tank', 'ghost', 'ghost');
    spawnEnemy(arena, pool[Math.floor(arena.random() * pool.length)]);
  }
}

// input: { move:[x,y], aim:[x,y], l2, r2, previousR2, pressed:Set, held:(i)=>bool }
export function step(arena, input, dt) {
  arena.events = [];
  if (arena.over || arena.offer) return arena;
  const p = arena.player;
  const pressed = (i) => input.pressed.has(i);
  arena.time += dt;
  const wave = waveFor(arena.time);
  if (wave !== arena.wave) {
    arena.wave = wave;
    arena.events.push({ type: 'wave', wave });
    if (wave % 5 === 0) { spawnEnemy(arena, 'boss'); arena.events.push({ type: 'boss' }); }
  }
  arena.comboLeft -= dt;
  if (arena.comboLeft <= 0) arena.combo = 0;

  // Movimiento, carrera (L3) y esquiva (cruz).
  const [mx, my] = input.move;
  const sprint = input.held(10) && arena.energy > 0.05 && (mx || my);
  const speed = (sprint ? 390 : 260) * arena.mods.speed;
  arena.dash.cooldown = Math.max(0, arena.dash.cooldown - dt);
  if (pressed(0) && arena.dash.cooldown === 0) {
    const [dx, dy] = mx || my ? [mx, my] : [Math.cos(p.aim), Math.sin(p.aim)];
    const length = Math.hypot(dx, dy) || 1;
    arena.dash = { time: DASH_TIME, cooldown: DASH_COOLDOWN * arena.mods.dash, x: dx / length, y: dy / length };
    p.invulnerable = Math.max(p.invulnerable, DASH_TIME + 0.12);
    arena.events.push({ type: 'dash' });
  }
  if (arena.dash.time > 0) {
    arena.dash.time = Math.max(0, arena.dash.time - dt);
    p.x += arena.dash.x * 900 * dt;
    p.y += arena.dash.y * 900 * dt;
  } else {
    p.x += mx * speed * dt;
    p.y += my * speed * dt;
  }
  p.x = clamp(p.x, PLAYER_RADIUS, arena.width - PLAYER_RADIUS);
  p.y = clamp(p.y, PLAYER_RADIUS, arena.height - PLAYER_RADIUS);

  // Apuntado: stick derecho; R3 mantenido apunta al enemigo más cercano.
  if (Math.hypot(...input.aim) > 0.25) p.aim = Math.atan2(input.aim[1], input.aim[0]);
  if (input.held(11) && arena.enemies.length) {
    const near = arena.enemies.reduce((a, b) => (distance(a, p) < distance(b, p) ? a : b));
    p.aim = Math.atan2(near.y - p.y, near.x - p.x);
  }

  arena.shield = input.l2 > 0.3 && arena.energy > 0.02;
  const drain = (arena.shield ? 0.35 * arena.mods.shield : 0) + (sprint ? 0.25 : 0);
  arena.energy = clamp(arena.energy + (drain ? -drain : 0.18) * dt, 0, 1);

  // Armas: L1 / R1 cambian, cuadrado pide la recarga.
  const change = pressed(5) ? 1 : pressed(4) ? -1 : 0;
  if (change) {
    arena.weapon = (arena.weapon + change + WEAPONS.length) % WEAPONS.length;
    arena.draw = 0;
    arena.events.push({ type: 'weapon' });
    if (arena.ammo[arena.weapon] === 0) callReload(arena);
  }
  if (pressed(2)) callReload(arena);
  const r = arena.reload;
  if (r) {
    if (r.progress === null) {
      if (Math.hypot(p.x - r.x, p.y - r.y) < RELOAD_RADIUS && pressed(r.button)) {
        r.progress = 0;
        arena.events.push({ type: 'reloadStart' });
      }
    } else {
      r.progress += dt / (WEAPONS[r.weapon].reload * arena.mods.reload);
      if (r.progress >= 1) {
        arena.ammo[r.weapon] = magOf(arena, r.weapon);
        arena.reload = null;
        arena.events.push({ type: 'reloadDone' });
        if (arena.ammo[arena.weapon] === 0) callReload(arena);
      }
    }
  }
  shoot(arena, input, dt);

  // Círculo: bomba. Triángulo: botiquín, que cura poco a poco.
  if (pressed(1) && arena.bombs > 0) {
    arena.bombs--;
    arena.events.push({ type: 'bomb', x: p.x, y: p.y });
    arena.enemyShots = [];
    for (const e of [...arena.enemies]) {
      if (distance(e, p) < 240) hurtEnemy(arena, e, 150);
    }
  }
  if (pressed(3) && arena.medkits > 0 && p.hp < arena.mods.maxHp && p.healing <= 0) {
    arena.medkits--;
    p.healing = 40;
    arena.events.push({ type: 'heal' });
  }
  p.hurtAgo += dt;
  if (p.healing > 0) {
    const amount = Math.min(p.healing, 10 * dt);
    p.healing -= amount;
    p.hp = Math.min(arena.mods.maxHp, p.hp + amount);
  } else if (p.hurtAgo > 5) {
    p.hp = Math.min(arena.mods.maxHp, p.hp + 1.5 * dt);
  }

  // Botiquines en el mapa.
  arena.pickupIn -= dt;
  if (arena.pickupIn <= 0) {
    arena.pickupIn = 18;
    arena.pickups.push({ x: 40 + arena.random() * (arena.width - 80), y: 40 + arena.random() * (arena.height - 80), life: 14 });
  }
  arena.pickups = arena.pickups.filter((k) => {
    k.life -= dt;
    if (distance(k, p) < PLAYER_RADIUS + 14 && arena.medkits < 3) {
      arena.medkits++;
      arena.events.push({ type: 'pickup', x: k.x, y: k.y });
      return false;
    }
    return k.life > 0;
  });

  spawnWave(arena, dt);
  p.invulnerable = Math.max(0, p.invulnerable - dt);
  moveEnemies(arena, dt);
  passives(arena, dt);

  // Disparos.
  arena.shots = arena.shots.filter((s) => {
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    for (const e of [...arena.enemies]) {
      if (s.hit.has(e) || distance(e, s) >= ENEMIES[e.type].r + s.r) continue;
      s.hit.add(e);
      e.pushX += s.vx * 0.12;
      e.pushY += s.vy * 0.12;
      bulletHit(arena, e, s.damage);
      if (s.pierce-- <= 0) return false;
    }
    return s.x > -20 && s.y > -20 && s.x < arena.width + 20 && s.y < arena.height + 20;
  });

  // Experiencia: las gemas vuelan hacia ti cuando están cerca.
  arena.gems = arena.gems.filter((gem) => {
    const d = distance(gem, p);
    if (d < PLAYER_RADIUS + 8) {
      arena.xp += gem.value;
      arena.events.push({ type: 'gem' });
      return false;
    }
    if (d < arena.mods.magnet) {
      gem.x += ((p.x - gem.x) / d) * 420 * dt;
      gem.y += ((p.y - gem.y) / d) * 420 * dt;
    }
    return true;
  });
  if (arena.xp >= xpNeeded(arena.level)) {
    arena.xp -= xpNeeded(arena.level);
    arena.level++;
    offerUpgrades(arena);
    arena.events.push({ type: 'levelUp' });
  }

  if (p.hp <= 0) {
    p.hp = 0;
    arena.over = true;
    arena.offer = null;
    arena.events.push({ type: 'over' });
  }
  return arena;
}

// Devuelve los récords actualizados y qué marcas se han batido.
export function updateRecords(best, arena) {
  const time = Math.floor(arena.time);
  return {
    best: { score: Math.max(best.score || 0, arena.score), time: Math.max(best.time || 0, time) },
    newScore: arena.score > (best.score || 0),
    newTime: time > (best.time || 0),
  };
}

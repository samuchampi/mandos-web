// Dibujo de cada tipo de enemigo en el lienzo del juego.
import { ENEMIES } from './arena.js';

export function drawEnemy(g, e, player, time) {
  const spec = ENEMIES[e.type];
  const r = spec.r;
  const look = Math.atan2(player.y - e.y, player.x - e.x);
  const body = e.flash > 0 ? '#ffffff' : spec.color;
  const t = e.frozen ? 0 : e.age;

  const circle = (x, y, radius, color) => {
    g.beginPath(); g.arc(x, y, radius, 0, Math.PI * 2); g.fillStyle = color; g.fill();
  };
  const shape = (points, color) => {
    g.beginPath();
    points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.closePath(); g.fillStyle = color; g.fill();
  };
  const polygon = (sides, radius, turn, color) => shape(Array.from({ length: sides }, (_, i) => {
    const a = turn + (i / sides) * Math.PI * 2;
    return [Math.cos(a) * radius, Math.sin(a) * radius];
  }), color);
  const eyes = (size, gap, y = 0, pupil = '#1b1020') => {
    for (const side of [-1, 1]) {
      circle(side * gap, y, size, '#ffffff');
      circle(side * gap + Math.cos(look) * size * 0.4, y + Math.sin(look) * size * 0.4, size * 0.55, pupil);
    }
  };

  g.save();
  g.translate(e.x, e.y);
  g.shadowColor = spec.color;
  g.shadowBlur = 12;

  if (e.type === 'fast') { // murciélago que aletea
    const flap = Math.sin(t * 22) * r * 0.7;
    for (const s of [-1, 1]) {
      shape([[s * r * 0.4, -2], [s * r * 2.1, -r * 0.5 - flap], [s * r * 1.6, r * 0.1], [s * r * 1.15, r * 0.55 - flap * 0.3], [s * r * 0.5, r * 0.4]], body);
    }
    circle(0, 0, r * 0.75, body);
    shape([[-r * 0.6, -r * 0.3], [-r * 0.45, -r * 1.2], [-r * 0.1, -r * 0.65]], body);
    shape([[r * 0.6, -r * 0.3], [r * 0.45, -r * 1.2], [r * 0.1, -r * 0.65]], body);
    eyes(r * 0.22, r * 0.28, -r * 0.1);
  } else if (e.type === 'ghost') {
    g.globalAlpha = 0.55 + Math.sin(t * 2.5) * 0.35;
    g.beginPath();
    g.arc(0, -r * 0.15, r, Math.PI, 0);
    for (let i = 0; i <= 6; i++) g.lineTo(r - (i / 6) * r * 2, r * 0.85 + (i % 2 ? -5 : 3) + Math.sin(t * 6 + i) * 2);
    g.closePath(); g.fillStyle = body; g.fill();
    eyes(r * 0.24, r * 0.34, -r * 0.2, '#10303a');
    circle(0, r * 0.3, r * 0.16, '#10303a');
  } else if (e.type === 'spitter') { // bicho con patas y boca
    g.strokeStyle = body; g.lineWidth = 3; g.lineCap = 'round';
    for (let i = 0; i < 6; i++) {
      const side = i < 3 ? -1 : 1, y = ((i % 3) - 1) * r * 0.6, step = Math.sin(t * 12 + i) * 3;
      g.beginPath(); g.moveTo(side * r * 0.7, y); g.lineTo(side * r * 1.35, y - 3 + step); g.lineTo(side * r * 1.55, y + 6 + step); g.stroke();
    }
    circle(0, 0, r, body);
    g.rotate(look);
    circle(r * 0.55, 0, r * 0.38 + Math.max(0, 0.5 - e.attackIn) * 8, '#1d3306');
    circle(-r * 0.1, -r * 0.42, r * 0.2, '#ffffff'); circle(-r * 0.1, r * 0.42, r * 0.2, '#ffffff');
    circle(-r * 0.04, -r * 0.42, r * 0.1, '#1b1020'); circle(-r * 0.04, r * 0.42, r * 0.1, '#1b1020');
  } else if (e.type === 'splitter' || e.type === 'mini') { // gota doble
    const pulse = Math.sin(t * 5) * r * 0.12;
    circle(-r * 0.32, 0, r * 0.75 + pulse, body);
    circle(r * 0.32, 0, r * 0.75 - pulse, body);
    g.strokeStyle = '#7a1f52'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(0, -r * 0.55); g.lineTo(3, -r * 0.15); g.lineTo(-3, r * 0.2); g.lineTo(0, r * 0.55); g.stroke();
    eyes(r * 0.22, r * 0.48, -r * 0.12);
  } else if (e.type === 'tank') { // gólem acorazado
    polygon(6, r * 1.08, t * 0.4, body);
    polygon(6, r * 0.78, t * 0.4, '#5b1b85');
    for (const s of [-1, 1]) circle(s * r * 0.95, Math.sin(t * 4 + s) * 4, r * 0.3, body);
    g.fillStyle = '#ffd23e';
    g.fillRect(-r * 0.45, -r * 0.14, r * 0.9, r * 0.22);
  } else if (e.type === 'boss') {
    polygon(14, r * (1.12 + Math.sin(t * 3) * 0.04), t * 0.5, '#7d0f2a');
    circle(0, 0, r * 0.92, body);
    shape([[-r * 0.6, -r * 0.75], [-r * 0.75, -r * 1.45], [-r * 0.3, -r * 1.05], [0, -r * 1.55], [r * 0.3, -r * 1.05], [r * 0.75, -r * 1.45], [r * 0.6, -r * 0.75]], '#ffd23e');
    eyes(r * 0.2, r * 0.34, -r * 0.15, '#6b0018');
    shape([[-r * 0.45, r * 0.3], [-r * 0.25, r * 0.52], [-r * 0.08, r * 0.34], [r * 0.08, r * 0.52], [r * 0.25, r * 0.34], [r * 0.45, r * 0.3], [r * 0.2, r * 0.68], [-r * 0.2, r * 0.68]], '#2a0010');
  } else { // baboso que se aplasta al andar
    const squash = Math.sin(t * 8) * 0.12;
    g.scale(1 + squash, 1 - squash);
    g.beginPath();
    g.moveTo(-r * 1.1, r * 0.75);
    g.bezierCurveTo(-r * 1.15, -r * 1.35, r * 1.15, -r * 1.35, r * 1.1, r * 0.75);
    g.quadraticCurveTo(0, r * 1.15, -r * 1.1, r * 0.75);
    g.fillStyle = body; g.fill();
    g.shadowBlur = 0;
    circle(-r * 0.45, -r * 0.5, r * 0.16, 'rgba(255,255,255,0.55)');
    eyes(r * 0.26, r * 0.34, -r * 0.05);
  }
  g.restore();

  // Estados: congelado, frenado y ardiendo.
  if (e.frozen > 0 || e.slow > 0) circle(e.x, e.y, r * 1.1, e.frozen > 0 ? 'rgba(150,220,255,0.6)' : 'rgba(150,220,255,0.25)');
  if (e.burn > 0) {
    for (let i = 0; i < 3; i++) {
      const phase = (time * 2.2 + i / 3) % 1;
      circle(e.x + Math.sin(i * 7 + time * 5) * r * 0.6, e.y - phase * r * 1.6, (1 - phase) * 4.5, i % 2 ? '#ffd23e' : '#ff6a10');
    }
  }
  const boss = e.type === 'boss';
  const y = e.y - r * (boss ? 1.75 : 1.35) - 6;
  g.fillStyle = 'rgba(255,255,255,0.12)';
  g.fillRect(e.x - r, y, r * 2, boss ? 8 : 4);
  g.fillStyle = e.hp / e.max > 0.5 ? '#3ddc84' : '#ff4d5e';
  g.fillRect(e.x - r, y, r * 2 * Math.max(0, e.hp / e.max), boss ? 8 : 4);
}

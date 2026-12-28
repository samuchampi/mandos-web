// DualSense / DualShock 4 por WebHID: botones, sticks, giroscopio, panel táctil y vibración.
// Por Bluetooth, en modo completo, la API Gamepad del navegador no ve estos mandos; por eso se leen aquí.

const SONY = 0x054c;
const DUALSENSE = [0x0ce6, 0x0df2];
const DS4 = [0x05c4, 0x09cc, 0x0ba0];

// Cruceta: 0 = arriba, en sentido horario; 8 = nada.
const HAT = [[12], [12, 15], [15], [13, 15], [13], [13, 14], [14], [12, 14]];

function parseState(view, sticks, buttonsAt, l2, r2) {
  const axis = (at) => Math.max(-1, Math.min(1, (view.getUint8(at) - 127.5) / 127.5));
  const b0 = view.getUint8(buttonsAt), b1 = view.getUint8(buttonsAt + 1), b2 = view.getUint8(buttonsAt + 2);
  const values = new Array(18).fill(0);
  const set = (i, on) => { if (on) values[i] = 1; };
  set(2, b0 & 0x10); set(0, b0 & 0x20); set(1, b0 & 0x40); set(3, b0 & 0x80);
  (HAT[b0 & 0x0f] || []).forEach((i) => set(i, true));
  [4, 5, 6, 7, 8, 9, 10, 11].forEach((i, bit) => set(i, b1 & (1 << bit)));
  set(16, b2 & 0x01); set(17, b2 & 0x02);
  values[6] = view.getUint8(l2) / 255;
  values[7] = view.getUint8(r2) / 255;
  return {
    axes: [0, 1, 2, 3].map((o) => axis(sticks + o)),
    buttons: values.map((value) => ({ value, pressed: value > 0.5 })),
  };
}

export function parseReport(productId, reportId, view) {
  const ds5 = DUALSENSE.includes(productId);
  // Informe reducido de Bluetooth (antes de activar el modo completo).
  if (reportId === 0x01 && view.byteLength < 12) {
    return { state: parseState(view, 0, 4, 7, 8), gyro: null, accel: null, touches: [] };
  }
  let base;
  if (ds5 && reportId === 0x01 && view.byteLength >= 40) base = 0;       // USB
  else if (ds5 && reportId === 0x31) base = 1;                           // Bluetooth
  else if (!ds5 && reportId === 0x01 && view.byteLength >= 42) base = 0; // USB
  else if (!ds5 && reportId === 0x11) base = 2;                          // Bluetooth
  else return null;

  const state = ds5
    ? parseState(view, base, base + 7, base + 4, base + 5)
    : parseState(view, base, base + 4, base + 7, base + 8);
  const gyroAt = base + (ds5 ? 15 : 12);
  const vec = (at) => [0, 2, 4].map((o) => view.getInt16(at + o, true));
  const touches = [];
  const first = base + (ds5 ? 32 : 34);
  for (const at of [first, first + 4]) {
    if (view.getUint8(at) & 0x80) continue;
    const b1 = view.getUint8(at + 1), b2 = view.getUint8(at + 2), b3 = view.getUint8(at + 3);
    touches.push({
      x: (b1 | ((b2 & 0x0f) << 8)) / 1920,
      y: ((b2 >> 4) | (b3 << 4)) / (ds5 ? 1080 : 942),
    });
  }
  return { state, gyro: vec(gyroAt), accel: vec(gyroAt + 6), touches };
}

// Los informes de salida por Bluetooth llevan un CRC32 al final.
export function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return (~crc) >>> 0;
}

export function rumbleReport(productId, bluetooth, weak, strong) {
  const ds5 = DUALSENSE.includes(productId);
  const w = Math.round(weak * 255), s = Math.round(strong * 255);
  if (!bluetooth) {
    const data = new Uint8Array(ds5 ? 47 : 31);
    data.set(ds5 ? [0x03, 0, w, s] : [0x01, 0, 0, w, s]);
    return { id: ds5 ? 0x02 : 0x05, data };
  }
  const id = ds5 ? 0x31 : 0x11;
  const data = new Uint8Array(77);
  data.set(ds5 ? [0x00, 0x10, 0x03, 0, w, s] : [0xc0, 0, 0x01, 0, 0, w, s]);
  new DataView(data.buffer).setUint32(73, crc32([0xa2, id, ...data.subarray(0, 73)]), true);
  return { id, data };
}

// Efectos de los gatillos del DualSense. La carrera se divide en 10 zonas (0 = suelto).
export function triggerEffect(type, strength = 8) {
  const out = new Uint8Array(11);
  const force = Math.max(1, Math.min(8, Math.round(strength)));
  const zones = (start, value) => {
    let active = 0, packed = 0;
    for (let i = start; i < 10; i++) {
      active |= 1 << i;
      packed |= (value - 1) << (3 * i);
    }
    out.set([active & 0xff, active >> 8, packed & 0xff, (packed >>> 8) & 0xff, (packed >>> 16) & 0xff, (packed >>> 24) & 0xff], 1);
  };
  if (type === 'resistance') { out[0] = 0x21; zones(1, force); }
  else if (type === 'wall') { out[0] = 0x21; zones(5, force); }
  else if (type === 'weapon') { out.set([0x25, (1 << 2) | (1 << 5), 0, force - 1]); }
  else if (type === 'machine') { out[0] = 0x26; zones(2, force); out[9] = 14; } // 14 golpes por segundo
  else out[0] = 0x05; // sin efecto
  return out;
}

export function triggerReport(bluetooth, left, right) {
  const common = new Uint8Array(47);
  common[0] = (right ? 0x04 : 0) | (left ? 0x08 : 0);
  if (right) common.set(right, 10);
  if (left) common.set(left, 21);
  if (!bluetooth) return { id: 0x02, data: common };
  const data = new Uint8Array(77);
  data[1] = 0x10;
  data.set(common, 2);
  new DataView(data.buffer).setUint32(73, crc32([0xa2, 0x31, ...data.subarray(0, 73)]), true);
  return { id: 0x31, data };
}

// Color de la barra de luz. setup = true libera la luz de la animación de arranque (DualSense por Bluetooth).
export function lightReport(productId, bluetooth, [r, g, b], setup = false) {
  const ds5 = DUALSENSE.includes(productId);
  if (!ds5) {
    if (!bluetooth) {
      const data = new Uint8Array(31);
      data.set([0x02, 0, 0, 0, 0, r, g, b]);
      return { id: 0x05, data };
    }
    const data = new Uint8Array(77);
    data.set([0xc0, 0, 0x02, 0, 0, 0, 0, r, g, b]);
    new DataView(data.buffer).setUint32(73, crc32([0xa2, 0x11, ...data.subarray(0, 73)]), true);
    return { id: 0x11, data };
  }
  const common = new Uint8Array(47);
  if (setup) {
    common[38] = 0x02;
    common[41] = 0x02;
  } else {
    common[1] = 0x04;
    common.set([r, g, b], 44);
  }
  if (!bluetooth) return { id: 0x02, data: common };
  const data = new Uint8Array(77);
  data[1] = 0x10;
  data.set(common, 2);
  new DataView(data.buffer).setUint32(73, crc32([0xa2, 0x31, ...data.subarray(0, 73)]), true);
  return { id: 0x31, data };
}

// Solo por Bluetooth declara el mando el informe completo 0x31 (DualSense) o 0x11 (DS4).
// El tamaño no sirve para distinguirlo: por cable también llega el informe 0x01.
export function isBluetooth(device) {
  const full = DUALSENSE.includes(device.productId) ? 0x31 : 0x11;
  const has = (c) => c.inputReports?.some((r) => r.reportId === full) || c.children?.some(has);
  return !!device.collections?.some(has);
}

export function createSonyPad(onSample) {
  let device = null;
  let latest = null;
  let seen = 0;
  let bluetooth = false;
  let opening = false;
  let stopTimer = 0;
  let color = null;
  let lit = false; // si ya se ha enviado el color a este mando

  async function applyLight(first) {
    if (!device?.opened || !color) return false;
    const send = ({ id, data }) => device.sendReport(id, data);
    try {
      if (first && DUALSENSE.includes(device.productId)) await send(lightReport(device.productId, bluetooth, color, true));
      await send(lightReport(device.productId, bluetooth, color));
      return true;
    } catch {
      return false;
    }
  }

  async function connect() {
    if (!navigator.hid || opening || device?.opened) return;
    opening = true;
    try {
      const supported = (d) => d.vendorId === SONY && [...DUALSENSE, ...DS4].includes(d.productId);
      let devices = (await navigator.hid.getDevices()).filter(supported);
      if (!devices.length) {
        devices = (await navigator.hid.requestDevice({ filters: [{ vendorId: SONY }] })).filter(supported);
      }
      const found = devices[0];
      if (!found) return;
      await found.open();
      found.oninputreport = (e) => {
        const sample = parseReport(found.productId, e.reportId, e.data);
        if (!sample) return;
        latest = sample;
        seen = performance.now();
        if (!lit && e.data.byteLength >= 40) { lit = true; applyLight(true); }
        onSample(sample);
      };
      device = found;
      bluetooth = isBluetooth(found);
      lit = false;
      // Por Bluetooth, pedir el informe de calibración activa los informes completos.
      await found.receiveFeatureReport(DUALSENSE.includes(found.productId) ? 0x05 : 0x02).catch(() => {});
    } catch {
      device = null; // ocupado o desconectado: se reintenta
    } finally {
      opening = false;
    }
  }

  function send(weak, strong) {
    if (!device?.opened) return;
    const { id, data } = rumbleReport(device.productId, bluetooth, weak, strong);
    device.sendReport(id, data).catch(() => {});
  }

  navigator.hid?.addEventListener('disconnect', (e) => {
    if (e.device === device) { device = null; latest = null; }
  });
  navigator.hid?.addEventListener('connect', connect);
  setInterval(connect, 2000);
  connect();

  return {
    // null si el mando no está enviando datos (apagado o fuera de alcance).
    read: () => (latest && performance.now() - seen < 1000 ? latest : null),
    get name() { return device?.productName || 'Mando PlayStation'; },
    // Solo el DualSense tiene gatillos adaptativos. left/right: resultado de triggerEffect o null.
    get adaptive() { return !!device?.opened && DUALSENSE.includes(device.productId); },
    setTriggers(left, right) {
      if (!this.adaptive) return Promise.resolve(false);
      const { id, data } = triggerReport(bluetooth, left, right);
      return device.sendReport(id, data).then(() => true, () => false);
    },
    // rgb: [r, g, b] de 0 a 255. Se recuerda y se vuelve a enviar al reconectar.
    setLight(rgb) {
      color = rgb;
      return applyLight(false);
    },
    rumble(strength, ms = 350) {
      clearTimeout(stopTimer);
      send(strength, strength);
      stopTimer = setTimeout(() => send(0, 0), ms);
    },
  };
}

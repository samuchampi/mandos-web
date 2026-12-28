// Ajustes de la versión web.
import './app.js'; // así esto se ejecuta cuando la app ya está lista
const $ = (selector) => document.querySelector(selector);
$('nav [data-tab=test]').click();
$('#editor').showModal = () => {}; // aquí los botones no se pueden reasignar

// El navegador solo deja pedir el mando HID tras un clic; la app lo recoge sola.
const sony = $('#sony');
if (!navigator.hid) sony.hidden = true;
sony.onclick = async () => {
  try {
    await navigator.hid.requestDevice({ filters: [{ vendorId: 0x054c }] });
  } catch {
    sony.textContent = 'No disponible aquí: abre la web en Chrome o Edge';
  }
};

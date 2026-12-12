// Asistente para enlazar las citas con Google Calendar (pestaña de Ajustes).
import { api } from '/js/comun.js';

const $ = (id) => document.getElementById(id);
const MS_AVISO_COPIADO = 2000;
const MS_AVISO = 4000;
const MS_AVISO_ERROR = 12000;

function marcarPaso(id, { hecho, bloqueado = false }) {
  $(id).classList.toggle('es-hecho', hecho);
  $(id).classList.toggle('es-bloqueado', bloqueado);
}

function pintarEtiqueta(texto, clase) {
  const etiqueta = $('agenda-estado');
  etiqueta.textContent = texto;
  etiqueta.className = `agenda__estado${clase ? ` ${clase}` : ''}`;
}

function pintar(estado) {
  const { credencial, correo, error, calendario, conectado } = estado;
  $('agenda-clave-texto').textContent = credencial
    ? 'La clave está puesta en el servidor.'
    : (error ?? 'Todavía no está puesta. Hay que crearla en Google y pegarla en Railway.');
  $('agenda-ayuda').open = !credencial;
  $('agenda-correo').textContent = correo ?? '(aparecerá aquí cuando la clave esté puesta)';
  $('agenda-copiar').hidden = !correo;
  $('agenda-calendario').value = calendario ?? '';
  for (const id of ['agenda-calendario', 'agenda-guardar']) $(id).disabled = !credencial;
  $('agenda-sincronizar').hidden = !conectado;
  $('agenda-desconectar').hidden = !calendario;

  marcarPaso('agenda-paso-1', { hecho: credencial });
  marcarPaso('agenda-paso-2', { hecho: conectado, bloqueado: !credencial });
  marcarPaso('agenda-paso-3', { hecho: conectado, bloqueado: !credencial });
  if (conectado) pintarEtiqueta('Conectado', 'es-conectado');
  else if (error) pintarEtiqueta('Clave no válida', 'es-aviso');
  else pintarEtiqueta(credencial ? 'Falta elegir el calendario' : 'Sin conectar', '');
}

let temporizador = null;

/** Aviso flotante del panel. Los errores duran más: suelen traer instrucciones. */
function mensaje(texto, esError = false) {
  const caja = $('aviso-panel');
  caja.textContent = texto;
  caja.className = esError ? 'aviso' : 'aviso aviso--ok';
  caja.hidden = false;
  clearTimeout(temporizador);
  temporizador = setTimeout(() => { caja.hidden = true; }, esError ? MS_AVISO_ERROR : MS_AVISO);
}

async function pedir(ruta, opciones) {
  try {
    return await api(ruta, opciones);
  } catch (err) {
    mensaje(err.message, true);
    return null;
  }
}

async function cargar() {
  const estado = await api('/api/admin/google-calendar').catch(() => null);
  if (estado) pintar(estado);
}

async function guardar(evento) {
  evento.preventDefault();
  const boton = $('agenda-guardar');
  boton.disabled = true;
  boton.textContent = 'Probando la conexión…';
  const estado = await pedir('/api/admin/google-calendar', {
    metodo: 'PUT', cuerpo: { calendario: $('agenda-calendario').value },
  });
  boton.textContent = 'Guardar y probar la conexión';
  boton.disabled = false;
  if (!estado) return;
  pintar(estado);
  mensaje('Conectado. Las citas nuevas se anotarán en ese calendario.');
}

async function sincronizar() {
  const boton = $('agenda-sincronizar');
  boton.disabled = true;
  const resultado = await pedir('/api/admin/google-calendar/sincronizar', { metodo: 'POST' });
  boton.disabled = false;
  if (!resultado) return;
  const resto = resultado.pendientes > 0 ? ' Quedan más: pulsa otra vez.' : '';
  mensaje(resultado.anotadas === 0
    ? 'No había citas pendientes de pasar al calendario.'
    : `Citas pasadas al calendario: ${resultado.anotadas}.${resto}`);
}

async function desconectar() {
  if (!window.confirm('¿Dejar de anotar las citas en Google Calendar? Los eventos ya anotados se quedan como están.')) return;
  const estado = await pedir('/api/admin/google-calendar', { metodo: 'DELETE' });
  if (estado) pintar(estado);
}

async function copiar() {
  const boton = $('agenda-copiar');
  try {
    await navigator.clipboard.writeText($('agenda-correo').textContent);
    boton.textContent = 'Copiado';
  } catch {
    boton.textContent = 'Selecciónalo y cópialo';
  }
  setTimeout(() => { boton.textContent = 'Copiar'; }, MS_AVISO_COPIADO);
}

$('form-agenda').addEventListener('submit', guardar);
$('agenda-sincronizar').addEventListener('click', sincronizar);
$('agenda-desconectar').addEventListener('click', desconectar);
$('agenda-copiar').addEventListener('click', copiar);
// El estado se pide al abrir la pestaña de ajustes (requiere sesión iniciada).
document.querySelector('[data-pestana="ajustes"]').addEventListener('click', cargar);

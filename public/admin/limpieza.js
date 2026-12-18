// Tiempos de limpieza y preparación (pestaña de Ajustes): matriz editable por
// pareja de masajes, intervalo entre horas y limpieza de cierre. El cálculo de
// las horas vive en el servidor; aquí solo se editan y se guardan los valores.
import { api, el, fechaLarga } from '/js/comun.js';

const $ = (id) => document.getElementById(id);
const MS_AVISO = 4000;
const MS_AVISO_ERROR = 12000;
const MAX_MINUTOS = 240;

let estado = null; // lo último que devolvió el servidor
let vista = 'limpieza'; // 'limpieza' | 'separacion'
let temporizador = null;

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

const etiquetaDe = (tipo) => `${tipo.nombre} · ${tipo.duracion} min`;
const nombreDeMasaje = ({ servicio, duracion }) => {
  const tipo = estado.tipos.find((t) => t.servicio === servicio);
  return `${tipo?.nombre ?? 'Masaje'} · ${duracion} min`;
};

/** Lo que hay escrito ahora mismo en la tabla (también lo que aún no se ha guardado). */
function matrizEscrita() {
  const matriz = {};
  for (const campo of document.querySelectorAll('#limpieza-tabla input[data-anterior]')) {
    matriz[campo.dataset.anterior] = { ...matriz[campo.dataset.anterior], [campo.dataset.siguiente]: Number(campo.value) };
  }
  return matriz;
}

function celda(anterior, siguiente, minutos) {
  const nombre = `Limpieza entre ${etiquetaDe(anterior)} y ${etiquetaDe(siguiente)}, en minutos`;
  if (vista === 'separacion') {
    return el('td', { class: 'matriz__total', 'aria-label': `De inicio a inicio: ${anterior.duracion + minutos} minutos` },
      el('strong', { text: String(anterior.duracion + minutos) }),
      el('small', { text: `${anterior.duracion} + ${minutos}` }));
  }
  return el('td', {},
    el('input', {
      type: 'number', min: '0', max: String(MAX_MINUTOS), step: '5', inputmode: 'numeric', required: true,
      value: String(minutos), 'aria-label': nombre, 'data-anterior': anterior.clave, 'data-siguiente': siguiente.clave,
    }));
}

function pintarTabla(matriz) {
  const { tipos } = estado;
  const cabecera = el('tr', {},
    el('th', { scope: 'col', class: 'matriz__esquina' },
      el('span', { text: 'Masaje anterior' }), el('span', { 'aria-hidden': 'true', text: '↓' }),
      el('span', { text: 'Siguiente' }), el('span', { 'aria-hidden': 'true', text: '→' })),
    tipos.map((tipo) => el('th', { scope: 'col' }, tipo.nombre, el('small', { text: `${tipo.duracion} min` }))));
  const filas = tipos.map((anterior) => el('tr', {},
    el('th', { scope: 'row' }, anterior.nombre, el('small', { text: `dura ${anterior.duracion} min` })),
    tipos.map((siguiente) => celda(anterior, siguiente, matriz[anterior.clave]?.[siguiente.clave] ?? estado.defecto))));
  $('limpieza-tabla').replaceChildren(el('thead', {}, cabecera), el('tbody', {}, filas));
  $('limpieza-pie').textContent = vista === 'separacion'
    ? 'Minutos desde que empieza un masaje hasta que puede empezar el siguiente: su duración más la limpieza. Para cambiarlos, vuelve a «Limpieza y preparación».'
    : 'Minutos de limpieza y preparación de la sala entre el final de un masaje y el principio del siguiente.';
}

function pintarAvisos(avisos) {
  const caja = $('limpieza-avisos');
  caja.hidden = avisos.length === 0;
  caja.replaceChildren(
    el('p', {}, el('strong', { text: 'Citas ya reservadas que quedan demasiado juntas con estos tiempos.' }),
      ' No se han cambiado ni cancelado: revísalas tú.'),
    el('ul', {}, avisos.map((a) => el('li', {
      text: `${fechaLarga(a.fecha)}: entre la cita de las ${a.anterior.hora} (${nombreDeMasaje(a.anterior)}) y la de las ${a.siguiente.hora} (${nombreDeMasaje(a.siguiente)}) faltan ${a.faltan} minutos.`,
    }))));
}

function pintar(datos) {
  estado = datos;
  $('limpieza-intervalo').replaceChildren(...datos.intervalos.map((n) => el('option', {
    value: String(n), selected: n === datos.intervalo, text: `Cada ${n} minutos`,
  })));
  $('limpieza-cierre').value = datos.cierre;
  $('limpieza-defecto').value = datos.defecto;
  pintarTabla(datos.matriz);
  pintarAvisos(datos.avisos);
}

function cambiarVista(nueva) {
  if (!estado || nueva === vista) return;
  // Al pasar a los totales se conserva lo escrito, aunque esté sin guardar.
  const matriz = vista === 'limpieza' ? matrizEscrita() : estado.matriz;
  estado = { ...estado, matriz };
  vista = nueva;
  for (const boton of document.querySelectorAll('[data-limpieza-vista]')) {
    boton.setAttribute('aria-pressed', String(boton.dataset.limpiezaVista === vista));
  }
  pintarTabla(matriz);
}

async function cargar() {
  const datos = await api('/api/admin/limpieza').catch(() => null);
  if (datos) pintar(datos);
}

async function guardar(evento) {
  evento.preventDefault();
  if (!estado) return;
  const form = evento.currentTarget;
  if (!form.reportValidity()) return;
  const boton = $('limpieza-guardar');
  boton.disabled = true;
  const datos = await pedir('/api/admin/limpieza', {
    metodo: 'PUT',
    cuerpo: {
      matriz: vista === 'limpieza' ? matrizEscrita() : estado.matriz,
      intervalo: Number($('limpieza-intervalo').value),
      cierre: Number($('limpieza-cierre').value),
      defecto: Number($('limpieza-defecto').value),
    },
  });
  boton.disabled = false;
  if (!datos) return;
  pintar(datos);
  mensaje(datos.avisos.length > 0
    ? 'Tiempos guardados. Hay citas ya reservadas que no encajan: míralas abajo.'
    : 'Tiempos guardados. Las horas de la web ya se calculan con ellos.', datos.avisos.length > 0);
}

async function restaurar() {
  const seguro = window.confirm(
    '¿Volver a los tiempos de limpieza de partida?\n' +
    'Se pierden los cambios que hayas hecho en la tabla, el intervalo y la limpieza de cierre. Las citas ya reservadas no se tocan.',
  );
  if (!seguro) return;
  const datos = await pedir('/api/admin/limpieza/restaurar', { metodo: 'POST' });
  if (!datos) return;
  pintar(datos);
  mensaje('Tiempos de limpieza restaurados.');
}

$('form-limpieza').addEventListener('submit', guardar);
$('limpieza-restaurar').addEventListener('click', restaurar);
for (const boton of document.querySelectorAll('[data-limpieza-vista]')) {
  boton.addEventListener('click', () => cambiarVista(boton.dataset.limpiezaVista));
}
// Se pide al abrir la pestaña de ajustes (requiere sesión iniciada).
document.querySelector('[data-pestana="ajustes"]').addEventListener('click', cargar);

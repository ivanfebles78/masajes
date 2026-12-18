// Calendario del panel: horario de cada día del mes, con la opción de darle a
// un día concreto un horario propio distinto del semanal.
import { api, el, fechaISO, fechaLarga, mayuscula } from '/js/comun.js';

const $ = (id) => document.getElementById(id);
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const TRAMO_DEL_DIA = 'manana'; // la fila donde el servidor guarda el único tramo del día

let ayuda = { intentar: async (f) => f(), avisar: () => {} };
let visible = null; // { anio, mes }
let dias = [];
let elegido = null; // fecha en edición

export function iniciarCalendario(utilidades) {
  ayuda = utilidades;
  const hoy = new Date();
  visible = { anio: hoy.getFullYear(), mes: hoy.getMonth() + 1 };
  $('cal-anterior').addEventListener('click', () => mover(-1));
  $('cal-siguiente').addEventListener('click', () => mover(1));
}

function mover(paso) {
  const fecha = new Date(Date.UTC(visible.anio, visible.mes - 1 + paso, 1));
  visible = { anio: fecha.getUTCFullYear(), mes: fecha.getUTCMonth() + 1 };
  elegido = null;
  cargarCalendario();
}

/** «09:00–19:00» uniendo los tramos seguidos; «Cerrado» si no abre. */
function resumen(dia) {
  if (dia.cerrado_por_bloqueo) return 'Cerrado';
  const abiertos = dia.tramos.filter((t) => t.activo).sort((a, b) => a.inicio.localeCompare(b.inicio));
  const unidos = [];
  for (const t of abiertos) {
    const ultimo = unidos.at(-1);
    if (ultimo && t.inicio <= ultimo.fin) unidos[unidos.length - 1] = { inicio: ultimo.inicio, fin: t.fin > ultimo.fin ? t.fin : ultimo.fin };
    else unidos.push({ inicio: t.inicio, fin: t.fin });
  }
  return unidos.length > 0 ? unidos.map((t) => `${t.inicio}–${t.fin}`).join(' · ') : 'Cerrado';
}

function celda(dia) {
  const texto = resumen(dia);
  const numero = Number(dia.fecha.slice(8));
  return el('button', {
    type: 'button',
    class: `cal__dia${texto === 'Cerrado' ? ' es-cerrado' : ''}${dia.propio ? ' es-propio' : ''}`,
    'aria-pressed': String(elegido === dia.fecha),
    'aria-label': `${fechaLarga(dia.fecha)}: ${texto}${dia.propio ? ' (horario propio)' : ''}`,
    onclick: () => { elegido = dia.fecha; pintar(); },
  },
  el('span', { class: 'cal__numero', text: String(numero) }),
  el('span', { class: 'cal__horas', text: texto }),
  dia.citas > 0 ? el('span', { class: 'cal__citas', text: `${dia.citas} ${dia.citas === 1 ? 'cita' : 'citas'}` }) : null);
}

/** Apertura y cierre del día: une los tramos abiertos que tuviera guardados. */
function tramoDe(dia) {
  const abiertos = dia.tramos.filter((t) => t.activo);
  if (abiertos.length === 0) {
    const base = dia.tramos.find((t) => t.turno === TRAMO_DEL_DIA) ?? { inicio: '09:00', fin: '21:00' };
    return { inicio: base.inicio, fin: base.fin, activo: false };
  }
  return { inicio: abiertos.map((t) => t.inicio).sort()[0], fin: abiertos.map((t) => t.fin).sort().at(-1), activo: true };
}

function editorDeTramo(tramo) {
  const activo = el('input', { type: 'checkbox', checked: tramo.activo });
  const inicio = el('input', { type: 'time', value: tramo.inicio, step: '300', 'aria-label': 'Apertura' });
  const fin = el('input', { type: 'time', value: tramo.fin, step: '300', 'aria-label': 'Cierre' });
  const nodo = el('div', { class: `turno-edit turno-edit--dia${tramo.activo ? '' : ' es-inactivo'}` },
    el('label', { class: 'turno-edit__activo' }, activo, el('span', { class: 'turno-edit__nombre turno-edit__nombre--visible', text: 'Abierto' })),
    inicio, el('span', { class: 'turno-edit__guion', 'aria-hidden': 'true', text: '–' }), fin);
  activo.addEventListener('change', () => nodo.classList.toggle('es-inactivo', !activo.checked));
  return { nodo, leer: () => ({ turno: TRAMO_DEL_DIA, activo: activo.checked, inicio: inicio.value, fin: fin.value }) };
}

function editorDelDia(dia) {
  const editor = editorDeTramo(tramoDe(dia));
  const guardar = async (cuerpo, metodo, mensaje) => {
    const hecho = await ayuda.intentar(async () => {
      await api(`/api/admin/calendario/${dia.fecha}`, { metodo, cuerpo });
      return true;
    });
    if (!hecho) return;
    ayuda.avisar(mensaje);
    await cargarCalendario();
  };
  return el('div', { class: 'tarjeta cal__editor' },
    el('h2', { text: mayuscula(`${fechaLarga(dia.fecha)} de ${dia.fecha.slice(0, 4)}`) }),
    el('p', { class: 'nota', text: dia.propio
      ? 'Este día tiene un horario propio.'
      : 'Este día sigue el horario semanal. Cámbialo aquí solo para este día.' }),
    dia.cerrado_por_bloqueo ? el('p', { class: 'aviso', text: 'Este día está en «Días cerrados»: no se ofrece aunque le pongas horario.' }) : null,
    dia.citas > 0 ? el('p', { class: 'nota', text: `Ya tiene ${dia.citas} ${dia.citas === 1 ? 'cita reservada' : 'citas reservadas'}: cambiar el horario no las cancela.` }) : null,
    editor.nodo,
    el('div', { class: 'sec__botones' },
      el('button', {
        type: 'button', class: 'boton boton--bermellon', text: 'Guardar este día',
        onclick: () => guardar({ horario: [editor.leer()] }, 'PUT', 'Horario del día guardado.'),
      }),
      el('button', {
        type: 'button', class: 'boton-mini', text: 'Cerrar este día',
        onclick: () => guardar({ horario: [{ ...editor.leer(), activo: false }] }, 'PUT', 'Día cerrado.'),
      }),
      dia.propio ? el('button', {
        type: 'button', class: 'boton-mini boton-mini--neutro', text: 'Volver al horario semanal',
        onclick: () => guardar(undefined, 'DELETE', 'El día vuelve a seguir el horario semanal.'),
      }) : null));
}

function pintar() {
  const { anio, mes } = visible;
  $('cal-titulo').textContent = `${mayuscula(MESES[mes - 1])} ${anio}`;
  const hueco = (new Date(Date.UTC(anio, mes - 1, 1)).getUTCDay() + 6) % 7;
  $('cal-dias').replaceChildren(...Array.from({ length: hueco }, () => el('span')), ...dias.map(celda));
  const dia = dias.find((d) => d.fecha === elegido);
  $('cal-editor').replaceChildren(dia ? editorDelDia(dia) : el('p', { class: 'nota', text: 'Pulsa un día para cambiar su horario.' }));
}

export async function cargarCalendario() {
  const { anio, mes } = visible;
  const datos = await ayuda.intentar(() => api(`/api/admin/calendario?mes=${fechaISO(anio, mes, 1).slice(0, 7)}`));
  if (!datos) return;
  dias = datos.dias;
  pintar();
}

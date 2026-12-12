// Utilidades compartidas por la web pública y el panel.
import { idiomaValido, traducir } from './textos.js';

/** Idioma de la página, tomado de <html lang>. El panel está siempre en español. */
export const idioma = idiomaValido(document.documentElement.lang);

/** Texto fijo en el idioma de la página. */
export function t(clave, variables) {
  return traducir(idioma, clave, variables);
}

export class ErrorApi extends Error {
  constructor(mensaje, status, campo) {
    super(mensaje);
    this.status = status;
    this.campo = campo ?? null;
  }
}

/** Llama a la API y devuelve `data`; lanza ErrorApi con el mensaje del servidor. */
export async function api(ruta, { metodo = 'GET', cuerpo } = {}) {
  let respuesta;
  try {
    respuesta = await fetch(ruta, {
      method: metodo,
      headers: cuerpo ? { 'Content-Type': 'application/json' } : undefined,
      body: cuerpo ? JSON.stringify(cuerpo) : undefined,
      credentials: 'same-origin',
    });
  } catch {
    throw new ErrorApi(t('error.conexion'), 0);
  }
  const json = await respuesta.json().catch(() => null);
  if (!respuesta.ok || !json?.ok) {
    throw new ErrorApi(json?.error ?? t('error.generico'), respuesta.status, json?.campo);
  }
  return json.data ?? null;
}

/** Crea un elemento con atributos y hijos sin usar innerHTML. */
export function el(etiqueta, atributos = {}, ...hijos) {
  const nodo = document.createElement(etiqueta);
  for (const [clave, valor] of Object.entries(atributos)) {
    if (valor === false || valor === null || valor === undefined) continue;
    if (clave === 'class') nodo.className = valor;
    else if (clave === 'text') nodo.textContent = valor;
    else if (clave.startsWith('on')) nodo.addEventListener(clave.slice(2), valor);
    else if (valor === true) nodo.setAttribute(clave, '');
    else nodo.setAttribute(clave, valor);
  }
  for (const hijo of hijos.flat()) {
    if (hijo !== null && hijo !== undefined && hijo !== false) nodo.append(hijo);
  }
  return nodo;
}

/**
 * Escribe el nombre del salón. «PausatZen» se compone como logotipo: la «t»
 * se dibuja como un «+» (los lectores de pantalla leen el nombre normal).
 */
export function pintarNombre(nodo, nombre) {
  const esLogotipo = nombre.toLowerCase() === 'pausatzen';
  nodo.classList.toggle('es-logotipo', esLogotipo);
  if (!esLogotipo) {
    nodo.textContent = nombre;
    return;
  }
  nodo.replaceChildren(
    el('span', { class: 'solo-lector', text: 'PausatZen' }),
    el('span', { 'aria-hidden': 'true' }, 'Pausa', el('span', { class: 'marca__t', text: '+' }), 'Zen'));
}

// Nombres en español para el panel de administración.
export const DIAS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
export const NOMBRE_TURNO = { manana: 'Mañana', mediodia: 'Mediodía', tarde: 'Tarde' };
export const NOMBRE_CANAL = { email: 'Correo', whatsapp: 'WhatsApp', sms: 'SMS' };

function aUTC(fecha) {
  const [a, m, d] = fecha.split('-').map(Number);
  return new Date(Date.UTC(a, m - 1, d));
}

/** 1 = lunes … 7 = domingo. */
export function diaSemana(fecha) {
  const dia = aUTC(fecha).getUTCDay();
  return dia === 0 ? 7 : dia;
}

/** Fecha larga en español (panel de administración). */
export function fechaLarga(fecha) {
  return new Intl.DateTimeFormat('es-ES', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' })
    .format(aUTC(fecha));
}

const formatoEuros = (decimales) => new Intl.NumberFormat('es-ES', {
  style: 'currency', currency: 'EUR', minimumFractionDigits: decimales, maximumFractionDigits: decimales,
});
const EUROS_REDONDOS = formatoEuros(0);
const EUROS_CON_CENTIMOS = formatoEuros(2);

/** 5500 → «55 €»; 6250 → «62,50 €». */
export function euros(centimos) {
  return (centimos % 100 === 0 ? EUROS_REDONDOS : EUROS_CON_CENTIMOS).format(centimos / 100);
}

/**
 * Nombre de un masaje. Los fijos se traducen; los tratamientos añadidos desde
 * el panel llevan el nombre que les puso el administrador.
 * @param {{id: string, nombre: string, extra?: boolean}[]} servicios lista de /api/info
 */
export function nombreServicio(servicios, id) {
  const servicio = (servicios ?? []).find((s) => s.id === id);
  return servicio?.extra ? servicio.nombre : t(`servicio.${id}`);
}

export function mayuscula(texto) {
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

export function fechaISO(anio, mes, dia) {
  return `${anio}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
}

// Editor web del panel: secciones de la página (texto, foto o vídeo, orden) y precios.
import { api, el, ErrorApi } from '/js/comun.js';

const $ = (id) => document.getElementById(id);
const MB = 1024 * 1024;
const MAX_FICHERO = 30 * MB;
const SIN_MEDIO = Object.freeze({ tipo: '', url: '' });
const IDIOMAS_EXTRA = Object.freeze([{ codigo: 'en', nombre: 'English' }, { codigo: 'eu', nombre: 'Euskara' }]);

let ayuda = { intentar: async (f) => f(), avisar: () => {}, alCambiarTratamientos: () => {} };
let abiertas = new Set(); // ids de las tarjetas desplegadas, para conservarlas al recargar

/** El panel pasa aquí sus utilidades de avisos y de control de sesión caducada. */
export function iniciarEditor(utilidades) {
  ayuda = utilidades;
  $('form-precios').addEventListener('submit', guardarPrecios);
  $('form-tratamiento').addEventListener('submit', anadirTratamiento);
}

/* ---------- Foto o vídeo ---------- */
async function subirFichero(fichero) {
  if (fichero.size > MAX_FICHERO) throw new ErrorApi('El fichero pesa demasiado (máximo 30 MB para vídeos y 5 MB para fotos).', 413);
  const respuesta = await fetch('/api/admin/medios', {
    method: 'POST',
    headers: { 'Content-Type': 'application/octet-stream' },
    body: fichero,
    credentials: 'same-origin',
  });
  const json = await respuesta.json().catch(() => null);
  if (!respuesta.ok || !json?.ok) throw new ErrorApi(json?.error ?? 'No se pudo subir el fichero.', respuesta.status);
  return json.data;
}

function vistaPrevia(medio) {
  if (medio.tipo === 'imagen') return el('img', { class: 'medio__vista', src: medio.url, alt: 'Foto actual' });
  if (medio.tipo === 'video') return el('video', { class: 'medio__vista', src: medio.url, controls: true, muted: true, preload: 'metadata' });
  if (medio.tipo === 'enlace') return el('p', { class: 'medio__enlace', text: `Vídeo enlazado: ${medio.url}` });
  return el('p', { class: 'medio__vacio', text: 'Sin foto ni vídeo.' });
}

/**
 * Bloque para elegir la foto o el vídeo de una sección.
 * @returns {{ nodo: HTMLElement, valor: () => {tipo: string, url: string} }}
 */
function selectorDeMedio(inicial) {
  let medio = inicial;
  const vista = el('div', { class: 'medio__caja' }, vistaPrevia(medio));
  const estado = el('p', { class: 'medio__estado', role: 'status' });
  const cambiar = (nuevo, mensaje) => {
    medio = nuevo;
    vista.replaceChildren(vistaPrevia(medio));
    estado.textContent = mensaje;
  };

  const fichero = el('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp,image/avif,video/mp4,video/webm', class: 'medio__fichero' });
  fichero.addEventListener('change', async () => {
    const elegido = fichero.files[0];
    if (!elegido) return;
    estado.textContent = 'Subiendo…';
    try {
      const subido = await subirFichero(elegido);
      cambiar({ tipo: subido.tipo, url: subido.url }, 'Subido. Pulsa «Guardar» para publicarlo.');
    } catch (err) {
      estado.textContent = err.message;
    }
    fichero.value = '';
  });

  const enlace = el('input', { type: 'url', placeholder: 'https://www.youtube.com/watch?v=…', 'aria-label': 'Enlace de YouTube o Vimeo' });
  const usarEnlace = el('button', {
    type: 'button', class: 'boton-mini boton-mini--neutro', text: 'Usar enlace',
    onclick: () => {
      if (!enlace.value.trim()) return;
      cambiar({ tipo: 'enlace', url: enlace.value.trim() }, 'Enlace puesto. Pulsa «Guardar» para publicarlo.');
      enlace.value = '';
    },
  });
  const quitar = el('button', {
    type: 'button', class: 'boton-mini', text: 'Quitar',
    onclick: () => cambiar(SIN_MEDIO, 'Quitado. Pulsa «Guardar» para publicarlo.'),
  });

  const nodo = el('fieldset', { class: 'medio' },
    el('legend', { text: 'Foto o vídeo (opcional)' }),
    vista,
    el('div', { class: 'medio__acciones' },
      el('label', { class: 'medio__subir' }, 'Subir foto o vídeo', fichero),
      quitar),
    el('div', { class: 'medio__acciones' }, enlace, usarEnlace),
    el('p', { class: 'nota', text: 'Fotos JPG, PNG, WebP o AVIF de hasta 5 MB; vídeos MP4 o WebM de hasta 30 MB, o un enlace de YouTube o Vimeo.' }),
    estado);
  return { nodo, valor: () => medio };
}

/* ---------- Formulario de una sección ---------- */
let contador = 0;

/**
 * Campos comunes a todas las secciones.
 * @returns {{ nodos: HTMLElement[], leer: () => object }}
 */
function camposDeSeccion(seccion) {
  contador += 1;
  const id = (campo) => `sec-${contador}-${campo}`;
  const antetitulo = el('input', { id: id('ante'), type: 'text', maxlength: '80', value: seccion.antetitulo });
  const titulo = el('input', { id: id('titulo'), type: 'text', maxlength: '160', value: seccion.titulo, required: true });
  const texto = el('textarea', { id: id('texto'), rows: '9', maxlength: '6000' });
  texto.value = seccion.texto;
  const medio = selectorDeMedio({ tipo: seccion.media_tipo, url: seccion.media_url });
  const visible = el('input', { type: 'checkbox', checked: seccion.visible });
  const traducciones = IDIOMAS_EXTRA.map(({ codigo, nombre }) => {
    const previo = seccion.traducciones?.[codigo] ?? { antetitulo: '', titulo: '', texto: '' };
    const ante = el('input', { id: id(`${codigo}-ante`), type: 'text', maxlength: '80', value: previo.antetitulo, lang: codigo });
    const tit = el('input', { id: id(`${codigo}-titulo`), type: 'text', maxlength: '160', value: previo.titulo, lang: codigo });
    const txt = el('textarea', { id: id(`${codigo}-texto`), rows: '7', maxlength: '6000', lang: codigo });
    txt.value = previo.texto;
    const nodo = el('details', { class: 'traduccion' },
      el('summary', { text: `${nombre}${previo.titulo || previo.texto ? '' : ' (sin traducir: se muestra en español)'}` }),
      el('div', { class: 'campo' }, el('label', { for: id(`${codigo}-ante`), text: 'Texto pequeño sobre el título' }), ante),
      el('div', { class: 'campo' }, el('label', { for: id(`${codigo}-titulo`), text: 'Título' }), tit),
      el('div', { class: 'campo' }, el('label', { for: id(`${codigo}-texto`), text: 'Contenido' }), txt));
    return { codigo, nodo, leer: () => ({ antetitulo: ante.value, titulo: tit.value, texto: txt.value }) };
  });

  const nodos = [
    el('div', { class: 'campo' }, el('label', { for: id('ante'), text: 'Texto pequeño sobre el título (opcional)' }), antetitulo),
    el('div', { class: 'campo' }, el('label', { for: id('titulo'), text: 'Título' }), titulo),
    el('div', { class: 'campo' }, el('label', { for: id('texto'), text: 'Contenido' }), texto),
    medio.nodo,
    el('fieldset', { class: 'traducciones' }, el('legend', { text: 'Otros idiomas' }), traducciones.map((tr) => tr.nodo)),
    seccion.ocultable === false ? null : el('label', { class: 'casilla' }, visible, 'Visible en la web'),
  ];
  const leer = () => ({
    antetitulo: antetitulo.value,
    titulo: titulo.value,
    texto: texto.value,
    media_tipo: medio.valor().tipo,
    media_url: medio.valor().url,
    visible: seccion.ocultable === false ? true : visible.checked,
    traducciones: Object.fromEntries(traducciones.map((tr) => [tr.codigo, tr.leer()])),
  });
  return { nodos, leer };
}

async function guardarSeccion(seccion, datos) {
  const hecho = await ayuda.intentar(async () => {
    await api(`/api/admin/secciones/${seccion.id}`, { metodo: 'PUT', cuerpo: datos });
    return true;
  });
  if (!hecho) return;
  ayuda.avisar('Guardado. Ya se ve en la web.');
  await cargarEditor();
}

async function borrarSeccion(seccion) {
  if (!window.confirm(`¿Borrar la sección «${seccion.titulo}»? No se puede deshacer.`)) return;
  const hecho = await ayuda.intentar(async () => {
    await api(`/api/admin/secciones/${seccion.id}`, { metodo: 'DELETE' });
    return true;
  });
  if (!hecho) return;
  ayuda.avisar('Sección borrada.');
  await cargarEditor();
}

async function mover(principales, indice, paso) {
  const ids = principales.map((s) => s.id);
  const destino = indice + paso;
  const orden = ids.map((id, i) => (i === indice ? ids[destino] : i === destino ? ids[indice] : id));
  const hecho = await ayuda.intentar(async () => {
    await api('/api/admin/secciones/orden', { metodo: 'PUT', cuerpo: { ids: orden } });
    return true;
  });
  if (hecho) await cargarEditor();
}

function botonMover(texto, etiqueta, activo, accion) {
  return el('button', {
    type: 'button', class: 'sec__mover', disabled: !activo, 'aria-label': etiqueta, text: texto,
    onclick: (evento) => { evento.preventDefault(); evento.stopPropagation(); accion(); },
  });
}

function tarjeta(seccion, principales) {
  const indice = principales.findIndex((s) => s.id === seccion.id);
  const campos = camposDeSeccion(seccion);
  const formulario = el('form', { class: 'sec__form', novalidate: true }, campos.nodos,
    el('div', { class: 'sec__botones' },
      el('button', { type: 'submit', class: 'boton boton--bermellon', text: 'Guardar' }),
      seccion.borrable ? el('button', { type: 'button', class: 'boton-mini', text: 'Borrar sección', onclick: () => borrarSeccion(seccion) }) : null));
  formulario.addEventListener('submit', (evento) => {
    evento.preventDefault();
    guardarSeccion(seccion, campos.leer());
  });

  const flechas = seccion.movible ? el('span', { class: 'sec__flechas' },
    botonMover('↑', `Subir «${seccion.titulo}»`, indice > 0 && principales[indice - 1].movible, () => mover(principales, indice, -1)),
    botonMover('↓', `Bajar «${seccion.titulo}»`, indice < principales.length - 1, () => mover(principales, indice, 1))) : null;

  const caja = el('details', { class: `sec${seccion.dentro_de ? ' sec--hija' : ''}${seccion.visible ? '' : ' sec--oculta'}`, open: abiertas.has(seccion.id) },
    el('summary', {},
      el('span', { class: 'sec__tipo', text: seccion.nombre }),
      el('span', { class: 'sec__titulo', text: seccion.titulo.replaceAll('*', '') }),
      seccion.visible ? null : el('span', { class: 'etiqueta etiqueta--simulado', text: 'Oculta' }),
      flechas),
    formulario);
  caja.addEventListener('toggle', () => {
    abiertas = new Set(caja.open ? [...abiertas, seccion.id] : [...abiertas].filter((id) => id !== seccion.id));
  });
  return caja;
}

function formularioNueva(principales) {
  const campos = camposDeSeccion({ antetitulo: '', titulo: '', texto: '', media_tipo: '', media_url: '', visible: true });
  const posicion = el('select', { id: 'nueva-posicion' },
    principales.map((s) => el('option', { value: String(s.id), text: `Después de: ${s.titulo.replaceAll('*', '')} (${s.nombre})` })));
  posicion.value = String(principales.at(-1)?.id ?? '');
  const formulario = el('form', { class: 'sec__form', novalidate: true }, campos.nodos,
    el('div', { class: 'campo' }, el('label', { for: 'nueva-posicion', text: 'Posición en la página' }), posicion),
    el('button', { type: 'submit', class: 'boton boton--bermellon', text: 'Añadir sección' }));
  formulario.addEventListener('submit', async (evento) => {
    evento.preventDefault();
    const hecho = await ayuda.intentar(async () => {
      await api('/api/admin/secciones', { metodo: 'POST', cuerpo: { ...campos.leer(), despues_de: Number(posicion.value) } });
      return true;
    });
    if (!hecho) return;
    ayuda.avisar('Sección añadida. Ya se ve en la web.');
    await cargarEditor();
  });
  return el('details', { class: 'sec sec--nueva' },
    el('summary', {}, el('span', { class: 'sec__titulo', text: '+ Añadir una sección nueva' })),
    formulario);
}

export async function cargarEditor() {
  const datos = await ayuda.intentar(() => api('/api/admin/secciones'));
  if (!datos) return;
  contador = 0;
  const principales = datos.secciones.filter((s) => s.dentro_de === null);
  const tarjetas = principales.flatMap((s) => [
    tarjeta(s, principales),
    ...datos.secciones.filter((h) => h.dentro_de !== null && h.dentro_de === s.clave).map((h) => tarjeta(h, principales)),
  ]);
  $('lista-secciones').replaceChildren(...tarjetas, formularioNueva(principales));
}

/* ---------- Precios ---------- */
function filaPrecio(producto) {
  const id = `precio-${producto.id}`;
  return el('div', { class: 'precio' },
    el('label', { for: id }, producto.nombre, producto.nota ? el('small', { text: producto.nota }) : null),
    el('span', { class: 'precio__campo' },
      el('input', { id, type: 'number', min: '1', max: '2000', step: '0.01', required: true, 'data-producto': producto.id, value: String(producto.precio_cent / 100) }),
      '€'));
}

export async function cargarPrecios() {
  const [precios, tratamientos] = await Promise.all([
    ayuda.intentar(() => api('/api/admin/precios')),
    ayuda.intentar(() => api('/api/admin/tratamientos')),
  ]);
  if (precios) $('lista-precios').replaceChildren(...precios.productos.map(filaPrecio));
  if (tratamientos) pintarTratamientos(tratamientos);
}

/* ---------- Tratamientos añadidos ---------- */
function pintarTratamientos(datos) {
  ayuda.alCambiarTratamientos(datos);
  const filas = datos.tratamientos.map((tratamiento) => el('div', { class: 'tratamiento' },
    el('span', {}, el('strong', { text: tratamiento.nombre }), el('small', { text: `${tratamiento.duracion_min} minutos` })),
    el('button', { type: 'button', class: 'boton-mini', text: 'Quitar', onclick: () => quitarTratamiento(tratamiento) })));
  $('lista-tratamientos').replaceChildren(...(filas.length > 0
    ? filas
    : [el('p', { class: 'nota', text: 'Todavía no has añadido ninguno.' })]));
}

/** Tras añadir o quitar un tratamiento cambian la lista y los precios. */
function refrescarTrasCambio(datos) {
  $('lista-precios').replaceChildren(...datos.productos.map(filaPrecio));
  pintarTratamientos(datos);
}

async function anadirTratamiento(evento) {
  evento.preventDefault();
  const form = evento.currentTarget;
  const campos = Object.fromEntries(new FormData(form));
  const cuerpo = {
    nombre: campos.nombre,
    duracion: Number(campos.duracion),
    precio_cent: Math.round(Number(String(campos.precio).replace(',', '.')) * 100),
    descripcion: campos.descripcion,
  };
  const datos = await ayuda.intentar(() => api('/api/admin/tratamientos', { metodo: 'POST', cuerpo }));
  if (!datos) return;
  form.reset();
  $('nuevo-tratamiento').open = false;
  refrescarTrasCambio(datos);
  ayuda.avisar('Tratamiento añadido. Ya se puede reservar en la web.');
}

async function quitarTratamiento(tratamiento) {
  const pregunta = `¿Quitar «${tratamiento.nombre}»? Dejará de ofrecerse en la web y se borrará su ficha. `
    + 'Las citas ya dadas se conservan, pero los vales de este tratamiento que estén sin usar ya no se podrán reservar online.';
  if (!window.confirm(pregunta)) return;
  const datos = await ayuda.intentar(() => api(`/api/admin/tratamientos/${tratamiento.id}`, { metodo: 'DELETE' }));
  if (!datos) return;
  refrescarTrasCambio(datos);
  ayuda.avisar('Tratamiento quitado.');
}

async function guardarPrecios(evento) {
  evento.preventDefault();
  const precios = [...document.querySelectorAll('[data-producto]')].map((campo) => ({
    id: campo.dataset.producto,
    precio_cent: Math.round(Number(campo.value.replace(',', '.')) * 100),
  }));
  const datos = await ayuda.intentar(() => api('/api/admin/precios', { metodo: 'PUT', cuerpo: { precios } }));
  if (!datos) return;
  $('lista-precios').replaceChildren(...datos.productos.map(filaPrecio));
  ayuda.avisar('Precios guardados. Ya se ven en la web.');
}

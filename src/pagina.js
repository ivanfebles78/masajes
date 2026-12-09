// Genera la portada de la web, en el idioma pedido, a partir de las secciones guardadas.
import { readFileSync } from 'node:fs';
import { enLinea, esc, rico, sinMarcas } from './texto.js';
import { IDIOMAS, NOMBRE_IDIOMA, rutaDeIdioma, traducir } from '../public/js/textos.js';

const leer = (nombre) => readFileSync(new URL(`./plantillas/${nombre}`, import.meta.url), 'utf8');
const PANEL_RESERVA = leer('reserva.html');
const DIALOGO_ELEGIR = leer('elegir.html');
const DOSIER_EMPRESAS = '/docs/pausatzen-empresas.pdf';

const NUMERALES = ['一', '二', '三', '四', '五', '六'];
// «55 €» si el importe es redondo; «62,50 €» si lleva céntimos.
const formatoEuros = (decimales) => new Intl.NumberFormat('es-ES', {
  style: 'currency', currency: 'EUR', minimumFractionDigits: decimales, maximumFractionDigits: decimales,
});
const EUROS_REDONDOS = formatoEuros(0);
const EUROS_CON_CENTIMOS = formatoEuros(2);
const euros = (centimos) => (centimos % 100 === 0 ? EUROS_REDONDOS : EUROS_CON_CENTIMOS).format(centimos / 100);

/** Sustituye las marcas {{clave}} de una plantilla por su texto en el idioma pedido. */
function rellenar(plantilla, idioma) {
  return plantilla.replace(/\{\{([\w.-]+)\}\}/g, (_, clave) => esc(traducir(idioma, clave)));
}

const ancla = (s) => s.clave ?? `seccion-${s.id}`;
const antetitulo = (s, clase = 'antetitulo') => (s.antetitulo ? `<p class="${clase}">${esc(s.antetitulo)}</p>` : '');

/**
 * Foto, vídeo propio o vídeo incrustado de una sección.
 * @param {{decorativo?: boolean, prioritario?: boolean}} [opciones] `decorativo`:
 *   el vídeo se reproduce solo, en silencio y en bucle, como si fuera una foto.
 */
function medio(s, clase, { decorativo = false, prioritario = false } = {}) {
  const url = esc(s.media_url);
  const titulo = esc(sinMarcas(s.titulo));
  if (s.media_tipo === 'imagen') {
    const carga = prioritario ? 'fetchpriority="high"' : 'loading="lazy"';
    return `<img class="${clase}" src="${url}" alt="${titulo}" ${carga} decoding="async">`;
  }
  if (s.media_tipo === 'video') {
    const modo = decorativo ? 'autoplay muted loop playsinline' : 'controls playsinline preload="metadata"';
    return `<video class="${clase}" src="${url}" ${modo} aria-label="${titulo}"></video>`;
  }
  if (s.media_tipo === 'enlace') {
    return `<div class="${clase} marco-video"><iframe src="${url}" title="${titulo}" loading="lazy" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div>`;
  }
  return '';
}

function portada(s, { t }) {
  return `<section class="portada" id="${ancla(s)}" aria-labelledby="titulo-portada">
  <div class="portada__texto">
    ${antetitulo(s)}
    <h1 id="titulo-portada">${enLinea(s.titulo)}</h1>
    <div class="portada__entrada">${rico(s.texto)}</div>
    <div class="portada__acciones">
      <a class="boton boton--bermellon" href="#reservar">${t('portada.reservar')}</a>
      <a class="enlace-flecha" href="#masajes">${t('portada.ver')}</a>
    </div>
  </div>
  <div class="portada__arte">
    <svg class="enso" viewBox="0 0 400 400" role="presentation" aria-hidden="true">
      <path d="M318 96C262 28 150 22 86 88 22 154 26 262 92 322c66 60 172 56 232-10 44-48 54-118 30-176" fill="none" stroke="currentColor" stroke-width="26" stroke-linecap="round"/>
      <path d="M350 130c4 10 6 16 8 26" fill="none" stroke="currentColor" stroke-width="9" stroke-linecap="round" opacity=".55"/>
    </svg>
    ${medio(s, 'portada__foto', { decorativo: true, prioritario: true })}
    <img class="portada__detalle" src="/img/detalle.webp" width="640" height="640" alt="" loading="lazy" decoding="async">
  </div>
</section>`;
}

function tarifas(servicio, { productos, t, idioma }) {
  const filas = productos.filter((p) => p.servicio === servicio).map((p) => {
    const nombre = t(`producto.${p.id}`);
    const nota = p.nota ? `<small>${t(`nota.${p.id}`)}</small>` : '';
    return `<li class="tarifa">
      <div class="tarifa__texto"><span class="tarifa__nombre">${nombre}</span>${nota}</div>
      <span class="tarifa__precio">${esc(euros(p.precio_cent))}</span>
      <button type="button" class="tarifa__anadir" data-producto="${esc(p.id)}" aria-label="${t('tarifa.elegir')}: ${nombre}">${t('tarifa.elegir')}</button>
    </li>`;
  }).join('');
  return `<ul class="tarifas" aria-label="${t('tarifas.de', { servicio: traducir(idioma, `servicio.${servicio}`) })}">${filas}</ul>`;
}

function ficha(s, indice, contexto) {
  const servicio = s.clave.replace('ficha-', '');
  return `<article class="ficha ${indice % 2 === 0 ? 'ficha--grande' : 'ficha--desplazada'}" id="${ancla(s)}">
  ${medio(s, 'ficha__foto')}
  <span class="ficha__numero" aria-hidden="true">${NUMERALES[indice] ?? ''}</span>
  <h3>${enLinea(s.titulo)}</h3>
  ${antetitulo(s, 'ficha__duracion')}
  ${rico(s.texto)}
  ${tarifas(servicio, contexto)}
</article>`;
}

function masajes(s, contexto) {
  const regalo = s.texto.trim()
    ? `<div class="masajes__regalo"><span aria-hidden="true">贈</span><div>${rico(s.texto)}</div></div>`
    : '';
  return `<section class="masajes" id="${ancla(s)}" aria-labelledby="titulo-masajes">
  ${antetitulo(s)}
  <h2 id="titulo-masajes">${enLinea(s.titulo)}</h2>
  <div class="masajes__rejilla">
    ${contexto.hijas.map((h, i) => ficha(h, i, contexto)).join('\n')}
  </div>
  ${regalo}
</section>`;
}

function libre(s) {
  return `<section class="bloque" id="${ancla(s)}" aria-labelledby="titulo-${ancla(s)}">
  <div>
    ${antetitulo(s)}
    <h2 id="titulo-${ancla(s)}">${enLinea(s.titulo)}</h2>
  </div>
  <div class="bloque__texto">
    ${medio(s, 'bloque__media')}
    ${rico(s.texto, 'h3')}
  </div>
</section>`;
}

function franja(s) {
  return `<figure class="franja${s.media_tipo ? '' : ' franja--sin-foto'}" id="${ancla(s)}">
  ${medio(s, 'franja__media', { decorativo: true })}
  <figcaption>
    <p>${enLinea(s.titulo)}</p>
  </figcaption>
</figure>`;
}

/** La política de reservas va plegada justo debajo del agendador. */
function plegable(s) {
  return `<details class="plegable" id="${ancla(s)}">
    <summary><span>${enLinea(s.titulo)}</span></summary>
    <div class="plegable__texto">
      ${medio(s, 'bloque__media')}
      ${rico(s.texto, 'h3')}
    </div>
  </details>`;
}

function empresas(s, { t }) {
  return `<section class="empresas" id="${ancla(s)}" aria-labelledby="titulo-empresas">
  <div class="empresas__texto">
    ${antetitulo(s, 'antetitulo antetitulo--claro')}
    <h2 id="titulo-empresas">${enLinea(s.titulo)}</h2>
    ${rico(s.texto)}
    <a class="boton boton--bermellon" href="${DOSIER_EMPRESAS}" download="PausatZen-empresas.pdf" type="application/pdf">${t('empresas.descargar')}</a>
  </div>
  ${medio(s, 'empresas__media')}
</section>`;
}

const soloDigitos = (telefono) => telefono.replace(/[^\d+]/g, '');

/** Teléfono tal como se enseña: el prefijo de país entre paréntesis, «(+34) 680 72 96 31». */
export const telefonoVisible = (telefono) => telefono.trim().replace(/^\+(\d{1,3})[\s.-]+/, '(+$1) ');

/** «¿Tienes dudas?»: el teléfono del salón, para llamar sin compromiso. */
function llamada(ajustes, t) {
  if (!ajustes.telefono_salon) return '';
  return `<div class="llamada" id="llamada">
      <div>
        <p class="llamada__titulo">${t('llamada.titulo')}</p>
        <p class="nota">${t('llamada.texto')}</p>
      </div>
      <a class="llamada__telefono" href="tel:${esc(soloDigitos(ajustes.telefono_salon))}">${esc(telefonoVisible(ajustes.telefono_salon))}</a>
    </div>`;
}

function reserva(s, { idioma, politica, ajustes, t }) {
  return `<section class="reserva" id="reservar" aria-labelledby="titulo-reserva">
  <div class="reserva__cabecera">
    ${antetitulo(s, 'antetitulo antetitulo--claro')}
    <h2 id="titulo-reserva">${enLinea(s.titulo)}</h2>
    ${rico(s.texto)}
  </div>
${rellenar(PANEL_RESERVA, idioma).replace('<!--llamada-->', () => llamada(ajustes, t))}
  ${politica ? plegable(politica) : ''}
</section>`;
}

/** Dirección en líneas: en los ajustes se separan con « · ». */
const lineasDeDireccion = (direccion) => direccion.split(' · ').map((l) => l.trim()).filter(Boolean);

/** Mapa de Google incrustado, centrado en la dirección (sin el piso, que confunde al buscador). */
function mapa(ajustes, t) {
  const calle = lineasDeDireccion(ajustes.direccion).join(', ').replace(/,?\s*\d+\s*[ºª°]?\s*(piso|planta)\b/i, '');
  if (!calle) return '';
  const url = `https://www.google.com/maps?q=${encodeURIComponent(calle)}&z=17&output=embed`;
  return `<div class="contacto__mapa">
    <iframe src="${esc(url)}" title="${t('contacto.mapa')}" loading="lazy" referrerpolicy="no-referrer-when-downgrade" allowfullscreen></iframe>
  </div>`;
}

/** Contacto: dirección, teléfono, correo, horario y mapa, todo junto. */
function contacto(s, { hijas, ajustes, t }) {
  const direccion = lineasDeDireccion(ajustes.direccion).map(esc).join('<br>');
  const vias = [
    ajustes.telefono_salon ? `<a href="tel:${esc(soloDigitos(ajustes.telefono_salon))}">${esc(telefonoVisible(ajustes.telefono_salon))}</a>` : '',
    ajustes.email_contacto ? `<a href="mailto:${esc(ajustes.email_contacto)}">${esc(ajustes.email_contacto)}</a>` : '',
  ].join('');
  const comoLlegar = /^https:\/\//.test(ajustes.mapa_enlace ?? '')
    ? `<a class="boton boton--bermellon" href="${esc(ajustes.mapa_enlace)}" target="_blank" rel="noopener noreferrer">${t('contacto.comoLlegar')}</a>`
    : '';
  const recuadros = hijas.map((h) => `<div class="contacto__corporativo" id="${ancla(h)}">
    ${antetitulo(h, 'antetitulo antetitulo--claro')}
    <h3>${enLinea(h.titulo)}</h3>
    ${medio(h, 'bloque__media')}
    ${rico(h.texto)}
  </div>`).join('\n');
  return `<section class="contacto" id="${ancla(s)}" aria-labelledby="titulo-contacto">
  <div class="contacto__datos">
    ${antetitulo(s, 'antetitulo antetitulo--claro')}
    <h2 id="titulo-contacto">${enLinea(s.titulo)}</h2>
    ${rico(s.texto)}
    <p class="contacto__vias">${vias}</p>
    ${direccion ? `<address class="contacto__direccion">${direccion}</address>` : ''}
    ${comoLlegar}
    <h3 class="contacto__subtitulo">${t('contacto.horario')}</h3>
    <dl class="horario__tabla"></dl>
  </div>
  ${mapa(ajustes, t)}
  ${recuadros}
</section>`;
}

function horario(s, { ajustes }) {
  return `<section class="horario" id="${ancla(s)}" aria-labelledby="titulo-horario">
  <div>
    ${antetitulo(s)}
    <h2 id="titulo-horario">${enLinea(s.titulo)}</h2>
    ${rico(s.texto)}
    <p class="horario__direccion">${esc(ajustes.direccion)}</p>
    <p class="horario__telefono"${ajustes.telefono_salon ? '' : ' hidden'}>${esc(telefonoVisible(ajustes.telefono_salon))}</p>
  </div>
  <dl class="horario__tabla"></dl>
</section>`;
}

const PLANTILLAS = { portada, masajes, libre, franja, reserva, contacto, horario, empresas };

/** Nombre del salón. «PausatZen» se compone como logotipo: la «t» se dibuja como un «+». */
export function logotipo(nombre) {
  return nombre.toLowerCase() === 'pausatzen'
    ? '<span class="es-logotipo"><span class="solo-lector">PausatZen</span><span aria-hidden="true">Pausa<span class="marca__t">+</span>Zen</span></span>'
    : `<span>${esc(nombre)}</span>`;
}

function navegacion(visibles, t) {
  const hay = (clave) => visibles.some((s) => s.clave === clave);
  return [
    hay('masajes') ? `<a href="#masajes">${t('nav.masajes')}</a>` : '',
    hay('horario') ? `<a href="#horario">${t('nav.horario')}</a>` : '',
    hay('contacto') ? `<a href="#contacto">${t('nav.contacto')}</a>` : '',
  ].join('\n      ');
}

// Banderas del selector de idioma, dibujadas en SVG (sin ficheros ni peticiones extra).
const svgBandera = (caja, contenido) => (
  `<svg class="bandera" viewBox="${caja}" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">${contenido}</svg>`
);
const BANDERAS = Object.freeze({
  es: svgBandera('0 0 30 20', '<path fill="#AA151B" d="M0 0h30v20H0z"/><path fill="#F1BF00" d="M0 5h30v10H0z"/>'),
  en: svgBandera('0 0 60 30', '<clipPath id="uk-marco"><path d="M0 0v30h60V0z"/></clipPath>'
    + '<clipPath id="uk-aspas"><path d="M30 15h30v15zv15H0zH0V0zV0h30z"/></clipPath>'
    + '<g clip-path="url(#uk-marco)"><path fill="#012169" d="M0 0v30h60V0z"/>'
    + '<path stroke="#fff" stroke-width="6" d="M0 0l60 30M60 0L0 30"/>'
    + '<path stroke="#C8102E" stroke-width="4" clip-path="url(#uk-aspas)" d="M0 0l60 30M60 0L0 30"/>'
    + '<path stroke="#fff" stroke-width="10" d="M30 0v30M0 15h60"/>'
    + '<path stroke="#C8102E" stroke-width="6" d="M30 0v30M0 15h60"/></g>'),
  eu: svgBandera('0 0 50 28', '<path fill="#D52B1E" d="M0 0h50v28H0z"/>'
    + '<path stroke="#009B48" stroke-width="4.3" d="M0 0l50 28M50 0L0 28"/>'
    + '<path stroke="#fff" stroke-width="4.3" d="M25 0v28M0 14h50"/>'),
});

function selectorDeIdioma(idioma, t) {
  const enlaces = IDIOMAS.map((codigo) => (
    `<a href="${rutaDeIdioma(codigo)}" lang="${codigo}" hreflang="${codigo}" title="${esc(NOMBRE_IDIOMA[codigo])}"${codigo === idioma ? ' aria-current="true"' : ''}>${BANDERAS[codigo]}<span>${codigo.toUpperCase()}</span></a>`
  )).join('');
  return `<div class="idiomas" role="group" aria-label="${t('nav.idioma')}">${enlaces}</div>`;
}

/**
 * @param {{ ajustes: object, secciones: object[], productos: object[], idioma?: string, urlBase?: string }} datos
 * @returns {string} documento HTML completo
 */
export function renderPagina({ ajustes, secciones, productos, idioma = 'es', urlBase = '' }) {
  const t = (clave, variables) => esc(traducir(idioma, clave, variables));
  const visibles = secciones.filter((s) => s.visible);
  // La política de reservas no es una sección aparte: se pliega bajo el agendador.
  const politica = visibles.find((s) => s.clave === 'politica' && s.dentro_de === null) ?? null;
  const principales = visibles.filter((s) => s.dentro_de === null && s !== politica);
  const cuerpo = principales.map((s) => {
    const hijas = visibles.filter((h) => h.dentro_de === s.clave && s.clave !== null);
    return (PLANTILLAS[s.tipo] ?? libre)(s, { hijas, productos, ajustes, idioma, t, politica });
  }).join('\n\n');

  const principal = principales.find((s) => s.tipo === 'portada');
  const precarga = principal?.media_tipo === 'imagen'
    ? `<link rel="preload" as="image" href="${esc(principal.media_url)}" fetchpriority="high">`
    : '';
  const alternativas = IDIOMAS.map((codigo) => (
    `<link rel="alternate" hreflang="${codigo}" href="${esc(urlBase)}${rutaDeIdioma(codigo)}">`
  )).join('\n  ');
  const marca = logotipo(ajustes.nombre_salon);

  return `<!doctype html>
<html lang="${idioma}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${t('meta.titulo', { nombre: ajustes.nombre_salon })}</title>
  <meta name="description" content="${t('meta.descripcion', { nombre: ajustes.nombre_salon })}">
  ${alternativas}
  <link rel="icon" type="image/png" href="/img/ginkgo-peq.png">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Shippori+Mincho:wght@400;600;800&family=Zen+Kaku+Gothic+New:wght@400;500;700&display=swap" rel="stylesheet">
  <link href="https://fonts.googleapis.com/css2?family=Jost:wght@500;600&text=PausatZen%2B&display=swap" rel="stylesheet">
  ${precarga}
  <link rel="stylesheet" href="/css/estilos.css">
</head>
<body>
  <a class="salto" href="#reservar">${t('nav.saltar')}</a>

  <header class="cabecera">
    <a class="marca" href="${rutaDeIdioma(idioma)}" aria-label="${t('nav.inicio')}">
      <span class="marca__hoja" aria-hidden="true"></span>
      <span class="marca__nombre">${marca}</span>
    </a>
    <nav aria-label="${t('nav.principal')}">
      ${navegacion(visibles, t)}
      ${selectorDeIdioma(idioma, t)}
      <a class="boton boton--tinta" href="#reservar">${t('nav.reservar')}</a>
    </nav>
  </header>

  <main>
${cuerpo}
  </main>

  <footer class="pie">
    <p>${marca} · Estella</p>
    <a href="/admin/">${t('pie.admin')}</a>
  </footer>

${rellenar(DIALOGO_ELEGIR, idioma)}

  <script type="module" src="/js/reserva.js"></script>
  <script type="module" src="/js/elegir.js"></script>
</body>
</html>
`;
}

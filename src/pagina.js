// Genera la portada de la web, en el idioma pedido, a partir de las secciones guardadas.
import { readFileSync } from 'node:fs';
import { enLinea, esc, rico, sinMarcas } from './texto.js';
import { IDIOMAS, NOMBRE_IDIOMA, rutaDeIdioma, traducir } from '../public/js/textos.js';

const leer = (nombre) => readFileSync(new URL(`./plantillas/${nombre}`, import.meta.url), 'utf8');
const PANEL_RESERVA = leer('reserva.html');
const DIALOGO_ELEGIR = leer('elegir.html');
const DOSIER_EMPRESAS = '/docs/pausatzen-empresas.pdf';
// Foto de la sección de empresas mientras el administrador no suba la suya.
const FOTO_EMPRESAS = '<img class="empresas__media" src="/img/camilla.webp" alt="" loading="lazy" decoding="async">';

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

/** Lista corta de garantías: «Sin pago por adelantado», etc. */
const garantias = (textos, clase = 'garantias') => {
  const filas = textos.filter(Boolean).map((texto) => `<li>${texto}</li>`).join('');
  return filas ? `<ul class="${clase}">${filas}</ul>` : '';
};

/** Población del salón, sacada de la última línea de la dirección («31200 Estella - Lizarra»). */
const poblacion = (direccion) => (lineasDeDireccion(direccion).at(-1) ?? '').replace(/^\d{5}\s*/, '');

/** Portada: titular a la izquierda y, a la derecha, un collage de fotos del salón. */
/** Foto del collage de la portada: una sección hija que el administrador cambia u oculta. */
function fotoDePortada(hijas, clave, clase) {
  const hija = hijas.find((h) => h.clave === clave);
  if (!hija?.media_tipo) return '';
  return hija.media_tipo === 'imagen'
    ? `<img class="${clase}" src="${esc(hija.media_url)}" alt="" loading="lazy" decoding="async">`
    : medio(hija, clase, { decorativo: true });
}

function portada(s, { t, ajustes, destacado, hijas }) {
  const etiqueta = destacado
    ? `<p class="portada__etiqueta"><span>${esc(sinMarcas(destacado.titulo))}</span>${esc(destacado.antetitulo)}</p>`
    : '';
  return `<section class="portada" id="${ancla(s)}" aria-labelledby="titulo-portada">
  <div class="portada__texto">
    ${antetitulo(s)}
    <h1 id="titulo-portada">${enLinea(s.titulo)}</h1>
    <div class="portada__entrada">${rico(s.texto)}</div>
    <div class="portada__acciones">
      <a class="boton boton--bermellon" href="#reservar">${t('portada.reservar')}</a>
      <a class="enlace-flecha" href="#masajes">${t('portada.ver')}</a>
    </div>
    ${garantias([t('garantia.online'), t('garantia.pago'), esc(poblacion(ajustes.direccion))])}
  </div>
  <div class="portada__arte">
    <svg class="enso" viewBox="0 0 400 400" role="presentation" aria-hidden="true">
      <path d="M318 96C262 28 150 22 86 88 22 154 26 262 92 322c66 60 172 56 232-10 44-48 54-118 30-176" fill="none" stroke="currentColor" stroke-width="26" stroke-linecap="round"/>
    </svg>
    ${medio(s, 'portada__foto', { decorativo: true, prioritario: true })}
    ${fotoDePortada(hijas, 'portada-foto-mediana', 'portada__sala')}
    ${fotoDePortada(hijas, 'portada-foto-pequena', 'portada__detalle')}
    ${etiqueta}
  </div>
</section>`;
}

function tarifas(servicio, { productos, t, idioma }) {
  const filas = productos.filter((p) => p.servicio === servicio).map((p) => {
    const nombre = p.extra ? t('producto.sesion', { n: p.duracion }) : t(`producto.${p.id}`);
    const nota = p.nota ? `<small>${t(`nota.${p.id}`)}</small>` : '';
    return `<li class="tarifa">
      <div class="tarifa__texto"><span class="tarifa__nombre">${nombre}</span>${nota}</div>
      <span class="tarifa__precio">${esc(euros(p.precio_cent))}</span>
      <button type="button" class="tarifa__anadir" data-producto="${esc(p.id)}" aria-label="${t('tarifa.elegir')}: ${nombre}">${t('tarifa.elegir')}</button>
    </li>`;
  }).join('');
  // Los tratamientos añadidos desde el panel llevan su propio nombre; los fijos se traducen.
  const anadido = productos.find((p) => p.servicio === servicio && p.extra);
  const nombreServicio = anadido ? anadido.nombre_servicio : traducir(idioma, `servicio.${servicio}`);
  return `<ul class="tarifas" aria-label="${t('tarifas.de', { servicio: nombreServicio })}">${filas}</ul>`;
}

/** Ficha de un masaje: el primer párrafo a la vista y el resto plegado en «Leer más». */
function ficha(s, contexto) {
  const servicio = s.clave.replace('ficha-', '');
  const [entrada = '', ...resto] = s.texto.replace(/\r\n?/g, '\n').split(/\n{2,}/).map((b) => b.trim()).filter(Boolean);
  const mas = resto.length > 0
    ? `<details class="ficha__mas"><summary>${contexto.t('ficha.mas')}</summary><div class="ficha__resto">${rico(resto.join('\n\n'))}</div></details>`
    : '';
  return `<article class="ficha" id="${ancla(s)}">
  ${medio(s, 'ficha__foto')}
  <div class="ficha__cuerpo">
    ${antetitulo(s, 'ficha__duracion')}
    <h3>${enLinea(s.titulo)}</h3>
    ${rico(entrada)}
    ${mas}
    ${tarifas(servicio, contexto)}
  </div>
</article>`;
}

function masajes(s, contexto) {
  const regalo = s.texto.trim()
    ? `<aside class="regalo">
    <span class="marca__hoja" aria-hidden="true"></span>
    <div>
      <p class="regalo__titulo">${contexto.t('masajes.regalo')}</p>
      <div class="regalo__texto">${rico(s.texto)}</div>
    </div>
  </aside>`
    : '';
  return `<section class="masajes" id="${ancla(s)}" aria-labelledby="titulo-masajes">
  ${antetitulo(s)}
  <h2 id="titulo-masajes">${enLinea(s.titulo)}</h2>
  <div class="masajes__rejilla">
    ${contexto.hijas.map((h) => ficha(h, contexto)).join('\n')}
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
  ${s.media_tipo ? medio(s, 'empresas__media') : FOTO_EMPRESAS}
</section>`;
}

const soloDigitos = (telefono) => telefono.replace(/[^\d+]/g, '');

const ICONO_INSTAGRAM = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4.2"/><circle cx="17.4" cy="6.6" r="0.6" fill="currentColor"/></svg>';

/** Icono de Instagram que abre el perfil del salón (si hay enlace en los ajustes). */
function instagram(ajustes) {
  if (!/^https:\/\//.test(ajustes.instagram_enlace ?? '')) return '';
  return `<a class="red" href="${esc(ajustes.instagram_enlace)}" target="_blank" rel="noopener noreferrer" aria-label="Instagram" title="Instagram">${ICONO_INSTAGRAM}</a>`;
}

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
    ${garantias([t('garantia.confirmacion'), t('garantia.individual')])}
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
    instagram(ajustes),
  ].join('');
  const comoLlegar = /^https:\/\//.test(ajustes.mapa_enlace ?? '')
    ? `<a class="boton boton--bermellon" href="${esc(ajustes.mapa_enlace)}" target="_blank" rel="noopener noreferrer">${t('contacto.comoLlegar')}</a>`
    : '';
  const recuadros = hijas.map((h) => `<div class="contacto__corporativo" id="${ancla(h)}">
    ${antetitulo(h)}
    <h3>${enLinea(h.titulo)}</h3>
    ${medio(h, 'bloque__media')}
    ${rico(h.texto)}
  </div>`).join('\n');
  return `<section class="contacto" id="${ancla(s)}" aria-labelledby="titulo-contacto">
  <div class="contacto__datos">
    ${antetitulo(s)}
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

/** Pie: marca, dirección y vías de contacto, y los enlaces principales. */
function pie({ ajustes, visibles, marca, t }) {
  const direccion = lineasDeDireccion(ajustes.direccion).map(esc).join('<br>');
  const vias = [
    ajustes.telefono_salon ? `<a href="tel:${esc(soloDigitos(ajustes.telefono_salon))}">${esc(telefonoVisible(ajustes.telefono_salon))}</a>` : '',
    ajustes.email_contacto ? `<a href="mailto:${esc(ajustes.email_contacto)}">${esc(ajustes.email_contacto)}</a>` : '',
  ].filter(Boolean).join('<br>');
  return `  <footer class="pie pie--completo">
    <div class="pie__marca">
      <span class="marca__hoja" aria-hidden="true"></span>
      <p class="pie__nombre">${marca}</p>
    </div>
    <address class="pie__datos">${[direccion, vias].filter(Boolean).join('<br>')}</address>
    <nav class="pie__enlaces" aria-label="${t('pie.navegacion')}">
      ${navegacion(visibles, t)}
      <a href="#reservar">${t('portada.reservar')}</a>
      ${instagram(ajustes) ? `<div class="pie__redes">${instagram(ajustes)}</div>` : ''}
    </nav>
    <p class="pie__legal"><span>© ${new Date().getFullYear()} ${esc(ajustes.nombre_salon)}</span><a href="/admin/">${t('pie.admin')}</a></p>
  </footer>`;
}

/** En el móvil, reservar y llamar siempre a mano, en una barra fija abajo. */
function barraMovil(ajustes, t) {
  const llamar = ajustes.telefono_salon
    ? `<a class="boton boton--linea" href="tel:${esc(soloDigitos(ajustes.telefono_salon))}">${t('barra.llamar')}</a>`
    : '';
  return `  <div class="barra-movil" id="barra-movil">
    <a class="boton boton--bermellon" href="#reservar">${t('portada.reservar')}</a>
    ${llamar}
  </div>`;
}

// Cómo se nombra cada idioma en el selector.
const SIGLAS_IDIOMA = Object.freeze({ es: 'ESP', en: 'ENG', eu: 'EUS' });

function selectorDeIdioma(idioma, t) {
  const enlaces = IDIOMAS.map((codigo) => (
    `<a href="${rutaDeIdioma(codigo)}" lang="${codigo}" hreflang="${codigo}" title="${esc(NOMBRE_IDIOMA[codigo])}"${codigo === idioma ? ' aria-current="true"' : ''}>${SIGLAS_IDIOMA[codigo] ?? codigo.toUpperCase()}</a>`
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
  const destacado = visibles.find((s) => s.dentro_de === 'masajes') ?? null;
  const cuerpo = principales.map((s) => {
    const hijas = visibles.filter((h) => h.dentro_de === s.clave && s.clave !== null);
    return (PLANTILLAS[s.tipo] ?? libre)(s, { hijas, productos, ajustes, idioma, t, politica, destacado });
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
    <button type="button" class="menu-boton" id="menu-boton" aria-expanded="false" aria-controls="menu" aria-label="${t('nav.menu')}"><span></span></button>
    <nav aria-label="${t('nav.principal')}" id="menu">
      ${navegacion(visibles, t)}
      ${selectorDeIdioma(idioma, t)}
      <a class="boton boton--tinta" href="#reservar">${t('nav.reservar')}</a>
    </nav>
  </header>

  <main>
${cuerpo}
  </main>

${pie({ ajustes, visibles, marca, t })}

${barraMovil(ajustes, t)}

${rellenar(DIALOGO_ELEGIR, idioma)}

  <script type="module" src="/js/reserva.js"></script>
  <script type="module" src="/js/elegir.js"></script>
  <script type="module" src="/js/pagina.js"></script>
</body>
</html>
`;
}

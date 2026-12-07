// Genera la portada de la web a partir de las secciones guardadas.
import { readFileSync } from 'node:fs';
import { enLinea, esc, rico, sinMarcas } from './texto.js';

const leer = (nombre) => readFileSync(new URL(`./plantillas/${nombre}`, import.meta.url), 'utf8');
const PANEL_RESERVA = leer('reserva.html');
const CARRITO = leer('carrito.html');

const NUMERALES = ['一', '二', '三', '四', '五', '六'];
// «55 €» si el importe es redondo; «62,50 €» si lleva céntimos.
const formatoEuros = (decimales) => new Intl.NumberFormat('es-ES', {
  style: 'currency', currency: 'EUR', minimumFractionDigits: decimales, maximumFractionDigits: decimales,
});
const EUROS_REDONDOS = formatoEuros(0);
const EUROS_CON_CENTIMOS = formatoEuros(2);
const euros = (centimos) => (centimos % 100 === 0 ? EUROS_REDONDOS : EUROS_CON_CENTIMOS).format(centimos / 100);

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

function portada(s) {
  return `<section class="portada" id="${ancla(s)}" aria-labelledby="titulo-portada">
  <div class="portada__texto">
    ${antetitulo(s)}
    <h1 id="titulo-portada">${enLinea(s.titulo)}</h1>
    <div class="portada__entrada">${rico(s.texto)}</div>
    <div class="portada__acciones">
      <a class="boton boton--bermellon" href="#reservar">Reservar cita</a>
      <a class="enlace-flecha" href="#masajes">Ver los masajes</a>
    </div>
  </div>
  <div class="portada__arte">
    <svg class="enso" viewBox="0 0 400 400" role="presentation" aria-hidden="true">
      <path d="M318 96C262 28 150 22 86 88 22 154 26 262 92 322c66 60 172 56 232-10 44-48 54-118 30-176" fill="none" stroke="currentColor" stroke-width="26" stroke-linecap="round"/>
      <path d="M350 130c4 10 6 16 8 26" fill="none" stroke="currentColor" stroke-width="9" stroke-linecap="round" opacity=".55"/>
    </svg>
    ${medio(s, 'portada__foto', { decorativo: true, prioritario: true })}
    <img class="portada__detalle" src="/img/detalle.webp" width="640" height="640" alt="" loading="lazy" decoding="async">
    <span class="portada__kanji" aria-hidden="true">指圧</span>
  </div>
</section>`;
}

function tarifas(servicio, productos) {
  const filas = productos.filter((p) => p.servicio === servicio).map((p) => {
    const nombre = p.nombre.split(' · ').slice(1).join(' · ');
    return `<li class="tarifa"><div class="tarifa__texto"><span class="tarifa__nombre">${esc(nombre.charAt(0).toUpperCase() + nombre.slice(1))}</span></div><span class="tarifa__precio">${esc(euros(p.precio_cent))}</span></li>`;
  }).join('');
  return `<ul class="tarifas" data-tarifas="${esc(servicio)}">${filas}</ul>`;
}

function ficha(s, indice, productos) {
  const servicio = s.clave.replace('ficha-', '');
  return `<article class="ficha ${indice % 2 === 0 ? 'ficha--grande' : 'ficha--desplazada'}" id="${ancla(s)}">
  ${medio(s, 'ficha__foto')}
  <span class="ficha__numero" aria-hidden="true">${NUMERALES[indice] ?? ''}</span>
  <h3>${enLinea(s.titulo)}</h3>
  ${antetitulo(s, 'ficha__duracion')}
  ${rico(s.texto)}
  ${tarifas(servicio, productos)}
</article>`;
}

function masajes(s, { hijas, productos }) {
  const regalo = s.texto.trim()
    ? `<div class="masajes__regalo"><span aria-hidden="true">贈</span><div>${rico(s.texto)}</div></div>`
    : '';
  return `<section class="masajes" id="${ancla(s)}" aria-labelledby="titulo-masajes">
  ${antetitulo(s)}
  <h2 id="titulo-masajes">${enLinea(s.titulo)}</h2>
  <div class="masajes__rejilla">
    ${hijas.map((h, i) => ficha(h, i, productos)).join('\n')}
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
    <span class="franja__sello" aria-hidden="true">間</span>
    <p>${enLinea(s.titulo)}</p>
  </figcaption>
</figure>`;
}

function reserva(s) {
  return `<section class="reserva" id="reservar" aria-labelledby="titulo-reserva">
  <div class="reserva__cabecera">
    ${antetitulo(s, 'antetitulo antetitulo--claro')}
    <h2 id="titulo-reserva">${enLinea(s.titulo)}</h2>
    ${rico(s.texto)}
  </div>
  ${PANEL_RESERVA}
</section>`;
}

function contacto(s, { hijas, ajustes }) {
  const vias = [
    ajustes.email_contacto ? `<a href="mailto:${esc(ajustes.email_contacto)}">${esc(ajustes.email_contacto)}</a>` : '',
    ajustes.telefono_salon ? `<a href="tel:${esc(ajustes.telefono_salon.replace(/[^\d+]/g, ''))}">${esc(ajustes.telefono_salon)}</a>` : '',
  ].join('');
  const recuadros = hijas.map((h) => `<div class="contacto__corporativo" id="${ancla(h)}">
    ${antetitulo(h, 'antetitulo antetitulo--claro')}
    <h3>${enLinea(h.titulo)}</h3>
    ${medio(h, 'bloque__media')}
    ${rico(h.texto)}
  </div>`).join('\n');
  return `<section class="contacto" id="${ancla(s)}" aria-labelledby="titulo-contacto">
  <div class="contacto__dudas">
    ${antetitulo(s, 'antetitulo antetitulo--claro')}
    <h2 id="titulo-contacto">${enLinea(s.titulo)}</h2>
    ${rico(s.texto)}
    <p class="contacto__vias">${vias}</p>
  </div>
  ${recuadros}
</section>`;
}

function horario(s, { ajustes }) {
  return `<section class="horario" id="${ancla(s)}" aria-labelledby="titulo-horario">
  <div>
    ${antetitulo(s)}
    <h2 id="titulo-horario">${enLinea(s.titulo)}</h2>
    ${rico(s.texto)}
    <p class="horario__direccion" data-direccion>${esc(ajustes.direccion)}</p>
    <p class="horario__telefono" data-telefono${ajustes.telefono_salon ? '' : ' hidden'}>${esc(ajustes.telefono_salon)}</p>
  </div>
  <dl class="horario__tabla" id="tabla-horario"></dl>
</section>`;
}

const PLANTILLAS = { portada, masajes, libre, franja, reserva, contacto, horario };

function logotipo(nombre) {
  return nombre.toLowerCase() === 'pausatzen'
    ? '<span class="es-logotipo" data-salon>Pausa<span class="marca__t">t</span>Zen</span>'
    : `<span data-salon>${esc(nombre)}</span>`;
}

function navegacion(visibles) {
  const hay = (clave) => visibles.some((s) => s.clave === clave);
  return [
    hay('masajes') ? '<a href="#masajes">Masajes</a>' : '',
    hay('politica') ? '<a href="#politica">Reservas</a>' : '',
    hay('horario') ? '<a href="#horario">Horario</a>' : '',
  ].join('\n      ');
}

/**
 * @param {{ ajustes: object, secciones: object[], productos: object[] }} datos
 * @returns {string} documento HTML completo
 */
export function renderPagina({ ajustes, secciones, productos }) {
  const visibles = secciones.filter((s) => s.visible);
  const principales = visibles.filter((s) => s.dentro_de === null);
  const cuerpo = principales.map((s) => {
    const hijas = visibles.filter((h) => h.dentro_de === s.clave && s.clave !== null);
    return (PLANTILLAS[s.tipo] ?? libre)(s, { hijas, productos, ajustes });
  }).join('\n\n');

  const principal = principales.find((s) => s.tipo === 'portada');
  const precarga = principal?.media_tipo === 'imagen'
    ? `<link rel="preload" as="image" href="${esc(principal.media_url)}" fetchpriority="high">`
    : '';
  const marca = logotipo(ajustes.nombre_salon);

  return `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(ajustes.nombre_salon)} · Shiatsu Zen y masaje en Estella</title>
  <meta name="description" content="${esc(ajustes.nombre_salon)}: Shiatsu Zen y masaje en camilla en Estella-Lizarra. Reserva tu cita online en un minuto: elige día, turno y hora.">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Shippori+Mincho:wght@400;600;800&family=Zen+Kaku+Gothic+New:wght@400;500;700&display=swap" rel="stylesheet">
  <link href="https://fonts.googleapis.com/css2?family=Jost:wght@500;600&text=PausatZen&display=swap" rel="stylesheet">
  ${precarga}
  <link rel="stylesheet" href="/css/estilos.css">
</head>
<body>
  <a class="salto" href="#reservar">Ir a la reserva</a>

  <header class="cabecera">
    <a class="marca" href="/" aria-label="Inicio">
      <span class="marca__sello" aria-hidden="true">指</span>
      <span class="marca__nombre">${marca}</span>
    </a>
    <nav aria-label="Navegación principal">
      ${navegacion(visibles)}
      <button type="button" class="boton-carrito" id="abrir-carrito" aria-label="Carrito: 0 productos">
        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M5 8h14l-1.2 11H6.2L5 8Zm4 0V6a3 3 0 0 1 6 0v2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>
        <span id="carrito-contador">0</span>
      </button>
      <a class="boton boton--tinta" href="#reservar">Reservar</a>
    </nav>
  </header>

  <main>
${cuerpo}
  </main>

  <footer class="pie">
    <p>${marca} · Estella</p>
    <a href="/admin/">Acceso administración</a>
  </footer>

${CARRITO}

  <script type="module" src="/js/reserva.js"></script>
  <script type="module" src="/js/carrito.js"></script>
</body>
</html>
`;
}

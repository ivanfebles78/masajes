// Página del vale regalo. Mientras falta el pago solo informa; una vez
// confirmado, dibuja el vale con los datos de quien lo va a disfrutar y deja
// descargarlo como imagen.
import { api, euros } from './comun.js';
import { fechaCortaEn, rutaDeIdioma, traducir } from './textos.js';

const $ = (id) => document.getElementById(id);
const COLOR = Object.freeze({ fondo: '#fff9f5', verde: '#1f6357', oro: '#e3bd5c', gris: '#5f584d', blanco: '#ffffff' });
const SERIF = 'Marcellus, Georgia, serif';
const SANS = 'Jost, "Segoe UI", sans-serif';
const INSTAGRAM = 'shiatsuzen_eider';

function cargarImagen(url) {
  return new Promise((resolver, rechazar) => {
    const imagen = new Image();
    imagen.onload = () => resolver(imagen);
    imagen.onerror = () => rechazar(new Error('No se pudo cargar la imagen del vale.'));
    imagen.src = url;
  });
}

/** La hoja es una silueta transparente: se tiñe del color pedido. */
function hojaDeColor(hoja, color) {
  const lienzo = document.createElement('canvas');
  lienzo.width = hoja.width;
  lienzo.height = hoja.height;
  const ctx = lienzo.getContext('2d');
  ctx.drawImage(hoja, 0, 0);
  ctx.globalCompositeOperation = 'source-in';
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, lienzo.width, lienzo.height);
  return lienzo;
}

/** Texto con separación entre letras, que el lienzo no ofrece en todos los navegadores. */
function escribir(ctx, texto, x, y, { fuente, color, espacio = 0 }) {
  ctx.font = fuente;
  ctx.fillStyle = color;
  let cursor = x;
  for (const letra of texto) {
    ctx.fillText(letra, cursor, y);
    cursor += ctx.measureText(letra).width + espacio;
  }
}

/** Recorta un texto para que quepa en el ancho dado. */
function ajustar(ctx, texto, fuente, ancho) {
  ctx.font = fuente;
  if (ctx.measureText(texto).width <= ancho) return texto;
  let corto = texto;
  while (corto.length > 1 && ctx.measureText(`${corto}…`).width > ancho) corto = corto.slice(0, -1);
  return `${corto}…`;
}

function dibujarSesion(ctx, vale, { t, hoja, telefono, validez }) {
  escribir(ctx, t('vale.titulo'), 120, 165, { fuente: `62px ${SERIF}`, color: COLOR.verde, espacio: 13 });
  ctx.fillStyle = COLOR.blanco;
  ctx.fillRect(117, 212, 820, 175);

  escribir(ctx, t('vale.para').toUpperCase(), 150, 252, { fuente: `500 15px ${SANS}`, color: COLOR.oro, espacio: 4 });
  const nombre = ajustar(ctx, vale.para, `42px ${SERIF}`, 500);
  escribir(ctx, nombre, 150, 305, { fuente: `42px ${SERIF}`, color: COLOR.verde });
  if (vale.mensaje) {
    const mensaje = ajustar(ctx, `«${vale.mensaje}»`, `italic 20px ${SANS}`, 500);
    escribir(ctx, mensaje, 150, 350, { fuente: `italic 20px ${SANS}`, color: COLOR.gris });
  }
  escribir(ctx, t('vale.codigo').toUpperCase(), 700, 252, { fuente: `500 15px ${SANS}`, color: COLOR.oro, espacio: 4 });
  escribir(ctx, vale.codigo, 700, 292, { fuente: `28px ${SERIF}`, color: COLOR.verde, espacio: 2 });
  escribir(ctx, validez, 700, 350, { fuente: `16px ${SANS}`, color: COLOR.gris });

  ctx.drawImage(hoja, 0, 322, 245, 273);

  const esShiatsu = vale.servicio === 'shiatsu';
  // Un tratamiento añadido desde el panel se nombra tal cual, con su duración debajo.
  const subtitulo = vale.servicio_nombre
    ? `${vale.servicio_nombre} · ${t('minutos', { n: vale.duracion })}`.toUpperCase()
    : t('vale.camillaSub', { n: vale.duracion });
  escribir(ctx, esShiatsu ? t('vale.shiatsu') : t('vale.masaje'), 447, 455, { fuente: `46px ${SERIF}`, color: COLOR.verde, espacio: 1 });
  escribir(ctx, esShiatsu ? t('vale.shiatsuSub') : subtitulo, 447, 487, {
    fuente: `500 18px ${SANS}`, color: esShiatsu ? COLOR.oro : COLOR.verde, espacio: 6,
  });
  escribir(ctx, telefono, 447, 532, { fuente: `26px ${SERIF}`, color: COLOR.verde });
}

function dibujarBono(ctx, vale, { t, hoja, hojaPeq, telefono, validez }) {
  escribir(ctx, t('vale.titulo'), 115, 95, { fuente: `56px ${SERIF}`, color: COLOR.oro, espacio: 12 });
  const titulo = t(vale.servicio === 'shiatsu' ? 'vale.bonoShiatsu' : 'vale.bonoSesiones', { n: vale.sesiones });
  escribir(ctx, titulo, 115, 175, { fuente: `50px ${SERIF}`, color: COLOR.verde, espacio: 3 });

  // Una franja por sesión, para ir marcándolas.
  const zona = { y: 212, alto: 256 };
  const hueco = vale.sesiones > 3 ? 16 : 40;
  const alto = (zona.alto - hueco * (vale.sesiones - 1)) / vale.sesiones;
  for (let i = 0; i < vale.sesiones; i += 1) {
    const y = zona.y + i * (alto + hueco);
    ctx.fillStyle = COLOR.blanco;
    ctx.fillRect(113, y, 540, alto);
    const lado = Math.min(alto + 8, 62);
    ctx.drawImage(hojaPeq, 113, y + (alto - lado) / 2, lado * (hojaPeq.width / hojaPeq.height), lado);
  }

  escribir(ctx, validez, 113, 522, { fuente: `22px ${SANS}`, color: COLOR.verde });
  const pie = ajustar(ctx, `${t('vale.para')}: ${vale.para}  ·  ${t('vale.codigo')}: ${vale.codigo}`, `17px ${SANS}`, 540);
  escribir(ctx, pie, 113, 556, { fuente: `17px ${SANS}`, color: COLOR.gris });

  ctx.drawImage(hoja, 688, 72, 312, 348);
  escribir(ctx, telefono, 712, 493, { fuente: `26px ${SERIF}`, color: COLOR.verde });
  escribir(ctx, `@${INSTAGRAM}`, 712, 530, { fuente: `24px ${SERIF}`, color: COLOR.verde });
}

async function dibujarVale(vale, t, telefono) {
  const lienzo = $('vale-lienzo');
  const ctx = lienzo.getContext('2d');
  const [hojaBase] = await Promise.all([
    cargarImagen('/img/ginkgo.png'),
    document.fonts.load(`46px ${SERIF}`),
    document.fonts.load(`500 18px ${SANS}`),
  ]);
  const hoja = hojaDeColor(hojaBase, COLOR.oro);
  ctx.fillStyle = COLOR.fondo;
  ctx.fillRect(0, 0, lienzo.width, lienzo.height);
  ctx.textBaseline = 'alphabetic';
  const contexto = { t, hoja, hojaPeq: hoja, telefono, validez: vale.valido_hasta
      ? `${t('vale.validoHasta')}: ${fechaCortaEn(vale.idioma, vale.valido_hasta)}`
      : t('vale.caducaPrimera'),
  };
  if (vale.sesiones > 1) dibujarBono(ctx, vale, contexto);
  else dibujarSesion(ctx, vale, contexto);
  lienzo.hidden = false;
  return lienzo;
}

function prepararDescarga(lienzo, vale, t) {
  const enlace = $('vale-descargar');
  enlace.textContent = t('vale.descargar');
  lienzo.toBlob((imagen) => {
    if (!imagen) return;
    enlace.href = URL.createObjectURL(imagen);
    enlace.download = `vale-pausatzen-${vale.codigo}.png`;
    enlace.hidden = false;
  }, 'image/png');
}

/** Botón «Pagar con Bizum»: pide al servidor la página de pago y lleva allí al comprador. */
function prepararPago(token, t) {
  const boton = $('vale-pagar');
  boton.textContent = t('vale.pagar');
  boton.hidden = false;
  boton.addEventListener('click', async () => {
    const error = $('vale-error');
    error.hidden = true;
    boton.disabled = true;
    boton.textContent = t('vale.abriendoPago');
    try {
      const { url } = await api('/api/vales/pagar', { metodo: 'POST', cuerpo: { t: token } });
      window.location.assign(url);
    } catch (err) {
      error.textContent = err.message;
      error.hidden = false;
      boton.disabled = false;
      boton.textContent = t('vale.pagar');
    }
  });
}

async function iniciar() {
  const token = new URLSearchParams(window.location.search).get('t') ?? '';
  let vale;
  try {
    vale = await api(`/api/vales/estado?t=${encodeURIComponent(token)}`);
  } catch {
    const t = (clave) => traducir('es', clave);
    $('vale-titulo').textContent = t('vale.noEncontrado');
    $('vale-volver').textContent = t('vale.volver');
    return;
  }
  const t = (clave, variables) => traducir(vale.idioma, clave, variables);
  document.documentElement.lang = vale.idioma;
  document.title = `PausatZen · ${t('vale.pagina')}`;
  $('vale-volver').textContent = t('vale.volver');
  $('vale-volver').href = rutaDeIdioma(vale.idioma);

  if (vale.estado === 'cancelado') {
    $('vale-titulo').textContent = t('vale.cancelado');
    return;
  }
  if (vale.estado !== 'pagado') {
    $('vale-titulo').textContent = t('vale.pendiente');
    const importe = euros(vale.precio_cent);
    $('vale-texto').textContent = t(vale.pagoOnline ? 'vale.pendienteBizum' : 'vale.pendienteTexto', { importe });
    if (vale.pagoOnline) prepararPago(token, t);
    return;
  }

  $('vale-titulo').textContent = t('vale.listo');
  $('vale-texto').textContent = t('vale.listoTexto', { codigo: vale.codigo });
  const info = await api('/api/info').catch(() => null);
  const telefono = (info?.telefono ?? '').replace(/^\+34\s*/, '');
  const lienzo = await dibujarVale(vale, t, telefono);
  prepararDescarga(lienzo, vale, t);

  const reservar = $('vale-reservar');
  reservar.textContent = t('vale.reservar');
  reservar.href = `${rutaDeIdioma(vale.idioma)}?${new URLSearchParams({
    vale: vale.codigo, servicio: vale.servicio, duracion: vale.duracion,
  })}#reservar`;
  reservar.hidden = vale.usadas >= vale.sesiones;
}

iniciar();

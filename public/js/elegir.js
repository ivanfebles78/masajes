// Botón «Elegir» de cada tarifa: abre un diálogo con dos caminos, regalarlo
// (se crea un vale) o ir al agendador a reservar día y hora. Los bonos no se
// reservan como una cita suelta: se regalan o se compran para uno mismo.
import { infoLista } from './info.js';
import { api, euros, t, idioma } from './comun.js';

const $ = (id) => document.getElementById(id);

let info = null;
let producto = null;
let esRegalo = true;

function mostrarOpciones() {
  $('elegir-opciones').hidden = false;
  $('form-regalo').hidden = true;
}

function abrir(elegido) {
  producto = elegido;
  const esSesion = producto.tipo === 'sesion';
  // Los tratamientos añadidos desde el panel llevan su propio nombre; los fijos se traducen.
  const nombre = producto.extra
    ? `${producto.nombre_servicio} · ${t('producto.sesion', { n: producto.duracion })}`
    : `${t(`servicio.${producto.servicio}`)} · ${t(`producto.${producto.id}`)}`;
  $('elegir-producto').textContent = `${nombre} · ${euros(producto.precio_cent)}`;
  $('opcion-reservar').hidden = !esSesion;
  $('opcion-para-mi').hidden = esSesion;
  mostrarOpciones();
  $('elegir').showModal();
}

function mostrarFormulario(regalo) {
  esRegalo = regalo;
  $('campos-para').hidden = !regalo;
  $('regalo-para').required = regalo;
  $('elegir-opciones').hidden = true;
  $('form-regalo').hidden = false;
  $('regalo-error').hidden = true;
  (regalo ? $('regalo-para') : $('regalo-nombre')).focus();
}

function irAReservar() {
  $('elegir').close();
  document.dispatchEvent(new CustomEvent('pausatzen:reservar', {
    detail: { servicio: producto.servicio, duracion: producto.duracion },
  }));
}

async function crearVale(evento) {
  evento.preventDefault();
  const datos = new FormData(evento.currentTarget);
  const boton = $('regalo-enviar');
  const error = $('regalo-error');
  boton.disabled = true;
  boton.textContent = t('regalo.creando');
  error.hidden = true;
  try {
    const { url } = await api('/api/vales', {
      metodo: 'POST',
      cuerpo: {
        producto: producto.id,
        es_regalo: esRegalo,
        para: esRegalo ? datos.get('para') : datos.get('nombre'),
        mensaje: esRegalo ? datos.get('mensaje') : '',
        nombre: datos.get('nombre'),
        email: datos.get('email'),
        telefono: datos.get('telefono'),
        idioma,
        web: datos.get('web'),
      },
    });
    window.location.assign(url);
  } catch (err) {
    error.textContent = err.message;
    error.hidden = false;
    boton.disabled = false;
    boton.textContent = t('regalo.crear');
  }
}

async function iniciar() {
  try {
    info = await infoLista;
  } catch {
    return; // reserva.js ya muestra el aviso de error de carga.
  }
  for (const boton of document.querySelectorAll('[data-producto]')) {
    const elegido = info.productos.find((p) => p.id === boton.dataset.producto);
    if (elegido) boton.addEventListener('click', () => abrir(elegido));
  }
  $('opcion-regalar').addEventListener('click', () => mostrarFormulario(true));
  $('opcion-para-mi').addEventListener('click', () => mostrarFormulario(false));
  $('opcion-reservar').addEventListener('click', irAReservar);
  $('elegir-volver').addEventListener('click', mostrarOpciones);
  $('elegir-cerrar').addEventListener('click', () => $('elegir').close());
  $('elegir').addEventListener('click', (e) => { if (e.target === $('elegir')) $('elegir').close(); });
  $('form-regalo').addEventListener('submit', crearVale);
}

iniciar();

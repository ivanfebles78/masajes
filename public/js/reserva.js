// Flujo de reserva: masaje → día → hora → datos. Al elegir un día se muestran
// todos los huecos libres de ese día.
import { infoLista } from './info.js';
import { api, el, euros, diaSemana, fechaISO, mayuscula, nombreServicio, t, idioma } from './comun.js';
import { fechaLargaEn, lista, mesEn } from './textos.js';

const $ = (id) => document.getElementById(id);
const PASOS_POSTERIORES = {
  masaje: ['paso-dia', 'paso-hora', 'paso-datos'],
  dia: ['paso-hora', 'paso-datos'],
  hora: ['paso-datos'],
};
const fechaLarga = (fecha) => fechaLargaEn(idioma, fecha);

let info = null;
let estado = { servicio: null, duracion: null, fecha: null, hora: null };
let mesVisible = null; // { anio, mes }

function cambiar(cambios) {
  estado = { ...estado, ...cambios };
}

function mostrarPaso(id) {
  const paso = $(id);
  const estabaOculto = paso.hidden;
  paso.hidden = false;
  if (estabaOculto) paso.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function ocultarDesde(clave) {
  for (const id of PASOS_POSTERIORES[clave]) $(id).hidden = true;
}

function avisar(id, mensaje) {
  const caja = $(id);
  caja.textContent = mensaje ?? '';
  caja.hidden = !mensaje;
}

/** ¿Se puede reservar ese día? Manda el horario propio del día, si lo tiene; si no, el semanal. */
function diaAbierto(fecha) {
  if (fecha < info.hoy || fecha > info.ultimoDia) return false;
  const especial = info.diasEspeciales[fecha];
  if (especial !== undefined) return especial;
  return info.horario.some((h) => h.dia === diaSemana(fecha) && h.activo);
}

/* ---------- Paso 1: masaje ---------- */
/** « · 55 €» si esa sesión tiene precio en el catálogo. */
function precioDe(servicio, duracion) {
  const sesion = info.productos.find((p) => p.tipo === 'sesion' && p.servicio === servicio && p.duracion === duracion);
  return sesion ? ` · ${euros(sesion.precio_cent)}` : '';
}

function elegirServicio(servicio, duracion) {
  // Si ya había una hora elegida, se conserva solo si sigue libre para el masaje nuevo.
  const horaElegida = estado.fecha ? estado.hora : null;
  cambiar({ servicio, duracion, hora: null });
  pintarServicios();
  ocultarDesde('dia');
  pintarCalendario();
  mostrarPaso('paso-dia');
  if (estado.fecha) {
    mostrarPaso('paso-hora');
    cargarHuecos(horaElegida);
  }
}

function pintarServicios() {
  const nodos = info.servicios.map((servicio) => {
    const activo = estado.servicio === servicio.id;
    const nombre = nombreServicio(info.servicios, servicio.id);
    const etiqueta = (duracion) => `${t('minutos', { n: duracion })}${precioDe(servicio.id, duracion)}`;
    return el('div', { class: `servicio${activo ? ' es-activo' : ''}` },
      el('p', { class: 'servicio__titulo', text: nombre }),
      el('div', { class: 'servicio__duraciones', role: 'group', 'aria-label': t('grupo.duracion', { servicio: nombre }) },
        servicio.duraciones.map((duracion) => el('button', {
          type: 'button', class: 'duracion',
          'aria-pressed': String(activo && estado.duracion === duracion),
          onclick: () => elegirServicio(servicio.id, duracion),
          text: etiqueta(duracion),
        }))));
  });
  $('lista-servicios').replaceChildren(...nodos);
}

/** Con el masaje ya elegido desde la sección de masajes, el paso 1 sobra: se oculta y se empieza por el día. */
function ocultarMasaje() {
  $('paso-masaje').hidden = true;
}

function desplegarMasaje() {
  $('paso-masaje').hidden = false;
}

/* ---------- Paso 2: día ---------- */
function pintarCalendario() {
  const { anio, mes } = mesVisible;
  const primero = new Date(Date.UTC(anio, mes - 1, 1));
  const diasDelMes = new Date(Date.UTC(anio, mes, 0)).getUTCDate();
  const hueco = (primero.getUTCDay() + 6) % 7;
  $('mes-titulo').textContent = mayuscula(mesEn(idioma, anio, mes));

  const celdas = Array.from({ length: hueco }, () => el('span'));
  for (let d = 1; d <= diasDelMes; d += 1) {
    const fecha = fechaISO(anio, mes, d);
    const abierto = diaAbierto(fecha);
    celdas.push(el('button', {
      type: 'button',
      class: `dia${fecha === info.hoy ? ' es-hoy' : ''}`,
      disabled: !abierto,
      'aria-pressed': String(estado.fecha === fecha),
      'aria-label': fechaLarga(fecha) + (abierto ? '' : ` (${t('cal.noDisponible')})`),
      onclick: () => elegirDia(fecha),
      text: String(d),
    }));
  }
  $('dias').replaceChildren(...celdas);

  $('mes-anterior').disabled = fechaISO(anio, mes, 1) <= info.hoy;
  $('mes-siguiente').disabled = fechaISO(anio, mes, diasDelMes) >= info.ultimoDia;
}

function moverMes(paso) {
  const fecha = new Date(Date.UTC(mesVisible.anio, mesVisible.mes - 1 + paso, 1));
  mesVisible = { anio: fecha.getUTCFullYear(), mes: fecha.getUTCMonth() + 1 };
  pintarCalendario();
}

async function elegirDia(fecha) {
  cambiar({ fecha, hora: null });
  pintarCalendario();
  ocultarDesde('hora');
  mostrarPaso('paso-hora');
  await cargarHuecos();
}

/* ---------- Paso 3: hora ---------- */
const clavePedido = () => `${estado.fecha}|${estado.servicio}|${estado.duracion}`;

let numeroDePedido = 0;

/**
 * Pide al servidor las horas libres del día y el masaje elegidos. Solo se pinta
 * la respuesta del último pedido: si el cliente cambió de masaje o de día
 * mientras cargaba, la respuesta vieja se descarta (también si falla).
 * @param {string|null} horaElegida hora que se quiere conservar si sigue libre
 */
async function cargarHuecos(horaElegida = null) {
  const zona = $('zona-huecos');
  zona.setAttribute('aria-busy', 'true');
  zona.replaceChildren(el('p', { class: 'cargando', role: 'status', text: t('huecos.buscando') }));
  const consulta = new URLSearchParams({ fecha: estado.fecha, servicio: estado.servicio, duracion: estado.duracion });
  const pedido = clavePedido();
  const numero = (numeroDePedido += 1);
  const esElUltimo = () => numero === numeroDePedido && pedido === clavePedido();
  try {
    const datos = await api(`/api/disponibilidad?${consulta}`);
    if (!esElUltimo()) return;
    zona.setAttribute('aria-busy', 'false');
    if (datos.huecos.length === 0) return zona.replaceChildren(sinHuecos());
    if (horaElegida && datos.huecos.includes(horaElegida)) return elegirHora(horaElegida, datos.huecos);
    const perdida = horaElegida
      ? [el('p', { class: 'nota', role: 'status', text: t('huecos.horaPerdida', { hora: horaElegida }) })]
      : [];
    zona.replaceChildren(...perdida, listaHuecos(datos.huecos));
  } catch (err) {
    if (!esElUltimo()) return;
    zona.setAttribute('aria-busy', 'false');
    zona.replaceChildren(el('p', { class: 'aviso', text: err.message }));
  }
}

function listaHuecos(huecos) {
  return el('div', { class: 'huecos', role: 'group', 'aria-label': t('grupo.horas') },
    huecos.map((hora) => el('button', {
      type: 'button', class: 'ficha-hora', 'aria-pressed': String(estado.hora === hora),
      onclick: () => elegirHora(hora, huecos), text: hora,
    })));
}

function sinHuecos() {
  return el('div', { class: 'sin-huecos' },
    el('p', { text: t('huecos.ningunoDia') }),
    el('div', { class: 'sin-huecos__acciones' },
      el('button', { type: 'button', class: 'boton boton--tinta', onclick: volverAlDia, text: t('huecos.otroDia') })));
}

function volverAlDia() {
  cambiar({ fecha: null, hora: null });
  ocultarDesde('dia');
  pintarCalendario();
  $('paso-dia').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function elegirHora(hora, huecos) {
  cambiar({ hora });
  $('zona-huecos').replaceChildren(listaHuecos(huecos));
  $('resumen').textContent = t('resumen', {
    servicio: nombreServicio(info.servicios, estado.servicio), n: estado.duracion, fecha: fechaLarga(estado.fecha), hora,
  });
  avisar('aviso-datos', null);
  mostrarPaso('paso-datos');
}

/* ---------- Paso 4: datos ---------- */
function marcarInvalido(campo) {
  for (const id of ['nombre', 'telefono', 'vale', 'comentario']) {
    $(id).setAttribute('aria-invalid', String(id === campo));
  }
  if (campo && $(campo)) $(campo).focus();
}

async function enviar(evento) {
  evento.preventDefault();
  const form = evento.currentTarget;
  const datos = new FormData(form);
  const cuerpo = {
    ...estado,
    nombre: datos.get('nombre'),
    telefono: datos.get('telefono'),
    canal: 'whatsapp',
    comentario: datos.get('comentario'),
    vale: datos.get('vale'),
    web: datos.get('web'),
  };
  if (!String(cuerpo.telefono).trim()) {
    avisar('aviso-datos', t('form.faltaTelefono'));
    marcarInvalido('telefono');
    return;
  }
  const boton = $('boton-confirmar');
  boton.disabled = true;
  boton.textContent = t('form.confirmando');
  avisar('aviso-datos', null);
  marcarInvalido(null);
  try {
    const cita = await api('/api/citas', { metodo: 'POST', cuerpo });
    mostrarConfirmacion(cita);
    form.reset();
  } catch (err) {
    if (err.status === 409) {
      cambiar({ hora: null });
      $('paso-datos').hidden = true;
      await cargarHuecos();
      avisar('aviso-general', err.campo === 'hora' ? t('huecos.yaNoDisponible') : err.message);
      $('paso-hora').scrollIntoView({ behavior: 'smooth', block: 'center' });
    } else {
      avisar('aviso-datos', err.message);
      marcarInvalido(err.campo);
    }
  } finally {
    boton.disabled = false;
    boton.textContent = t('form.confirmar');
  }
}

function textoDeAviso(aviso) {
  return aviso.estado === 'error' ? t('aviso.error') : t(`aviso.${aviso.estado}.${aviso.canal}`);
}

function mostrarConfirmacion(cita) {
  $('confirmada-cuando').textContent = t('confirmada.cuando', {
    servicio: nombreServicio(info.servicios, cita.servicio), fecha: fechaLarga(cita.fecha), hora: cita.hora, n: cita.duracion,
  });
  $('confirmada-avisos').replaceChildren(
    ...cita.avisos.map((a) => el('li', { text: textoDeAviso(a) })),
    el('li', { text: t('confirmada.recordatorio') }));
  $('pasos').hidden = true;
  if ($('llamada')) $('llamada').hidden = true;
  avisar('aviso-general', null);
  const caja = $('confirmada');
  caja.hidden = false;
  caja.focus();
  caja.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

function reiniciar() {
  cambiar({ servicio: null, duracion: null, fecha: null, hora: null });
  $('confirmada').hidden = true;
  $('pasos').hidden = false;
  if ($('llamada')) $('llamada').hidden = false;
  ocultarDesde('masaje');
  desplegarMasaje();
  pintarServicios();
  $('paso-masaje').scrollIntoView({ behavior: 'smooth', block: 'center' });
}

/* ---------- Horario público ---------- */
function pintarHorario() {
  const tablas = document.querySelectorAll('.horario__tabla');
  if (tablas.length === 0) return; // puede no haber ninguna sección con horario a la vista
  // Los días seguidos con el mismo horario se muestran juntos: «Lunes – Viernes».
  const grupos = [];
  lista(idioma, 'dias').forEach((nombre, i) => {
    const tramos = [];
    for (const h of info.horario.filter((x) => x.dia === i + 1 && x.activo)) {
      const ultimo = tramos.at(-1);
      if (ultimo && h.inicio <= ultimo.fin) tramos[tramos.length - 1] = { ...ultimo, fin: h.fin > ultimo.fin ? h.fin : ultimo.fin };
      else tramos.push({ inicio: h.inicio, fin: h.fin });
    }
    const texto = tramos.map((tramo) => `${tramo.inicio} – ${tramo.fin}`).join('  ·  ');
    const ultimo = grupos.at(-1);
    if (ultimo && ultimo.texto === texto) grupos[grupos.length - 1] = { ...ultimo, hasta: nombre };
    else grupos.push({ desde: nombre, hasta: nombre, texto });
  });
  for (const tabla of tablas) {
    tabla.replaceChildren(...grupos.map(({ desde, hasta, texto }) => (
      el('div', { class: `horario__fila${texto === '' ? ' es-cerrado' : ''}` },
        el('dt', { text: desde === hasta ? desde : `${desde} – ${hasta}` }),
        el('dd', { text: texto || t('horario.cerrado') }))
    )));
  }
}

/** Otra parte de la web pide abrir la reserva con un masaje ya elegido (y, si lo hay, un código de vale). */
function reservarDesdeFuera({ servicio, duracion, vale = '' }) {
  if (!$('confirmada').hidden) reiniciar();
  elegirServicio(servicio, duracion);
  // El masaje ya está elegido: no se vuelve a preguntar y se va directo al día.
  ocultarMasaje();
  if (vale) $('vale').value = vale;
  $('paso-dia').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

async function iniciar() {
  try {
    info = await infoLista;
  } catch (err) {
    avisar('aviso-general', err.message);
    return;
  }
  const [anio, mes] = info.hoy.split('-').map(Number);
  mesVisible = { anio, mes };
  $('iniciales-semana').replaceChildren(...lista(idioma, 'cal.iniciales').map((inicial) => el('span', { text: inicial })));
  pintarHorario();
  pintarServicios();

  $('mes-anterior').addEventListener('click', () => moverMes(-1));
  $('mes-siguiente').addEventListener('click', () => moverMes(1));
  $('form-datos').addEventListener('submit', enviar);
  $('otra-cita').addEventListener('click', reiniciar);
  document.addEventListener('pausatzen:reservar', (evento) => reservarDesdeFuera(evento.detail));

  // Enlace «Reservar con este vale»: /?vale=PZ-XXXXXX&servicio=shiatsu&duracion=75#reservar
  const consulta = new URLSearchParams(window.location.search);
  const servicio = info.servicios.find((s) => s.id === consulta.get('servicio'));
  const duracion = Number(consulta.get('duracion'));
  if (servicio?.duraciones.includes(duracion)) {
    reservarDesdeFuera({ servicio: servicio.id, duracion, vale: (consulta.get('vale') ?? '').slice(0, 12) });
  }
}

iniciar();

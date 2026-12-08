// Flujo de reserva: masaje → día → turno → hora → datos.
// El cliente nunca ve la ocupación de un día entero: solo los huecos del
// turno que ha pedido.
import { infoLista } from './info.js';
import { api, el, euros, diaSemana, fechaISO, mayuscula, t, idioma } from './comun.js';
import { fechaLargaEn, lista, mesEn } from './textos.js';

const $ = (id) => document.getElementById(id);
const PASOS_POSTERIORES = {
  masaje: ['paso-dia', 'paso-turno', 'paso-hora', 'paso-datos'],
  dia: ['paso-turno', 'paso-hora', 'paso-datos'],
  turno: ['paso-hora', 'paso-datos'],
  hora: ['paso-datos'],
};
const fechaLarga = (fecha) => fechaLargaEn(idioma, fecha);

let info = null;
let estado = { servicio: null, duracion: null, fecha: null, turno: null, hora: null };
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

function tramoDe(fecha, turno) {
  return info.horario.find((h) => h.dia === diaSemana(fecha) && h.turno === turno && h.activo) ?? null;
}

function diaAbierto(fecha) {
  return fecha >= info.hoy && fecha <= info.ultimoDia && info.turnos.some((turno) => tramoDe(fecha, turno));
}

/* ---------- Paso 1: masaje ---------- */
/** « · 55 €» si esa sesión tiene precio en el catálogo. */
function precioDe(servicio, duracion) {
  const sesion = info.productos.find((p) => p.tipo === 'sesion' && p.servicio === servicio && p.duracion === duracion);
  return sesion ? ` · ${euros(sesion.precio_cent)}` : '';
}

function elegirServicio(servicio, duracion) {
  cambiar({ servicio, duracion, turno: null, hora: null });
  pintarServicios();
  ocultarDesde('dia');
  pintarCalendario();
  mostrarPaso('paso-dia');
  if (estado.fecha) {
    pintarTurnos();
    mostrarPaso('paso-turno');
  }
}

function pintarServicios() {
  const nodos = info.servicios.map((servicio) => {
    const activo = estado.servicio === servicio.id;
    const nombre = t(`servicio.${servicio.id}`);
    const etiqueta = (duracion) => `${t('minutos', { n: duracion })}${precioDe(servicio.id, duracion)}`;
    if (servicio.duraciones.length === 1) {
      const [duracion] = servicio.duraciones;
      return el('button', {
        type: 'button', class: 'opcion', 'aria-pressed': String(activo),
        onclick: () => elegirServicio(servicio.id, duracion),
      }, el('strong', { text: nombre }), el('small', { text: etiqueta(duracion) }));
    }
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

function elegirDia(fecha) {
  cambiar({ fecha, turno: null, hora: null });
  pintarCalendario();
  ocultarDesde('turno');
  pintarTurnos();
  mostrarPaso('paso-turno');
}

/* ---------- Paso 3: turno ---------- */
/** «hasta las 13:30» para el primer turno abierto del día; «13:30 – 16:30» para el resto. */
function rangoDeTurno(fecha, turno) {
  const tramo = tramoDe(fecha, turno);
  if (!tramo) return t('turno.cerrado');
  const esPrimero = info.turnos.find((otro) => tramoDe(fecha, otro)) === turno;
  return esPrimero ? t('turno.hasta', { hora: tramo.fin }) : `${tramo.inicio} – ${tramo.fin}`;
}

function pintarTurnos() {
  const nodos = info.turnos.map((turno) => el('button', {
    type: 'button', class: 'opcion', disabled: !tramoDe(estado.fecha, turno),
    'aria-pressed': String(estado.turno === turno),
    onclick: () => elegirTurno(turno),
  }, el('strong', { text: t(`turno.${turno}`) }), el('small', { text: rangoDeTurno(estado.fecha, turno) })));
  $('lista-turnos').replaceChildren(...nodos);
}

async function elegirTurno(turno) {
  cambiar({ turno, hora: null });
  pintarTurnos();
  ocultarDesde('hora');
  mostrarPaso('paso-hora');
  await cargarHuecos();
}

/* ---------- Paso 4: hora ---------- */
const clavePedido = () => `${estado.fecha}|${estado.turno}|${estado.servicio}|${estado.duracion}`;

async function cargarHuecos() {
  const zona = $('zona-huecos');
  zona.replaceChildren(el('p', { class: 'cargando', text: t('huecos.buscando') }));
  const consulta = new URLSearchParams({
    fecha: estado.fecha, turno: estado.turno, servicio: estado.servicio, duracion: estado.duracion,
  });
  const pedido = clavePedido();
  try {
    const datos = await api(`/api/disponibilidad?${consulta}`);
    // Si el cliente cambió de opinión mientras cargaba, se descarta la respuesta.
    if (pedido !== clavePedido()) return;
    zona.replaceChildren(datos.huecos.length > 0 ? listaHuecos(datos.huecos) : sinHuecos());
  } catch (err) {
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
  const acciones = info.turnos
    .filter((turno) => turno !== estado.turno && tramoDe(estado.fecha, turno))
    .map((turno) => el('button', {
      type: 'button', class: 'boton boton--tinta',
      onclick: () => elegirTurno(turno),
      text: t('huecos.probar', { turno: t(`en.${turno}`) }),
    }));
  acciones.push(el('button', {
    type: 'button', class: 'boton boton--linea', onclick: volverAlDia, text: t('huecos.otroDia'),
  }));
  return el('div', { class: 'sin-huecos' },
    el('p', { text: t('huecos.ninguno', { fecha: fechaLarga(estado.fecha), turno: t(`en.${estado.turno}`) }) }),
    el('div', { class: 'sin-huecos__acciones' }, acciones));
}

function volverAlDia() {
  cambiar({ fecha: null, turno: null, hora: null });
  ocultarDesde('dia');
  pintarCalendario();
  $('paso-dia').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function elegirHora(hora, huecos) {
  cambiar({ hora });
  $('zona-huecos').replaceChildren(listaHuecos(huecos));
  $('resumen').textContent = t('resumen', {
    servicio: t(`servicio.${estado.servicio}`), n: estado.duracion, fecha: fechaLarga(estado.fecha), hora,
  });
  avisar('aviso-datos', null);
  mostrarPaso('paso-datos');
}

/* ---------- Paso 5: datos ---------- */
function marcarInvalido(campo) {
  for (const id of ['nombre', 'telefono', 'email', 'vale']) {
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
    email: datos.get('email'),
    canal: datos.get('canal'),
    vale: datos.get('vale'),
    web: datos.get('web'),
  };
  const boton = $('boton-confirmar');
  boton.disabled = true;
  boton.textContent = t('form.confirmando');
  avisar('aviso-datos', null);
  marcarInvalido(null);
  try {
    const cita = await api('/api/citas', { metodo: 'POST', cuerpo });
    mostrarConfirmacion(cita);
    form.reset();
    $('campo-canal').hidden = true;
  } catch (err) {
    if (err.status === 409) {
      cambiar({ hora: null });
      $('paso-datos').hidden = true;
      await cargarHuecos();
      avisar('aviso-general', err.message);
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
    servicio: t(`servicio.${cita.servicio}`), fecha: fechaLarga(cita.fecha), hora: cita.hora, n: cita.duracion,
  });
  $('confirmada-avisos').replaceChildren(...cita.avisos.map((a) => el('li', { text: textoDeAviso(a) })));
  $('pasos').hidden = true;
  avisar('aviso-general', null);
  const caja = $('confirmada');
  caja.hidden = false;
  caja.focus();
  caja.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

function reiniciar() {
  cambiar({ servicio: null, duracion: null, fecha: null, turno: null, hora: null });
  $('confirmada').hidden = true;
  $('pasos').hidden = false;
  ocultarDesde('masaje');
  pintarServicios();
  $('paso-masaje').scrollIntoView({ behavior: 'smooth', block: 'center' });
}

/* ---------- Horario público ---------- */
function pintarHorario() {
  const tabla = $('tabla-horario');
  if (!tabla) return; // la sección de horario puede estar oculta
  const dias = lista(idioma, 'dias');
  // Los días seguidos con el mismo horario se muestran juntos: «Lunes – Viernes».
  const grupos = [];
  dias.forEach((nombre, i) => {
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
  tabla.replaceChildren(...grupos.map(({ desde, hasta, texto }) => (
    el('div', { class: `horario__fila${texto === '' ? ' es-cerrado' : ''}` },
      el('dt', { text: desde === hasta ? desde : `${desde} – ${hasta}` }),
      el('dd', { text: texto || t('horario.cerrado') }))
  )));
}

/** Otra parte de la web pide abrir la reserva con un masaje ya elegido (y, si lo hay, un código de vale). */
function reservarDesdeFuera({ servicio, duracion, vale = '' }) {
  if (!$('confirmada').hidden) reiniciar();
  elegirServicio(servicio, duracion);
  if (vale) $('vale').value = vale;
  $('reservar').scrollIntoView({ behavior: 'smooth', block: 'start' });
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
  $('telefono').addEventListener('input', (e) => {
    $('campo-canal').hidden = e.target.value.trim() === '';
  });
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

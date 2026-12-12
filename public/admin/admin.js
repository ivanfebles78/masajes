// Panel de administración.
import { cargarEditor, cargarPrecios, iniciarEditor } from '/admin/editor.js';
import { cargarCalendario, iniciarCalendario } from '/admin/calendario.js';
import { api, el, euros, DIAS, NOMBRE_TURNO, NOMBRE_CANAL, fechaLarga, mayuscula, pintarNombre } from '/js/comun.js';

const $ = (id) => document.getElementById(id);
const SECCIONES = ['citas', 'vales', 'web', 'precios', 'horario', 'bloqueos', 'ajustes'];
const SERVICIOS_FIJOS = Object.freeze({ shiatsu: 'Shiatsu Zen', camilla: 'Masaje en camilla' });
// Se amplía con los tratamientos añadidos desde el panel (ver aplicarTratamientos).
let NOMBRE_SERVICIO = SERVICIOS_FIJOS;
const MS_AVISO = 4000;
const TURNOS = ['manana', 'mediodia', 'tarde'];

let temporizadorAviso = null;

function avisar(mensaje, esError = false) {
  const caja = $('aviso-panel');
  caja.textContent = mensaje;
  caja.className = esError ? 'aviso' : 'aviso aviso--ok';
  caja.hidden = false;
  clearTimeout(temporizadorAviso);
  temporizadorAviso = setTimeout(() => { caja.hidden = true; }, MS_AVISO);
}

function mostrarAcceso() {
  $('vista-panel').hidden = true;
  $('vista-acceso').hidden = false;
  $('usuario').focus();
}

/** Ejecuta una acción del panel; si la sesión ha caducado vuelve al acceso. */
async function intentar(accion) {
  try {
    return await accion();
  } catch (err) {
    if (err.status === 401) mostrarAcceso();
    else avisar(err.message, true);
    return undefined;
  }
}

/* ---------- Citas ---------- */
function filaCita(cita) {
  const cancelada = cita.estado === 'cancelada';
  const contacto = [];
  if (cita.telefono) contacto.push(el('a', { href: `tel:${cita.telefono}`, text: cita.telefono }));
  if (cita.telefono && cita.email) contacto.push(' · ');
  if (cita.email) contacto.push(el('a', { href: `mailto:${cita.email}`, text: cita.email }));

  const etiquetas = cancelada
    ? [el('span', { class: 'etiqueta etiqueta--error', text: 'Cancelada' })]
    : cita.avisos.map((a) => el('span', {
        class: `etiqueta etiqueta--${a.estado}`,
        text: `${NOMBRE_CANAL[a.canal] ?? a.canal}: ${a.estado}`,
      }));

  return el('article', { class: `cita${cancelada ? ' es-cancelada' : ''}` },
    el('p', { class: 'cita__hora', text: cita.hora }, el('small', { text: `${cita.duracion_min} min` })),
    el('div', {},
      el('p', { class: 'cita__nombre', text: cita.nombre }),
      el('p', { class: 'cita__servicio', text: `${NOMBRE_SERVICIO[cita.servicio] ?? cita.servicio}${cita.vale ? ` · vale ${cita.vale}` : ''}` })),
    el('div', {},
      el('p', { class: 'cita__contacto' }, contacto),
      cita.comentario ? el('p', { class: 'cita__comentario', text: `«${cita.comentario}»` }) : null,
      el('div', { class: 'etiquetas' }, etiquetas)),
    el('div', { class: 'cita__accion' },
      cancelada || cita.fecha < hoyEnSalon ? null : el('button', {
        type: 'button', class: 'boton-mini', text: 'Cancelar', onclick: () => cancelarCita(cita),
      })));
}

let vistaCitas = 'proximas';
let hoyEnSalon = '';

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const DIAS_HISTORIAL = 365;

function fechaMenosDias(fecha, dias) {
  const [a, m, d] = fecha.split('-').map(Number);
  return new Date(Date.UTC(a, m - 1, d - dias)).toISOString().slice(0, 10);
}

function dato(numero, etiqueta) {
  return el('div', { class: 'dato' }, el('strong', { text: String(numero) }), el('span', { text: etiqueta }));
}

function pintarResumen(r) {
  const maximo = Math.max(1, ...r.por_mes.map((m) => m.citas));
  const meses = r.por_mes.map((m) => {
    const [anio, mes] = m.mes.split('-');
    const barra = el('span', { class: 'barras__barra' });
    // Por la hoja de estilos del elemento y no con el atributo «style», que la política de seguridad bloquea.
    barra.style.setProperty('--ancho', `${Math.round((m.citas / maximo) * 100)}%`);
    return el('li', {},
      el('span', { class: 'barra__mes', text: `${mayuscula(MESES[Number(mes) - 1])} ${anio}` }),
      barra,
      el('strong', { text: String(m.citas) }));
  });
  const servicios = r.por_servicio.map((s) => el('li', {},
    el('span', { text: `${NOMBRE_SERVICIO[s.servicio] ?? s.servicio} · ${s.duracion_min} min` }),
    el('strong', { text: String(s.citas) })));
  $('resumen-citas').replaceChildren(
    el('div', { class: 'datos' },
      dato(r.realizadas, 'citas realizadas en total'),
      dato(r.este_mes, 'este mes'),
      dato(r.este_ano, 'este año'),
      dato(r.proximas, 'pendientes'),
      dato(r.canceladas, 'canceladas')),
    el('div', { class: 'dos-columnas' },
      el('div', { class: 'tarjeta' }, el('h2', { text: 'Por mes' }),
        meses.length > 0 ? el('ul', { class: 'barras' }, meses) : el('p', { class: 'nota', text: 'Todavía no hay citas pasadas.' })),
      el('div', { class: 'tarjeta' }, el('h2', { text: 'Por tipo de masaje' }),
        servicios.length > 0 ? el('ul', { class: 'recuento' }, servicios) : el('p', { class: 'nota', text: 'Todavía no hay citas pasadas.' }))));
}

/** Clientes que han pedido que se les llame y siguen sin atender. */
async function cargarLlamadas() {
  const datos = await intentar(() => api('/api/admin/llamadas'));
  if (!datos) return;
  $('bloque-llamadas').hidden = datos.llamadas.length === 0;
  $('lista-llamadas').replaceChildren(...datos.llamadas.map((llamada) => el('article', { class: 'llamada' },
    el('div', {},
      el('p', { class: 'cita__nombre', text: llamada.nombre }),
      el('p', { class: 'cita__contacto' }, el('a', { href: `tel:${llamada.telefono}`, text: llamada.telefono }), ` · pedida el ${llamada.creada}`),
      llamada.comentario ? el('p', { class: 'cita__comentario', text: `«${llamada.comentario}»` }) : null),
    el('button', {
      type: 'button', class: 'boton-mini boton-mini--ok', text: 'Ya le he llamado',
      onclick: async () => {
        const hecho = await intentar(async () => {
          await api(`/api/admin/llamadas/${llamada.id}/atendida`, { metodo: 'POST' });
          return true;
        });
        if (hecho) cargarLlamadas();
      },
    }))));
}

async function cargarCitas() {
  cargarLlamadas();
  const historial = vistaCitas === 'historial';
  const consulta = new URLSearchParams();
  if ($('filtro-desde').value) consulta.set('desde', $('filtro-desde').value);
  if ($('filtro-hasta').value) consulta.set('hasta', $('filtro-hasta').value);
  if (historial) consulta.set('orden', 'desc');
  const [datos, resumen] = await Promise.all([
    intentar(() => api(`/api/admin/citas?${consulta}`)),
    historial ? intentar(() => api('/api/admin/citas/resumen')) : null,
  ]);
  if (!datos) return;
  hoyEnSalon = datos.hoy;
  $('filtro-desde').value = datos.desde;
  $('filtro-hasta').value = datos.hasta;
  $('titulo-lista-citas').textContent = historial ? 'Citas pasadas' : 'Próximas citas';
  $('resumen-citas').hidden = !historial || !resumen;
  if (historial && resumen) pintarResumen(resumen);

  const verCanceladas = $('filtro-canceladas').checked;
  const visibles = datos.citas.filter((c) => verCanceladas || c.estado === 'confirmada');
  if (visibles.length === 0) {
    $('lista-citas').replaceChildren(el('p', { class: 'vacio', text: 'No hay citas en estas fechas.' }));
    return;
  }
  const porDia = new Map();
  for (const cita of visibles) {
    porDia.set(cita.fecha, [...(porDia.get(cita.fecha) ?? []), cita]);
  }
  const bloques = [...porDia].map(([fecha, citas]) => {
    const activas = citas.filter((c) => c.estado === 'confirmada').length;
    return el('section', { class: 'dia-citas' },
      el('h2', { class: 'dia-citas__fecha', text: `${mayuscula(fechaLarga(fecha))} de ${fecha.slice(0, 4)}` },
        el('small', { text: `${activas} ${activas === 1 ? 'cita' : 'citas'}` })),
      citas.map(filaCita));
  });
  $('lista-citas').replaceChildren(...bloques);
}

function cambiarVista(vista) {
  vistaCitas = vista;
  for (const boton of document.querySelectorAll('[data-vista]')) {
    boton.setAttribute('aria-pressed', String(boton.dataset.vista === vista));
  }
  // Cada vista arranca con su propio rango de fechas.
  const hoy = hoyEnSalon || new Date().toISOString().slice(0, 10);
  $('filtro-desde').value = vista === 'historial' ? fechaMenosDias(hoy, DIAS_HISTORIAL) : '';
  $('filtro-hasta').value = vista === 'historial' ? fechaMenosDias(hoy, 1) : '';
  cargarCitas();
}

async function crearCita(evento) {
  evento.preventDefault();
  const form = evento.currentTarget;
  const datos = Object.fromEntries(new FormData(form));
  const [servicio, duracion] = datos.servicio.split('|');
  const hecho = await intentar(async () => {
    await api('/api/admin/citas', {
      metodo: 'POST',
      cuerpo: { ...datos, servicio, duracion: Number(duracion), avisar: datos.avisar === 'on' },
    });
    return true;
  });
  if (!hecho) return;
  const cuando = `${fechaLarga(datos.fecha)} a las ${datos.hora}`;
  form.reset();
  $('nueva-cita').open = false;
  avisar(`Cita creada para el ${cuando}.`);
  await cargarCitas();
}

async function cancelarCita(cita) {
  const seguro = window.confirm(
    `¿Cancelar la cita de ${cita.nombre} del ${fechaLarga(cita.fecha)} a las ${cita.hora}?\n` +
    'El hueco volverá a estar disponible. No se avisa al cliente automáticamente.',
  );
  if (!seguro) return;
  const hecho = await intentar(async () => {
    await api(`/api/admin/citas/${cita.id}/cancelar`, { metodo: 'POST' });
    return true;
  });
  if (!hecho) return;
  avisar('Cita cancelada.');
  await cargarCitas();
}

/* ---------- Vales regalo ---------- */
const ESTADO_VALE = {
  pagado: { texto: 'Pagado', clase: 'enviado' },
  pendiente: { texto: 'Pendiente de pago', clase: 'simulado' },
  cancelado: { texto: 'Cancelado', clase: 'error' },
};
const PRODUCTOS_FIJOS = Object.freeze({
  'shiatsu-75': 'Shiatsu Zen · 75 min',
  'shiatsu-bono-3': 'Shiatsu Zen · bono de 3',
  'shiatsu-bono-5': 'Shiatsu Zen · bono de 5',
  'camilla-60': 'Camilla · 60 min',
  'camilla-90': 'Camilla · 90 min',
  'camilla-bono-3': 'Camilla 60 min · bono de 3',
  'camilla-bono-5': 'Camilla 60 min · bono de 5',
});
let NOMBRE_PRODUCTO = PRODUCTOS_FIJOS;
const OPCIONES_FIJAS = 3; // masajes fijos del desplegable de «Crear una cita»

/** Nombres y desplegable de masajes, con los tratamientos añadidos desde el panel. */
function aplicarTratamientos({ tratamientos, nombres }) {
  NOMBRE_SERVICIO = { ...SERVICIOS_FIJOS, ...Object.fromEntries(nombres.map((n) => [n.servicio, n.nombre])) };
  NOMBRE_PRODUCTO = { ...PRODUCTOS_FIJOS, ...Object.fromEntries(nombres.map((n) => [n.producto, `${n.nombre} · ${n.duracion_min} min`])) };
  const lista = $('nc-servicio');
  lista.replaceChildren(
    ...[...lista.options].slice(0, OPCIONES_FIJAS),
    ...tratamientos.map((tr) => el('option', { value: `${tr.servicio}|${tr.duracion_min}`, text: `${tr.nombre} · ${tr.duracion_min} min` })),
  );
}

async function cargarTratamientos() {
  const datos = await intentar(() => api('/api/admin/tratamientos'));
  if (datos) aplicarTratamientos(datos);
}

async function accionDeVale(vale, accion, pregunta, hecho) {
  if (!window.confirm(pregunta)) return;
  const bien = await intentar(async () => {
    await api(`/api/admin/vales/${vale.id}/${accion}`, { metodo: 'POST' });
    return true;
  });
  if (!bien) return;
  avisar(hecho);
  await cargarVales();
}

function filaVale(vale) {
  const estado = ESTADO_VALE[vale.estado] ?? { texto: vale.estado, clase: 'simulado' };
  const contacto = vale.comprador_email
    ? [el('a', { href: `mailto:${vale.comprador_email}`, text: vale.comprador_email })]
    : [];
  if (vale.comprador_telefono) contacto.push(' · ', el('a', { href: `tel:${vale.comprador_telefono}`, text: vale.comprador_telefono }));
  const acciones = [el('a', { class: 'boton-mini boton-mini--neutro', href: `/vale?t=${vale.token}`, target: '_blank', rel: 'noopener', text: 'Ver vale' })];
  if (vale.estado === 'pendiente') {
    acciones.unshift(el('button', {
      type: 'button', class: 'boton-mini boton-mini--ok', text: 'Marcar como pagado',
      onclick: () => accionDeVale(vale, 'pagado',
        `¿Confirmas que has recibido ${euros(vale.precio_cent)} por el vale ${vale.codigo}? El comprador podrá descargarlo.`,
        'Vale marcado como pagado.'),
    }));
  }
  if (vale.estado !== 'cancelado') {
    acciones.push(el('button', {
      type: 'button', class: 'boton-mini', text: 'Cancelar',
      onclick: () => accionDeVale(vale, 'cancelar', `¿Cancelar el vale ${vale.codigo}? Su código dejará de servir.`, 'Vale cancelado.'),
    }));
  }
  return el('article', { class: `pedido${vale.estado === 'cancelado' ? ' es-secundario' : ''}` },
    el('div', {},
      el('p', { class: 'pedido__codigo', text: vale.codigo }),
      el('p', { class: 'pedido__fecha', text: vale.creado })),
    el('div', {},
      el('p', { class: 'cita__nombre', text: `Para: ${vale.para}` }),
      el('p', { class: 'cita__servicio', text: NOMBRE_PRODUCTO[vale.producto_id] ?? vale.producto_id }),
      vale.mensaje ? el('p', { class: 'pedido__regalo', text: `«${vale.mensaje}»` }) : null),
    el('div', {},
      el('p', { class: 'cita__nombre', text: `${vale.es_regalo ? 'Lo compra' : 'Para sí'}: ${vale.comprador_nombre}` }),
      el('p', { class: 'cita__contacto' }, contacto),
      el('p', { class: 'pedido__fecha', text: `Usado ${vale.usadas} de ${vale.sesiones}${vale.valido_hasta ? ` · válido hasta ${vale.valido_hasta.split('-').reverse().join('/')}` : ''}` })),
    el('div', { class: 'pedido__total' },
      el('strong', { text: euros(vale.precio_cent) }),
      el('span', { class: `etiqueta etiqueta--${estado.clase}`, text: estado.texto }),
      el('div', { class: 'pedido__acciones' }, acciones)));
}

async function cargarVales() {
  const datos = await intentar(() => api('/api/admin/vales'));
  if (!datos) return;
  $('lista-vales').replaceChildren(...(datos.vales.length > 0
    ? datos.vales.map(filaVale)
    : [el('p', { class: 'vacio', text: 'Todavía no hay vales.' })]));
}

/* ---------- Horario ---------- */
function editorTurno(fila) {
  const caja = el('div', { class: `turno-edit${fila.activo ? '' : ' es-inactivo'}`, 'data-dia': fila.dia_semana, 'data-turno': fila.turno });
  const activo = el('input', { type: 'checkbox', checked: fila.activo, 'data-campo': 'activo' });
  activo.addEventListener('change', () => caja.classList.toggle('es-inactivo', !activo.checked));
  caja.append(
    el('label', { class: 'turno-edit__activo' }, activo, el('span', { class: 'turno-edit__nombre', text: NOMBRE_TURNO[fila.turno] })),
    el('input', { type: 'time', value: fila.inicio, step: '300', 'data-campo': 'inicio', 'aria-label': `Inicio ${NOMBRE_TURNO[fila.turno]} ${DIAS[fila.dia_semana - 1]}` }),
    el('span', { class: 'turno-edit__guion', 'aria-hidden': 'true', text: '–' }),
    el('input', { type: 'time', value: fila.fin, step: '300', 'data-campo': 'fin', 'aria-label': `Fin ${NOMBRE_TURNO[fila.turno]} ${DIAS[fila.dia_semana - 1]}` }),
  );
  return caja;
}

function pintarHorario(horario) {
  const filas = DIAS.map((nombre, i) => {
    const delDia = horario.filter((h) => h.dia_semana === i + 1);
    const orden = TURNOS.map((t) => delDia.find((h) => h.turno === t)).filter(Boolean);
    return el('div', { class: 'fila-horario' },
      el('p', { class: 'fila-horario__dia', text: nombre }),
      orden.map(editorTurno));
  });
  const cabecera = el('div', { class: 'fila-horario fila-horario--cabecera', 'aria-hidden': 'true' },
    el('span'),
    TURNOS.map((turno) => el('span', { text: NOMBRE_TURNO[turno] })));
  $('tabla-horario-admin').replaceChildren(cabecera, ...filas);
}

async function cargarHorario() {
  const datos = await intentar(() => api('/api/admin/horario'));
  if (datos) pintarHorario(datos.horario);
}

async function guardarHorario(evento) {
  evento.preventDefault();
  const horario = [...document.querySelectorAll('.turno-edit')].map((caja) => ({
    dia_semana: Number(caja.dataset.dia),
    turno: caja.dataset.turno,
    activo: caja.querySelector('[data-campo="activo"]').checked,
    inicio: caja.querySelector('[data-campo="inicio"]').value,
    fin: caja.querySelector('[data-campo="fin"]').value,
  }));
  const datos = await intentar(() => api('/api/admin/horario', { metodo: 'PUT', cuerpo: { horario } }));
  if (!datos) return;
  pintarHorario(datos.horario);
  avisar('Horario guardado.');
}

/* ---------- Días cerrados ---------- */
async function cargarBloqueos() {
  const datos = await intentar(() => api('/api/admin/bloqueos'));
  if (!datos) return;
  const filas = datos.bloqueos.map((b) => el('li', {},
    el('div', {},
      el('strong', { text: mayuscula(fechaLarga(b.fecha)) }),
      ' ',
      el('span', { text: `${b.turno ? `Solo ${NOMBRE_TURNO[b.turno].toLowerCase()}` : 'Todo el día'}${b.motivo ? ` · ${b.motivo}` : ''}` })),
    el('button', { type: 'button', class: 'boton-mini', text: 'Quitar', onclick: () => quitarBloqueo(b.id) })));
  $('lista-bloqueos').replaceChildren(
    ...(filas.length > 0 ? filas : [el('li', {}, el('span', { text: 'No hay días cerrados próximamente.' }))]),
  );
}

async function crearBloqueo(evento) {
  evento.preventDefault();
  const form = evento.currentTarget;
  const cuerpo = Object.fromEntries(new FormData(form));
  const hecho = await intentar(async () => {
    await api('/api/admin/bloqueos', { metodo: 'POST', cuerpo });
    return true;
  });
  if (!hecho) return;
  form.reset();
  avisar('Día cerrado. Las citas ya reservadas ese día no se cancelan solas.');
  await cargarBloqueos();
}

async function quitarBloqueo(id) {
  const hecho = await intentar(async () => {
    await api(`/api/admin/bloqueos/${id}`, { metodo: 'DELETE' });
    return true;
  });
  if (hecho) await cargarBloqueos();
}

/* ---------- Ajustes ---------- */
function pintarAjustes(ajustes) {
  pintarNombre($('nombre-salon'), ajustes.nombre_salon);
  $('aj-nombre').value = ajustes.nombre_salon;
  $('aj-direccion').value = ajustes.direccion;
  $('aj-mapa').value = ajustes.mapa_enlace;
  $('aj-instagram').value = ajustes.instagram_enlace;
  $('aj-telefono').value = ajustes.telefono_salon;
  $('aj-email').value = ajustes.email_contacto;
  $('aj-antelacion').value = ajustes.antelacion_horas;
  $('aj-max').value = ajustes.max_dias;
  $('aj-limpieza').value = ajustes.limpieza_min;
}

async function cargarAjustes() {
  const datos = await intentar(() => api('/api/admin/ajustes'));
  if (datos) pintarAjustes(datos.ajustes);
}

async function guardarAjustes(evento) {
  evento.preventDefault();
  const cuerpo = Object.fromEntries(new FormData(evento.currentTarget));
  const datos = await intentar(() => api('/api/admin/ajustes', { metodo: 'PUT', cuerpo }));
  if (!datos) return;
  pintarAjustes(datos.ajustes);
  avisar('Ajustes guardados.');
}

async function cambiarClave(evento) {
  evento.preventDefault();
  const form = evento.currentTarget;
  const { actual, nueva, repite } = Object.fromEntries(new FormData(form));
  if (nueva !== repite) {
    avisar('Las dos contraseñas nuevas no coinciden.', true);
    return;
  }
  const hecho = await intentar(async () => {
    await api('/api/admin/clave', { metodo: 'PUT', cuerpo: { actual, nueva } });
    return true;
  });
  if (!hecho) return;
  form.reset();
  avisar('Contraseña cambiada.');
}

/* ---------- Navegación y sesión ---------- */
const CARGADORES = { citas: cargarCitas, vales: cargarVales, web: cargarEditor, precios: cargarPrecios, horario: () => { cargarCalendario(); cargarHorario(); }, bloqueos: cargarBloqueos, ajustes: cargarAjustes };

function abrirPestana(nombre) {
  for (const seccion of SECCIONES) {
    $(`seccion-${seccion}`).hidden = seccion !== nombre;
    document.querySelector(`[data-pestana="${seccion}"]`).setAttribute('aria-selected', String(seccion === nombre));
  }
  CARGADORES[nombre]();
}

async function mostrarPanel() {
  $('vista-acceso').hidden = true;
  $('vista-panel').hidden = false;
  await Promise.all([cargarAjustes(), cargarTratamientos()]);
  abrirPestana('citas');
}

async function entrar(evento) {
  evento.preventDefault();
  const form = evento.currentTarget;
  const aviso = $('aviso-acceso');
  aviso.hidden = true;
  try {
    await api('/api/admin/login', { metodo: 'POST', cuerpo: Object.fromEntries(new FormData(form)) });
    form.reset();
    await mostrarPanel();
  } catch (err) {
    aviso.textContent = err.message;
    aviso.hidden = false;
  }
}

async function salir() {
  await api('/api/admin/logout', { metodo: 'POST' }).catch(() => {});
  mostrarAcceso();
}

async function iniciar() {
  iniciarEditor({ intentar, avisar, alCambiarTratamientos: aplicarTratamientos });
  iniciarCalendario({ intentar, avisar });
  $('form-acceso').addEventListener('submit', entrar);
  $('salir').addEventListener('click', salir);
  $('form-cita').addEventListener('submit', crearCita);
  for (const boton of document.querySelectorAll('[data-vista]')) {
    boton.addEventListener('click', () => cambiarVista(boton.dataset.vista));
  }
  $('form-filtro').addEventListener('submit', (e) => { e.preventDefault(); cargarCitas(); });
  $('filtro-canceladas').addEventListener('change', cargarCitas);
  $('form-horario').addEventListener('submit', guardarHorario);
  $('form-bloqueo').addEventListener('submit', crearBloqueo);
  $('form-ajustes').addEventListener('submit', guardarAjustes);
  $('form-clave').addEventListener('submit', cambiarClave);
  for (const boton of document.querySelectorAll('[data-pestana]')) {
    boton.addEventListener('click', () => abrirPestana(boton.dataset.pestana));
  }

  try {
    await api('/api/admin/sesion');
    await mostrarPanel();
  } catch {
    mostrarAcceso();
  }
}

iniciar();

// Reglas de negocio: disponibilidad, creación y cambio de citas.
import { AJUSTES_POR_DEFECTO, LIMITES, TURNOS } from './config.js';
import {
  aHora,
  aMinutos,
  ahoraEnSalon,
  diaSemanaISO,
  diasEntre,
  jornadaContinua,
} from './slots.js';
import { claveTipo, conflicto, horasDisponibles } from './motor.js';
import { leerReglas } from './limpieza.js';
import { nombreDeServicio } from './tratamientos.js';
import { valeParaCita } from './vales.js';
import { tramosDelDia } from './calendario.js';

const COD_DUPLICADO = '23505';

export class ErrorHuecoOcupado extends Error {
  constructor() {
    super('Lo sentimos, esta hora acaba de dejar de estar disponible. Por favor, selecciona otra hora.');
    this.status = 409;
    this.campo = 'hora';
  }
}

export class ErrorDemasiadasCitas extends Error {
  constructor() {
    super('Ya tienes varias citas pendientes con estos datos. Llámanos si necesitas otra.');
    this.status = 429;
  }
}

/** Citas confirmadas, de hoy en adelante, con el mismo teléfono o correo. */
async function citasActivasDeContacto(db, { telefono, email }, hoy) {
  const { rows } = await db.query(
    `SELECT count(*)::int AS total FROM citas
     WHERE estado = 'confirmada' AND fecha >= $1
       AND (($2::text IS NOT NULL AND telefono = $2) OR ($3::text IS NOT NULL AND email = $3))`,
    [hoy, telefono, email],
  );
  return rows[0].total;
}

export async function leerAjustes(db) {
  const { rows } = await db.query('SELECT clave, valor FROM ajustes');
  const crudos = { ...AJUSTES_POR_DEFECTO, ...Object.fromEntries(rows.map((r) => [r.clave, r.valor])) };
  return {
    nombre_salon: crudos.nombre_salon,
    direccion: crudos.direccion,
    mapa_enlace: crudos.mapa_enlace,
    instagram_enlace: crudos.instagram_enlace,
    telefono_salon: crudos.telefono_salon,
    email_contacto: crudos.email_contacto,
    antelacion_horas: Number(crudos.antelacion_horas),
    max_dias: Number(crudos.max_dias),
  };
}

export async function leerHorario(db) {
  const { rows } = await db.query(
    'SELECT dia_semana, turno, inicio, fin, activo FROM horario ORDER BY dia_semana, inicio, turno',
  );
  return rows;
}

/**
 * Horario que rige en cada fecha de un rango: los tramos propios del día (o los
 * de su día de la semana) y los turnos cerrados a mano. Tres consultas para
 * todo el rango, sea un día o varios meses.
 * @param {string[]} fechas
 * @returns {Promise<Map<string, {abiertos: {turno: string, inicio: number, fin: number}[], cerrados: string[]}>>}
 *   `abiertos`: turnos en los que se atiende; `cerrados`: turnos que abrirían pero están bloqueados.
 */
export async function horarioDeFechas(db, fechas) {
  if (fechas.length === 0) return new Map();
  const ordenadas = [...fechas].sort();
  const rango = [ordenadas[0], ordenadas.at(-1)];
  const [semanal, propios, bloqueos] = await Promise.all([
    db.query('SELECT dia_semana, turno, inicio, fin, activo FROM horario ORDER BY inicio, turno'),
    db.query(
      `SELECT to_char(fecha, 'YYYY-MM-DD') AS fecha, turno, inicio, fin, activo
       FROM horario_fechas WHERE fecha BETWEEN $1 AND $2 ORDER BY inicio, turno`,
      rango,
    ),
    db.query(
      "SELECT to_char(fecha, 'YYYY-MM-DD') AS fecha, turno FROM dias_bloqueados WHERE fecha BETWEEN $1 AND $2",
      rango,
    ),
  ]);
  return new Map(ordenadas.map((fecha) => {
    const delDia = propios.rows.filter((r) => r.fecha === fecha);
    const tramos = delDia.length > 0 ? delDia : semanal.rows.filter((r) => r.dia_semana === diaSemanaISO(fecha));
    const bloqueosDelDia = bloqueos.rows.filter((r) => r.fecha === fecha);
    const bloqueados = bloqueosDelDia.some((r) => r.turno === null)
      ? new Set(TURNOS)
      : new Set(bloqueosDelDia.map((r) => r.turno));
    const activos = tramos.filter((r) => r.activo);
    return [fecha, {
      abiertos: activos
        .filter((r) => !bloqueados.has(r.turno))
        .map((r) => ({ turno: r.turno, inicio: aMinutos(r.inicio), fin: aMinutos(r.fin) })),
      cerrados: activos.filter((r) => bloqueados.has(r.turno)).map((r) => r.turno),
    }];
  }));
}

/**
 * Jornadas continuas de un día (los turnos seguidos cuentan como un bloque,
 * p. ej. 9:00–19:00). Con `turno` solo se devuelve la jornada de ese turno,
 * con su tramo como ventana de horas de inicio.
 * @returns {import('./motor.js').Jornada[]}
 */
export function jornadasDe(abiertos, turno = null) {
  const pedidos = turno ? abiertos.filter((t) => t.turno === turno) : abiertos;
  if (pedidos.length === 0) return [];
  const cierreDelDia = Math.max(...abiertos.map((t) => t.fin));
  const porInicio = new Map();
  for (const tramo of pedidos) {
    const jornada = jornadaContinua(abiertos, tramo.turno);
    porInicio.set(jornada.inicio, {
      ...jornada,
      ultima: jornada.fin === cierreDelDia,
      ventana: turno ? { inicio: tramo.inicio, fin: tramo.fin } : null,
    });
  }
  return [...porInicio.values()];
}

/** Fila de la tabla `citas` como masaje del motor. */
export function comoMasaje({ id, hora, servicio, duracion_min: duracion }) {
  return { id, inicio: aMinutos(hora), duracion, tipo: claveTipo(servicio, duracion), servicio };
}

/** Citas confirmadas de un día. `salvo`: una cita que no cuenta (la que se está cambiando). */
async function citasDelDia(db, fecha, salvo = null) {
  const { rows } = await db.query(
    "SELECT id, hora, servicio, duracion_min FROM citas WHERE fecha = $1 AND estado = 'confirmada'",
    [fecha],
  );
  return rows.filter((r) => r.id !== salvo).map(comoMasaje);
}

/**
 * Horas libres de un día para un masaje. Sin `turno` devuelve las de toda la
 * jornada; con él, solo las que empiezan dentro de ese turno.
 * @returns {Promise<{abierto: boolean, motivo: string | null, huecos: string[], horas: {inicio: string, fin: string}[]}>}
 */
export async function disponibilidad(db, { fecha, turno = null, servicio, duracion }, instante = new Date()) {
  const ajustes = await leerAjustes(db);
  const ahora = ahoraEnSalon(instante);
  const distancia = diasEntre(ahora.fecha, fecha);
  if (distancia < 0 || distancia > ajustes.max_dias) {
    return { abierto: false, motivo: 'fuera_de_rango', huecos: [], horas: [] };
  }

  const { abiertos } = (await horarioDeFechas(db, [fecha])).get(fecha);
  const jornadas = jornadasDe(abiertos, turno);
  if (jornadas.length === 0) return { abierto: false, motivo: 'cerrado', huecos: [], horas: [] };

  const [citas, reglas] = await Promise.all([citasDelDia(db, fecha), leerReglas(db)]);
  // Primer minuto del día en que se puede empezar: la hora actual más la antelación.
  const desde = ahora.minutos + ajustes.antelacion_horas * 60 - distancia * LIMITES.MINUTOS_DIA;
  const horas = horasDisponibles({ jornadas, citas, tipo: claveTipo(servicio, duracion), duracion, reglas, desde });
  return { abierto: true, motivo: null, huecos: horas.map((h) => h.inicio), horas };
}

/** Serializa los cambios de citas de un mismo día: quien llega segundo espera y vuelve a comprobar. */
const bloquearDia = (tx, fecha) => tx.query('SELECT pg_advisory_xact_lock(hashtext($1))', [fecha]);

export async function crearCita(db, datos, instante = new Date()) {
  try {
    return await db.transaccion(async (tx) => {
      // Sin el bloqueo, dos reservas a horas distintas pero incompatibles
      // (demasiado juntas) podrían pasar las dos la comprobación a la vez.
      await bloquearDia(tx, datos.fecha);
      const { huecos } = await disponibilidad(tx, datos, instante);
      if (!huecos.includes(datos.hora)) throw new ErrorHuecoOcupado();
      // Freno al acaparamiento de huecos y al envío de avisos a terceros.
      const activas = await citasActivasDeContacto(tx, datos, ahoraEnSalon(instante).fecha);
      if (activas >= LIMITES.CITAS_ACTIVAS_POR_CONTACTO) throw new ErrorDemasiadasCitas();
      const valeId = datos.vale ? await valeParaCita(tx, datos.vale, datos) : null;
      const turno = await turnoDeHora(tx, datos.fecha, datos.hora);
      const { rows } = await tx.query(
        `INSERT INTO citas (fecha, hora, turno, servicio, duracion_min, nombre, telefono, email, canal, vale_id, comentario)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id`,
        [datos.fecha, datos.hora, turno, datos.servicio, datos.duracion,
          datos.nombre, datos.telefono, datos.email, datos.canal, valeId, datos.comentario ?? ''],
      );
      return { ...datos, id: rows[0].id, turno };
    });
  } catch (err) {
    if (err.code === COD_DUPLICADO) throw new ErrorHuecoOcupado();
    throw err;
  }
}

const etiquetaDe = (masaje) => `${nombreDeServicio(masaje.servicio) ?? 'Masaje'} · ${masaje.duracion} min`;

export class ErrorSolape extends Error {
  constructor(otra) {
    super(`Se solapa con otra cita de ese día, de ${aHora(otra.inicio)} a ${aHora(otra.inicio + otra.duracion)}.`);
    this.status = 409;
    this.campo = 'hora';
  }
}

/** La cita no deja el tiempo de limpieza que pide la matriz con la cita vecina. */
export class ErrorSeparacion extends Error {
  constructor({ motivo, con, limite }) {
    super(motivo === 'anterior'
      ? `Queda demasiado cerca de la cita de las ${aHora(con.inicio)} (${etiquetaDe(con)}): contando la limpieza, no puede empezar antes de las ${aHora(limite)}.`
      : `No deja tiempo de limpieza antes de la cita de las ${aHora(con.inicio)} (${etiquetaDe(con)}): tendría que empezar a las ${aHora(Math.max(limite, 0))} como muy tarde.`);
    this.status = 409;
    this.campo = 'hora';
  }
}

export class ErrorCitaNoExiste extends Error {
  constructor() {
    super('La cita no existe o está cancelada.');
    this.status = 404;
  }
}

/** Turno al que pertenece una hora, según el horario que rige ese día. */
async function turnoDeHora(db, fecha, hora) {
  const { tramos: rows } = await tramosDelDia(db, fecha);
  const minutos = aMinutos(hora);
  const dentro = rows.find((r) => minutos >= aMinutos(r.inicio) && minutos < aMinutos(r.fin));
  if (dentro) return dentro.turno;
  // Fuera del horario habitual: el turno más cercano por delante, o el último.
  const siguiente = rows.find((r) => minutos < aMinutos(r.inicio));
  return (siguiente ?? rows.at(-1))?.turno ?? TURNOS[0];
}

/**
 * Comprueba que una cita puesta por el administrador cabe en su día. No se
 * ciñe al horario ni a la antelación, pero sí a las mismas reglas de
 * separación que la web. En fechas ya pasadas (citas que se anotan para el
 * historial) solo se impide que se pise con otra.
 */
async function comprobarHuecoAdmin(tx, { fecha, hora, servicio, duracion }, { hoy, salvo = null }) {
  const citas = await citasDelDia(tx, fecha, salvo);
  const nuevo = { inicio: aMinutos(hora), duracion, tipo: claveTipo(servicio, duracion) };
  if (fecha < hoy) {
    const pisada = citas.find((c) => nuevo.inicio < c.inicio + c.duracion && c.inicio < nuevo.inicio + duracion);
    if (pisada) throw new ErrorSolape(pisada);
    return;
  }
  const choque = conflicto(await leerReglas(tx), citas, nuevo);
  if (choque) throw choque.motivo === 'solape' ? new ErrorSolape(choque.con) : new ErrorSeparacion(choque);
}

/** Cita creada por el administrador (ver comprobarHuecoAdmin). */
export async function crearCitaAdmin(db, datos, instante = new Date()) {
  return db.transaccion(async (tx) => {
    await bloquearDia(tx, datos.fecha);
    await comprobarHuecoAdmin(tx, datos, { hoy: ahoraEnSalon(instante).fecha });
    const turno = await turnoDeHora(tx, datos.fecha, datos.hora);
    const { rows } = await tx.query(
      `INSERT INTO citas (fecha, hora, turno, servicio, duracion_min, nombre, telefono, email, canal, comentario)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING id`,
      [datos.fecha, datos.hora, turno, datos.servicio, datos.duracion,
        datos.nombre, datos.telefono, datos.email, datos.canal, datos.comentario ?? ''],
    );
    return { ...datos, id: rows[0].id, turno };
  });
}

/**
 * Cambia una cita de día o de hora. Se valida en su nueva posición sin contarse
 * a sí misma, y conserva su masaje y su duración.
 * @returns {Promise<{anterior: object, cita: object}>} la cita antes y después del cambio
 */
export async function moverCita(db, id, { fecha, hora }, instante = new Date()) {
  return db.transaccion(async (tx) => {
    const leer = async () => (await tx.query(
      `SELECT id, to_char(fecha, 'YYYY-MM-DD') AS fecha, hora, servicio, duracion_min AS duracion,
              nombre, telefono, email, comentario, google_evento_id
       FROM citas WHERE id = $1 AND estado = 'confirmada'`,
      [id],
    )).rows[0];
    const anterior = await leer();
    if (!anterior) throw new ErrorCitaNoExiste();
    if (aMinutos(hora) + anterior.duracion > LIMITES.MINUTOS_DIA) {
      throw Object.assign(new Error('La cita no puede terminar después de medianoche.'), { status: 400, campo: 'hora' });
    }
    // Siempre en el mismo orden, para que dos cambios cruzados no se bloqueen entre sí.
    for (const dia of [...new Set([anterior.fecha, fecha])].sort()) await bloquearDia(tx, dia);
    // Con los días ya bloqueados se vuelve a leer: otro cambio pudo adelantarse.
    const ahora = await leer();
    if (!ahora) throw new ErrorCitaNoExiste();
    if (ahora.fecha !== anterior.fecha || ahora.hora !== anterior.hora) {
      throw Object.assign(new Error('Esta cita se acaba de cambiar desde otro sitio. Recarga la lista y vuelve a intentarlo.'), { status: 409, campo: 'hora' });
    }
    await comprobarHuecoAdmin(tx, { ...anterior, fecha, hora }, { hoy: ahoraEnSalon(instante).fecha, salvo: id });
    const turno = await turnoDeHora(tx, fecha, hora);
    // El recordatorio se vuelve a enviar para la nueva hora.
    const cambiada = await tx.query(
      `UPDATE citas SET fecha = $1, hora = $2, turno = $3, recordatorio_en = NULL
       WHERE id = $4 AND estado = 'confirmada' RETURNING id`,
      [fecha, hora, turno, id],
    );
    if (cambiada.rows.length === 0) throw new ErrorCitaNoExiste();
    return { anterior, cita: { ...anterior, fecha, hora, turno } };
  });
}

/** Recuento de citas para el historial del panel. */
export async function resumenDeCitas(db, hoy) {
  const totales = await db.query(
    `SELECT
       count(*) FILTER (WHERE estado = 'confirmada' AND fecha < $1)::int AS realizadas,
       count(*) FILTER (WHERE estado = 'confirmada' AND fecha >= $1)::int AS proximas,
       count(*) FILTER (WHERE estado = 'cancelada')::int AS canceladas,
       count(*) FILTER (WHERE estado = 'confirmada' AND fecha < $1
                          AND to_char(fecha, 'YYYY-MM') = to_char($1::date, 'YYYY-MM'))::int AS este_mes,
       count(*) FILTER (WHERE estado = 'confirmada' AND fecha < $1
                          AND to_char(fecha, 'YYYY') = to_char($1::date, 'YYYY'))::int AS este_ano
     FROM citas`,
    [hoy],
  );
  const porMes = await db.query(
    `SELECT to_char(fecha, 'YYYY-MM') AS mes, count(*)::int AS citas
     FROM citas WHERE estado = 'confirmada' AND fecha < $1
     GROUP BY 1 ORDER BY 1 DESC LIMIT 12`,
    [hoy],
  );
  const porServicio = await db.query(
    `SELECT servicio, duracion_min, count(*)::int AS citas
     FROM citas WHERE estado = 'confirmada' AND fecha < $1
     GROUP BY 1, 2 ORDER BY 3 DESC, 1, 2`,
    [hoy],
  );
  return { ...totales.rows[0], por_mes: porMes.rows, por_servicio: porServicio.rows };
}

export async function registrarAvisos(db, citaId, avisos) {
  for (const aviso of avisos) {
    await db.query(
      'INSERT INTO notificaciones (cita_id, canal, destino, estado, detalle) VALUES ($1, $2, $3, $4, $5)',
      [citaId, aviso.canal, aviso.destino, aviso.estado, aviso.detalle ?? ''],
    );
  }
}

// Reglas de negocio: disponibilidad y creación de citas.
import { AJUSTES_POR_DEFECTO, LIMITES, TURNOS } from './config.js';
import {
  aHora,
  aMinutos,
  ahoraEnSalon,
  diasEntre,
  huecosLibres,
  jornadaContinua,
} from './slots.js';
import { valeParaCita } from './vales.js';
import { tramosDelDia } from './calendario.js';

const COD_DUPLICADO = '23505';

export class ErrorHuecoOcupado extends Error {
  constructor() {
    super('Ese hueco acaba de reservarse. Elige otro, por favor.');
    this.status = 409;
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
    limpieza_min: Number(crudos.limpieza_min),
  };
}

export async function leerHorario(db) {
  const { rows } = await db.query(
    'SELECT dia_semana, turno, inicio, fin, activo FROM horario ORDER BY dia_semana, inicio, turno',
  );
  return rows;
}

/** Turnos que el administrador ha cerrado en una fecha concreta. */
async function turnosBloqueados(db, fecha) {
  const { rows } = await db.query('SELECT turno FROM dias_bloqueados WHERE fecha = $1', [fecha]);
  if (rows.some((r) => r.turno === null)) return new Set(TURNOS);
  return new Set(rows.map((r) => r.turno));
}

async function citasDelDia(db, fecha) {
  const { rows } = await db.query(
    "SELECT hora, duracion_min FROM citas WHERE fecha = $1 AND estado = 'confirmada'",
    [fecha],
  );
  return rows.map((r) => {
    const inicio = aMinutos(r.hora);
    return { inicio, fin: inicio + r.duracion_min };
  });
}

/**
 * Huecos libres de un día. Sin `turno` devuelve los de toda la jornada; con
 * él, solo los que empiezan dentro de ese turno.
 */
export async function disponibilidad(db, { fecha, turno = null, duracion }, instante = new Date()) {
  const ajustes = await leerAjustes(db);
  const ahora = ahoraEnSalon(instante);
  const distancia = diasEntre(ahora.fecha, fecha);
  if (distancia < 0 || distancia > ajustes.max_dias) {
    return { abierto: false, motivo: 'fuera_de_rango', huecos: [] };
  }

  const { tramos } = await tramosDelDia(db, fecha);
  const bloqueados = await turnosBloqueados(db, fecha);
  const abiertos = tramos
    .filter((r) => r.activo && !bloqueados.has(r.turno))
    .map((r) => ({ turno: r.turno, inicio: aMinutos(r.inicio), fin: aMinutos(r.fin) }));
  const pedidos = turno ? abiertos.filter((t) => t.turno === turno) : abiertos;
  if (pedidos.length === 0) return { abierto: false, motivo: 'cerrado', huecos: [] };

  // Los huecos se calculan sobre cada jornada continua (p. ej. 9:00–19:00):
  // los turnos seguidos cuentan como un solo bloque.
  const ocupadas = await citasDelDia(db, fecha);
  const jornadas = new Map();
  for (const tramo of pedidos) {
    const jornada = jornadaContinua(abiertos, tramo.turno);
    jornadas.set(jornada.inicio, { ...jornada, ventana: turno ? tramo : null });
  }
  const huecos = [...jornadas.values()].flatMap((jornada) => huecosLibres({
    inicio: jornada.inicio,
    fin: jornada.fin,
    duracion,
    ocupadas,
    fecha,
    ahora,
    antelacionMin: ajustes.antelacion_horas * 60,
    ventana: jornada.ventana,
    limpieza: ajustes.limpieza_min,
  }));
  return { abierto: true, motivo: null, huecos: [...new Set(huecos)].sort() };
}

export async function crearCita(db, datos, instante = new Date()) {
  try {
    return await db.transaccion(async (tx) => {
      // Serializa las reservas del mismo día: sin esto, dos masajes de distinta
      // duración podrían solaparse si se piden a la vez.
      await tx.query('SELECT pg_advisory_xact_lock(hashtext($1))', [datos.fecha]);
      const { huecos } = await disponibilidad(tx, { fecha: datos.fecha, duracion: datos.duracion }, instante);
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

export class ErrorSolape extends Error {
  constructor(otra) {
    super(`Se solapa con otra cita de ese día, de ${aHora(otra.inicio)} a ${aHora(otra.fin)}.`);
    this.status = 409;
    this.campo = 'hora';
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
 * Cita creada por el administrador. No se ciñe al horario, a la antelación ni
 * a los huecos encadenados: solo se impide que se solape con otra cita.
 */
export async function crearCitaAdmin(db, datos) {
  return db.transaccion(async (tx) => {
    await tx.query('SELECT pg_advisory_xact_lock(hashtext($1))', [datos.fecha]);
    const inicio = aMinutos(datos.hora);
    const fin = inicio + datos.duracion;
    const otra = (await citasDelDia(tx, datos.fecha)).find((c) => inicio < c.fin && c.inicio < fin);
    if (otra) throw new ErrorSolape(otra);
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

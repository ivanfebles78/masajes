// Horario propio de días concretos (calendario del panel), peticiones de
// llamada de los clientes y recordatorios de cita.
import { TURNOS } from './config.js';
import { aMinutos, ahoraEnSalon, diaSemanaISO, sumarDias } from './slots.js';

const HORAS_RECORDATORIO = 24;
const MINUTOS_DIA = 24 * 60;

/** Tramos que rigen en una fecha: los propios de ese día si los hay; si no, los de su día de la semana. */
export async function tramosDelDia(db, fecha) {
  const propios = await db.query(
    'SELECT turno, inicio, fin, activo FROM horario_fechas WHERE fecha = $1 ORDER BY inicio, turno',
    [fecha],
  );
  if (propios.rows.length > 0) return { propio: true, tramos: propios.rows };
  const { rows } = await db.query(
    'SELECT turno, inicio, fin, activo FROM horario WHERE dia_semana = $1 ORDER BY inicio, turno',
    [diaSemanaISO(fecha)],
  );
  return { propio: false, tramos: rows };
}

/** Un mes completo para el calendario del panel: horario de cada día, si es propio y cuántas citas tiene. */
export async function mesDelPanel(db, anio, mes) {
  const primero = `${anio}-${String(mes).padStart(2, '0')}-01`;
  const dias = new Date(Date.UTC(anio, mes, 0)).getUTCDate();
  const ultimo = sumarDias(primero, dias - 1);
  const [semanal, propios, citas, cierres] = await Promise.all([
    db.query('SELECT dia_semana, turno, inicio, fin, activo FROM horario ORDER BY inicio, turno'),
    db.query(
      `SELECT to_char(fecha, 'YYYY-MM-DD') AS fecha, turno, inicio, fin, activo
       FROM horario_fechas WHERE fecha BETWEEN $1 AND $2 ORDER BY inicio, turno`,
      [primero, ultimo],
    ),
    db.query(
      `SELECT to_char(fecha, 'YYYY-MM-DD') AS fecha, count(*)::int AS citas
       FROM citas WHERE estado = 'confirmada' AND fecha BETWEEN $1 AND $2 GROUP BY 1`,
      [primero, ultimo],
    ),
    db.query(
      `SELECT to_char(fecha, 'YYYY-MM-DD') AS fecha FROM dias_bloqueados
       WHERE turno IS NULL AND fecha BETWEEN $1 AND $2`,
      [primero, ultimo],
    ),
  ]);
  const citasDe = new Map(citas.rows.map((r) => [r.fecha, r.citas]));
  const cerrados = new Set(cierres.rows.map((r) => r.fecha));
  const sinFecha = ({ turno, inicio, fin, activo }) => ({ turno, inicio, fin, activo });
  return Array.from({ length: dias }, (_, i) => {
    const fecha = sumarDias(primero, i);
    const delDia = propios.rows.filter((r) => r.fecha === fecha);
    const tramos = delDia.length > 0 ? delDia : semanal.rows.filter((r) => r.dia_semana === diaSemanaISO(fecha));
    return {
      fecha,
      propio: delDia.length > 0,
      cerrado_por_bloqueo: cerrados.has(fecha),
      citas: citasDe.get(fecha) ?? 0,
      tramos: tramos.map(sinFecha),
    };
  });
}

export async function guardarHorarioDeFecha(db, fecha, filas) {
  await db.transaccion(async (tx) => {
    await tx.query('DELETE FROM horario_fechas WHERE fecha = $1', [fecha]);
    for (const f of filas) {
      await tx.query(
        'INSERT INTO horario_fechas (fecha, turno, inicio, fin, activo) VALUES ($1, $2, $3, $4, $5)',
        [fecha, f.turno, f.inicio, f.fin, f.activo],
      );
    }
  });
}

export async function quitarHorarioDeFecha(db, fecha) {
  await db.query('DELETE FROM horario_fechas WHERE fecha = $1', [fecha]);
}

/**
 * Días del rango que NO siguen el horario semanal, para el calendario público:
 * { 'YYYY-MM-DD': true (abre) | false (cierra) }.
 */
export async function diasEspeciales(db, desde, hasta) {
  const [propios, cierres] = await Promise.all([
    db.query(
      `SELECT to_char(fecha, 'YYYY-MM-DD') AS fecha, bool_or(activo) AS abre
       FROM horario_fechas WHERE fecha BETWEEN $1 AND $2 GROUP BY 1`,
      [desde, hasta],
    ),
    db.query(
      `SELECT to_char(fecha, 'YYYY-MM-DD') AS fecha FROM dias_bloqueados
       WHERE turno IS NULL AND fecha BETWEEN $1 AND $2`,
      [desde, hasta],
    ),
  ]);
  return {
    ...Object.fromEntries(propios.rows.map((r) => [r.fecha, r.abre])),
    ...Object.fromEntries(cierres.rows.map((r) => [r.fecha, false])),
  };
}

/* ---------- «Que me llamen» ---------- */
export async function pedirLlamada(db, { nombre, telefono, comentario }) {
  await db.query('INSERT INTO llamadas (nombre, telefono, comentario) VALUES ($1, $2, $3)', [nombre, telefono, comentario]);
}

export async function llamadasPendientes(db) {
  const { rows } = await db.query(
    `SELECT id, nombre, telefono, comentario,
            to_char(creada_en AT TIME ZONE 'Europe/Madrid', 'YYYY-MM-DD HH24:MI') AS creada
     FROM llamadas WHERE atendida = FALSE ORDER BY creada_en, id LIMIT 200`,
  );
  return rows;
}

export async function marcarLlamadaAtendida(db, id) {
  const { rows } = await db.query('UPDATE llamadas SET atendida = TRUE WHERE id = $1 AND atendida = FALSE RETURNING id', [id]);
  return rows.length > 0;
}

/* ---------- Recordatorio el día antes ---------- */
/**
 * Avisa a quien tiene cita en las próximas 24 horas y todavía no ha recibido
 * recordatorio. Cada cita se «reserva» con un UPDATE antes de enviar, de modo
 * que dos ejecuciones simultáneas no la avisan dos veces.
 * @returns {Promise<number>} recordatorios enviados
 */
export async function enviarRecordatorios({ db, notificador, leerAjustes, registrarAvisos }, instante = new Date()) {
  const ahora = ahoraEnSalon(instante);
  const manana = sumarDias(ahora.fecha, 1);
  const { rows } = await db.query(
    `SELECT id, to_char(fecha, 'YYYY-MM-DD') AS fecha, hora, servicio, duracion_min AS duracion, nombre, telefono, email, canal
     FROM citas
     WHERE estado = 'confirmada' AND recordatorio_en IS NULL AND fecha IN ($1, $2)
       AND (telefono IS NOT NULL OR email IS NOT NULL)
       AND creada_en < now() - interval '3 hours'`,
    [ahora.fecha, manana],
  );
  const proximas = rows.filter((c) => {
    const faltan = (c.fecha === ahora.fecha ? 0 : MINUTOS_DIA) + aMinutos(c.hora) - ahora.minutos;
    return faltan > 0 && faltan <= HORAS_RECORDATORIO * 60;
  });
  if (proximas.length === 0) return 0;
  const ajustes = await leerAjustes(db);
  let enviados = 0;
  for (const cita of proximas) {
    const mia = await db.query(
      'UPDATE citas SET recordatorio_en = now() WHERE id = $1 AND recordatorio_en IS NULL RETURNING id',
      [cita.id],
    );
    if (mia.rows.length === 0) continue;
    try {
      const avisos = await notificador.enviarRecordatorio(cita, ajustes);
      await registrarAvisos(db, cita.id, avisos.map((a) => ({ ...a, detalle: 'Recordatorio' })));
      enviados += 1;
    } catch (err) {
      console.error('[recordatorios] No se pudo avisar de la cita', cita.id, err.message);
      // Se suelta la marca para volver a intentarlo en la siguiente pasada.
      await db.query('UPDATE citas SET recordatorio_en = NULL WHERE id = $1', [cita.id]).catch(() => {});
    }
  }
  return enviados;
}

export const TURNOS_DEL_DIA = TURNOS;

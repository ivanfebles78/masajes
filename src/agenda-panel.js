// Agenda del panel: para cada día con citas, los tramos de limpieza entre
// masajes, los ratos libres, los turnos cerrados a mano y las parejas de citas
// que no respetan la separación. Todo se calcula al vuelo con el motor
// (motor.js) a partir de las citas: nada de esto se guarda.
import { aHora, tramosLibres } from './slots.js';
import { incompatibilidades, periodosDeLimpieza } from './motor.js';
import { leerReglas } from './limpieza.js';
import { comoMasaje, horarioDeFechas, jornadasDe } from './servicio.js';

const enHoras = ({ inicio, fin }) => ({ inicio: aHora(inicio), fin: aHora(fin) });
const resumenDe = (masaje) => ({ hora: aHora(masaje.inicio), servicio: masaje.servicio, duracion: masaje.duracion });

/** Citas agrupadas por fecha, ya como masajes del motor. */
function porFecha(filas) {
  const dias = new Map();
  for (const fila of filas) dias.set(fila.fecha, [...(dias.get(fila.fecha) ?? []), comoMasaje(fila)]);
  return dias;
}

const avisosDe = (reglas, fecha, masajes) => incompatibilidades(reglas, masajes).map(({ anterior, siguiente, faltan }) => (
  { fecha, anterior: resumenDe(anterior), siguiente: resumenDe(siguiente), faltan }
));

/**
 * @param {{fecha: string, hora: string, servicio: string, duracion_min: number, estado: string, id: number}[]} citas
 *   las del listado del panel (las canceladas no cuentan)
 * @param {string} hoy los ratos libres y los cierres solo se calculan de hoy en adelante
 * @returns {Promise<Record<string, {limpiezas: object[], libres: object[], cerrados: string[], avisos: object[]}>>}
 */
export async function agendaDeCitas(db, citas, hoy) {
  const dias = porFecha(citas.filter((c) => c.estado === 'confirmada'));
  if (dias.size === 0) return {};
  const [reglas, horario] = await Promise.all([
    leerReglas(db),
    horarioDeFechas(db, [...dias.keys()].filter((fecha) => fecha >= hoy)),
  ]);
  return Object.fromEntries([...dias].map(([fecha, masajes]) => {
    const limpiezas = periodosDeLimpieza(reglas, masajes);
    const delDia = horario.get(fecha);
    const ocupado = [...masajes.map((m) => ({ inicio: m.inicio, fin: m.inicio + m.duracion })), ...limpiezas];
    const libres = delDia
      ? jornadasDe(delDia.abiertos).flatMap((jornada) => tramosLibres(jornada.inicio, jornada.fin, ocupado))
      : [];
    return [fecha, {
      limpiezas: limpiezas.map((l) => ({ ...enHoras(l), minutos: l.minutos, cierre: l.cierre })),
      libres: libres.sort((x, y) => x.inicio - y.inicio).map(enHoras),
      cerrados: delDia?.cerrados ?? [],
      // Las citas pasadas ya ocurrieron así: no se avisa de lo que no se puede arreglar.
      avisos: fecha >= hoy ? avisosDe(reglas, fecha, masajes) : [],
    }];
  }));
}

/**
 * Citas confirmadas, de `desde` en adelante (o solo las de `soloFecha`), que
 * quedan más juntas de lo que piden las reglas. Sirve para avisar al
 * administrador: las citas no se tocan nunca solas.
 * @param {import('./motor.js').Reglas} [reglas] por defecto, las guardadas
 */
export async function citasIncompatibles(db, { desde, soloFecha = null, reglas = null }) {
  const { rows } = await db.query(
    `SELECT id, to_char(fecha, 'YYYY-MM-DD') AS fecha, hora, servicio, duracion_min
     FROM citas
     WHERE estado = 'confirmada' AND fecha >= $1 AND ($2::date IS NULL OR fecha = $2)
     ORDER BY fecha, hora`,
    [desde, soloFecha],
  );
  const vigentes = reglas ?? await leerReglas(db);
  return [...porFecha(rows)].flatMap(([fecha, masajes]) => avisosDe(vigentes, fecha, masajes));
}

// Motor de disponibilidad. Lógica pura, sin base de datos: es la única fuente
// de verdad de las reglas de separación entre masajes. Lo usan la web pública,
// la creación y el cambio de citas desde el panel y la agenda del panel.
//
// La separación entre dos masajes seguidos se mide de INICIO a INICIO y vale
//   duración del masaje anterior + limpieza(anterior → siguiente)
// La limpieza depende de la pareja y del sentido (matriz direccional).
import { aHora } from './slots.js';

/**
 * @typedef {{id?: number, inicio: number, duracion: number, tipo: string}} Masaje
 *   `inicio` en minutos desde medianoche; `tipo` es la clave «servicio|duración».
 * @typedef {{matriz: Record<string, Record<string, number>>, defecto: number, cierre: number, intervalo: number}} Reglas
 *   `matriz[anterior][siguiente]` = minutos de limpieza; `defecto` para las parejas sin regla.
 * @typedef {{inicio: number, fin: number, ultima?: boolean, ventana?: {inicio: number, fin: number} | null}} Jornada
 */

/** Clave de un tipo de masaje: «shiatsu|75», «camilla|60»… */
export const claveTipo = (servicio, duracion) => `${servicio}|${duracion}`;

const finDe = (masaje) => masaje.inicio + masaje.duracion;
const porInicio = (citas) => [...citas].sort((x, y) => x.inicio - y.inicio);

/** Minutos de limpieza y preparación entre dos masajes seguidos. */
export function limpiezaEntre(reglas, anterior, siguiente) {
  const minutos = reglas.matriz?.[anterior.tipo]?.[siguiente.tipo];
  return Number.isInteger(minutos) && minutos >= 0 ? minutos : reglas.defecto;
}

/** Minutos mínimos entre el inicio de un masaje y el inicio del siguiente. */
export function separacion(reglas, anterior, siguiente) {
  return anterior.duracion + limpiezaEntre(reglas, anterior, siguiente);
}

/**
 * Por qué un masaje nuevo no cabe entre las citas de su día, o `null` si cabe.
 * - `solape`: pisa otra cita.
 * - `anterior`: empieza demasiado pronto tras la cita anterior (`limite` = primer inicio válido).
 * - `siguiente`: no deja tiempo antes de la cita siguiente (`limite` = último inicio válido).
 * @param {Reglas} reglas
 * @param {Masaje[]} citas las demás citas confirmadas del día
 * @param {Masaje} nuevo
 * @returns {{motivo: 'solape' | 'anterior' | 'siguiente', con: Masaje, limite?: number} | null}
 */
export function conflicto(reglas, citas, nuevo) {
  const ordenadas = porInicio(citas);
  const pisada = ordenadas.find((c) => nuevo.inicio < finDe(c) && c.inicio < finDe(nuevo));
  if (pisada) return { motivo: 'solape', con: pisada };

  // Se mira cada cita, no solo la vecina: con duraciones distintas (o citas antiguas
  // que se pisan) la que más aprieta puede no ser la más cercana.
  const previas = ordenadas.filter((c) => c.inicio <= nuevo.inicio)
    .map((con) => ({ con, limite: con.inicio + separacion(reglas, con, nuevo) }));
  const antes = previas.reduce((peor, x) => (!peor || x.limite > peor.limite ? x : peor), null);
  if (antes && nuevo.inicio < antes.limite) return { motivo: 'anterior', ...antes };

  const posteriores = ordenadas.filter((c) => c.inicio > nuevo.inicio)
    .map((con) => ({ con, limite: con.inicio - separacion(reglas, nuevo, con) }));
  const despues = posteriores.reduce((peor, x) => (!peor || x.limite < peor.limite ? x : peor), null);
  if (despues && nuevo.inicio > despues.limite) return { motivo: 'siguiente', ...despues };
  return null;
}

/**
 * Horas de inicio que se pueden ofrecer para un masaje, de menor a mayor.
 * Se prueba una hora cada `reglas.intervalo` minutos, alineada con el reloj;
 * el masaje tiene que caber entero en su jornada (más la limpieza de
 * cierre, si es el último tramo del día) y respetar la separación con la cita
 * anterior y con la siguiente.
 * @param {{jornadas: Jornada[], citas: Masaje[], tipo: string, duracion: number, reglas: Reglas, desde?: number}} datos
 *   `desde`: primer minuto en que se puede empezar (hora actual más la antelación).
 * @returns {{inicio: string, fin: string}[]}
 */
export function horasDisponibles({ jornadas, citas, tipo, duracion, reglas, desde = 0 }) {
  const inicios = new Set();
  for (const jornada of jornadas) {
    const ultimoInicio = jornada.fin - duracion - (jornada.ultima ? reglas.cierre : 0);
    // La rejilla va con el reloj (en punto, y media…), no con la hora de apertura.
    const primera = Math.ceil(jornada.inicio / reglas.intervalo) * reglas.intervalo;
    for (let t = primera; t <= ultimoInicio; t += reglas.intervalo) {
      if (t < desde) continue;
      if (jornada.ventana && (t < jornada.ventana.inicio || t >= jornada.ventana.fin)) continue;
      if (conflicto(reglas, citas, { inicio: t, duracion, tipo }) === null) inicios.add(t);
    }
  }
  return [...inicios].sort((x, y) => x - y).map((t) => ({ inicio: aHora(t), fin: aHora(t + duracion) }));
}

/**
 * Tramos de limpieza de un día, calculados a partir de sus citas (nunca se
 * guardan): tras cada masaje, la limpieza que pide el masaje que le sigue; y
 * tras el último, la de cierre si está configurada.
 * @returns {{inicio: number, fin: number, minutos: number, cierre: boolean}[]}
 */
export function periodosDeLimpieza(reglas, citas) {
  const ordenadas = porInicio(citas);
  return ordenadas.flatMap((cita, i) => {
    const siguiente = ordenadas[i + 1];
    const minutos = siguiente ? limpiezaEntre(reglas, cita, siguiente) : reglas.cierre;
    // Si las citas están más juntas de lo debido, la limpieza llega solo hasta la siguiente.
    const fin = siguiente ? Math.min(finDe(cita) + minutos, siguiente.inicio) : finDe(cita) + minutos;
    return fin > finDe(cita) ? [{ inicio: finDe(cita), fin, minutos: fin - finDe(cita), cierre: !siguiente }] : [];
  });
}

/**
 * Parejas de citas consecutivas que no respetan la separación (por ejemplo,
 * tras cambiar la matriz o por citas puestas a mano antes de existir la regla).
 * @returns {{anterior: Masaje, siguiente: Masaje, faltan: number}[]}
 */
export function incompatibilidades(reglas, citas) {
  const ordenadas = porInicio(citas);
  return ordenadas.slice(1).flatMap((siguiente, i) => {
    const anterior = ordenadas[i];
    const faltan = anterior.inicio + separacion(reglas, anterior, siguiente) - siguiente.inicio;
    return faltan > 0 ? [{ anterior, siguiente, faltan }] : [];
  });
}

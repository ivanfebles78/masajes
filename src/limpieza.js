// Configuración de los tiempos de limpieza y preparación: la matriz por pareja
// de masajes, la limpieza de cierre y el intervalo entre horas ofrecidas. Se
// guarda en la tabla `ajustes`, así que cambia sin tocar el código ni redesplegar.
import { AJUSTES_POR_DEFECTO, INTERVALOS_VALIDOS, MATRIZ_LIMPIEZA } from './config.js';
import { claveTipo } from './motor.js';
import { servicios } from './tratamientos.js';

const CLAVES = Object.freeze(['limpieza_matriz', 'limpieza_min', 'limpieza_cierre_min', 'intervalo_min']);

/** @returns {import('./motor.js').Reglas} */
export function reglasPorDefecto() {
  return {
    matriz: MATRIZ_LIMPIEZA,
    defecto: Number(AJUSTES_POR_DEFECTO.limpieza_min),
    cierre: Number(AJUSTES_POR_DEFECTO.limpieza_cierre_min),
    intervalo: Number(AJUSTES_POR_DEFECTO.intervalo_min),
  };
}

const esObjeto = (valor) => typeof valor === 'object' && valor !== null && !Array.isArray(valor);

/** La matriz guardada; si el texto no se puede leer, la de partida. */
function leerMatriz(texto) {
  try {
    const matriz = JSON.parse(texto);
    if (esObjeto(matriz) && Object.values(matriz).every(esObjeto)) return matriz;
  } catch {
    // Texto corrupto: se sigue con la matriz de partida para no dejar la web sin horas.
  }
  return MATRIZ_LIMPIEZA;
}

const entero = (valor, porDefecto) => (Number.isInteger(Number(valor)) && Number(valor) >= 0 ? Number(valor) : porDefecto);

/** Reglas vigentes para el motor de disponibilidad. */
export async function leerReglas(db) {
  const { rows } = await db.query(
    "SELECT clave, valor FROM ajustes WHERE clave IN ('limpieza_matriz', 'limpieza_min', 'limpieza_cierre_min', 'intervalo_min')",
  );
  const guardado = Object.fromEntries(rows.map((r) => [r.clave, r.valor]));
  const base = reglasPorDefecto();
  const intervalo = entero(guardado.intervalo_min, base.intervalo);
  return {
    matriz: guardado.limpieza_matriz === undefined ? base.matriz : leerMatriz(guardado.limpieza_matriz),
    defecto: entero(guardado.limpieza_min, base.defecto),
    cierre: entero(guardado.limpieza_cierre_min, base.cierre),
    intervalo: INTERVALOS_VALIDOS.includes(intervalo) ? intervalo : base.intervalo,
  };
}

/** @param {import('./motor.js').Reglas} reglas ya validadas */
export async function guardarReglas(db, reglas) {
  const valores = {
    limpieza_matriz: JSON.stringify(reglas.matriz),
    limpieza_min: String(reglas.defecto),
    limpieza_cierre_min: String(reglas.cierre),
    intervalo_min: String(reglas.intervalo),
  };
  await db.transaccion(async (tx) => {
    for (const clave of CLAVES) {
      await tx.query(
        `INSERT INTO ajustes (clave, valor) VALUES ($1, $2)
         ON CONFLICT (clave) DO UPDATE SET valor = EXCLUDED.valor`,
        [clave, valores[clave]],
      );
    }
  });
}

/** Tipos de masaje que se pueden reservar hoy: una entrada por servicio y duración. */
export function tiposDeMasaje() {
  return servicios().flatMap((s) => s.duraciones.map((duracion) => ({
    clave: claveTipo(s.id, duracion), servicio: s.id, duracion, nombre: s.nombre, extra: s.extra === true,
  })));
}

/**
 * La matriz completa para el panel: una celda por cada pareja de tipos
 * actuales, con su valor guardado o, si no tiene regla, el de por defecto.
 */
export function matrizCompleta(reglas, tipos = tiposDeMasaje()) {
  return Object.fromEntries(tipos.map((anterior) => [
    anterior.clave,
    Object.fromEntries(tipos.map((siguiente) => {
      const minutos = reglas.matriz?.[anterior.clave]?.[siguiente.clave];
      return [siguiente.clave, Number.isInteger(minutos) && minutos >= 0 ? minutos : reglas.defecto];
    })),
  ]));
}

// Tratamientos añadidos desde el panel, además del Shiatsu y la camilla (que
// son fijos y están en config.js). Cada uno es un masaje de una sola duración,
// con su sesión suelta en la tienda y su ficha en la web.
//
// Se guardan en la base de datos y se tienen en memoria (se recargan al
// arrancar y cada vez que el administrador añade o quita uno), para que la
// validación de reservas siga siendo inmediata.
import { PRODUCTOS, SERVICIOS } from './config.js';

export const MAX_TRATAMIENTOS = 12;

let guardados = Object.freeze([]); // todos, también los retirados (para nombrar citas antiguas)

const idServicio = (id) => `extra-${id}`;
const idProducto = (id) => `extra-${id}-sesion`;
const claveFicha = (id) => `ficha-extra-${id}`;
const RE_SERVICIO_EXTRA = /^extra-(\d{1,9})$/;

const comoServicio = (t) => Object.freeze({
  id: idServicio(t.id), nombre: t.nombre, duraciones: Object.freeze([t.duracion_min]), extra: true,
});
const comoProducto = (t) => Object.freeze({
  id: idProducto(t.id), servicio: idServicio(t.id), tipo: 'sesion', duracion: t.duracion_min,
  nombre: `${t.nombre} · sesión de ${t.duracion_min} min`, nombre_servicio: t.nombre,
  precio_cent: t.precio_cent, nota: '', extra: true,
});

const activos = () => guardados.filter((t) => t.activo);

/** Lee los tratamientos de la base de datos y los deja en memoria. */
export async function cargarTratamientos(db) {
  const { rows } = await db.query('SELECT id, nombre, duracion_min, precio_cent, activo FROM tratamientos ORDER BY id');
  guardados = Object.freeze(rows.map((r) => Object.freeze({ ...r })));
}

/** Masajes que se pueden reservar: los fijos y los añadidos desde el panel. */
export const servicios = () => [...SERVICIOS, ...activos().map(comoServicio)];
/** Catálogo de la tienda, con los precios de partida. */
export const productos = () => [...PRODUCTOS, ...activos().map(comoProducto)];
export const buscarServicio = (id) => servicios().find((s) => s.id === id) ?? null;
export const buscarProducto = (id) => productos().find((p) => p.id === id) ?? null;

/** Nombre de un masaje, aunque el tratamiento ya se haya retirado; `null` si no se conoce. */
export function nombreDeServicio(id) {
  const fijo = SERVICIOS.find((s) => s.id === id);
  if (fijo) return fijo.nombre;
  const extra = RE_SERVICIO_EXTRA.exec(id ?? '');
  return guardados.find((t) => extra && t.id === Number(extra[1]))?.nombre ?? null;
}

/** Tratamientos añadidos que siguen activos, para el panel. */
export function listarTratamientos() {
  return activos().map((t) => ({
    id: t.id, nombre: t.nombre, duracion_min: t.duracion_min, servicio: idServicio(t.id), producto: idProducto(t.id),
  }));
}

/** Nombres de todos los tratamientos añadidos (también los retirados), para listar citas y vales. */
export function nombresDeTratamientos() {
  return guardados.map((t) => ({
    servicio: idServicio(t.id), producto: idProducto(t.id), nombre: t.nombre, duracion_min: t.duracion_min,
  }));
}

export class ErrorTratamiento extends Error {
  constructor(mensaje, status = 400) {
    super(mensaje);
    this.status = status;
  }
}

/**
 * Añade un tratamiento: queda reservable, con su precio y con una ficha propia
 * en la sección de masajes (que luego se edita como las demás).
 * @param {{nombre: string, duracion: number, precio_cent: number, descripcion: string}} datos
 */
export async function crearTratamiento(db, datos) {
  const id = await db.transaccion(async (tx) => {
    const { rows: [{ total }] } = await tx.query('SELECT count(*)::int AS total FROM tratamientos WHERE activo');
    if (total >= MAX_TRATAMIENTOS) {
      throw new ErrorTratamiento(`Ya hay ${MAX_TRATAMIENTOS} tratamientos añadidos. Quita alguno antes de añadir otro.`);
    }
    const { rows } = await tx.query(
      'INSERT INTO tratamientos (nombre, duracion_min, precio_cent) VALUES ($1, $2, $3) RETURNING id',
      [datos.nombre, datos.duracion, datos.precio_cent],
    );
    const nuevo = rows[0].id;
    await tx.query(
      `INSERT INTO secciones (clave, tipo, dentro_de, antetitulo, titulo, texto, posicion)
       VALUES ($1, 'ficha-extra', 'masajes', $2, $3, $4, (SELECT COALESCE(max(posicion), 0) + 1 FROM secciones))`,
      [claveFicha(nuevo), `${datos.duracion} minutos`, datos.nombre, datos.descripcion],
    );
    return nuevo;
  });
  await cargarTratamientos(db);
  return id;
}

/**
 * Retira un tratamiento: deja de ofrecerse y se borra su ficha. Las citas ya
 * dadas se conservan con su nombre.
 */
export async function retirarTratamiento(db, id) {
  await db.transaccion(async (tx) => {
    const { rows } = await tx.query('UPDATE tratamientos SET activo = FALSE WHERE id = $1 AND activo RETURNING id', [id]);
    if (rows.length === 0) throw new ErrorTratamiento('Ese tratamiento ya no existe.', 404);
    await tx.query('DELETE FROM secciones WHERE clave = $1', [claveFicha(id)]);
    await tx.query('DELETE FROM precios WHERE producto_id = $1', [idProducto(id)]);
  });
  await cargarTratamientos(db);
}

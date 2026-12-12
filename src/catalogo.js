// Catálogo de la tienda con los precios vigentes: los productos fijos
// (src/config.js) y los tratamientos añadidos desde el panel. El precio de
// cada uno lo define el administrador.
import { productos } from './tratamientos.js';

export const PRECIO_MIN_CENT = 100;
export const PRECIO_MAX_CENT = 200_000;

/** Productos con el precio guardado en el panel o, si no hay, el de partida. */
export async function leerProductos(db) {
  const { rows } = await db.query('SELECT producto_id, precio_cent FROM precios');
  const guardado = new Map(rows.map((r) => [r.producto_id, r.precio_cent]));
  return productos().map((p) => ({ ...p, precio_cent: guardado.get(p.id) ?? p.precio_cent }));
}

/** @param {{id: string, precio_cent: number}[]} precios */
export async function guardarPrecios(db, precios) {
  await db.transaccion(async (tx) => {
    for (const { id, precio_cent: precio } of precios) {
      await tx.query(
        `INSERT INTO precios (producto_id, precio_cent) VALUES ($1, $2)
         ON CONFLICT (producto_id) DO UPDATE SET precio_cent = EXCLUDED.precio_cent`,
        [id, precio],
      );
    }
  });
}

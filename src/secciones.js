// Secciones editables de la web: lectura, alta, cambios, borrado y orden.
import { SECCIONES_INICIALES, SIEMPRE_VISIBLES } from './secciones-iniciales.js';

const CAMPOS = 'id, clave, tipo, dentro_de, antetitulo, titulo, texto, media_tipo, media_url, posicion, visible';

export class ErrorSeccion extends Error {
  constructor(mensaje, status = 400) {
    super(mensaje);
    this.status = status;
  }
}

/** Siembra el contenido inicial la primera vez (tabla vacía). */
export async function sembrarSecciones(db) {
  // En una transacción: si el arranque se corta a medias no queda una web incompleta.
  await db.transaccion(async (tx) => {
    const hay = await tx.query('SELECT 1 FROM secciones LIMIT 1');
    if (hay.rows.length > 0) return;
    for (const [indice, s] of SECCIONES_INICIALES.entries()) {
      await tx.query(
        `INSERT INTO secciones (clave, tipo, dentro_de, antetitulo, titulo, texto, media_tipo, media_url, posicion)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [s.clave, s.tipo, s.dentro_de, s.antetitulo, s.titulo, s.texto, s.media_tipo, s.media_url, indice + 1],
      );
    }
  });
}

/** Todas las secciones, en el orden en que se muestran (la portada, siempre primera). */
export async function listarSecciones(db) {
  const { rows } = await db.query(
    `SELECT ${CAMPOS} FROM secciones ORDER BY (tipo = 'portada') DESC, posicion, id`,
  );
  return rows;
}

async function buscar(db, id) {
  const { rows } = await db.query(`SELECT ${CAMPOS} FROM secciones WHERE id = $1`, [id]);
  if (rows.length === 0) throw new ErrorSeccion('Esa sección ya no existe.', 404);
  return rows[0];
}

/** Reescribe las posiciones de las secciones principales según la lista de ids. */
async function numerar(tx, ids) {
  for (const [indice, id] of ids.entries()) {
    await tx.query('UPDATE secciones SET posicion = $1 WHERE id = $2 AND dentro_de IS NULL', [indice + 1, id]);
  }
}

async function idsPrincipales(tx) {
  const { rows } = await tx.query(
    "SELECT id FROM secciones WHERE dentro_de IS NULL ORDER BY (tipo = 'portada') DESC, posicion, id",
  );
  return rows.map((r) => r.id);
}

/**
 * Crea una sección propia y la coloca justo después de `despuesDe` (id de otra
 * sección principal). Sin él, o si no existe, va al final.
 */
export async function crearSeccion(db, datos, despuesDe = null) {
  return db.transaccion(async (tx) => {
    const { rows } = await tx.query(
      `INSERT INTO secciones (tipo, antetitulo, titulo, texto, media_tipo, media_url, visible, posicion)
       VALUES ('libre', $1, $2, $3, $4, $5, $6, 100000) RETURNING id`,
      [datos.antetitulo, datos.titulo, datos.texto, datos.media_tipo, datos.media_url, datos.visible],
    );
    const nuevo = rows[0].id;
    const resto = (await idsPrincipales(tx)).filter((id) => id !== nuevo);
    const indice = resto.indexOf(despuesDe);
    const orden = indice === -1 ? [...resto, nuevo] : [...resto.slice(0, indice + 1), nuevo, ...resto.slice(indice + 1)];
    await numerar(tx, orden);
    return nuevo;
  });
}

export async function actualizarSeccion(db, id, datos) {
  const actual = await buscar(db, id);
  const visible = SIEMPRE_VISIBLES.includes(actual.tipo) ? true : datos.visible;
  await db.query(
    `UPDATE secciones SET antetitulo = $1, titulo = $2, texto = $3, media_tipo = $4, media_url = $5, visible = $6
     WHERE id = $7`,
    [datos.antetitulo, datos.titulo, datos.texto, datos.media_tipo, datos.media_url, visible, id],
  );
}

export async function borrarSeccion(db, id) {
  const actual = await buscar(db, id);
  if (actual.tipo !== 'libre') {
    throw new ErrorSeccion('Esta sección forma parte de la web y no se puede borrar. Puedes ocultarla.');
  }
  await db.query('DELETE FROM secciones WHERE id = $1', [id]);
}

/** Aplica un orden nuevo a las secciones principales. La portada no se mueve. */
export async function ordenarSecciones(db, ids) {
  await db.transaccion(async (tx) => {
    const actuales = await idsPrincipales(tx);
    const pedidos = ids.filter((id) => actuales.includes(id));
    if (new Set(pedidos).size !== actuales.length) {
      throw new ErrorSeccion('El orden enviado no coincide con las secciones actuales. Recarga la página.');
    }
    await numerar(tx, pedidos);
  });
}

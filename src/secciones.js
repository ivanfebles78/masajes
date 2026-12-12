// Secciones editables de la web: lectura (en cualquier idioma), alta, cambios, borrado y orden.
import { SECCIONES_INICIALES, SIEMPRE_VISIBLES, TRADUCCIONES_INICIALES } from './secciones-iniciales.js';

const CAMPOS = 'id, clave, tipo, dentro_de, antetitulo, titulo, texto, media_tipo, media_url, posicion, visible';
const ORDEN = "(tipo = 'portada') DESC, posicion, id";
export const IDIOMAS_TRADUCIBLES = Object.freeze(['en', 'eu']);

export class ErrorSeccion extends Error {
  constructor(mensaje, status = 400) {
    super(mensaje);
    this.status = status;
  }
}

/** Ejecuta `tarea` una sola vez en la vida de la base de datos, anotándolo en `ajustes`. */
async function unaVez(db, marca, tarea) {
  await db.transaccion(async (tx) => {
    await tx.query('SELECT pg_advisory_xact_lock(hashtext($1))', [marca]);
    const hecha = await tx.query('SELECT 1 FROM ajustes WHERE clave = $1', [marca]);
    if (hecha.rows.length > 0) return;
    await tarea(tx);
    await tx.query('INSERT INTO ajustes (clave, valor) VALUES ($1, $2)', [marca, '1']);
  });
}

async function guardarTraduccion(tx, seccionId, idioma, { antetitulo, titulo, texto }) {
  if (!antetitulo && !titulo && !texto) {
    await tx.query('DELETE FROM secciones_i18n WHERE seccion_id = $1 AND idioma = $2', [seccionId, idioma]);
    return;
  }
  await tx.query(
    `INSERT INTO secciones_i18n (seccion_id, idioma, antetitulo, titulo, texto) VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (seccion_id, idioma)
     DO UPDATE SET antetitulo = EXCLUDED.antetitulo, titulo = EXCLUDED.titulo, texto = EXCLUDED.texto`,
    [seccionId, idioma, antetitulo, titulo, texto],
  );
}

/** Siembra el contenido inicial la primera vez (tabla vacía) y aplica los cambios de versiones posteriores. */
export async function sembrarSecciones(db) {
  // En una transacción: si el arranque se corta a medias no queda una web incompleta.
  await db.transaccion(async (tx) => {
    await tx.query("SELECT pg_advisory_xact_lock(hashtext('sembrar_secciones'))");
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

  // La sección de ventosas se retiró de la web, y el texto de regalo ya no habla del carrito.
  await unaVez(db, 'migracion_sin_ventosas', async (tx) => {
    await tx.query("DELETE FROM secciones WHERE clave = 'ventosas'");
    const nuevo = SECCIONES_INICIALES.find((s) => s.clave === 'masajes').texto;
    await tx.query(
      "UPDATE secciones SET texto = $1 WHERE clave = 'masajes' AND texto LIKE '%añádelo al carrito%'",
      [nuevo],
    );
  });

  await unaVez(db, 'traducciones_iniciales', async (tx) => {
    const { rows } = await tx.query('SELECT id, clave FROM secciones WHERE clave IS NOT NULL');
    for (const { id, clave } of rows) {
      for (const idioma of IDIOMAS_TRADUCIBLES) {
        const traduccion = TRADUCCIONES_INICIALES[clave]?.[idioma];
        if (traduccion) await guardarTraduccion(tx, id, idioma, traduccion);
      }
    }
  });

  // Sección «para empresas» con el dosier descargable, al final de la web. El
  // recuadro antiguo de la zona de contacto se oculta: decía lo mismo.
  await unaVez(db, 'migracion_empresas', async (tx) => {
    const existe = await tx.query("SELECT 1 FROM secciones WHERE clave = 'empresas'");
    if (existe.rows.length === 0) {
      const s = SECCIONES_INICIALES.find((x) => x.clave === 'empresas');
      const { rows } = await tx.query(
        `INSERT INTO secciones (clave, tipo, dentro_de, antetitulo, titulo, texto, media_tipo, media_url, posicion)
         VALUES ($1, $2, NULL, $3, $4, $5, '', '', (SELECT COALESCE(max(posicion), 0) + 1 FROM secciones))
         RETURNING id`,
        [s.clave, s.tipo, s.antetitulo, s.titulo, s.texto],
      );
      for (const idioma of IDIOMAS_TRADUCIBLES) {
        await guardarTraduccion(tx, rows[0].id, idioma, TRADUCCIONES_INICIALES.empresas[idioma]);
      }
    }
    await tx.query("UPDATE secciones SET visible = FALSE WHERE clave = 'corporativo'");
  });

  // Horario y contacto pasan a ser una sola sección, «Contacto», con dirección,
  // teléfono, horario y mapa. La de horario se oculta (se puede volver a mostrar).
  await unaVez(db, 'migracion_contacto_unido', async (tx) => {
    const s = SECCIONES_INICIALES.find((x) => x.clave === 'contacto');
    const { rows } = await tx.query(
      "UPDATE secciones SET antetitulo = $1, titulo = $2, texto = $3 WHERE clave = 'contacto' RETURNING id",
      [s.antetitulo, s.titulo, s.texto],
    );
    for (const { id } of rows) {
      for (const idioma of IDIOMAS_TRADUCIBLES) {
        await guardarTraduccion(tx, id, idioma, TRADUCCIONES_INICIALES.contacto[idioma]);
      }
    }
    await tx.query("UPDATE secciones SET visible = FALSE WHERE clave = 'horario'");
  });

  // Portada en collage: sus dos fotos pequeñas son secciones hijas, para poder
  // cambiarlas desde el panel como cualquier otra foto.
  await unaVez(db, 'migracion_fotos_portada', async (tx) => {
    for (const s of SECCIONES_INICIALES.filter((x) => x.dentro_de === 'portada')) {
      await tx.query(
        `INSERT INTO secciones (clave, tipo, dentro_de, titulo, media_tipo, media_url)
         VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT (clave) DO NOTHING`,
        [s.clave, s.tipo, s.dentro_de, s.titulo, s.media_tipo, s.media_url],
      );
    }
  });
}

/**
 * Secciones en el orden en que se muestran (la portada, siempre primera), con
 * los textos en el idioma pedido. Lo que no esté traducido sale en español.
 */
export async function listarSecciones(db, idioma = 'es') {
  if (!IDIOMAS_TRADUCIBLES.includes(idioma)) {
    const { rows } = await db.query(`SELECT ${CAMPOS} FROM secciones ORDER BY ${ORDEN}`);
    return rows;
  }
  const { rows } = await db.query(
    `SELECT s.id, s.clave, s.tipo, s.dentro_de, s.media_tipo, s.media_url, s.posicion, s.visible,
            COALESCE(NULLIF(t.antetitulo, ''), s.antetitulo) AS antetitulo,
            COALESCE(NULLIF(t.titulo, ''), s.titulo) AS titulo,
            COALESCE(NULLIF(t.texto, ''), s.texto) AS texto
     FROM secciones s
     LEFT JOIN secciones_i18n t ON t.seccion_id = s.id AND t.idioma = $1
     ORDER BY (s.tipo = 'portada') DESC, s.posicion, s.id`,
    [idioma],
  );
  return rows;
}

/** Traducciones guardadas, por sección: { [seccionId]: { en: {...}, eu: {...} } }. */
export async function traduccionesDeSecciones(db) {
  const { rows } = await db.query('SELECT seccion_id, idioma, antetitulo, titulo, texto FROM secciones_i18n');
  const porSeccion = {};
  for (const { seccion_id: id, idioma, ...textos } of rows) {
    porSeccion[id] = { ...(porSeccion[id] ?? {}), [idioma]: textos };
  }
  return porSeccion;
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
  const { rows } = await tx.query(`SELECT id FROM secciones WHERE dentro_de IS NULL ORDER BY ${ORDEN}`);
  return rows.map((r) => r.id);
}

async function guardarTraducciones(tx, id, traducciones) {
  for (const idioma of IDIOMAS_TRADUCIBLES) {
    if (traducciones?.[idioma]) await guardarTraduccion(tx, id, idioma, traducciones[idioma]);
  }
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
    await guardarTraducciones(tx, nuevo, datos.traducciones);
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
  await db.transaccion(async (tx) => {
    await tx.query(
      `UPDATE secciones SET antetitulo = $1, titulo = $2, texto = $3, media_tipo = $4, media_url = $5, visible = $6
       WHERE id = $7`,
      [datos.antetitulo, datos.titulo, datos.texto, datos.media_tipo, datos.media_url, visible, id],
    );
    await guardarTraducciones(tx, id, datos.traducciones);
  });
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

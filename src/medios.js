// Fotos y vídeos subidos desde el panel. Se guardan en la base de datos porque
// el disco del servidor no es persistente entre despliegues.

const MB = 1024 * 1024;
export const LIMITE_IMAGEN = 5 * MB;
export const LIMITE_VIDEO = 30 * MB;
const LIMITE_TOTAL = 400 * MB;

const empiezaPor = (datos, bytes, desde = 0) => bytes.every((b, i) => datos[desde + i] === b);
const ascii = (texto) => [...texto].map((c) => c.charCodeAt(0));

// Los ficheros de la familia MP4 (vídeo MP4, fotos AVIF y HEIC…) empiezan por
// una caja «ftyp» con una marca principal y varias compatibles.
const MARCAS_AVIF = ['avif', 'avis'];
const MARCAS_MP4 = ['isom', 'iso2', 'iso4', 'iso5', 'iso6', 'mp41', 'mp42', 'avc1', 'M4V ', 'dash', 'mmp4'];
const MAX_CAJA_FTYP = 64;

function marcasFtyp(datos) {
  if (!empiezaPor(datos, ascii('ftyp'), 4)) return [];
  const fin = Math.min(datos.readUInt32BE(0), MAX_CAJA_FTYP, datos.length);
  const marcas = [datos.toString('latin1', 8, 12)];
  for (let i = 16; i + 4 <= fin; i += 4) marcas.push(datos.toString('latin1', i, i + 4));
  return marcas;
}

// Formatos admitidos, reconocidos por su firma y no por lo que diga el navegador.
// No se admite SVG ni HTML: podrían llevar código.
const FORMATOS = [
  { mime: 'image/jpeg', clase: 'imagen', es: (d) => empiezaPor(d, [0xff, 0xd8, 0xff]) },
  { mime: 'image/png', clase: 'imagen', es: (d) => empiezaPor(d, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) },
  { mime: 'image/webp', clase: 'imagen', es: (d) => empiezaPor(d, ascii('RIFF')) && empiezaPor(d, ascii('WEBP'), 8) },
  { mime: 'image/avif', clase: 'imagen', es: (d) => marcasFtyp(d).some((m) => MARCAS_AVIF.includes(m)) },
  { mime: 'video/webm', clase: 'video', es: (d) => empiezaPor(d, [0x1a, 0x45, 0xdf, 0xa3]) },
  { mime: 'video/mp4', clase: 'video', es: (d) => MARCAS_MP4.includes(marcasFtyp(d)[0]) },
];

export class ErrorMedio extends Error {
  constructor(mensaje, status = 400) {
    super(mensaje);
    this.status = status;
  }
}

/** Reconoce el formato del fichero o lanza si no es una foto o un vídeo admitido. */
export function reconocerFormato(datos) {
  if (!Buffer.isBuffer(datos) || datos.length < 16) throw new ErrorMedio('El fichero está vacío o no se ha podido leer.');
  const formato = FORMATOS.find((f) => f.es(datos));
  if (!formato) throw new ErrorMedio('Formato no admitido. Sube una foto JPG, PNG, WebP o AVIF, o un vídeo MP4 o WebM.');
  const limite = formato.clase === 'imagen' ? LIMITE_IMAGEN : LIMITE_VIDEO;
  if (datos.length > limite) {
    throw new ErrorMedio(`El fichero pesa demasiado: el máximo para ${formato.clase === 'imagen' ? 'fotos' : 'vídeos'} es ${limite / MB} MB.`, 413);
  }
  return { mime: formato.mime, clase: formato.clase };
}

export async function guardarMedio(db, datos) {
  const { mime, clase } = reconocerFormato(datos);
  await limpiarMedios(db);
  const ocupado = await db.query('SELECT COALESCE(sum(tamano), 0)::bigint AS total FROM medios');
  if (Number(ocupado.rows[0].total) + datos.length > LIMITE_TOTAL) {
    throw new ErrorMedio('No queda espacio para más fotos o vídeos. Quita alguno que ya no uses.', 413);
  }
  const { rows } = await db.query(
    'INSERT INTO medios (mime, datos, tamano) VALUES ($1, $2, $3) RETURNING id',
    [mime, datos, datos.length],
  );
  return { url: `/medios/${rows[0].id}`, tipo: clase };
}

/** Tipo y tamaño de un fichero, sin cargar su contenido. */
export async function infoDeMedio(db, id) {
  const { rows } = await db.query('SELECT mime, tamano FROM medios WHERE id = $1', [id]);
  return rows[0] ?? null;
}

/** Bytes [inicio, fin] de un fichero. Solo se trae de la base de datos el tramo pedido. */
export async function leerTramo(db, id, inicio, fin) {
  const { rows } = await db.query(
    'SELECT substring(datos FROM $2 FOR $3) AS trozo FROM medios WHERE id = $1',
    [id, inicio + 1, fin - inicio + 1],
  );
  if (rows.length === 0) return null;
  const trozo = rows[0].trozo;
  return Buffer.isBuffer(trozo) ? trozo : Buffer.from(trozo.buffer, trozo.byteOffset, trozo.byteLength);
}

/** 'imagen', 'video' o null si ese medio no existe. */
export async function claseDeMedio(db, id) {
  const { rows } = await db.query('SELECT mime FROM medios WHERE id = $1', [id]);
  if (rows.length === 0) return null;
  return rows[0].mime.startsWith('image/') ? 'imagen' : 'video';
}

/** Borra los ficheros que ya no usa ninguna sección (se da un margen a las subidas recientes). */
export async function limpiarMedios(db) {
  await db.query(
    `DELETE FROM medios m
     WHERE m.creado_en < now() - interval '1 hour'
       AND NOT EXISTS (SELECT 1 FROM secciones s WHERE s.media_url = '/medios/' || m.id)`,
  );
}

/**
 * Convierte un enlace de YouTube o Vimeo en su dirección para incrustar.
 * Devuelve null si no es un enlace de vídeo reconocible.
 */
export function enlaceIncrustable(enlace) {
  let url;
  try {
    url = new URL(String(enlace).trim());
  } catch {
    return null;
  }
  if (url.protocol !== 'https:') return null;
  const host = url.hostname.replace(/^www\./, '');
  const partes = url.pathname.split('/').filter(Boolean);
  const idYoutube = (id) => (/^[\w-]{6,15}$/.test(id ?? '') ? `https://www.youtube-nocookie.com/embed/${id}` : null);
  if (host === 'youtu.be') return idYoutube(partes[0]);
  if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtube-nocookie.com') {
    if (partes[0] === 'watch') return idYoutube(url.searchParams.get('v'));
    if (['embed', 'shorts', 'live'].includes(partes[0])) return idYoutube(partes[1]);
    return null;
  }
  if (host === 'vimeo.com' || host === 'player.vimeo.com') {
    const id = partes.at(-1);
    return /^\d{5,12}$/.test(id ?? '') ? `https://player.vimeo.com/video/${id}` : null;
  }
  return null;
}

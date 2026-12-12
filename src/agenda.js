// Enlace con Google Calendar: cada cita se anota en el calendario de la
// terapeuta y, si se cancela, se borra.
//
// Se usa una «cuenta de servicio» de Google: su clave (un JSON) va en la
// variable de entorno GOOGLE_CALENDAR_CREDENTIALS y la dueña comparte su
// calendario con el correo de esa cuenta. La dirección del calendario se
// guarda desde el panel (Ajustes › Google Calendar).
//
// Nada de aquí debe impedir una reserva: si Google falla, la cita queda
// guardada igual y se puede pasar al calendario más tarde desde el panel.
import { createSign } from 'node:crypto';
import { ZONA_HORARIA } from './config.js';
import { sumarDias } from './slots.js';
import { nombreDeServicio } from './tratamientos.js';

const URL_TOKEN = 'https://oauth2.googleapis.com/token';
const URL_API = 'https://www.googleapis.com/calendar/v3/calendars';
const PERMISO = 'https://www.googleapis.com/auth/calendar.events';
const CLAVE_AJUSTE = 'google_calendar_id';
const VIDA_TOKEN_S = 3600;
const MARGEN_TOKEN_MS = 60_000;
const ESPERA_MS = 6000;
const MIN_DIA = 1440;
const MAX_SINCRONIZAR = 200;
const RE_CALENDARIO = /^[^\s@]{1,100}@[^\s@]{1,100}\.[^\s@]{2,}$/;

export class ErrorAgenda extends Error {
  constructor(mensaje, status = 400) {
    super(mensaje);
    this.status = status;
  }
}

const base64url = (dato) => Buffer.from(dato).toString('base64url');
const dosCifras = (n) => String(n).padStart(2, '0');

/** Lee la clave de la cuenta de servicio (JSON tal cual o en base64). */
function leerCredencial(crudo) {
  const valor = (crudo ?? '').trim();
  if (!valor) return { credencial: null, error: null };
  try {
    const json = JSON.parse(valor.startsWith('{') ? valor : Buffer.from(valor, 'base64').toString('utf8'));
    if (typeof json.client_email !== 'string' || typeof json.private_key !== 'string') {
      return { credencial: null, error: 'A la clave le faltan «client_email» o «private_key».' };
    }
    return { credencial: { correo: json.client_email, clave: json.private_key }, error: null };
  } catch {
    return { credencial: null, error: 'GOOGLE_CALENDAR_CREDENTIALS no es un JSON válido.' };
  }
}

/** Dirección del calendario válida, o error. */
export function validarCalendarioId(valor) {
  const id = String(valor ?? '').trim().toLowerCase();
  if (!RE_CALENDARIO.test(id)) {
    throw new ErrorAgenda('Escribe la dirección del calendario: suele ser el correo de Gmail de su dueña.');
  }
  return id;
}

/** `09:30` + 75 min del 2026-12-15 → { inicio, fin } en hora local del salón. */
function tramo({ fecha, hora, duracion }) {
  const [h, m] = hora.split(':').map(Number);
  const fin = h * 60 + m + duracion;
  const diaFin = fin >= MIN_DIA ? sumarDias(fecha, 1) : fecha;
  return {
    inicio: `${fecha}T${hora}:00`,
    fin: `${diaFin}T${dosCifras(Math.floor((fin % MIN_DIA) / 60))}:${dosCifras(fin % 60)}:00`,
  };
}

function eventoDeCita(cita) {
  const { inicio, fin } = tramo(cita);
  const detalles = [
    cita.telefono && `Teléfono: ${cita.telefono}`,
    cita.email && `Correo: ${cita.email}`,
    cita.comentario && `Comentario: ${cita.comentario}`,
    'Cita anotada desde la web.',
  ].filter(Boolean);
  return {
    summary: `${nombreDeServicio(cita.servicio) ?? 'Masaje'} (${cita.duracion} min) · ${cita.nombre}`,
    description: detalles.join('\n'),
    start: { dateTime: inicio, timeZone: ZONA_HORARIA },
    end: { dateTime: fin, timeZone: ZONA_HORARIA },
  };
}

/** Explica un rechazo de Google en palabras del panel. */
function explicar(status, cuerpo, correo) {
  const texto = JSON.stringify(cuerpo ?? '');
  if (/accessNotConfigured|has not been used|is disabled/.test(texto)) {
    return 'Falta activar «Google Calendar API» en el proyecto de Google Cloud.';
  }
  if (status === 404) {
    return `Google no encuentra ese calendario. Comprueba la dirección y que está compartido con ${correo}.`;
  }
  if (status === 403) {
    return `No hay permiso para escribir en ese calendario. Compártelo con ${correo} con el permiso «Hacer cambios en los eventos».`;
  }
  if (status === 401) return 'Google rechaza la clave de la cuenta de servicio.';
  return `Google ha respondido con un error (${status}).`;
}

export async function leerCalendarioId(db) {
  const { rows } = await db.query('SELECT valor FROM ajustes WHERE clave = $1', [CLAVE_AJUSTE]);
  return rows[0]?.valor || null;
}

export async function guardarCalendarioId(db, id) {
  if (!id) return db.query('DELETE FROM ajustes WHERE clave = $1', [CLAVE_AJUSTE]);
  return db.query(
    'INSERT INTO ajustes (clave, valor) VALUES ($1, $2) ON CONFLICT (clave) DO UPDATE SET valor = EXCLUDED.valor',
    [CLAVE_AJUSTE, id],
  );
}

/**
 * @param {{ env?: object, fetchImpl?: typeof fetch, log?: object, reloj?: () => number }} opciones
 */
export function crearAgenda({ env = process.env, fetchImpl = fetch, log = console, reloj = Date.now } = {}) {
  const { credencial, error } = leerCredencial(env.GOOGLE_CALENDAR_CREDENTIALS);
  let token = null; // { valor, caduca }

  async function pedirToken() {
    if (token && token.caduca > reloj()) return token.valor;
    const ahora = Math.floor(reloj() / 1000);
    const cabecera = base64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
    const datos = base64url(JSON.stringify({
      iss: credencial.correo, scope: PERMISO, aud: URL_TOKEN, iat: ahora, exp: ahora + VIDA_TOKEN_S,
    }));
    let firma;
    try {
      firma = createSign('RSA-SHA256').update(`${cabecera}.${datos}`).sign(credencial.clave, 'base64url');
    } catch {
      throw new ErrorAgenda('La clave de la cuenta de servicio no es válida (no se puede firmar con ella).');
    }
    const respuesta = await fetchImpl(URL_TOKEN, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion: `${cabecera}.${datos}.${firma}`,
      }).toString(),
      signal: AbortSignal.timeout(ESPERA_MS),
    });
    const json = await respuesta.json().catch(() => null);
    if (!respuesta.ok || !json?.access_token) {
      throw new ErrorAgenda('Google rechaza la clave de la cuenta de servicio. Revisa GOOGLE_CALENDAR_CREDENTIALS.');
    }
    token = { valor: json.access_token, caduca: reloj() + (json.expires_in ?? VIDA_TOKEN_S) * 1000 - MARGEN_TOKEN_MS };
    return token.valor;
  }

  /** Llamada a la API de eventos de un calendario. Devuelve el JSON o lanza ErrorAgenda. */
  async function llamar(calendarioId, { metodo = 'GET', ruta = '', cuerpo, tolerar = [] } = {}) {
    const respuesta = await fetchImpl(`${URL_API}/${encodeURIComponent(calendarioId)}/events${ruta}`, {
      method: metodo,
      headers: {
        Authorization: `Bearer ${await pedirToken()}`,
        ...(cuerpo ? { 'Content-Type': 'application/json' } : {}),
      },
      body: cuerpo ? JSON.stringify(cuerpo) : undefined,
      signal: AbortSignal.timeout(ESPERA_MS),
    });
    if (tolerar.includes(respuesta.status)) return null;
    const json = respuesta.status === 204 ? null : await respuesta.json().catch(() => null);
    if (!respuesta.ok) throw new ErrorAgenda(explicar(respuesta.status, json, credencial.correo));
    return json;
  }

  const borrarEvento = (calendarioId, eventoId) => llamar(calendarioId, {
    metodo: 'DELETE', ruta: `/${encodeURIComponent(eventoId)}`, tolerar: [404, 410], // ya no existe: nada que borrar
  });

  async function crearEvento(db, calendarioId, cita) {
    const evento = await llamar(calendarioId, { metodo: 'POST', cuerpo: eventoDeCita(cita) });
    await db.query('UPDATE citas SET google_evento_id = $1 WHERE id = $2', [evento.id, cita.id]);
    return evento.id;
  }

  return {
    /** Hay clave de cuenta de servicio utilizable. */
    configurada: credencial !== null,

    /** Situación del enlace, para el asistente del panel. */
    async estado(db) {
      const calendario = await leerCalendarioId(db);
      return {
        credencial: credencial !== null,
        correo: credencial?.correo ?? null,
        error,
        calendario,
        conectado: credencial !== null && calendario !== null,
      };
    },

    /**
     * Comprueba que se puede escribir en un calendario: anota un evento de
     * prueba y lo borra. Lanza ErrorAgenda con el motivo si no se puede.
     */
    async probar(calendarioId) {
      if (!credencial) throw new ErrorAgenda(error ?? 'Falta la clave de la cuenta de servicio (GOOGLE_CALENDAR_CREDENTIALS).');
      const hoy = new Date(reloj()).toISOString().slice(0, 10);
      const evento = await llamar(calendarioId, {
        metodo: 'POST',
        cuerpo: {
          summary: 'Prueba de conexión con la web (se borra sola)',
          start: { date: hoy },
          end: { date: sumarDias(hoy, 1) },
          transparency: 'transparent',
        },
      });
      await borrarEvento(calendarioId, evento.id);
    },

    /** Anota una cita recién creada. No lanza: una cita nunca se pierde por esto. */
    async anotar(db, cita) {
      if (!credencial) return false;
      try {
        const calendarioId = await leerCalendarioId(db);
        if (!calendarioId) return false;
        await crearEvento(db, calendarioId, cita);
        return true;
      } catch (err) {
        log.error('[agenda] No se pudo anotar la cita', cita.id, 'en Google Calendar:', err.message);
        return false;
      }
    },

    /** Borra del calendario el evento de una cita cancelada. No lanza. */
    async quitar(db, eventoId) {
      if (!credencial || !eventoId) return false;
      try {
        const calendarioId = await leerCalendarioId(db);
        if (!calendarioId) return false;
        await borrarEvento(calendarioId, eventoId);
        return true;
      } catch (err) {
        log.error('[agenda] No se pudo borrar un evento de Google Calendar:', err.message);
        return false;
      }
    },

    /**
     * Pasa al calendario las citas confirmadas, de `hoy` en adelante, que aún
     * no están en él. Lanza ErrorAgenda si Google rechaza la primera.
     * @returns {Promise<{anotadas: number, pendientes: number}>}
     */
    async sincronizar(db, hoy) {
      if (!credencial) throw new ErrorAgenda('Falta la clave de la cuenta de servicio (GOOGLE_CALENDAR_CREDENTIALS).');
      const calendarioId = await leerCalendarioId(db);
      if (!calendarioId) throw new ErrorAgenda('Primero guarda la dirección del calendario.');
      const { rows } = await db.query(
        `SELECT id, to_char(fecha, 'YYYY-MM-DD') AS fecha, hora, servicio, duracion_min AS duracion,
                nombre, telefono, email, comentario
         FROM citas
         WHERE estado = 'confirmada' AND fecha >= $1 AND google_evento_id IS NULL
         ORDER BY fecha, hora LIMIT $2`,
        [hoy, MAX_SINCRONIZAR + 1],
      );
      const lote = rows.slice(0, MAX_SINCRONIZAR);
      for (const cita of lote) await crearEvento(db, calendarioId, cita);
      return { anotadas: lote.length, pendientes: rows.length - lote.length };
    },
  };
}

// Enlace con Google Calendar: se prueba contra un Google simulado.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, createVerify } from 'node:crypto';
import { conectarBD, prepararBD } from '../src/db.js';
import { horarioPorTramos } from './ayuda.js';
import { crearNotificador } from '../src/notificaciones.js';
import { crearApp } from '../src/app.js';
import { crearAgenda } from '../src/agenda.js';

// Lunes 23-11-2026 a las 09:00, hora peninsular.
const AHORA = new Date('2026-11-23T08:00:00Z');
const MARTES = '2026-11-24';
const CLAVE_PRUEBA = 'clave-de-pruebas-1';
const CORREO_SERVICIO = 'web-citas@proyecto.iam.gserviceaccount.com';
const CALENDARIO = 'eider@ejemplo.test';
const silencio = { info() {}, warn() {}, error() {} };

let db;
let servidor;
let base;
let cookie = '';
const google = { tokens: 0, eventos: new Map(), borrados: [], llamadas: [], fallo: null, firmaValida: null };
const { privateKey, publicKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
});

const json = (cuerpo, status = 200) => new Response(JSON.stringify(cuerpo), { status, headers: { 'Content-Type': 'application/json' } });

/** Google simulado: da tokens, guarda eventos y los borra. */
async function googleFalso(url, opciones) {
  if (url === 'https://oauth2.googleapis.com/token') {
    google.tokens += 1;
    const [cabecera, datos, firma] = new URLSearchParams(opciones.body).get('assertion').split('.');
    google.firmaValida = createVerify('RSA-SHA256').update(`${cabecera}.${datos}`).verify(publicKey, firma, 'base64url');
    google.peticion = JSON.parse(Buffer.from(datos, 'base64url').toString());
    return json({ access_token: 'token-de-prueba', expires_in: 3600 });
  }
  const ruta = new URL(url).pathname;
  google.llamadas.push({ metodo: opciones.method, ruta, auth: opciones.headers.Authorization });
  if (google.fallo) return json({ error: { message: google.fallo.mensaje } }, google.fallo.status);
  if (opciones.method === 'POST') {
    const id = `evento-${google.eventos.size + google.borrados.length + 1}`;
    google.eventos.set(id, JSON.parse(opciones.body));
    return json({ id });
  }
  const id = decodeURIComponent(ruta.split('/').at(-1));
  if (!google.eventos.delete(id)) return json({ error: { message: 'Not Found' } }, 404);
  google.borrados.push(id);
  return new Response(null, { status: 204 });
}

async function pedir(ruta, { metodo = 'GET', cuerpo, sesion = true } = {}) {
  const respuesta = await fetch(base + ruta, {
    method: metodo,
    headers: { ...(cuerpo ? { 'Content-Type': 'application/json' } : {}), ...(sesion ? { Cookie: cookie } : {}) },
    body: cuerpo ? JSON.stringify(cuerpo) : undefined,
  });
  return { status: respuesta.status, json: await respuesta.json(), cabeceras: respuesta.headers };
}

const reservar = (extra) => pedir('/api/citas', {
  metodo: 'POST', sesion: false,
  cuerpo: { servicio: 'camilla', duracion: 90, fecha: MARTES, nombre: 'Ana López', telefono: '612345678', ...extra },
});
const eventoDeCita = async (nombre) => (await db.query('SELECT id, google_evento_id FROM citas WHERE nombre = $1', [nombre])).rows[0];

before(async () => {
  const env = { NODE_ENV: 'test', ADMIN_PASSWORD: CLAVE_PRUEBA };
  db = await conectarBD(env);
  await prepararBD(db, env);
  await horarioPorTramos(db);
  const agenda = crearAgenda({
    env: { GOOGLE_CALENDAR_CREDENTIALS: JSON.stringify({ client_email: CORREO_SERVICIO, private_key: privateKey }) },
    fetchImpl: googleFalso, log: silencio, reloj: () => AHORA.getTime(),
  });
  const app = crearApp({
    db, notificador: crearNotificador({ env: {}, log: silencio }), secretoSesion: 'x'.repeat(40),
    limitar: false, ahora: () => AHORA, agenda,
  });
  servidor = app.listen(0);
  base = `http://127.0.0.1:${servidor.address().port}`;
  const acceso = await fetch(`${base}/api/admin/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ usuario: 'admin', clave: CLAVE_PRUEBA }),
  });
  cookie = acceso.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
});

after(async () => {
  servidor.close();
  await db.cerrar();
});

test('sin clave de Google el enlace está apagado y las citas se guardan igual', async () => {
  const apagada = crearAgenda({ env: {}, fetchImpl: () => { throw new Error('no debe llamar a Google'); }, log: silencio });
  assert.equal(apagada.configurada, false);
  assert.deepEqual(await apagada.estado(db), { credencial: false, correo: null, error: null, calendario: null, conectado: false });
  assert.equal(await apagada.anotar(db, { id: 1 }), false);
  await assert.rejects(() => apagada.probar(CALENDARIO), /Falta la clave/);

  const rota = crearAgenda({ env: { GOOGLE_CALENDAR_CREDENTIALS: '{"client_email":"a@b.c"}' }, log: silencio });
  assert.equal(rota.configurada, false);
  assert.match((await rota.estado(db)).error, /private_key/);
  // También vale la clave en base64.
  const enBase64 = Buffer.from(JSON.stringify({ client_email: CORREO_SERVICIO, private_key: privateKey })).toString('base64');
  assert.equal(crearAgenda({ env: { GOOGLE_CALENDAR_CREDENTIALS: enBase64 }, log: silencio }).configurada, true);
});

test('el asistente exige sesión, enseña el correo de la cuenta y no guarda un calendario en el que no puede escribir', async () => {
  assert.equal((await pedir('/api/admin/google-calendar', { sesion: false })).status, 401);
  const inicial = (await pedir('/api/admin/google-calendar')).json.data;
  assert.deepEqual(inicial, { credencial: true, correo: CORREO_SERVICIO, error: null, calendario: null, conectado: false });

  assert.equal((await pedir('/api/admin/google-calendar', { metodo: 'PUT', cuerpo: { calendario: 'no es una dirección' } })).status, 400);

  // Calendario sin compartir: Google responde 404 y el panel explica qué hacer.
  google.fallo = { status: 404, mensaje: 'Not Found' };
  const sinCompartir = await pedir('/api/admin/google-calendar', { metodo: 'PUT', cuerpo: { calendario: CALENDARIO } });
  assert.equal(sinCompartir.status, 400);
  assert.ok(sinCompartir.json.error.includes(CORREO_SERVICIO) && sinCompartir.json.error.includes('compartido'));
  google.fallo = { status: 403, mensaje: 'Google Calendar API has not been used in project 1 before or it is disabled.' };
  const sinApi = await pedir('/api/admin/google-calendar', { metodo: 'PUT', cuerpo: { calendario: CALENDARIO } });
  assert.match(sinApi.json.error, /Falta activar «Google Calendar API»/);
  google.fallo = null;
  assert.equal((await pedir('/api/admin/google-calendar')).json.data.calendario, null);

  // Mientras no haya calendario, una reserva no llama a Google.
  const llamadasAntes = google.llamadas.length;
  assert.equal((await reservar({ hora: '09:00', nombre: 'Sin Calendario' })).status, 201);
  assert.equal(google.llamadas.length, llamadasAntes);
});

test('al conectar hace una prueba real (anota y borra) con una petición firmada por la cuenta de servicio', async () => {
  const r = await pedir('/api/admin/google-calendar', { metodo: 'PUT', cuerpo: { calendario: ` ${CALENDARIO.toUpperCase()} ` } });
  assert.equal(r.status, 200);
  assert.deepEqual(r.json.data, { credencial: true, correo: CORREO_SERVICIO, error: null, calendario: CALENDARIO, conectado: true });
  assert.equal(google.firmaValida, true);
  assert.equal(google.peticion.iss, CORREO_SERVICIO);
  assert.equal(google.peticion.scope, 'https://www.googleapis.com/auth/calendar.events');
  assert.equal(google.peticion.aud, 'https://oauth2.googleapis.com/token');
  assert.equal(google.tokens, 1, 'el token se pide una vez y se reutiliza');
  const [crear, borrar] = google.llamadas.slice(-2);
  assert.deepEqual([crear.metodo, borrar.metodo], ['POST', 'DELETE']);
  assert.equal(crear.ruta, `/calendar/v3/calendars/${encodeURIComponent(CALENDARIO)}/events`);
  assert.equal(crear.auth, 'Bearer token-de-prueba');
  assert.equal(google.eventos.size, 0, 'el evento de prueba no se queda en el calendario');
});

test('una reserva de la web se anota en el calendario con su hora, duración y datos de contacto', async () => {
  const r = await reservar({ hora: '11:00', email: 'ana@ejemplo.test', comentario: 'Contractura en el hombro.' });
  assert.equal(r.status, 201);
  const { google_evento_id: eventoId } = await eventoDeCita('Ana López');
  assert.deepEqual(google.eventos.get(eventoId), {
    summary: 'Masaje en camilla (90 min) · Ana López',
    description: 'Teléfono: +34612345678\nCorreo: ana@ejemplo.test\nComentario: Contractura en el hombro.\nCita anotada desde la web.',
    start: { dateTime: `${MARTES}T11:00:00`, timeZone: 'Europe/Madrid' },
    end: { dateTime: `${MARTES}T12:30:00`, timeZone: 'Europe/Madrid' },
  });
  assert.equal(google.tokens, 1);
});

test('una cita creada en el panel también se anota, y al cancelarla se borra del calendario', async () => {
  const alta = await pedir('/api/admin/citas', {
    metodo: 'POST',
    cuerpo: { servicio: 'shiatsu', duracion: 75, fecha: MARTES, hora: '22:45', nombre: 'Nocturna', telefono: '611000002' },
  });
  assert.equal(alta.status, 201);
  const cita = await eventoDeCita('Nocturna');
  const evento = google.eventos.get(cita.google_evento_id);
  assert.equal(evento.summary, 'Shiatsu Zen (75 min) · Nocturna');
  // Acaba justo a medianoche: el final cae en el día siguiente.
  assert.deepEqual([evento.start.dateTime, evento.end.dateTime], [`${MARTES}T22:45:00`, '2026-11-25T00:00:00']);

  assert.equal((await pedir(`/api/admin/citas/${cita.id}/cancelar`, { metodo: 'POST' })).status, 200);
  assert.ok(google.borrados.includes(cita.google_evento_id) && !google.eventos.has(cita.google_evento_id));
  assert.equal((await eventoDeCita('Nocturna')).google_evento_id, null);
});

test('si Google falla la reserva no se pierde, y luego se pasa al calendario con «sincronizar»', async () => {
  google.fallo = { status: 500, mensaje: 'Backend Error' };
  assert.equal((await reservar({ hora: '15:00', nombre: 'Con Fallo', telefono: '611000003' })).status, 201);
  assert.equal((await eventoDeCita('Con Fallo')).google_evento_id, null);
  google.fallo = null;

  const r = await pedir('/api/admin/google-calendar/sincronizar', { metodo: 'POST' });
  assert.equal(r.status, 200);
  // Pendientes: la reserva hecha antes de conectar y la que falló.
  assert.deepEqual(r.json.data, { anotadas: 2, pendientes: 0 });
  for (const nombre of ['Sin Calendario', 'Con Fallo']) {
    assert.ok(google.eventos.has((await eventoDeCita(nombre)).google_evento_id), nombre);
  }
  assert.deepEqual((await pedir('/api/admin/google-calendar/sincronizar', { metodo: 'POST' })).json.data, { anotadas: 0, pendientes: 0 });
});

test('al desconectar deja de anotar; los eventos ya puestos se quedan', async () => {
  const antes = google.eventos.size;
  const r = await pedir('/api/admin/google-calendar', { metodo: 'DELETE' });
  assert.deepEqual([r.json.data.calendario, r.json.data.conectado], [null, false]);
  const llamadas = google.llamadas.length;
  assert.equal((await reservar({ hora: '17:00', nombre: 'Tras Desconectar', telefono: '611000004' })).status, 201);
  assert.equal(google.llamadas.length, llamadas);
  assert.equal(google.eventos.size, antes);
  assert.equal((await pedir('/api/admin/google-calendar/sincronizar', { metodo: 'POST' })).status, 400);
});

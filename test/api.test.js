import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { conectarBD, prepararBD } from '../src/db.js';
import { horarioPorTramos } from './ayuda.js';
import { crearNotificador, telefonoInternacional } from '../src/notificaciones.js';
import { crearApp } from '../src/app.js';
import { enviarRecordatorios } from '../src/calendario.js';
import { leerAjustes, registrarAvisos } from '../src/servicio.js';

// Lunes 23-11-2026 a las 09:00, hora peninsular.
const AHORA = new Date('2026-11-23T08:00:00Z');
const MARTES = '2026-11-24';
const CLAVE_PRUEBA = 'clave-de-pruebas-1';
const silencio = { info() {}, warn() {}, error() {} };

let db;
let servidor;
let base;
let cookie = '';
let notificador;
const correosEnviados = [];

async function pedir(ruta, { metodo = 'GET', cuerpo, conSesion = false } = {}) {
  const respuesta = await fetch(base + ruta, {
    method: metodo,
    headers: {
      ...(cuerpo ? { 'Content-Type': 'application/json' } : {}),
      ...(conSesion ? { Cookie: cookie } : {}),
    },
    body: cuerpo ? JSON.stringify(cuerpo) : undefined,
  });
  const galletas = respuesta.headers.getSetCookie();
  if (galletas.length > 0) cookie = galletas.map((g) => g.split(';')[0]).join('; ');
  return { status: respuesta.status, json: await respuesta.json() };
}

const huecosDe = async (fecha, turno, servicio = 'camilla', duracion = 90) =>
  (await pedir(`/api/disponibilidad?fecha=${fecha}&turno=${turno}&servicio=${servicio}&duracion=${duracion}`)).json.data;
// Sin franja: todos los huecos del día.
const huecosDelDia = async (fecha, servicio = 'camilla', duracion = 90) =>
  (await pedir(`/api/disponibilidad?fecha=${fecha}&servicio=${servicio}&duracion=${duracion}`)).json.data;
const NOVENTA = { servicio: 'camilla', duracion: 90 };
/** Horas en punto y a y media entre dos dadas, las dos incluidas: rejilla('09:00', '10:00') → 09:00, 09:30, 10:00. */
const rejilla = (desde, hasta, paso = 30) => {
  const minutos = (hora) => Number(hora.slice(0, 2)) * 60 + Number(hora.slice(3));
  const horas = [];
  for (let t = minutos(desde); t <= minutos(hasta); t += paso) {
    horas.push(`${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`);
  }
  return horas;
};
const diaCerrado = (fecha) => ({
  fecha, turno: null, ...NOVENTA, zona: 'Europe/Madrid', abierto: false, motivo: 'cerrado', huecos: [], horas: [],
});
const reservar = (cuerpo) => pedir('/api/citas', { metodo: 'POST', cuerpo });
const citasDe = async (fecha) =>
  (await pedir(`/api/admin/citas?desde=${fecha}&hasta=${fecha}`, { conSesion: true })).json.data.citas;

before(async () => {
  const env = { NODE_ENV: 'test', ADMIN_PASSWORD: CLAVE_PRUEBA };
  db = await conectarBD(env);
  await prepararBD(db, env);
  await horarioPorTramos(db);
  const fetchFalso = async (url, opciones) => {
    correosEnviados.push({ url, cuerpo: JSON.parse(opciones.body), auth: opciones.headers.Authorization });
    return new Response('{"id":"x"}', { status: 200 });
  };
  notificador = crearNotificador({
    env: { RESEND_API_KEY: 're_prueba', MAIL_FROM: 'Salón <citas@ejemplo.test>' },
    fetchImpl: fetchFalso,
    log: silencio,
  });
  const app = crearApp({ db, notificador, secretoSesion: 'x'.repeat(40), limitar: false, ahora: () => AHORA });
  servidor = app.listen(0);
  base = `http://127.0.0.1:${servidor.address().port}`;
});

after(async () => {
  servidor.close();
  await db.cerrar();
});

test('la contraseña del administrador se guarda hasheada', async () => {
  const { rows } = await db.query('SELECT usuario, clave_hash FROM administradores');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].usuario, 'admin');
  assert.match(rows[0].clave_hash, /^\$2[aby]\$12\$/);
  assert.ok(!rows[0].clave_hash.includes(CLAVE_PRUEBA));
});

test('con turno muestra solo las horas que empiezan en esa franja, una cada 15 minutos', async () => {
  // Un masaje puede empezar en la mañana y terminar ya en el mediodía.
  assert.deepEqual((await huecosDe(MARTES, 'manana')).huecos, rejilla('09:00', '13:15'));
  assert.deepEqual((await huecosDe(MARTES, 'mediodia')).huecos, rejilla('13:30', '16:15'));
  // El de las 17:30 termina a las 19:00, justo al cierre.
  assert.deepEqual((await huecosDe(MARTES, 'tarde')).huecos, rejilla('16:30', '17:30'));
});

test('sin turno devuelve todos los huecos del día', async () => {
  const dia = await huecosDelDia(MARTES);
  assert.equal(dia.abierto, true);
  assert.equal(dia.turno, null);
  assert.deepEqual(dia.huecos, rejilla('09:00', '17:30'));
  // La respuesta dice de qué masaje son las horas, en qué zona horaria y cuándo acaba cada una.
  assert.deepEqual([dia.servicio, dia.duracion, dia.zona], ['camilla', 90, 'Europe/Madrid']);
  assert.deepEqual(dia.horas[0], { inicio: '09:00', fin: '10:30' });
  assert.deepEqual(dia.horas.map((h) => h.inicio), dia.huecos);
  // El último masaje de 60 minutos termina justo al cierre (19:00): sin limpieza de cierre configurada.
  assert.deepEqual((await huecosDelDia(MARTES, 'camilla', 60)).huecos, rejilla('09:00', '18:00'));
  assert.equal((await pedir(`/api/disponibilidad?fecha=${MARTES}&servicio=camilla`)).status, 400);
});

test('de lunes a viernes la jornada es continua de 9:00 a 19:00 en tres turnos', async () => {
  const { horario, turnos } = (await pedir('/api/info')).json.data;
  assert.deepEqual(turnos, ['manana', 'mediodia', 'tarde']);
  const lunes = horario.filter((h) => h.dia === 1).map((h) => [h.turno, h.inicio, h.fin, h.activo]);
  assert.deepEqual(lunes, [
    ['manana', '09:00', '13:30', true],
    ['mediodia', '13:30', '16:30', true],
    ['tarde', '16:30', '19:00', true],
  ]);
  // Un masaje puede empezar en un turno y terminar en el siguiente.
  assert.deepEqual((await huecosDe('2026-12-17', 'manana', 'camilla', 60)).huecos, rejilla('09:00', '13:15'));
  assert.deepEqual((await huecosDe('2026-12-17', 'mediodia', 'camilla', 60)).huecos, rejilla('13:30', '16:15'));
  assert.deepEqual((await huecosDe('2026-12-17', 'tarde', 'camilla', 60)).huecos, rejilla('16:30', '18:00'));
});

test('el Shiatsu Zen dura 75 minutos: su última hora del día es las 17:45', async () => {
  assert.deepEqual((await huecosDelDia('2026-12-16', 'shiatsu', 75)).huecos, rejilla('09:00', '17:45'));
  assert.deepEqual((await huecosDe('2026-12-16', 'manana', 'shiatsu', 75)).huecos, rejilla('09:00', '13:15'));
  assert.deepEqual((await huecosDe('2026-12-16', 'mediodia', 'shiatsu', 75)).huecos, rejilla('13:30', '16:15'));
  assert.deepEqual((await huecosDe('2026-12-16', 'tarde', 'shiatsu', 75)).huecos, rejilla('16:30', '17:45'));
  assert.equal((await pedir('/api/disponibilidad?fecha=2026-12-16&turno=manana&servicio=shiatsu&duracion=90')).status, 400);
  const info = (await pedir('/api/info')).json.data;
  assert.deepEqual(info.servicios[0], { id: 'shiatsu', nombre: 'Shiatsu Zen', duraciones: [75] });
  assert.equal(info.direccion, 'Plaza Santiago 18, 2º piso · 31200 Estella - Lizarra');
});

test('sábado por la tarde y domingo están cerrados', async () => {
  // El sábado se cierra a las 13:30: el último de 90 minutos empieza a las 12:00.
  assert.deepEqual((await huecosDe('2026-11-28', 'manana')).huecos, rejilla('09:00', '12:00'));
  assert.deepEqual((await huecosDelDia('2026-11-28')).huecos, rejilla('09:00', '12:00'));
  assert.deepEqual(await huecosDelDia('2026-11-29'), diaCerrado('2026-11-29'));
  assert.equal((await huecosDe('2026-11-28', 'mediodia')).abierto, false);
  assert.equal((await huecosDe('2026-11-28', 'tarde')).abierto, false);
  assert.equal((await huecosDe('2026-11-29', 'manana')).abierto, false);
});

test('respeta la antelación mínima el mismo día y rechaza fechas pasadas o lejanas', async () => {
  // Son las 9:00 y hacen falta dos horas de antelación: hoy, desde las 11:00.
  assert.deepEqual((await huecosDe('2026-11-23', 'manana')).huecos, rejilla('11:00', '13:15'));
  assert.deepEqual((await huecosDelDia('2026-11-23')).huecos, rejilla('11:00', '17:30'));
  assert.equal((await huecosDe('2026-11-20', 'manana')).motivo, 'fuera_de_rango');
  assert.equal((await huecosDe('2027-06-01', 'manana')).motivo, 'fuera_de_rango');
});

test('valida los parámetros de disponibilidad', async () => {
  assert.equal((await pedir('/api/disponibilidad?fecha=ayer&turno=manana&servicio=camilla&duracion=90')).status, 400);
  assert.equal((await pedir(`/api/disponibilidad?fecha=${MARTES}&turno=noche&servicio=camilla&duracion=90`)).status, 400);
  assert.equal((await pedir(`/api/disponibilidad?fecha=${MARTES}&turno=manana&servicio=shiatsu&duracion=60`)).status, 400);
  assert.equal((await pedir(`/api/disponibilidad?fecha=${MARTES}&turno=manana`)).status, 400);
});

test('reserva una cita sin franja: simula el WhatsApp y, si hay correo, lo envía', async () => {
  const r = await reservar({
    ...NOVENTA, fecha: MARTES, hora: '11:00', nombre: 'Ana <b>López</b>',
    telefono: '612 345 678', email: 'ana@ejemplo.test', comentario: 'Tengo una contractura en el hombro.',
  });
  assert.equal(r.status, 201);
  assert.deepEqual(r.json.data.avisos, [
    { canal: 'email', estado: 'enviado' },
    { canal: 'whatsapp', estado: 'simulado' },
  ]);
  assert.equal(correosEnviados.length, 1);
  assert.equal(correosEnviados[0].url, 'https://api.resend.com/emails');
  assert.equal(correosEnviados[0].auth, 'Bearer re_prueba');
  assert.deepEqual(correosEnviados[0].cuerpo.to, ['ana@ejemplo.test']);
  assert.ok(correosEnviados[0].cuerpo.html.includes('Ana &lt;b&gt;López&lt;/b&gt;'));
  assert.ok(correosEnviados[0].cuerpo.text.includes('Masaje en camilla · martes, 24 de noviembre a las 11:00 (90 min)'));
  // La cita ocupa de 11:00 a 12:30 y la sala se limpia hasta las 13:00. Antes solo cabe
  // otra camilla a las 9:00 (entre dos camillas hacen falta 120 minutos de inicio a inicio).
  assert.deepEqual((await huecosDe(MARTES, 'manana')).huecos, ['09:00', '13:00']);
  assert.deepEqual((await huecosDelDia(MARTES)).huecos, ['09:00', ...rejilla('13:00', '17:30')]);
});

test('no permite reservar dos veces el mismo hueco, un hueco inexistente ni pisar la limpieza', async () => {
  const cuerpo = { ...NOVENTA, fecha: MARTES, hora: '11:00', nombre: 'Luis', telefono: '600000001' };
  const ocupada = await reservar(cuerpo);
  assert.equal(ocupada.status, 409);
  assert.equal(ocupada.json.error, 'Lo sentimos, esta hora acaba de dejar de estar disponible. Por favor, selecciona otra hora.');
  assert.equal(ocupada.json.campo, 'hora');
  assert.equal((await reservar({ ...cuerpo, hora: '11:30' })).status, 409);
  // A las 12:30 acaba la cita anterior, pero la sala se está limpiando.
  assert.equal((await reservar({ ...cuerpo, hora: '12:30' })).status, 409);
  // A las 9:30 el masaje acabaría a las 11:00, sin tiempo de limpieza antes de la cita siguiente;
  // a las 9:15 tampoco: acabaría a las 10:45 y la sala necesita 30 minutos.
  assert.equal((await reservar({ ...cuerpo, hora: '09:30' })).status, 409);
  assert.equal((await reservar({ ...cuerpo, hora: '09:15' })).status, 409);
  // Fuera del horario.
  assert.equal((await reservar({ ...cuerpo, hora: '20:00' })).status, 409);
});

test('dos reservas simultáneas del mismo hueco: solo entra una', async () => {
  const cuerpo = { ...NOVENTA, fecha: MARTES, hora: '17:00', nombre: 'Carrera', telefono: '600000002', email: 'c@ejemplo.test' };
  const [a, b] = await Promise.all([reservar(cuerpo), reservar(cuerpo)]);
  assert.deepEqual([a.status, b.status].sort(), [201, 409]);
});

test('tras una camilla de 60 minutos a las 9:00, el shiatsu empieza a las 10:30 y la camilla a las 11:00', async () => {
  const MIERCOLES = '2026-12-02';
  assert.deepEqual((await huecosDe(MIERCOLES, 'manana', 'camilla', 60)).huecos, rejilla('09:00', '13:15'));
  const r = await reservar({ fecha: MIERCOLES, servicio: 'camilla', duracion: 60, hora: '09:00', nombre: 'Marta', telefono: '600000003' });
  assert.equal(r.status, 201);
  // Solo con teléfono: el único aviso es el WhatsApp simulado.
  assert.deepEqual(r.json.data.avisos, [{ canal: 'whatsapp', estado: 'simulado' }]);
  assert.deepEqual((await huecosDe(MIERCOLES, 'manana', 'shiatsu', 75)).huecos, rejilla('10:30', '13:15'));
  assert.deepEqual((await huecosDe(MIERCOLES, 'manana', 'camilla', 60)).huecos, rejilla('11:00', '13:15'));
  // Las 09:30 pisa la cita de las 09:00; las 10:00 y las 10:45 pisan su limpieza (60 min entre camillas).
  const pisa = { ...NOVENTA, fecha: MIERCOLES, nombre: 'Pisa', telefono: '600000004' };
  assert.equal((await reservar({ ...pisa, hora: '09:30' })).status, 409);
  assert.equal((await reservar({ ...pisa, hora: '10:00' })).status, 409);
  assert.equal((await reservar({ ...pisa, hora: '10:45' })).status, 409);
});

test('una cita de 90 minutos a las 9:00 deja el siguiente hueco a las 11:00', async () => {
  const DIA = '2026-12-07';
  assert.equal((await reservar({ ...NOVENTA, fecha: DIA, hora: '09:00', nombre: 'Noventa', telefono: '600000009' })).status, 201);
  assert.equal((await huecosDelDia(DIA)).huecos[0], '11:00');
  assert.equal((await huecosDelDia(DIA, 'camilla', 60)).huecos[0], '11:00');
  assert.equal((await huecosDelDia(DIA, 'shiatsu', 75)).huecos[0], '11:00');
});

test('antes de un shiatsu a las 10:30 solo cabe otro shiatsu a las 9:00', async () => {
  const DIA = '2026-12-08';
  const r = await reservar({ fecha: DIA, servicio: 'shiatsu', duracion: 75, hora: '10:30', nombre: 'Media mañana', telefono: '600000010' });
  assert.equal(r.status, 201);
  // Shiatsu → shiatsu: 90 minutos de inicio a inicio; 9:00 + 90 = 10:30 justo.
  assert.equal((await huecosDelDia(DIA, 'shiatsu', 75)).huecos[0], '09:00');
  assert.equal((await huecosDelDia(DIA, 'shiatsu', 75)).huecos[1], '12:00');
  // Una camilla de 60 necesitaría 90 minutos antes del shiatsu, y solo hay 90 desde las 9:00: cabe.
  assert.equal((await huecosDelDia(DIA, 'camilla', 60)).huecos[0], '09:00');
  // La de 90 necesita 120: ya no cabe antes; después, desde las 12:30 (10:30 + 75 + 45).
  assert.equal((await huecosDelDia(DIA)).huecos[0], '12:30');
  const antes = { fecha: DIA, hora: '09:00', nombre: 'Madrugadora', telefono: '600000011' };
  assert.equal((await reservar({ ...antes, ...NOVENTA })).status, 409);
  assert.equal((await reservar({ ...antes, servicio: 'shiatsu', duracion: 75, hora: '09:15' })).status, 409);
  assert.equal((await reservar({ ...antes, servicio: 'shiatsu', duracion: 75 })).status, 201);
});

test('dos reservas simultáneas a horas distintas pero incompatibles: solo entra una', async () => {
  // El shiatsu de las 9:00 acaba a las 10:15 y la camilla empieza a las 10:30: no se pisan,
  // pero entre un shiatsu y una camilla hacen falta 45 minutos de limpieza.
  const DIA = '2027-01-08';
  const comun = { fecha: DIA, nombre: 'Juntas' };
  const [a, b] = await Promise.all([
    reservar({ ...comun, servicio: 'shiatsu', duracion: 75, hora: '09:00', telefono: '600000030' }),
    reservar({ ...comun, servicio: 'camilla', duracion: 60, hora: '10:30', telefono: '600000031' }),
  ]);
  assert.deepEqual([a.status, b.status].sort(), [201, 409]);
  assert.equal((await db.query("SELECT count(*)::int AS n FROM citas WHERE fecha = $1 AND estado = 'confirmada'", [DIA])).rows[0].n, 1);
});

test('dos reservas simultáneas de distinta duración que se solapan: solo entra una', async () => {
  const JUEVES = '2026-12-03';
  const comun = { fecha: JUEVES, nombre: 'Solape', telefono: '600000005' };
  const [a, b] = await Promise.all([
    reservar({ ...comun, ...NOVENTA, hora: '17:00' }),
    reservar({ ...comun, servicio: 'camilla', duracion: 60, hora: '16:30' }),
  ]);
  assert.deepEqual([a.status, b.status].sort(), [201, 409]);
});

test('limita las citas pendientes por teléfono y rechaza correos con parámetros', async () => {
  const dias = ['2026-12-09', '2026-12-10', '2026-12-11', '2026-12-14'];
  const estados = [];
  for (const fecha of dias) {
    const r = await reservar({ ...NOVENTA, fecha, hora: '09:00', nombre: 'Repite', telefono: '600000006' });
    estados.push(r.status);
  }
  assert.deepEqual(estados, [201, 201, 201, 429]);
  const raro = await reservar({ ...NOVENTA, fecha: '2026-12-15', hora: '09:00', nombre: 'Raro', telefono: '600000007', email: 'a@b.co?bcc=x.com' });
  assert.equal(raro.status, 400);
  assert.equal(raro.json.campo, 'email');
});

test('la reserva exige teléfono aunque haya correo, limita el comentario y rechaza el campo trampa', async () => {
  const cuerpo = { ...NOVENTA, fecha: MARTES, hora: '09:00', nombre: 'Eva' };
  const sinContacto = await reservar(cuerpo);
  assert.equal(sinContacto.status, 400);
  assert.equal(sinContacto.json.campo, 'telefono');
  const soloCorreo = await reservar({ ...cuerpo, email: 'eva@ejemplo.test' });
  assert.equal(soloCorreo.status, 400);
  assert.equal(soloCorreo.json.campo, 'telefono');
  const largo = await reservar({ ...cuerpo, telefono: '600000012', comentario: 'x'.repeat(501) });
  assert.equal(largo.status, 400);
  assert.equal(largo.json.campo, 'comentario');
  const bot = await reservar({ ...cuerpo, telefono: '600000012', web: 'http://spam' });
  assert.equal(bot.status, 400);
  // Ninguno de los intentos ha ocupado el hueco.
  assert.ok((await huecosDelDia(MARTES)).huecos.includes('09:00'));
});

test('el panel exige sesión y rechaza credenciales incorrectas', async () => {
  assert.equal((await pedir('/api/admin/citas')).status, 401);
  const mal = await pedir('/api/admin/login', { metodo: 'POST', cuerpo: { usuario: 'admin', clave: 'incorrecta' } });
  assert.equal(mal.status, 401);
  const otro = await pedir('/api/admin/login', { metodo: 'POST', cuerpo: { usuario: 'root', clave: CLAVE_PRUEBA } });
  assert.equal(otro.status, 401);
});

test('el administrador ve las citas con su comentario y puede cancelar una, liberando el hueco', async () => {
  const login = await pedir('/api/admin/login', { metodo: 'POST', cuerpo: { usuario: 'admin', clave: CLAVE_PRUEBA } });
  assert.equal(login.status, 200);
  const lista = await pedir('/api/admin/citas', { conSesion: true });
  const ana = lista.json.data.citas.find((c) => c.fecha === MARTES && c.hora === '11:00');
  assert.equal(ana.telefono, '+34612345678');
  assert.equal(ana.servicio, 'camilla');
  assert.equal(ana.duracion_min, 90);
  assert.equal(ana.comentario, 'Tengo una contractura en el hombro.');
  // No se envió franja: el servidor la deduce de la hora.
  assert.equal(ana.turno, 'manana');
  assert.equal(ana.canal, 'whatsapp');
  assert.deepEqual(ana.avisos.map((a) => a.canal), ['email', 'whatsapp']);
  const carrera = lista.json.data.citas.find((c) => c.fecha === MARTES && c.hora === '17:00');
  assert.equal(carrera.turno, 'tarde');
  assert.equal(carrera.comentario, '');
  const cancelar = await pedir(`/api/admin/citas/${ana.id}/cancelar`, { metodo: 'POST', conSesion: true });
  assert.equal(cancelar.status, 200);
  assert.deepEqual(cancelar.json.data.avisos, []);
  assert.deepEqual((await huecosDe(MARTES, 'manana')).huecos, rejilla('09:00', '13:15'));
});

test('el recordatorio avisa una sola vez a las citas confirmadas de las próximas 24 horas', async () => {
  const deps = { db, notificador, leerAjustes, registrarAvisos };
  // Lunes 23 a las 18:00: la cita del martes a las 17:00 queda a 23 horas.
  const tarde = new Date('2026-11-23T17:00:00Z');
  const enviados = correosEnviados.length;

  // Una cita recién reservada ya recibió su confirmación: todavía no se le recuerda.
  assert.equal(await enviarRecordatorios(deps, tarde), 0);
  await db.query("UPDATE citas SET creada_en = now() - interval '4 hours'");
  // A las 9:00 del lunes faltan 32 horas: aún es pronto.
  assert.equal(await enviarRecordatorios(deps, AHORA), 0);

  assert.equal(await enviarRecordatorios(deps, tarde), 1);
  assert.equal(correosEnviados.length, enviados + 1);
  assert.deepEqual(correosEnviados.at(-1).cuerpo.to, ['c@ejemplo.test']);
  assert.equal(correosEnviados.at(-1).cuerpo.subject, 'Recordatorio · martes, 24 de noviembre a las 17:00');
  assert.ok(correosEnviados.at(-1).cuerpo.text.includes('te recordamos tu cita'));

  // Se anota en la cita, y no se repite aunque se vuelva a ejecutar.
  const carrera = (await citasDe(MARTES)).find((c) => c.hora === '17:00');
  assert.deepEqual(carrera.avisos, [
    { canal: 'email', estado: 'enviado' }, { canal: 'whatsapp', estado: 'simulado' },
    { canal: 'whatsapp', estado: 'simulado' }, { canal: 'email', estado: 'enviado' },
  ]);
  assert.equal(await enviarRecordatorios(deps, tarde), 0);
  assert.equal(correosEnviados.length, enviados + 1);

  // Ni la cita cancelada del martes ni las de otros días quedan marcadas.
  const { rows } = await db.query(
    "SELECT to_char(fecha, 'YYYY-MM-DD') AS fecha, hora, estado FROM citas WHERE recordatorio_en IS NOT NULL",
  );
  assert.deepEqual(rows, [{ fecha: MARTES, hora: '17:00', estado: 'confirmada' }]);
});

test('el recordatorio pasa la cita y los ajustes a notificador.enviarRecordatorio', async () => {
  const DIA = '2026-11-25';
  const r = await reservar({ ...NOVENTA, fecha: DIA, hora: '09:00', nombre: 'Recordada', telefono: '600000013' });
  assert.equal(r.status, 201);
  await db.query("UPDATE citas SET creada_en = now() - interval '4 hours' WHERE fecha = $1", [DIA]);
  const recibidas = [];
  const espia = {
    async enviarRecordatorio(cita, ajustes) {
      recibidas.push({ cita, ajustes });
      return [{ canal: 'whatsapp', destino: cita.telefono, estado: 'simulado' }];
    },
  };
  const deps = { db, notificador: espia, leerAjustes, registrarAvisos };
  // Martes 24 a las 10:00: la cita del miércoles a las 9:00 queda a 23 horas.
  const martes = new Date('2026-11-24T09:00:00Z');
  assert.equal(await enviarRecordatorios(deps, martes), 1);
  assert.equal(recibidas.length, 1);
  const { id, ...cita } = recibidas[0].cita;
  assert.ok(Number.isInteger(id));
  assert.deepEqual(cita, {
    fecha: DIA, hora: '09:00', servicio: 'camilla', duracion: 90, nombre: 'Recordada',
    telefono: '+34600000013', email: null, canal: 'whatsapp',
  });
  assert.equal(recibidas[0].ajustes.nombre_salon, 'PausatZen');
  const [guardada] = await citasDe(DIA);
  assert.deepEqual(guardada.avisos, [{ canal: 'whatsapp', estado: 'simulado' }, { canal: 'whatsapp', estado: 'simulado' }]);
  assert.equal(await enviarRecordatorios(deps, martes), 0);
  assert.equal(recibidas.length, 1);
});

test('el administrador crea una cita a cualquier hora, sin contacto, y no puede pisar otra ni su limpieza', async () => {
  const DIA = '2026-12-21';
  const base = { fecha: DIA, servicio: 'camilla', duracion: 60, nombre: 'Cliente de mostrador' };
  assert.equal((await pedir('/api/admin/citas', { metodo: 'POST', cuerpo: { ...base, hora: '20:00' } })).status, 401);

  // Fuera del horario (se cierra a las 19:00) y sin teléfono ni correo.
  const tarde = await pedir('/api/admin/citas', { metodo: 'POST', cuerpo: { ...base, hora: '20:00' }, conSesion: true });
  assert.equal(tarde.status, 201);
  assert.deepEqual(tarde.json.data.avisos, []);

  const enviados = correosEnviados.length;
  const conAviso = await pedir('/api/admin/citas', {
    metodo: 'POST', conSesion: true,
    cuerpo: { ...base, hora: '10:00', email: 'mostrador@ejemplo.test', telefono: '612345678', canal: 'sms', avisar: true },
  });
  assert.equal(conAviso.status, 201);
  assert.deepEqual(conAviso.json.data.avisos, [{ canal: 'email', estado: 'enviado' }, { canal: 'sms', estado: 'simulado' }]);
  assert.equal(correosEnviados.length, enviados + 1);

  // Con datos de contacto pero sin pedir aviso, no se envía nada.
  const sinAviso = await pedir('/api/admin/citas', {
    metodo: 'POST', conSesion: true, cuerpo: { ...base, hora: '12:00', email: 'otro@ejemplo.test', comentario: 'Paga en mano' },
  });
  assert.equal(sinAviso.status, 201);
  assert.equal(correosEnviados.length, enviados + 1);

  const pisada = await pedir('/api/admin/citas', { metodo: 'POST', cuerpo: { ...base, hora: '10:30' }, conSesion: true });
  assert.equal(pisada.status, 409);
  assert.match(pisada.json.error, /de 10:00 a 11:00/);
  // Pegada a la anterior tampoco: entre dos camillas hacen falta 120 minutos de inicio a inicio.
  const pegada = await pedir('/api/admin/citas', { metodo: 'POST', cuerpo: { ...base, hora: '11:00' }, conSesion: true });
  assert.equal(pegada.status, 409);
  assert.match(pegada.json.error, /cita de las 10:00 \(Masaje en camilla · 60 min\).*antes de las 12:00/);
  const sinMargen = await pedir('/api/admin/citas', { metodo: 'POST', cuerpo: { ...base, hora: '13:45' }, conSesion: true });
  assert.equal(sinMargen.status, 409);
  assert.match(sinMargen.json.error, /antes de las 14:00/);
  // Justo en el mínimo sí.
  assert.equal((await pedir('/api/admin/citas', { metodo: 'POST', cuerpo: { ...base, hora: '14:00' }, conSesion: true })).status, 201);

  // La web solo ofrece lo que cabe entre la cita de las 14:00 y la de las 20:00.
  assert.deepEqual((await huecosDe(DIA, 'manana', 'camilla', 60)).huecos, []);
  assert.deepEqual((await huecosDelDia(DIA, 'camilla', 60)).huecos, rejilla('16:00', '18:00'));

  const invalidas = [
    { ...base, hora: '25:00' }, { ...base, hora: '23:30' }, { ...base, hora: '09:00', nombre: '' },
    { ...base, hora: '09:00', servicio: 'shiatsu', duracion: 60 }, { ...base, hora: '09:00', fecha: 'mañana' },
    { ...base, hora: '09:00', comentario: 'x'.repeat(501) },
  ];
  for (const cuerpo of invalidas) {
    assert.equal((await pedir('/api/admin/citas', { metodo: 'POST', cuerpo, conSesion: true })).status, 400);
  }

  const lista = await pedir(`/api/admin/citas?desde=${DIA}&hasta=${DIA}`, { conSesion: true });
  assert.deepEqual(lista.json.data.citas.map((c) => [c.hora, c.turno]),
    [['10:00', 'manana'], ['12:00', 'manana'], ['14:00', 'mediodia'], ['20:00', 'tarde']]);
  assert.deepEqual(lista.json.data.citas.map((c) => c.comentario), ['', 'Paga en mano', '', '']);
});

test('el historial cuenta las citas pasadas y las lista de la más reciente a la más antigua', async () => {
  // «Hoy» es 23-11-2026 en estos tests: se registran tres citas pasadas y se cancela una.
  const pasadas = [['2026-11-10', '10:00', 'shiatsu', 75], ['2026-11-12', '17:00', 'camilla', 60], ['2026-10-05', '09:00', 'camilla', 60]];
  const ids = [];
  for (const [fecha, hora, servicio, duracion] of pasadas) {
    const r = await pedir('/api/admin/citas', { metodo: 'POST', conSesion: true, cuerpo: { fecha, hora, servicio, duracion, nombre: 'Antigua' } });
    assert.equal(r.status, 201);
    ids.push(r.json.data.id);
  }
  await pedir(`/api/admin/citas/${ids[2]}/cancelar`, { metodo: 'POST', conSesion: true });

  assert.equal((await pedir('/api/admin/citas/resumen')).status, 401);
  const { data } = (await pedir('/api/admin/citas/resumen', { conSesion: true })).json;
  assert.equal(data.realizadas, 2);
  assert.equal(data.este_mes, 2);
  assert.equal(data.este_ano, 2);
  assert.ok(data.canceladas >= 1);
  assert.ok(data.proximas >= 4);
  assert.deepEqual(data.por_mes, [{ mes: '2026-11', citas: 2 }]);
  assert.deepEqual(data.por_servicio, [
    { servicio: 'camilla', duracion_min: 60, citas: 1 },
    { servicio: 'shiatsu', duracion_min: 75, citas: 1 },
  ]);

  const historial = await pedir('/api/admin/citas?desde=2026-10-01&hasta=2026-11-22&orden=desc', { conSesion: true });
  assert.equal(historial.json.data.hoy, '2026-11-23');
  assert.deepEqual(historial.json.data.citas.map((c) => [c.fecha, c.estado]),
    [['2026-11-12', 'confirmada'], ['2026-11-10', 'confirmada'], ['2026-10-05', 'cancelada']]);
});

test('el administrador cambia el horario y los huecos se recalculan', async () => {
  const { json } = await pedir('/api/admin/horario', { conSesion: true });
  const horario = json.data.horario.map((h) =>
    h.dia_semana === 3 && h.turno === 'tarde' ? { ...h, fin: '20:30' } : h);
  assert.equal(horario.length, 21);
  assert.deepEqual((await huecosDe('2026-11-25', 'tarde')).huecos, rejilla('16:30', '17:30'));
  const r = await pedir('/api/admin/horario', { metodo: 'PUT', cuerpo: { horario }, conSesion: true });
  assert.equal(r.status, 200);
  // Cerrando a las 20:30, el último masaje de 90 minutos empieza a las 19:00.
  assert.deepEqual((await huecosDe('2026-11-25', 'tarde')).huecos, rejilla('16:30', '19:00'));
  const malo = horario.map((h) => (h.dia_semana === 1 ? { ...h, inicio: '14:00', fin: '09:00' } : h));
  assert.equal((await pedir('/api/admin/horario', { metodo: 'PUT', cuerpo: { horario: malo }, conSesion: true })).status, 400);
});

test('un día bloqueado deja de ofrecer huecos', async () => {
  const crear = await pedir('/api/admin/bloqueos', {
    metodo: 'POST', cuerpo: { fecha: '2026-11-26', turno: 'todo', motivo: 'Festivo' }, conSesion: true,
  });
  assert.equal(crear.status, 201);
  assert.equal((await huecosDe('2026-11-26', 'manana')).abierto, false);
  const { json } = await pedir('/api/admin/bloqueos', { conSesion: true });
  await pedir(`/api/admin/bloqueos/${json.data.bloqueos[0].id}`, { metodo: 'DELETE', conSesion: true });
  assert.equal((await huecosDe('2026-11-26', 'manana')).abierto, true);
});

test('cerrar solo el mediodía parte la jornada en dos', async () => {
  const VIERNES = '2026-11-27';
  const crear = await pedir('/api/admin/bloqueos', {
    metodo: 'POST', cuerpo: { fecha: VIERNES, turno: 'mediodia', motivo: 'Comida' }, conSesion: true,
  });
  assert.equal(crear.status, 201);
  assert.equal((await huecosDe(VIERNES, 'mediodia')).abierto, false);
  // El último de la mañana empieza a las 12:30: tiene que acabar antes del descanso (13:30).
  assert.deepEqual((await huecosDe(VIERNES, 'manana', 'camilla', 60)).huecos, rejilla('09:00', '12:30'));
  assert.deepEqual((await huecosDe(VIERNES, 'tarde', 'camilla', 60)).huecos, rejilla('16:30', '18:00'));
  assert.deepEqual((await huecosDelDia(VIERNES, 'camilla', 60)).huecos, [...rejilla('09:00', '12:30'), ...rejilla('16:30', '18:00')]);
  // El de 90 minutos, hasta las 12:00 por la mañana y hasta las 17:30 por la tarde.
  assert.deepEqual((await huecosDelDia(VIERNES)).huecos, [...rejilla('09:00', '12:00'), ...rejilla('16:30', '17:30')]);
});

test('los ajustes se validan y se reflejan en la web', async () => {
  const mal = await pedir('/api/admin/ajustes', { metodo: 'PUT', cuerpo: { max_dias: 0 }, conSesion: true });
  assert.equal(mal.status, 400);
  const bien = await pedir('/api/admin/ajustes', { metodo: 'PUT', cuerpo: { nombre_salon: 'Kokoro Shiatsu' }, conSesion: true });
  assert.equal(bien.status, 200);
  assert.equal((await pedir('/api/info')).json.data.nombre, 'Kokoro Shiatsu');
});

test('la limpieza ya no es un ajuste suelto: se configura en su propia sección', async () => {
  const { ajustes } = (await pedir('/api/admin/ajustes', { conSesion: true })).json.data;
  assert.equal(ajustes.limpieza_min, undefined);
  // Un valor antiguo enviado con los ajustes se ignora sin romper el guardado.
  const r = await pedir('/api/admin/ajustes', { metodo: 'PUT', cuerpo: { limpieza_min: 5, max_dias: 120 }, conSesion: true });
  assert.equal(r.status, 200);
  assert.equal((await pedir('/api/admin/limpieza', { conSesion: true })).json.data.defecto, 30);
});

test('«que me llamen»: se apunta la petición y el panel la marca como atendida', async () => {
  const llamar = (cuerpo) => pedir('/api/llamadas', { metodo: 'POST', cuerpo });
  const sinTelefono = await llamar({ nombre: 'Eva' });
  assert.equal(sinTelefono.status, 400);
  assert.equal(sinTelefono.json.campo, 'telefono');
  assert.equal((await llamar({ nombre: 'Eva', telefono: '12' })).status, 400);
  assert.equal((await llamar({ telefono: '612000111' })).status, 400);
  assert.equal((await llamar({ nombre: 'Bot', telefono: '612000111', web: 'http://spam' })).status, 400);
  const largo = await llamar({ nombre: 'Eva', telefono: '612000111', comentario: 'x'.repeat(201) });
  assert.equal(largo.status, 400);
  assert.equal(largo.json.campo, 'comentario');

  const buena = await llamar({ nombre: 'Eva Ruiz', telefono: '612 000 111', comentario: 'Mejor por la tarde' });
  assert.equal(buena.status, 201);
  assert.deepEqual(buena.json, { ok: true });
  assert.equal((await llamar({ nombre: 'Íñigo', telefono: '+33 6 12 34 56 78' })).status, 201);

  assert.equal((await pedir('/api/admin/llamadas')).status, 401);
  const { llamadas } = (await pedir('/api/admin/llamadas', { conSesion: true })).json.data;
  assert.equal(llamadas.length, 2);
  const [{ id, creada, ...eva }, inigo] = llamadas;
  assert.deepEqual(eva, { nombre: 'Eva Ruiz', telefono: '+34612000111', comentario: 'Mejor por la tarde' });
  assert.match(creada, /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/);
  assert.deepEqual([inigo.nombre, inigo.telefono, inigo.comentario], ['Íñigo', '+33612345678', '']);

  assert.equal((await pedir(`/api/admin/llamadas/${id}/atendida`, { metodo: 'POST' })).status, 401);
  assert.equal((await pedir(`/api/admin/llamadas/${id}/atendida`, { metodo: 'POST', conSesion: true })).status, 200);
  assert.equal((await pedir(`/api/admin/llamadas/${id}/atendida`, { metodo: 'POST', conSesion: true })).status, 404);
  assert.equal((await pedir('/api/admin/llamadas/999999/atendida', { metodo: 'POST', conSesion: true })).status, 404);
  assert.equal((await pedir('/api/admin/llamadas/cero/atendida', { metodo: 'POST', conSesion: true })).status, 400);
  const quedan = (await pedir('/api/admin/llamadas', { conSesion: true })).json.data.llamadas;
  assert.deepEqual(quedan.map((l) => l.nombre), ['Íñigo']);
});

test('el calendario del panel muestra cada día del mes con su horario y sus citas', async () => {
  assert.equal((await pedir('/api/admin/calendario?mes=2026-12')).status, 401);
  for (const mes of ['2026-13', '2026-1', 'diciembre', '']) {
    assert.equal((await pedir(`/api/admin/calendario?mes=${mes}`, { conSesion: true })).status, 400, `mes «${mes}»`);
  }
  const { dias } = (await pedir('/api/admin/calendario?mes=2026-12', { conSesion: true })).json.data;
  assert.equal(dias.length, 31);
  assert.deepEqual([dias[0].fecha, dias.at(-1).fecha], ['2026-12-01', '2026-12-31']);
  const dia = (fecha) => dias.find((d) => d.fecha === fecha);
  // Lunes 21: las cuatro citas que anotó el administrador, con el horario semanal.
  assert.deepEqual(dia('2026-12-21'), {
    fecha: '2026-12-21', propio: false, cerrado_por_bloqueo: false, citas: 4,
    tramos: [
      { turno: 'manana', inicio: '09:00', fin: '13:30', activo: true },
      { turno: 'mediodia', inicio: '13:30', fin: '16:30', activo: true },
      { turno: 'tarde', inicio: '16:30', fin: '19:00', activo: true },
    ],
  });
  // Domingo: los tres tramos, cerrados. Sábado: solo la mañana.
  assert.deepEqual(dia('2026-12-06').tramos.map((t) => t.activo), [false, false, false]);
  assert.deepEqual(dia('2026-12-05').tramos.map((t) => t.activo), [true, false, false]);
  // El miércoles cierra a las 20:30 desde que se cambió el horario semanal.
  assert.equal(dia('2026-12-23').tramos.at(-1).fin, '20:30');
  assert.equal((await pedir('/api/admin/calendario?mes=2027-02', { conSesion: true })).json.data.dias.length, 28);
});

test('un día con horario propio sustituye al semanal: abrir un domingo y cerrar un martes', async () => {
  const DOMINGO = '2026-12-13';
  const MARTES_CERRADO = '2026-12-22';
  const poner = (fecha, horario, conSesion = true) =>
    pedir(`/api/admin/calendario/${fecha}`, { metodo: 'PUT', cuerpo: { horario }, conSesion });
  const diaDelPanel = async (fecha) =>
    (await pedir(`/api/admin/calendario?mes=${fecha.slice(0, 7)}`, { conSesion: true })).json.data.dias.find((d) => d.fecha === fecha);
  const especiales = async () => (await pedir('/api/info')).json.data.diasEspeciales;
  const manana = { turno: 'manana', inicio: '10:00', fin: '14:00', activo: true };
  const dominguera = { fecha: DOMINGO, servicio: 'camilla', duracion: 60, nombre: 'Dominguera', telefono: '600000014' };

  assert.deepEqual(await especiales(), {});
  assert.equal((await huecosDelDia(DOMINGO, 'camilla', 60)).abierto, false);
  assert.equal((await poner(DOMINGO, [manana], false)).status, 401);
  for (const malo of [[], [manana, manana], [{ ...manana, turno: 'noche' }], [{ ...manana, fin: '09:00' }], [{ ...manana, inicio: '25:00' }]]) {
    assert.equal((await poner(DOMINGO, malo)).status, 400);
  }
  assert.equal((await poner('2026-02-30', [manana])).status, 400);
  assert.equal((await poner('domingo', [manana])).status, 400);

  // Abrir un domingo de 10:00 a 14:00.
  assert.equal((await poner(DOMINGO, [manana])).status, 200);
  assert.deepEqual((await huecosDelDia(DOMINGO, 'camilla', 60)).huecos, rejilla('10:00', '13:00'));
  assert.deepEqual((await huecosDe(DOMINGO, 'manana', 'camilla', 60)).huecos, rejilla('10:00', '13:00'));
  assert.equal((await huecosDe(DOMINGO, 'tarde', 'camilla', 60)).abierto, false);
  assert.equal((await reservar({ ...dominguera, hora: '09:00' })).status, 409);
  assert.equal((await reservar({ ...dominguera, hora: '10:00' })).status, 201);
  assert.deepEqual(await diaDelPanel(DOMINGO), {
    fecha: DOMINGO, propio: true, cerrado_por_bloqueo: false, citas: 1, tramos: [manana],
  });
  assert.deepEqual((await citasDe(DOMINGO)).map((c) => [c.hora, c.turno]), [['10:00', 'manana']]);

  // Cerrar un martes poniendo todos sus tramos inactivos.
  assert.equal((await huecosDelDia(MARTES_CERRADO)).abierto, true);
  const cerrado = [
    { turno: 'manana', inicio: '09:00', fin: '13:30', activo: false },
    { turno: 'mediodia', inicio: '13:30', fin: '16:30', activo: false },
    { turno: 'tarde', inicio: '16:30', fin: '19:00', activo: false },
  ];
  assert.equal((await poner(MARTES_CERRADO, cerrado)).status, 200);
  assert.deepEqual(await huecosDelDia(MARTES_CERRADO), diaCerrado(MARTES_CERRADO));
  assert.equal((await reservar({ ...NOVENTA, fecha: MARTES_CERRADO, hora: '09:00', nombre: 'Tarde', telefono: '600000015' })).status, 409);
  assert.equal((await diaDelPanel(MARTES_CERRADO)).propio, true);
  assert.deepEqual(await especiales(), { [DOMINGO]: true, [MARTES_CERRADO]: false });

  // Guardar de nuevo sustituye el horario propio anterior, no lo acumula.
  assert.equal((await poner(MARTES_CERRADO, [{ ...manana, turno: 'tarde', inicio: '16:00', fin: '19:00' }])).status, 200);
  assert.deepEqual((await huecosDelDia(MARTES_CERRADO)).huecos, rejilla('16:00', '17:30'));
  assert.equal((await diaDelPanel(MARTES_CERRADO)).tramos.length, 1);

  // Quitarlo devuelve el día al horario semanal.
  assert.equal((await pedir(`/api/admin/calendario/${MARTES_CERRADO}`, { metodo: 'DELETE' })).status, 401);
  assert.equal((await pedir(`/api/admin/calendario/${MARTES_CERRADO}`, { metodo: 'DELETE', conSesion: true })).status, 200);
  assert.deepEqual((await huecosDelDia(MARTES_CERRADO)).huecos, rejilla('09:00', '17:30'));
  const devuelto = await diaDelPanel(MARTES_CERRADO);
  assert.deepEqual([devuelto.propio, devuelto.tramos.length], [false, 3]);
  assert.deepEqual(await especiales(), { [DOMINGO]: true });
});

test('un día cerrado entero por bloqueo sale en el calendario y entre los días especiales', async () => {
  const DIA = '2026-12-28';
  const bloquear = (fecha, turno) =>
    pedir('/api/admin/bloqueos', { metodo: 'POST', cuerpo: { fecha, turno, motivo: 'Vacaciones' }, conSesion: true });
  assert.equal((await bloquear(DIA, 'todo')).status, 201);
  // Un bloqueo de solo una franja no cierra el día.
  assert.equal((await bloquear('2026-12-29', 'tarde')).status, 201);
  const { dias } = (await pedir('/api/admin/calendario?mes=2026-12', { conSesion: true })).json.data;
  assert.equal(dias.find((d) => d.fecha === DIA).cerrado_por_bloqueo, true);
  assert.equal(dias.find((d) => d.fecha === DIA).propio, false);
  assert.equal(dias.find((d) => d.fecha === '2026-12-29').cerrado_por_bloqueo, false);
  const especiales = (await pedir('/api/info')).json.data.diasEspeciales;
  assert.equal(especiales[DIA], false);
  assert.ok(!('2026-12-29' in especiales));
  // Se retiran los bloqueos de esta prueba.
  const { bloqueos } = (await pedir('/api/admin/bloqueos', { conSesion: true })).json.data;
  for (const b of bloqueos.filter((x) => x.fecha >= DIA)) {
    await pedir(`/api/admin/bloqueos/${b.id}`, { metodo: 'DELETE', conSesion: true });
  }
  assert.ok(!(DIA in (await pedir('/api/info')).json.data.diasEspeciales));
});

test('cambiar la contraseña invalida la sesión anterior', async () => {
  const cookieAntigua = cookie;
  const corta = await pedir('/api/admin/clave', { metodo: 'PUT', cuerpo: { actual: CLAVE_PRUEBA, nueva: 'corta' }, conSesion: true });
  assert.equal(corta.status, 400);
  const cambio = await pedir('/api/admin/clave', {
    metodo: 'PUT', cuerpo: { actual: CLAVE_PRUEBA, nueva: 'otra-clave-larga-2' }, conSesion: true,
  });
  assert.equal(cambio.status, 200);
  assert.equal((await pedir('/api/admin/sesion', { conSesion: true })).status, 200);
  const cookieNueva = cookie;
  cookie = cookieAntigua;
  assert.equal((await pedir('/api/admin/sesion', { conSesion: true })).status, 401);
  cookie = cookieNueva;
  await pedir('/api/admin/logout', { metodo: 'POST', conSesion: true });
});

test('sin clave de Resend el correo queda como simulado y la cita se guarda', async () => {
  const notificador = crearNotificador({ env: {}, log: silencio });
  const avisos = await notificador.enviarConfirmacion(
    { id: 1, nombre: 'Eva', servicio: 'camilla', duracion: 60, fecha: MARTES, hora: '09:00', email: 'e@e.es', telefono: '+34600000000', canal: 'sms' },
    { nombre_salon: 'S', direccion: '', telefono_salon: '' },
  );
  assert.deepEqual(avisos.map((a) => [a.canal, a.estado]), [['email', 'simulado'], ['sms', 'simulado']]);
});

test('el recordatorio se manda por WhatsApp simulado y, si hay correo, también por correo', async () => {
  const sinResend = crearNotificador({ env: {}, log: silencio });
  const cita = { id: 1, nombre: 'Eva', servicio: 'shiatsu', duracion: 75, fecha: MARTES, hora: '09:00', email: null, telefono: '+34600000000', canal: 'whatsapp' };
  const ajustes = { nombre_salon: 'S', direccion: '', telefono_salon: '' };
  assert.deepEqual(await sinResend.enviarRecordatorio(cita, ajustes),
    [{ canal: 'whatsapp', destino: '+34600000000', estado: 'simulado', detalle: 'Proveedor pendiente' }]);
  const conCorreo = await sinResend.enviarRecordatorio({ ...cita, email: 'e@e.es' }, ajustes);
  assert.deepEqual(conCorreo.map((a) => [a.canal, a.estado]), [['whatsapp', 'simulado'], ['email', 'simulado']]);
});

/* ---------- WhatsApp real (API de Meta) ---------- */
function notificadorConWhatsapp({ estado = 200, cuerpo = '{"messages":[{"id":"wamid.x"}]}', env = {} } = {}) {
  const peticiones = [];
  const fetchImpl = async (url, opciones) => {
    peticiones.push({ url, cuerpo: JSON.parse(opciones.body), auth: opciones.headers.Authorization });
    return new Response(cuerpo, { status: estado });
  };
  const notificador = crearNotificador({
    env: { WHATSAPP_TOKEN: 'token-de-prueba', WHATSAPP_PHONE_ID: '1234567890', ...env }, fetchImpl, log: silencio,
  });
  return { notificador, peticiones };
}
const CITA_WA = { id: 7, nombre: 'Eva', servicio: 'shiatsu', duracion: 75, fecha: MARTES, hora: '09:00', email: null, telefono: '600 11 22 33', canal: 'whatsapp', comentario: 'Dolor\nde espalda' };
const AJUSTES_WA = { nombre_salon: 'S', direccion: 'Plaza Santiago 18', telefono_salon: '+34 680 00 00 00' };

test('los teléfonos se pasan a formato internacional para WhatsApp', () => {
  assert.equal(telefonoInternacional('600 11 22 33'), '34600112233');
  assert.equal(telefonoInternacional('+34 600-11-22-33'), '34600112233');
  assert.equal(telefonoInternacional('0033 6 12 34 56 78'), '33612345678');
});

test('con las claves de WhatsApp, la confirmación sale como plantilla por la API de Meta', async () => {
  const { notificador, peticiones } = notificadorConWhatsapp();
  const avisos = await notificador.enviarConfirmacion(CITA_WA, AJUSTES_WA);
  assert.deepEqual(avisos, [{ canal: 'whatsapp', destino: '600 11 22 33', estado: 'enviado', detalle: '' }]);
  const [{ url, cuerpo, auth }] = peticiones;
  assert.equal(url, 'https://graph.facebook.com/v21.0/1234567890/messages');
  assert.equal(auth, 'Bearer token-de-prueba');
  assert.equal(cuerpo.to, '34600112233');
  assert.equal(cuerpo.template.name, 'cita_confirmada');
  assert.equal(cuerpo.template.language.code, 'es');
  assert.deepEqual(cuerpo.template.components[0].parameters.map((p) => p.text),
    ['Eva', 'Shiatsu Zen', cuerpo.template.components[0].parameters[2].text, '09:00', 'Plaza Santiago 18']);
});

test('el recordatorio, el vale y los avisos al salón usan cada uno su plantilla', async () => {
  const { notificador, peticiones } = notificadorConWhatsapp({ env: { WHATSAPP_AVISOS_A: '611 22 33 44' } });
  await notificador.enviarRecordatorio(CITA_WA, AJUSTES_WA);
  await notificador.avisarAlSalonDeCita(CITA_WA, AJUSTES_WA);
  const vale = { id: 3, token: 'tok', codigo: 'PZ-ABCD', servicio: 'camilla', sesiones: 1, precio_cent: 6000, comprador_nombre: 'Luis', comprador_telefono: '622334455', comprador_email: null, es_regalo: true, para: 'Ana', valido_hasta: null };
  await notificador.enviarVale(vale, AJUSTES_WA, 'https://ejemplo.test');
  await notificador.avisarAlSalonDeVale(vale, AJUSTES_WA);
  assert.deepEqual(peticiones.map((p) => [p.cuerpo.template.name, p.cuerpo.to]), [
    ['cita_recordatorio', '34600112233'], ['salon_nueva_reserva', '34611223344'],
    ['vale_listo', '34622334455'], ['salon_vale_pagado', '34611223344'],
  ]);
  const textos = (i) => peticiones[i].cuerpo.template.components[0].parameters.map((p) => p.text);
  // Las variables no llevan saltos de línea (Meta los rechaza).
  assert.equal(textos(1)[3], 'Dolor de espalda');
  assert.deepEqual(textos(2), ['Luis', 'PZ-ABCD', 'https://ejemplo.test/vale?t=tok']);
  assert.deepEqual(textos(3), ['Masaje en camilla', '60,00 €', 'PZ-ABCD', 'Luis · 622334455 · regalo para Ana']);
});

test('si Meta rechaza el WhatsApp queda como error con su motivo, sin lanzar', async () => {
  const { notificador } = notificadorConWhatsapp({ estado: 400, cuerpo: '{"error":{"message":"Template name does not exist"}}' });
  const [aviso] = await notificador.enviarConfirmacion(CITA_WA, AJUSTES_WA);
  assert.equal(aviso.estado, 'error');
  assert.equal(aviso.detalle, 'WhatsApp 400: Template name does not exist');
  const roto = crearNotificador({
    env: { WHATSAPP_TOKEN: 't', WHATSAPP_PHONE_ID: '1' }, log: silencio, fetchImpl: async () => { throw new Error('sin red'); },
  });
  assert.equal((await roto.avisarAlSalonDeCita(CITA_WA, AJUSTES_WA)).estado, 'error');
});

test('el SMS sigue simulado aunque haya claves de WhatsApp', async () => {
  const { notificador, peticiones } = notificadorConWhatsapp();
  const avisos = await notificador.enviarConfirmacion({ ...CITA_WA, canal: 'sms' }, AJUSTES_WA);
  assert.deepEqual(avisos.map((a) => [a.canal, a.estado]), [['sms', 'simulado']]);
  assert.equal(peticiones.length, 0);
});

test('se puede reservar con cuatro meses de antelación; una web que tenía dos meses pasa a cuatro una sola vez', async () => {
  const info = (await pedir('/api/info')).json.data;
  assert.equal(info.ultimoDia, '2027-03-23'); // 120 días desde el lunes 23-11-2026

  // Una instalación antigua, con 60 días guardados y sin la marca de la migración.
  await db.query("UPDATE ajustes SET valor = '60' WHERE clave = 'max_dias'");
  await db.query("DELETE FROM ajustes WHERE clave = 'migracion_plazo_cuatro_meses'");
  await prepararBD(db, { NODE_ENV: 'test', ADMIN_PASSWORD: CLAVE_PRUEBA });
  assert.equal((await leerAjustes(db)).max_dias, 120);
  // Si después se vuelve a poner 60 en el panel, se respeta.
  await db.query("UPDATE ajustes SET valor = '60' WHERE clave = 'max_dias'");
  await prepararBD(db, { NODE_ENV: 'test', ADMIN_PASSWORD: CLAVE_PRUEBA });
  assert.equal((await leerAjustes(db)).max_dias, 60);
  await db.query("UPDATE ajustes SET valor = '120' WHERE clave = 'max_dias'");
});

test('una web que ofrecía horas cada 15 minutos pasa a en punto y a y media una sola vez', async () => {
  const intervalo = async () => (await db.query("SELECT valor FROM ajustes WHERE clave = 'intervalo_min'")).rows[0].valor;
  assert.equal(await intervalo(), '30');
  assert.ok((await huecosDelDia('2027-01-19')).huecos.every((hora) => /:(00|30)$/.test(hora)));
  // Una instalación que se estrenó con 15 minutos, sin la marca de la migración.
  await db.query("UPDATE ajustes SET valor = '15' WHERE clave = 'intervalo_min'");
  await db.query("DELETE FROM ajustes WHERE clave = 'migracion_horas_en_punto_y_media'");
  await prepararBD(db, { NODE_ENV: 'test', ADMIN_PASSWORD: CLAVE_PRUEBA });
  assert.equal(await intervalo(), '30');
  // Si después se vuelve a poner 15 en el panel, se respeta.
  await db.query("UPDATE ajustes SET valor = '15' WHERE clave = 'intervalo_min'");
  await prepararBD(db, { NODE_ENV: 'test', ADMIN_PASSWORD: CLAVE_PRUEBA });
  assert.equal(await intervalo(), '15');
  await db.query("UPDATE ajustes SET valor = '30' WHERE clave = 'intervalo_min'");
});

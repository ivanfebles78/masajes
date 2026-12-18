// Tiempos de limpieza y preparación a través de la API: ejemplos del
// requerimiento, configuración desde el panel, cambio de citas y agenda.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { conectarBD, prepararBD } from '../src/db.js';
import { horarioPorTramos } from './ayuda.js';
import { crearNotificador } from '../src/notificaciones.js';
import { crearApp } from '../src/app.js';
import { MATRIZ_LIMPIEZA } from '../src/config.js';

// Lunes 23-11-2026 a las 09:00, hora peninsular.
const AHORA = new Date('2026-11-23T08:00:00Z');
const CLAVE_PRUEBA = 'clave-de-pruebas-1';
const silencio = { info() {}, warn() {}, error() {} };
const SHIATSU = { servicio: 'shiatsu', duracion: 75 };
const CAMILLA_60 = { servicio: 'camilla', duracion: 60 };
const CAMILLA_90 = { servicio: 'camilla', duracion: 90 };

let db;
let servidor;
let base;
let cookie = '';
let telefono = 611000000;
const eventosDeAgenda = [];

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

const admin = (ruta, opciones = {}) => pedir(`/api/admin${ruta}`, { ...opciones, conSesion: true });
const horasDe = async (fecha, masaje) =>
  (await pedir(`/api/disponibilidad?fecha=${fecha}&servicio=${masaje.servicio}&duracion=${masaje.duracion}`)).json.data.huecos;
// Cada reserva con un teléfono distinto, para no topar con el límite de citas por cliente.
const reservar = (fecha, hora, masaje) => pedir('/api/citas', {
  metodo: 'POST', cuerpo: { ...masaje, fecha, hora, nombre: 'Cliente', telefono: String(telefono += 1) },
});
const anotar = (fecha, hora, masaje, extra = {}) => admin('/citas', {
  metodo: 'POST', cuerpo: { ...masaje, fecha, hora, nombre: 'Mostrador', ...extra },
});
const listado = async (fecha) => (await admin(`/citas?desde=${fecha}&hasta=${fecha}`)).json.data;
const limpieza = async () => (await admin('/limpieza')).json.data;
const guardar = async (cambios) => {
  const actual = await limpieza();
  return admin('/limpieza', {
    metodo: 'PUT',
    cuerpo: { matriz: actual.matriz, cierre: actual.cierre, defecto: actual.defecto, intervalo: actual.intervalo, ...cambios },
  });
};

before(async () => {
  const env = { NODE_ENV: 'test', ADMIN_PASSWORD: CLAVE_PRUEBA };
  db = await conectarBD(env);
  await prepararBD(db, env);
  await horarioPorTramos(db);
  const notificador = crearNotificador({ env: {}, fetchImpl: async () => new Response('{}'), log: silencio });
  // Agenda de mentira: apunta lo que se le pide, como haría Google Calendar.
  const agenda = {
    configurada: true,
    estado: async () => ({}),
    anotar: async (_db, cita) => { eventosDeAgenda.push(['anotar', cita.id, cita.fecha, cita.hora]); return true; },
    quitar: async (_db, eventoId) => { eventosDeAgenda.push(['quitar', eventoId]); return Boolean(eventoId); },
  };
  const app = crearApp({ db, notificador, agenda, secretoSesion: 'x'.repeat(40), limitar: false, ahora: () => AHORA });
  servidor = app.listen(0);
  base = `http://127.0.0.1:${servidor.address().port}`;
  const login = await pedir('/api/admin/login', { metodo: 'POST', cuerpo: { usuario: 'admin', clave: CLAVE_PRUEBA } });
  assert.equal(login.status, 200);
});

after(async () => {
  servidor.close();
  await db.cerrar();
});

test('la configuración arranca con la matriz del requerimiento y exige sesión', async () => {
  for (const [metodo, ruta] of [['GET', '/api/admin/limpieza'], ['PUT', '/api/admin/limpieza'], ['POST', '/api/admin/limpieza/restaurar']]) {
    assert.equal((await pedir(ruta, { metodo, cuerpo: metodo === 'GET' ? undefined : {} })).status, 401, `${metodo} ${ruta}`);
  }
  const datos = await limpieza();
  assert.deepEqual(datos.tipos.map((t) => t.clave), ['shiatsu|75', 'camilla|60', 'camilla|90']);
  assert.deepEqual(datos.tipos[0], { clave: 'shiatsu|75', servicio: 'shiatsu', duracion: 75, nombre: 'Shiatsu Zen', extra: false });
  assert.deepEqual(datos.matriz, MATRIZ_LIMPIEZA);
  assert.deepEqual([datos.cierre, datos.defecto, datos.intervalo], [0, 30, 30]);
  assert.deepEqual(datos.intervalos, [5, 10, 15, 20, 30, 60]);
  assert.deepEqual(datos.predeterminados.matriz, MATRIZ_LIMPIEZA);
  assert.deepEqual(datos.avisos, []);
});

test('las nueve combinaciones: primera hora libre tras una cita a las 9:00', async () => {
  const esperado = [
    [SHIATSU, SHIATSU, '10:30'], [SHIATSU, CAMILLA_60, '11:00'], [SHIATSU, CAMILLA_90, '11:00'],
    [CAMILLA_60, SHIATSU, '10:30'], [CAMILLA_60, CAMILLA_60, '11:00'], [CAMILLA_60, CAMILLA_90, '11:00'],
    [CAMILLA_90, SHIATSU, '11:00'], [CAMILLA_90, CAMILLA_60, '11:00'], [CAMILLA_90, CAMILLA_90, '11:00'],
  ];
  const dias = { shiatsu75: '2026-12-01', camilla60: '2026-12-02', camilla90: '2026-12-03' };
  for (const existente of [SHIATSU, CAMILLA_60, CAMILLA_90]) {
    const fecha = dias[`${existente.servicio}${existente.duracion}`];
    assert.equal((await reservar(fecha, '09:00', existente)).status, 201);
    for (const [, pedido, primera] of esperado.filter(([e]) => e === existente)) {
      assert.equal((await horasDe(fecha, pedido))[0], primera, `${existente.servicio} ${existente.duracion} → ${pedido.servicio} ${pedido.duracion}`);
    }
  }
  // Y el servidor lo vuelve a comprobar al reservar: un cuarto de hora antes del mínimo, no.
  assert.equal((await reservar('2026-12-01', '10:15', SHIATSU)).status, 409);
  assert.equal((await reservar('2026-12-01', '10:45', CAMILLA_60)).status, 409);
  assert.equal((await reservar('2026-12-01', '10:30', SHIATSU)).status, 201);
});

test('ejemplo E: entre dos shiatsus cabe un shiatsu a las 10:30 y ninguna camilla', async () => {
  const DIA = '2026-12-04';
  assert.equal((await reservar(DIA, '09:00', SHIATSU)).status, 201);
  assert.equal((await reservar(DIA, '12:00', SHIATSU)).status, 201);
  const shiatsu = await horasDe(DIA, SHIATSU);
  assert.deepEqual(shiatsu.filter((h) => h < '12:00'), ['10:30']);
  for (const camilla of [CAMILLA_60, CAMILLA_90]) {
    assert.deepEqual((await horasDe(DIA, camilla)).filter((h) => h < '12:00'), []);
    assert.equal((await reservar(DIA, '10:30', camilla)).status, 409);
  }
  assert.equal((await reservar(DIA, '10:30', SHIATSU)).status, 201);
});

test('ejemplo F: las 11:00 no se ofrecen si no queda limpieza antes de la camilla de las 12:30', async () => {
  const DIA = '2026-12-07';
  assert.equal((await reservar(DIA, '09:00', SHIATSU)).status, 201);
  assert.equal((await reservar(DIA, '12:30', CAMILLA_60)).status, 201);
  const libres = await horasDe(DIA, CAMILLA_60);
  assert.ok(!libres.includes('11:00'));
  assert.equal(libres[0], '14:30');
  assert.equal((await reservar(DIA, '11:00', CAMILLA_60)).status, 409);
});

test('ejemplo G: antes de una camilla a las 12:00, la última camilla empieza a las 10:00', async () => {
  const DIA = '2026-12-08';
  assert.equal((await reservar(DIA, '12:00', CAMILLA_60)).status, 201);
  for (const camilla of [CAMILLA_60, CAMILLA_90]) {
    const antes = (await horasDe(DIA, camilla)).filter((h) => h < '12:00');
    assert.deepEqual([antes[0], antes.at(-1)], ['09:00', '10:00']);
  }
  assert.equal((await reservar(DIA, '10:15', CAMILLA_90)).status, 409);
  assert.equal((await reservar(DIA, '10:00', CAMILLA_90)).status, 201);
});

test('al cancelar una cita se liberan sus horas y la limpieza se recalcula con las vecinas', async () => {
  const DIA = '2026-12-09';
  for (const hora of ['09:00', '10:30', '12:00']) assert.equal((await reservar(DIA, hora, SHIATSU)).status, 201);
  let dia = await listado(DIA);
  assert.deepEqual(dia.agenda[DIA].limpiezas, [
    { inicio: '10:15', fin: '10:30', minutos: 15, cierre: false },
    { inicio: '11:45', fin: '12:00', minutos: 15, cierre: false },
  ]);
  assert.deepEqual((await horasDe(DIA, SHIATSU)).filter((h) => h < '12:00'), []);

  const delMedio = dia.citas.find((c) => c.hora === '10:30');
  const cancelada = await admin(`/citas/${delMedio.id}/cancelar`, { metodo: 'POST' });
  assert.equal(cancelada.status, 200);
  assert.deepEqual(cancelada.json.data.avisos, []);
  // Vuelve a caber un shiatsu a las 10:30, y la limpieza es la de la nueva pareja 9:00 → 12:00.
  assert.deepEqual((await horasDe(DIA, SHIATSU)).filter((h) => h < '12:00'), ['10:30']);
  dia = await listado(DIA);
  assert.deepEqual(dia.agenda[DIA].limpiezas, [{ inicio: '10:15', fin: '10:30', minutos: 15, cierre: false }]);
  // Una camilla de 60 no cabe: necesitaría empezar a las 11:00 y acabar su limpieza a las 12:30.
  assert.deepEqual((await horasDe(DIA, CAMILLA_60)).filter((h) => h < '12:00'), []);
});

test('la agenda del panel distingue limpiezas, ratos libres y turnos cerrados', async () => {
  const DIA = '2026-12-10';
  assert.equal((await reservar(DIA, '09:00', SHIATSU)).status, 201);
  assert.equal((await reservar(DIA, '11:00', CAMILLA_90)).status, 201);
  assert.equal((await admin('/bloqueos', { metodo: 'POST', cuerpo: { fecha: DIA, turno: 'tarde', motivo: 'Médico' } })).status, 201);
  const { agenda } = await listado(DIA);
  assert.deepEqual(agenda[DIA], {
    limpiezas: [{ inicio: '10:15', fin: '11:00', minutos: 45, cierre: false }],
    // Sin la tarde, la jornada acaba a las 16:30.
    libres: [{ inicio: '12:30', fin: '16:30' }],
    cerrados: ['tarde'],
    avisos: [],
  });
  // El bloqueo también quita las horas de la tarde en la web.
  assert.equal((await horasDe(DIA, CAMILLA_60)).at(-1), '15:30');
  // De los días pasados solo se calculan las limpiezas (no hay nada que ofrecer).
  assert.equal((await anotar('2026-11-17', '10:00', CAMILLA_60)).status, 201);
  const pasado = (await listado('2026-11-17')).agenda['2026-11-17'];
  assert.deepEqual([pasado.libres, pasado.cerrados], [[], []]);
});

test('el administrador sigue las mismas reglas de separación, salvo al anotar citas ya pasadas', async () => {
  const DIA = '2026-12-11';
  assert.equal((await anotar(DIA, '09:00', SHIATSU)).status, 201);
  const pronto = await anotar(DIA, '10:30', CAMILLA_60);
  assert.equal(pronto.status, 409);
  assert.equal(pronto.json.campo, 'hora');
  assert.match(pronto.json.error, /cita de las 09:00 \(Shiatsu Zen · 75 min\).*antes de las 11:00/);
  assert.equal((await anotar(DIA, '11:00', CAMILLA_60)).status, 201);
  // Demasiado cerca de la siguiente.
  const tarde = await anotar(DIA, '07:45', CAMILLA_60);
  assert.equal(tarde.status, 409);
  assert.match(tarde.json.error, /antes de la cita de las 09:00.*a las 07:30 como muy tarde/);
  assert.equal((await anotar(DIA, '07:30', CAMILLA_60)).status, 201); // fuera del horario, pero respeta la limpieza

  // En un día ya pasado solo se impide el solape: son citas que ya ocurrieron así.
  const AYER = '2026-11-20';
  assert.equal((await anotar(AYER, '09:00', SHIATSU)).status, 201);
  assert.equal((await anotar(AYER, '10:15', CAMILLA_60)).status, 201);
  assert.equal((await anotar(AYER, '10:00', CAMILLA_60)).status, 409);
});

test('cambiar una cita de hora o de día la valida sin contarse a sí misma', async () => {
  const DIA = '2026-12-14';
  const OTRO = '2026-12-15';
  assert.equal((await reservar(DIA, '09:00', SHIATSU)).status, 201);
  assert.equal((await reservar(DIA, '10:30', SHIATSU)).status, 201);
  const { citas } = await listado(DIA);
  const primera = citas.find((c) => c.hora === '09:00');
  const mover = (id, cuerpo, conSesion = true) => pedir(`/api/admin/citas/${id}`, { metodo: 'PUT', cuerpo, conSesion });

  assert.equal((await mover(primera.id, { fecha: DIA, hora: '09:15' }, false)).status, 401);
  for (const malo of [{ fecha: 'mañana', hora: '09:00' }, { fecha: DIA, hora: '25:00' }, { fecha: DIA, hora: '23:30' }, {}]) {
    assert.equal((await mover(primera.id, malo)).status, 400);
  }
  assert.equal((await mover(999999, { fecha: DIA, hora: '12:00' })).status, 404);

  // Un cuarto de hora antes cabe (solo choca consigo misma, y esa no cuenta)…
  const antes = await mover(primera.id, { fecha: DIA, hora: '08:45' });
  assert.equal(antes.status, 200);
  assert.deepEqual(antes.json.data, { fecha: DIA, hora: '08:45', avisos: [] });
  // …pero un cuarto de hora después de las 9:00 ya no deja limpieza antes de la de las 10:30.
  const choque = await mover(primera.id, { fecha: DIA, hora: '09:15' });
  assert.equal(choque.status, 409);
  assert.match(choque.json.error, /antes de la cita de las 10:30/);
  assert.equal((await mover(primera.id, { fecha: DIA, hora: '10:45' })).status, 409); // se pisa con la otra
  assert.deepEqual((await listado(DIA)).citas.map((c) => c.hora), ['08:45', '10:30']);

  // A otro día: deja libre el de origen y ocupa el de destino.
  assert.deepEqual((await horasDe(DIA, SHIATSU)).slice(0, 1), ['12:00']);
  const cambio = await mover(primera.id, { fecha: OTRO, hora: '16:30' });
  assert.equal(cambio.status, 200);
  assert.deepEqual((await listado(DIA)).citas.map((c) => c.hora), ['10:30']);
  const destino = (await listado(OTRO)).citas;
  assert.deepEqual(destino.map((c) => [c.hora, c.turno, c.servicio, c.duracion_min, c.estado]), [['16:30', 'tarde', 'shiatsu', 75, 'confirmada']]);
  assert.equal((await horasDe(DIA, SHIATSU))[0], '09:00');
  assert.ok(!(await horasDe(OTRO, SHIATSU)).includes('16:30'));
  // El calendario de Google sigue a la cita: se anota en su nuevo sitio.
  assert.deepEqual(eventosDeAgenda.filter((e) => e[0] === 'anotar' && e[1] === primera.id).at(-1), ['anotar', primera.id, OTRO, '16:30']);

  // Una cita cancelada ya no se puede mover.
  await admin(`/citas/${primera.id}/cancelar`, { metodo: 'POST' });
  assert.equal((await mover(primera.id, { fecha: OTRO, hora: '17:00' })).status, 404);
});

test('los cambios de la matriz se guardan, se aplican al momento y avisan de las citas que ya no encajan', async () => {
  const DIA = '2026-12-16';
  assert.equal((await reservar(DIA, '09:00', SHIATSU)).status, 201);
  assert.equal((await reservar(DIA, '10:30', SHIATSU)).status, 201);

  for (const [cambios, campo] of [
    [{ matriz: {} }, 'matriz'],
    [{ matriz: { 'shiatsu|75': { 'shiatsu|75': -1 } } }, 'matriz'],
    [{ matriz: { 'shiatsu|75': { 'shiatsu|75': 12.5 } } }, 'matriz'],
    [{ intervalo: 7 }, 'intervalo'],
    [{ cierre: 500 }, 'cierre'],
    [{ defecto: 'mucho' }, 'defecto'],
  ]) {
    const r = await guardar(cambios);
    assert.equal(r.status, 400);
    assert.equal(r.json.campo, campo);
  }

  // Entre dos shiatsus pasan a hacer falta 30 minutos de limpieza en vez de 15.
  const actual = await limpieza();
  const matriz = { ...actual.matriz, 'shiatsu|75': { ...actual.matriz['shiatsu|75'], 'shiatsu|75': 30 } };
  const guardado = await guardar({ matriz });
  assert.equal(guardado.status, 200);
  assert.equal(guardado.json.data.matriz['shiatsu|75']['shiatsu|75'], 30);
  assert.equal((await limpieza()).matriz['shiatsu|75']['shiatsu|75'], 30); // persiste
  assert.equal((await db.query("SELECT valor FROM ajustes WHERE clave = 'limpieza_matriz'")).rows[0].valor, JSON.stringify(matriz));

  // Las citas que ya estaban no se tocan: se avisa de la pareja que queda demasiado junta.
  const avisos = guardado.json.data.avisos.filter((a) => a.fecha === DIA);
  assert.deepEqual(avisos, [{
    fecha: DIA,
    anterior: { hora: '09:00', servicio: 'shiatsu', duracion: 75 },
    siguiente: { hora: '10:30', servicio: 'shiatsu', duracion: 75 },
    faltan: 15,
  }]);
  const dia = await listado(DIA);
  assert.deepEqual(dia.citas.map((c) => c.estado), ['confirmada', 'confirmada']);
  assert.deepEqual(dia.agenda[DIA].avisos, avisos);
  // La limpieza que se dibuja llega solo hasta donde empieza la cita siguiente.
  assert.deepEqual(dia.agenda[DIA].limpiezas, [{ inicio: '10:15', fin: '10:30', minutos: 15, cierre: false }]);

  // Las horas nuevas ya siguen la regla nueva: 10:30 + 75 + 30 = 12:15, y la primera en punto o y media es 12:30.
  assert.equal((await horasDe(DIA, SHIATSU))[0], '12:30');
  assert.equal((await reservar(DIA, '12:00', SHIATSU)).status, 409);
  assert.equal((await reservar(DIA, '12:15', SHIATSU)).status, 409); // el cliente no reserva a y cuarto
  assert.equal((await reservar(DIA, '12:30', SHIATSU)).status, 201);
});

test('el intervalo entre horas y la limpieza de cierre también se configuran', async () => {
  const DIA = '2027-01-11';
  // De partida, solo en punto y a y media.
  assert.deepEqual((await horasDe(DIA, CAMILLA_60)).slice(0, 3), ['09:00', '09:30', '10:00']);
  assert.equal((await guardar({ intervalo: 15 })).status, 200);
  assert.deepEqual((await horasDe(DIA, CAMILLA_60)).slice(0, 3), ['09:00', '09:15', '09:30']);
  assert.equal((await guardar({ intervalo: 30, cierre: 30 })).status, 200);
  const libres = await horasDe(DIA, CAMILLA_60);
  assert.deepEqual(libres.slice(0, 3), ['09:00', '09:30', '10:00']);
  assert.equal(libres.at(-1), '17:30'); // 17:30 + 60 de masaje + 30 de cierre = 19:00
  assert.equal((await reservar(DIA, '18:00', CAMILLA_60)).status, 409);
  assert.equal((await reservar(DIA, '09:15', CAMILLA_60)).status, 409); // ya no cae en la rejilla
  assert.equal((await reservar(DIA, '17:30', CAMILLA_60)).status, 201);
  // Tras la última cita del día, la agenda dibuja la limpieza de cierre.
  assert.deepEqual((await listado(DIA)).agenda[DIA].limpiezas, [{ inicio: '18:30', fin: '19:00', minutos: 30, cierre: true }]);
});

test('restaurar devuelve la matriz, el intervalo y el cierre a los valores de partida', async () => {
  const restaurado = await admin('/limpieza/restaurar', { metodo: 'POST' });
  assert.equal(restaurado.status, 200);
  assert.deepEqual(restaurado.json.data.matriz, MATRIZ_LIMPIEZA);
  assert.deepEqual([restaurado.json.data.cierre, restaurado.json.data.defecto, restaurado.json.data.intervalo], [0, 30, 30]);
  // Con 15 minutos entre shiatsus, las citas del día 16 vuelven a encajar.
  assert.deepEqual(restaurado.json.data.avisos.filter((a) => a.fecha === '2026-12-16'), []);
  assert.deepEqual((await horasDe('2027-01-12', CAMILLA_60)).slice(0, 2), ['09:00', '09:30']);
  assert.equal((await horasDe('2027-01-12', CAMILLA_60)).at(-1), '18:00');
});

test('un tratamiento añadido entra en la matriz con la limpieza por defecto hasta que se le pone la suya', async () => {
  const DIA = '2027-01-13';
  const alta = await admin('/tratamientos', {
    metodo: 'POST', cuerpo: { nombre: 'Reflexología podal', duracion: 45, precio_cent: 4000, descripcion: '' },
  });
  assert.equal(alta.status, 201);
  const datos = await limpieza();
  const reflexo = datos.tipos.at(-1);
  assert.deepEqual([reflexo.nombre, reflexo.duracion, reflexo.extra], ['Reflexología podal', 45, true]);
  assert.equal(datos.tipos.length, 4);
  assert.equal(datos.matriz[reflexo.clave]['shiatsu|75'], 30);
  assert.equal(datos.matriz['shiatsu|75'][reflexo.clave], 30);

  const masaje = { servicio: reflexo.servicio, duracion: 45 };
  assert.equal((await reservar(DIA, '09:00', masaje)).status, 201);
  assert.equal((await horasDe(DIA, SHIATSU))[0], '10:30'); // 45 de masaje + 30 por defecto = 10:15 → 10:30
  const matriz = { ...datos.matriz, [reflexo.clave]: { ...datos.matriz[reflexo.clave], 'shiatsu|75': 0 } };
  assert.equal((await guardar({ matriz })).status, 200);
  assert.equal((await horasDe(DIA, SHIATSU))[0], '10:00'); // sin limpieza: 9:45 → 10:00
  await admin('/limpieza/restaurar', { metodo: 'POST' });
});

test('en los días pasados no se avisa de citas juntas: ya ocurrieron así', async () => {
  // El día 20-11 tiene un shiatsu a las 9:00 y una camilla a las 10:15, sin limpieza entre medias.
  const pasado = (await listado('2026-11-20')).agenda['2026-11-20'];
  assert.deepEqual(pasado.avisos, []);
  assert.deepEqual(pasado.limpiezas, []);
});

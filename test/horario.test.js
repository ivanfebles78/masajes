// Horario de un solo tramo por día: valores de partida y conversión de los
// horarios guardados cuando el día se partía en tres turnos.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { conectarBD, prepararBD } from '../src/db.js';
import { disponibilidad, leerHorario } from '../src/servicio.js';
import { horarioPorTramos } from './ayuda.js';

// Lunes 23-11-2026 a las 09:00, hora peninsular.
const AHORA = new Date('2026-11-23T08:00:00Z');
const ENV = { NODE_ENV: 'test', ADMIN_PASSWORD: 'clave-de-pruebas-1' };
const SHIATSU = { servicio: 'shiatsu', duracion: 75 };
const CAMILLA_60 = { servicio: 'camilla', duracion: 60 };

let db;
const horas = async (fecha, masaje) => (await disponibilidad(db, { fecha, ...masaje }, AHORA)).huecos;
const abiertos = async () => (await leerHorario(db)).filter((h) => h.activo).map((h) => [h.dia_semana, h.turno, h.inicio, h.fin]);
const propio = async (fecha) => (await db.query(
  'SELECT turno, inicio, fin, activo FROM horario_fechas WHERE fecha = $1 ORDER BY inicio, turno', [fecha],
)).rows;
const ponerDia = async (fecha, tramos) => {
  await db.query('DELETE FROM horario_fechas WHERE fecha = $1', [fecha]);
  for (const [turno, inicio, fin, activo] of tramos) {
    await db.query('INSERT INTO horario_fechas (fecha, turno, inicio, fin, activo) VALUES ($1, $2, $3, $4, $5)', [fecha, turno, inicio, fin, activo]);
  }
};
const reconvertir = async () => {
  await db.query("DELETE FROM ajustes WHERE clave = 'migracion_horario_un_tramo'");
  await prepararBD(db, ENV);
};

before(async () => {
  db = await conectarBD(ENV);
  await prepararBD(db, ENV);
});

after(async () => {
  await db.cerrar();
});

const SEMANA = [
  [1, 'manana', '09:00', '19:30'], [2, 'manana', '09:00', '19:30'], [3, 'manana', '09:00', '19:30'],
  [4, 'manana', '09:00', '19:30'], [5, 'manana', '09:00', '19:00'], [6, 'manana', '09:00', '13:30'],
];

test('de partida cada día abre de un tirón: hasta las 19:30 de lunes a jueves, las 19:00 el viernes y las 13:30 el sábado', async () => {
  assert.deepEqual(await abiertos(), SEMANA);
  // Martes vacío: en punto y a y media, y el último masaje acaba antes de las 19:30.
  const shiatsu = await horas('2026-11-24', SHIATSU);
  assert.deepEqual([shiatsu[0], shiatsu[1], shiatsu.at(-1), shiatsu.length], ['09:00', '09:30', '18:00', 19]);
  assert.equal((await horas('2026-11-24', CAMILLA_60)).at(-1), '18:30');
  assert.equal((await horas('2026-11-27', CAMILLA_60)).at(-1), '18:00'); // viernes
  assert.equal((await horas('2026-11-28', CAMILLA_60)).at(-1), '12:30'); // sábado
  assert.equal((await disponibilidad(db, { fecha: '2026-11-29', ...SHIATSU }, AHORA)).abierto, false); // domingo
});

test('con un shiatsu a las 9:00 y el día de un tirón, el siguiente shiatsu se ofrece a las 10:30', async () => {
  const DIA = '2026-12-22';
  // El caso real: mañana hasta las 11:30, descanso y tarde hasta las 18:00.
  await horarioPorTramos(db);
  await ponerDia(DIA, [['manana', '09:00', '11:30', true], ['mediodia', '13:30', '16:30', true], ['tarde', '16:30', '18:00', true]]);
  await db.query(
    "INSERT INTO citas (fecha, hora, turno, servicio, duracion_min, nombre, telefono, canal) VALUES ($1, '09:00', 'manana', 'shiatsu', 75, 'Cliente', '+34611000001', 'whatsapp')",
    [DIA],
  );
  // Partido en tramos, el de las 10:30 no cabía: acabaría a las 11:45, con la mañana ya cerrada.
  assert.equal((await horas(DIA, SHIATSU))[0], '13:30');

  await reconvertir();
  assert.deepEqual(await propio(DIA), [{ turno: 'manana', inicio: '09:00', fin: '18:00', activo: true }]);
  const shiatsu = await horas(DIA, SHIATSU);
  assert.deepEqual(shiatsu.slice(0, 3), ['10:30', '11:00', '11:30']);
  assert.equal(shiatsu.at(-1), '16:30'); // 16:30 + 75 = 17:45, antes de las 18:00
  assert.equal((await horas(DIA, CAMILLA_60))[0], '11:00'); // shiatsu → camilla: 120 minutos
});

test('la conversión une los tramos de cada día sin cambiar su cierre y respeta los días cerrados', async () => {
  await horarioPorTramos(db);
  // Lunes con la mañana alargada y la tarde hasta las 19:30, como en la web real.
  await db.query("UPDATE horario SET fin = '14:00' WHERE dia_semana = 1 AND turno = 'manana'");
  await db.query("UPDATE horario SET fin = '19:30' WHERE dia_semana <= 4 AND turno = 'tarde'");
  await ponerDia('2026-12-29', [['manana', '09:00', '13:30', true], ['mediodia', '13:30', '16:00', true], ['tarde', '18:00', '19:00', true]]);
  await ponerDia('2026-12-21', [['manana', '09:00', '14:00', false], ['mediodia', '13:30', '16:30', false], ['tarde', '16:30', '19:30', true]]);
  const cerrado = [['manana', '09:00', '13:30', false], ['mediodia', '13:30', '16:30', false], ['tarde', '16:30', '19:00', false]];
  await ponerDia('2026-12-19', cerrado);

  await reconvertir();
  assert.deepEqual(await abiertos(), SEMANA);
  assert.equal((await leerHorario(db)).length, 21); // las filas que ya no se usan siguen ahí, inactivas
  // Un día con descanso queda abierto de su primera hora a la última, sin alargar su cierre.
  assert.deepEqual(await propio('2026-12-29'), [{ turno: 'manana', inicio: '09:00', fin: '19:00', activo: true }]);
  // Un día que solo abría por la tarde sigue abriendo solo por la tarde.
  assert.deepEqual(await propio('2026-12-21'), [{ turno: 'manana', inicio: '16:30', fin: '19:30', activo: true }]);
  assert.equal((await horas('2026-12-21', CAMILLA_60))[0], '16:30');
  // Un día cerrado a mano sigue cerrado.
  assert.deepEqual((await propio('2026-12-19')).map((t) => t.activo), [false, false, false]);
  assert.equal((await disponibilidad(db, { fecha: '2026-12-19', ...SHIATSU }, AHORA)).abierto, false);
});

test('la conversión se hace una sola vez: lo que se guarde después en el panel se respeta', async () => {
  await db.query("UPDATE horario SET fin = '18:00' WHERE dia_semana = 3 AND turno = 'manana'");
  await prepararBD(db, ENV);
  assert.equal((await leerHorario(db)).find((h) => h.dia_semana === 3 && h.turno === 'manana').fin, '18:00');
});

test('una web que quedó cerrando a las 21:00 vuelve a su cierre de siempre, una sola vez', async () => {
  const cierres = async () => (await leerHorario(db)).filter((h) => h.turno === 'manana').map((h) => h.fin);
  await db.query("UPDATE horario SET fin = '21:00' WHERE turno = 'manana' AND dia_semana <= 5");
  await db.query("UPDATE horario SET fin = '20:00' WHERE turno = 'manana' AND dia_semana = 2"); // puesto a mano: no se toca
  await db.query("DELETE FROM ajustes WHERE clave = 'migracion_cierre_de_siempre'");
  await prepararBD(db, ENV);
  assert.deepEqual(await cierres(), ['19:30', '20:00', '19:30', '19:30', '19:00', '13:30', '13:30']);
  // Si después se ponen las 21:00 en el panel, se respetan.
  await db.query("UPDATE horario SET fin = '21:00' WHERE turno = 'manana' AND dia_semana = 1");
  await prepararBD(db, ENV);
  assert.equal((await cierres())[0], '21:00');
});

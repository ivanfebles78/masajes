// Motor de disponibilidad: separación entre masajes según la matriz de limpieza.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  claveTipo,
  conflicto,
  horasDisponibles,
  incompatibilidades,
  limpiezaEntre,
  periodosDeLimpieza,
  separacion,
} from '../src/motor.js';
import { MATRIZ_LIMPIEZA } from '../src/config.js';
import { ahoraEnSalon } from '../src/slots.js';

const REGLAS = Object.freeze({ matriz: MATRIZ_LIMPIEZA, defecto: 30, cierre: 0, intervalo: 15 });
const SHIATSU = { servicio: 'shiatsu', duracion: 75 };
const CAMILLA_60 = { servicio: 'camilla', duracion: 60 };
const CAMILLA_90 = { servicio: 'camilla', duracion: 90 };
const DIA = Object.freeze([{ inicio: 540, fin: 1140, ultima: true }]); // 9:00–19:00

const min = (hora) => {
  const [h, m] = hora.split(':').map(Number);
  return h * 60 + m;
};
let siguienteId = 1;
const cita = (hora, masaje) => ({
  id: siguienteId++, inicio: min(hora), duracion: masaje.duracion, tipo: claveTipo(masaje.servicio, masaje.duracion),
});
const horas = (citas, masaje, extra = {}) => horasDisponibles({
  jornadas: DIA, citas, tipo: claveTipo(masaje.servicio, masaje.duracion), duracion: masaje.duracion, reglas: REGLAS, ...extra,
}).map((h) => h.inicio);
/** Primera hora libre después de una cita a las 9:00. */
const primeraTras = (existente, pedido) => horas([cita('09:00', existente)], pedido)[0];

test('la separación es la duración del masaje anterior más su limpieza', () => {
  const anterior = cita('09:00', SHIATSU);
  assert.equal(limpiezaEntre(REGLAS, anterior, cita('12:00', SHIATSU)), 15);
  assert.equal(separacion(REGLAS, anterior, cita('12:00', SHIATSU)), 90);
  assert.equal(separacion(REGLAS, anterior, cita('12:00', CAMILLA_60)), 120);
});

test('las nueve combinaciones dan la primera hora libre de la tabla', () => {
  assert.equal(primeraTras(SHIATSU, SHIATSU), '10:30');
  assert.equal(primeraTras(SHIATSU, CAMILLA_60), '11:00');
  assert.equal(primeraTras(SHIATSU, CAMILLA_90), '11:00');
  assert.equal(primeraTras(CAMILLA_60, SHIATSU), '10:30');
  assert.equal(primeraTras(CAMILLA_60, CAMILLA_60), '11:00');
  assert.equal(primeraTras(CAMILLA_60, CAMILLA_90), '11:00');
  assert.equal(primeraTras(CAMILLA_90, SHIATSU), '11:00');
  assert.equal(primeraTras(CAMILLA_90, CAMILLA_60), '11:00');
  assert.equal(primeraTras(CAMILLA_90, CAMILLA_90), '11:00');
});

test('la matriz es direccional: no vale lo mismo en los dos sentidos', () => {
  assert.equal(separacion(REGLAS, cita('09:00', SHIATSU), cita('12:00', CAMILLA_90)), 120);
  assert.equal(separacion(REGLAS, cita('09:00', CAMILLA_90), cita('12:00', SHIATSU)), 120);
  assert.equal(limpiezaEntre(REGLAS, cita('09:00', SHIATSU), cita('12:00', CAMILLA_90)), 45);
  assert.equal(limpiezaEntre(REGLAS, cita('09:00', CAMILLA_90), cita('12:00', SHIATSU)), 30);
});

test('un día sin reservas ofrece una hora cada 15 minutos mientras el masaje quepa', () => {
  const libres = horas([], SHIATSU);
  assert.equal(libres[0], '09:00');
  assert.equal(libres[1], '09:15');
  assert.equal(libres.at(-1), '17:45'); // 17:45 + 75 = 19:00, justo al cierre
  assert.equal(libres.length, 36);
  assert.equal(horas([], CAMILLA_90).at(-1), '17:30');
  assert.deepEqual(horasDisponibles({ jornadas: DIA, citas: [], tipo: 'shiatsu|75', duracion: 75, reglas: REGLAS })[0],
    { inicio: '09:00', fin: '10:15' });
});

test('ejemplo E: entre dos shiatsus cabe otro shiatsu a las 10:30, pero ninguna camilla', () => {
  const citas = [cita('09:00', SHIATSU), cita('12:00', SHIATSU)];
  const shiatsu = horas(citas, SHIATSU);
  assert.equal(shiatsu[0], '10:30');
  assert.ok(!shiatsu.includes('10:15') && !shiatsu.includes('10:45'));
  assert.equal(shiatsu[1], '13:30'); // tras el de las 12:00
  for (const camilla of [CAMILLA_60, CAMILLA_90]) {
    const libres = horas(citas, camilla);
    assert.equal(libres[0], '14:00');
  }
});

test('ejemplo F: cabe el masaje pero no la limpieza antes de la cita siguiente', () => {
  const citas = [cita('09:00', SHIATSU), cita('12:30', CAMILLA_60)];
  const libres = horas(citas, CAMILLA_60);
  // 11:00–12:00 no pisa nada, pero una camilla necesita 60 min de limpieza antes de otra camilla.
  assert.ok(!libres.includes('11:00'));
  assert.equal(libres[0], '14:30');
});

test('ejemplo G: antes de una camilla a las 12:00 la última camilla empieza a las 10:00', () => {
  const citas = [cita('12:00', CAMILLA_60)];
  for (const camilla of [CAMILLA_60, CAMILLA_90]) {
    const antes = horas(citas, camilla).filter((h) => h < '12:00');
    assert.equal(antes.at(-1), '10:00');
    assert.ok(!antes.includes('10:15'));
    assert.equal(antes[0], '09:00');
  }
  // Un shiatsu antes de una camilla necesita 120 min: también hasta las 10:00.
  assert.equal(horas(citas, SHIATSU).filter((h) => h < '12:00').at(-1), '10:00');
});

test('con varias reservas se miran todos los huecos: antes, entre y después', () => {
  const citas = [cita('11:00', SHIATSU), cita('14:00', CAMILLA_60), cita('17:00', SHIATSU)];
  const libres = horas(citas, SHIATSU);
  // Antes de las 11:00: como mucho a las 9:30 (9:30 + 90 = 11:00).
  assert.deepEqual(libres.filter((h) => h < '11:00'), ['09:00', '09:15', '09:30']);
  // Entre el shiatsu de las 11:00 y la camilla de las 14:00: desde 12:30 (11:00 + 90); 12:30 + 120 > 14:00.
  assert.deepEqual(libres.filter((h) => h > '11:00' && h < '14:00'), []);
  // Entre la camilla de las 14:00 y el shiatsu de las 17:00: 15:30 (14:00 + 90) y 15:30 + 90 = 17:00.
  assert.deepEqual(libres.filter((h) => h > '14:00' && h < '17:00'), ['15:30']);
  // Después del de las 17:00: 18:30 ya no cabe antes del cierre.
  assert.deepEqual(libres.filter((h) => h > '17:00'), []);
});

test('se puede reservar justo en el mínimo, y no un cuarto de hora antes', () => {
  const citas = [cita('09:00', SHIATSU)];
  assert.equal(conflicto(REGLAS, citas, cita('10:30', SHIATSU)), null);
  const pronto = conflicto(REGLAS, citas, cita('10:15', SHIATSU));
  assert.equal(pronto.motivo, 'anterior');
  assert.equal(pronto.limite, min('10:30'));
  const pegada = conflicto(REGLAS, [cita('12:00', CAMILLA_60)], cita('10:15', CAMILLA_60));
  assert.equal(pegada.motivo, 'siguiente');
  assert.equal(pegada.limite, min('10:00'));
  assert.equal(conflicto(REGLAS, citas, cita('09:30', CAMILLA_60)).motivo, 'solape');
  assert.equal(conflicto(REGLAS, citas, cita('09:00', SHIATSU)).motivo, 'solape');
});

test('no ofrece horas fuera de la jornada ni masajes que acaben después del cierre', () => {
  const corta = [{ inicio: 540, fin: 600, ultima: true }];
  assert.deepEqual(horasDisponibles({ jornadas: corta, citas: [], tipo: 'camilla|90', duracion: 90, reglas: REGLAS }), []);
  assert.deepEqual(horasDisponibles({ jornadas: corta, citas: [], tipo: 'camilla|60', duracion: 60, reglas: REGLAS }).map((h) => h.inicio), ['09:00']);
});

test('con la jornada partida no se ofrecen horas en el descanso ni masajes que lo pisen', () => {
  const partida = [{ inicio: 540, fin: 810 }, { inicio: 990, fin: 1140, ultima: true }]; // 9:00–13:30 y 16:30–19:00
  const libres = horasDisponibles({ jornadas: partida, citas: [], tipo: 'camilla|60', duracion: 60, reglas: REGLAS }).map((h) => h.inicio);
  assert.equal(libres.filter((h) => h < '16:30').at(-1), '12:30');
  assert.equal(libres.find((h) => h > '12:30'), '16:30');
  assert.equal(libres.at(-1), '18:00');
});

test('la ventana de un turno filtra por hora de inicio, aunque el masaje acabe en el siguiente', () => {
  const jornadas = [{ inicio: 540, fin: 1140, ultima: true, ventana: { inicio: 810, fin: 990 } }];
  const libres = horasDisponibles({ jornadas, citas: [], tipo: 'shiatsu|75', duracion: 75, reglas: REGLAS }).map((h) => h.inicio);
  assert.equal(libres[0], '13:30');
  assert.equal(libres.at(-1), '16:15');
});

test('la limpieza de cierre obliga a acabar antes de la hora de cierre', () => {
  const reglas = { ...REGLAS, cierre: 30 };
  const libres = horasDisponibles({ jornadas: DIA, citas: [], tipo: 'shiatsu|75', duracion: 75, reglas }).map((h) => h.inicio);
  assert.equal(libres.at(-1), '17:15'); // 17:15 + 75 + 30 = 19:00
  // Solo cuenta en el último tramo del día: antes de un descanso no hace falta.
  const partida = [{ inicio: 540, fin: 810 }, { inicio: 990, fin: 1140, ultima: true }];
  const dePartida = horasDisponibles({ jornadas: partida, citas: [], tipo: 'shiatsu|75', duracion: 75, reglas }).map((h) => h.inicio);
  assert.equal(dePartida.filter((h) => h < '14:00').at(-1), '12:15');
  assert.equal(dePartida.at(-1), '17:15');
});

test('el intervalo entre horas es configurable', () => {
  const cadaMedia = horasDisponibles({ jornadas: DIA, citas: [], tipo: 'shiatsu|75', duracion: 75, reglas: { ...REGLAS, intervalo: 30 } });
  assert.deepEqual(cadaMedia.slice(0, 3).map((h) => h.inicio), ['09:00', '09:30', '10:00']);
  assert.equal(cadaMedia.length, 18);
});

test('no ofrece horas anteriores al primer inicio permitido (pasado y antelación)', () => {
  assert.equal(horas([], SHIATSU, { desde: min('11:00') })[0], '11:00');
  assert.equal(horas([], SHIATSU, { desde: min('11:05') })[0], '11:15');
  assert.deepEqual(horas([], SHIATSU, { desde: 24 * 60 }), []);
});

test('un tratamiento sin regla propia usa la limpieza por defecto', () => {
  const reflexologia = { servicio: 'extra-7', duracion: 45 };
  // Tras un shiatsu (75) + 30 por defecto = 10:45.
  assert.equal(primeraTras(SHIATSU, reflexologia), '10:45');
  // Tras la reflexología (45) + 30 por defecto = 10:15.
  assert.equal(primeraTras(reflexologia, SHIATSU), '10:15');
  // Si se le pone regla, manda la regla.
  const reglas = { ...REGLAS, matriz: { ...MATRIZ_LIMPIEZA, 'extra-7|45': { 'shiatsu|75': 0 } } };
  const libres = horasDisponibles({ jornadas: DIA, citas: [cita('09:00', reflexologia)], tipo: 'shiatsu|75', duracion: 75, reglas });
  assert.equal(libres[0].inicio, '09:45');
});

test('las citas antiguas conservan su duración aunque no coincida con el catálogo', () => {
  const antigua = { id: 99, inicio: min('09:00'), duracion: 45, tipo: 'camilla|45' };
  // 45 min de masaje + 30 de limpieza por defecto.
  assert.equal(horas([antigua], SHIATSU)[0], '10:15');
});

test('los periodos de limpieza se calculan según la pareja de masajes consecutivos', () => {
  const citas = [cita('09:00', SHIATSU), cita('10:30', SHIATSU), cita('14:00', CAMILLA_60)];
  assert.deepEqual(periodosDeLimpieza(REGLAS, citas).map(({ inicio, fin }) => [inicio, fin]), [
    [min('10:15'), min('10:30')], // shiatsu → shiatsu: 15
    [min('11:45'), min('12:30')], // shiatsu → camilla: 45
  ]);
  // Tras la última cita solo hay limpieza si se ha configurado la de cierre.
  const conCierre = periodosDeLimpieza({ ...REGLAS, cierre: 20 }, citas);
  assert.deepEqual([conCierre.at(-1).inicio, conCierre.at(-1).fin, conCierre.at(-1).cierre], [min('15:00'), min('15:20'), true]);
  // Al cancelar la del medio, la limpieza se recalcula con la nueva pareja: no queda nada obsoleto.
  const sinMedio = [citas[0], citas[2]];
  assert.deepEqual(periodosDeLimpieza(REGLAS, sinMedio).map(({ inicio, fin }) => [inicio, fin]), [[min('10:15'), min('11:00')]]);
});

test('detecta las parejas de citas que ya no respetan la separación', () => {
  const citas = [cita('09:00', SHIATSU), cita('10:30', SHIATSU), cita('12:30', CAMILLA_60)];
  assert.deepEqual(incompatibilidades(REGLAS, citas), []);
  // Si la limpieza entre shiatsus sube a 30, la segunda llega 15 minutos pronto.
  const estrictas = { ...REGLAS, matriz: { ...MATRIZ_LIMPIEZA, 'shiatsu|75': { ...MATRIZ_LIMPIEZA['shiatsu|75'], 'shiatsu|75': 30 } } };
  const fallos = incompatibilidades(estrictas, citas);
  assert.equal(fallos.length, 1);
  assert.equal(fallos[0].anterior.inicio, min('09:00'));
  assert.equal(fallos[0].siguiente.inicio, min('10:30'));
  assert.equal(fallos[0].faltan, 15);
});

test('el cambio de hora de verano e invierno no desplaza las horas del salón', () => {
  // Domingo 28-03-2027: a las 2:00 pasan a ser las 3:00 (UTC+1 → UTC+2).
  assert.deepEqual(ahoraEnSalon(new Date('2027-03-28T00:30:00Z')), { fecha: '2027-03-28', minutos: 90 });
  assert.deepEqual(ahoraEnSalon(new Date('2027-03-28T01:30:00Z')), { fecha: '2027-03-28', minutos: 210 });
  assert.deepEqual(ahoraEnSalon(new Date('2027-03-29T07:00:00Z')), { fecha: '2027-03-29', minutos: 540 });
  // Domingo 31-10-2027: a las 3:00 vuelven a ser las 2:00 (UTC+2 → UTC+1).
  assert.deepEqual(ahoraEnSalon(new Date('2027-10-31T00:30:00Z')), { fecha: '2027-10-31', minutos: 150 });
  assert.deepEqual(ahoraEnSalon(new Date('2027-10-31T01:30:00Z')), { fecha: '2027-10-31', minutos: 150 });
  assert.deepEqual(ahoraEnSalon(new Date('2027-11-01T08:00:00Z')), { fecha: '2027-11-01', minutos: 540 });
  // Las horas del día se calculan en hora local: el lunes siguiente al cambio siguen siendo las mismas.
  assert.equal(horas([], SHIATSU)[0], '09:00');
});

test('con citas antiguas que se pisan manda la que más aprieta, no la más cercana', () => {
  // Una cita larga (9:00, 120 min) contiene a otra corta (9:30, 30 min): datos anteriores al motor.
  const larga = { id: 901, inicio: min('09:00'), duracion: 120, tipo: 'extra-1|120' };
  const corta = { id: 902, inicio: min('09:30'), duracion: 30, tipo: 'extra-2|30' };
  const nuevo = { inicio: min('11:00'), duracion: 75, tipo: 'shiatsu|75' };
  // Tras la larga hacen falta 30 minutos (limpieza por defecto): no antes de las 11:30.
  const choque = conflicto(REGLAS, [larga, corta], nuevo);
  assert.deepEqual([choque.motivo, choque.con.id, choque.limite], ['anterior', 901, min('11:30')]);
  assert.equal(conflicto(REGLAS, [larga, corta], { ...nuevo, inicio: min('11:30') }), null);
});

test('las horas van con el reloj: en punto y a y media aunque se abra a y cuarto', () => {
  const reglas = { ...REGLAS, intervalo: 30 };
  const abreTarde = [{ inicio: min('09:15'), fin: min('12:00'), ultima: true }];
  const libres = horasDisponibles({ jornadas: abreTarde, citas: [], tipo: 'camilla|60', duracion: 60, reglas });
  assert.deepEqual(libres.map((h) => h.inicio), ['09:30', '10:00', '10:30', '11:00']);
  // Las nueve combinaciones siguen dando 90 o 120 minutos de inicio a inicio.
  const tras = (existente, pedido) => horasDisponibles({
    jornadas: DIA, citas: [cita('09:00', existente)], tipo: claveTipo(pedido.servicio, pedido.duracion), duracion: pedido.duracion, reglas,
  })[0].inicio;
  assert.deepEqual([tras(SHIATSU, SHIATSU), tras(SHIATSU, CAMILLA_60), tras(SHIATSU, CAMILLA_90)], ['10:30', '11:00', '11:00']);
  assert.deepEqual([tras(CAMILLA_60, SHIATSU), tras(CAMILLA_60, CAMILLA_60), tras(CAMILLA_60, CAMILLA_90)], ['10:30', '11:00', '11:00']);
  assert.deepEqual([tras(CAMILLA_90, SHIATSU), tras(CAMILLA_90, CAMILLA_60), tras(CAMILLA_90, CAMILLA_90)], ['11:00', '11:00', '11:00']);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ahoraEnSalon,
  diaSemanaISO,
  esFechaValida,
  jornadaContinua,
  tramosLibres,
  sumarDias,
} from '../src/slots.js';
import {
  normalizarTelefono, validarCita, validarLimpieza, validarLlamada, validarVale, ErrorValidacion,
} from '../src/validacion.js';
import { reglaDeCaducidad } from '../src/vales.js';
import { PRODUCTOS } from '../src/config.js';

const cita = (hora, duracion) => {
  const [h, m] = hora.split(':').map(Number);
  return { inicio: h * 60 + m, fin: h * 60 + m + duracion };
};

test('calcula los tramos libres aunque haya citas solapadas o fuera del turno', () => {
  const ocupadas = [cita('08:30', 60), cita('10:00', 90), cita('10:30', 60), cita('17:00', 60)];
  assert.deepEqual(tramosLibres(540, 810, ocupadas), [{ inicio: 570, fin: 600 }, { inicio: 690, fin: 810 }]);
});

test('une en una jornada los turnos que van seguidos', () => {
  const seguidos = [
    { turno: 'tarde', inicio: 990, fin: 1140 },
    { turno: 'manana', inicio: 540, fin: 810 },
    { turno: 'mediodia', inicio: 810, fin: 990 },
  ];
  assert.deepEqual(jornadaContinua(seguidos, 'mediodia'), { inicio: 540, fin: 1140 });
  const partidos = seguidos.filter((t) => t.turno !== 'mediodia');
  assert.deepEqual(jornadaContinua(partidos, 'manana'), { inicio: 540, fin: 810 });
  assert.deepEqual(jornadaContinua(partidos, 'tarde'), { inicio: 990, fin: 1140 });
  assert.equal(jornadaContinua(partidos, 'mediodia'), null);
});

test('calcula el día de la semana ISO', () => {
  assert.equal(diaSemanaISO('2026-11-23'), 1);
  assert.equal(diaSemanaISO('2026-11-28'), 6);
  assert.equal(diaSemanaISO('2026-11-29'), 7);
});

test('rechaza fechas imposibles', () => {
  assert.equal(esFechaValida('2026-02-30'), false);
  assert.equal(esFechaValida('23/11/2026'), false);
  assert.equal(esFechaValida('2026-11-23'), true);
});

test('suma días cruzando de mes', () => {
  assert.equal(sumarDias('2026-11-30', 1), '2026-12-01');
});

test('convierte el instante a la hora de Madrid', () => {
  assert.deepEqual(ahoraEnSalon(new Date('2026-11-23T08:00:00Z')), { fecha: '2026-11-23', minutos: 540 });
  assert.deepEqual(ahoraEnSalon(new Date('2026-07-01T22:30:00Z')), { fecha: '2026-07-02', minutos: 30 });
});

test('normaliza teléfonos españoles e internacionales', () => {
  assert.equal(normalizarTelefono('612 345 678'), '+34612345678');
  assert.equal(normalizarTelefono('0034 612-345-678'), '+34612345678');
  assert.equal(normalizarTelefono('+33 6 12 34 56 78'), '+33612345678');
  assert.equal(normalizarTelefono('12345'), null);
});

test('la cita exige nombre y teléfono; el correo es opcional y no basta', () => {
  const base = { fecha: '2026-11-24', servicio: 'shiatsu', duracion: 75, hora: '09:00', nombre: 'Ana' };
  const campoDe = (cuerpo) => {
    try { validarCita(cuerpo); } catch (err) { assert.ok(err instanceof ErrorValidacion); return err.campo; }
    return null;
  };
  assert.equal(campoDe(base), 'telefono');
  assert.equal(campoDe({ ...base, email: 'ana@ejemplo.es' }), 'telefono');
  assert.equal(campoDe({ ...base, telefono: '12345' }), 'telefono');
  assert.equal(campoDe({ ...base, nombre: '', telefono: '612345678' }), 'nombre');
  assert.equal(campoDe({ ...base, telefono: '612345678', email: 'no-es-correo' }), 'email');
  assert.equal(campoDe({ ...base, telefono: '612345678', canal: 'paloma' }), 'canal');

  const soloMovil = validarCita({ ...base, telefono: '612 345 678' });
  assert.equal(soloMovil.telefono, '+34612345678');
  assert.equal(soloMovil.canal, 'whatsapp');
  assert.equal(soloMovil.email, null);
  // Sin franja: el turno ya no se pide (lo deduce el servidor de la hora).
  assert.equal(soloMovil.turno, null);
  assert.equal(soloMovil.comentario, '');
  const conCorreo = validarCita({ ...base, telefono: '612345678', email: ' Ana@Ejemplo.es ' });
  assert.equal(conCorreo.email, 'ana@ejemplo.es');
  assert.equal(validarCita({ ...base, telefono: '612345678', turno: 'manana' }).turno, 'manana');
  assert.equal(campoDe({ ...base, telefono: '612345678', turno: 'noche' }), 'turno');
});

test('el comentario de la cita admite hasta 500 caracteres y conserva los saltos de línea', () => {
  const base = { fecha: '2026-11-24', servicio: 'shiatsu', duracion: 75, hora: '09:00', nombre: 'Ana', telefono: '612345678' };
  assert.equal(validarCita({ ...base, comentario: '  Lumbalgia.\r\nPrefiero presión suave.  ' }).comentario, 'Lumbalgia.\nPrefiero presión suave.');
  assert.equal(validarCita({ ...base, comentario: 'x'.repeat(500) }).comentario.length, 500);
  assert.throws(() => validarCita({ ...base, comentario: 'x'.repeat(501) }), (err) => err instanceof ErrorValidacion && err.campo === 'comentario');
  assert.equal(validarCita({ ...base, comentario: 42 }).comentario, '');
});

test('la petición de llamada exige nombre y teléfono y limita el comentario a 200', () => {
  assert.deepEqual(validarLlamada({ nombre: ' Eva  Ruiz ', telefono: '612 345 678', comentario: 'Por la tarde' }),
    { nombre: 'Eva Ruiz', telefono: '+34612345678', comentario: 'Por la tarde' });
  assert.throws(() => validarLlamada({ nombre: 'Eva', email: 'eva@ejemplo.es' }), (err) => err.campo === 'telefono');
  assert.throws(() => validarLlamada({ telefono: '612345678' }), (err) => err.campo === 'nombre');
  assert.throws(() => validarLlamada({ nombre: 'Eva', telefono: '612345678', comentario: 'x'.repeat(201) }), (err) => err.campo === 'comentario');
});

test('el vale se puede pedir con correo o con teléfono, pero no sin ninguno', () => {
  const base = { producto: 'shiatsu-75', nombre: 'Ana Compradora', para: 'Lucía' };
  assert.throws(() => validarVale(base), (err) => err instanceof ErrorValidacion && err.campo === 'email');
  const conMovil = validarVale({ ...base, telefono: '612345678' });
  assert.equal(conMovil.telefono, '+34612345678');
  assert.equal(conMovil.email, '');
  const conCorreo = validarVale({ ...base, email: 'ana@ejemplo.es' });
  assert.equal(conCorreo.email, 'ana@ejemplo.es');
  assert.equal(conCorreo.telefono, null);
});

test('cada vale caduca según su producto', () => {
  assert.equal(reglaDeCaducidad('shiatsu-bono-3'), 'primera_sesion');
  assert.equal(reglaDeCaducidad('shiatsu-bono-5'), 'primera_sesion');
  assert.equal(reglaDeCaducidad('camilla-bono-3'), 'tres_meses');
  assert.equal(reglaDeCaducidad('camilla-bono-5'), 'tres_meses');
  for (const suelta of ['shiatsu-75', 'camilla-60', 'camilla-90']) assert.equal(reglaDeCaducidad(suelta), 'seis_meses');
});

test('los cuatro bonos llevan su nota de caducidad', () => {
  const nota = Object.fromEntries(PRODUCTOS.filter((p) => p.tipo === 'bono').map((p) => [p.id, p.nota]));
  assert.deepEqual(nota, {
    'shiatsu-bono-3': 'Caduca a los 3 meses de la primera sesión',
    'shiatsu-bono-5': 'Caduca a los 3 meses de la primera sesión',
    'camilla-bono-3': 'Caduca a los 3 meses',
    'camilla-bono-5': 'Caduca a los 3 meses',
  });
  assert.ok(PRODUCTOS.filter((p) => p.tipo === 'sesion').every((p) => p.nota === ''));
});

test('el shiatsu solo admite 75 minutos y la camilla 60 o 90', () => {
  const base = { fecha: '2026-11-24', hora: '09:00', nombre: 'Ana', telefono: '612345678' };
  assert.throws(() => validarCita({ ...base, servicio: 'shiatsu', duracion: 60 }), ErrorValidacion);
  assert.throws(() => validarCita({ ...base, servicio: 'shiatsu', duracion: 90 }), ErrorValidacion);
  assert.equal(validarCita({ ...base, servicio: 'shiatsu', duracion: 75 }).duracion, 75);
  assert.throws(() => validarCita({ ...base, servicio: 'camilla', duracion: 45 }), ErrorValidacion);
  assert.throws(() => validarCita({ ...base, servicio: 'tailandes', duracion: 90 }), ErrorValidacion);
  assert.equal(validarCita({ ...base, servicio: 'camilla', duracion: '60' }).duracion, 60);
  assert.equal(validarCita({ ...base, servicio: 'camilla', duracion: 90 }).duracion, 90);
});

test('los tiempos de limpieza admiten enteros de 0 a 240 y solo los intervalos previstos', () => {
  const base = { matriz: { 'shiatsu|75': { 'camilla|60': '45', 'extra-3|40': 0 } }, cierre: 0, defecto: 30, intervalo: '15' };
  assert.deepEqual(validarLimpieza(base), {
    matriz: { 'shiatsu|75': { 'camilla|60': 45, 'extra-3|40': 0 } }, cierre: 0, defecto: 30, intervalo: 15,
  });
  const campoDe = (cuerpo) => {
    try { validarLimpieza(cuerpo); } catch (err) { assert.ok(err instanceof ErrorValidacion); return err.campo; }
    return null;
  };
  for (const malo of [-1, 241, 12.5, 'mucho', null, '']) {
    assert.equal(campoDe({ ...base, matriz: { 'shiatsu|75': { 'camilla|60': malo } } }), 'matriz', `valor ${malo}`);
  }
  assert.equal(campoDe({ ...base, matriz: {} }), 'matriz');
  assert.equal(campoDe({ ...base, matriz: [] }), 'matriz');
  assert.equal(campoDe({ ...base, matriz: { 'DROP TABLE': { 'camilla|60': 5 } } }), 'matriz');
  assert.equal(campoDe({ ...base, matriz: { 'shiatsu|75': { '__proto__x': 5 } } }), 'matriz');
  assert.equal(campoDe({ ...base, intervalo: 7 }), 'intervalo');
  assert.equal(campoDe({ ...base, cierre: 121 }), 'cierre');
  assert.equal(campoDe({ ...base, defecto: -5 }), 'defecto');
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ahoraEnSalon,
  diaSemanaISO,
  esFechaValida,
  huecosLibres,
  jornadaContinua,
  tramosLibres,
  sumarDias,
} from '../src/slots.js';
import {
  normalizarTelefono, validarAjustes, validarCita, validarLlamada, validarVale, ErrorValidacion,
} from '../src/validacion.js';
import { reglaDeCaducidad } from '../src/vales.js';
import { PRODUCTOS } from '../src/config.js';

const MANANA = { inicio: '09:00', fin: '13:30' };
const TARDE = { inicio: '16:30', fin: '19:30' };
const libre = {
  ocupadas: [],
  fecha: '2026-11-24',
  ahora: { fecha: '2026-11-23', minutos: 540 },
  antelacionMin: 120,
};
const cita = (hora, duracion) => {
  const [h, m] = hora.split(':').map(Number);
  return { inicio: h * 60 + m, fin: h * 60 + m + duracion };
};

test('con el turno vacío ofrece huecos encadenados según la duración', () => {
  assert.deepEqual(huecosLibres({ ...libre, ...MANANA, duracion: 90 }), ['09:00', '10:30', '12:00']);
  assert.deepEqual(huecosLibres({ ...libre, ...TARDE, duracion: 90 }), ['16:30', '18:00']);
  assert.deepEqual(huecosLibres({ ...libre, ...MANANA, duracion: 60 }), ['09:00', '10:00', '11:00', '12:00']);
  assert.deepEqual(huecosLibres({ ...libre, ...TARDE, duracion: 60 }), ['16:30', '17:30', '18:30']);
});

test('no ofrece huecos que terminen después del cierre', () => {
  assert.deepEqual(huecosLibres({ ...libre, inicio: '09:00', fin: '10:00', duracion: 90 }), []);
});

test('tras una cita de 60 minutos los siguientes huecos empiezan donde acaba', () => {
  const ocupadas = [cita('09:00', 60)];
  assert.deepEqual(huecosLibres({ ...libre, ...MANANA, ocupadas, duracion: 90 }), ['10:00', '11:30']);
  assert.deepEqual(huecosLibres({ ...libre, ...MANANA, ocupadas, duracion: 60 }), ['10:00', '11:00', '12:00']);
});

test('un tramo libre corto solo admite el masaje que cabe', () => {
  const ocupadas = [cita('10:00', 90)];
  assert.deepEqual(huecosLibres({ ...libre, ...MANANA, ocupadas, duracion: 90 }), ['11:30']);
  assert.deepEqual(huecosLibres({ ...libre, ...MANANA, ocupadas, duracion: 60 }), ['09:00', '11:30', '12:30']);
});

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

test('con ventana solo ofrece los huecos que empiezan dentro del turno', () => {
  const jornada = { ...libre, inicio: 540, fin: 1140, duracion: 75 };
  assert.deepEqual(huecosLibres({ ...jornada, ventana: { inicio: 540, fin: 810 } }), ['09:00', '10:15', '11:30', '12:45']);
  assert.deepEqual(huecosLibres({ ...jornada, ventana: { inicio: 810, fin: 990 } }), ['14:00', '15:15']);
  assert.deepEqual(huecosLibres({ ...jornada, ventana: { inicio: 990, fin: 1140 } }), ['16:30', '17:45']);
});

test('con limpieza de sala los huecos se encadenan dejando 30 minutos entre masajes', () => {
  const jornada = { ...libre, inicio: 540, fin: 1140, limpieza: 30 };
  assert.deepEqual(huecosLibres({ ...jornada, duracion: 75 }), ['09:00', '10:45', '12:30', '14:15', '16:00', '17:45']);
  assert.deepEqual(huecosLibres({ ...jornada, duracion: 60 }), ['09:00', '10:30', '12:00', '13:30', '15:00', '16:30', '18:00']);
  assert.deepEqual(huecosLibres({ ...jornada, duracion: 90 }), ['09:00', '11:00', '13:00', '15:00', '17:00']);
  // Sin limpieza (valor por defecto) los masajes van pegados.
  assert.deepEqual(huecosLibres({ ...libre, inicio: 540, fin: 1140, duracion: 90 }).slice(0, 3), ['09:00', '10:30', '12:00']);
});

test('tras una cita de 90 minutos a las 9:00 el siguiente hueco es a las 11:00', () => {
  const ocupadas = [cita('09:00', 90)];
  assert.deepEqual(huecosLibres({ ...libre, ...MANANA, ocupadas, duracion: 90, limpieza: 30 }), ['11:00']);
  assert.deepEqual(huecosLibres({ ...libre, ...MANANA, ocupadas, duracion: 60, limpieza: 30 }), ['11:00', '12:30']);
  assert.equal(huecosLibres({ ...libre, inicio: 540, fin: 1140, ocupadas, duracion: 75, limpieza: 30 })[0], '11:00');
});

test('antes de una cita a las 10:30 solo cabe un masaje de 60 minutos a las 9:00', () => {
  const ocupadas = [cita('10:30', 60)];
  const manana = { ...libre, ...MANANA, ocupadas, limpieza: 30 };
  // 9:00 + 60 de masaje + 30 de limpieza = 10:30 justo; con 75 o 90 se pisaría la cita.
  assert.deepEqual(huecosLibres({ ...manana, duracion: 60 }), ['09:00', '12:00']);
  assert.deepEqual(huecosLibres({ ...manana, duracion: 75 }), ['12:00']);
  assert.deepEqual(huecosLibres({ ...manana, duracion: 90 }), ['12:00']);
});

test('el último masaje puede terminar justo al cierre: la limpieza final no cuenta', () => {
  const corta = { ...libre, inicio: '09:00', limpieza: 30, duracion: 90 };
  assert.deepEqual(huecosLibres({ ...corta, fin: '10:30' }), ['09:00']);
  assert.deepEqual(huecosLibres({ ...corta, fin: '10:15' }), []);
  // Dos masajes seguidos sí necesitan la limpieza entre ambos: 90 + 30 + 90 = 3 h 30.
  assert.deepEqual(huecosLibres({ ...corta, fin: '12:30' }), ['09:00', '11:00']);
  assert.deepEqual(huecosLibres({ ...corta, fin: '12:15' }), ['09:00']);
});

test('la limpieza también se respeta al filtrar por la ventana de un turno', () => {
  const jornada = { ...libre, inicio: 540, fin: 1140, duracion: 75, limpieza: 30 };
  assert.deepEqual(huecosLibres({ ...jornada, ventana: { inicio: 540, fin: 810 } }), ['09:00', '10:45', '12:30']);
  assert.deepEqual(huecosLibres({ ...jornada, ventana: { inicio: 810, fin: 990 } }), ['14:15', '16:00']);
  assert.deepEqual(huecosLibres({ ...jornada, ventana: { inicio: 990, fin: 1140 } }), ['17:45']);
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

test('respeta la antelación mínima el mismo día', () => {
  // Hoy a las 09:00 con dos horas de antelación solo queda el de las 12:00.
  assert.deepEqual(huecosLibres({ ...libre, ...MANANA, duracion: 90, fecha: '2026-11-23' }), ['12:00']);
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

test('la limpieza de sala se ajusta entre 0 y 120 minutos', () => {
  assert.deepEqual(validarAjustes({ limpieza_min: 0 }), { limpieza_min: '0' });
  assert.deepEqual(validarAjustes({ limpieza_min: '120' }), { limpieza_min: '120' });
  for (const malo of [-1, 121, 12.5, 'mucho']) {
    assert.throws(() => validarAjustes({ limpieza_min: malo }), (err) => err instanceof ErrorValidacion && err.campo === 'limpieza_min');
  }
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

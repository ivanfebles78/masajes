// Constantes y valores por defecto de la aplicación.

export const ZONA_HORARIA = 'Europe/Madrid';
export const TURNOS = Object.freeze(['manana', 'mediodia', 'tarde']);
export const CANALES = ['whatsapp', 'sms'];
export const USUARIO_ADMIN = 'admin';

// Tipos de masaje y duraciones (en minutos) que admite cada uno.
export const SERVICIOS = Object.freeze([
  Object.freeze({ id: 'shiatsu', nombre: 'Shiatsu Zen', duraciones: Object.freeze([75]) }),
  Object.freeze({ id: 'camilla', nombre: 'Masaje en camilla', duraciones: Object.freeze([60, 90]) }),
]);

export function buscarServicio(id) {
  return SERVICIOS.find((s) => s.id === id) ?? null;
}

// Catálogo de la tienda. Precios en céntimos de euro, tomados del programa de
// PausatZen. Las sesiones sueltas llevan `duracion` para enlazarlas con la reserva.
const producto = (datos) => Object.freeze({ nota: '', duracion: null, ...datos });
export const PRODUCTOS = Object.freeze([
  producto({ id: 'shiatsu-75', servicio: 'shiatsu', tipo: 'sesion', duracion: 75,
    nombre: 'Shiatsu Zen · sesión de 75 min', precio_cent: 5500 }),
  producto({ id: 'shiatsu-bono-3', servicio: 'shiatsu', tipo: 'bono',
    nombre: 'Shiatsu Zen · bono de 3 sesiones', precio_cent: 15000,
    nota: 'Caduca a los 3 meses de la primera sesión' }),
  producto({ id: 'shiatsu-bono-5', servicio: 'shiatsu', tipo: 'bono',
    nombre: 'Shiatsu Zen · bono de 5 sesiones', precio_cent: 25000,
    nota: 'Caduca a los 3 meses de la primera sesión' }),
  producto({ id: 'camilla-60', servicio: 'camilla', tipo: 'sesion', duracion: 60,
    nombre: 'Masaje en camilla · sesión de 60 min', precio_cent: 6000 }),
  producto({ id: 'camilla-90', servicio: 'camilla', tipo: 'sesion', duracion: 90,
    nombre: 'Masaje en camilla · sesión de 90 min', precio_cent: 8000 }),
  producto({ id: 'camilla-bono-3', servicio: 'camilla', tipo: 'bono',
    nombre: 'Masaje en camilla · bono de 3 sesiones de 60 min', precio_cent: 15500,
    nota: 'Caduca a los 3 meses' }),
  producto({ id: 'camilla-bono-5', servicio: 'camilla', tipo: 'bono',
    nombre: 'Masaje en camilla · bono de 5 sesiones de 60 min', precio_cent: 27000,
    nota: 'Caduca a los 3 meses' }),
]);

export function buscarProducto(id) {
  return PRODUCTOS.find((p) => p.id === id) ?? null;
}

// Limpieza y preparación de la sala entre dos masajes seguidos, en minutos:
// MATRIZ_LIMPIEZA[masaje anterior][masaje siguiente]. Las claves son
// «servicio|duración». Son los valores de partida; el administrador los cambia
// en el panel (Ajustes › Tiempos de limpieza y preparación).
export const MATRIZ_LIMPIEZA = Object.freeze({
  'shiatsu|75': Object.freeze({ 'shiatsu|75': 15, 'camilla|60': 45, 'camilla|90': 45 }),
  'camilla|60': Object.freeze({ 'shiatsu|75': 30, 'camilla|60': 60, 'camilla|90': 60 }),
  'camilla|90': Object.freeze({ 'shiatsu|75': 30, 'camilla|60': 30, 'camilla|90': 30 }),
});
// Cada cuántos minutos se ofrece una hora de inicio.
export const INTERVALOS_VALIDOS = Object.freeze([5, 10, 15, 20, 30, 60]);

export const AJUSTES_POR_DEFECTO = Object.freeze({
  nombre_salon: 'PausatZen',
  direccion: 'Plaza Santiago 18, 2º piso · 31200 Estella - Lizarra',
  mapa_enlace: 'https://maps.app.goo.gl/6KuSZHsFfMLJRfCq8',
  instagram_enlace: 'https://www.instagram.com/shiatsuzen_eider',
  telefono_salon: '+34 680 72 96 31',
  email_contacto: 'eiderlv@gmail.com',
  antelacion_horas: '2',
  max_dias: '120', // unos cuatro meses
  // Limpieza para las parejas de masajes sin regla propia en la matriz
  // (tratamientos añadidos desde el panel).
  limpieza_min: '30',
  limpieza_matriz: JSON.stringify(MATRIZ_LIMPIEZA),
  limpieza_cierre_min: '0', // tras el último masaje del día
  intervalo_min: '30', // horas solo en punto y a y media
});

// Valores sembrados por versiones anteriores que se actualizan solos al arrancar
// (solo si el administrador no los ha cambiado ya por otros).
export const AJUSTES_RENOMBRADOS = Object.freeze([
  { clave: 'nombre_salon', antes: ['Shiatsu Pamplona', 'Pausatzen'], ahora: 'PausatZen' },
  { clave: 'direccion', antes: ['Pamplona · Iruña', 'Estella · Lizarra'], ahora: 'Plaza Santiago 18, 2º piso · 31200 Estella - Lizarra' },
  { clave: 'telefono_salon', antes: [''], ahora: '+34 680 72 96 31' },
]);

// Cada día tiene un solo tramo, de la apertura al cierre. Se guarda en la fila
// «manana» de la tabla `horario`; las filas «mediodia» y «tarde» quedan de
// cuando el día se partía en tres turnos y ya no se usan (inactivas).
export const TRAMO_DEL_DIA = 'manana';
// Cierre de cada día laborable: de lunes a jueves a las 19:30 y los viernes a las 19:00.
export const CIERRE_LABORABLE = Object.freeze({ 1: '19:30', 2: '19:30', 3: '19:30', 4: '19:30', 5: '19:00' });
const TRAMOS = Object.freeze({
  manana: { inicio: '09:00', fin: '13:30' },
  mediodia: { inicio: '13:30', fin: '16:30' },
  tarde: { inicio: '16:30', fin: '19:00' },
});

// Por defecto: de lunes a jueves de 9:00 a 19:30; viernes hasta las 19:00; sábados de 9:00 a 13:30; domingos cerrado.
function filaPorDefecto(dia, turno) {
  if (turno !== TRAMO_DEL_DIA) return { ...TRAMOS[turno], activo: false };
  if (dia <= 5) return { inicio: '09:00', fin: CIERRE_LABORABLE[dia], activo: true };
  return { ...TRAMOS.manana, activo: dia === 6 };
}

// dia_semana: 1 = lunes … 7 = domingo (ISO).
export const HORARIO_POR_DEFECTO = Object.freeze(
  [1, 2, 3, 4, 5, 6, 7].flatMap((dia) => TURNOS.map((turno) => ({
    dia_semana: dia,
    turno,
    ...filaPorDefecto(dia, turno),
  }))),
);

export const LIMITES = Object.freeze({
  NOMBRE_MIN: 2,
  NOMBRE_MAX: 80,
  EMAIL_MAX: 120,
  CLAVE_MIN: 10,
  CLAVE_MAX: 100,
  MOTIVO_MAX: 120,
  SESION_MS: 8 * 60 * 60 * 1000,
  MINUTOS_DIA: 24 * 60,
  UNIDADES_MAX_POR_PRODUCTO: 10,
  REGALO_PARA_MAX: 80,
  REGALO_MENSAJE_MAX: 300,
  CITAS_ACTIVAS_POR_CONTACTO: 3,
});

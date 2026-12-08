// Vales regalo y bonos: se crean pendientes de pago, el administrador confirma
// el pago y a partir de ahí se pueden descargar y usar su código al reservar.
import { randomBytes, randomInt } from 'node:crypto';
import { leerProductos } from './catalogo.js';

const ALFABETO_CODIGO = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // sin 0/O ni 1/I
const LARGO_CODIGO = 6;
const BYTES_TOKEN = 24;
export const MESES_VALIDEZ = 6;
const DIAS_PENDIENTE = 30;
const MAX_PENDIENTES = 150;
const INTENTOS_CODIGO = 3;
const COD_DUPLICADO = '23505';
const DURACION_BONO = Object.freeze({ shiatsu: 75, camilla: 60 });

const CAMPOS = `v.id, v.codigo, v.token, v.producto_id, v.servicio, v.duracion_min, v.sesiones, v.precio_cent,
  v.para, v.mensaje, v.es_regalo, v.comprador_nombre, v.comprador_email, v.comprador_telefono, v.idioma, v.estado,
  to_char(v.creado_en AT TIME ZONE 'Europe/Madrid', 'YYYY-MM-DD HH24:MI') AS creado,
  to_char(v.valido_hasta, 'YYYY-MM-DD') AS valido_hasta,
  (SELECT count(*)::int FROM citas c WHERE c.vale_id = v.id AND c.estado = 'confirmada') AS usadas`;

export class ErrorVale extends Error {
  constructor(mensaje, status = 400) {
    super(mensaje);
    this.status = status;
    this.campo = 'vale';
  }
}

function nuevoCodigo() {
  let codigo = 'PZ-';
  for (let i = 0; i < LARGO_CODIGO; i += 1) codigo += ALFABETO_CODIGO[randomInt(ALFABETO_CODIGO.length)];
  return codigo;
}

/** Número de sesiones y duración que cubre un producto del catálogo. */
export function alcanceDeProducto(producto) {
  const bono = /-bono-(\d+)$/.exec(producto.id);
  return {
    sesiones: bono ? Number(bono[1]) : 1,
    duracion: producto.duracion ?? DURACION_BONO[producto.servicio],
  };
}

/** Los vales que nadie llegó a pagar se borran pasado un tiempo. */
async function limpiarPendientesViejos(db) {
  await db.query(
    `DELETE FROM vales WHERE estado = 'pendiente' AND creado_en < now() - make_interval(days => $1::int)`,
    [DIAS_PENDIENTE],
  );
}

export async function crearVale(db, datos) {
  await limpiarPendientesViejos(db);
  const pendientes = await db.query("SELECT count(*)::int AS total FROM vales WHERE estado = 'pendiente'");
  if (pendientes.rows[0].total >= MAX_PENDIENTES) {
    throw new ErrorVale('Ahora mismo no podemos crear más vales. Escríbenos y lo preparamos.', 429);
  }
  const producto = (await leerProductos(db)).find((p) => p.id === datos.producto);
  const { sesiones, duracion } = alcanceDeProducto(producto);
  const token = randomBytes(BYTES_TOKEN).toString('hex');
  // El código es aleatorio: si coincidiera con uno existente se prueba con otro.
  for (let intento = 1; ; intento += 1) {
    try {
      const { rows } = await db.query(
        `INSERT INTO vales (codigo, token, producto_id, servicio, duracion_min, sesiones, precio_cent, para, mensaje,
                            es_regalo, comprador_nombre, comprador_email, comprador_telefono, idioma)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14) RETURNING id`,
        [nuevoCodigo(), token, producto.id, producto.servicio, duracion, sesiones, producto.precio_cent, datos.para,
          datos.mensaje, datos.es_regalo, datos.nombre, datos.email, datos.telefono, datos.idioma],
      );
      return { id: rows[0].id, token };
    } catch (err) {
      if (err.code !== COD_DUPLICADO || intento >= INTENTOS_CODIGO) throw err;
    }
  }
}

export async function valePorToken(db, token) {
  const { rows } = await db.query(`SELECT ${CAMPOS} FROM vales v WHERE v.token = $1`, [token]);
  return rows[0] ?? null;
}

export async function listarVales(db) {
  // Los pendientes van primero: son los que esperan a que se confirme su pago.
  const { rows } = await db.query(
    `SELECT ${CAMPOS} FROM vales v ORDER BY (v.estado = 'pendiente') DESC, v.creado_en DESC, v.id DESC LIMIT 400`,
  );
  return rows;
}

/**
 * Confirma el pago: el vale pasa a poder descargarse y usarse, con validez de
 * MESES_VALIDEZ meses desde hoy. Devuelve el vale solo si esta llamada lo cambió.
 */
export async function marcarValePagado(db, id, hoy) {
  const { rows } = await db.query(
    `UPDATE vales SET estado = 'pagado', pagado_en = now(),
            valido_hasta = ($2::date + make_interval(months => $3::int))::date
     WHERE id = $1 AND estado = 'pendiente' RETURNING token`,
    [id, hoy, MESES_VALIDEZ],
  );
  return rows.length > 0 ? valePorToken(db, rows[0].token) : null;
}

export async function cancelarVale(db, id) {
  const { rows } = await db.query(
    "UPDATE vales SET estado = 'cancelado' WHERE id = $1 AND estado <> 'cancelado' RETURNING id",
    [id],
  );
  return rows.length > 0;
}

/**
 * Comprueba que un código de vale sirve para la cita que se va a crear y
 * devuelve su id. Debe llamarse dentro de la transacción que crea la cita.
 */
export async function valeParaCita(tx, codigo, cita) {
  // Dos pasos a propósito. Primero se bloquea la fila del vale; después se
  // cuentan sus usos en una consulta nueva, que ya ve las reservas confirmadas
  // por otra transacción mientras esperábamos el bloqueo. En una sola consulta,
  // dos reservas simultáneas en días distintos podrían gastar la misma sesión.
  const { rows } = await tx.query(
    `SELECT id, estado, servicio, duracion_min, sesiones, to_char(valido_hasta, 'YYYY-MM-DD') AS valido_hasta
     FROM vales WHERE codigo = $1 FOR UPDATE`,
    [codigo],
  );
  const vale = rows[0];
  // Un solo mensaje para inexistente, cancelado o sin pagar: no se da pistas de qué códigos existen.
  if (!vale || vale.estado !== 'pagado') {
    throw new ErrorVale('Ese código de vale no es válido o todavía no tiene el pago confirmado. Revísalo o déjalo en blanco.');
  }
  if (vale.servicio !== cita.servicio || vale.duracion_min !== cita.duracion) {
    throw new ErrorVale('Ese vale es para otro masaje o duración. Elige el masaje del vale o deja el código en blanco.');
  }
  if (vale.valido_hasta && cita.fecha > vale.valido_hasta) {
    throw new ErrorVale(`Ese vale caduca el ${vale.valido_hasta.split('-').reverse().join('/')}. Elige una fecha anterior.`);
  }
  const usos = await tx.query(
    "SELECT count(*)::int AS usadas FROM citas WHERE vale_id = $1 AND estado = 'confirmada'",
    [vale.id],
  );
  if (usos.rows[0].usadas >= vale.sesiones) throw new ErrorVale('Ese vale ya se ha usado por completo.');
  return vale.id;
}

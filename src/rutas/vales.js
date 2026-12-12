// Vales regalo: alta pública, pago por Bizum (Stripe), consulta por enlace
// secreto y gestión desde el panel.
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { AJUSTES_POR_DEFECTO } from '../config.js';
import { MONEDA } from '../pagos.js';
import { ErrorValidacion, validarVale } from '../validacion.js';
import { leerAjustes } from '../servicio.js';
import { nombreDeServicio } from '../tratamientos.js';
import { ahoraEnSalon } from '../slots.js';
import {
  cancelarVale,
  crearVale,
  guardarSesionDeVale,
  listarVales,
  marcarValePagado,
  reglaDeCaducidad,
  valePorId,
  valePorSesion,
  valePorToken,
} from '../vales.js';

const VENTANA_MS = 60 * 60 * 1000;
const MAX_VALES = 10;
const MAX_CONSULTAS = 240;
const RE_TOKEN = /^[0-9a-f]{48}$/;

function limitador(limit, mensaje, activo) {
  if (!activo) return (_req, _res, next) => next();
  return rateLimit({
    windowMs: VENTANA_MS, limit, standardHeaders: 'draft-7', legacyHeaders: false,
    message: { ok: false, error: mensaje },
  });
}

/** Avisa al comprador de que su vale ya está pagado. Un fallo del aviso no deshace el pago. */
async function avisarDeVale({ db, notificador, urlBase }, vale) {
  try {
    const ajustes = await leerAjustes(db).catch(() => AJUSTES_POR_DEFECTO);
    const envio = await notificador.enviarVale(vale, ajustes, urlBase);
    if (envio.estado === 'error') console.error('[vales] No se pudo avisar del vale', vale.id, envio.detalle);
    notificador.avisarAlSalonDeVale?.(vale, ajustes);
  } catch (err) {
    console.error('[vales] Error al avisar del vale', vale.id, err.message);
  }
}

const RE_REFERENCIA = /^vale-(\d{1,9})$/;

/**
 * Stripe dice que una sesión de pago está cobrada: si es de un vale y el
 * importe coincide, el vale pasa a pagado y se avisa al comprador (una vez).
 * El vale se busca por la sesión guardada y, si esa sesión fue sustituida por
 * otra más reciente, por la referencia que este servidor puso al crearla.
 */
export async function confirmarValePorSesion({ db, notificador, ahora, urlBase }, idSesion, cobro) {
  const referencia = RE_REFERENCIA.exec(cobro.referencia ?? '');
  const previo = (await valePorSesion(db, idSesion)) ?? (referencia ? await valePorId(db, Number(referencia[1])) : null);
  if (!previo) return;
  if (cobro.importe !== previo.precio_cent || cobro.moneda !== MONEDA) {
    console.error('[vales] El cobro no coincide con el vale', previo.id, cobro.importe, cobro.moneda);
    return;
  }
  const vale = await marcarValePagado(db, previo.id, ahoraEnSalon(ahora()).fecha);
  if (vale) await avisarDeVale({ db, notificador, urlBase }, vale);
  // Cobrado, pero el vale ya no esperaba pago (cancelado o pagado por otra vía): hay que devolverlo a mano.
  else console.error('[vales] PAGO SIN VALE PENDIENTE: revisar y reembolsar. Vale', previo.id, 'estado', previo.estado, 'sesión', idSesion);
}

/** Cierra en Stripe el pago abierto de un vale que ya no lo necesita. */
async function cerrarPagoAbierto(pagos, idSesion) {
  if (!idSesion || !pagos?.activo) return;
  await pagos.caducarSesion(idSesion).catch((err) => console.error('[vales] No se pudo cerrar el pago abierto', err.message));
}

/** Lo que puede ver quien tiene el enlace del vale. El código solo aparece una vez pagado. */
function vistaPublica(vale, pagoOnline) {
  const pagado = vale.estado === 'pagado';
  return {
    estado: vale.estado,
    codigo: pagado ? vale.codigo : null,
    producto: vale.producto_id,
    servicio: vale.servicio,
    // Solo para tratamientos añadidos desde el panel: los fijos se nombran en cada idioma.
    ...(vale.servicio.startsWith('extra-') ? { servicio_nombre: nombreDeServicio(vale.servicio) } : {}),
    duracion: vale.duracion_min,
    sesiones: vale.sesiones,
    usadas: vale.usadas,
    precio_cent: vale.precio_cent,
    para: vale.para,
    mensaje: vale.mensaje,
    idioma: vale.idioma,
    valido_hasta: pagado ? vale.valido_hasta : null,
    caducidad: reglaDeCaducidad(vale.producto_id),
    pagoOnline,
  };
}

export function rutasVales({ db, limitar, pagos, notificador, urlPublica, ahora }) {
  const router = Router();
  const limiteAltas = limitador(MAX_VALES, 'Demasiadas solicitudes desde tu conexión. Prueba más tarde.', limitar);
  const limiteConsultas = limitador(MAX_CONSULTAS, 'Demasiadas consultas. Prueba en unos minutos.', limitar);

  /** Abre el pago por Bizum de un vale pendiente y devuelve la dirección a la que enviar al comprador. */
  async function abrirPago(req, token) {
    const enlace = `${urlPublica(req)}/vale?t=${token}`;
    // Un candado por vale: dos pulsaciones a la vez no abren dos pagos. Todo
    // lo que toca la base de datos aquí dentro va por la misma transacción.
    return db.transaccion(async (tx) => {
      const sesionPagada = async (idSesion) => {
        const cobro = await pagos.leerCobro(idSesion);
        if (cobro.pagada) {
          await confirmarValePorSesion({ db: tx, notificador, ahora, urlBase: urlPublica(req) }, idSesion, cobro);
        }
        return cobro.pagada;
      };
      await tx.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`vale-pago-${token}`]);
      const vale = await valePorToken(tx, token);
      if (!vale || vale.estado !== 'pendiente') return enlace;
      if (vale.stripe_sesion) {
        // Ya había un pago abierto: si se cobró se da por bueno; si no, se cierra antes de abrir otro.
        if (await sesionPagada(vale.stripe_sesion)) return enlace;
        try {
          await pagos.caducarSesion(vale.stripe_sesion);
        } catch (err) {
          // No se deja cerrar: puede haberse pagado justo ahora. Sin certeza no se abre un segundo pago.
          if (await sesionPagada(vale.stripe_sesion)) return enlace;
          throw err;
        }
      }
      return nuevaSesion(tx, vale, enlace);
    });
  }

  async function nuevaSesion(tx, vale, enlace) {
    const sesion = await pagos.crearSesionDeVale({
      referencia: `vale-${vale.id}`,
      email: vale.comprador_email || null,
      concepto: `Vale ${vale.es_regalo ? 'regalo ' : ''}PausatZen`,
      importe: vale.precio_cent,
      urlExito: enlace,
      urlCancelacion: enlace,
    });
    await guardarSesionDeVale(tx, vale.id, sesion.id);
    return sesion.url;
  }

  router.post('/vales', limiteAltas, async (req, res) => {
    if (typeof req.body?.web === 'string' && req.body.web.trim() !== '') {
      return res.status(400).json({ ok: false, error: 'No se pudo procesar la solicitud.' });
    }
    const { token } = await crearVale(db, validarVale(req.body));
    const propia = `/vale?t=${token}`;
    if (!pagos.activo) return res.status(201).json({ ok: true, data: { url: propia } });
    try {
      const url = await abrirPago(req, token);
      res.status(201).json({ ok: true, data: { url } });
    } catch (err) {
      // El vale ya existe: si la pasarela falla, el comprador puede pagar después desde su página.
      console.error('[vales] No se pudo abrir el pago', err.message);
      res.status(201).json({ ok: true, data: { url: propia } });
    }
  });

  router.post('/vales/pagar', limiteConsultas, async (req, res) => {
    const token = typeof req.body?.t === 'string' ? req.body.t : '';
    const vale = RE_TOKEN.test(token) ? await valePorToken(db, token) : null;
    if (!vale || vale.estado !== 'pendiente') return res.status(404).json({ ok: false, error: 'Ese vale no está pendiente de pago.' });
    if (!pagos.activo) return res.status(503).json({ ok: false, error: 'El pago online todavía no está disponible.' });
    try {
      res.json({ ok: true, data: { url: await abrirPago(req, token) } });
    } catch (err) {
      console.error('[vales] No se pudo abrir el pago', err.message);
      res.status(502).json({ ok: false, error: 'No se pudo iniciar el pago. Inténtalo de nuevo.' });
    }
  });

  // La página del vale consulta aquí. No se fía de haber vuelto de la pasarela:
  // pregunta a Stripe si el pago está realmente hecho.
  router.get('/vales/estado', limiteConsultas, async (req, res) => {
    const token = typeof req.query.t === 'string' ? req.query.t : '';
    let vale = RE_TOKEN.test(token) ? await valePorToken(db, token) : null;
    if (!vale) return res.status(404).json({ ok: false, error: 'No encontramos ese vale.' });
    if (vale.estado === 'pendiente' && vale.stripe_sesion && pagos.activo) {
      const cobro = await pagos.leerCobro(vale.stripe_sesion).catch(() => null);
      if (cobro?.pagada) {
        await confirmarValePorSesion({ db, notificador, ahora, urlBase: urlPublica(req) }, vale.stripe_sesion, cobro);
        vale = await valePorToken(db, token);
      }
    }
    res.set('Cache-Control', 'no-store').json({ ok: true, data: vistaPublica(vale, pagos.activo) });
  });

  return router;
}

/** Se monta dentro de /api/admin, ya detrás de la comprobación de sesión. */
export function rutasValesAdmin({ db, ahora, notificador, urlPublica, pagos }) {
  const router = Router();
  const idDe = (req) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) throw new ErrorValidacion('Vale no válido.');
    return id;
  };

  router.get('/vales', async (_req, res) => {
    res.json({ ok: true, data: { vales: await listarVales(db) } });
  });

  // Para pagos recibidos por otra vía (en mano, Bizum de persona a persona…).
  router.post('/vales/:id/pagado', async (req, res) => {
    const vale = await marcarValePagado(db, idDe(req), ahoraEnSalon(ahora()).fecha);
    if (!vale) return res.status(404).json({ ok: false, error: 'El vale no existe o ya no estaba pendiente de pago.' });
    // Si tenía un pago por Bizum a medias, se cierra para que no se cobre dos veces.
    await cerrarPagoAbierto(pagos, vale.stripe_sesion);
    await avisarDeVale({ db, notificador, urlBase: urlPublica(req) }, vale);
    res.json({ ok: true });
  });

  router.post('/vales/:id/cancelar', async (req, res) => {
    const cancelado = await cancelarVale(db, idDe(req));
    if (!cancelado) return res.status(404).json({ ok: false, error: 'El vale no existe o ya estaba cancelado.' });
    await cerrarPagoAbierto(pagos, cancelado.sesion);
    res.json({ ok: true });
  });

  return router;
}

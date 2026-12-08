// Vales regalo: alta pública, consulta por enlace secreto y gestión desde el panel.
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { AJUSTES_POR_DEFECTO } from '../config.js';
import { ErrorValidacion, validarVale } from '../validacion.js';
import { leerAjustes } from '../servicio.js';
import { ahoraEnSalon } from '../slots.js';
import { cancelarVale, crearVale, listarVales, marcarValePagado, valePorToken } from '../vales.js';

const VENTANA_MS = 60 * 60 * 1000;
const MAX_VALES = 10;
const MAX_CONSULTAS = 120;
const RE_TOKEN = /^[0-9a-f]{48}$/;

function limitador(limit, mensaje, activo) {
  if (!activo) return (_req, _res, next) => next();
  return rateLimit({
    windowMs: VENTANA_MS, limit, standardHeaders: 'draft-7', legacyHeaders: false,
    message: { ok: false, error: mensaje },
  });
}

/** Lo que puede ver quien tiene el enlace del vale. El código solo aparece una vez pagado. */
function vistaPublica(vale) {
  const pagado = vale.estado === 'pagado';
  return {
    estado: vale.estado,
    codigo: pagado ? vale.codigo : null,
    producto: vale.producto_id,
    servicio: vale.servicio,
    duracion: vale.duracion_min,
    sesiones: vale.sesiones,
    usadas: vale.usadas,
    precio_cent: vale.precio_cent,
    para: vale.para,
    mensaje: vale.mensaje,
    idioma: vale.idioma,
    valido_hasta: pagado ? vale.valido_hasta : null,
  };
}

export function rutasVales({ db, limitar }) {
  const router = Router();
  const limiteAltas = limitador(MAX_VALES, 'Demasiadas solicitudes desde tu conexión. Prueba más tarde.', limitar);
  const limiteConsultas = limitador(MAX_CONSULTAS, 'Demasiadas consultas. Prueba en unos minutos.', limitar);

  router.post('/vales', limiteAltas, async (req, res) => {
    if (typeof req.body?.web === 'string' && req.body.web.trim() !== '') {
      return res.status(400).json({ ok: false, error: 'No se pudo procesar la solicitud.' });
    }
    const vale = await crearVale(db, validarVale(req.body));
    res.status(201).json({ ok: true, data: { url: `/vale?t=${vale.token}` } });
  });

  router.get('/vales/estado', limiteConsultas, async (req, res) => {
    const token = typeof req.query.t === 'string' ? req.query.t : '';
    const vale = RE_TOKEN.test(token) ? await valePorToken(db, token) : null;
    if (!vale) return res.status(404).json({ ok: false, error: 'No encontramos ese vale.' });
    res.set('Cache-Control', 'no-store').json({ ok: true, data: vistaPublica(vale) });
  });

  return router;
}

/** Se monta dentro de /api/admin, ya detrás de la comprobación de sesión. */
export function rutasValesAdmin({ db, ahora, notificador, urlPublica }) {
  const router = Router();
  const idDe = (req) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) throw new ErrorValidacion('Vale no válido.');
    return id;
  };

  router.get('/vales', async (_req, res) => {
    res.json({ ok: true, data: { vales: await listarVales(db) } });
  });

  router.post('/vales/:id/pagado', async (req, res) => {
    const vale = await marcarValePagado(db, idDe(req), ahoraEnSalon(ahora()).fecha);
    if (!vale) return res.status(404).json({ ok: false, error: 'El vale no existe o ya no estaba pendiente de pago.' });
    try {
      const ajustes = await leerAjustes(db).catch(() => AJUSTES_POR_DEFECTO);
      const envio = await notificador.enviarVale(vale, ajustes, urlPublica(req));
      if (envio.estado === 'error') console.error('[vales] No se pudo avisar del vale', vale.id, envio.detalle);
    } catch (err) {
      // El pago ya está anotado: un fallo del correo no debe deshacerlo.
      console.error('[vales] Error al avisar del vale', vale.id, err.message);
    }
    res.json({ ok: true });
  });

  router.post('/vales/:id/cancelar', async (req, res) => {
    if (!(await cancelarVale(db, idDe(req)))) {
      return res.status(404).json({ ok: false, error: 'El vale no existe o ya estaba cancelado.' });
    }
    res.json({ ok: true });
  });

  return router;
}

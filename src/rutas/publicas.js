// API pública: información del salón, disponibilidad por turno y reserva.
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { AJUSTES_POR_DEFECTO, TURNOS, ZONA_HORARIA } from '../config.js';
import { servicios } from '../tratamientos.js';
import { leerProductos } from '../catalogo.js';
import { validarCita, validarConsulta, validarLlamada } from '../validacion.js';
import { diasEspeciales, llamadasPendientes, pedirLlamada } from '../calendario.js';
import {
  crearCita,
  disponibilidad,
  leerAjustes,
  leerHorario,
  registrarAvisos,
} from '../servicio.js';
import { ahoraEnSalon, sumarDias } from '../slots.js';

const VENTANA_MS = 15 * 60 * 1000;
const MAX_CONSULTAS = 120;
const VENTANA_RESERVA_MS = 60 * 60 * 1000;
const MAX_RESERVAS = 8;
const MAX_LLAMADAS = 4;
const MAX_LLAMADAS_PENDIENTES = 200;

function limitador(windowMs, limit, mensaje, activo) {
  if (!activo) return (_req, _res, next) => next();
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { ok: false, error: mensaje },
  });
}

export function rutasPublicas({ db, notificador, ahora, limitar, pagos, agenda }) {
  const router = Router();
  const limiteConsultas = limitador(VENTANA_MS, MAX_CONSULTAS, 'Demasiadas consultas. Prueba en unos minutos.', limitar);
  const limiteReservas = limitador(VENTANA_RESERVA_MS, MAX_RESERVAS, 'Demasiadas reservas desde tu conexión. Llámanos, por favor.', limitar);

  const limiteLlamadas = limitador(VENTANA_RESERVA_MS, MAX_LLAMADAS, 'Ya hemos recibido tu petición. Te llamaremos pronto.', limitar);

  router.get('/info', limiteConsultas, async (_req, res) => {
    const [ajustes, horario, productos] = await Promise.all([leerAjustes(db), leerHorario(db), leerProductos(db)]);
    const hoy = ahoraEnSalon(ahora()).fecha;
    const ultimoDia = sumarDias(hoy, ajustes.max_dias);
    res.json({
      ok: true,
      data: {
        nombre: ajustes.nombre_salon,
        direccion: ajustes.direccion,
        telefono: ajustes.telefono_salon,
        servicios: servicios(),
        turnos: TURNOS,
        productos,
        pagoOnline: pagos.activo,
        hoy,
        ultimoDia,
        // Días que no siguen el horario semanal: true = abre, false = cierra.
        diasEspeciales: await diasEspeciales(db, hoy, ultimoDia),
        horario: horario.map(({ dia_semana, turno, inicio, fin, activo }) => (
          { dia: dia_semana, turno, inicio, fin, activo }
        )),
      },
    });
  });

  router.get('/disponibilidad', limiteConsultas, async (req, res) => {
    const consulta = validarConsulta(req.query);
    const { fecha, turno, servicio, duracion } = consulta;
    const resultado = await disponibilidad(db, consulta, ahora());
    // `horas` lleva el inicio y el fin de cada hora libre; `huecos`, solo los inicios.
    res.json({ ok: true, data: { fecha, turno, servicio, duracion, zona: ZONA_HORARIA, ...resultado } });
  });

  router.post('/llamadas', limiteLlamadas, async (req, res) => {
    if (typeof req.body?.web === 'string' && req.body.web.trim() !== '') {
      return res.status(400).json({ ok: false, error: 'No se pudo procesar la solicitud.' });
    }
    const datos = validarLlamada(req.body);
    if ((await llamadasPendientes(db)).length >= MAX_LLAMADAS_PENDIENTES) {
      return res.status(429).json({ ok: false, error: 'Ahora mismo no podemos apuntar más llamadas. Escríbenos, por favor.' });
    }
    await pedirLlamada(db, datos);
    res.status(201).json({ ok: true });
  });

  router.post('/citas', limiteReservas, async (req, res) => {
    // Campo trampa: los bots lo rellenan, las personas no lo ven.
    if (typeof req.body?.web === 'string' && req.body.web.trim() !== '') {
      return res.status(400).json({ ok: false, error: 'No se pudo procesar la solicitud.' });
    }
    const datos = validarCita(req.body);
    const cita = await crearCita(db, datos, ahora());
    await agenda.anotar(db, cita); // nunca lanza: la cita ya está guardada

    let avisos = [];
    try {
      const ajustes = await leerAjustes(db).catch(() => AJUSTES_POR_DEFECTO);
      avisos = await notificador.enviarConfirmacion(cita, ajustes);
      await registrarAvisos(db, cita.id, avisos);
      notificador.avisarAlSalonDeCita?.(cita, ajustes);
    } catch (err) {
      // La cita ya está guardada: un fallo de avisos no debe perderla.
      console.error('[citas] Error al notificar la cita', cita.id, err.message);
    }

    res.status(201).json({
      ok: true,
      data: {
        fecha: cita.fecha,
        hora: cita.hora,
        servicio: cita.servicio,
        duracion: cita.duracion,
        avisos: avisos.map(({ canal, estado }) => ({ canal, estado })),
      },
    });
  });

  return router;
}

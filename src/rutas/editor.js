// Rutas del editor web del panel: secciones, fotos y vídeos, y precios.
// Se montan dentro de /api/admin, ya detrás de la comprobación de sesión.
import express, { Router } from 'express';
import { NOMBRE_SECCION, SIEMPRE_VISIBLES } from '../secciones-iniciales.js';
import {
  actualizarSeccion,
  borrarSeccion,
  crearSeccion,
  listarSecciones,
  ordenarSecciones,
  traduccionesDeSecciones,
} from '../secciones.js';
import { LIMITE_VIDEO, claseDeMedio, guardarMedio, limpiarMedios } from '../medios.js';
import { guardarPrecios, leerProductos } from '../catalogo.js';
import { ErrorValidacion, validarOrden, validarPrecios, validarSeccion, validarTratamiento } from '../validacion.js';
import { crearTratamiento, listarTratamientos, nombresDeTratamientos, retirarTratamiento } from '../tratamientos.js';

const RE_MEDIO_PROPIO = /^\/medios\/(\d{1,9})$/;

function idDe(req) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) throw new ErrorValidacion('Sección no válida.');
  return id;
}

/** Comprueba que el fichero elegido existe y es del tipo que se dice (foto o vídeo). */
async function comprobarMedio(db, datos) {
  const propio = RE_MEDIO_PROPIO.exec(datos.media_url);
  if (!propio) return;
  const clase = await claseDeMedio(db, Number(propio[1]));
  if (clase !== datos.media_tipo) {
    throw new ErrorValidacion('La foto o el vídeo elegido ya no está disponible. Súbelo de nuevo.', 'media');
  }
}

export function rutasEditor({ db }) {
  const router = Router();

  router.get('/secciones', async (_req, res) => {
    const [secciones, traducciones] = await Promise.all([listarSecciones(db), traduccionesDeSecciones(db)]);
    res.json({
      ok: true,
      data: {
        secciones: secciones.map((s) => ({
          ...s,
          traducciones: traducciones[s.id] ?? {},
          nombre: NOMBRE_SECCION[s.tipo] ?? NOMBRE_SECCION.libre,
          borrable: s.tipo === 'libre',
          ocultable: !SIEMPRE_VISIBLES.includes(s.tipo),
          movible: s.dentro_de === null && s.tipo !== 'portada',
        })),
      },
    });
  });

  router.post('/secciones', async (req, res) => {
    const datos = validarSeccion(req.body);
    await comprobarMedio(db, datos);
    const despuesDe = Number.isInteger(req.body?.despues_de) ? req.body.despues_de : null;
    const id = await crearSeccion(db, datos, despuesDe);
    res.status(201).json({ ok: true, data: { id } });
  });

  // Antes que «/secciones/:id» para que «orden» no se tome por un id.
  router.put('/secciones/orden', async (req, res) => {
    await ordenarSecciones(db, validarOrden(req.body));
    res.json({ ok: true });
  });

  router.put('/secciones/:id', async (req, res) => {
    const datos = validarSeccion(req.body);
    await comprobarMedio(db, datos);
    await actualizarSeccion(db, idDe(req), datos);
    await limpiarMedios(db);
    res.json({ ok: true });
  });

  router.delete('/secciones/:id', async (req, res) => {
    await borrarSeccion(db, idDe(req));
    await limpiarMedios(db);
    res.json({ ok: true });
  });

  // El fichero llega tal cual en el cuerpo de la petición. Su tipo se deduce
  // de su contenido, no de lo que declare el navegador.
  router.post('/medios', express.raw({ type: () => true, limit: LIMITE_VIDEO }), async (req, res) => {
    const medio = await guardarMedio(db, req.body);
    res.status(201).json({ ok: true, data: medio });
  });

  router.get('/precios', async (_req, res) => {
    res.json({ ok: true, data: { productos: await leerProductos(db) } });
  });

  router.put('/precios', async (req, res) => {
    await guardarPrecios(db, validarPrecios(req.body));
    res.json({ ok: true, data: { productos: await leerProductos(db) } });
  });

  // Tratamientos añadidos por el administrador (además del Shiatsu y la camilla).
  const tratamientos = () => ({ tratamientos: listarTratamientos(), nombres: nombresDeTratamientos() });

  router.get('/tratamientos', (_req, res) => {
    res.json({ ok: true, data: tratamientos() });
  });

  router.post('/tratamientos', async (req, res) => {
    await crearTratamiento(db, validarTratamiento(req.body));
    res.status(201).json({ ok: true, data: { ...tratamientos(), productos: await leerProductos(db) } });
  });

  router.delete('/tratamientos/:id', async (req, res) => {
    await retirarTratamiento(db, idDe(req));
    await limpiarMedios(db);
    res.json({ ok: true, data: { ...tratamientos(), productos: await leerProductos(db) } });
  });

  return router;
}

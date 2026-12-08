// Portada generada desde las secciones y ficheros subidos desde el panel.
import { Router } from 'express';
import { leerAjustes } from '../servicio.js';
import { listarSecciones } from '../secciones.js';
import { leerProductos } from '../catalogo.js';
import { infoDeMedio, leerTramo } from '../medios.js';
import { renderPagina } from '../pagina.js';
import { IDIOMAS, rutaDeIdioma } from '../../public/js/textos.js';

const UN_ANO_S = 31_536_000;
const RE_RANGO = /^bytes=(\d*)-(\d*)$/;

/**
 * Tramo pedido con la cabecera Range (los navegadores la usan para los vídeos).
 * @returns {{inicio: number, fin: number} | null | 'invalido'}
 */
function tramoPedido(cabecera, total) {
  if (!cabecera) return null;
  const partes = RE_RANGO.exec(cabecera);
  if (!partes || (partes[1] === '' && partes[2] === '')) return 'invalido';
  const inicio = partes[1] === '' ? Math.max(total - Number(partes[2]), 0) : Number(partes[1]);
  const fin = partes[1] === '' || partes[2] === '' ? total - 1 : Math.min(Number(partes[2]), total - 1);
  return inicio > fin || inicio >= total ? 'invalido' : { inicio, fin };
}

export function rutasWeb({ db, urlPublica }) {
  const router = Router();

  // Una portada por idioma: «/» (español), «/en» y «/eu».
  for (const idioma of IDIOMAS) {
    router.get(rutaDeIdioma(idioma), async (req, res) => {
      const [ajustes, secciones, productos] = await Promise.all([
        leerAjustes(db), listarSecciones(db, idioma), leerProductos(db),
      ]);
      res.set('Cache-Control', 'no-cache');
      res.type('html').send(renderPagina({ ajustes, secciones, productos, idioma, urlBase: urlPublica(req) }));
    });
  }

  router.get('/medios/:id', async (req, res, next) => {
    if (!/^\d{1,9}$/.test(req.params.id)) return next();
    const id = Number(req.params.id);
    const medio = await infoDeMedio(db, id);
    if (!medio) return next();
    const total = medio.tamano;
    // Cada fichero subido recibe un id nuevo y nunca cambia: se puede cachear sin límite.
    res.set({
      'Content-Type': medio.mime,
      'Cache-Control': `public, max-age=${UN_ANO_S}, immutable`,
      'Accept-Ranges': 'bytes',
      'Content-Disposition': 'inline',
    });
    const tramo = tramoPedido(req.get('range'), total);
    if (tramo === 'invalido') return res.status(416).set('Content-Range', `bytes */${total}`).end();
    const { inicio, fin } = tramo ?? { inicio: 0, fin: total - 1 };
    const datos = await leerTramo(db, id, inicio, fin);
    if (!datos) return next();
    if (tramo) res.status(206).set('Content-Range', `bytes ${inicio}-${fin}/${total}`);
    res.end(datos);
  });

  return router;
}

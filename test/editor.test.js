import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { conectarBD, prepararBD } from '../src/db.js';
import { horarioPorTramos } from './ayuda.js';
import { crearNotificador } from '../src/notificaciones.js';
import { crearPagos } from '../src/pagos.js';
import { crearApp } from '../src/app.js';
import { enlaceIncrustable } from '../src/medios.js';
import { rico, enLinea } from '../src/texto.js';

const CLAVE = 'clave-de-pruebas-1';
const silencio = { info() {}, warn() {}, error() {} };
// PNG mínimo válido de 1×1 píxel.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

let db;
let servidor;
let base;
let cookie = '';
const sesionesStripe = [];

const stripeFalso = {
  checkout: {
    sessions: {
      async create(parametros) {
        sesionesStripe.push(parametros);
        return { id: `cs_test_${String(sesionesStripe.length).padStart(12, '0')}`, url: 'https://checkout.stripe.test/x' };
      },
    },
  },
};

async function pedir(ruta, { metodo = 'GET', cuerpo, crudo, sesion = true, cabeceras = {} } = {}) {
  const respuesta = await fetch(base + ruta, {
    method: metodo,
    headers: {
      ...(cuerpo ? { 'Content-Type': 'application/json' } : {}),
      ...(crudo ? { 'Content-Type': 'application/octet-stream' } : {}),
      ...(sesion ? { Cookie: cookie } : {}),
      ...cabeceras,
    },
    body: cuerpo ? JSON.stringify(cuerpo) : crudo,
  });
  const tipo = respuesta.headers.get('content-type') ?? '';
  const datos = tipo.includes('json') ? await respuesta.json() : Buffer.from(await respuesta.arrayBuffer());
  return { status: respuesta.status, json: datos, cabeceras: respuesta.headers };
}

const web = async () => (await pedir('/', { sesion: false })).json.toString('utf8');
const secciones = async () => (await pedir('/api/admin/secciones')).json.data.secciones;
const porClave = async (clave) => (await secciones()).find((s) => s.clave === clave);
const campos = ({ antetitulo, titulo, texto, media_tipo, media_url, visible }) =>
  ({ antetitulo, titulo, texto, media_tipo, media_url, visible });

before(async () => {
  const env = { NODE_ENV: 'test', ADMIN_PASSWORD: CLAVE };
  db = await conectarBD(env);
  await prepararBD(db, env);
  await horarioPorTramos(db);
  const app = crearApp({
    db,
    notificador: crearNotificador({ env: {}, log: silencio }),
    secretoSesion: 'x'.repeat(40),
    limitar: false,
    pagos: crearPagos({ env: {}, cliente: stripeFalso }),
    urlBase: 'https://pausatzen.test',
  });
  servidor = app.listen(0);
  base = `http://127.0.0.1:${servidor.address().port}`;
  const login = await fetch(`${base}/api/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ usuario: 'admin', clave: CLAVE }),
  });
  cookie = login.headers.getSetCookie().map((g) => g.split(';')[0]).join('; ');
});

after(async () => {
  servidor.close();
  await db.cerrar();
});

test('el texto con formato se convierte en HTML y nunca deja pasar etiquetas', () => {
  assert.equal(enLinea('Manos que *escuchan* <b>'), 'Manos que <em>escuchan</em> &lt;b&gt;');
  assert.equal(
    rico('Hola\n\n- uno\n- dos\n\n## Frase\nDetalle\n\n> Nota <script>'),
    '<p>Hola</p>\n<ul class="rico__lista"><li>uno</li><li>dos</li></ul>\n'
    + '<p class="rico__sub">Frase</p><p>Detalle</p>\n<p class="rico__nota">Nota &lt;script&gt;</p>',
  );
});

test('solo se aceptan enlaces de vídeo de YouTube y Vimeo', () => {
  assert.equal(enlaceIncrustable('https://www.youtube.com/watch?v=dQw4w9WgXcQ'), 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ');
  assert.equal(enlaceIncrustable('https://youtu.be/dQw4w9WgXcQ?t=3'), 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ');
  assert.equal(enlaceIncrustable('https://vimeo.com/123456789'), 'https://player.vimeo.com/video/123456789');
  assert.equal(enlaceIncrustable('https://evil.example/watch?v=dQw4w9WgXcQ'), null);
  assert.equal(enlaceIncrustable('javascript:alert(1)'), null);
  assert.equal(enlaceIncrustable('http://youtu.be/dQw4w9WgXcQ'), null);
});

test('la web se genera con el contenido inicial y en su orden', async () => {
  const html = await web();
  assert.ok(html.includes('<h1 id="titulo-portada">Manos que <em>escuchan</em> al cuerpo.</h1>'));
  assert.ok(html.includes('Política de reservas.'));
  assert.ok(html.includes('id="form-datos"'), 'conserva el formulario de reserva');
  assert.ok(html.includes('id="elegir"'), 'conserva el diálogo de regalar o reservar');
  const orden = ['id="portada"', 'id="masajes"', 'id="franja"', 'id="reservar"', 'id="politica"', 'id="contacto"', 'id="empresas"']
    .map((marca) => html.indexOf(marca));
  assert.ok(orden.every((p) => p > 0));
  assert.deepEqual(orden, [...orden].sort((a, b) => a - b));
});

test('contacto reúne dirección, teléfono, horario y mapa; la sección de horario ya no sale aparte', async () => {
  const html = await web();
  assert.ok(!html.includes('<section class="horario"'));
  const contacto = html.slice(html.indexOf('<section class="contacto" id="contacto"'), html.indexOf('id="empresas"'));
  assert.ok(contacto.includes('<h2 id="titulo-contacto">Contacto</h2>'));
  assert.ok(contacto.includes('<address class="contacto__direccion">Plaza Santiago 18, 2º piso<br>31200 Estella - Lizarra</address>'));
  assert.ok(contacto.includes('href="tel:+34680729631"'));
  assert.ok(contacto.includes('<dl class="horario__tabla"></dl>'));
  assert.ok(contacto.includes('href="https://maps.app.goo.gl/6KuSZHsFfMLJRfCq8" target="_blank" rel="noopener noreferrer"'));
  // El mapa busca la calle sin el piso.
  assert.match(contacto, /<iframe src="https:\/\/www\.google\.com\/maps\?q=Plaza%20Santiago%2018%2C%2031200%20Estella%20-%20Lizarra&amp;z=17&amp;output=embed"/);
  for (const [ruta, titulo] of [['/en', 'Contact'], ['/eu', 'Kontaktua']]) {
    const otra = (await pedir(ruta, { sesion: false })).json.toString('utf8');
    assert.ok(otra.includes(`<h2 id="titulo-contacto">${titulo}</h2>`), ruta);
  }
});

test('las fotos de la portada y de la franja no llevan símbolos encima', async () => {
  const html = await web();
  assert.ok(!html.includes('portada__kanji') && !html.includes('franja__sello'));
});

test('la portada es un collage: sus dos fotos pequeñas se cambian u ocultan desde el panel', async () => {
  const html = await web();
  assert.ok(html.includes('<img class="portada__sala" src="/img/shiatsu.webp" alt=""'));
  assert.ok(html.includes('<img class="portada__detalle" src="/img/detalle.webp" alt=""'));
  // Sobre las fotos no va ninguna etiqueta; debajo de los botones van las garantías.
  assert.ok(!html.includes('portada__etiqueta'));
  assert.ok(html.includes('<img class="enso" src="/img/enso.svg" alt=""'));
  assert.ok(html.includes('<li>Sin pago por adelantado</li>') && html.includes('<li>Estella - Lizarra</li>'));

  const pequena = await porClave('portada-foto-pequena');
  assert.equal(pequena.nombre, 'Portada · foto pequeña');
  assert.equal(pequena.dentro_de, 'portada');
  const subida = await pedir('/api/admin/medios', { metodo: 'POST', crudo: PNG });
  const url = subida.json.data.url;
  const cambio = await pedir(`/api/admin/secciones/${pequena.id}`, {
    metodo: 'PUT', cuerpo: { ...campos(pequena), media_tipo: 'imagen', media_url: url },
  });
  assert.equal(cambio.status, 200);
  assert.ok((await web()).includes(`<img class="portada__detalle" src="${url}" alt=""`));

  await pedir(`/api/admin/secciones/${pequena.id}`, { metodo: 'PUT', cuerpo: { ...campos(pequena), visible: false } });
  assert.ok(!(await web()).includes('portada__detalle'));
  await pedir(`/api/admin/secciones/${pequena.id}`, { metodo: 'PUT', cuerpo: campos(pequena) });
  assert.ok((await web()).includes('<img class="portada__detalle" src="/img/detalle.webp"'));
});

test('cada masaje enseña su primer párrafo y pliega el resto en «Leer más»', async () => {
  const html = await web();
  const shiatsu = trozo(html, 'id="ficha-shiatsu"', '</article>');
  assert.ok(shiatsu.includes('<details class="ficha__mas"><summary>Leer más</summary>'));
  assert.ok(shiatsu.indexOf('Una experiencia de cuidado integral') < shiatsu.indexOf('ficha__mas'));
  assert.ok(shiatsu.indexOf('ficha__mas') < shiatsu.indexOf('class="tarifas"'));
  // La frase de regalo va en una banda propia, bajo las fichas.
  assert.ok(html.includes('<p class="regalo__titulo">Para regalar</p>'));
});

test('el móvil tiene menú desplegable y una barra fija para reservar o llamar; el pie reúne los datos', async () => {
  const html = await web();
  assert.ok(html.includes('id="menu-boton" aria-expanded="false" aria-controls="menu"'));
  const desde = (marca, cierre) => html.slice(html.indexOf(marca), html.indexOf(cierre, html.indexOf(marca)));
  const barra = desde('id="barra-movil"', '</div>');
  assert.ok(barra.includes('href="#reservar"') && barra.includes('href="tel:+34680729631"'));
  const pie = desde('<footer class="pie pie--completo">', '</footer>');
  assert.ok(pie.includes('Plaza Santiago 18, 2º piso') && pie.includes('href="#contacto"') && pie.includes('href="/admin/"'));
  assert.ok(html.includes('<script type="module" src="/js/pagina.js"></script>'));
});

test('el icono de Instagram sale del enlace de los ajustes, en contacto y en el pie', async () => {
  const enlace = 'href="https://www.instagram.com/shiatsuzen_eider" target="_blank" rel="noopener noreferrer" aria-label="Instagram"';
  const html = await web();
  assert.equal(html.split(enlace).length - 1, 2);
  assert.equal((await pedir('/api/admin/ajustes', { metodo: 'PUT', cuerpo: { instagram_enlace: 'javascript:alert(1)' } })).status, 400);
  await pedir('/api/admin/ajustes', { metodo: 'PUT', cuerpo: { instagram_enlace: '' } });
  assert.ok(!(await web()).includes('aria-label="Instagram"'));
  await pedir('/api/admin/ajustes', { metodo: 'PUT', cuerpo: { instagram_enlace: 'https://www.instagram.com/shiatsuzen_eider' } });
});

test('en el diálogo de un masaje, «Reservar cita» va antes que «Regalarlo»', async () => {
  const html = await web();
  assert.ok(html.indexOf('id="opcion-reservar"') < html.indexOf('id="opcion-regalar"'));
  assert.ok(html.indexOf('id="opcion-para-mi"') < html.indexOf('id="opcion-regalar"'));
});

test('el editor exige sesión de administrador', async () => {
  for (const [ruta, metodo] of [['/api/admin/secciones', 'GET'], ['/api/admin/secciones', 'POST'],
    ['/api/admin/medios', 'POST'], ['/api/admin/precios', 'PUT']]) {
    assert.equal((await pedir(ruta, { metodo, sesion: false })).status, 401, `${metodo} ${ruta}`);
  }
});

test('cambiar el título y el texto de una sección se refleja en la web', async () => {
  const portada = await porClave('portada');
  const r = await pedir(`/api/admin/secciones/${portada.id}`, {
    metodo: 'PUT',
    cuerpo: { ...campos(portada), titulo: 'Un respiro *de verdad* <script>alert(1)</script>', texto: 'Primer párrafo.\n\nSegundo párrafo.', visible: false },
  });
  assert.equal(r.status, 200);
  const html = await web();
  assert.ok(html.includes('Un respiro <em>de verdad</em> &lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(!html.includes('<script>alert(1)</script>'));
  assert.ok(html.includes('<p>Primer párrafo.</p>\n<p>Segundo párrafo.</p>'));
  // La portada no se puede ocultar aunque se pida.
  assert.equal((await porClave('portada')).visible, true);
});

test('se puede añadir una sección en una posición, moverla, ocultarla y borrarla', async () => {
  const masajes = await porClave('masajes');
  const crear = await pedir('/api/admin/secciones', {
    metodo: 'POST',
    cuerpo: { antetitulo: 'Novedad', titulo: 'Bonos de Navidad', texto: '- Uno\n- Dos', media_tipo: '', media_url: '', visible: true, despues_de: masajes.id },
  });
  assert.equal(crear.status, 201);
  const nueva = crear.json.data.id;
  let principales = (await secciones()).filter((s) => s.dentro_de === null);
  assert.deepEqual(principales.slice(0, 3).map((s) => s.clave ?? s.id), ['portada', 'masajes', nueva]);
  let html = await web();
  assert.ok(html.indexOf('Bonos de Navidad') > html.indexOf('id="masajes"'));
  assert.ok(html.indexOf('Bonos de Navidad') < html.indexOf('id="franja"'));
  assert.ok(html.includes('<ul class="rico__lista"><li>Uno</li><li>Dos</li></ul>'));

  // Moverla al final.
  const ids = principales.map((s) => s.id).filter((id) => id !== nueva);
  assert.equal((await pedir('/api/admin/secciones/orden', { metodo: 'PUT', cuerpo: { ids: [...ids, nueva] } })).status, 200);
  html = await web();
  assert.ok(html.indexOf('Bonos de Navidad') > html.indexOf('id="horario"'));
  // Un orden que no incluye todas las secciones se rechaza.
  assert.equal((await pedir('/api/admin/secciones/orden', { metodo: 'PUT', cuerpo: { ids: [nueva] } })).status, 400);

  // Ocultarla.
  const actual = (await secciones()).find((s) => s.id === nueva);
  await pedir(`/api/admin/secciones/${nueva}`, { metodo: 'PUT', cuerpo: { ...campos(actual), visible: false } });
  assert.ok(!(await web()).includes('Bonos de Navidad'));

  // Borrarla; las de serie no se pueden borrar.
  assert.equal((await pedir(`/api/admin/secciones/${nueva}`, { metodo: 'DELETE' })).status, 200);
  assert.equal((await pedir(`/api/admin/secciones/${nueva}`, { metodo: 'DELETE' })).status, 404);
  assert.equal((await pedir(`/api/admin/secciones/${masajes.id}`, { metodo: 'DELETE' })).status, 400);
  principales = (await secciones()).filter((s) => s.dentro_de === null);
  assert.ok(principales.some((s) => s.clave === 'masajes'));
});

/** Trozo de la web que ocupa una sección: desde su marca hasta la siguiente sección principal. */
const trozo = (html, desde, hasta) => html.slice(html.indexOf(desde), html.indexOf(hasta));

test('la política de reservas va plegada dentro de la sección de reserva, sin enlace en el menú', async () => {
  const html = await web();
  const reserva = trozo(html, '<section class="reserva" id="reservar"', 'id="contacto"');
  assert.ok(reserva.includes('<details class="plegable" id="politica">'));
  assert.match(reserva, /<summary><span>Política de reservas\.<\/span><\/summary>/);
  // Va después del formulario, y ya no existe como sección aparte.
  assert.ok(reserva.indexOf('id="politica"') > reserva.indexOf('id="form-datos"'));
  assert.equal(html.match(/id="politica"/g).length, 1);
  assert.ok(!html.includes('<section class="bloque" id="politica"'));
  // El menú superior solo lleva a los masajes y al contacto (más el botón de reservar).
  const menu = trozo(html, '<nav aria-label=', '</nav>');
  assert.ok(!menu.includes('href="#politica"'));
  assert.ok(!html.includes('href="#politica"'));
  assert.ok(menu.includes('<a href="#masajes">') && menu.includes('<a href="#contacto">') && menu.includes('href="#reservar"'));
  assert.ok(!menu.includes('href="#horario"'));
});

test('ocultar la política de reservas la quita de la web sin tocar el agendador', async () => {
  const politica = await porClave('politica');
  await pedir(`/api/admin/secciones/${politica.id}`, { metodo: 'PUT', cuerpo: { ...campos(politica), visible: false } });
  let html = await web();
  assert.ok(!html.includes('id="politica"'));
  assert.ok(!html.includes('class="plegable"'));
  assert.ok(html.includes('id="reservar"') && html.includes('id="form-datos"'));
  await pedir(`/api/admin/secciones/${politica.id}`, { metodo: 'PUT', cuerpo: { ...campos(politica), visible: true } });
  html = await web();
  assert.ok(html.includes('<details class="plegable" id="politica">'));
});

test('ocultar una sección de serie la quita de la web y del menú', async () => {
  const horario = await porClave('horario');
  await pedir(`/api/admin/secciones/${horario.id}`, { metodo: 'PUT', cuerpo: { ...campos(horario), visible: false } });
  let html = await web();
  assert.ok(!html.includes('id="horario"'));
  assert.ok(!html.includes('<a href="#horario">'));
  assert.ok(html.includes('<a href="#masajes">'));
  await pedir(`/api/admin/secciones/${horario.id}`, { metodo: 'PUT', cuerpo: { ...campos(horario), visible: true } });
  html = await web();
  assert.ok(html.includes('id="horario"') && html.includes('<a href="#horario">'));
});

test('la sección para empresas ofrece el dosier en PDF y el recuadro corporativo queda oculto', async () => {
  const html = await web();
  assert.ok(html.includes('<section class="empresas" id="empresas" aria-labelledby="titulo-empresas">'));
  const empresas = html.slice(html.indexOf('id="empresas"'), html.indexOf('</main>'));
  assert.match(empresas, /<a class="boton boton--bermellon" href="\/docs\/pausatzen-empresas\.pdf" download="PausatZen-empresas\.pdf" type="application\/pdf">Descargar el dosier \(PDF\)<\/a>/);
  // Va al final de la web, después del horario.
  assert.ok(html.indexOf('id="empresas"') > html.indexOf('id="horario"'));
  assert.ok(!html.includes('id="corporativo"'));
  assert.ok(!html.includes('contacto__corporativo'));
  const lista = await secciones();
  assert.equal(lista.find((s) => s.clave === 'corporativo').visible, false);
  const seccion = lista.find((s) => s.clave === 'empresas');
  assert.deepEqual([seccion.visible, seccion.dentro_de], [true, null]);
  // No se puede borrar, pero sí ocultar.
  assert.equal((await pedir(`/api/admin/secciones/${seccion.id}`, { metodo: 'DELETE' })).status, 400);
  await pedir(`/api/admin/secciones/${seccion.id}`, { metodo: 'PUT', cuerpo: { ...campos(seccion), visible: false } });
  assert.ok(!(await web()).includes('id="empresas"'));
  await pedir(`/api/admin/secciones/${seccion.id}`, { metodo: 'PUT', cuerpo: { ...campos(seccion), visible: true } });
  assert.ok((await web()).includes('id="empresas"'));

  const pdf = await pedir('/docs/pausatzen-empresas.pdf', { sesion: false });
  assert.equal(pdf.status, 200);
  assert.match(pdf.cabeceras.get('content-type'), /^application\/pdf/);
  assert.equal(pdf.json.subarray(0, 5).toString('latin1'), '%PDF-');
});

test('el formulario de reserva pide solo nombre y teléfono, con comentario y el teléfono para dudas', async () => {
  const html = await web();
  const formulario = trozo(html, '<form id="form-datos"', '</form>');
  assert.match(formulario, /<input id="nombre" name="nombre"[^>]* required>/);
  assert.match(formulario, /<input id="telefono" name="telefono" type="tel"[^>]* required>/);
  assert.match(formulario, /<textarea id="comentario" name="comentario"[^>]* maxlength="500"><\/textarea>/);
  assert.ok(formulario.includes('id="vale"') && formulario.includes('id="web"'));
  // Ya no hay correo ni se elige entre WhatsApp y SMS; tampoco franjas del día.
  assert.ok(!html.includes('id="email"') && !/name="email"/.test(formulario));
  assert.ok(!/name="canal"/.test(html) && !/type="radio"/.test(formulario));
  assert.ok(!html.includes('id="paso-turno"') && !/name="turno"/.test(html));

  // «¿Tienes dudas?»: en lugar de un formulario, el teléfono del salón para llamar.
  const llamada = trozo(html, '<div class="llamada" id="llamada">', '<details class="plegable"');
  assert.ok(llamada.includes('¿Tienes dudas?') && llamada.includes('Llámanos sin compromiso'));
  assert.ok(llamada.includes('href="tel:+34680729631"'));
  assert.ok(!html.includes('id="form-llamada"'));
  // Los pasos se numeran solos (CSS), para que al ocultar el del masaje el día sea el 1.
  assert.ok(!html.includes('id="masaje-elegido"') && html.includes('<span class="paso__n"></span>'));
  // Las dos cosas viven dentro de la sección de reserva.
  const reserva = trozo(html, 'id="reservar"', 'id="contacto"');
  assert.ok(reserva.includes('id="form-datos"') && reserva.includes('id="llamada"'));
  // En los otros idiomas, igual.
  for (const idioma of ['/en', '/eu']) {
    const otra = (await pedir(idioma, { sesion: false })).json.toString('utf8');
    assert.ok(otra.includes('<textarea id="comentario"') && otra.includes('<div class="llamada" id="llamada">'), idioma);
    assert.ok(otra.includes('<details class="plegable" id="politica">') && otra.includes('/docs/pausatzen-empresas.pdf'), idioma);
    assert.ok(!otra.includes('href="#politica"') && !otra.includes('id="email"'), idioma);
  }
});

test('los cuatro bonos muestran su nota de caducidad junto a la tarifa', async () => {
  const html = await web();
  const nota = (producto) => new RegExp(`<small>([^<]*)</small></div>\\s*<span class="tarifa__precio">[^<]*</span>\\s*<button[^>]*data-producto="${producto}"`).exec(html)?.[1];
  assert.equal(nota('shiatsu-bono-3'), 'Caduca a los 3 meses de la primera sesión');
  assert.equal(nota('shiatsu-bono-5'), 'Caduca a los 3 meses de la primera sesión');
  assert.equal(nota('camilla-bono-3'), 'Caduca a los 3 meses');
  assert.equal(nota('camilla-bono-5'), 'Caduca a los 3 meses');
  // Las sesiones sueltas no llevan nota.
  assert.equal(html.match(/<li class="tarifa">/g).length, 7);
  assert.equal(html.match(/<div class="tarifa__texto"><span class="tarifa__nombre">[^<]*<\/span><small>/g).length, 4);
  const { productos } = (await pedir('/api/info', { sesion: false })).json.data;
  assert.deepEqual(productos.filter((p) => p.nota).map((p) => p.id),
    ['shiatsu-bono-3', 'shiatsu-bono-5', 'camilla-bono-3', 'camilla-bono-5']);
  const en = (await pedir('/en', { sesion: false })).json.toString('utf8');
  assert.equal(en.match(/<small>Expires 3 months after the first session<\/small>/g).length, 2);
  assert.equal(en.match(/<small>Expires after 3 months<\/small>/g).length, 2);
});

test('valida título, longitud del contenido y tipo de medio', async () => {
  const ventosas = await porClave('politica');
  const cambiar = (extra) => pedir(`/api/admin/secciones/${ventosas.id}`, { metodo: 'PUT', cuerpo: { ...campos(ventosas), ...extra } });
  assert.equal((await cambiar({ titulo: '  ' })).status, 400);
  assert.equal((await cambiar({ texto: 'x'.repeat(6001) })).status, 400);
  assert.equal((await cambiar({ media_tipo: 'imagen', media_url: 'https://evil.example/a.png' })).status, 400);
  assert.equal((await cambiar({ media_tipo: 'imagen', media_url: '/medios/999999' })).status, 400);
  assert.equal((await cambiar({ media_tipo: 'enlace', media_url: 'https://evil.example/video' })).status, 400);
  assert.equal((await cambiar({ media_tipo: 'iframe', media_url: 'x' })).status, 400);
  const conVideo = await cambiar({ media_tipo: 'enlace', media_url: 'https://youtu.be/dQw4w9WgXcQ' });
  assert.equal(conVideo.status, 200);
  assert.ok((await web()).includes('<iframe src="https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ"'));
  await cambiar({});
});

test('sube una foto, la sirve y la usa en una sección; rechaza ficheros que no son foto ni vídeo', async () => {
  const subida = await pedir('/api/admin/medios', { metodo: 'POST', crudo: PNG });
  assert.equal(subida.status, 201);
  assert.equal(subida.json.data.tipo, 'imagen');
  const { url } = subida.json.data;
  assert.match(url, /^\/medios\/\d+$/);

  const servida = await pedir(url, { sesion: false });
  assert.equal(servida.status, 200);
  assert.equal(servida.cabeceras.get('content-type'), 'image/png');
  assert.equal(servida.cabeceras.get('x-content-type-options'), 'nosniff');
  assert.ok(servida.json.equals(PNG));
  const tramo = await pedir(url, { sesion: false, cabeceras: { Range: 'bytes=0-3' } });
  assert.equal(tramo.status, 206);
  assert.equal(tramo.cabeceras.get('content-range'), `bytes 0-3/${PNG.length}`);
  assert.equal(tramo.json.length, 4);
  assert.equal((await pedir(url, { sesion: false, cabeceras: { Range: 'bytes=9999-' } })).status, 416);
  assert.equal((await pedir('/medios/987654', { sesion: false })).status, 404);

  const franja = await porClave('franja');
  // Decir que es un vídeo cuando es una foto no cuela.
  const mentira = await pedir(`/api/admin/secciones/${franja.id}`, { metodo: 'PUT', cuerpo: { ...campos(franja), media_tipo: 'video', media_url: url } });
  assert.equal(mentira.status, 400);
  const bien = await pedir(`/api/admin/secciones/${franja.id}`, { metodo: 'PUT', cuerpo: { ...campos(franja), media_tipo: 'imagen', media_url: url } });
  assert.equal(bien.status, 200);
  assert.ok((await web()).includes(`<img class="franja__media" src="${url}"`));

  // Una foto HEIC (del iPhone) comparte firma con el MP4 pero no es un vídeo: se rechaza.
  const heic = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypheic'), Buffer.alloc(4), Buffer.from('mif1heic'), Buffer.alloc(16)]);
  assert.equal((await pedir('/api/admin/medios', { metodo: 'POST', crudo: heic })).status, 400);
  const mp4 = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypisom'), Buffer.alloc(4), Buffer.from('isommp42'), Buffer.alloc(16)]);
  assert.equal((await pedir('/api/admin/medios', { metodo: 'POST', crudo: mp4 })).json.data.tipo, 'video');
  const avif = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypmif1'), Buffer.alloc(4), Buffer.from('avifmiaf'), Buffer.alloc(16)]);
  assert.equal((await pedir('/api/admin/medios', { metodo: 'POST', crudo: avif })).json.data.tipo, 'imagen');
  // Un cambio lanzado desde otra web se rechaza aunque lleve la sesión.
  const ajeno = await pedir('/api/admin/medios', { metodo: 'POST', crudo: PNG, cabeceras: { 'Sec-Fetch-Site': 'cross-site' } });
  assert.equal(ajeno.status, 403);

  const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
  assert.equal((await pedir('/api/admin/medios', { metodo: 'POST', crudo: svg })).status, 400);
  const html = Buffer.from('<!doctype html><html><body><script>alert(1)</script></body></html>');
  assert.equal((await pedir('/api/admin/medios', { metodo: 'POST', crudo: html })).status, 400);
});

test('cambiar un precio en el panel cambia la web, el catálogo y lo que se cobra', async () => {
  const antes = (await pedir('/api/admin/precios')).json.data.productos;
  assert.equal(antes.find((p) => p.id === 'shiatsu-75').precio_cent, 5500);
  assert.match(await web(), /tarifa__precio">55\s€/);

  const cambio = await pedir('/api/admin/precios', { metodo: 'PUT', cuerpo: { precios: [{ id: 'shiatsu-75', precio_cent: 6250 }] } });
  assert.equal(cambio.status, 200);
  const info = (await pedir('/api/info', { sesion: false })).json.data;
  assert.equal(info.productos.find((p) => p.id === 'shiatsu-75').precio_cent, 6250);
  assert.equal(info.productos.find((p) => p.id === 'camilla-60').precio_cent, 6000);
  assert.match(await web(), /62,50\s€/);

  const compra = await pedir('/api/pedidos', {
    metodo: 'POST', sesion: false,
    cuerpo: { nombre: 'Ana', email: 'ana@ejemplo.test', lineas: [{ id: 'shiatsu-75', cantidad: 2 }], total_visto: 12500 },
  });
  assert.equal(compra.status, 201);
  // Un carrito abierto con el precio antiguo no se cobra al precio nuevo sin avisar.
  const antiguo = await pedir('/api/pedidos', {
    metodo: 'POST', sesion: false,
    cuerpo: { nombre: 'Ana', email: 'ana@ejemplo.test', lineas: [{ id: 'shiatsu-75', cantidad: 2 }], total_visto: 11000 },
  });
  assert.equal(antiguo.status, 409);
  assert.equal(sesionesStripe.at(-1).line_items[0].price_data.unit_amount, 6250);
  const { rows } = await db.query('SELECT total_cent FROM pedidos ORDER BY id DESC LIMIT 1');
  assert.equal(rows[0].total_cent, 12500);
});

test('rechaza precios absurdos o de productos inventados', async () => {
  const poner = (precios) => pedir('/api/admin/precios', { metodo: 'PUT', cuerpo: { precios } });
  assert.equal((await poner([{ id: 'shiatsu-75', precio_cent: 0 }])).status, 400);
  assert.equal((await poner([{ id: 'shiatsu-75', precio_cent: 55.5 }])).status, 400);
  assert.equal((await poner([{ id: 'shiatsu-75', precio_cent: 99_999_999 }])).status, 400);
  assert.equal((await poner([{ id: 'masaje-gratis', precio_cent: 100 }])).status, 400);
  assert.equal((await poner([])).status, 400);
});

test('el correo y el teléfono de contacto salen de los ajustes', async () => {
  const mal = await pedir('/api/admin/ajustes', { metodo: 'PUT', cuerpo: { email_contacto: 'no-es-correo' } });
  assert.equal(mal.status, 400);
  await pedir('/api/admin/ajustes', { metodo: 'PUT', cuerpo: { email_contacto: 'hola@pausatzen.test', telefono_salon: '+34 600 00 00 00' } });
  const html = await web();
  assert.ok(html.includes('<a href="mailto:hola@pausatzen.test">hola@pausatzen.test</a>'));
  assert.ok(html.includes('<a href="tel:+34600000000">(+34) 600 00 00 00</a>'));
});

test('el administrador añade un tratamiento nuevo: sale en la web con su precio, se reserva y se regala', async () => {
  const alta = (cuerpo) => pedir('/api/admin/tratamientos', { metodo: 'POST', cuerpo });
  const bueno = { nombre: 'Reflexología <b>podal</b>', duracion: 45, precio_cent: 4000, descripcion: 'Masaje de pies.\n\nSegundo párrafo.' };
  // Solo con sesión, y con datos razonables.
  assert.equal((await pedir('/api/admin/tratamientos', { metodo: 'POST', cuerpo: bueno, sesion: false })).status, 401);
  assert.equal((await alta({ ...bueno, nombre: 'x' })).status, 400);
  assert.equal((await alta({ ...bueno, duracion: 47 })).status, 400);
  assert.equal((await alta({ ...bueno, duracion: 300 })).status, 400);
  assert.equal((await alta({ ...bueno, precio_cent: 0 })).status, 400);

  const creado = await alta(bueno);
  assert.equal(creado.status, 201);
  const [tratamiento] = creado.json.data.tratamientos;
  assert.deepEqual(
    { nombre: tratamiento.nombre, duracion_min: tratamiento.duracion_min, servicio: tratamiento.servicio, producto: tratamiento.producto },
    { nombre: bueno.nombre, duracion_min: 45, servicio: `extra-${tratamiento.id}`, producto: `extra-${tratamiento.id}-sesion` },
  );
  assert.ok(creado.json.data.productos.some((p) => p.id === tratamiento.producto && p.precio_cent === 4000));

  // En la web: ficha propia (con el nombre escapado), su tarifa y su botón de elegir.
  const html = await web();
  const ficha = html.slice(html.indexOf(`id="ficha-${tratamiento.servicio}"`));
  assert.ok(ficha.includes('<h3>Reflexología &lt;b&gt;podal&lt;/b&gt;</h3>') && !html.includes('<b>podal</b>'));
  assert.ok(ficha.includes('<p class="ficha__duracion">45 minutos</p>') && ficha.includes('Masaje de pies.'));
  assert.match(ficha, new RegExp(`Sesión de 45 min</span></div>\\s*<span class="tarifa__precio">40\\s€</span>\\s*<button[^>]*data-producto="${tratamiento.producto}"`));
  // La ficha se edita en el panel como las demás, pero no se borra desde ahí.
  const seccion = await porClave(`ficha-${tratamiento.servicio}`);
  assert.equal(seccion.nombre, 'Ficha · tratamiento añadido');
  assert.equal((await pedir(`/api/admin/secciones/${seccion.id}`, { metodo: 'DELETE' })).status, 400);

  // En la reserva: aparece entre los masajes y admite cita con su duración (y solo con ella).
  const info = (await pedir('/api/info', { sesion: false })).json.data;
  assert.deepEqual(info.servicios.find((s) => s.id === tratamiento.servicio), { id: tratamiento.servicio, nombre: bueno.nombre, duraciones: [45], extra: true });
  const dia = (n) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
  let libre = null;
  for (let n = 2; n < 12 && !libre; n += 1) {
    const { huecos } = (await pedir(`/api/disponibilidad?fecha=${dia(n)}&servicio=${tratamiento.servicio}&duracion=45`, { sesion: false })).json.data;
    if (huecos.length > 0) libre = { fecha: dia(n), hora: huecos[0] };
  }
  assert.ok(libre, 'hay algún hueco en los próximos días');
  const cita = { ...libre, servicio: tratamiento.servicio, nombre: 'Lola', telefono: '611000009' };
  assert.equal((await pedir('/api/citas', { metodo: 'POST', cuerpo: { ...cita, duracion: 60 }, sesion: false })).status, 400);
  assert.equal((await pedir('/api/citas', { metodo: 'POST', cuerpo: { ...cita, duracion: 45 }, sesion: false })).status, 201);

  // Se puede regalar: el vale lleva su masaje, su duración y su precio.
  const vale = await pedir('/api/vales', { metodo: 'POST', sesion: false, cuerpo: { producto: tratamiento.producto, es_regalo: true, para: 'Mikel', nombre: 'Ana', email: 'ana@ejemplo.test' } });
  assert.equal(vale.status, 201);
  // (Con el pago online activo la respuesta lleva a la pasarela: el enlace del vale se toma del panel.)
  const { token } = (await pedir('/api/admin/vales')).json.data.vales.find((v) => v.producto_id === tratamiento.producto);
  const estado = (await pedir(`/api/vales/estado?t=${token}`, { sesion: false })).json.data;
  assert.deepEqual(
    { servicio: estado.servicio, servicio_nombre: estado.servicio_nombre, duracion: estado.duracion, precio_cent: estado.precio_cent },
    { servicio: tratamiento.servicio, servicio_nombre: bueno.nombre, duracion: 45, precio_cent: 4000 },
  );

  // Su precio se cambia en la lista de precios, como los demás.
  const precio = await pedir('/api/admin/precios', { metodo: 'PUT', cuerpo: { precios: [{ id: tratamiento.producto, precio_cent: 4500 }] } });
  assert.equal(precio.status, 200);
  assert.match(await web(), /tarifa__precio">45\s€/);

  // Al quitarlo desaparece de la web y de la reserva; el panel conserva su nombre para las citas dadas.
  const baja = await pedir(`/api/admin/tratamientos/${tratamiento.id}`, { metodo: 'DELETE' });
  assert.equal(baja.status, 200);
  assert.deepEqual(baja.json.data.tratamientos, []);
  assert.deepEqual(baja.json.data.nombres.map((n) => n.nombre), [bueno.nombre]);
  assert.ok(!(await web()).includes(`ficha-${tratamiento.servicio}`));
  const despues = (await pedir('/api/info', { sesion: false })).json.data;
  assert.ok(!despues.servicios.some((s) => s.extra) && !despues.productos.some((p) => p.extra));
  assert.equal((await pedir('/api/citas', { metodo: 'POST', cuerpo: { ...cita, duracion: 45, hora: '09:00' }, sesion: false })).status, 400);
  assert.equal((await pedir(`/api/admin/tratamientos/${tratamiento.id}`, { metodo: 'DELETE' })).status, 404);
});

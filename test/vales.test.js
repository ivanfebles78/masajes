import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { conectarBD, prepararBD } from '../src/db.js';
import { horarioPorTramos } from './ayuda.js';
import { crearNotificador } from '../src/notificaciones.js';
import { crearApp } from '../src/app.js';
import { IDIOMAS, TEXTOS, traducir, fechaLargaEn, fechaCortaEn, mesEn } from '../public/js/textos.js';

// Lunes 23-11-2026 a las 09:00, hora peninsular.
const AHORA = new Date('2026-11-23T08:00:00Z');
const CLAVE = 'clave-de-pruebas-1';
const silencio = { info() {}, warn() {}, error() {} };

let db;
let servidor;
let base;
let cookie = '';
const correos = [];

async function pedir(ruta, { metodo = 'GET', cuerpo, sesion = false } = {}) {
  const respuesta = await fetch(base + ruta, {
    method: metodo,
    headers: { ...(cuerpo ? { 'Content-Type': 'application/json' } : {}), ...(sesion ? { Cookie: cookie } : {}) },
    body: cuerpo ? JSON.stringify(cuerpo) : undefined,
  });
  const tipo = respuesta.headers.get('content-type') ?? '';
  return { status: respuesta.status, json: tipo.includes('json') ? await respuesta.json() : await respuesta.text() };
}

const COMPRADOR = { nombre: 'Ana Compradora', email: 'ana@ejemplo.test' };
const pedirVale = (extra) => pedir('/api/vales', { metodo: 'POST', cuerpo: { ...COMPRADOR, ...extra } });
const tokenDe = (r) => new URL(r.json.data.url, base).searchParams.get('t');
const estadoDe = async (token) => (await pedir(`/api/vales/estado?t=${token}`)).json.data;
const reservar = (extra) => pedir('/api/citas', {
  metodo: 'POST',
  cuerpo: { servicio: 'shiatsu', duracion: 75, nombre: 'Marta', telefono: '611000001', ...extra },
});

async function valeDelPanel(token) {
  const { vales } = (await pedir('/api/admin/vales', { sesion: true })).json.data;
  return vales.find((v) => v.token === token);
}

before(async () => {
  const env = { NODE_ENV: 'test', ADMIN_PASSWORD: CLAVE };
  db = await conectarBD(env);
  await prepararBD(db, env);
  await horarioPorTramos(db);
  const notificador = crearNotificador({
    env: { RESEND_API_KEY: 're_prueba', MAIL_FROM: 'PausatZen <citas@ejemplo.test>' },
    fetchImpl: async (_url, opciones) => {
      correos.push(JSON.parse(opciones.body));
      return new Response('{"id":"x"}', { status: 200 });
    },
    log: silencio,
  });
  servidor = crearApp({
    db, notificador, secretoSesion: 'x'.repeat(40), limitar: false, ahora: () => AHORA, urlBase: 'https://pausatzen.test',
  }).listen(0);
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

/* ---------- Idiomas ---------- */
test('los tres idiomas tienen todos los textos y las mismas variables', () => {
  const claves = Object.keys(TEXTOS.es);
  const variables = (texto) => [...texto.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');
  for (const idioma of IDIOMAS) {
    for (const clave of claves) {
      assert.ok(TEXTOS[idioma][clave], `falta «${clave}» en ${idioma}`);
      assert.equal(variables(TEXTOS[idioma][clave]), variables(TEXTOS.es[clave]), `variables de «${clave}» en ${idioma}`);
    }
    assert.deepEqual(Object.keys(TEXTOS[idioma]).filter((c) => !claves.includes(c)), [], `claves de más en ${idioma}`);
    assert.equal(traducir(idioma, 'dias').split(',').length, 7);
    assert.equal(traducir(idioma, 'cal.iniciales').split(',').length, 7);
  }
  assert.equal(traducir('fr', 'nav.reservar'), 'Reservar');
  assert.equal(traducir('en', 'minutos', { n: 75 }), '75 minutes');
  assert.equal(fechaLargaEn('en', '2026-12-08'), 'Tuesday 8 December');
  assert.equal(fechaLargaEn('eu', '2026-12-08'), 'asteartea, abenduaren 8a');
  assert.equal(fechaLargaEn('eu', '2026-12-11'), 'ostirala, abenduaren 11');
  assert.equal(mesEn('eu', 2026, 12), '2026ko abendua');
  assert.equal(mesEn('eu', 2025, 1), '2025eko urtarrila');
  assert.equal(fechaCortaEn('eu', '2027-06-08'), '2027/06/08');
});

test('la web se sirve en español, inglés y euskera con su contenido traducido', async () => {
  const es = (await pedir('/')).json;
  const en = (await pedir('/en')).json;
  const eu = (await pedir('/eu')).json;
  assert.ok(es.includes('<html lang="es">') && es.includes('Manos que <em>escuchan</em> al cuerpo.'));
  assert.ok(en.includes('<html lang="en">') && en.includes('Hands that <em>listen</em> to the body.'));
  assert.ok(eu.includes('<html lang="eu">') && eu.includes('Gorputza <em>entzuten</em> duten eskuak.'));
  assert.ok(en.includes('Booking policy.') && en.includes('Confirm appointment') && en.includes('75-minute session'));
  assert.ok(eu.includes('Erreserba-politika.') && eu.includes('Baieztatu hitzordua') && eu.includes('75 minutuko saioa'));
  // Selector de idioma y enlaces alternativos para buscadores.
  // Sin banderas: cada idioma se nombra con sus siglas.
  assert.ok(es.includes('<a href="/en" lang="en" hreflang="en" title="English">ENG</a>'));
  assert.ok(en.includes('<a href="/en" lang="en" hreflang="en" title="English" aria-current="true">ENG</a>'));
  assert.ok(es.includes('>ESP</a>') && es.includes('>EUS</a>') && !es.includes('class="bandera"'));
  assert.ok(es.includes('<link rel="alternate" hreflang="eu" href="https://pausatzen.test/eu">'));
  assert.equal((await pedir('/fr')).status, 404);
});

test('la web ya no tiene ventosas ni carrito, y el nombre lleva la hoja y el signo +', async () => {
  const html = (await pedir('/')).json;
  assert.ok(!html.includes('id="ventosas"') && !html.includes('Ventosas.'));
  assert.ok(!html.includes('carrito'));
  assert.ok(html.includes('<span class="marca__hoja" aria-hidden="true"></span>'));
  assert.ok(html.includes('Pausa<span class="marca__t">+</span>Zen'));
  assert.ok(html.includes('<span class="solo-lector">PausatZen</span>'));
  assert.ok(!html.includes('marca__sello'));
  assert.ok(html.includes('data-producto="shiatsu-75"') && html.includes('id="elegir"'));
});

test('una sección sin traducir se muestra en español, y la traducción se edita desde el panel', async () => {
  const crear = await pedir('/api/admin/secciones', {
    metodo: 'POST', sesion: true,
    cuerpo: { antetitulo: '', titulo: 'Novedades de invierno', texto: 'Texto solo en español.', media_tipo: '', media_url: '', visible: true },
  });
  const { id } = crear.json.data;
  assert.ok((await pedir('/en')).json.includes('Novedades de invierno'));

  const base0 = { antetitulo: '', titulo: 'Novedades de invierno', texto: 'Texto solo en español.', media_tipo: '', media_url: '', visible: true };
  const guardar = await pedir(`/api/admin/secciones/${id}`, {
    metodo: 'PUT', sesion: true,
    cuerpo: { ...base0, traducciones: { en: { antetitulo: '', titulo: 'Winter news <b>', texto: 'English text.' }, eu: { antetitulo: '', titulo: '', texto: '' } } },
  });
  assert.equal(guardar.status, 200);
  const en = (await pedir('/en')).json;
  assert.ok(en.includes('Winter news &lt;b&gt;') && en.includes('English text.') && !en.includes('Novedades de invierno'));
  assert.ok((await pedir('/eu')).json.includes('Novedades de invierno'));
  assert.ok((await pedir('/')).json.includes('Novedades de invierno'));
  const lista = (await pedir('/api/admin/secciones', { sesion: true })).json.data.secciones;
  assert.deepEqual(lista.find((s) => s.id === id).traducciones, { en: { antetitulo: '', titulo: 'Winter news <b>', texto: 'English text.' } });
  await pedir(`/api/admin/secciones/${id}`, { metodo: 'DELETE', sesion: true });
});

/* ---------- Vales regalo ---------- */
test('pedir un vale regalo lo crea pendiente de pago, sin revelar el código', async () => {
  const r = await pedirVale({ producto: 'shiatsu-75', es_regalo: true, para: 'Lucía Regalada', mensaje: 'Feliz cumple', idioma: 'eu' });
  assert.equal(r.status, 201);
  const token = tokenDe(r);
  assert.match(token, /^[0-9a-f]{48}$/);
  const vale = await estadoDe(token);
  assert.deepEqual(vale, {
    estado: 'pendiente', codigo: null, producto: 'shiatsu-75', servicio: 'shiatsu', duracion: 75, sesiones: 1, usadas: 0,
    precio_cent: 5500, para: 'Lucía Regalada', mensaje: 'Feliz cumple', idioma: 'eu', valido_hasta: null,
    caducidad: 'seis_meses', pagoOnline: false,
  });
  // Sin Stripe configurado, la dirección es la página propia del vale.
  assert.equal(r.json.data.url, `/vale?t=${token}`);
  assert.equal((await pedir('/vale?t=' + token)).status, 200);
});

test('valida la solicitud de vale', async () => {
  assert.equal((await pedirVale({ producto: 'masaje-gratis', para: 'X Y' })).status, 400);
  assert.equal((await pedirVale({ producto: 'shiatsu-75', para: '' })).status, 400);
  // Hace falta un correo o un teléfono: solo falla si faltan los dos.
  const sinContacto = await pedirVale({ producto: 'shiatsu-75', para: 'Lucía', email: '' });
  assert.equal(sinContacto.status, 400);
  assert.equal(sinContacto.json.campo, 'email');
  assert.equal((await pedirVale({ producto: 'shiatsu-75', para: 'Lucía', email: 'no-es-correo' })).status, 400);
  assert.equal((await pedirVale({ producto: 'shiatsu-75', para: 'Lucía', email: '', telefono: '123' })).status, 400);
  assert.equal((await pedirVale({ producto: 'shiatsu-75', para: 'Lucía', web: 'http://spam' })).status, 400);
  assert.equal((await pedir('/api/vales/estado?t=nada')).status, 404);
  assert.equal((await pedir(`/api/vales/estado?t=${'a'.repeat(48)}`)).status, 404);
});

test('solo el administrador confirma el pago; entonces hay código, validez y correo', async () => {
  const token = tokenDe(await pedirVale({ producto: 'camilla-90', es_regalo: true, para: 'Íñigo' }));
  assert.equal((await pedir('/api/admin/vales')).status, 401);
  const delPanel = await valeDelPanel(token);
  assert.equal(delPanel.estado, 'pendiente');
  assert.equal((await pedir(`/api/admin/vales/${delPanel.id}/pagado`, { metodo: 'POST' })).status, 401);

  const enviados = correos.length;
  assert.equal((await pedir(`/api/admin/vales/${delPanel.id}/pagado`, { metodo: 'POST', sesion: true })).status, 200);
  // Marcarlo dos veces no reenvía el correo.
  assert.equal((await pedir(`/api/admin/vales/${delPanel.id}/pagado`, { metodo: 'POST', sesion: true })).status, 404);
  assert.equal(correos.length, enviados + 1);
  assert.deepEqual(correos.at(-1).to, ['ana@ejemplo.test']);
  assert.ok(correos.at(-1).text.includes(`https://pausatzen.test/vale?t=${token}`));

  const vale = await estadoDe(token);
  assert.equal(vale.estado, 'pagado');
  assert.match(vale.codigo, /^PZ-[A-Z2-9]{6}$/);
  assert.equal(vale.codigo, delPanel.codigo);
  assert.equal(vale.valido_hasta, '2027-05-23'); // seis meses desde «hoy»
});

test('un vale pedido solo con teléfono se crea y, al pagarse, se avisa por WhatsApp simulado', async () => {
  const r = await pedirVale({ producto: 'camilla-60', es_regalo: true, para: 'Nerea', email: '', telefono: '612 111 222' });
  assert.equal(r.status, 201);
  const token = tokenDe(r);
  const delPanel = await valeDelPanel(token);
  assert.equal(delPanel.comprador_telefono, '+34612111222');
  assert.equal(delPanel.comprador_email, '');
  const enviados = correos.length;
  assert.equal((await pedir(`/api/admin/vales/${delPanel.id}/pagado`, { metodo: 'POST', sesion: true })).status, 200);
  // No hay correo al que escribir.
  assert.equal(correos.length, enviados);
  const vale = await estadoDe(token);
  assert.equal(vale.estado, 'pagado');
  assert.equal(vale.caducidad, 'seis_meses');
  assert.equal(vale.valido_hasta, '2027-05-23');
  // Con correo y teléfono también se admite.
  assert.equal((await pedirVale({ producto: 'camilla-60', para: 'Nerea', telefono: '612111222' })).status, 201);
});

test('el código del vale se usa al reservar: una vez para una sesión, y solo para su masaje', async () => {
  const token = tokenDe(await pedirVale({ producto: 'shiatsu-75', es_regalo: true, para: 'Marta' }));
  const { id, codigo } = await valeDelPanel(token);

  // Sin pago confirmado todavía no sirve.
  const sinPagar = await reservar({ fecha: '2026-12-01', hora: '09:00', vale: codigo });
  assert.equal(sinPagar.status, 400);
  assert.equal(sinPagar.json.campo, 'vale');
  await pedir(`/api/admin/vales/${id}/pagado`, { metodo: 'POST', sesion: true });

  assert.equal((await reservar({ fecha: '2026-12-01', hora: '09:00', vale: 'PZ-ZZZZZZ' })).status, 400);
  assert.equal((await reservar({ fecha: '2026-12-01', hora: '09:00', vale: 'no es un código' })).status, 400);
  // Otro masaje distinto al del vale.
  const otro = await reservar({ fecha: '2026-12-01', hora: '09:00', servicio: 'camilla', duracion: 60, vale: codigo });
  assert.equal(otro.status, 400);
  // Fecha posterior a la caducidad.
  await pedir('/api/admin/ajustes', { metodo: 'PUT', sesion: true, cuerpo: { max_dias: 365 } });
  const caducado = await reservar({ fecha: '2027-06-01', hora: '09:00', vale: codigo });
  assert.equal(caducado.status, 400);
  assert.match(caducado.json.error, /caduca el 23\/05\/2027/);

  // En minúsculas y sin el prefijo también vale.
  const buena = await reservar({ fecha: '2026-12-01', hora: '09:00', vale: ` ${codigo.slice(3).toLowerCase()} ` });
  assert.equal(buena.status, 201);
  assert.equal((await estadoDe(token)).usadas, 1);
  // Otra hora libre del mismo día (tras el shiatsu de las 9:00 se puede desde las 10:30).
  const agotado = await reservar({ fecha: '2026-12-01', hora: '10:30', vale: codigo, telefono: '611000002' });
  assert.equal(agotado.status, 400);
  assert.match(agotado.json.error, /ya se ha usado/);

  const citas = (await pedir('/api/admin/citas?desde=2026-12-01&hasta=2026-12-01', { sesion: true })).json.data.citas;
  assert.equal(citas.find((c) => c.hora === '09:00').vale, codigo);

  // Si se cancela la cita, el vale vuelve a estar disponible.
  await pedir(`/api/admin/citas/${citas.find((c) => c.hora === '09:00').id}/cancelar`, { metodo: 'POST', sesion: true });
  assert.equal((await estadoDe(token)).usadas, 0);
  // Sin código, la reserva funciona como siempre.
  assert.equal((await reservar({ fecha: '2026-12-01', hora: '09:00', telefono: '611000003' })).status, 201);
});

test('un bono de camilla para uno mismo sirve para sus sesiones y caduca a los 3 meses del pago', async () => {
  const r = await pedirVale({ producto: 'camilla-bono-3', es_regalo: false, para: 'se ignora' });
  const token = tokenDe(r);
  const delPanel = await valeDelPanel(token);
  assert.equal(delPanel.para, 'Ana Compradora');
  assert.equal(delPanel.sesiones, 3);
  assert.equal(delPanel.duracion_min, 60);
  assert.equal((await estadoDe(token)).caducidad, 'tres_meses');
  await pedir(`/api/admin/vales/${delPanel.id}/pagado`, { metodo: 'POST', sesion: true });
  // «Hoy» es 23-11-2026: tres meses desde el pago.
  assert.equal((await estadoDe(token)).valido_hasta, '2027-02-23');
  assert.ok(correos.at(-1).text.includes('Válido hasta el 23/02/2027.'));
  const cita = (extra) => reservar({ servicio: 'camilla', duracion: 60, vale: delPanel.codigo, ...extra });
  // Pasada la caducidad no sirve (el máximo de días ya se amplió a 365 en la prueba anterior).
  const tarde = await cita({ fecha: '2027-02-24', hora: '09:00', telefono: '611000010' });
  assert.equal(tarde.status, 400);
  assert.equal(tarde.json.campo, 'vale');
  assert.equal((await cita({ fecha: '2026-12-02', hora: '09:00', telefono: '611000011' })).status, 201);
  assert.equal((await cita({ fecha: '2026-12-03', hora: '09:00', telefono: '611000012' })).status, 201);
  assert.equal((await cita({ fecha: '2027-02-23', hora: '09:00', telefono: '611000013' })).status, 201);
  assert.equal((await cita({ fecha: '2026-12-09', hora: '09:00', telefono: '611000014' })).status, 400);
  const vale = await estadoDe(token);
  assert.equal(vale.usadas, 3);
  // Usarlo no mueve la caducidad.
  assert.equal(vale.valido_hasta, '2027-02-23');
});

test('un bono de shiatsu no tiene fecha al pagarse: caduca a los 3 meses de la primera cita reservada', async () => {
  const token = tokenDe(await pedirVale({ producto: 'shiatsu-bono-3', es_regalo: false }));
  const { id, codigo } = await valeDelPanel(token);
  assert.equal((await estadoDe(token)).caducidad, 'primera_sesion');
  await pedir(`/api/admin/vales/${id}/pagado`, { metodo: 'POST', sesion: true });
  const pagado = await estadoDe(token);
  assert.equal(pagado.estado, 'pagado');
  assert.equal(pagado.valido_hasta, null);
  assert.equal(pagado.caducidad, 'primera_sesion');
  assert.ok(correos.at(-1).text.includes('Caduca a los 3 meses de la primera sesión.'));

  const cita = (extra) => reservar({ vale: codigo, ...extra });
  // Un intento fallido (hueco inexistente) no pone en marcha el plazo.
  assert.equal((await cita({ fecha: '2026-12-15', hora: '09:10', telefono: '611000020' })).status, 409);
  assert.equal((await estadoDe(token)).valido_hasta, null);

  // Sin fecha de caducidad todavía, la primera cita puede ser dentro de muchos meses.
  assert.equal((await cita({ fecha: '2027-08-16', hora: '09:00', telefono: '611000020' })).status, 201);
  assert.equal((await estadoDe(token)).valido_hasta, '2027-11-16');
  // La segunda cita no mueve el plazo, y fuera de él ya no se puede reservar.
  assert.equal((await cita({ fecha: '2027-09-01', hora: '09:00', telefono: '611000021' })).status, 201);
  assert.equal((await estadoDe(token)).valido_hasta, '2027-11-16');
  const fuera = await cita({ fecha: '2027-11-17', hora: '09:00', telefono: '611000022' });
  assert.equal(fuera.status, 400);
  assert.match(fuera.json.error, /caduca el 16\/11\/2027/);
  assert.equal((await cita({ fecha: '2027-11-16', hora: '09:00', telefono: '611000022' })).status, 201);
  assert.equal((await estadoDe(token)).usadas, 3);
});

test('los bonos de 5 sesiones siguen la misma regla de caducidad que los de 3', async () => {
  const pagar = async (producto) => {
    const token = tokenDe(await pedirVale({ producto, es_regalo: false }));
    const { id, sesiones } = await valeDelPanel(token);
    await pedir(`/api/admin/vales/${id}/pagado`, { metodo: 'POST', sesion: true });
    const { caducidad, valido_hasta: validoHasta } = await estadoDe(token);
    return [sesiones, caducidad, validoHasta];
  };
  assert.deepEqual(await pagar('shiatsu-bono-5'), [5, 'primera_sesion', null]);
  assert.deepEqual(await pagar('camilla-bono-5'), [5, 'tres_meses', '2027-02-23']);
  assert.deepEqual(await pagar('camilla-90'), [1, 'seis_meses', '2027-05-23']);
});

test('un vale cancelado deja de servir', async () => {
  const token = tokenDe(await pedirVale({ producto: 'shiatsu-75', es_regalo: true, para: 'Cancelada' }));
  const { id, codigo } = await valeDelPanel(token);
  await pedir(`/api/admin/vales/${id}/pagado`, { metodo: 'POST', sesion: true });
  assert.equal((await pedir(`/api/admin/vales/${id}/cancelar`, { metodo: 'POST', sesion: true })).status, 200);
  assert.equal((await pedir(`/api/admin/vales/${id}/cancelar`, { metodo: 'POST', sesion: true })).status, 404);
  const vale = await estadoDe(token);
  assert.equal(vale.estado, 'cancelado');
  assert.equal(vale.codigo, null);
  assert.equal((await reservar({ fecha: '2026-12-10', hora: '09:00', vale: codigo, telefono: '611000030' })).status, 400);
});

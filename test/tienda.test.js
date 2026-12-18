import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { conectarBD, prepararBD } from '../src/db.js';
import { horarioPorTramos } from './ayuda.js';
import { crearNotificador } from '../src/notificaciones.js';
import { crearPagos } from '../src/pagos.js';
import { crearApp } from '../src/app.js';

const silencio = { info() {}, warn() {}, error() {} };
const CLIENTE = { nombre: 'Ana Compradora', email: 'ana@ejemplo.test' };

let db;
let servidor;
let base;
let servidorSinPagos;
let baseSinPagos;
const correos = [];
const sesionesCreadas = [];
const pagadas = new Set();
const caducadas = [];
// Si se define, se ejecuta al cerrar una sesión (para simular que Stripe falla).
let alCaducar = null;

// Stripe simulado: registra lo que se le pide y deja decidir qué sesiones están pagadas.
const stripeFalso = {
  checkout: {
    sessions: {
      async create(parametros) {
        const id = `cs_test_${String(sesionesCreadas.length + 1).padStart(12, '0')}`;
        sesionesCreadas.push({ id, parametros });
        return { id, url: `https://checkout.stripe.test/pagar/${id}` };
      },
      async retrieve(id) {
        const creada = sesionesCreadas.find((s) => s.id === id);
        const importe = creada.parametros.line_items.reduce((t, l) => t + l.quantity * l.price_data.unit_amount, 0);
        return {
          id, payment_status: pagadas.has(id) ? 'paid' : 'unpaid', amount_total: importe, currency: 'eur',
          client_reference_id: creada.parametros.client_reference_id ?? null,
        };
      },
      async expire(id) {
        if (alCaducar) await alCaducar(id);
        caducadas.push(id);
      },
    },
  },
  webhooks: {
    constructEvent(cuerpo, firma, secreto) {
      if (firma !== `firma-valida-${secreto}`) throw new Error('firma incorrecta');
      return JSON.parse(cuerpo.toString('utf8'));
    },
  },
};

async function pedir(ruta, { metodo = 'GET', cuerpo, cabeceras = {}, origen = base } = {}) {
  const crudo = typeof cuerpo === 'string';
  const respuesta = await fetch(origen + ruta, {
    method: metodo,
    headers: { ...(cuerpo ? { 'Content-Type': 'application/json' } : {}), ...cabeceras },
    body: cuerpo ? (crudo ? cuerpo : JSON.stringify(cuerpo)) : undefined,
  });
  return { status: respuesta.status, json: await respuesta.json() };
}

const comprar = (lineas, extra = {}) =>
  pedir('/api/pedidos', { metodo: 'POST', cuerpo: { ...CLIENTE, lineas, ...extra } });

const avisoStripe = (tipo, objeto, firma = 'firma-valida-whsec_prueba') =>
  pedir('/api/stripe/webhook', {
    metodo: 'POST',
    cuerpo: JSON.stringify({ type: tipo, data: { object: objeto } }),
    cabeceras: { 'stripe-signature': firma },
  });

before(async () => {
  const env = { NODE_ENV: 'test', ADMIN_PASSWORD: 'clave-de-pruebas-1' };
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
  const comun = { db, notificador, secretoSesion: 'x'.repeat(40), limitar: false };
  const pagos = crearPagos({ env: { STRIPE_WEBHOOK_SECRET: 'whsec_prueba' }, cliente: stripeFalso });
  servidor = crearApp({ ...comun, pagos, urlBase: 'https://pausatzen.test' }).listen(0);
  base = `http://127.0.0.1:${servidor.address().port}`;
  servidorSinPagos = crearApp(comun).listen(0);
  baseSinPagos = `http://127.0.0.1:${servidorSinPagos.address().port}`;
});

after(async () => {
  servidor.close();
  servidorSinPagos.close();
  await db.cerrar();
});

test('la web publica el catálogo con los precios del programa', async () => {
  const { productos, pagoOnline } = (await pedir('/api/info')).json.data;
  assert.equal(pagoOnline, true);
  const precio = Object.fromEntries(productos.map((p) => [p.id, p.precio_cent]));
  assert.deepEqual(precio, {
    'shiatsu-75': 5500,
    'shiatsu-bono-3': 15000,
    'shiatsu-bono-5': 25000,
    'camilla-60': 6000,
    'camilla-90': 8000,
    'camilla-bono-3': 15500,
    'camilla-bono-5': 27000,
  });
  assert.equal((await pedir('/api/info', { origen: baseSinPagos })).json.data.pagoOnline, false);
});

test('sin clave de Stripe el pago online responde que no está disponible', async () => {
  const r = await pedir('/api/pedidos', {
    metodo: 'POST', origen: baseSinPagos, cuerpo: { ...CLIENTE, lineas: [{ id: 'shiatsu-75', cantidad: 1 }] },
  });
  assert.equal(r.status, 503);
});

test('un carrito con varios productos crea el pedido con los precios del catálogo', async () => {
  const r = await comprar(
    [{ id: 'shiatsu-75', cantidad: 2 }, { id: 'camilla-bono-3', cantidad: 1 }],
    // Un precio enviado por el navegador se ignora: manda el catálogo del servidor.
    { precio_cent: 1, total_cent: 1 },
  );
  assert.equal(r.status, 201);
  const { id, parametros } = sesionesCreadas.at(-1);
  assert.equal(r.json.data.url, `https://checkout.stripe.test/pagar/${id}`);
  assert.equal(parametros.mode, 'payment');
  assert.equal(parametros.customer_email, 'ana@ejemplo.test');
  assert.equal(parametros.success_url, 'https://pausatzen.test/pago-ok?sesion={CHECKOUT_SESSION_ID}');
  assert.deepEqual(parametros.line_items.map((l) => [l.quantity, l.price_data.unit_amount, l.price_data.currency]), [
    [2, 5500, 'eur'],
    [1, 15500, 'eur'],
  ]);
  const { rows } = await db.query('SELECT total_cent, estado, codigo FROM pedidos WHERE stripe_sesion = $1', [id]);
  assert.equal(rows[0].total_cent, 26500);
  assert.equal(rows[0].estado, 'pendiente');
  assert.match(rows[0].codigo, /^PZ-[A-Z2-9]{6}$/);
});

test('rechaza carritos vacíos, productos inventados, cantidades absurdas y datos incompletos', async () => {
  assert.equal((await comprar([])).status, 400);
  assert.equal((await comprar([{ id: 'masaje-gratis', cantidad: 1 }])).status, 400);
  assert.equal((await comprar([{ id: 'shiatsu-75', cantidad: 0 }])).status, 400);
  assert.equal((await comprar([{ id: 'shiatsu-75', cantidad: 99 }])).status, 400);
  assert.equal((await comprar([{ id: 'shiatsu-75', cantidad: 1 }, { id: 'shiatsu-75', cantidad: 1 }])).status, 400);
  assert.equal((await comprar([{ id: 'shiatsu-75', cantidad: 1 }], { email: 'no-es-correo' })).status, 400);
  assert.equal((await comprar([{ id: 'shiatsu-75', cantidad: 1 }], { nombre: '' })).status, 400);
});

test('el pedido no se da por pagado hasta que Stripe lo confirma', async () => {
  await comprar([{ id: 'shiatsu-bono-5', cantidad: 1 }]);
  const { id } = sesionesCreadas.at(-1);
  const antes = await pedir(`/api/pedidos/estado?sesion=${id}`);
  assert.equal(antes.json.data.estado, 'pendiente');
  assert.equal(correos.length, 0);

  pagadas.add(id);
  const despues = await pedir(`/api/pedidos/estado?sesion=${id}`);
  assert.equal(despues.json.data.estado, 'pagado');
  assert.equal(despues.json.data.total_cent, 25000);
  assert.equal(correos.length, 1);
  assert.deepEqual(correos[0].to, ['ana@ejemplo.test']);
  assert.match(correos[0].subject, /^Pago recibido · pedido PZ-/);
  assert.ok(correos[0].text.includes('1 × Shiatsu Zen · bono de 5 sesiones: 250,00'));

  // Consultar otra vez no reenvía el correo.
  await pedir(`/api/pedidos/estado?sesion=${id}`);
  assert.equal(correos.length, 1);
});

test('el aviso de Stripe marca el pedido como pagado una sola vez y exige firma válida', async () => {
  await comprar([{ id: 'camilla-90', cantidad: 1 }], { es_regalo: true, regalo_para: 'Marta', regalo_mensaje: 'Feliz cumple' });
  const { id } = sesionesCreadas.at(-1);
  const enviados = correos.length;

  const cobrado = { id, payment_status: 'paid', amount_total: 8000, currency: 'eur' };
  const falso = await avisoStripe('checkout.session.completed', cobrado, 'firma-falsa');
  assert.equal(falso.status, 400);
  assert.equal((await pedir(`/api/pedidos/estado?sesion=${id}`)).json.data.estado, 'pendiente');

  const sinCobrar = await avisoStripe('checkout.session.completed', { ...cobrado, payment_status: 'unpaid' });
  assert.equal(sinCobrar.status, 200);
  assert.equal((await pedir(`/api/pedidos/estado?sesion=${id}`)).json.data.estado, 'pendiente');

  // Un aviso con un importe distinto al del pedido no lo da por pagado.
  assert.equal((await avisoStripe('checkout.session.completed', { ...cobrado, amount_total: 100 })).status, 200);
  assert.equal((await pedir(`/api/pedidos/estado?sesion=${id}`)).json.data.estado, 'pendiente');

  assert.equal((await avisoStripe('checkout.session.completed', cobrado)).status, 200);
  assert.equal((await avisoStripe('checkout.session.completed', cobrado)).status, 200);
  assert.equal((await pedir(`/api/pedidos/estado?sesion=${id}`)).json.data.estado, 'pagado');
  assert.equal(correos.length, enviados + 1);
  assert.ok(correos.at(-1).text.includes('Es un regalo para Marta'));
});

test('una sesión de pago caducada cancela el pedido', async () => {
  await comprar([{ id: 'camilla-60', cantidad: 1 }]);
  const { id } = sesionesCreadas.at(-1);
  await avisoStripe('checkout.session.expired', { id });
  assert.equal((await pedir(`/api/pedidos/estado?sesion=${id}`)).json.data.estado, 'cancelado');

  // Si aun así el cobro llega más tarde, el dinero recibido no se pierde de vista.
  const enviados = correos.length;
  await avisoStripe('checkout.session.async_payment_succeeded', { id, payment_status: 'paid', amount_total: 6000, currency: 'eur' });
  assert.equal((await pedir(`/api/pedidos/estado?sesion=${id}`)).json.data.estado, 'pagado');
  assert.equal(correos.length, enviados + 1);
});

test('si Stripe falla al iniciar el pago, el pedido se descarta y los textos se limpian', async () => {
  const original = stripeFalso.checkout.sessions.create;
  stripeFalso.checkout.sessions.create = async () => { throw new Error('Stripe caído'); };
  const r = await comprar([{ id: 'shiatsu-75', cantidad: 1 }], { nombre: 'Fallo\u0000 Stripe' });
  stripeFalso.checkout.sessions.create = original;
  assert.equal(r.status, 502);
  const { rows } = await db.query("SELECT nombre, estado, stripe_sesion FROM pedidos WHERE nombre LIKE 'Fallo%'");
  assert.deepEqual(rows, [{ nombre: 'Fallo Stripe', estado: 'cancelado', stripe_sesion: null }]);
});

test('la consulta de estado valida la referencia y no inventa pedidos', async () => {
  assert.equal((await pedir('/api/pedidos/estado?sesion=hola')).status, 400);
  assert.equal((await pedir('/api/pedidos/estado?sesion=cs_test_999999999999')).status, 404);
});

test('el administrador ve los pedidos con sus líneas', async () => {
  const login = await fetch(`${base}/api/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ usuario: 'admin', clave: 'clave-de-pruebas-1' }),
  });
  const cookie = login.headers.getSetCookie().map((g) => g.split(';')[0]).join('; ');
  assert.equal((await pedir('/api/admin/pedidos')).status, 401);
  const lista = await pedir('/api/admin/pedidos', { cabeceras: { Cookie: cookie } });
  assert.equal(lista.status, 200);
  const regalo = lista.json.data.pedidos.find((p) => p.es_regalo);
  assert.equal(regalo.estado, 'pagado');
  assert.equal(regalo.regalo_para, 'Marta');
  assert.deepEqual(regalo.lineas, [{ nombre: 'Masaje en camilla · sesión de 90 min', cantidad: 1 }]);
  assert.match(regalo.creado, /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/);
});

/* ---------- Vales pagados por Bizum (Stripe) ---------- */
const URL_VALE = /^https:\/\/pausatzen\.test\/vale\?t=([0-9a-f]{48})$/;
const pedirVale = (extra = {}, origen = base) => pedir('/api/vales', {
  metodo: 'POST', origen, cuerpo: { ...CLIENTE, producto: 'shiatsu-75', es_regalo: true, para: 'Lucía Regalada', ...extra },
});
const pagarVale = (t, origen = base) => pedir('/api/vales/pagar', { metodo: 'POST', cuerpo: { t }, origen });
const estadoDeVale = async (token) => (await pedir(`/api/vales/estado?t=${token}`)).json.data;
const tokenDe = (sesion) => URL_VALE.exec(sesion.parametros.success_url)[1];
const valeEnBD = async (token) =>
  (await db.query('SELECT id, estado, stripe_sesion, precio_cent FROM vales WHERE token = $1', [token])).rows[0];
const cobrado = (id, extra = {}) => ({ id, payment_status: 'paid', amount_total: 5500, currency: 'eur', ...extra });

/** Pide un vale con el pago online activo y devuelve su token y la sesión de Stripe abierta. */
async function valeConPagoAbierto(extra) {
  const r = await pedirVale(extra);
  assert.equal(r.status, 201);
  const sesion = sesionesCreadas.at(-1);
  return { token: tokenDe(sesion), sesion, url: r.json.data.url };
}

async function sesionDeAdmin() {
  const login = await fetch(`${base}/api/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ usuario: 'admin', clave: 'clave-de-pruebas-1' }),
  });
  return { Cookie: login.headers.getSetCookie().map((g) => g.split(';')[0]).join('; ') };
}

test('con el pago online activo, pedir un vale abre el pago por Bizum y guarda la sesión', async () => {
  const { token, sesion, url } = await valeConPagoAbierto();
  assert.equal(url, `https://checkout.stripe.test/pagar/${sesion.id}`);
  const { parametros } = sesion;
  assert.equal(parametros.mode, 'payment');
  assert.deepEqual(parametros.allowed_payment_method_types, ['bizum']);
  assert.equal(parametros.customer_email, 'ana@ejemplo.test');
  // El importe lo pone el servidor con el precio del catálogo.
  assert.deepEqual(parametros.line_items.map((l) => [l.quantity, l.price_data.unit_amount, l.price_data.currency]), [[1, 5500, 'eur']]);
  // Tanto si paga como si lo deja, vuelve a la página de su vale.
  assert.equal(parametros.success_url, `https://pausatzen.test/vale?t=${token}`);
  assert.equal(parametros.cancel_url, parametros.success_url);

  const guardado = await valeEnBD(token);
  assert.equal(guardado.estado, 'pendiente');
  assert.equal(guardado.stripe_sesion, sesion.id);
  assert.equal(parametros.client_reference_id, `vale-${guardado.id}`);

  const vale = await estadoDeVale(token);
  assert.equal(vale.estado, 'pendiente');
  assert.equal(vale.codigo, null);
  assert.equal(vale.pagoOnline, true);
  assert.equal(vale.caducidad, 'seis_meses');
});

test('un vale pedido solo con teléfono abre el pago sin correo de cliente', async () => {
  const { sesion, token } = await valeConPagoAbierto({ email: '', telefono: '612 111 222' });
  assert.ok(!('customer_email' in sesion.parametros));
  assert.deepEqual(sesion.parametros.allowed_payment_method_types, ['bizum']);
  assert.equal((await valeEnBD(token)).stripe_sesion, sesion.id);
});

test('sin pago online el vale se crea igual y lleva a su propia página', async () => {
  const creadas = sesionesCreadas.length;
  const r = await pedirVale({}, baseSinPagos);
  assert.equal(r.status, 201);
  assert.match(r.json.data.url, /^\/vale\?t=[0-9a-f]{48}$/);
  assert.equal(sesionesCreadas.length, creadas);
  const token = r.json.data.url.split('=')[1];
  assert.equal((await valeEnBD(token)).stripe_sesion, null);
  // Y no se puede pagar online desde ahí.
  assert.equal((await pagarVale(token, baseSinPagos)).status, 503);
  assert.equal((await pedir(`/api/vales/estado?t=${token}`, { origen: baseSinPagos })).json.data.pagoOnline, false);
});

test('si Stripe falla al abrir el pago, el vale queda creado y se puede pagar después', async () => {
  const original = stripeFalso.checkout.sessions.create;
  stripeFalso.checkout.sessions.create = async () => { throw new Error('Stripe caído'); };
  const r = await pedirVale();
  stripeFalso.checkout.sessions.create = original;
  assert.equal(r.status, 201);
  const token = /^\/vale\?t=([0-9a-f]{48})$/.exec(r.json.data.url)[1];
  assert.equal((await valeEnBD(token)).stripe_sesion, null);
  const pago = await pagarVale(token);
  assert.equal(pago.status, 200);
  assert.equal(pago.json.data.url, `https://checkout.stripe.test/pagar/${sesionesCreadas.at(-1).id}`);
  assert.equal((await valeEnBD(token)).stripe_sesion, sesionesCreadas.at(-1).id);
});

test('la página del vale pregunta a Stripe: cobrado, pasa a pagado, enseña el código y avisa una vez', async () => {
  const { token, sesion } = await valeConPagoAbierto();
  const enviados = correos.length;
  assert.equal((await estadoDeVale(token)).estado, 'pendiente');
  assert.equal(correos.length, enviados);

  pagadas.add(sesion.id);
  const vale = await estadoDeVale(token);
  assert.equal(vale.estado, 'pagado');
  assert.match(vale.codigo, /^PZ-[A-Z2-9]{6}$/);
  assert.match(vale.valido_hasta, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(correos.length, enviados + 1);
  assert.equal(correos.at(-1).subject, `Tu vale ${vale.codigo} está listo`);
  assert.ok(correos.at(-1).text.includes(`https://pausatzen.test/vale?t=${token}`));

  // Consultar otra vez no reenvía el correo ni cambia nada.
  assert.deepEqual(await estadoDeVale(token), vale);
  assert.equal(correos.length, enviados + 1);
});

test('un cobro cuyo importe o moneda no coincide no confirma el vale', async () => {
  const { token, sesion } = await valeConPagoAbierto();
  const enviados = correos.length;
  assert.equal((await avisoStripe('checkout.session.completed', cobrado(sesion.id, { amount_total: 100 }))).status, 200);
  assert.equal((await avisoStripe('checkout.session.completed', cobrado(sesion.id, { currency: 'usd' }))).status, 200);
  assert.equal((await estadoDeVale(token)).estado, 'pendiente');

  // Lo mismo al consultar: Stripe dice «pagada», pero por 55 € cuando el vale vale otra cosa.
  await db.query('UPDATE vales SET precio_cent = 6000 WHERE token = $1', [token]);
  pagadas.add(sesion.id);
  const vale = await estadoDeVale(token);
  assert.equal(vale.estado, 'pendiente');
  assert.equal(vale.codigo, null);
  assert.equal(correos.length, enviados);
});

test('el aviso de Stripe también confirma vales: una sola vez, con firma válida y solo si está cobrado', async () => {
  const { token, sesion } = await valeConPagoAbierto();
  const enviados = correos.length;
  assert.equal((await avisoStripe('checkout.session.completed', cobrado(sesion.id), 'firma-falsa')).status, 400);
  assert.equal((await avisoStripe('checkout.session.completed', cobrado(sesion.id, { payment_status: 'unpaid' }))).status, 200);
  assert.equal((await estadoDeVale(token)).estado, 'pendiente');

  assert.equal((await avisoStripe('checkout.session.completed', cobrado(sesion.id))).status, 200);
  assert.equal((await avisoStripe('checkout.session.completed', cobrado(sesion.id))).status, 200);
  const vale = await estadoDeVale(token);
  assert.equal(vale.estado, 'pagado');
  assert.match(vale.codigo, /^PZ-[A-Z2-9]{6}$/);
  assert.equal(correos.length, enviados + 1);
  assert.match(correos.at(-1).subject, /^Tu vale PZ-/);
});

test('el Bizum que se confirma más tarde (pago asíncrono) también paga el vale', async () => {
  const { token, sesion } = await valeConPagoAbierto();
  await avisoStripe('checkout.session.async_payment_succeeded', cobrado(sesion.id));
  assert.equal((await estadoDeVale(token)).estado, 'pagado');
});

test('volver a pagar cierra la sesión anterior y abre otra', async () => {
  const { token, sesion: primera } = await valeConPagoAbierto();
  const r = await pagarVale(token);
  assert.equal(r.status, 200);
  const segunda = sesionesCreadas.at(-1);
  assert.notEqual(segunda.id, primera.id);
  assert.equal(r.json.data.url, `https://checkout.stripe.test/pagar/${segunda.id}`);
  assert.ok(caducadas.includes(primera.id));
  assert.ok(!caducadas.includes(segunda.id));
  assert.deepEqual(segunda.parametros.allowed_payment_method_types, ['bizum']);
  assert.equal(segunda.parametros.client_reference_id, primera.parametros.client_reference_id);
  assert.equal((await valeEnBD(token)).stripe_sesion, segunda.id);
  assert.equal((await estadoDeVale(token)).estado, 'pendiente');

  // Solo se paga un vale que exista y esté pendiente.
  assert.equal((await pagarVale('nada')).status, 404);
  assert.equal((await pagarVale('a'.repeat(48))).status, 404);
  assert.equal((await pedir('/api/vales/pagar', { metodo: 'POST', cuerpo: { t: 123 } })).status, 404);
  pagadas.add(segunda.id);
  assert.equal((await estadoDeVale(token)).estado, 'pagado');
  assert.equal((await pagarVale(token)).status, 404);
});

test('pagar una sesión antigua ya sustituida también confirma el vale, por su referencia', async () => {
  const { token, sesion: antigua } = await valeConPagoAbierto();
  assert.equal((await pagarVale(token)).status, 200);
  const nueva = sesionesCreadas.at(-1);
  const { id } = await valeEnBD(token);
  const enviados = correos.length;

  // Sin referencia, o con una que no es de un vale, la sesión antigua no se reconoce.
  await avisoStripe('checkout.session.completed', cobrado(antigua.id));
  await avisoStripe('checkout.session.completed', cobrado(antigua.id, { client_reference_id: `vale-${id} OR 1=1` }));
  await avisoStripe('checkout.session.completed', cobrado(antigua.id, { client_reference_id: 'PZ-ABCDEF' }));
  assert.equal((await estadoDeVale(token)).estado, 'pendiente');
  // Con la referencia de este vale pero otro importe, tampoco.
  await avisoStripe('checkout.session.completed', cobrado(antigua.id, { client_reference_id: `vale-${id}`, amount_total: 100 }));
  assert.equal((await estadoDeVale(token)).estado, 'pendiente');

  assert.equal((await avisoStripe('checkout.session.completed', cobrado(antigua.id, { client_reference_id: `vale-${id}` }))).status, 200);
  const vale = await estadoDeVale(token);
  assert.equal(vale.estado, 'pagado');
  assert.match(vale.codigo, /^PZ-[A-Z2-9]{6}$/);
  assert.equal(correos.length, enviados + 1);
  // La sesión nueva sigue siendo la guardada; ya no hay nada que pagar.
  assert.equal((await valeEnBD(token)).stripe_sesion, nueva.id);
  assert.equal((await pagarVale(token)).status, 404);
});

test('si la sesión anterior ya estaba cobrada, volver a pagar confirma el vale en vez de cobrar otra vez', async () => {
  const { token, sesion } = await valeConPagoAbierto();
  pagadas.add(sesion.id);
  const creadas = sesionesCreadas.length;
  const cerradas = caducadas.length;
  const enviados = correos.length;
  const r = await pagarVale(token);
  assert.equal(r.status, 200);
  assert.equal(r.json.data.url, `https://pausatzen.test/vale?t=${token}`);
  assert.equal(sesionesCreadas.length, creadas);
  assert.equal(caducadas.length, cerradas);
  assert.equal((await valeEnBD(token)).estado, 'pagado');
  assert.equal(correos.length, enviados + 1);
  assert.equal((await pagarVale(token)).status, 404);
});

test('si la sesión anterior no se puede cerrar, no se abre un segundo pago', async () => {
  const { token, sesion } = await valeConPagoAbierto();
  const creadas = sesionesCreadas.length;
  alCaducar = async () => { throw new Error('Stripe no deja cerrar la sesión'); };
  const r = await pagarVale(token);
  assert.equal(r.status, 502);
  assert.equal(sesionesCreadas.length, creadas);
  assert.deepEqual(await valeEnBD(token).then((v) => [v.estado, v.stripe_sesion]), ['pendiente', sesion.id]);

  // No se dejaba cerrar porque se estaba pagando justo entonces: se da por bueno.
  alCaducar = async (id) => { pagadas.add(id); throw new Error('La sesión ya está completada'); };
  const pagado = await pagarVale(token);
  alCaducar = null;
  assert.equal(pagado.status, 200);
  assert.equal(pagado.json.data.url, `https://pausatzen.test/vale?t=${token}`);
  assert.equal(sesionesCreadas.length, creadas);
  assert.equal((await estadoDeVale(token)).estado, 'pagado');
});

test('cancelar un vale o marcarlo pagado desde el panel cierra su pago abierto en Stripe', async () => {
  const cabeceras = await sesionDeAdmin();
  const delPanel = async (token) => {
    const { vales } = (await pedir('/api/admin/vales', { cabeceras })).json.data;
    return vales.find((v) => v.token === token);
  };

  const cancelado = await valeConPagoAbierto();
  const idCancelado = (await delPanel(cancelado.token)).id;
  assert.ok(!caducadas.includes(cancelado.sesion.id));
  assert.equal((await pedir(`/api/admin/vales/${idCancelado}/cancelar`, { metodo: 'POST', cabeceras })).status, 200);
  assert.ok(caducadas.includes(cancelado.sesion.id));
  assert.equal((await pedir(`/api/admin/vales/${idCancelado}/cancelar`, { metodo: 'POST', cabeceras })).status, 404);
  // Un cobro que llegue después no resucita el vale cancelado.
  await avisoStripe('checkout.session.completed', cobrado(cancelado.sesion.id));
  const vale = await estadoDeVale(cancelado.token);
  assert.equal(vale.estado, 'cancelado');
  assert.equal(vale.codigo, null);

  const enMano = await valeConPagoAbierto();
  const idEnMano = (await delPanel(enMano.token)).id;
  const enviados = correos.length;
  assert.equal((await pedir(`/api/admin/vales/${idEnMano}/pagado`, { metodo: 'POST', cabeceras })).status, 200);
  assert.ok(caducadas.includes(enMano.sesion.id));
  assert.equal((await estadoDeVale(enMano.token)).estado, 'pagado');
  assert.equal(correos.length, enviados + 1);
  // Aunque Stripe no deje cerrar la sesión, la acción del panel se completa.
  const otro = await valeConPagoAbierto();
  alCaducar = async () => { throw new Error('Stripe caído'); };
  const r = await pedir(`/api/admin/vales/${(await delPanel(otro.token)).id}/cancelar`, { metodo: 'POST', cabeceras });
  alCaducar = null;
  assert.equal(r.status, 200);
  assert.equal((await estadoDeVale(otro.token)).estado, 'cancelado');
});

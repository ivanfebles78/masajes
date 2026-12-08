# PausatZen · web y citas online

Web de un salón de masajes en Estella-Lizarra con reserva de citas online y panel de
administración. Node 20+ · Express 5 · PostgreSQL · sin paso de compilación.

## Qué hace

- **Dos masajes**: Shiatsu Zen (75 min) y masaje en camilla (60 o 90 min).
- **Editor web en el panel**: cada sección de la página (título, contenido,
  foto o vídeo) se edita desde `/admin/` → Web y se publica al guardar. Se
  pueden añadir secciones propias, colocarlas, reordenarlas, ocultarlas y
  borrarlas. Las fotos y los vídeos subidos se guardan en la base de datos.
- **Precios editables**: `/admin/` → Precios. Cambian en la web, en el carrito
  y en lo que se cobra.
- **Tres idiomas**: español (`/`), inglés (`/en`) y euskera (`/eu`). Los textos
  fijos están en `public/js/textos.js`; el contenido de cada sección se traduce
  desde el panel (lo que falte se muestra en español).
- **Regalar o reservar**: el botón «Elegir» de cada tarifa ofrece regalarlo (se
  crea un vale regalo) o ir al agendador. Los bonos se regalan o se compran
  para uno mismo.
- **Vales regalo**: nacen pendientes de pago; cuando el administrador marca el
  pago en `/admin/` → Vales, el comprador puede descargar el vale (imagen con
  el nombre de quien lo disfruta) y su código sirve, de forma opcional, al
  reservar. Un bono admite tantas reservas como sesiones. Validez: 6 meses
  (`MESES_VALIDEZ` en `src/vales.js`). El cobro por Bizum está pendiente de decidir.
- **Reserva en 5 pasos**: masaje → día → turno (mañana/tarde) → hora → datos.
  El cliente nunca ve la ocupación de un día entero: solo los huecos del turno
  que pide. Si no quedan, se le ofrece el otro turno u otro día.
- **Datos del cliente**: nombre y teléfono y/o correo. Sin pago por adelantado.
- **Avisos al confirmar**: correo real por Resend; WhatsApp o SMS (lo elige el
  cliente) de momento **simulados**: se escriben en el log y quedan registrados.
- **Panel `/admin/`**: citas por día (con cancelación), horario semanal por
  turnos, días cerrados, datos del salón y cambio de contraseña.

### Cómo se calculan los huecos

Dentro de cada turno, los huecos se encadenan desde el inicio de cada tramo
libre según la duración pedida. Con el turno de mañana vacío (9:00–13:30):

- 90 min → 9:00, 10:30, 12:00
- 60 min → 9:00, 10:00, 11:00, 12:00

Hay tres turnos (mañana, mediodía y tarde) cuyo rango define el administrador
para cada día. Los turnos seguidos forman una jornada continua: los huecos se
encadenan a lo largo de toda ella y cada turno muestra los que empiezan dentro
de su rango, aunque el masaje termine en el turno siguiente.

Si ya hay una cita de 60 min a las 9:00, lo siguiente empieza a las 10:00, de
modo que las citas quedan pegadas y no se pierde tiempo entre ellas.

## Desarrollo local

```bash
npm install
npm start        # http://localhost:4330
npm test
```

Sin `DATABASE_URL` se usa un Postgres embebido en memoria (PGlite): los datos se
pierden al reiniciar. Para conservarlos, define `PGLITE_DIR=./pgdata` o apunta
`DATABASE_URL` a un Postgres real. Variables en `.env.example`.

## Despliegue en Railway

1. Crea un proyecto desde este repositorio (usa el `Dockerfile`).
2. Añade un servicio **PostgreSQL** y referencia su `DATABASE_URL` en la app.
3. Variables de la app:

| Variable | Obligatoria | Para qué |
|----------|-------------|----------|
| `NODE_ENV=production` | sí | cookies seguras y proxy de Railway |
| `DATABASE_URL` | sí | conexión a PostgreSQL |
| `SESSION_SECRET` | sí | firma de la sesión (32+ caracteres aleatorios) |
| `RESEND_API_KEY` | para el correo | clave de Resend |
| `MAIL_FROM` | para el correo | remitente verificado, p. ej. `Salón <citas@tudominio.es>` |
| `PGSSL=true` | solo si la BD exige SSL | conexión externa a Postgres |
| `STRIPE_SECRET_KEY` | para cobrar online | clave secreta de Stripe (`sk_test_…` para pruebas, `sk_live_…` en real) |
| `STRIPE_WEBHOOK_SECRET` | recomendada | secreto `whsec_…` del webhook de Stripe |
| `PUBLIC_URL` | no | dirección pública si no es la de Railway (dominio propio) |
| `ADMIN_PASSWORD` | sí (primer arranque) | contraseña inicial del usuario `admin`; se guarda hasheada |

El esquema se crea solo al arrancar. Sin `RESEND_API_KEY`/`MAIL_FROM` los
correos **no se envían** (quedan como «simulado» en el panel).

### Activar el pago con Stripe

1. En Stripe, copia la clave secreta (Desarrolladores → Claves de API) y ponla
   en `STRIPE_SECRET_KEY`. Empieza con la de **modo de prueba**.
2. Crea un webhook (Desarrolladores → Webhooks) hacia
   `https://TU-DOMINIO/api/stripe/webhook` con los eventos
   `checkout.session.completed`, `checkout.session.async_payment_succeeded` y
   `checkout.session.expired`; copia su secreto en `STRIPE_WEBHOOK_SECRET`.
3. Prueba una compra con la tarjeta de prueba `4242 4242 4242 4242`.

Sin `STRIPE_SECRET_KEY` la tienda muestra los precios y el carrito, pero el
botón de pagar queda desactivado.

## Administración

Usuario `admin`. La contraseña inicial se toma de la variable `ADMIN_PASSWORD`
la primera vez que arranca (no está en el repositorio) y se guarda con bcrypt.
Una vez creado el usuario puedes borrar la variable. Se cambia en Ajustes, y
cambiarla cierra el resto de sesiones abiertas.

## Pendiente

- Proveedor real de WhatsApp/SMS (el punto de enganche es
  `enviarMensajeMovil` en `src/notificaciones.js`).
- Aviso al cliente cuando el administrador cancela una cita.
- Los pagos online no están enlazados con las citas ni se descuentan sesiones
  de los bonos: el administrador lo comprueba en la pestaña Pedidos.
- Textos legales (privacidad/RGPD) y datos reales del salón (nombre, dirección
  y teléfono se editan en Ajustes).

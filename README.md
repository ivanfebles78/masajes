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
- **Vales regalo y Bizum**: el vale nace pendiente de pago. Con Stripe
  configurado se paga al momento por **Bizum** (Stripe Checkout) y, en cuanto
  Stripe confirma el cobro, el comprador puede descargar el vale y recibe un
  aviso con el enlace (al correo y/o al teléfono que dejó). Sin Stripe, o para
  pagos en mano, el administrador marca el pago en `/admin/` → Vales. El código
  sirve, de forma opcional, al reservar; un bono admite tantas reservas como
  sesiones.
- **Caducidad** (`src/vales.js`): bonos de shiatsu, 3 meses desde la primera
  sesión reservada; bonos de camilla, 3 meses desde el pago; sesiones sueltas,
  6 meses.
- **Reserva en 4 pasos**: masaje → día → hora → datos. Al elegir un día se ven
  todas las horas libres de ese día. Debajo, la **política de reservas** va en
  un desplegable.
- **Datos del cliente**: nombre, teléfono y un comentario opcional. Sin pago
  por adelantado. Quien tenga dudas puede pedir **que le llamen**: la petición
  aparece en `/admin/` → Citas.
- **Avisos**: confirmación por WhatsApp y **recordatorio 24 horas antes**. De
  momento el WhatsApp está **simulado** (se escribe en el log y queda
  registrado) hasta contratar un proveedor; el correo sale por Resend.
- **Para empresas**: sección al final de la web con el dosier descargable
  (`public/docs/pausatzen-empresas.pdf`).
- **Panel `/admin/`**: citas por día (con cancelación y comentarios), llamadas
  pendientes, vales, editor web, precios, horario semanal, **calendario del
  mes** para dar a un día concreto un horario propio o cerrarlo, días cerrados,
  datos del salón y cambio de contraseña.

### Cómo se calculan los huecos

El administrador define tres tramos (mañana, mediodía y tarde) para cada día de
la semana, y puede cambiarlos para una fecha concreta desde el calendario. Los
tramos seguidos forman una jornada continua (p. ej. 9:00–19:00).

Después de cada masaje se reservan **30 minutos de limpieza** de la sala
(ajuste «Limpieza de la sala» en `/admin/` → Ajustes). Los huecos se encadenan
desde el inicio de cada tramo libre con paso «duración + limpieza»:

- Shiatsu de 75 min, día vacío de 9:00 a 19:00 → 9:00, 10:45, 12:30, 14:15,
  16:00 y 17:45.
- Con una cita de 90 min a las 9:00, lo siguiente empieza a las 11:00.
- Con una cita a las 10:30, antes solo cabe un masaje de 60 min a las 9:00.

El último masaje puede terminar justo a la hora de cierre.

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

### Activar el pago por Bizum (Stripe)

1. En Stripe, activa **Bizum** como método de pago (Configuración → Métodos de
   pago) y copia la clave secreta (Desarrolladores → Claves de API) en
   `STRIPE_SECRET_KEY`. Empieza con la de **modo de prueba**.
2. Crea un webhook (Desarrolladores → Webhooks) hacia
   `https://TU-DOMINIO/api/stripe/webhook` con los eventos
   `checkout.session.completed`, `checkout.session.async_payment_succeeded` y
   `checkout.session.expired`; copia su secreto en `STRIPE_WEBHOOK_SECRET`.
3. `STRIPE_METODOS_VALE` (opcional) cambia los métodos admitidos; por defecto
   `bizum`. Para aceptar también tarjeta: `bizum,card`.

Sin `STRIPE_SECRET_KEY` los vales siguen funcionando con confirmación manual
del pago desde el panel.

## Administración

Usuario `admin`. La contraseña inicial se toma de la variable `ADMIN_PASSWORD`
la primera vez que arranca (no está en el repositorio) y se guarda con bcrypt.
Una vez creado el usuario puedes borrar la variable. Se cambia en Ajustes, y
cambiarla cierra el resto de sesiones abiertas.

## Pendiente

- Proveedor real de WhatsApp/SMS (el punto de enganche es
  `enviarMensajeMovil` en `src/notificaciones.js`).
- Aviso al cliente cuando el administrador cancela una cita.
- Textos legales (privacidad/RGPD) y datos reales del salón (nombre, dirección
  y teléfono se editan en Ajustes).

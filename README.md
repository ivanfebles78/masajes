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

Cada día abre de un tirón, de su hora de apertura a la de cierre (por defecto,
de lunes a jueves de 9:00 a 19:30, los viernes hasta las 19:00 y los sábados de 9:00 a 13:30). El
administrador cambia esas horas en el horario semanal o, para una fecha
concreta, desde el calendario. El tramo del día se guarda en la fila `manana`
de `horario` / `horario_fechas`; las filas `mediodia` y `tarde` quedan de cuando
el día se partía en tres turnos y ya no se usan.

Las horas se ofrecen en una rejilla (en punto y a y media por defecto) y cada una se
comprueba contra la cita anterior y la siguiente con una **matriz de limpieza**:
los minutos que necesita la sala según qué masaje acaba y cuál empieza.

| Anterior ↓ / siguiente → | Shiatsu 75 | Camilla 60 | Camilla 90 |
|---|---|---|---|
| Shiatsu 75 | 15 | 45 | 45 |
| Camilla 60 | 30 | 60 | 60 |
| Camilla 90 | 30 | 30 | 30 |

La separación de inicio a inicio es «duración del anterior + limpieza» (p. ej.
shiatsu → camilla: 75 + 45 = 120 min) y se admite justo en el límite. La matriz,
el intervalo de la rejilla y la limpieza tras el último masaje del día se
cambian en `/admin/` → Ajustes → «Tiempos de limpieza y preparación», sin
redesplegar. La limpieza nunca se guarda: se calcula con las citas de cada
momento. Cambiar los tiempos no toca las citas ya reservadas; el panel avisa de
las que quedan demasiado juntas.

- Un solo motor (`src/motor.js`, sin acceso a datos) sirve a la web, al panel,
  al alta manual y al cambio de hora (`src/servicio.js`).
- `GET /api/disponibilidad?fecha&servicio&duracion` devuelve las horas de
  inicio, el fin de cada una y la zona horaria (`Europe/Madrid`).
- Al reservar o mover una cita se vuelve a validar dentro de una transacción
  con el día bloqueado; si la hora ya no vale, responde 409.
- Los tratamientos añadidos desde el panel entran en la matriz con la limpieza
  por defecto hasta que se les pone la suya.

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
| `WHATSAPP_TOKEN` | para el WhatsApp | token permanente de la API de WhatsApp Business (Meta) |
| `WHATSAPP_PHONE_ID` | para el WhatsApp | identificador del número emisor en Meta |
| `WHATSAPP_AVISOS_A` | no | número que recibe los avisos internos (por defecto, el teléfono del salón) |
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

### Activar WhatsApp (API de WhatsApp Business de Meta)

Sin `WHATSAPP_TOKEN` y `WHATSAPP_PHONE_ID` los WhatsApp quedan «simulados».
Meta solo deja escribir a quien no nos ha escrito antes con **plantillas
aprobadas**, así que hay que darlas de alta tal cual:

1. En [business.facebook.com](https://business.facebook.com) crea (o usa) el
   portfolio empresarial del salón y, en
   [developers.facebook.com](https://developers.facebook.com), una app de tipo
   «Empresa» con el producto **WhatsApp**.
2. Añade un número emisor. Tiene que ser un número que **no** esté en uso en
   la app de WhatsApp normal ni en WhatsApp Business del móvil (o se migra y
   deja de funcionar allí). Lo habitual es una línea nueva solo para avisos.
3. Crea un **usuario del sistema** con permiso `whatsapp_business_messaging` y
   genera su token permanente → `WHATSAPP_TOKEN`. El «Identificador del número
   de teléfono» (no el número) → `WHATSAPP_PHONE_ID`.
4. En WhatsApp Manager → Plantillas de mensajes, crea estas cinco, categoría
   **Utilidad**, idioma **Español (es)** (si eliges otro, ponlo en
   `WHATSAPP_IDIOMA`, p. ej. `es_ES`). El texto se puede retocar; el nombre y
   el número de variables no.

| Nombre | Texto del cuerpo |
|--------|------------------|
| `cita_confirmada` | Hola {{1}}, tu cita en PausatZen está confirmada: {{2}}, {{3}} a las {{4}}. Te esperamos en {{5}}. Si necesitas cambiarla o anularla, avísanos con al menos 24 horas de antelación. |
| `cita_recordatorio` | Hola {{1}}, te recordamos tu cita en PausatZen: {{2}}, {{3}} a las {{4}}. Te esperamos en {{5}}. Si no puedes venir, avísanos cuanto antes. |
| `vale_listo` | Hola {{1}}, hemos confirmado el pago de tu vale de PausatZen. Código: {{2}}. Puedes descargarlo aquí: {{3}} Para reservar, escribe el código al pedir la cita en la web. |
| `salon_nueva_reserva` | Nueva reserva en la web: {{1}}, {{2}}. Cliente: {{3}}. Comentario: {{4}} |
| `salon_vale_pagado` | Vale pagado en la web: {{1}}, {{2}}, código {{3}}. Comprador: {{4}} |

5. Cuando Meta las apruebe, pon las variables en Railway y redespliega. En el
   panel, cada cita muestra si su WhatsApp quedó «enviado», «simulado» o
   «error» (con el motivo que da Meta).

Meta cobra por cada plantilla de utilidad entregada (céntimos por mensaje,
según su tarifa para España). El SMS sigue simulado.

## Administración

Usuario `admin`. La contraseña inicial se toma de la variable `ADMIN_PASSWORD`
la primera vez que arranca (no está en el repositorio) y se guarda con bcrypt.
Una vez creado el usuario puedes borrar la variable. Se cambia en Ajustes, y
cambiarla cierra el resto de sesiones abiertas.

## Pendiente

- Proveedor real de SMS (el punto de enganche es `enviarMensajeMovil` en
  `src/notificaciones.js`; el WhatsApp ya sale por la API de Meta).
- Aviso al cliente cuando el administrador cancela una cita.
- Textos legales (privacidad/RGPD) y datos reales del salón (nombre, dirección
  y teléfono se editan en Ajustes).

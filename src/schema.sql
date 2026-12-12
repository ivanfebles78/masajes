-- Esquema idempotente: se ejecuta en cada arranque.

CREATE TABLE IF NOT EXISTS administradores (
  id             SERIAL PRIMARY KEY,
  usuario        TEXT NOT NULL UNIQUE,
  clave_hash     TEXT NOT NULL,
  version_clave  INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS horario (
  dia_semana  SMALLINT NOT NULL CHECK (dia_semana BETWEEN 1 AND 7),
  turno       TEXT NOT NULL CHECK (turno IN ('manana', 'mediodia', 'tarde')),
  inicio      TEXT NOT NULL,
  fin         TEXT NOT NULL,
  activo      BOOLEAN NOT NULL DEFAULT TRUE,
  PRIMARY KEY (dia_semana, turno)
);

CREATE TABLE IF NOT EXISTS dias_bloqueados (
  id      SERIAL PRIMARY KEY,
  fecha   DATE NOT NULL,
  turno   TEXT CHECK (turno IN ('manana', 'mediodia', 'tarde')),
  motivo  TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS dias_bloqueados_fecha ON dias_bloqueados (fecha);

CREATE TABLE IF NOT EXISTS ajustes (
  clave  TEXT PRIMARY KEY,
  valor  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS citas (
  id         SERIAL PRIMARY KEY,
  fecha      DATE NOT NULL,
  hora       TEXT NOT NULL,
  turno      TEXT NOT NULL CHECK (turno IN ('manana', 'mediodia', 'tarde')),
  servicio   TEXT NOT NULL,
  duracion_min INTEGER NOT NULL CHECK (duracion_min BETWEEN 15 AND 240),
  nombre     TEXT NOT NULL,
  telefono   TEXT,
  email      TEXT,
  canal      TEXT CHECK (canal IN ('whatsapp', 'sms')),
  estado     TEXT NOT NULL DEFAULT 'confirmada' CHECK (estado IN ('confirmada', 'cancelada')),
  creada_en  TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- Red de seguridad: nunca dos citas confirmadas con la misma hora de inicio.
-- Los solapes entre duraciones distintas se evitan con un bloqueo por fecha
-- al crear la cita (ver servicio.js).
CREATE UNIQUE INDEX IF NOT EXISTS citas_hueco_unico
  ON citas (fecha, hora) WHERE estado = 'confirmada';

CREATE TABLE IF NOT EXISTS notificaciones (
  id         SERIAL PRIMARY KEY,
  cita_id    INTEGER NOT NULL REFERENCES citas (id) ON DELETE CASCADE,
  canal      TEXT NOT NULL,
  destino    TEXT NOT NULL,
  estado     TEXT NOT NULL,
  detalle    TEXT NOT NULL DEFAULT '',
  creada_en  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS notificaciones_cita ON notificaciones (cita_id);

CREATE TABLE IF NOT EXISTS pedidos (
  id              SERIAL PRIMARY KEY,
  codigo          TEXT NOT NULL UNIQUE,
  nombre          TEXT NOT NULL,
  email           TEXT NOT NULL,
  telefono        TEXT,
  es_regalo       BOOLEAN NOT NULL DEFAULT FALSE,
  regalo_para     TEXT NOT NULL DEFAULT '',
  regalo_mensaje  TEXT NOT NULL DEFAULT '',
  total_cent      INTEGER NOT NULL CHECK (total_cent > 0),
  estado          TEXT NOT NULL DEFAULT 'pendiente' CHECK (estado IN ('pendiente', 'pagado', 'cancelado')),
  stripe_sesion   TEXT UNIQUE,
  creado_en       TIMESTAMPTZ NOT NULL DEFAULT now(),
  pagado_en       TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS pedidos_creado ON pedidos (creado_en DESC);

CREATE TABLE IF NOT EXISTS pedido_lineas (
  id           SERIAL PRIMARY KEY,
  pedido_id    INTEGER NOT NULL REFERENCES pedidos (id) ON DELETE CASCADE,
  producto_id  TEXT NOT NULL,
  nombre       TEXT NOT NULL,
  precio_cent  INTEGER NOT NULL CHECK (precio_cent > 0),
  cantidad     INTEGER NOT NULL CHECK (cantidad BETWEEN 1 AND 10)
);
CREATE INDEX IF NOT EXISTS pedido_lineas_pedido ON pedido_lineas (pedido_id);

-- Secciones editables de la web. `clave` identifica las que trae la web de
-- serie; las que crea el administrador no tienen. `dentro_de` es la clave de la
-- sección que la contiene (fichas de masaje, recuadro de empresas).
CREATE TABLE IF NOT EXISTS secciones (
  id          SERIAL PRIMARY KEY,
  clave       TEXT UNIQUE,
  tipo        TEXT NOT NULL,
  dentro_de   TEXT,
  antetitulo  TEXT NOT NULL DEFAULT '',
  titulo      TEXT NOT NULL,
  texto       TEXT NOT NULL DEFAULT '',
  media_tipo  TEXT NOT NULL DEFAULT '' CHECK (media_tipo IN ('', 'imagen', 'video', 'enlace')),
  media_url   TEXT NOT NULL DEFAULT '',
  posicion    INTEGER NOT NULL DEFAULT 0,
  visible     BOOLEAN NOT NULL DEFAULT TRUE
);

-- Fotos y vídeos subidos desde el panel.
CREATE TABLE IF NOT EXISTS medios (
  id         SERIAL PRIMARY KEY,
  mime       TEXT NOT NULL,
  datos      BYTEA NOT NULL,
  tamano     INTEGER NOT NULL,
  creado_en  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Tratamientos añadidos desde el panel (el Shiatsu y la camilla son fijos y no
-- están aquí). Los retirados se conservan inactivos para nombrar citas antiguas.
CREATE TABLE IF NOT EXISTS tratamientos (
  id            SERIAL PRIMARY KEY,
  nombre        TEXT NOT NULL,
  duracion_min  INTEGER NOT NULL CHECK (duracion_min BETWEEN 15 AND 240),
  precio_cent   INTEGER NOT NULL CHECK (precio_cent > 0),
  activo        BOOLEAN NOT NULL DEFAULT TRUE,
  creado        TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Precio vigente de cada producto de la tienda (céntimos de euro).
CREATE TABLE IF NOT EXISTS precios (
  producto_id  TEXT PRIMARY KEY,
  precio_cent  INTEGER NOT NULL CHECK (precio_cent > 0)
);

-- Bases de datos creadas antes de existir el turno de mediodía: se rehacen las
-- restricciones para admitirlo (es idempotente).
ALTER TABLE horario DROP CONSTRAINT IF EXISTS horario_turno_check;
ALTER TABLE horario ADD CONSTRAINT horario_turno_check
  CHECK (turno IN ('manana', 'mediodia', 'tarde'));
ALTER TABLE dias_bloqueados DROP CONSTRAINT IF EXISTS dias_bloqueados_turno_check;
ALTER TABLE dias_bloqueados ADD CONSTRAINT dias_bloqueados_turno_check
  CHECK (turno IN ('manana', 'mediodia', 'tarde'));
ALTER TABLE citas DROP CONSTRAINT IF EXISTS citas_turno_check;
ALTER TABLE citas ADD CONSTRAINT citas_turno_check
  CHECK (turno IN ('manana', 'mediodia', 'tarde'));

-- Traducciones de las secciones (inglés y euskera). Lo que falte se muestra en español.
CREATE TABLE IF NOT EXISTS secciones_i18n (
  seccion_id  INTEGER NOT NULL REFERENCES secciones (id) ON DELETE CASCADE,
  idioma      TEXT NOT NULL CHECK (idioma IN ('en', 'eu')),
  antetitulo  TEXT NOT NULL DEFAULT '',
  titulo      TEXT NOT NULL DEFAULT '',
  texto       TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (seccion_id, idioma)
);

-- Vales regalo y bonos. `token` es el secreto del enlace del comprador;
-- `codigo` es lo que se escribe al reservar.
CREATE TABLE IF NOT EXISTS vales (
  id                  SERIAL PRIMARY KEY,
  codigo              TEXT NOT NULL UNIQUE,
  token               TEXT NOT NULL UNIQUE,
  producto_id         TEXT NOT NULL,
  servicio            TEXT NOT NULL,
  duracion_min        INTEGER NOT NULL,
  sesiones            INTEGER NOT NULL CHECK (sesiones BETWEEN 1 AND 20),
  precio_cent         INTEGER NOT NULL CHECK (precio_cent > 0),
  para                TEXT NOT NULL,
  mensaje             TEXT NOT NULL DEFAULT '',
  es_regalo           BOOLEAN NOT NULL DEFAULT TRUE,
  comprador_nombre    TEXT NOT NULL,
  comprador_email     TEXT NOT NULL,
  comprador_telefono  TEXT,
  idioma              TEXT NOT NULL DEFAULT 'es',
  estado              TEXT NOT NULL DEFAULT 'pendiente' CHECK (estado IN ('pendiente', 'pagado', 'cancelado')),
  creado_en           TIMESTAMPTZ NOT NULL DEFAULT now(),
  pagado_en           TIMESTAMPTZ,
  valido_hasta        DATE
);

ALTER TABLE citas ADD COLUMN IF NOT EXISTS vale_id INTEGER REFERENCES vales (id);
CREATE INDEX IF NOT EXISTS citas_vale ON citas (vale_id) WHERE vale_id IS NOT NULL;

-- Reservas: comentario del cliente y marca de recordatorio ya enviado.
ALTER TABLE citas ADD COLUMN IF NOT EXISTS comentario TEXT NOT NULL DEFAULT '';
ALTER TABLE citas ADD COLUMN IF NOT EXISTS recordatorio_en TIMESTAMPTZ;
-- Evento de Google Calendar en el que está anotada la cita (ver src/agenda.js).
ALTER TABLE citas ADD COLUMN IF NOT EXISTS google_evento_id TEXT;

-- Pago por Bizum de un vale: sesión de pago abierta en Stripe.
ALTER TABLE vales ADD COLUMN IF NOT EXISTS stripe_sesion TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS vales_sesion ON vales (stripe_sesion) WHERE stripe_sesion IS NOT NULL;

-- Horario propio de un día concreto (calendario del panel). Si una fecha tiene
-- filas aquí, sustituyen al horario semanal de ese día.
CREATE TABLE IF NOT EXISTS horario_fechas (
  fecha   DATE NOT NULL,
  turno   TEXT NOT NULL CHECK (turno IN ('manana', 'mediodia', 'tarde')),
  inicio  TEXT NOT NULL,
  fin     TEXT NOT NULL,
  activo  BOOLEAN NOT NULL DEFAULT TRUE,
  PRIMARY KEY (fecha, turno)
);

-- Clientes que piden que se les llame.
CREATE TABLE IF NOT EXISTS llamadas (
  id          SERIAL PRIMARY KEY,
  nombre      TEXT NOT NULL,
  telefono    TEXT NOT NULL,
  comentario  TEXT NOT NULL DEFAULT '',
  creada_en   TIMESTAMPTZ NOT NULL DEFAULT now(),
  atendida    BOOLEAN NOT NULL DEFAULT FALSE
);

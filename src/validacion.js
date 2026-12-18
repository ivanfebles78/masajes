// Validación de entradas en el borde del sistema.
import { CANALES, INTERVALOS_VALIDOS, LIMITES, TURNOS } from './config.js';
import { buscarProducto, buscarServicio, productos } from './tratamientos.js';
import { aMinutos, esFechaValida, esHoraValida } from './slots.js';
import { enlaceIncrustable } from './medios.js';
import { PRECIO_MAX_CENT, PRECIO_MIN_CENT } from './catalogo.js';
import { IDIOMAS } from '../public/js/textos.js';

export class ErrorValidacion extends Error {
  constructor(mensaje, campo = null) {
    super(mensaje);
    this.campo = campo;
    this.status = 400;
  }
}

const RE_EMAIL = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}$/;
const RE_TELEFONO = /^\+\d{9,15}$/;

// Se quitan los caracteres de control: Postgres rechaza el NUL y los demás no aportan nada.
const RE_CONTROL = /[\u0000-\u001f\u007f]/g;

function texto(valor) {
  return typeof valor === 'string' ? valor.replace(RE_CONTROL, ' ').trim() : '';
}

/** Devuelve el teléfono en formato +34XXXXXXXXX o null si no es válido. */
export function normalizarTelefono(valor) {
  const limpio = texto(valor).replace(/[\s().-]/g, '');
  if (!limpio) return null;
  const conPrefijo = limpio.startsWith('00') ? `+${limpio.slice(2)}` : limpio;
  const final = /^[6789]\d{8}$/.test(conPrefijo) ? `+34${conPrefijo}` : conPrefijo;
  return RE_TELEFONO.test(final) ? final : null;
}

export function validarFechaTurno(entrada) {
  const fecha = texto(entrada?.fecha);
  const turno = texto(entrada?.turno);
  if (!esFechaValida(fecha)) throw new ErrorValidacion('La fecha no es válida.', 'fecha');
  // El turno es opcional: sin él se consulta el día entero.
  if (turno && !TURNOS.includes(turno)) throw new ErrorValidacion('El turno no es válido.', 'turno');
  return { fecha, turno: turno || null };
}

export function validarServicio(entrada) {
  const servicio = buscarServicio(texto(entrada?.servicio));
  if (!servicio) throw new ErrorValidacion('Elige un tipo de masaje.', 'servicio');
  const duracion = Number(entrada?.duracion);
  if (!servicio.duraciones.includes(duracion)) {
    throw new ErrorValidacion('Esa duración no está disponible para este masaje.', 'duracion');
  }
  return { servicio: servicio.id, duracion };
}

export function validarConsulta(entrada) {
  return { ...validarFechaTurno(entrada), ...validarServicio(entrada) };
}

export function validarCita(cuerpo) {
  const { fecha, turno, servicio, duracion } = validarConsulta(cuerpo);
  const hora = texto(cuerpo?.hora);
  if (!esHoraValida(hora)) throw new ErrorValidacion('La hora no es válida.', 'hora');

  const contacto = validarContacto(cuerpo, { obligatorio: true });
  if (!contacto.telefono) {
    throw new ErrorValidacion('Necesitamos tu teléfono para confirmarte la cita por WhatsApp.', 'telefono');
  }
  return {
    fecha, turno, servicio, duracion, hora,
    ...contacto,
    comentario: validarComentario(cuerpo?.comentario, LIMITE_COMENTARIO),
    vale: validarCodigoDeVale(cuerpo?.vale),
  };
}

const LIMITE_COMENTARIO = 500;
const LIMITE_COMENTARIO_LLAMADA = 200;

function validarComentario(valor, maximo) {
  const comentario = textoLargo(valor);
  if (comentario.length > maximo) {
    throw new ErrorValidacion(`El comentario no puede pasar de ${maximo} caracteres.`, 'comentario');
  }
  return comentario;
}

/** Petición de «que me llamen»: nombre y teléfono obligatorios. */
export function validarLlamada(cuerpo) {
  const { nombre, telefono } = validarContacto(cuerpo, { obligatorio: true });
  if (!telefono) throw new ErrorValidacion('Indica un teléfono al que podamos llamarte.', 'telefono');
  return { nombre, telefono, comentario: validarComentario(cuerpo?.comentario, LIMITE_COMENTARIO_LLAMADA) };
}

const RE_CODIGO_VALE = /^PZ-[A-Z2-9]{6}$/;

/** Código de vale escrito por el cliente, normalizado; null si lo dejó en blanco. */
function validarCodigoDeVale(valor) {
  const limpio = texto(valor).toUpperCase().replace(/\s+/g, '');
  if (!limpio) return null;
  const codigo = limpio.startsWith('PZ-') ? limpio : `PZ-${limpio.replace(/^PZ/, '')}`;
  if (!RE_CODIGO_VALE.test(codigo)) {
    throw new ErrorValidacion('El código del vale no es correcto. Revísalo o déjalo en blanco.', 'vale');
  }
  return codigo;
}

const LIMITE_MENSAJE_VALE = 120;

/** Solicitud de un vale regalo o de un bono para uno mismo. */
export function validarVale(cuerpo) {
  const producto = texto(cuerpo?.producto);
  if (!buscarProducto(producto)) throw new ErrorValidacion('Ese producto no existe.', 'producto');
  const { nombre, telefono, email } = validarContacto(cuerpo, { obligatorio: false });
  if (!email && !telefono) {
    throw new ErrorValidacion('Necesitamos un correo o un teléfono para enviarte el vale.', 'email');
  }
  const esRegalo = cuerpo?.es_regalo !== false;
  const para = esRegalo ? texto(cuerpo?.para).replace(/\s+/g, ' ') : nombre;
  if (para.length < LIMITES.NOMBRE_MIN || para.length > LIMITES.NOMBRE_MAX) {
    throw new ErrorValidacion('Indica el nombre de quien lo va a disfrutar.', 'para');
  }
  const idioma = texto(cuerpo?.idioma);
  return {
    producto,
    para,
    mensaje: esRegalo ? texto(cuerpo?.mensaje).slice(0, LIMITE_MENSAJE_VALE) : '',
    es_regalo: esRegalo,
    nombre,
    email: email ?? '',
    telefono,
    idioma: IDIOMAS.includes(idioma) ? idioma : 'es',
  };
}

/** Nombre y datos de contacto de una cita. Desde el panel el contacto es opcional. */
function validarContacto(cuerpo, { obligatorio }) {
  const nombre = texto(cuerpo?.nombre).replace(/\s+/g, ' ');
  if (nombre.length < LIMITES.NOMBRE_MIN || nombre.length > LIMITES.NOMBRE_MAX) {
    throw new ErrorValidacion('Indica el nombre.', 'nombre');
  }

  const telefonoBruto = texto(cuerpo?.telefono);
  const telefono = normalizarTelefono(telefonoBruto);
  if (telefonoBruto && !telefono) {
    throw new ErrorValidacion('El teléfono no parece correcto.', 'telefono');
  }

  const email = texto(cuerpo?.email).toLowerCase();
  if (email && (email.length > LIMITES.EMAIL_MAX || !RE_EMAIL.test(email))) {
    throw new ErrorValidacion('El correo no parece correcto.', 'email');
  }

  if (obligatorio && !telefono && !email) {
    throw new ErrorValidacion('Necesitamos un teléfono o un correo para confirmarte la cita.', 'telefono');
  }

  let canal = null;
  if (telefono) {
    canal = texto(cuerpo?.canal) || 'whatsapp';
    if (!CANALES.includes(canal)) throw new ErrorValidacion('Elige WhatsApp o SMS.', 'canal');
  }

  return { nombre, telefono, email: email || null, canal };
}

/** Cita creada por el administrador: cualquier día y hora, contacto opcional. */
export function validarCitaAdmin(cuerpo) {
  const fecha = texto(cuerpo?.fecha);
  if (!esFechaValida(fecha)) throw new ErrorValidacion('La fecha no es válida.', 'fecha');
  const hora = texto(cuerpo?.hora);
  if (!esHoraValida(hora)) throw new ErrorValidacion('La hora no es válida.', 'hora');
  const { servicio, duracion } = validarServicio(cuerpo);
  if (aMinutos(hora) + duracion > LIMITES.MINUTOS_DIA) {
    throw new ErrorValidacion('La cita no puede terminar después de medianoche.', 'hora');
  }
  return {
    fecha, hora, servicio, duracion,
    ...validarContacto(cuerpo, { obligatorio: false }),
    comentario: validarComentario(cuerpo?.comentario, LIMITE_COMENTARIO),
    avisar: cuerpo?.avisar === true,
  };
}

export function validarPedido(cuerpo) {
  const pedidas = cuerpo?.lineas;
  if (!Array.isArray(pedidas) || pedidas.length === 0 || pedidas.length > productos().length) {
    throw new ErrorValidacion('El carrito está vacío.', 'lineas');
  }
  const vistos = new Set();
  const lineas = pedidas.map((linea) => {
    const id = texto(linea?.id);
    const cantidad = Number(linea?.cantidad);
    if (!buscarProducto(id) || vistos.has(id)) throw new ErrorValidacion('Hay un producto no válido en el carrito.', 'lineas');
    if (!Number.isInteger(cantidad) || cantidad < 1 || cantidad > LIMITES.UNIDADES_MAX_POR_PRODUCTO) {
      throw new ErrorValidacion(`Puedes pedir entre 1 y ${LIMITES.UNIDADES_MAX_POR_PRODUCTO} unidades de cada producto.`, 'lineas');
    }
    vistos.add(id);
    return { id, cantidad };
  });

  const nombre = texto(cuerpo?.nombre).replace(/\s+/g, ' ');
  if (nombre.length < LIMITES.NOMBRE_MIN || nombre.length > LIMITES.NOMBRE_MAX) {
    throw new ErrorValidacion('Indícanos tu nombre.', 'nombre');
  }
  const email = texto(cuerpo?.email).toLowerCase();
  if (!email || email.length > LIMITES.EMAIL_MAX || !RE_EMAIL.test(email)) {
    throw new ErrorValidacion('Necesitamos un correo válido para enviarte el justificante.', 'email');
  }
  const telefonoBruto = texto(cuerpo?.telefono);
  const telefono = normalizarTelefono(telefonoBruto);
  if (telefonoBruto && !telefono) throw new ErrorValidacion('El teléfono no parece correcto.', 'telefono');

  const esRegalo = cuerpo?.es_regalo === true;
  return {
    lineas,
    total_visto: Number.isInteger(cuerpo?.total_visto) ? cuerpo.total_visto : null,
    nombre,
    email,
    telefono,
    es_regalo: esRegalo,
    regalo_para: esRegalo ? texto(cuerpo?.regalo_para).slice(0, LIMITES.REGALO_PARA_MAX) : '',
    regalo_mensaje: esRegalo ? texto(cuerpo?.regalo_mensaje).slice(0, LIMITES.REGALO_MENSAJE_MAX) : '',
  };
}

// Igual que texto(), pero conserva los saltos de línea (párrafos y listas).
const RE_CONTROL_SALVO_SALTO = /[\u0000-\u0009\u000b-\u001f\u007f]/g;

function textoLargo(valor) {
  return typeof valor === 'string'
    ? valor.replace(/\r\n?/g, '\n').replace(RE_CONTROL_SALVO_SALTO, ' ').trim()
    : '';
}

const LIMITES_SECCION = Object.freeze({ ANTETITULO: 80, TITULO: 160, TEXTO: 6000, MAX_SECCIONES: 200 });
const RE_MEDIO_LOCAL = /^\/(medios\/\d{1,9}|img\/[\w.-]{1,80})$/;

function validarMedio(cuerpo) {
  const tipo = texto(cuerpo?.media_tipo);
  const url = texto(cuerpo?.media_url);
  if (tipo === '') return { media_tipo: '', media_url: '' };
  if (tipo === 'imagen' || tipo === 'video') {
    if (!RE_MEDIO_LOCAL.test(url)) throw new ErrorValidacion('La foto o el vídeo no es válido. Súbelo de nuevo.', 'media');
    return { media_tipo: tipo, media_url: url };
  }
  if (tipo === 'enlace') {
    const incrustable = enlaceIncrustable(url);
    if (!incrustable) throw new ErrorValidacion('El enlace debe ser de un vídeo de YouTube o de Vimeo.', 'media');
    return { media_tipo: 'enlace', media_url: incrustable };
  }
  throw new ErrorValidacion('La foto o el vídeo no es válido.', 'media');
}

export function validarSeccion(cuerpo) {
  const titulo = texto(cuerpo?.titulo);
  if (titulo.length < 1 || titulo.length > LIMITES_SECCION.TITULO) {
    throw new ErrorValidacion(`El título es obligatorio (máximo ${LIMITES_SECCION.TITULO} caracteres).`, 'titulo');
  }
  const antetitulo = texto(cuerpo?.antetitulo);
  if (antetitulo.length > LIMITES_SECCION.ANTETITULO) {
    throw new ErrorValidacion(`El texto sobre el título no puede pasar de ${LIMITES_SECCION.ANTETITULO} caracteres.`, 'antetitulo');
  }
  const contenido = textoLargo(cuerpo?.texto);
  if (contenido.length > LIMITES_SECCION.TEXTO) {
    throw new ErrorValidacion(`El contenido no puede pasar de ${LIMITES_SECCION.TEXTO} caracteres.`, 'texto');
  }
  return {
    antetitulo, titulo, texto: contenido, ...validarMedio(cuerpo), visible: cuerpo?.visible !== false,
    traducciones: validarTraducciones(cuerpo?.traducciones),
  };
}

/** Textos en inglés y euskera de una sección. Vacíos = se muestra el español. */
function validarTraducciones(traducciones) {
  const salida = {};
  for (const idioma of ['en', 'eu']) {
    const t = traducciones?.[idioma];
    if (t === undefined || t === null) continue;
    const antetitulo = texto(t.antetitulo);
    const titulo = texto(t.titulo);
    const contenido = textoLargo(t.texto);
    if (antetitulo.length > LIMITES_SECCION.ANTETITULO || titulo.length > LIMITES_SECCION.TITULO
      || contenido.length > LIMITES_SECCION.TEXTO) {
      throw new ErrorValidacion('Una de las traducciones es demasiado larga.', 'traducciones');
    }
    salida[idioma] = { antetitulo, titulo, texto: contenido };
  }
  return salida;
}

export function validarOrden(cuerpo) {
  const ids = cuerpo?.ids;
  const validos = Array.isArray(ids) && ids.length > 0 && ids.length <= LIMITES_SECCION.MAX_SECCIONES
    && ids.every((id) => Number.isInteger(id) && id > 0) && new Set(ids).size === ids.length;
  if (!validos) throw new ErrorValidacion('El orden enviado no es válido.');
  return ids;
}

const TRATAMIENTO = Object.freeze({ NOMBRE_MIN: 2, NOMBRE_MAX: 60, DURACION_MIN: 15, DURACION_MAX: 240, PASO_MIN: 5, DESCRIPCION_MAX: 2000 });

/** Alta de un tratamiento nuevo desde el panel. */
export function validarTratamiento(cuerpo) {
  const nombre = texto(cuerpo?.nombre).replace(/\s+/g, ' ');
  if (nombre.length < TRATAMIENTO.NOMBRE_MIN || nombre.length > TRATAMIENTO.NOMBRE_MAX) {
    throw new ErrorValidacion(`El nombre debe tener entre ${TRATAMIENTO.NOMBRE_MIN} y ${TRATAMIENTO.NOMBRE_MAX} caracteres.`, 'nombre');
  }
  const duracion = cuerpo?.duracion;
  if (!Number.isInteger(duracion) || duracion < TRATAMIENTO.DURACION_MIN || duracion > TRATAMIENTO.DURACION_MAX || duracion % TRATAMIENTO.PASO_MIN !== 0) {
    throw new ErrorValidacion(`La duración debe ir de ${TRATAMIENTO.DURACION_MIN} a ${TRATAMIENTO.DURACION_MAX} minutos, de ${TRATAMIENTO.PASO_MIN} en ${TRATAMIENTO.PASO_MIN}.`, 'duracion');
  }
  const precio = cuerpo?.precio_cent;
  if (!Number.isInteger(precio) || precio < PRECIO_MIN_CENT || precio > PRECIO_MAX_CENT) {
    throw new ErrorValidacion(`El precio debe estar entre ${PRECIO_MIN_CENT / 100} € y ${PRECIO_MAX_CENT / 100} €.`, 'precio');
  }
  const descripcion = String(cuerpo?.descripcion ?? '').replace(/\r\n?/g, '\n').trim();
  if (descripcion.length > TRATAMIENTO.DESCRIPCION_MAX) {
    throw new ErrorValidacion(`La descripción no puede pasar de ${TRATAMIENTO.DESCRIPCION_MAX} caracteres.`, 'descripcion');
  }
  return { nombre, duracion, precio_cent: precio, descripcion };
}

export function validarPrecios(cuerpo) {
  const precios = cuerpo?.precios;
  if (!Array.isArray(precios) || precios.length === 0 || precios.length > productos().length) {
    throw new ErrorValidacion('Los precios enviados no son válidos.');
  }
  const vistos = new Set();
  return precios.map((p) => {
    const id = texto(p?.id);
    const precio = p?.precio_cent;
    if (!buscarProducto(id) || vistos.has(id)) throw new ErrorValidacion('Hay un producto no válido en la lista de precios.');
    if (!Number.isInteger(precio) || precio < PRECIO_MIN_CENT || precio > PRECIO_MAX_CENT) {
      throw new ErrorValidacion(`Cada precio debe estar entre ${PRECIO_MIN_CENT / 100} € y ${PRECIO_MAX_CENT / 100} €.`, id);
    }
    vistos.add(id);
    return { id, precio_cent: precio };
  });
}

const MAX_FILAS_HORARIO = 7 * TURNOS.length;

export function validarHorario(cuerpo) {
  const filas = cuerpo?.horario;
  if (!Array.isArray(filas) || filas.length === 0 || filas.length > MAX_FILAS_HORARIO) {
    throw new ErrorValidacion('El horario enviado no es válido.');
  }
  const vistos = new Set();
  return filas.map((fila) => {
    const dia = Number(fila?.dia_semana);
    const turno = texto(fila?.turno);
    const inicio = texto(fila?.inicio);
    const fin = texto(fila?.fin);
    const clave = `${dia}-${turno}`;
    if (!Number.isInteger(dia) || dia < 1 || dia > 7 || !TURNOS.includes(turno) || vistos.has(clave)) {
      throw new ErrorValidacion('El horario enviado no es válido.');
    }
    vistos.add(clave);
    if (!esHoraValida(inicio) || !esHoraValida(fin) || aMinutos(fin) <= aMinutos(inicio)) {
      throw new ErrorValidacion('En cada turno la hora de fin debe ser posterior a la de inicio.');
    }
    return { dia_semana: dia, turno, inicio, fin, activo: fila?.activo === true };
  });
}

/** Horario propio de un día concreto: como mucho una fila por turno. */
export function validarHorarioDia(cuerpo) {
  const filas = cuerpo?.horario;
  if (!Array.isArray(filas) || filas.length === 0 || filas.length > TURNOS.length) {
    throw new ErrorValidacion('El horario enviado no es válido.');
  }
  const vistos = new Set();
  return filas.map((fila) => {
    const turno = texto(fila?.turno);
    const inicio = texto(fila?.inicio);
    const fin = texto(fila?.fin);
    if (!TURNOS.includes(turno) || vistos.has(turno)) throw new ErrorValidacion('El horario enviado no es válido.');
    vistos.add(turno);
    if (!esHoraValida(inicio) || !esHoraValida(fin) || aMinutos(fin) <= aMinutos(inicio)) {
      throw new ErrorValidacion('En cada turno la hora de fin debe ser posterior a la de inicio.');
    }
    return { turno, inicio, fin, activo: fila?.activo === true };
  });
}

export function validarBloqueo(cuerpo) {
  const fecha = texto(cuerpo?.fecha);
  if (!esFechaValida(fecha)) throw new ErrorValidacion('La fecha no es válida.', 'fecha');
  const turnoBruto = texto(cuerpo?.turno);
  const turno = turnoBruto === '' || turnoBruto === 'todo' ? null : turnoBruto;
  if (turno !== null && !TURNOS.includes(turno)) {
    throw new ErrorValidacion('El turno no es válido.', 'turno');
  }
  return { fecha, turno, motivo: texto(cuerpo?.motivo).slice(0, LIMITES.MOTIVO_MAX) };
}

const REGLAS_AJUSTES = {
  nombre_salon: { tipo: 'texto', min: 1, max: 80 },
  direccion: { tipo: 'texto', min: 0, max: 160 },
  mapa_enlace: { tipo: 'enlace', min: 0, max: 300 },
  instagram_enlace: { tipo: 'enlace', min: 0, max: 300 },
  telefono_salon: { tipo: 'texto', min: 0, max: 30 },
  email_contacto: { tipo: 'correo', min: 0, max: 120 },
  antelacion_horas: { tipo: 'entero', min: 0, max: 72 },
  max_dias: { tipo: 'entero', min: 1, max: 365 },
};

export function validarAjustes(cuerpo) {
  const salida = {};
  for (const [clave, regla] of Object.entries(REGLAS_AJUSTES)) {
    if (cuerpo?.[clave] === undefined) continue;
    if (regla.tipo === 'entero') {
      const n = Number(cuerpo[clave]);
      if (!Number.isInteger(n) || n < regla.min || n > regla.max) {
        throw new ErrorValidacion(`«${clave}» debe estar entre ${regla.min} y ${regla.max}.`, clave);
      }
      salida[clave] = String(n);
    } else if (regla.tipo === 'correo') {
      const correo = texto(String(cuerpo[clave])).toLowerCase();
      if (correo && (correo.length > regla.max || !RE_EMAIL.test(correo))) {
        throw new ErrorValidacion('El correo de contacto no parece correcto.', clave);
      }
      salida[clave] = correo;
    } else if (regla.tipo === 'enlace') {
      const enlace = texto(String(cuerpo[clave]));
      if (enlace && (enlace.length > regla.max || !/^https:\/\/[^\s"'<>]+$/.test(enlace))) {
        throw new ErrorValidacion('El enlace del mapa debe empezar por https://', clave);
      }
      salida[clave] = enlace;
    } else {
      const t = texto(String(cuerpo[clave]));
      if (t.length < regla.min || t.length > regla.max) {
        throw new ErrorValidacion(`«${clave}» no tiene una longitud válida.`, clave);
      }
      salida[clave] = t;
    }
  }
  return salida;
}

const LIMPIEZA = Object.freeze({ MAX_TIPOS: 30, MAX_MINUTOS: 240, MAX_CIERRE: 120, MAX_DEFECTO: 120 });
const RE_TIPO_MASAJE = /^[a-z0-9-]{1,30}\|\d{1,3}$/;

function minutosDe(valor, maximo, mensaje, campo) {
  const n = typeof valor === 'string' && valor.trim() !== '' ? Number(valor) : valor;
  if (!Number.isInteger(n) || n < 0 || n > maximo) throw new ErrorValidacion(mensaje, campo);
  return n;
}

/**
 * Tiempos de limpieza y preparación del panel: la matriz por pareja de
 * masajes, la limpieza de cierre, la de por defecto y el intervalo entre horas.
 * @returns {import('./motor.js').Reglas}
 */
export function validarLimpieza(cuerpo) {
  const filas = cuerpo?.matriz;
  const esObjeto = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);
  if (!esObjeto(filas) || Object.keys(filas).length === 0 || Object.keys(filas).length > LIMPIEZA.MAX_TIPOS) {
    throw new ErrorValidacion('La tabla de tiempos de limpieza no es válida.', 'matriz');
  }
  const mensaje = `Cada tiempo de limpieza debe ser un número entero de minutos entre 0 y ${LIMPIEZA.MAX_MINUTOS}.`;
  const matriz = {};
  for (const [anterior, celdas] of Object.entries(filas)) {
    if (!RE_TIPO_MASAJE.test(anterior) || !esObjeto(celdas) || Object.keys(celdas).length > LIMPIEZA.MAX_TIPOS) {
      throw new ErrorValidacion('La tabla de tiempos de limpieza no es válida.', 'matriz');
    }
    matriz[anterior] = {};
    for (const [siguiente, minutos] of Object.entries(celdas)) {
      if (!RE_TIPO_MASAJE.test(siguiente)) throw new ErrorValidacion('La tabla de tiempos de limpieza no es válida.', 'matriz');
      matriz[anterior][siguiente] = minutosDe(minutos, LIMPIEZA.MAX_MINUTOS, mensaje, 'matriz');
    }
  }
  const intervalo = Number(cuerpo?.intervalo);
  if (!INTERVALOS_VALIDOS.includes(intervalo)) {
    throw new ErrorValidacion(`El intervalo entre horas debe ser de ${INTERVALOS_VALIDOS.join(', ')} minutos.`, 'intervalo');
  }
  return {
    matriz,
    intervalo,
    cierre: minutosDe(cuerpo?.cierre, LIMPIEZA.MAX_CIERRE, `La limpieza de cierre debe estar entre 0 y ${LIMPIEZA.MAX_CIERRE} minutos.`, 'cierre'),
    defecto: minutosDe(cuerpo?.defecto, LIMPIEZA.MAX_DEFECTO, `La limpieza por defecto debe estar entre 0 y ${LIMPIEZA.MAX_DEFECTO} minutos.`, 'defecto'),
  };
}

/** Nuevo día y hora de una cita que se cambia desde el panel. */
export function validarCambioDeCita(cuerpo) {
  const fecha = texto(cuerpo?.fecha);
  if (!esFechaValida(fecha)) throw new ErrorValidacion('La fecha no es válida.', 'fecha');
  const hora = texto(cuerpo?.hora);
  if (!esHoraValida(hora)) throw new ErrorValidacion('La hora no es válida.', 'hora');
  return { fecha, hora };
}

export function validarCambioClave(cuerpo) {
  const actual = typeof cuerpo?.actual === 'string' ? cuerpo.actual : '';
  const nueva = typeof cuerpo?.nueva === 'string' ? cuerpo.nueva : '';
  if (!actual) throw new ErrorValidacion('Escribe tu contraseña actual.', 'actual');
  if (nueva.length < LIMITES.CLAVE_MIN || nueva.length > LIMITES.CLAVE_MAX) {
    throw new ErrorValidacion(`La nueva contraseña debe tener al menos ${LIMITES.CLAVE_MIN} caracteres.`, 'nueva');
  }
  return { actual, nueva };
}

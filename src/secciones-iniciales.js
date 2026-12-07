// Contenido con el que nace la web. Solo se siembra una vez, con la tabla de
// secciones vacía; a partir de ahí manda lo que el administrador guarde.
//
// Marcas de texto que entiende la web (ver src/texto.js):
//   *palabra*   → destacada        línea «## …» → frase destacada
//   línea «- …» → lista            línea «> …»  → nota
//   línea en blanco → párrafo nuevo

const fija = (clave, datos) => ({
  clave, tipo: clave, dentro_de: null, antetitulo: '', texto: '', media_tipo: '', media_url: '', ...datos,
});
const libre = (clave, datos) => ({ ...fija(clave, datos), tipo: 'libre' });
const hija = (clave, dentro, datos) => ({ ...fija(clave, datos), dentro_de: dentro });

export const SECCIONES_INICIALES = Object.freeze([
  fija('portada', {
    antetitulo: 'Estella · Lizarra',
    titulo: 'Manos que *escuchan* al cuerpo.',
    texto: 'Shiatsu Zen y masaje en camilla con enfoque de Medicina China. Un espacio para parar, escucharte y volver a conectar contigo.',
    media_tipo: 'imagen',
    media_url: '/img/portada.webp',
  }),
  fija('masajes', {
    antetitulo: 'Los masajes',
    titulo: 'Dos maneras de soltar.',
    texto: 'Regala una sesión o un bono: añádelo al carrito y marca «Es un regalo».',
  }),
  hija('ficha-shiatsu', 'masajes', {
    antetitulo: '75 minutos',
    titulo: 'Shiatsu Zen',
    media_tipo: 'imagen',
    media_url: '/img/shiatsu.webp',
    texto: `Una experiencia de cuidado integral a través de presiones suaves y sostenidas, estiramientos adaptados y un trabajo corporal profundo y consciente, que ayuda a liberar tensiones, mejorar la movilidad y favorecer el equilibrio del organismo.

Cada sesión se adapta a tus necesidades y al momento en el que te encuentras, prestando atención a tu cuerpo, tu respiración y tus sensaciones.

El Shiatsu puede acompañarte en situaciones de estrés, cansancio, dificultades para dormir, molestias musculares y articulares, cefaleas, tensiones digestivas o alteraciones del ciclo menstrual. También puede ser un apoyo en momentos de sobrecarga física y emocional, favoreciendo la relajación y el bienestar general.

## Un espacio para parar, escucharte y volver a conectar contigo.

> El Shiatsu se recibe con ropa cómoda. Puedes traer la tuya o, si lo prefieres, dispongo de ropa para cambiarte durante la sesión.`,
  }),
  hija('ficha-camilla', 'masajes', {
    antetitulo: 'Enfoque de Medicina China · 60 o 90 minutos',
    titulo: 'Masaje en camilla',
    media_tipo: 'imagen',
    media_url: '/img/camilla.webp',
    texto: `Un masaje personalizado que combina diferentes técnicas y recursos de trabajo corporal, integrando influencias del Shiatsu, el masaje hawaiano y la Medicina Tradicional China.

A través de maniobras, presiones, movilizaciones y estiramientos adaptados a cada persona, se busca liberar tensiones, favorecer la circulación y proporcionar una sensación profunda de descanso y bienestar.

Según tus necesidades y el criterio de la sesión, el trabajo puede complementarse con técnicas tradicionales como las ventosas o la moxibustión.

## Cada masaje es diferente, porque cada cuerpo y cada momento necesitan algo distinto.`,
  }),
  libre('ventosas', {
    antetitulo: 'Técnicas tradicionales',
    titulo: 'Ventosas.',
    texto: `La técnica de las ventosas (cupping) pertenece a la medicina tradicional china y se utiliza desde hace miles de años. Consiste en aplicar una ventosa sobre la piel y provocar un efecto de vacío para mejorar la vascularización local de la zona, permitiendo un mayor flujo de oxígeno y nutrientes y una mejor retirada de sustancias de desecho.

Se aplica como complemento del masaje, cuando la sesión lo pide. Tradicionalmente se emplea para:

- Aliviar tensiones y molestias musculares por sobrecarga o actividad física.
- Favorecer la circulación y la recuperación de la zona tratada.
- Acompañar la digestión.
- Ayudar a relajarse y a descansar mejor.`,
  }),
  fija('franja', {
    titulo: 'Una persona, una sesión, *ninguna prisa*.',
    media_tipo: 'imagen',
    media_url: '/img/ambiente.webp',
  }),
  fija('reserva', {
    antetitulo: 'Cita online',
    titulo: 'Reserva en un minuto.',
    texto: 'Dinos qué masaje quieres y cuándo te viene bien. No se paga nada por adelantado.',
  }),
  libre('politica', {
    antetitulo: 'Antes de venir',
    titulo: 'Política de reservas.',
    texto: `## Cancelaciones y cambios de cita
Se ruega avisar con al menos 24 horas de antelación. En caso contrario, se cobrará el 50 % del importe de la sesión.

## Llegadas tarde
Haré todo lo posible por adaptarme, aunque la duración de la sesión podría reducirse para respetar el horario del siguiente cliente.

## Formas de pago
Se acepta pago en efectivo y Bizum.

Gracias por tu comprensión y colaboración. Esta política me permite respetar mi tiempo de trabajo y ofrecer ese horario a otras personas que puedan estar esperando una cita.`,
  }),
  fija('contacto', {
    antetitulo: '¿Hablamos?',
    titulo: '¿Todavía tienes dudas sobre qué sesión elegir?',
    texto: '¿Necesitas concertar una cita en un horario específico? Escríbeme o envíame un mensaje.',
  }),
  hija('corporativo', 'contacto', {
    antetitulo: 'Para empresas',
    titulo: 'Pausa(t)Zen corporativo',
    texto: 'Programas de bienestar laboral basados en el Shiatsu y la medicina tradicional china. Escríbeme y preparamos una propuesta a medida.',
  }),
  fija('horario', {
    antetitulo: 'Horario',
    titulo: 'Cuándo abrimos.',
  }),
]);

/** Nombre con el que el panel presenta cada sección fija. */
export const NOMBRE_SECCION = Object.freeze({
  portada: 'Portada',
  masajes: 'Masajes (cabecera y tarifas)',
  'ficha-shiatsu': 'Ficha · Shiatsu Zen',
  'ficha-camilla': 'Ficha · Masaje en camilla',
  franja: 'Franja con foto y frase',
  reserva: 'Reserva de cita',
  contacto: 'Contacto',
  corporativo: 'Recuadro para empresas',
  horario: 'Horario',
  libre: 'Sección propia',
});

// Secciones que no se pueden ocultar: sin ellas la web deja de cumplir su función.
export const SIEMPRE_VISIBLES = Object.freeze(['portada', 'reserva']);

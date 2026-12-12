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
  // Fotos del collage de la portada: solo cuenta su imagen, que se cambia desde el panel.
  hija('portada-foto-mediana', 'portada', {
    titulo: 'Foto mediana de la portada', media_tipo: 'imagen', media_url: '/img/shiatsu.webp',
  }),
  hija('portada-foto-pequena', 'portada', {
    titulo: 'Foto pequeña de la portada', media_tipo: 'imagen', media_url: '/img/detalle.webp',
  }),
  fija('masajes', {
    antetitulo: 'Los masajes',
    titulo: 'Dos maneras de soltar.',
    texto: 'Regala una sesión o un bono: pulsa «Elegir» y después «Regalarlo».',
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
    antetitulo: 'Dónde estamos',
    titulo: 'Contacto',
    texto: '¿Tienes dudas sobre qué sesión elegir o necesitas un horario concreto? Llámanos sin compromiso.',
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
  fija('empresas', {
    antetitulo: 'Bienestar laboral',
    titulo: 'Pausa+Zen para empresas.',
    texto: `Programas de bienestar laboral basados en el Shiatsu y la medicina tradicional china: sesiones en la propia empresa para reducir el estrés, aliviar tensiones y cuidar al equipo.

Descarga el dosier con toda la información y escríbeme para preparar una propuesta a medida.`,
  }),
]);

// Traducciones de partida de las secciones de serie. Se siembran una sola vez;
// después se editan desde el panel, igual que el texto en español.
export const TRADUCCIONES_INICIALES = Object.freeze({
  portada: {
    en: {
      antetitulo: 'Estella · Lizarra',
      titulo: 'Hands that *listen* to the body.',
      texto: 'Zen Shiatsu and table massage with a Chinese Medicine approach. A space to pause, listen to yourself and reconnect.',
    },
    eu: {
      antetitulo: 'Lizarra · Estella',
      titulo: 'Gorputza *entzuten* duten eskuak.',
      texto: 'Shiatsu Zen eta ohatilako masajea, Txinako Medikuntzaren ikuspegitik. Gelditzeko, zeure burua entzuteko eta zeurekin berriro konektatzeko gunea.',
    },
  },
  masajes: {
    en: { antetitulo: 'The massages', titulo: 'Two ways to let go.', texto: 'Give a session or a pass as a gift: press “Choose” and then “Give it as a gift”.' },
    eu: { antetitulo: 'Masajeak', titulo: 'Askatzeko bi modu.', texto: 'Oparitu saio bat edo bonu bat: sakatu «Aukeratu» eta gero «Oparitu».' },
  },
  'ficha-shiatsu': {
    en: {
      antetitulo: '75 minutes',
      titulo: 'Zen Shiatsu',
      texto: `A whole-body experience of care through gentle, sustained pressure, adapted stretches and deep, mindful bodywork that helps release tension, improve mobility and support the body’s balance.

Each session adapts to your needs and to the moment you are in, paying attention to your body, your breathing and your sensations.

Shiatsu can accompany you in times of stress, tiredness, difficulty sleeping, muscle and joint discomfort, headaches, digestive tension or changes in the menstrual cycle. It can also be a support in moments of physical and emotional overload, encouraging relaxation and general wellbeing.

## A space to pause, listen to yourself and reconnect.

> Shiatsu is received in comfortable clothes. You can bring your own or, if you prefer, I have clothes for you to change into during the session.`,
    },
    eu: {
      antetitulo: '75 minutu',
      titulo: 'Shiatsu Zen',
      texto: `Zaintza integraleko esperientzia bat, presio leun eta iraunkorren, egokitutako luzaketen eta gorputz-lan sakon eta kontzientearen bidez; tentsioak askatzen, mugikortasuna hobetzen eta organismoaren oreka sustatzen laguntzen du.

Saio bakoitza zure beharretara eta bizi duzun unera egokitzen da, zure gorputzari, arnasari eta sentsazioei arreta jarriz.

Shiatsua lagungarri izan daiteke estres, nekea, lo egiteko zailtasunak, muskuluetako eta artikulazioetako minak, buruko minak, digestio-tentsioak edo hilekoaren zikloaren aldaketak daudenean. Gainkarga fisiko eta emozionaleko uneetan ere lagun dezake, erlaxazioa eta ongizate orokorra sustatuz.

## Gelditzeko, zeure burua entzuteko eta zeurekin berriro konektatzeko gunea.

> Shiatsua arropa erosoarekin jasotzen da. Zurea ekar dezakezu edo, nahiago baduzu, saioan aldatzeko arropa badaukat.`,
    },
  },
  'ficha-camilla': {
    en: {
      antetitulo: 'Chinese Medicine approach · 60 or 90 minutes',
      titulo: 'Table massage',
      texto: `A personalised massage that combines different bodywork techniques and resources, drawing on Shiatsu, Hawaiian massage and Traditional Chinese Medicine.

Through manoeuvres, pressure, mobilisations and stretches adapted to each person, it aims to release tension, encourage circulation and give a deep feeling of rest and wellbeing.

Depending on your needs and on how the session unfolds, the work may be complemented with traditional techniques such as cupping or moxibustion.

## Every massage is different, because every body and every moment needs something different.`,
    },
    eu: {
      antetitulo: 'Txinako Medikuntzaren ikuspegia · 60 edo 90 minutu',
      titulo: 'Ohatilako masajea',
      texto: `Masaje pertsonalizatua, gorputz-laneko hainbat teknika eta baliabide konbinatzen dituena, Shiatsuaren, Hawaiiko masajearen eta Txinako Medikuntza Tradizionalaren eraginak bilduz.

Pertsona bakoitzari egokitutako maniobra, presio, mobilizazio eta luzaketen bidez, tentsioak askatzea, zirkulazioa sustatzea eta atseden eta ongizate sakoneko sentsazioa ematea du helburu.

Zure beharren eta saioaren irizpidearen arabera, lana teknika tradizionalekin osa daiteke, hala nola bentosekin edo moxibustioarekin.

## Masaje bakoitza desberdina da, gorputz eta une bakoitzak zerbait desberdina behar duelako.`,
    },
  },
  franja: {
    en: { antetitulo: '', titulo: 'One person, one session, *no rush*.', texto: '' },
    eu: { antetitulo: '', titulo: 'Pertsona bat, saio bat, *presarik ez*.', texto: '' },
  },
  reserva: {
    en: { antetitulo: 'Online booking', titulo: 'Book in a minute.', texto: 'Tell us which massage you want and when suits you. Nothing is paid in advance.' },
    eu: { antetitulo: 'Online hitzordua', titulo: 'Erreserbatu minutu batean.', texto: 'Esaguzu zein masaje nahi duzun eta noiz datorkizun ondo. Ez da ezer aurretik ordaintzen.' },
  },
  politica: {
    en: {
      antetitulo: 'Before you come',
      titulo: 'Booking policy.',
      texto: `## Cancellations and changes
Please give at least 24 hours’ notice. Otherwise, 50 % of the session price will be charged.

## Late arrivals
I will do my best to adapt, although the session may have to be shortened to respect the next client’s time.

## Payment
Cash and Bizum are accepted.

Thank you for your understanding and cooperation. This policy lets me respect my working time and offer that slot to other people who may be waiting for an appointment.`,
    },
    eu: {
      antetitulo: 'Etorri aurretik',
      titulo: 'Erreserba-politika.',
      texto: `## Ezeztapenak eta hitzordu-aldaketak
Mesedez, jakinarazi gutxienez 24 ordu lehenago. Bestela, saioaren zenbatekoaren % 50 kobratuko da.

## Berandu iristea
Ahal dudan guztia egingo dut egokitzeko, baina baliteke saioaren iraupena laburtzea, hurrengo bezeroaren ordutegia errespetatzeko.

## Ordainketa moduak
Eskudirutan eta Bizum bidez ordain daiteke.

Eskerrik asko zure ulermenagatik eta laguntzagatik. Politika honek nire lan-denbora errespetatzea eta ordu hori hitzorduaren zain egon daitezkeen beste pertsona batzuei eskaintzea ahalbidetzen dit.`,
    },
  },
  contacto: {
    en: { antetitulo: 'Where we are', titulo: 'Contact', texto: 'Not sure which session to choose, or need a specific time? Call us, no strings attached.' },
    eu: { antetitulo: 'Non gaude', titulo: 'Kontaktua', texto: 'Zalantzak dituzu zein saio aukeratu, edo ordu jakin bat behar duzu? Deitu iezaguzu konpromisorik gabe.' },
  },
  corporativo: {
    en: { antetitulo: 'For companies', titulo: 'Pausa(t)Zen corporate', texto: 'Workplace wellbeing programmes based on Shiatsu and Traditional Chinese Medicine. Write to me and we will prepare a tailored proposal.' },
    eu: { antetitulo: 'Enpresentzat', titulo: 'Pausa(t)Zen korporatiboa', texto: 'Laneko ongizate-programak, Shiatsuan eta Txinako Medikuntza Tradizionalean oinarrituak. Idatzi iezadazu eta neurrira egindako proposamena prestatuko dugu.' },
  },
  empresas: {
    en: {
      antetitulo: 'Workplace wellbeing',
      titulo: 'Pausa+Zen for companies.',
      texto: `Workplace wellbeing programmes based on Shiatsu and Traditional Chinese Medicine: sessions at your own company to reduce stress, ease tension and look after the team.

Download the brochure with all the information and write to me to prepare a tailored proposal.`,
    },
    eu: {
      antetitulo: 'Laneko ongizatea',
      titulo: 'Pausa+Zen enpresentzat.',
      texto: `Laneko ongizate-programak, Shiatsuan eta Txinako Medikuntza Tradizionalean oinarrituak: saioak enpresan bertan, estresa murrizteko, tentsioak arintzeko eta taldea zaintzeko.

Deskargatu txostena informazio guztiarekin eta idatzi iezadazu neurrira egindako proposamena prestatzeko.`,
    },
  },
  horario: {
    en: { antetitulo: 'Opening hours', titulo: 'When we are open.', texto: '' },
    eu: { antetitulo: 'Ordutegia', titulo: 'Noiz irekitzen dugun.', texto: '' },
  },
});

/** Nombre con el que el panel presenta cada sección fija. */
export const NOMBRE_SECCION = Object.freeze({
  portada: 'Portada',
  'portada-foto-mediana': 'Portada · foto mediana',
  'portada-foto-pequena': 'Portada · foto pequeña',
  masajes: 'Masajes (cabecera y tarifas)',
  'ficha-shiatsu': 'Ficha · Shiatsu Zen',
  'ficha-camilla': 'Ficha · Masaje en camilla',
  'ficha-extra': 'Ficha · tratamiento añadido',
  franja: 'Franja con foto y frase',
  reserva: 'Reserva de cita',
  contacto: 'Contacto',
  corporativo: 'Recuadro para empresas',
  horario: 'Horario',
  empresas: 'Para empresas (con el dosier)',
  libre: 'Sección propia',
});

// Secciones que no se pueden ocultar: sin ellas la web deja de cumplir su función.
export const SIEMPRE_VISIBLES = Object.freeze(['portada', 'reserva']);

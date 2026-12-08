// Textos fijos de la web en los tres idiomas. Lo usan el servidor (al generar
// la página) y el navegador (reserva, vales). El contenido de las secciones no
// está aquí: se edita y se traduce desde el panel.

export const IDIOMAS = Object.freeze(['es', 'en', 'eu']);
export const IDIOMA_POR_DEFECTO = 'es';
export const NOMBRE_IDIOMA = Object.freeze({ es: 'Español', en: 'English', eu: 'Euskara' });
const LOCALE = Object.freeze({ es: 'es-ES', en: 'en-GB', eu: 'eu-ES' });

const es = {
  'meta.titulo': '{nombre} · Shiatsu Zen y masaje en Estella',
  'meta.descripcion': '{nombre}: Shiatsu Zen y masaje en camilla en Estella-Lizarra. Reserva tu cita online en un minuto: elige día y hora.',
  'nav.saltar': 'Ir a la reserva',
  'nav.principal': 'Navegación principal',
  'nav.masajes': 'Masajes',
  'nav.reservas': 'Reservas',
  'nav.horario': 'Horario',
  'nav.reservar': 'Reservar',
  'nav.idioma': 'Idioma',
  'nav.inicio': 'Inicio',
  'portada.reservar': 'Reservar cita',
  'portada.ver': 'Ver los masajes',
  'pie.admin': 'Acceso administración',

  'servicio.shiatsu': 'Shiatsu Zen',
  'servicio.camilla': 'Masaje en camilla',
  'producto.shiatsu-75': 'Sesión de 75 min',
  'producto.shiatsu-bono-3': 'Bono de 3 sesiones',
  'producto.shiatsu-bono-5': 'Bono de 5 sesiones',
  'producto.camilla-60': 'Sesión de 60 min',
  'producto.camilla-90': 'Sesión de 90 min',
  'producto.camilla-bono-3': 'Bono de 3 sesiones de 60 min',
  'producto.camilla-bono-5': 'Bono de 5 sesiones de 60 min',
  'nota.shiatsu-bono-3': 'Caduca a los 3 meses de la primera sesión',
  'nota.shiatsu-bono-5': 'Caduca a los 3 meses de la primera sesión',
  'nota.camilla-bono-3': 'Caduca a los 3 meses',
  'nota.camilla-bono-5': 'Caduca a los 3 meses',
  'tarifa.elegir': 'Elegir',
  'tarifas.de': 'Tarifas de {servicio}',
  'minutos': '{n} minutos',

  'paso.masaje': '¿Qué masaje quieres?',
  'paso.dia': '¿Qué día te viene bien?',
  'paso.turno': 'Selecciona un turno',
  'paso.hora': 'Elige la hora',
  'paso.datos': 'Tus datos',
  'grupo.masaje': 'Tipo de masaje',
  'grupo.duracion': 'Duración de {servicio}',
  'grupo.dias': 'Días disponibles para reservar',
  'grupo.turno': 'Turno',
  'grupo.horas': 'Horas disponibles',
  'cal.anterior': 'Mes anterior',
  'cal.siguiente': 'Mes siguiente',
  'cal.iniciales': 'L,M,X,J,V,S,D',
  'cal.noDisponible': 'no disponible',
  'turno.manana': 'Mañana',
  'turno.mediodia': 'Mediodía',
  'turno.tarde': 'Tarde',
  'en.manana': 'por la mañana',
  'en.mediodia': 'al mediodía',
  'en.tarde': 'por la tarde',
  'turno.hasta': 'hasta las {hora}',
  'turno.cerrado': 'Cerrado ese día',
  'huecos.buscando': 'Buscando huecos…',
  'huecos.ninguno': 'No nos quedan huecos el {fecha} {turno}.',
  'huecos.probar': 'Probar {turno}',
  'huecos.otroDia': 'Elegir otro día',
  'huecos.ningunoDia': 'No nos quedan huecos el {fecha}.',
  'form.whatsapp': 'Te enviamos la confirmación por WhatsApp a este número, y un recordatorio 24 horas antes.',
  'form.comentario': 'Comentarios (opcional)',
  'form.faltaTelefono': 'Escribe tu nombre y un teléfono para confirmarte la cita.',
  'confirmada.recordatorio': 'Te enviaremos un recordatorio 24 horas antes.',
  'llamada.titulo': '¿Tienes dudas? Te llamamos',
  'llamada.texto': 'Déjanos tu nombre y tu teléfono y te llamamos para resolverlas, sin compromiso.',
  'llamada.cuando': '¿Cuándo te viene mejor que te llamemos? (opcional)',
  'llamada.enviar': 'Quiero que me llamen',
  'llamada.hecho': 'Recibido. Te llamaremos lo antes posible.',
  'empresas.descargar': 'Descargar el dosier (PDF)',
  'regalo.contacto': 'Con un correo o un teléfono nos vale: ahí te enviamos el vale.',
  'vale.pagar': 'Pagar con Bizum',
  'vale.abriendoPago': 'Abriendo el pago…',
  'vale.pendienteBizum': 'El importe es de {importe}. Paga ahora con Bizum y podrás descargar el vale al momento desde esta misma página. Guarda el enlace.',
  'vale.caducaPrimera': 'Caduca a los 3 meses de la 1.ª sesión',
  'resumen': '{servicio} de {n} minutos · {fecha} a las {hora}',

  'form.nombre': 'Nombre',
  'form.telefono': 'Teléfono',
  'form.email': 'Correo electrónico',
  'form.contacto': 'Con uno de los dos nos vale. Te enviamos la confirmación a lo que nos dejes.',
  'form.canal': '¿Cómo prefieres el aviso al móvil?',
  'form.vale': 'Código de vale regalo (opcional)',
  'form.valeAyuda': 'Si tienes un vale regalo o un bono, escribe aquí su código.',
  'form.trampa': 'No rellenes este campo',
  'form.confirmar': 'Confirmar cita',
  'form.confirmando': 'Confirmando…',
  'form.privacidad': 'Usamos tus datos solo para gestionar esta cita. Al reservar aceptas la política de reservas: los cambios y cancelaciones se avisan con 24 horas.',
  'confirmada.titulo': 'Cita confirmada',
  'confirmada.cuando': '{servicio} · {fecha} a las {hora} ({n} min)',
  'confirmada.otra': 'Reservar otra cita',
  'aviso.enviado.email': 'Correo de confirmación enviado.',
  'aviso.enviado.whatsapp': 'WhatsApp de confirmación enviado.',
  'aviso.enviado.sms': 'SMS de confirmación enviado.',
  'aviso.simulado.email': 'Recibirás la confirmación por correo.',
  'aviso.simulado.whatsapp': 'Recibirás la confirmación por WhatsApp.',
  'aviso.simulado.sms': 'Recibirás la confirmación por SMS.',
  'aviso.error': 'No pudimos enviarte el aviso, pero tu cita está guardada.',

  'dias': 'Lunes,Martes,Miércoles,Jueves,Viernes,Sábado,Domingo',
  'horario.cerrado': 'Cerrado',
  'error.conexion': 'No hay conexión. Comprueba tu red e inténtalo de nuevo.',
  'error.generico': 'Ha ocurrido un error. Inténtalo de nuevo.',

  'elegir.titulo': '¿Qué quieres hacer?',
  'elegir.cerrar': 'Cerrar',
  'elegir.volver': '← Volver',
  'elegir.regalar': 'Regalarlo',
  'elegir.regalarDesc': 'Creamos un vale regalo con el nombre de quien lo va a disfrutar, para descargar.',
  'elegir.reservar': 'Reservar cita',
  'elegir.reservarDesc': 'Elige día y hora ahora. Se paga en el centro.',
  'elegir.paraMi': 'Es para mí',
  'elegir.paraMiDesc': 'Recibes un vale con un código para ir reservando tus sesiones.',
  'regalo.para': 'Nombre de quien lo va a disfrutar',
  'regalo.mensaje': 'Mensaje (opcional)',
  'regalo.tuNombre': 'Tu nombre',
  'regalo.tuEmail': 'Tu correo',
  'regalo.tuTelefono': 'Tu teléfono',
  'regalo.crear': 'Crear vale',
  'regalo.creando': 'Creando el vale…',
  'regalo.nota': 'El vale se podrá descargar en cuanto confirmemos el pago.',

  'vale.titulo': 'VALE REGALO',
  'vale.pagina': 'Tu vale regalo',
  'vale.comprobando': 'Buscando tu vale…',
  'vale.noEncontrado': 'No encontramos ese vale. Revisa el enlace o escríbenos.',
  'vale.pendiente': 'Vale creado. Falta el pago.',
  'vale.pendienteTexto': 'El importe es de {importe}. Te escribiremos para completar el pago; cuando esté confirmado podrás descargar el vale desde esta misma página. Guarda el enlace.',
  'vale.listo': 'Tu vale está listo.',
  'vale.listoTexto': 'Descárgalo y regálalo. Para reservar, basta con escribir el código {codigo} al pedir la cita en la web.',
  'vale.cancelado': 'Este vale se canceló.',
  'vale.descargar': 'Descargar el vale',
  'vale.reservar': 'Reservar con este vale',
  'vale.volver': 'Volver a la web',
  'vale.para': 'Para',
  'vale.codigo': 'Código',
  'vale.validoHasta': 'Válido hasta',
  'vale.shiatsu': 'SHIATSU',
  'vale.shiatsuSub': 'MASAJE TERAPÉUTICO JAPONÉS',
  'vale.masaje': 'MASAJE',
  'vale.camillaSub': 'EN CAMILLA DE {n} MIN',
  'vale.bonoShiatsu': 'BONO {n} SHIATSUS',
  'vale.bonoSesiones': 'BONO {n} SESIONES',
};

const en = {
  'meta.titulo': '{nombre} · Zen Shiatsu and massage in Estella',
  'meta.descripcion': '{nombre}: Zen Shiatsu and table massage in Estella-Lizarra. Book your appointment online in a minute: choose a day and a time.',
  'nav.saltar': 'Skip to booking',
  'nav.principal': 'Main navigation',
  'nav.masajes': 'Massages',
  'nav.reservas': 'Bookings',
  'nav.horario': 'Opening hours',
  'nav.reservar': 'Book',
  'nav.idioma': 'Language',
  'nav.inicio': 'Home',
  'portada.reservar': 'Book an appointment',
  'portada.ver': 'See the massages',
  'pie.admin': 'Admin access',

  'servicio.shiatsu': 'Zen Shiatsu',
  'servicio.camilla': 'Table massage',
  'producto.shiatsu-75': '75-minute session',
  'producto.shiatsu-bono-3': '3-session pass',
  'producto.shiatsu-bono-5': '5-session pass',
  'producto.camilla-60': '60-minute session',
  'producto.camilla-90': '90-minute session',
  'producto.camilla-bono-3': '3-session pass (60 min)',
  'producto.camilla-bono-5': '5-session pass (60 min)',
  'nota.shiatsu-bono-3': 'Expires 3 months after the first session',
  'nota.shiatsu-bono-5': 'Expires 3 months after the first session',
  'nota.camilla-bono-3': 'Expires after 3 months',
  'nota.camilla-bono-5': 'Expires after 3 months',
  'tarifa.elegir': 'Choose',
  'tarifas.de': '{servicio} prices',
  'minutos': '{n} minutes',

  'paso.masaje': 'Which massage would you like?',
  'paso.dia': 'Which day suits you?',
  'paso.turno': 'Choose a time of day',
  'paso.hora': 'Choose a time',
  'paso.datos': 'Your details',
  'grupo.masaje': 'Type of massage',
  'grupo.duracion': 'Length of {servicio}',
  'grupo.dias': 'Days available for booking',
  'grupo.turno': 'Time of day',
  'grupo.horas': 'Available times',
  'cal.anterior': 'Previous month',
  'cal.siguiente': 'Next month',
  'cal.iniciales': 'M,T,W,T,F,S,S',
  'cal.noDisponible': 'not available',
  'turno.manana': 'Morning',
  'turno.mediodia': 'Midday',
  'turno.tarde': 'Afternoon',
  'en.manana': 'in the morning',
  'en.mediodia': 'at midday',
  'en.tarde': 'in the afternoon',
  'turno.hasta': 'until {hora}',
  'turno.cerrado': 'Closed that day',
  'huecos.buscando': 'Looking for free times…',
  'huecos.ninguno': 'We have no free times left on {fecha} {turno}.',
  'huecos.probar': 'Try {turno}',
  'huecos.otroDia': 'Choose another day',
  'huecos.ningunoDia': 'We have no free times left on {fecha}.',
  'form.whatsapp': 'We will send the confirmation by WhatsApp to this number, and a reminder 24 hours before.',
  'form.comentario': 'Comments (optional)',
  'form.faltaTelefono': 'Enter your name and a phone number so we can confirm your appointment.',
  'confirmada.recordatorio': 'We will send you a reminder 24 hours before.',
  'llamada.titulo': 'Any questions? We will call you',
  'llamada.texto': 'Leave your name and phone number and we will call you to answer them, no strings attached.',
  'llamada.cuando': 'When is the best time to call you? (optional)',
  'llamada.enviar': 'Please call me',
  'llamada.hecho': 'Received. We will call you as soon as possible.',
  'empresas.descargar': 'Download the brochure (PDF)',
  'regalo.contacto': 'An email or a phone number is enough: that is where we send the voucher.',
  'vale.pagar': 'Pay with Bizum',
  'vale.abriendoPago': 'Opening the payment…',
  'vale.pendienteBizum': 'The amount is {importe}. Pay now with Bizum and you can download the voucher straight away from this same page. Keep the link.',
  'vale.caducaPrimera': 'Expires 3 months after the 1st session',
  'resumen': '{servicio}, {n} minutes · {fecha} at {hora}',

  'form.nombre': 'Name',
  'form.telefono': 'Phone',
  'form.email': 'Email',
  'form.contacto': 'One of the two is enough. We will send the confirmation to whichever you give us.',
  'form.canal': 'How would you like the message on your phone?',
  'form.vale': 'Gift voucher code (optional)',
  'form.valeAyuda': 'If you have a gift voucher or a pass, enter its code here.',
  'form.trampa': 'Leave this field empty',
  'form.confirmar': 'Confirm appointment',
  'form.confirmando': 'Confirming…',
  'form.privacidad': 'We only use your details to manage this appointment. By booking you accept the booking policy: changes and cancellations need 24 hours’ notice.',
  'confirmada.titulo': 'Appointment confirmed',
  'confirmada.cuando': '{servicio} · {fecha} at {hora} ({n} min)',
  'confirmada.otra': 'Book another appointment',
  'aviso.enviado.email': 'Confirmation email sent.',
  'aviso.enviado.whatsapp': 'Confirmation sent by WhatsApp.',
  'aviso.enviado.sms': 'Confirmation sent by SMS.',
  'aviso.simulado.email': 'You will receive the confirmation by email.',
  'aviso.simulado.whatsapp': 'You will receive the confirmation by WhatsApp.',
  'aviso.simulado.sms': 'You will receive the confirmation by SMS.',
  'aviso.error': 'We could not send you the message, but your appointment is saved.',

  'dias': 'Monday,Tuesday,Wednesday,Thursday,Friday,Saturday,Sunday',
  'horario.cerrado': 'Closed',
  'error.conexion': 'No connection. Check your network and try again.',
  'error.generico': 'Something went wrong. Please try again.',

  'elegir.titulo': 'What would you like to do?',
  'elegir.cerrar': 'Close',
  'elegir.volver': '← Back',
  'elegir.regalar': 'Give it as a gift',
  'elegir.regalarDesc': 'We create a gift voucher with the name of the person who will enjoy it, ready to download.',
  'elegir.reservar': 'Book an appointment',
  'elegir.reservarDesc': 'Choose a day and time now. You pay at the studio.',
  'elegir.paraMi': 'It is for me',
  'elegir.paraMiDesc': 'You get a voucher with a code to book your sessions one by one.',
  'regalo.para': 'Name of the person who will enjoy it',
  'regalo.mensaje': 'Message (optional)',
  'regalo.tuNombre': 'Your name',
  'regalo.tuEmail': 'Your email',
  'regalo.tuTelefono': 'Your phone',
  'regalo.crear': 'Create voucher',
  'regalo.creando': 'Creating the voucher…',
  'regalo.nota': 'The voucher can be downloaded as soon as we confirm the payment.',

  'vale.titulo': 'GIFT VOUCHER',
  'vale.pagina': 'Your gift voucher',
  'vale.comprobando': 'Looking for your voucher…',
  'vale.noEncontrado': 'We could not find that voucher. Check the link or write to us.',
  'vale.pendiente': 'Voucher created. Payment pending.',
  'vale.pendienteTexto': 'The amount is {importe}. We will write to you to complete the payment; once it is confirmed you can download the voucher from this same page. Keep the link.',
  'vale.listo': 'Your voucher is ready.',
  'vale.listoTexto': 'Download it and give it away. To book, just enter the code {codigo} when requesting the appointment on the website.',
  'vale.cancelado': 'This voucher was cancelled.',
  'vale.descargar': 'Download the voucher',
  'vale.reservar': 'Book with this voucher',
  'vale.volver': 'Back to the website',
  'vale.para': 'For',
  'vale.codigo': 'Code',
  'vale.validoHasta': 'Valid until',
  'vale.shiatsu': 'SHIATSU',
  'vale.shiatsuSub': 'JAPANESE THERAPEUTIC MASSAGE',
  'vale.masaje': 'MASSAGE',
  'vale.camillaSub': 'TABLE MASSAGE · {n} MIN',
  'vale.bonoShiatsu': '{n}-SHIATSU PASS',
  'vale.bonoSesiones': '{n}-SESSION PASS',
};

const eu = {
  'meta.titulo': '{nombre} · Shiatsu Zen eta masajea Lizarran',
  'meta.descripcion': '{nombre}: Shiatsu Zen eta ohatilako masajea Lizarran. Hartu hitzordua online minutu batean: aukeratu eguna eta ordua.',
  'nav.saltar': 'Joan erreserbara',
  'nav.principal': 'Nabigazio nagusia',
  'nav.masajes': 'Masajeak',
  'nav.reservas': 'Erreserbak',
  'nav.horario': 'Ordutegia',
  'nav.reservar': 'Erreserbatu',
  'nav.idioma': 'Hizkuntza',
  'nav.inicio': 'Hasiera',
  'portada.reservar': 'Hartu hitzordua',
  'portada.ver': 'Ikusi masajeak',
  'pie.admin': 'Administrazioa',

  'servicio.shiatsu': 'Shiatsu Zen',
  'servicio.camilla': 'Ohatilako masajea',
  'producto.shiatsu-75': '75 minutuko saioa',
  'producto.shiatsu-bono-3': '3 saioko bonua',
  'producto.shiatsu-bono-5': '5 saioko bonua',
  'producto.camilla-60': '60 minutuko saioa',
  'producto.camilla-90': '90 minutuko saioa',
  'producto.camilla-bono-3': '60 minutuko 3 saioko bonua',
  'producto.camilla-bono-5': '60 minutuko 5 saioko bonua',
  'nota.shiatsu-bono-3': 'Lehen saiotik 3 hilabetera iraungitzen da',
  'nota.shiatsu-bono-5': 'Lehen saiotik 3 hilabetera iraungitzen da',
  'nota.camilla-bono-3': '3 hilabetera iraungitzen da',
  'nota.camilla-bono-5': '3 hilabetera iraungitzen da',
  'tarifa.elegir': 'Aukeratu',
  'tarifas.de': '{servicio}: prezioak',
  'minutos': '{n} minutu',

  'paso.masaje': 'Zein masaje nahi duzu?',
  'paso.dia': 'Zein egun datorkizu ondo?',
  'paso.turno': 'Aukeratu txanda',
  'paso.hora': 'Aukeratu ordua',
  'paso.datos': 'Zure datuak',
  'grupo.masaje': 'Masaje mota',
  'grupo.duracion': 'Iraupena: {servicio}',
  'grupo.dias': 'Erreserbatzeko egun libreak',
  'grupo.turno': 'Txanda',
  'grupo.horas': 'Ordu libreak',
  'cal.anterior': 'Aurreko hilabetea',
  'cal.siguiente': 'Hurrengo hilabetea',
  'cal.iniciales': 'Al,Ar,Az,Og,Or,Lr,Ig',
  'cal.noDisponible': 'ez dago erabilgarri',
  'turno.manana': 'Goiza',
  'turno.mediodia': 'Eguerdia',
  'turno.tarde': 'Arratsaldea',
  'en.manana': 'goizean',
  'en.mediodia': 'eguerdian',
  'en.tarde': 'arratsaldean',
  'turno.hasta': '{hora} arte',
  'turno.cerrado': 'Egun horretan itxita',
  'huecos.buscando': 'Ordu libreak bilatzen…',
  'huecos.ninguno': 'Ez dugu ordu librerik: {fecha}, {turno}.',
  'huecos.probar': 'Probatu {turno}',
  'huecos.otroDia': 'Aukeratu beste egun bat',
  'huecos.ningunoDia': 'Ez dugu ordu librerik: {fecha}.',
  'form.whatsapp': 'Baieztapena WhatsApp bidez bidaliko dizugu zenbaki honetara, eta gogorarazpena 24 ordu lehenago.',
  'form.comentario': 'Iruzkinak (aukerakoa)',
  'form.faltaTelefono': 'Idatzi zure izena eta telefono bat, hitzordua baieztatzeko.',
  'confirmada.recordatorio': 'Gogorarazpena bidaliko dizugu 24 ordu lehenago.',
  'llamada.titulo': 'Zalantzarik? Deituko dizugu',
  'llamada.texto': 'Utzi zure izena eta telefonoa, eta deituko dizugu zalantzak argitzeko, konpromisorik gabe.',
  'llamada.cuando': 'Noiz datorkizu hobeto deitzea? (aukerakoa)',
  'llamada.enviar': 'Deitu iezadazue',
  'llamada.hecho': 'Jasota. Ahalik eta lasterren deituko dizugu.',
  'empresas.descargar': 'Deskargatu txostena (PDF)',
  'regalo.contacto': 'Posta elektroniko bat edo telefono bat nahikoa da: hara bidaliko dizugu txartela.',
  'vale.pagar': 'Ordaindu Bizum bidez',
  'vale.abriendoPago': 'Ordainketa irekitzen…',
  'vale.pendienteBizum': 'Zenbatekoa {importe} da. Ordaindu orain Bizum bidez eta txartela berehala deskargatu ahal izango duzu orri honetatik. Gorde esteka.',
  'vale.caducaPrimera': 'Lehen saiotik 3 hilabetera iraungitzen da',
  'resumen': '{servicio}, {n} minutu · {fecha}, {hora}',

  'form.nombre': 'Izena',
  'form.telefono': 'Telefonoa',
  'form.email': 'Posta elektronikoa',
  'form.contacto': 'Bietako bat nahikoa da. Baieztapena uzten diguzun horretara bidaliko dizugu.',
  'form.canal': 'Nola nahi duzu mezua mugikorrean?',
  'form.vale': 'Opari-txartelaren kodea (aukerakoa)',
  'form.valeAyuda': 'Opari-txartela edo bonua baduzu, idatzi hemen bere kodea.',
  'form.trampa': 'Ez bete eremu hau',
  'form.confirmar': 'Baieztatu hitzordua',
  'form.confirmando': 'Baieztatzen…',
  'form.privacidad': 'Zure datuak hitzordu hau kudeatzeko bakarrik erabiltzen ditugu. Erreserbatzean erreserba-politika onartzen duzu: aldaketak eta ezeztapenak 24 ordu lehenago jakinarazi behar dira.',
  'confirmada.titulo': 'Hitzordua baieztatuta',
  'confirmada.cuando': '{servicio} · {fecha}, {hora} ({n} min)',
  'confirmada.otra': 'Hartu beste hitzordu bat',
  'aviso.enviado.email': 'Baieztapen-mezua bidali dizugu postaz.',
  'aviso.enviado.whatsapp': 'Baieztapena WhatsApp bidez bidali dizugu.',
  'aviso.enviado.sms': 'Baieztapena SMS bidez bidali dizugu.',
  'aviso.simulado.email': 'Baieztapena posta elektronikoz jasoko duzu.',
  'aviso.simulado.whatsapp': 'Baieztapena WhatsApp bidez jasoko duzu.',
  'aviso.simulado.sms': 'Baieztapena SMS bidez jasoko duzu.',
  'aviso.error': 'Ezin izan dizugu mezua bidali, baina zure hitzordua gordeta dago.',

  'dias': 'Astelehena,Asteartea,Asteazkena,Osteguna,Ostirala,Larunbata,Igandea',
  'horario.cerrado': 'Itxita',
  'error.conexion': 'Ez dago konexiorik. Egiaztatu sarea eta saiatu berriro.',
  'error.generico': 'Errore bat gertatu da. Saiatu berriro.',

  'elegir.titulo': 'Zer egin nahi duzu?',
  'elegir.cerrar': 'Itxi',
  'elegir.volver': '← Itzuli',
  'elegir.regalar': 'Oparitu',
  'elegir.regalarDesc': 'Opari-txartela sortuko dugu, gozatuko duen pertsonaren izenarekin, deskargatzeko.',
  'elegir.reservar': 'Hartu hitzordua',
  'elegir.reservarDesc': 'Aukeratu eguna eta ordua orain. Zentroan ordaintzen da.',
  'elegir.paraMi': 'Niretzat da',
  'elegir.paraMiDesc': 'Kode bat duen txartela jasoko duzu, saioak banan-banan erreserbatzeko.',
  'regalo.para': 'Gozatuko duen pertsonaren izena',
  'regalo.mensaje': 'Mezua (aukerakoa)',
  'regalo.tuNombre': 'Zure izena',
  'regalo.tuEmail': 'Zure posta elektronikoa',
  'regalo.tuTelefono': 'Zure telefonoa',
  'regalo.crear': 'Sortu txartela',
  'regalo.creando': 'Txartela sortzen…',
  'regalo.nota': 'Ordainketa baieztatu bezain laster deskargatu ahal izango da txartela.',

  'vale.titulo': 'OPARI TXARTELA',
  'vale.pagina': 'Zure opari-txartela',
  'vale.comprobando': 'Zure txartela bilatzen…',
  'vale.noEncontrado': 'Ez dugu txartel hori aurkitu. Berrikusi esteka edo idatzi iezaguzu.',
  'vale.pendiente': 'Txartela sortuta. Ordainketa falta da.',
  'vale.pendienteTexto': 'Zenbatekoa {importe} da. Ordainketa osatzeko idatziko dizugu; baieztatutakoan, orri honetatik bertatik deskargatu ahal izango duzu txartela. Gorde esteka.',
  'vale.listo': 'Zure txartela prest dago.',
  'vale.listoTexto': 'Deskargatu eta oparitu. Erreserbatzeko, nahikoa da {codigo} kodea idaztea webgunean hitzordua eskatzean.',
  'vale.cancelado': 'Txartel hau bertan behera geratu da.',
  'vale.descargar': 'Deskargatu txartela',
  'vale.reservar': 'Erreserbatu txartel honekin',
  'vale.volver': 'Itzuli webgunera',
  'vale.para': 'Norentzat',
  'vale.codigo': 'Kodea',
  'vale.validoHasta': 'Noiz arte',
  'vale.shiatsu': 'SHIATSU',
  'vale.shiatsuSub': 'JAPONIAKO MASAJE TERAPEUTIKOA',
  'vale.masaje': 'MASAJEA',
  'vale.camillaSub': 'OHATILAN · {n} MIN',
  'vale.bonoShiatsu': '{n} SHIATSUKO BONUA',
  'vale.bonoSesiones': '{n} SAIOKO BONUA',
};

export const TEXTOS = Object.freeze({ es, en, eu });

export function idiomaValido(idioma) {
  return IDIOMAS.includes(idioma) ? idioma : IDIOMA_POR_DEFECTO;
}

/**
 * Texto en el idioma pedido, con sus variables sustituidas. Si falta la
 * traducción se usa el español; si tampoco existe, la propia clave.
 * @param {string} idioma
 * @param {string} clave
 * @param {Record<string, string | number>} [variables]
 */
export function traducir(idioma, clave, variables = {}) {
  const plantilla = TEXTOS[idiomaValido(idioma)][clave] ?? es[clave] ?? clave;
  return plantilla.replace(/\{(\w+)\}/g, (_, nombre) => String(variables[nombre] ?? ''));
}

/** Lista separada por comas (días de la semana, iniciales del calendario). */
export function lista(idioma, clave) {
  return traducir(idioma, clave).split(',');
}

function aUTC(fecha) {
  const [a, m, d] = fecha.split('-').map(Number);
  return new Date(Date.UTC(a, m - 1, d));
}

// Los navegadores no traen el euskera en sus formatos de fecha: se compone a mano.
const MESES_EU = ['urtarrila', 'otsaila', 'martxoa', 'apirila', 'maiatza', 'ekaina', 'uztaila', 'abuztua', 'iraila', 'urria', 'azaroa', 'abendua'];

/** «2026ko» / «2025eko»: el sufijo depende de cómo termina el número al leerlo. */
function urteaEu(anio) {
  const unidad = anio % 10;
  const decenaImpar = Math.floor(anio / 10) % 2 === 1;
  const conE = unidad === 1 || unidad === 5 || (unidad === 0 && decenaImpar);
  return `${anio}${conE ? 'eko' : 'ko'}`;
}

/** «martes, 8 de diciembre» en el idioma pedido. */
export function fechaLargaEn(idioma, fecha) {
  const dia = aUTC(fecha);
  if (idiomaValido(idioma) === 'eu') {
    const semana = lista('eu', 'dias')[(dia.getUTCDay() + 6) % 7].toLowerCase();
    const numero = dia.getUTCDate();
    return `${semana}, ${MESES_EU[dia.getUTCMonth()]}ren ${numero}${numero === 11 || numero === 31 ? '' : 'a'}`;
  }
  return new Intl.DateTimeFormat(LOCALE[idiomaValido(idioma)], {
    timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long',
  }).format(dia);
}

/** «8 de junio de 2027»; en euskera, la forma numérica habitual «2027/06/08». */
export function fechaCortaEn(idioma, fecha) {
  if (idiomaValido(idioma) === 'eu') return fecha.replaceAll('-', '/');
  return new Intl.DateTimeFormat(LOCALE[idiomaValido(idioma)], {
    timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric',
  }).format(aUTC(fecha));
}

export function mesEn(idioma, anio, mes) {
  if (idiomaValido(idioma) === 'eu') return `${urteaEu(anio)} ${MESES_EU[mes - 1]}`;
  return new Intl.DateTimeFormat(LOCALE[idiomaValido(idioma)], { timeZone: 'UTC', month: 'long', year: 'numeric' })
    .format(new Date(Date.UTC(anio, mes - 1, 1)));
}

/** Dirección de la portada en cada idioma: «/», «/en», «/eu». */
export function rutaDeIdioma(idioma) {
  return idioma === IDIOMA_POR_DEFECTO ? '/' : `/${idioma}`;
}

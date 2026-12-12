// Detalles de la portada que no son la reserva: menú del móvil, barra fija
// de «Reservar / Llamar» y aparición suave de los bloques al hacer scroll.

function iniciarMenu() {
  const cabecera = document.querySelector('.cabecera');
  const boton = document.getElementById('menu-boton');
  const menu = document.getElementById('menu');
  if (!cabecera || !boton || !menu) return;
  cabecera.classList.add('con-menu');
  const abrir = (abierta) => {
    cabecera.classList.toggle('es-abierta', abierta);
    boton.setAttribute('aria-expanded', String(abierta));
  };
  boton.addEventListener('click', () => abrir(!cabecera.classList.contains('es-abierta')));
  menu.addEventListener('click', (evento) => { if (evento.target.closest('a')) abrir(false); });
  document.addEventListener('keydown', (evento) => { if (evento.key === 'Escape') abrir(false); });
}

/** La barra se esconde mientras se está en la reserva: ahí ya no hace falta y estorba. */
function iniciarBarra() {
  const barra = document.getElementById('barra-movil');
  const reserva = document.getElementById('reservar');
  if (!barra || !reserva || !('IntersectionObserver' in window)) return;
  const observador = new IntersectionObserver(
    ([entrada]) => barra.classList.toggle('es-oculta', entrada.isIntersecting),
    { rootMargin: '-45% 0px -45% 0px' },
  );
  observador.observe(reserva);
}

const BLOQUES_QUE_APARECEN = [
  '.masajes > .antetitulo', '.masajes > h2', '.ficha', '.regalo', '.reserva__cabecera',
  '.contacto__datos', '.contacto__mapa', '.empresas__texto', '.empresas__media',
].join(', ');

function iniciarAparicion() {
  if (!('IntersectionObserver' in window)) return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const bloques = [...document.querySelectorAll(BLOQUES_QUE_APARECEN)];
  if (bloques.length === 0) return;
  const observador = new IntersectionObserver((entradas) => {
    for (const entrada of entradas) {
      if (!entrada.isIntersecting) continue;
      entrada.target.classList.add('es-visible');
      observador.unobserve(entrada.target);
    }
  }, { rootMargin: '0px 0px -8% 0px' });
  for (const bloque of bloques) {
    bloque.classList.add('revelar');
    observador.observe(bloque);
  }
  document.documentElement.classList.add('con-revelado');
}

iniciarMenu();
iniciarBarra();
iniciarAparicion();

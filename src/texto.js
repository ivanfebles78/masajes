// Conversión del texto que escribe el administrador a HTML seguro. Todo se
// escapa primero; las únicas etiquetas que salen son las que genera este módulo.

export function esc(valor) {
  return String(valor ?? '').replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

/** Texto de una línea: escapa y convierte *palabra* en énfasis. */
export function enLinea(texto) {
  return esc(texto).replace(/\*([^*\n]+)\*/g, '<em>$1</em>');
}

/** El mismo texto sin marcas, para atributos como `alt` o `title`. */
export function sinMarcas(texto) {
  return String(texto ?? '').replace(/\*([^*\n]+)\*/g, '$1');
}

function bloqueAHtml(bloque, etiquetaSub) {
  const lineas = bloque.split('\n').map((l) => l.trim()).filter(Boolean);
  if (lineas.every((l) => l.startsWith('- '))) {
    return `<ul class="rico__lista">${lineas.map((l) => `<li>${enLinea(l.slice(2))}</li>`).join('')}</ul>`;
  }
  const parrafo = (ls) => (ls.length > 0 ? `<p>${ls.map(enLinea).join('<br>')}</p>` : '');
  if (lineas[0].startsWith('## ')) {
    return `<${etiquetaSub} class="rico__sub">${enLinea(lineas[0].slice(3))}</${etiquetaSub}>${parrafo(lineas.slice(1))}`;
  }
  if (lineas[0].startsWith('> ')) {
    return `<p class="rico__nota">${lineas.map((l) => enLinea(l.replace(/^> ?/, ''))).join('<br>')}</p>`;
  }
  return parrafo(lineas);
}

/**
 * Texto de varios párrafos. Línea en blanco = párrafo nuevo; «- » = elemento de
 * lista; «## » = frase destacada; «> » = nota.
 * @param {string} texto
 * @param {string} [etiquetaSub] etiqueta HTML de las frases destacadas
 */
export function rico(texto, etiquetaSub = 'p') {
  return String(texto ?? '')
    .replace(/\r\n?/g, '\n')
    .split(/\n{2,}/)
    .map((b) => b.trim())
    .filter(Boolean)
    .map((b) => bloqueAHtml(b, etiquetaSub))
    .join('\n');
}

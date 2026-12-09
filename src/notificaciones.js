// Avisos de confirmación: correo real por Resend; WhatsApp y SMS simulados
// (se registran en el log y en la base de datos) hasta contratar proveedor.
import { buscarServicio } from './config.js';
import { fechaLarga } from './slots.js';

const URL_RESEND = 'https://api.resend.com/emails';
const TIEMPO_MAX_MS = 8000;

function escaparHtml(valor) {
  return String(valor).replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

function nombreServicio(cita) {
  return buscarServicio(cita.servicio)?.nombre ?? 'Masaje';
}

function textoConfirmacion(cita, ajustes) {
  const lineas = [
    `Hola ${cita.nombre}, tu cita en ${ajustes.nombre_salon} está confirmada:`,
    `${nombreServicio(cita)} · ${fechaLarga(cita.fecha)} a las ${cita.hora} (${cita.duracion} min).`,
  ];
  if (ajustes.direccion) lineas.push(ajustes.direccion);
  lineas.push(`Si necesitas cambiarla o anularla, avisa con al menos 24 horas de antelación${
    ajustes.telefono_salon ? ` al ${ajustes.telefono_salon}` : ''}.`);
  return lineas.join('\n');
}

function textoRecordatorio(cita, ajustes) {
  const lineas = [
    `Hola ${cita.nombre}, te recordamos tu cita en ${ajustes.nombre_salon}:`,
    `${nombreServicio(cita)} · ${fechaLarga(cita.fecha)} a las ${cita.hora} (${cita.duracion} min).`,
  ];
  if (ajustes.direccion) lineas.push(ajustes.direccion);
  if (ajustes.telefono_salon) lineas.push(`Si no puedes venir, avísanos cuanto antes al ${ajustes.telefono_salon}.`);
  return lineas.join('\n');
}

function htmlConfirmacion(cita, ajustes) {
  const e = escaparHtml;
  const contacto = ajustes.telefono_salon
    ? `<p style="margin:24px 0 0;color:#6b645a;font-size:14px">Si necesitas cambiarla o anularla, llámanos al ${e(ajustes.telefono_salon)}.</p>`
    : '';
  return `<!doctype html><html lang="es"><body style="margin:0;background:#f4efe6;font-family:Georgia,serif;color:#1c1a17">
<div style="max-width:520px;margin:0 auto;padding:40px 28px">
  <p style="margin:0;letter-spacing:.2em;text-transform:uppercase;font-size:12px;color:#20645c">${e(ajustes.nombre_salon)}</p>
  <h1 style="margin:12px 0 24px;font-size:28px;font-weight:normal">Tu cita está confirmada</h1>
  <p style="margin:0 0 20px;font-size:16px">Hola ${e(cita.nombre)}, te esperamos:</p>
  <div style="border-left:3px solid #20645c;padding:6px 0 6px 18px">
    <p style="margin:0 0 6px;font-size:13px;letter-spacing:.12em;text-transform:uppercase;color:#6b645a">${e(nombreServicio(cita))}</p>
    <p style="margin:0;font-size:20px">${e(fechaLarga(cita.fecha))}</p>
    <p style="margin:6px 0 0;font-size:20px">${e(cita.hora)} h · ${e(cita.duracion)} minutos</p>
    <p style="margin:6px 0 0;font-size:15px;color:#6b645a">${e(ajustes.direccion)}</p>
  </div>
  <p style="margin:24px 0 0;font-size:15px">Ven con ropa cómoda y, si puedes, llega cinco minutos antes.</p>
  ${contacto}
</div></body></html>`;
}

const euros = (centimos) => new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' }).format(centimos / 100);

function textoPedido(pedido, ajustes, urlBase) {
  const lineas = [
    `Hola ${pedido.nombre}, hemos recibido tu pago en ${ajustes.nombre_salon}.`,
    `Pedido ${pedido.codigo}:`,
    ...pedido.lineas.map((l) => `- ${l.cantidad} × ${l.nombre}: ${euros(l.precio_cent * l.cantidad)}`),
    `Total pagado: ${euros(pedido.total_cent)}`,
  ];
  if (pedido.es_regalo) {
    lineas.push(`Es un regalo${pedido.regalo_para ? ` para ${pedido.regalo_para}` : ''}. Te escribiremos para preparar la tarjeta regalo.`);
  }
  lineas.push(`Reserva tu sesión cuando quieras en ${urlBase}/#reservar indicando este mismo correo.`);
  if (ajustes.telefono_salon) lineas.push(`¿Dudas? Escríbenos al ${ajustes.telefono_salon}.`);
  return lineas.join('\n');
}

function htmlPedido(pedido, ajustes, urlBase) {
  const e = escaparHtml;
  const filas = pedido.lineas.map((l) => (
    `<tr><td style="padding:6px 0">${e(l.cantidad)} × ${e(l.nombre)}</td>` +
    `<td style="padding:6px 0;text-align:right;white-space:nowrap">${e(euros(l.precio_cent * l.cantidad))}</td></tr>`
  )).join('');
  const regalo = pedido.es_regalo
    ? `<p style="margin:20px 0 0;font-size:15px">Es un regalo${pedido.regalo_para ? ` para ${e(pedido.regalo_para)}` : ''}. Te escribiremos para preparar la tarjeta regalo.</p>`
    : '';
  return `<!doctype html><html lang="es"><body style="margin:0;background:#f4efe6;font-family:Georgia,serif;color:#1c1a17">
<div style="max-width:520px;margin:0 auto;padding:40px 28px">
  <p style="margin:0;letter-spacing:.2em;text-transform:uppercase;font-size:12px;color:#20645c">${e(ajustes.nombre_salon)}</p>
  <h1 style="margin:12px 0 24px;font-size:28px;font-weight:normal">Pago recibido</h1>
  <p style="margin:0 0 16px;font-size:16px">Hola ${e(pedido.nombre)}, gracias. Este es tu pedido <strong>${e(pedido.codigo)}</strong>:</p>
  <table style="width:100%;border-collapse:collapse;font-size:15px;border-top:1px solid #d8cfc0;border-bottom:1px solid #d8cfc0">${filas}</table>
  <p style="margin:14px 0 0;font-size:18px;text-align:right">Total pagado: <strong>${e(euros(pedido.total_cent))}</strong></p>
  ${regalo}
  <p style="margin:24px 0 0;font-size:15px">Reserva tu sesión cuando quieras en <a href="${e(urlBase)}/#reservar" style="color:#20645c">${e(urlBase.replace(/^https?:\/\//, ''))}</a>, indicando este mismo correo.</p>
</div></body></html>`;
}

export function crearNotificador({ env = process.env, fetchImpl = fetch, log = console } = {}) {
  /** Envía un correo por Resend. `ref` identifica el envío en los logs sin datos personales. */
  async function mandarCorreo({ destino, asunto, html, texto, ref }) {
    const base = { canal: 'email', destino };
    if (!env.RESEND_API_KEY || !env.MAIL_FROM) {
      log.warn('[avisos] Correo SIMULADO (faltan RESEND_API_KEY o MAIL_FROM):', ref);
      return { ...base, estado: 'simulado', detalle: 'Resend sin configurar' };
    }
    try {
      const respuesta = await fetchImpl(URL_RESEND, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${env.RESEND_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ from: env.MAIL_FROM, to: [destino], subject: asunto, html, text: texto }),
        signal: AbortSignal.timeout(TIEMPO_MAX_MS),
      });
      if (!respuesta.ok) {
        log.error('[avisos] Resend rechazó el correo:', ref, respuesta.status);
        return { ...base, estado: 'error', detalle: `Resend ${respuesta.status}` };
      }
      return { ...base, estado: 'enviado', detalle: '' };
    } catch (err) {
      log.error('[avisos] Fallo al enviar el correo:', ref, err.message);
      return { ...base, estado: 'error', detalle: err.message.slice(0, 200) };
    }
  }

  /** WhatsApp o SMS. Cuando haya proveedor, aquí se envía `mensaje` a `telefono`. */
  function enviarMensajeMovil({ canal, telefono, mensaje, ref }) {
    const via = canal ?? 'whatsapp';
    log.info(`[avisos] ${via.toUpperCase()} SIMULADO: ${ref} (${mensaje.length} caracteres)`);
    return { canal: via, destino: telefono, estado: 'simulado', detalle: 'Proveedor pendiente' };
  }

  /** Envía los avisos que correspondan según los datos que dejó el cliente. */
  async function enviarConfirmacion(cita, ajustes) {
    const avisos = [];
    if (cita.email) {
      avisos.push(await mandarCorreo({
        destino: cita.email,
        asunto: `Cita confirmada · ${fechaLarga(cita.fecha)} a las ${cita.hora}`,
        html: htmlConfirmacion(cita, ajustes),
        texto: textoConfirmacion(cita, ajustes),
        ref: `cita ${cita.id}`,
      }));
    }
    if (cita.telefono && cita.canal) {
      avisos.push(enviarMensajeMovil({
        canal: cita.canal, telefono: cita.telefono, mensaje: textoConfirmacion(cita, ajustes), ref: `cita ${cita.id}`,
      }));
    }
    return avisos;
  }

  /** Recordatorio el día antes de la cita, por los mismos medios que la confirmación. */
  async function enviarRecordatorio(cita, ajustes) {
    const mensaje = textoRecordatorio(cita, ajustes);
    const avisos = [];
    if (cita.telefono) {
      avisos.push(enviarMensajeMovil({ canal: cita.canal, telefono: cita.telefono, mensaje, ref: `recordatorio de la cita ${cita.id}` }));
    }
    if (cita.email) {
      const e = escaparHtml;
      avisos.push(await mandarCorreo({
        destino: cita.email,
        asunto: `Recordatorio · ${fechaLarga(cita.fecha)} a las ${cita.hora}`,
        html: `<!doctype html><html lang="es"><body style="font-family:Georgia,serif;color:#1c1a17">${mensaje.split('\n').map((l) => `<p>${e(l)}</p>`).join('')}</body></html>`,
        texto: mensaje,
        ref: `recordatorio de la cita ${cita.id}`,
      }));
    }
    return avisos;
  }

  /** Justificante de un pedido pagado online. */
  function enviarPedido(pedido, ajustes, urlBase) {
    return mandarCorreo({
      destino: pedido.email,
      asunto: `Pago recibido · pedido ${pedido.codigo}`,
      html: htmlPedido(pedido, ajustes, urlBase),
      texto: textoPedido(pedido, ajustes, urlBase),
      ref: `pedido ${pedido.codigo}`,
    });
  }

  /** Aviso al comprador de que su vale ya tiene el pago confirmado y se puede descargar. */
  async function enviarVale(vale, ajustes, urlBase) {
    const enlace = `${urlBase}/vale?t=${vale.token}`;
    const validez = vale.valido_hasta
      ? `Válido hasta el ${vale.valido_hasta.split('-').reverse().join('/')}.`
      : 'Caduca a los 3 meses de la primera sesión.';
    const texto = [
      `Hola ${vale.comprador_nombre}, hemos confirmado el pago de tu vale en ${ajustes.nombre_salon}.`,
      `Código: ${vale.codigo}. ${validez}`,
      `Descárgalo aquí: ${enlace}`,
      'Para reservar, basta con escribir el código al pedir la cita en la web.',
    ].join('\n');
    const e = escaparHtml;
    const html = `<!doctype html><html lang="es"><body style="margin:0;background:#f4efe6;font-family:Georgia,serif;color:#1c1a17">
<div style="max-width:520px;margin:0 auto;padding:40px 28px">
  <p style="margin:0;letter-spacing:.2em;text-transform:uppercase;font-size:12px;color:#20645c">${e(ajustes.nombre_salon)}</p>
  <h1 style="margin:12px 0 24px;font-size:28px;font-weight:normal">Tu vale está listo</h1>
  <p style="margin:0 0 16px;font-size:16px">Hola ${e(vale.comprador_nombre)}, hemos confirmado el pago. El código del vale es <strong>${e(vale.codigo)}</strong>.</p>
  <p style="margin:0 0 16px;font-size:16px"><a href="${e(enlace)}" style="color:#20645c">Descargar el vale</a></p>
  <p style="margin:0;font-size:15px;color:#6b645a">Para reservar, basta con escribir el código al pedir la cita en la web.</p>
</div></body></html>`;
    // Se avisa por todos los medios que dejó el comprador: teléfono, correo o ambos.
    const avisos = [];
    if (vale.comprador_telefono) {
      avisos.push(enviarMensajeMovil({ telefono: vale.comprador_telefono, mensaje: texto, ref: `vale ${vale.id}` }));
    }
    if (vale.comprador_email) {
      avisos.push(await mandarCorreo({
        destino: vale.comprador_email,
        asunto: `Tu vale ${vale.codigo} está listo`,
        html,
        texto,
        ref: `vale ${vale.id}`,
      }));
    }
    const fallo = avisos.find((a) => a.estado === 'error');
    return fallo ?? avisos[0] ?? { canal: 'ninguno', destino: '', estado: 'simulado', detalle: 'Sin datos de contacto' };
  }

  /**
   * Aviso al propio salón (por WhatsApp, a su teléfono de contacto) de que hay
   * una reserva nueva o un vale pagado. `lineas`: el texto, línea a línea.
   */
  function avisarAlSalon(ajustes, lineas, ref) {
    if (!ajustes.telefono_salon) return null;
    return enviarMensajeMovil({ canal: 'whatsapp', telefono: ajustes.telefono_salon, mensaje: lineas.join('\n'), ref: `salón: ${ref}` });
  }

  function avisarAlSalonDeCita(cita, ajustes) {
    return avisarAlSalon(ajustes, [
      'Nueva reserva en la web:',
      `${nombreServicio(cita)} · ${fechaLarga(cita.fecha)} a las ${cita.hora} (${cita.duracion} min).`,
      `${cita.nombre}${cita.telefono ? ` · ${cita.telefono}` : ''}`,
      ...(cita.comentario ? [`Comentario: ${cita.comentario}`] : []),
    ], `cita ${cita.id}`);
  }

  function avisarAlSalonDeVale(vale, ajustes) {
    const importe = `${(vale.precio_cent / 100).toFixed(2).replace('.', ',')} €`;
    return avisarAlSalon(ajustes, [
      'Vale pagado en la web:',
      `${nombreServicio(vale)}${vale.sesiones > 1 ? ` · bono de ${vale.sesiones} sesiones` : ''} · ${importe} · código ${vale.codigo}.`,
      `Comprador: ${vale.comprador_nombre}${vale.comprador_telefono ? ` · ${vale.comprador_telefono}` : ''}${vale.es_regalo ? ` · regalo para ${vale.para}` : ''}`,
    ], `vale ${vale.id}`);
  }

  return { enviarConfirmacion, enviarRecordatorio, enviarPedido, enviarVale, avisarAlSalonDeCita, avisarAlSalonDeVale };
}

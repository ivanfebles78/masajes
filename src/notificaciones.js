// Avisos: correo por Resend y WhatsApp por la API de WhatsApp Business (Meta).
// Sin sus claves, cada canal queda simulado (solo se registra). El SMS es siempre simulado.
import { nombreDeServicio } from './tratamientos.js';
import { fechaLarga } from './slots.js';

const URL_RESEND = 'https://api.resend.com/emails';
const TIEMPO_MAX_MS = 8000;
const VERSION_WHATSAPP = 'v21.0';

/**
 * Plantillas de WhatsApp (hay que darlas de alta en Meta con estos nombres y
 * este número de variables; ver el README). Meta no deja escribir texto libre
 * a quien no nos ha escrito en las últimas 24 horas: solo plantillas aprobadas.
 */
export const PLANTILLAS_WHATSAPP = Object.freeze({
  confirmacion: 'cita_confirmada',     // nombre, masaje, fecha, hora, dirección
  recordatorio: 'cita_recordatorio',   // nombre, masaje, fecha, hora, dirección
  vale: 'vale_listo',                  // nombre, código, enlace
  salonCita: 'salon_nueva_reserva',    // masaje, fecha y hora, cliente, comentario
  salonVale: 'salon_vale_pagado',      // masaje o bono, importe, código, comprador
});

/** Teléfono como lo pide Meta: solo cifras con prefijo de país (España por defecto). */
export function telefonoInternacional(telefono) {
  const cifras = String(telefono ?? '').replace(/\D/g, '').replace(/^00/, '');
  if (cifras.length === 9 && /^[6789]/.test(cifras)) return `34${cifras}`;
  return cifras;
}

/** Las variables de una plantilla no admiten saltos de línea ni ir vacías. */
const variable = (valor) => String(valor ?? '').replace(/\s+/g, ' ').trim().slice(0, 300) || '-';

function escaparHtml(valor) {
  return String(valor).replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

function nombreServicio(cita) {
  return nombreDeServicio(cita.servicio) ?? 'Masaje';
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

  const whatsappActivo = Boolean(env.WHATSAPP_TOKEN && env.WHATSAPP_PHONE_ID);

  /**
   * WhatsApp (plantilla aprobada, por la API de Meta) o SMS (simulado).
   * `plantilla`: clave de PLANTILLAS_WHATSAPP; `variables`: sus valores en orden.
   * Nunca lanza: devuelve el aviso con su estado.
   */
  async function enviarMensajeMovil({ canal, telefono, mensaje, plantilla, variables = [], ref }) {
    const via = canal ?? 'whatsapp';
    const base = { canal: via, destino: telefono };
    if (via !== 'whatsapp' || !whatsappActivo || !plantilla) {
      log.info(`[avisos] ${via.toUpperCase()} SIMULADO: ${ref} (${mensaje.length} caracteres)`);
      return { ...base, estado: 'simulado', detalle: 'Proveedor pendiente' };
    }
    try {
      const respuesta = await fetchImpl(
        `https://graph.facebook.com/${env.WHATSAPP_API_VERSION || VERSION_WHATSAPP}/${env.WHATSAPP_PHONE_ID}/messages`,
        {
          method: 'POST',
          headers: { Authorization: `Bearer ${env.WHATSAPP_TOKEN}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            messaging_product: 'whatsapp',
            to: telefonoInternacional(telefono),
            type: 'template',
            template: {
              name: PLANTILLAS_WHATSAPP[plantilla],
              language: { code: env.WHATSAPP_IDIOMA || 'es' },
              components: [{ type: 'body', parameters: variables.map((v) => ({ type: 'text', text: variable(v) })) }],
            },
          }),
          signal: AbortSignal.timeout(TIEMPO_MAX_MS),
        },
      );
      if (!respuesta.ok) {
        const error = await respuesta.json().catch(() => null);
        const motivo = String(error?.error?.message ?? '').slice(0, 160);
        log.error('[avisos] WhatsApp rechazó el mensaje:', ref, respuesta.status, motivo);
        return { ...base, estado: 'error', detalle: `WhatsApp ${respuesta.status}${motivo ? `: ${motivo}` : ''}` };
      }
      return { ...base, estado: 'enviado', detalle: '' };
    } catch (err) {
      log.error('[avisos] Fallo al enviar el WhatsApp:', ref, err.message);
      return { ...base, estado: 'error', detalle: err.message.slice(0, 200) };
    }
  }

  /** Variables comunes de las plantillas de cita. */
  const variablesDeCita = (cita, ajustes) => [
    cita.nombre, nombreServicio(cita), fechaLarga(cita.fecha), cita.hora, ajustes.direccion,
  ];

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
      avisos.push(await enviarMensajeMovil({
        canal: cita.canal, telefono: cita.telefono, mensaje: textoConfirmacion(cita, ajustes),
        plantilla: 'confirmacion', variables: variablesDeCita(cita, ajustes), ref: `cita ${cita.id}`,
      }));
    }
    return avisos;
  }

  /** Recordatorio el día antes de la cita, por los mismos medios que la confirmación. */
  async function enviarRecordatorio(cita, ajustes) {
    const mensaje = textoRecordatorio(cita, ajustes);
    const avisos = [];
    if (cita.telefono) {
      avisos.push(await enviarMensajeMovil({
        canal: cita.canal, telefono: cita.telefono, mensaje,
        plantilla: 'recordatorio', variables: variablesDeCita(cita, ajustes), ref: `recordatorio de la cita ${cita.id}`,
      }));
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
      avisos.push(await enviarMensajeMovil({
        telefono: vale.comprador_telefono, mensaje: texto,
        plantilla: 'vale', variables: [vale.comprador_nombre, vale.codigo, enlace], ref: `vale ${vale.id}`,
      }));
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
  async function avisarAlSalon(ajustes, plantilla, variables, ref) {
    // WHATSAPP_AVISOS_A: otro número para los avisos internos (por defecto, el del salón).
    const telefono = env.WHATSAPP_AVISOS_A || ajustes.telefono_salon;
    if (!telefono) return null;
    return enviarMensajeMovil({
      canal: 'whatsapp', telefono, mensaje: variables.join('\n'), plantilla, variables, ref: `salón: ${ref}`,
    });
  }

  function avisarAlSalonDeCita(cita, ajustes) {
    return avisarAlSalon(ajustes, 'salonCita', [
      `${nombreServicio(cita)} (${cita.duracion} min)`,
      `${fechaLarga(cita.fecha)} a las ${cita.hora}`,
      `${cita.nombre}${cita.telefono ? ` · ${cita.telefono}` : ''}`,
      cita.comentario || 'Sin comentario',
    ], `cita ${cita.id}`);
  }

  function avisarAlSalonDeVale(vale, ajustes) {
    const importe = `${(vale.precio_cent / 100).toFixed(2).replace('.', ',')} €`;
    return avisarAlSalon(ajustes, 'salonVale', [
      `${nombreServicio(vale)}${vale.sesiones > 1 ? ` · bono de ${vale.sesiones} sesiones` : ''}`,
      importe,
      vale.codigo,
      `${vale.comprador_nombre}${vale.comprador_telefono ? ` · ${vale.comprador_telefono}` : ''}${vale.es_regalo ? ` · regalo para ${vale.para}` : ''}`,
    ], `vale ${vale.id}`);
  }

  return { enviarConfirmacion, enviarRecordatorio, enviarPedido, enviarVale, avisarAlSalonDeCita, avisarAlSalonDeVale };
}

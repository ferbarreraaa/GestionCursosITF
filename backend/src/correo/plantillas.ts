// Plantillas originales. Un administrador puede cambiarlas desde Correos; aquí queda la versión a la que se restablecen.
export type Clave = 'acceso' | 'informacion' | 'inscripcion' | 'rechazo' | 'recordatorio' | 'certificado' | 'aviso';
type Plantilla = { nombre: string; uso: string; asunto: string; cuerpo: string; ejemplo: Record<string, string> };

const horario = '19 ene 2027, 18:00 a 20:00: Hechos generadores\n21 ene 2027, 18:00 a 20:00: Declaración mensual';
const boton = (t: string) => `<a class="boton" href="{{enlace}}">${t}</a>`;

export const PLANTILLAS: Record<Clave, Plantilla> = {
  acceso: {
    nombre: 'Enlace de acceso', uso: 'Para que una persona cree su contraseña.',
    asunto: 'Crea tu contraseña de ITF',
    cuerpo: `<h1>Hola, {{nombre}}</h1>
<p>Ya tienes una cuenta en la plataforma de cursos de ITF. Crea tu contraseña para entrar.</p>
${boton('Crear mi contraseña')}
<p>El enlace sirve una sola vez y vence en 7 días. No lo compartas, porque abre tu cuenta.</p>`,
    ejemplo: { nombre: 'Camila', enlace: '#' },
  },
  informacion: {
    nombre: 'Información del curso', uso: 'Respuesta a quien pidió información.',
    asunto: 'Información del curso {{curso}}',
    cuerpo: `<h1>{{curso}}</h1>
<p>Hola, {{nombre}}. Gracias por tu interés. Esta es la información del curso.</p>
<p>{{descripcion}}</p>
<p><strong>Expositor:</strong> {{expositor}}<br><strong>Horas acreditables:</strong> {{horas}}<br><strong>Inversión:</strong> {{precio}} por persona</p>
<h2>Horario</h2>
<p>{{horario}}</p>
<p>Para inscribirte, haz la transferencia y sube el comprobante en la página del curso.</p>
${boton('Ver el curso e inscribirme')}`,
    ejemplo: { nombre: 'Camila', curso: 'IVA para no contadores', descripcion: 'Aprende a identificar cuándo se causa el IVA y cómo se declara cada mes.', expositor: 'Valeria Rojas', horas: '4 h', precio: '$75.00', horario, enlace: '#' },
  },
  inscripcion: {
    nombre: 'Inscripción confirmada', uso: 'Al confirmar el pago o inscribir a alguien directamente.',
    asunto: 'Tu inscripción está confirmada: {{curso}}',
    cuerpo: `<h1>Tu lugar está confirmado</h1>
<p>Hola, {{nombre}}. Ya formas parte de <strong>{{curso}}</strong>.</p>
<h2>Horario</h2>
<p>{{horario}}</p>
<p>Entra a Google Meet con este mismo correo: así se registran tu asistencia y tus horas acreditables.</p>
<p>{{acceso}}</p>
${boton('Entrar a la plataforma')}`,
    ejemplo: { nombre: 'Camila', curso: 'IVA para no contadores', horario, acceso: 'Primero crea tu contraseña. El enlace sirve una sola vez y vence en 7 días.', enlace: '#' },
  },
  rechazo: {
    nombre: 'Pago no confirmado', uso: 'Al rechazar una solicitud.',
    asunto: 'No pudimos confirmar tu pago de {{curso}}',
    cuerpo: `<h1>No pudimos confirmar tu pago</h1>
<p>Hola, {{nombre}}. Revisamos tu solicitud para <strong>{{curso}}</strong> y no fue posible confirmarla.</p>
<p><strong>Motivo:</strong> {{motivo}}</p>
<p>Puedes corregirlo y enviar la solicitud de nuevo.</p>
${boton('Volver al curso')}`,
    ejemplo: { nombre: 'Camila', curso: 'IVA para no contadores', motivo: 'El comprobante no muestra el número de referencia.', enlace: '#' },
  },
  recordatorio: {
    nombre: 'Recordatorio de sesión', uso: 'Antes de una sesión, a todos los inscritos.',
    asunto: 'Recordatorio: {{tema}}, {{fecha}}',
    cuerpo: `<h1>{{tema}}</h1>
<p>Hola, {{nombre}}. Te recordamos la próxima sesión de <strong>{{curso}}</strong>.</p>
<p><strong>Fecha:</strong> {{fecha}}<br><strong>Hora:</strong> {{hora}}</p>
<p>Entra a Google Meet con este mismo correo para que se registre tu asistencia.</p>
${boton('Ver el material')}`,
    ejemplo: { nombre: 'Camila', curso: 'IVA para no contadores', tema: 'Declaración mensual', fecha: '21 ene 2027', hora: '18:00 a 20:00', enlace: '#' },
  },
  certificado: {
    nombre: 'Certificado listo', uso: 'A quienes ya tienen su certificado emitido.',
    asunto: 'Tu certificado de {{curso}}',
    cuerpo: `<h1>Tu certificado está listo</h1>
<p>Hola, {{nombre}}. Acreditaste <strong>{{horas}}</strong> en {{curso}}.</p>
<p>Ábrelo para descargarlo o imprimirlo. Cualquiera puede comprobar que es auténtico con el código <strong>{{codigo}}</strong>.</p>
${boton('Ver mi certificado')}`,
    ejemplo: { nombre: 'Camila', curso: 'IVA para no contadores', horas: '4 h', codigo: 'ITF-2027-EJEMPLO2', enlace: '#' },
  },
  aviso: {
    nombre: 'Aviso libre', uso: 'Un mensaje escrito por ti a los inscritos de un curso.',
    asunto: '{{asunto}}',
    cuerpo: `<h1>{{asunto}}</h1>
<p>Hola, {{nombre}}.</p>
<p>{{mensaje}}</p>
<p>Este aviso es para los inscritos de {{curso}}.</p>
${boton('Ir al curso')}`,
    ejemplo: { nombre: 'Camila', curso: 'IVA para no contadores', asunto: 'Cambio de horario', mensaje: 'La sesión del jueves empezará a las 18:30.\nEl resto del horario sigue igual.', enlace: '#' },
  },
};
export const CLAVES = Object.keys(PLANTILLAS) as [Clave, ...Clave[]];

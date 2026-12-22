// Envío de correos. Las rutas los agregan a la tabla `correos` y este proceso los manda uno por uno, con reintentos.
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import nodemailer from 'nodemailer';
import { crearEnlace } from '../lib/acceso.ts';
import { bd, type Consulta } from '../lib/bd.ts';
import { config } from '../lib/config.ts';
import { ErrorHttp } from '../lib/http.ts';
import { PLANTILLAS, type Clave } from './plantillas.ts';
import { LOGO, render } from './render.ts';

const INTENTOS = 3, CARPETA = join(config.archivos, 'correos-prueba');
const smtp = config.correo.modo === 'smtp' ? nodemailer.createTransport(config.correo.smtp) : null;
const prueba = nodemailer.createTransport({ streamTransport: true, buffer: true });

export type Nuevo = { plantilla: Clave; para: string; nombre: string; datos?: Record<string, string>; usuarioId?: number; cursoId?: number };
export function exigirCorreo() {
  if (config.correo.modo === 'inactivo') throw new ErrorHttp(409, 'El envío de correos no está configurado.');
}
/** Agrega correos a la cola. Llama a `despertar()` cuando la transacción ya se guardó. */
export async function encolar(c: Consulta, pedidoPor: number, lista: Nuevo[]) {
  exigirCorreo();
  if (!lista.length) return 0;
  await c.query(`insert into correos (plantilla, para, nombre, datos, usuario_id, curso_id, pedido_por)
    select x.plantilla, x.para, x.nombre, coalesce(x.datos, '{}'), x."usuarioId", x."cursoId", $2
    from jsonb_to_recordset($1::jsonb) as x(plantilla text, para text, nombre text, datos jsonb, "usuarioId" bigint, "cursoId" bigint)`, [JSON.stringify(lista), pedidoPor]);
  return lista.length;
}
export async function plantilla(clave: Clave) {
  const { rows: [p] } = await bd.query('select asunto, cuerpo from plantillas_correo where clave = $1', [clave]);
  return (p ?? PLANTILLAS[clave]) as { asunto: string; cuerpo: string };
}

export async function enviar(para: { name: string; address: string }, p: { asunto: string; cuerpo: string }, datos: Record<string, string>) {
  const { asunto, html, texto } = render(p, datos, 'cid:logo');
  const mensaje = { from: config.correo.de, replyTo: config.correo.responder || undefined, to: para, subject: asunto, html, text: texto, attachments: [{ filename: 'itf.png', content: LOGO, cid: 'logo', contentDisposition: 'inline' as const }] };
  if (smtp) await smtp.sendMail(mensaje);
  else {
    const r = await prueba.sendMail(mensaje);
    await mkdir(CARPETA, { recursive: true });
    await writeFile(join(CARPETA, `${Date.now()}-${para.address.replace(/[^\w.@-]/g, '_')}.eml`), r.message as Buffer);
  }
  return asunto;
}
export function explicar(e: unknown) {
  const x = e as { code?: string; responseCode?: number; message?: string };
  if (x.code === 'EAUTH') return 'El servidor de correo rechazó el usuario o la contraseña.';
  if (x.code === 'EENVELOPE') return 'El servidor de correo rechazó la dirección.';
  if (['ECONNECTION', 'ETIMEDOUT', 'ESOCKET', 'EDNS', 'ECONNREFUSED', 'ENOTFOUND'].includes(x.code ?? '')) return 'No hubo conexión con el servidor de correo.';
  return 'El servidor de correo no aceptó el mensaje.';
}
class Definitivo extends Error {}

type Correo = { id: number; plantilla: Clave; para: string; nombre: string; datos: Record<string, string>; usuario_id: number | null; intentos: number };
async function atender(m: Correo) {
  try {
    const datos: Record<string, string> = { ...m.datos, nombre: m.nombre.split(' ')[0] };
    if (m.usuario_id) {
      const { rows: [u] } = await bd.query('select activo, clave_hash is null as pendiente from usuarios where id = $1', [m.usuario_id]);
      if (!u?.activo) throw new Definitivo('La cuenta está suspendida.');
      // El enlace se crea al enviar, para que nunca quede escrito en la base.
      if (m.plantilla === 'acceso' || u.pendiente) datos.enlace = await crearEnlace(bd, m.usuario_id, false);
      else datos.enlace ??= `${config.appUrl}/entrar`;
      datos.acceso = u.pendiente ? 'Primero crea tu contraseña. El enlace sirve una sola vez y vence en 7 días.' : 'Entra con tu correo y tu contraseña de siempre.';
    }
    const asunto = await enviar({ name: m.nombre, address: m.para }, await plantilla(m.plantilla), datos);
    await bd.query(`update correos set estado = 'enviado', asunto = $2, error = '', enviado_en = now() where id = $1`, [m.id, asunto]);
  } catch (e) {
    const definitivo = e instanceof Definitivo || m.intentos >= INTENTOS || (e as { responseCode?: number }).responseCode! >= 500;
    if (!(e instanceof Definitivo)) console.error(`Correo ${m.id}:`, (e as Error).message);
    await bd.query(`update correos set estado = $2, error = $3, proximo_en = now() + $4 * interval '1 minute' where id = $1`,
      [m.id, definitivo ? 'fallido' : 'pendiente', e instanceof Definitivo ? e.message : explicar(e), m.intentos ** 2 * 2]);
  }
}
let trabajando: Promise<void> | null = null, detenido = false;
/** Manda lo que esté pendiente. Uno que quedó a medias por un reinicio se retoma a los 10 minutos. */
export function despertar() {
  if (config.correo.modo === 'inactivo' || detenido) return;
  trabajando ??= (async () => {
    while (!detenido) {
      const { rows: [m] } = await bd.query(`update correos set estado = 'enviando', intentos = intentos + 1, proximo_en = now() + interval '10 minutes'
        where id = (select id from correos where estado in ('pendiente', 'enviando') and proximo_en <= now() order by id for update skip locked limit 1)
        returning id, plantilla, para, nombre, datos, usuario_id, intentos`);
      if (!m) break;
      await atender(m);
    }
  })().catch((e) => console.error('Cola de correos:', e.message)).finally(() => { trabajando = null; });
}
export const iniciarCola = () => { despertar(); setInterval(despertar, 30_000).unref(); };
export const detenerCola = async () => { detenido = true; await trabajando; smtp?.close(); };

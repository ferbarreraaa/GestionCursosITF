// Convierte una plantilla en un correo. Los estilos van en línea porque muchos programas de correo ignoran las hojas de estilo.
import { readFileSync } from 'node:fs';
import { PLANTILLAS, type Clave } from './plantillas.ts';

export const LOGO = readFileSync(new URL('logo.png', import.meta.url));
const FUENTE = `font-family:'League Spartan','Segoe UI',Helvetica,Arial,sans-serif`;
const ESTILOS: [RegExp, string][] = [
  [/<h1>/g, `<h1 style="margin:0 0 16px;${FUENTE};font-size:28px;line-height:1.1;font-weight:600;color:#7231b8">`],
  [/<h2>/g, `<h2 style="margin:24px 0 8px;${FUENTE};font-size:18px;line-height:1.2;font-weight:600;color:#0a0a0a">`],
  [/<p>/g, '<p style="margin:0 0 16px">'],
  [/class="boton"/g, `style="display:inline-block;margin:8px 0 24px;padding:12px 22px;border-radius:18px;background:#7231b8;color:#ffffff;font-weight:600;text-decoration:none"`],
];
const escapar = (t: string) => t.replace(/[&<>"']/g, (x) => `&#${x.charCodeAt(0)};`);
const VARIABLE = /\{\{\s*(\w+)\s*\}\}/g;
export const variables = (t: string) => [...new Set([...t.matchAll(VARIABLE)].map((m) => m[1]))];

export function render(p: { asunto: string; cuerpo: string }, datos: Record<string, string>, logo: string) {
  const asunto = p.asunto.replace(VARIABLE, (_, k) => datos[k] ?? '').replace(/\s+/g, ' ').trim();
  let cuerpo = p.cuerpo.replace(VARIABLE, (_, k) => escapar(datos[k] ?? '').replace(/\r?\n/g, '<br>')).replace(/<p>\s*<\/p>\s*/g, '');
  const texto = cuerpo.replace(/<a[^>]*href="([^"]*)"[^>]*>(.*?)<\/a>/gs, '$2: $1\n').replace(/<br\s*\/?>/g, '\n').replace(/<\/(p|h\d|li|div)>/g, '\n').replace(/<[^>]+>/g, '')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n))).replace(/\n\s*\n+/g, '\n\n').trim();
  for (const [re, x] of ESTILOS) cuerpo = cuerpo.replace(re, x);
  const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${escapar(asunto)}</title></head>
<body style="margin:0;background:#f7f6f8"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f7f6f8"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border:1px solid #e6e4e8;border-radius:24px">
<tr><td style="padding:28px 32px 0"><img src="${logo}" width="150" height="86" alt="ITF, Instituto de Estudios Tributarios y Financieros" style="display:block;border:0"></td></tr>
<tr><td style="padding:28px 32px 16px;font-family:Geist,'Segoe UI',Helvetica,Arial,sans-serif;font-size:16px;line-height:1.55;color:#0a0a0a">${cuerpo}</td></tr>
</table></td></tr></table></body></html>`;
  return { asunto, html, texto };
}
/** Vista con datos de ejemplo. El logo va incrustado para poder mostrarla en el navegador. */
export const vista = (clave: Clave, p: { asunto: string; cuerpo: string }) => render(p, PLANTILLAS[clave].ejemplo, `data:image/png;base64,${LOGO.toString('base64')}`);

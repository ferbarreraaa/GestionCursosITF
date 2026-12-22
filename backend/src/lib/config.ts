import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const produccion = process.env.NODE_ENV === 'production';
const leer = (k: string) => {
  const v = process.env[k];
  if (!v) throw new Error(`Falta la variable ${k}. Revisa .env.example.`);
  return v;
};
export const config = {
  produccion,
  puerto: Number(process.env.API_PORT ?? process.env.PORT ?? 3000),
  appUrl: leer('APP_URL').replace(/\/$/, ''),
  baseDatos: leer('DATABASE_URL'),
  secreto: leer('SESSION_SECRET'),
  archivos: resolve(fileURLToPath(new URL('../../..', import.meta.url)), process.env.ARCHIVOS_DIR ?? './archivos'),
  correo: {
    // Sin SMTP_URL: en desarrollo los correos se guardan como archivos; en producción el envío queda apagado.
    modo: (process.env.SMTP_URL ? 'smtp' : produccion ? 'inactivo' : 'prueba') as 'smtp' | 'prueba' | 'inactivo',
    smtp: process.env.SMTP_URL ?? '',
    de: process.env.CORREO_DE || 'ITF <cursos@localhost>',
    responder: process.env.CORREO_RESPUESTA ?? '',
  },
  ia: process.env.IA_ACTIVA === 'si',
  banco: {
    nombre: process.env.BANCO_NOMBRE ?? '',
    cuenta: process.env.BANCO_CUENTA ?? '',
    titular: process.env.BANCO_TITULAR ?? '',
  },
};
if (config.correo.modo === 'smtp' && !process.env.CORREO_DE) throw new Error('Falta CORREO_DE: el nombre y la dirección que envían los correos.');
if (produccion && (config.secreto.length < 32 || config.secreto.startsWith('cambia-'))) {
  throw new Error('SESSION_SECRET debe ser un valor propio de al menos 32 caracteres en producción.');
}

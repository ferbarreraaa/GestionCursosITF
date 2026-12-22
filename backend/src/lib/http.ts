import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { bd } from './bd.ts';
import { config } from './config.ts';

export type Rol = 'admin' | 'encargado' | 'expositor' | 'participante';
export type Usuario = { id: number; nombre: string; correo: string; rol: Rol };
declare module 'express-session' {
  interface SessionData { usuarioId: number }
}
declare global {
  namespace Express { interface Locals { usuario?: Usuario } }
}

export class ErrorHttp extends Error {
  estado: number;
  constructor(estado: number, mensaje: string) {
    super(mensaje);
    this.estado = estado;
  }
}
export const noEncontrado = () => new ErrorHttp(404, 'No encontramos lo que buscas.');
export const yo = (res: Response) => res.locals.usuario as Usuario;
export const id = (req: Request, nombre = 'id') => {
  const n = Number(req.params[nombre]);
  if (!Number.isSafeInteger(n) || n < 1) throw noEncontrado();
  return n;
};

/** Lee el usuario en cada petición: si se suspende una cuenta, pierde el acceso al instante. */
export async function cargarUsuario(req: Request, res: Response, next: NextFunction) {
  if (req.session.usuarioId) {
    const { rows } = await bd.query('select id, nombre, correo, rol from usuarios where id = $1 and activo', [req.session.usuarioId]);
    res.locals.usuario = rows[0];
  }
  next();
}
export const exigir = (...roles: Rol[]) => (_req: Request, res: Response, next: NextFunction) => {
  const u = res.locals.usuario as Usuario | undefined;
  if (!u) throw new ErrorHttp(401, 'Inicia sesión para continuar.');
  if (roles.length && !roles.includes(u.rol)) throw new ErrorHttp(403, 'No tienes permiso para hacer esto.');
  next();
};
/** Protección CSRF: además de SameSite=Lax, los cambios deben venir de este mismo sitio. */
export function mismoOrigen(req: Request, _res: Response, next: NextFunction) {
  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    let host = '';
    try { host = new URL(req.get('origin') ?? '').host; } catch { /* sin origen válido */ }
    if (!host || (host !== req.get('host') && host !== new URL(config.appUrl).host)) throw new ErrorHttp(403, 'Solicitud rechazada: origen no permitido.');
  }
  next();
}
export function manejarError(e: unknown, req: Request, res: Response, next: NextFunction) {
  if (res.headersSent) return next(e);
  // Quien abre una descarga desde un enlace ve una página del sitio, no texto en JSON.
  if (e instanceof ErrorHttp && req.get('sec-fetch-mode') === 'navigate') return res.redirect(303, `/error/${e.estado}`);
  if (e instanceof ErrorHttp) return void res.status(e.estado).json({ error: e.message });
  if (e instanceof z.ZodError) return void res.status(400).json({ error: e.issues[0]?.message ?? 'Datos no válidos.' });
  const x = e as { code?: string; type?: string; status?: number };
  if (x.code === 'LIMIT_FILE_SIZE') return void res.status(413).json({ error: 'El archivo es demasiado grande.' });
  if (x.type === 'entity.too.large') return void res.status(413).json({ error: 'El contenido es demasiado grande.' });
  if (typeof x.status === 'number' && x.status < 500) return void res.status(x.status).json({ error: 'Solicitud no válida.' });
  console.error(e);
  res.status(500).json({ error: 'Algo falló de nuestro lado. Inténtalo de nuevo.' });
}

export const texto = (campo: string, max = 160) => z.string({ error: `Falta: ${campo}.` }).trim().min(1, `Falta: ${campo}.`).max(max, `${campo}: máximo ${max} caracteres.`);
export const correo = z.string({ error: 'Falta el correo.' }).trim().toLowerCase().pipe(z.email('El correo no es válido.').max(160));

import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { bd, transaccion } from '../lib/bd.ts';
import { hashToken } from '../lib/acceso.ts';
import { cifrarClave, verificarClave } from '../lib/clave.ts';
import { correo, ErrorHttp } from '../lib/http.ts';
import type { Request } from 'express';

export const auth = Router();
const limite = rateLimit({ windowMs: 15 * 60_000, limit: 20, skipSuccessfulRequests: true, standardHeaders: true, legacyHeaders: false, message: { error: 'Demasiados intentos. Espera 15 minutos.' } });

// Se genera un identificador de sesión nuevo al entrar, para evitar la fijación de sesión.
const abrirSesion = (req: Request, usuarioId: number) =>
  new Promise<void>((ok, mal) => req.session.regenerate((e) => {
    if (e) return mal(e);
    req.session.usuarioId = usuarioId;
    req.session.save((e2) => (e2 ? mal(e2) : ok()));
  }));

auth.get('/yo', (_req, res) => { res.json(res.locals.usuario ?? null); });

auth.post('/entrar', limite, async (req, res) => {
  const d = z.object({ correo, clave: z.string().max(200) }).parse(req.body);
  const { rows: [u] } = await bd.query('select id, nombre, correo, rol, activo, clave_hash from usuarios where correo = $1', [d.correo]);
  if (!(await verificarClave(d.clave, u?.clave_hash)) || !u.activo) throw new ErrorHttp(401, 'El correo o la contraseña no son correctos.');
  await abrirSesion(req, u.id);
  res.json({ id: u.id, nombre: u.nombre, correo: u.correo, rol: u.rol });
});

auth.post('/salir', (req, res, next) => {
  req.session.destroy((e) => (e ? next(e) : res.clearCookie('itf.sid').json({ ok: true })));
});

auth.post('/acceso', limite, async (req, res) => {
  const d = z.object({ token: z.string().max(100), clave: z.string().min(10, 'La contraseña debe tener al menos 10 caracteres.').max(200) }).parse(req.body);
  const hash = await cifrarClave(d.clave);
  const usuarioId = await transaccion(async (c) => {
    const { rows: [t] } = await c.query('delete from enlaces_acceso where token_hash = $1 and expira_en > now() returning usuario_id', [hashToken(d.token)]);
    if (!t) throw new ErrorHttp(400, 'El enlace ya se usó o venció. Pide uno nuevo al administrador.');
    const { rowCount } = await c.query('update usuarios set clave_hash = $1 where id = $2 and activo', [hash, t.usuario_id]);
    if (!rowCount) throw new ErrorHttp(403, 'Esta cuenta está suspendida.');
    await c.query('delete from enlaces_acceso where usuario_id = $1', [t.usuario_id]);
    await c.query(`delete from sesiones_web where (sess->>'usuarioId')::bigint = $1`, [t.usuario_id]);
    return t.usuario_id as number;
  });
  await abrirSesion(req, usuarioId);
  res.json({ ok: true });
});

import { Router } from 'express';
import { z } from 'zod';
import { bd, transaccion } from '../lib/bd.ts';
import { crearEnlace } from '../lib/acceso.ts';
import { correo, ErrorHttp, exigir, id, noEncontrado, texto, yo } from '../lib/http.ts';

export const usuarios = Router();
usuarios.use(exigir('admin'));
const rol = z.enum(['admin', 'encargado', 'expositor', 'participante'], 'Elige un rol válido.');

usuarios.get('/', async (_req, res) => {
  const { rows } = await bd.query(`select u.id, u.nombre, u.correo, u.rol, u.activo, u.clave_hash is null as pendiente,
    (select count(*) from cursos c where c.expositor_id = u.id) + (select count(*) from inscripciones i where i.usuario_id = u.id) as cursos
    from usuarios u order by u.nombre`);
  res.json(rows);
});
usuarios.post('/', async (req, res) => {
  const d = z.object({ nombre: texto('nombre', 120), correo, rol }).parse(req.body);
  const enlace = await transaccion(async (t) => {
    const { rows: [u] } = await t.query('insert into usuarios (nombre, correo, rol) values ($1, $2, $3) on conflict do nothing returning id', [d.nombre, d.correo, d.rol]);
    if (!u) throw new ErrorHttp(409, 'Ya existe un usuario con ese correo.');
    return crearEnlace(t, u.id);
  });
  res.status(201).json({ enlace });
});
usuarios.post('/:id/enlace', async (req, res) => {
  const { rowCount } = await bd.query('select 1 from usuarios where id = $1 and activo', [id(req)]);
  if (!rowCount) throw noEncontrado();
  res.json({ enlace: await crearEnlace(bd, id(req)) });
});
usuarios.patch('/:id', async (req, res) => {
  const d = z.object({ rol, activo: z.boolean() }).partial().parse(req.body), n = id(req);
  if (n === yo(res).id) throw new ErrorHttp(409, 'No puedes cambiar tu propia cuenta.');
  await transaccion(async (t) => {
    const { rows: [u] } = await t.query('select rol from usuarios where id = $1 for update', [n]);
    if (!u) throw noEncontrado();
    if (d.rol && d.rol !== u.rol) {
      const { rowCount } = await t.query('select 1 from cursos where expositor_id = $1 union all select 1 from inscripciones where usuario_id = $1', [n]);
      if (rowCount) throw new ErrorHttp(409, 'No se puede cambiar el rol: la persona tiene cursos.');
    }
    await t.query('update usuarios set rol = coalesce($2, rol), activo = coalesce($3, activo) where id = $1', [n, d.rol, d.activo]);
    if (d.activo === false) {
      await t.query(`delete from sesiones_web where (sess->>'usuarioId')::bigint = $1`, [n]);
      await t.query('delete from enlaces_acceso where usuario_id = $1', [n]);
    }
  });
  res.json({ ok: true });
});

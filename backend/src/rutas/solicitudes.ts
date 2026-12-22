import { Router } from 'express';
import { z } from 'zod';
import { despertar, encolar, type Nuevo } from '../correo/cola.ts';
import { datosDeInscripcion, datosDelCurso } from '../correo/datos.ts';
import { config } from '../lib/config.ts';
import { bd, HOY, transaccion, type Consulta } from '../lib/bd.ts';
import { enviarArchivo } from '../lib/archivos.ts';
import { receptorDte } from '../lib/dte.ts';
import { ErrorHttp, exigir, id, noEncontrado, texto, yo } from '../lib/http.ts';

export const solicitudes = Router();
solicitudes.use(exigir('admin'));

solicitudes.get('/', async (_req, res) => {
  const { rows } = await bd.query(`
    select s.*, a.nombre as comprobante, c.titulo as curso, c.precio, c.cupo,
      (select count(*) from inscripciones i where i.curso_id = c.id) as inscritos,
      coalesce((select json_agg(json_build_object('nombre', p.nombre, 'correo', p.correo, 'registro', p.registro_cvpcpa) order by p.nombre)
        from solicitud_participantes p where p.solicitud_id = s.id), '[]') as participantes
    from solicitudes s join cursos c on c.id = s.curso_id left join archivos a on a.id = s.comprobante_id
    order by s.creado_en desc`);
  res.json(rows);
});
solicitudes.get('/:id/comprobante', async (req, res) => {
  const { rows: [s] } = await bd.query('select comprobante_id from solicitudes where id = $1', [id(req)]);
  if (!s?.comprobante_id) throw noEncontrado();
  await enviarArchivo(res, s.comprobante_id);
});

/** Confirma el pago: crea las cuentas que falten e inscribe a todo el grupo, o a nadie. */
const avisar = z.object({ avisar: z.boolean().default(false) });
solicitudes.post('/:id/confirmar', async (req, res) => {
  const d = avisar.parse(req.body ?? {});
  const r = await transaccion(async (c) => {
    const { rows: [s] } = await c.query('select * from solicitudes where id = $1 for update', [id(req)]);
    if (!s) throw noEncontrado();
    if (s.estado !== 'por_validar') throw new ErrorHttp(409, 'Esta solicitud ya fue atendida.');
    const { rows: [curso] } = await c.query('select id, cupo from cursos where id = $1 for update', [s.curso_id]);
    const { rows: [{ n }] } = await c.query('select count(*) as n from inscripciones where curso_id = $1', [curso.id]);
    const { rows: grupo } = await c.query('select * from solicitud_participantes where solicitud_id = $1', [s.id]);
    if (n + grupo.length > curso.cupo) throw new ErrorHttp(409, `No alcanzan los cupos: quedan ${curso.cupo - n} y la solicitud es de ${grupo.length}.`);
    let nuevas = 0;
    const correos: Nuevo[] = [];
    for (const p of grupo) {
      const alta = await c.query(`insert into usuarios (nombre, correo, telefono, registro_cvpcpa, rol) values ($1, $2, $3, $4, 'participante') on conflict (correo) do nothing returning id`,
        [p.nombre, p.correo, s.tipo === 'persona' ? s.telefono : '', p.registro_cvpcpa]);
      nuevas += alta.rowCount ?? 0;
      const { rows: [u] } = await c.query('select id, rol from usuarios where correo = $1', [p.correo]);
      if (u.rol !== 'participante') throw new ErrorHttp(409, `${p.correo} pertenece a una cuenta del equipo. Pide otro correo.`);
      const i = await c.query('insert into inscripciones (curso_id, usuario_id, solicitud_id) values ($1, $2, $3) on conflict do nothing', [curso.id, u.id, s.id]);
      if (!i.rowCount) throw new ErrorHttp(409, `${p.nombre} ya está inscrito en este curso.`);
      correos.push({ plantilla: 'inscripcion', para: p.correo, nombre: p.nombre, usuarioId: u.id, cursoId: curso.id });
    }
    await c.query(`update solicitudes set estado = 'confirmada', motivo_rechazo = '' where id = $1`, [s.id]);
    if (d.avisar) {
      const datos = await datosDeInscripcion(c, [curso.id]);
      await encolar(c, yo(res).id, correos.map((m) => ({ ...m, datos })));
    }
    return { inscritos: grupo.length, nuevas };
  });
  if (d.avisar) despertar();
  res.json(r);
});
const cambiar = async (t: Consulta, idSolicitud: number, de: string, a: string, motivo: string) => {
  const { rowCount } = await t.query('update solicitudes set estado = $3, motivo_rechazo = $4 where id = $1 and estado = $2', [idSolicitud, de, a, motivo]);
  if (!rowCount) throw new ErrorHttp(409, 'Esta solicitud ya fue atendida.');
};
solicitudes.post('/:id/rechazar', async (req, res) => {
  const d = avisar.extend({ motivo: texto('el motivo', 500) }).parse(req.body), n = id(req);
  await transaccion(async (t) => {
    await cambiar(t, n, 'por_validar', 'rechazada', d.motivo);
    if (!d.avisar) return;
    const { rows: [s] } = await t.query('select curso_id, contacto, correo from solicitudes where id = $1', [n]);
    const { curso } = await datosDelCurso(t, s.curso_id);
    await encolar(t, yo(res).id, [{ plantilla: 'rechazo', para: s.correo.toLowerCase(), nombre: s.contacto, cursoId: s.curso_id, datos: { curso, motivo: d.motivo, enlace: `${config.appUrl}/curso/${s.curso_id}` } }]);
  });
  if (d.avisar) despertar();
  res.json({ ok: true });
});
solicitudes.post('/:id/reabrir', async (req, res) => {
  await cambiar(bd, id(req), 'rechazada', 'por_validar', '');
  res.json({ ok: true });
});
/** Corrige los datos fiscales o registra el DTE que se emitió en el sistema de facturación. */
solicitudes.put('/:id/dte', async (req, res) => {
  const d = z.object({ receptor: receptorDte, codigo: z.string().trim().toUpperCase().max(60).default('') }).parse(req.body);
  const { rows: [s] } = await bd.query('select estado, dte_codigo from solicitudes where id = $1', [id(req)]);
  if (!s) throw noEncontrado();
  if (s.estado === 'informacion') throw new ErrorHttp(409, 'Esta solicitud todavía no tiene un pago.');
  if (d.codigo && s.estado !== 'confirmada') throw new ErrorHttp(409, 'Confirma el pago antes de registrar el DTE.');
  await bd.query(`update solicitudes set dte_tipo = $2, dte_receptor = $3, dte_codigo = $4,
    dte_emitido_en = case when $4 = '' then null else coalesce(dte_emitido_en, ${HOY}) end where id = $1`, [id(req), d.receptor.tipo, d.receptor, d.codigo]);
  res.json({ ok: true });
});

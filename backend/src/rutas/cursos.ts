import { Router, type Response } from 'express';
import { z } from 'zod';
import { rateLimit } from 'express-rate-limit';
import { config } from '../lib/config.ts';
import { proponerCurso } from '../lib/ia.ts';
import { bd, HOY, transaccion, type Consulta } from '../lib/bd.ts';
import { borrarArchivo, conArchivo, enviarArchivo, MATERIAL, recibir } from '../lib/archivos.ts';
import { EMPRESA, horasAcreditadas, minutosEntre } from '../lib/horas.ts';
import { leerReporteMeet, normalizar } from '../lib/meet.ts';
import { ErrorHttp, exigir, id, noEncontrado, texto, yo } from '../lib/http.ts';

export const cursos = Router();
cursos.use(exigir());

/** Condición SQL de los cursos que puede ver cada rol. $1 siempre es el usuario. */
const ALCANCE = {
  admin: '$1::bigint is not null',
  encargado: '$1::bigint is not null',
  expositor: 'c.expositor_id = $1',
  participante: 'exists (select 1 from inscripciones i where i.curso_id = c.id and i.usuario_id = $1)',
};
async function cursoVisible(res: Response, cursoId: number) {
  const u = yo(res);
  const { rows: [c] } = await bd.query(`select c.*, e.nombre as expositor from cursos c join usuarios e on e.id = c.expositor_id where ${ALCANCE[u.rol]} and c.id = $2`, [u.id, cursoId]);
  if (!c) throw noEncontrado();
  return c;
}
async function sesionVisible(res: Response, sesionId: number) {
  const { rows: [s] } = await bd.query('select * from sesiones where id = $1', [sesionId]);
  if (!s) throw noEncontrado();
  return { s, c: await cursoVisible(res, s.curso_id) };
}

cursos.get('/cursos', async (_req, res) => {
  const u = yo(res);
  const { rows } = await bd.query(`
    select c.id, c.titulo, c.categoria, c.publicado, c.cupo, c.asistencia_minima, c.acreditacion, e.nombre as expositor,
      (select count(*) from inscripciones i where i.curso_id = c.id) as inscritos,
      coalesce((select json_agg(json_build_object('fecha', s.fecha, 'tema', s.tema, 'id', s.id, 'inicio', left(s.hora_inicio::text, 5), 'fin', left(s.hora_fin::text, 5),
        'registrada', s.asistencia_en is not null, 'minutos', (select a.minutos from asistencias a where a.sesion_id = s.id and a.usuario_id = $1)) order by s.fecha, s.hora_inicio) from sesiones s where s.curso_id = c.id), '[]') as sesiones
    from cursos c join usuarios e on e.id = c.expositor_id where ${ALCANCE[u.rol]} order by c.creado_en desc, c.id desc`, [u.id]);
  res.json(rows.map((c) => ({
    ...c,
    horas: c.sesiones.reduce((t: number, s: any) => t + minutosEntre(s.inicio, s.fin) / 60, 0),
    acreditadas: c.sesiones.reduce((t: number, s: any) => t + (s.registrada ? horasAcreditadas(c, minutosEntre(s.inicio, s.fin), s.minutos ?? 0) : 0), 0),
  })));
});

const datosSesion = z.object({
  tema: texto('tema de la sesión'), fecha: z.iso.date('La fecha no es válida.'),
  inicio: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'La hora de inicio no es válida.'),
  fin: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'La hora de fin no es válida.'),
}).refine((s) => s.fin > s.inicio, 'La hora de fin debe ser posterior a la de inicio.');
const listaSesiones = z.array(datosSesion).min(1, 'Agrega al menos una sesión.').max(60, 'Máximo 60 sesiones a la vez.');
const agregarSesiones = (t: Consulta, cursoId: number, l: z.infer<typeof listaSesiones>) => t.query(`insert into sesiones (curso_id, tema, fecha, hora_inicio, hora_fin)
  select $1, x.tema, x.fecha, x.inicio, x.fin from jsonb_to_recordset($2::jsonb) as x(tema text, fecha date, inicio time, fin time)`, [cursoId, JSON.stringify(l)]);
const datosCurso = z.object({
  descripcion: z.string().trim().max(1200, 'La descripción admite hasta 1200 caracteres.'),
  titulo: texto('nombre del curso'), categoria: texto('categoría', 60), expositorId: z.number().int(),
  precio: z.number().min(0).max(100_000), cupo: z.number().int().min(1).max(1000),
});
const revisarExpositor = async (n: number) => {
  const { rowCount } = await bd.query(`select 1 from usuarios where id = $1 and rol = 'expositor'`, [n]);
  if (!rowCount) throw new ErrorHttp(400, 'Elige un expositor válido.');
};
cursos.post('/cursos', exigir('admin'), async (req, res) => {
  const d = datosCurso.extend({ descripcion: datosCurso.shape.descripcion.default(''), sesiones: listaSesiones }).parse(req.body);
  await revisarExpositor(d.expositorId);
  const nuevo = await transaccion(async (t) => {
    const { rows: [c] } = await t.query('insert into cursos (titulo, categoria, expositor_id, precio, cupo, descripcion) values ($1, $2, $3, $4, $5, $6) returning id', [d.titulo, d.categoria, d.expositorId, d.precio, d.cupo, d.descripcion]);
    await agregarSesiones(t, c.id, d.sesiones);
    return c.id;
  });
  res.status(201).json({ id: nuevo });
});
cursos.patch('/cursos/:id', exigir('admin'), async (req, res) => {
  const d = datosCurso.extend({ publicado: z.boolean(), asistenciaMinima: z.number().int().min(1).max(100), acreditacion: z.enum(['completa', 'proporcional']) }).partial().parse(req.body);
  if (d.expositorId) await revisarExpositor(d.expositorId);
  if (d.cupo) {
    const { rows: [{ n }] } = await bd.query('select count(*) as n from inscripciones where curso_id = $1', [id(req)]);
    if (d.cupo < n) throw new ErrorHttp(409, `Ya hay ${n} inscritos: el cupo no puede ser menor.`);
  }
  const { rowCount } = await bd.query(`update cursos set titulo = coalesce($2, titulo), categoria = coalesce($3, categoria), expositor_id = coalesce($4, expositor_id), precio = coalesce($5, precio),
    cupo = coalesce($6, cupo), publicado = coalesce($7, publicado), asistencia_minima = coalesce($8, asistencia_minima), acreditacion = coalesce($9, acreditacion), descripcion = coalesce($10, descripcion) where id = $1`,
    [id(req), d.titulo, d.categoria, d.expositorId, d.precio, d.cupo, d.publicado, d.asistenciaMinima, d.acreditacion, d.descripcion]);
  if (!rowCount) throw noEncontrado();
  res.json({ ok: true });
});
cursos.post('/cursos/:id/sesiones', exigir('admin'), async (req, res) => {
  const d = z.object({ sesiones: listaSesiones }).parse(req.body), c = await cursoVisible(res, id(req));
  await agregarSesiones(bd, c.id, d.sesiones);
  res.status(201).json({ ok: true });
});
cursos.patch('/sesiones/:id', exigir('admin'), async (req, res) => {
  const d = datosSesion.parse(req.body), { s } = await sesionVisible(res, id(req));
  if (s.asistencia_en && (d.fecha !== s.fecha || d.inicio !== s.hora_inicio || d.fin !== s.hora_fin)) throw new ErrorHttp(409, 'Esta sesión ya tiene asistencia: solo se puede cambiar el tema.');
  await bd.query('update sesiones set tema = $2, fecha = $3, hora_inicio = $4, hora_fin = $5 where id = $1', [s.id, d.tema, d.fecha, d.inicio, d.fin]);
  res.json({ ok: true });
});
cursos.delete('/sesiones/:id', exigir('admin'), async (req, res) => {
  const { s, c } = await sesionVisible(res, id(req));
  await transaccion(async (t) => {
    await t.query('select 1 from cursos where id = $1 for update', [c.id]);
    const { rows: [x] } = await t.query('select (select count(*) from sesiones where curso_id = $1) as sesiones, (select count(*) from materiales where sesion_id = $2) as materiales', [c.id, s.id]);
    if (s.asistencia_en || x.materiales || s.grabacion_url) throw new ErrorHttp(409, 'Esta sesión ya tiene asistencia, material o grabación.');
    if (x.sesiones < 2) throw new ErrorHttp(409, 'El curso necesita al menos una sesión.');
    await t.query('delete from sesiones where id = $1', [s.id]);
  });
  res.json({ ok: true });
});
/** Qué funciones opcionales están encendidas en este servidor. */
cursos.get('/ajustes', exigir('admin'), (_req, res) => { res.json({ correo: config.correo.modo, ia: config.ia }); });
cursos.post('/cursos/propuesta', exigir('admin'), rateLimit({ windowMs: 60 * 60_000, limit: 30, message: { error: 'Pediste muchas propuestas. Inténtalo más tarde.' } }), async (req, res) => {
  const d = z.object({ titulo: texto('nombre del curso'), categoria: z.string().trim().max(60).default(''), sesiones: z.number().int().min(1).max(20), indicaciones: z.string().trim().max(1000).default('') }).parse(req.body);
  res.json(await proponerCurso(d));
});

cursos.get('/cursos/:id', async (req, res) => {
  const u = yo(res), c = await cursoVisible(res, id(req));
  const [ses, mat, ins, asi, cer] = await Promise.all([
    bd.query(`select id, tema, fecha, hora_inicio as inicio, hora_fin as fin, grabacion_url as grabacion, asistencia_en is not null as registrada, fecha <= ${HOY} as impartida from sesiones where curso_id = $1 order by fecha, hora_inicio`, [c.id]),
    bd.query(`select m.id, m.sesion_id, m.titulo, a.nombre as archivo, a.bytes, u.nombre as subido_por from materiales m join archivos a on a.id = m.archivo_id join usuarios u on u.id = m.subido_por
      join sesiones s on s.id = m.sesion_id where s.curso_id = $1 order by m.creado_en, m.id`, [c.id]),
    bd.query(`select u.id, u.nombre, u.correo ${u.rol === 'admin' ? `, u.activo and u.clave_hash is null as pendiente, i.nota, ${EMPRESA} as empresa` : ''}
      from inscripciones i join usuarios u on u.id = i.usuario_id left join solicitudes s on s.id = i.solicitud_id where i.curso_id = $1 order by u.nombre`, [c.id]),
    bd.query('select a.sesion_id, a.usuario_id, a.minutos, a.corregida_por is not null as corregida from asistencias a join sesiones s on s.id = a.sesion_id where s.curso_id = $1', [c.id]),
    bd.query('select usuario_id, codigo from certificados where curso_id = $1', [c.id]),
  ]);
  const sesiones = ses.rows.map((s) => ({ ...s, duracion: minutosEntre(s.inicio, s.fin), materiales: mat.rows.filter((m) => m.sesion_id === s.id) }));
  // El participante solo recibe su propia asistencia; el encargado no recibe datos de personas.
  const personas = u.rol === 'participante' ? ins.rows.filter((p) => p.id === u.id) : u.rol === 'encargado' ? [] : ins.rows;
  const porClave = new Map(asi.rows.map((a) => [`${a.sesion_id}:${a.usuario_id}`, a]));
  const participantes = personas.map((p) => {
    const asistencia = sesiones.map((s) => {
      const a = porClave.get(`${s.id}:${p.id}`), minutos = a?.minutos ?? 0;
      return { sesionId: s.id, minutos, corregida: !!a?.corregida, horas: s.registrada ? horasAcreditadas(c, s.duracion, minutos) : 0 };
    });
    return { ...p, asistencia, horas: asistencia.reduce((t, a) => t + a.horas, 0), certificado: cer.rows.find((k) => k.usuario_id === p.id)?.codigo ?? null };
  });
  res.json({
    id: c.id, titulo: c.titulo, descripcion: c.descripcion, expositor_id: c.expositor_id, categoria: c.categoria, publicado: c.publicado, expositor: c.expositor, precio: c.precio, cupo: c.cupo,
    asistencia_minima: c.asistencia_minima, acreditacion: c.acreditacion, inscritos: ins.rows.length,
    horas: sesiones.reduce((t, s) => t + s.duracion / 60, 0), sesiones, participantes,
  });
});

/* ---------- material y grabaciones ---------- */
const equipo = exigir('admin', 'encargado', 'expositor');
cursos.post('/sesiones/:id/materiales', equipo, ...recibir('archivo', 50), async (req, res) => {
  await conArchivo(req.file, MATERIAL, async (guardar) => {
    const { s } = await sesionVisible(res, id(req)), titulo = texto('título', 160).parse(req.body?.titulo);
    await transaccion(async (t) => t.query('insert into materiales (sesion_id, titulo, archivo_id, subido_por) values ($1, $2, $3, $4)', [s.id, titulo, await guardar(t), yo(res).id]));
  });
  res.status(201).json({ ok: true });
});
const material = async (res: Response, materialId: number) => {
  const { rows: [m] } = await bd.query('select * from materiales where id = $1', [materialId]);
  if (!m) throw noEncontrado();
  await sesionVisible(res, m.sesion_id);
  return m;
};
cursos.get('/materiales/:id/archivo', async (req, res) => enviarArchivo(res, (await material(res, id(req))).archivo_id));
cursos.delete('/materiales/:id', equipo, async (req, res) => {
  const m = await material(res, id(req));
  await bd.query('delete from materiales where id = $1', [m.id]);
  await borrarArchivo(m.archivo_id);
  res.json({ ok: true });
});
cursos.put('/sesiones/:id/grabacion', equipo, async (req, res) => {
  const { url } = z.object({ url: z.url({ protocol: /^https$/, error: 'Pega un enlace que empiece con https://' }).max(500).nullable() }).parse(req.body);
  const { s } = await sesionVisible(res, id(req));
  await bd.query('update sesiones set grabacion_url = $2 where id = $1', [s.id, url]);
  res.json({ ok: true });
});

/* ---------- asistencia ---------- */
const inscritosDe = async (cursoId: number) => (await bd.query('select u.id, u.nombre, u.correo from inscripciones i join usuarios u on u.id = i.usuario_id where i.curso_id = $1 order by u.nombre', [cursoId])).rows;
const yaImpartida = async (sesionId: number) => {
  const { rowCount } = await bd.query(`select 1 from sesiones where id = $1 and fecha <= ${HOY}`, [sesionId]);
  if (!rowCount) throw new ErrorHttp(409, 'Esta sesión todavía no se imparte.');
};
/** Lee el reporte y propone a quién corresponde cada conexión. No guarda nada. */
cursos.post('/sesiones/:id/asistencia/revisar', exigir('admin'), async (req, res) => {
  const { reporte } = z.object({ reporte: z.string().max(900_000) }).parse(req.body);
  const { s, c } = await sesionVisible(res, id(req));
  await yaImpartida(s.id);
  let filas;
  try { filas = leerReporteMeet(reporte); } catch (e) { throw new ErrorHttp(400, (e as Error).message); }
  const { rows: [exp] } = await bd.query('select nombre, correo from usuarios where id = $1', [c.expositor_id]);
  const inscritos = await inscritosDe(c.id), duracion = minutosEntre(s.hora_inicio, s.hora_fin);
  const esExpositor = (f: { nombre: string; correo: string }) => f.correo === exp.correo || normalizar(f.nombre) === normalizar(exp.nombre);
  const conexiones = filas.filter((f) => !esExpositor(f)).map((f) => {
    const porNombre = inscritos.filter((p) => normalizar(p.nombre) === normalizar(f.nombre));
    const p = inscritos.find((x) => x.correo === f.correo) ?? (porNombre.length === 1 ? porNombre[0] : undefined);
    return { ...f, minutos: Math.min(f.minutos, duracion), usuarioId: p?.id ?? null };
  });
  res.json({ conexiones, inscritos, duracion });
});
cursos.put('/sesiones/:id/asistencia', exigir('admin'), async (req, res) => {
  const { registros } = z.object({ registros: z.array(z.object({ usuarioId: z.number().int(), minutos: z.number().int().min(0) })).max(2000) }).parse(req.body);
  const { s, c } = await sesionVisible(res, id(req));
  await yaImpartida(s.id);
  const duracion = minutosEntre(s.hora_inicio, s.hora_fin), suma = new Map<number, number>();
  for (const r of registros) suma.set(r.usuarioId, Math.min(duracion, (suma.get(r.usuarioId) ?? 0) + r.minutos));
  const inscritos = await inscritosDe(c.id);
  await transaccion(async (t) => {
    await t.query('delete from asistencias where sesion_id = $1', [s.id]);
    await t.query('insert into asistencias (sesion_id, usuario_id, minutos) select $1, * from unnest($2::bigint[], $3::int[])', [s.id, inscritos.map((p) => p.id), inscritos.map((p) => suma.get(p.id) ?? 0)]);
    await t.query('update sesiones set asistencia_en = now() where id = $1', [s.id]);
  });
  res.json({ ok: true });
});
cursos.put('/sesiones/:id/asistencia/:usuarioId', exigir('admin'), async (req, res) => {
  const { minutos } = z.object({ minutos: z.number({ error: 'Escribe los minutos.' }).int().min(0) }).parse(req.body);
  const { s, c } = await sesionVisible(res, id(req)), usuarioId = id(req, 'usuarioId');
  if (!s.asistencia_en) throw new ErrorHttp(409, 'Primero importa el reporte de esta sesión.');
  if (minutos > minutosEntre(s.hora_inicio, s.hora_fin)) throw new ErrorHttp(400, 'Los minutos superan la duración de la sesión.');
  if (!(await inscritosDe(c.id)).some((p) => p.id === usuarioId)) throw noEncontrado();
  await bd.query('insert into asistencias values ($1, $2, $3, $4) on conflict (sesion_id, usuario_id) do update set minutos = $3, corregida_por = $4', [s.id, usuarioId, minutos, yo(res).id]);
  res.json({ ok: true });
});

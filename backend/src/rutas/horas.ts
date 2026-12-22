import { randomInt } from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { bd, HOY, transaccion, type Consulta } from '../lib/bd.ts';
import { EMPRESA, horasAcreditadas, minutosEntre } from '../lib/horas.ts';
import { ErrorHttp, exigir, id, noEncontrado, yo } from '../lib/http.ts';

export const horas = Router();
horas.use(exigir());

type Filtro = { desde?: string; hasta?: string; usuarioId?: number; cursoId?: number };
type Fila = { usuarioId: number; nombre: string; correo: string; registro: string; empresa: string; cursoId: number; curso: string; horas: number; minutos: number; duracion: number };
/** Horas acreditadas por persona y curso. Con fechas, cuenta solo las sesiones de ese periodo. */
async function calcular(c: Consulta, f: Filtro) {
  const { rows } = await c.query(`
    select u.id as usuario_id, u.nombre, u.correo, u.registro_cvpcpa as registro, ${EMPRESA} as empresa,
      c.id as curso_id, c.titulo, c.asistencia_minima, c.acreditacion, ses.hora_inicio, ses.hora_fin, coalesce(a.minutos, 0) as minutos
    from inscripciones i join usuarios u on u.id = i.usuario_id join cursos c on c.id = i.curso_id
      left join solicitudes s on s.id = i.solicitud_id
      join sesiones ses on ses.curso_id = c.id and ses.asistencia_en is not null
      left join asistencias a on a.sesion_id = ses.id and a.usuario_id = u.id
    where ($1::date is null or ses.fecha >= $1) and ($2::date is null or ses.fecha <= $2) and ($3::bigint is null or u.id = $3) and ($4::bigint is null or c.id = $4)
    order by u.nombre, u.id, c.titulo`, [f.desde ?? null, f.hasta ?? null, f.usuarioId ?? null, f.cursoId ?? null]);
  const por = new Map<string, Fila>();
  for (const r of rows) {
    const k = `${r.usuario_id}:${r.curso_id}`, duracion = minutosEntre(r.hora_inicio, r.hora_fin);
    let p = por.get(k);
    if (!p) por.set(k, p = { usuarioId: r.usuario_id, nombre: r.nombre, correo: r.correo, registro: r.registro, empresa: r.empresa, cursoId: r.curso_id, curso: r.titulo, horas: 0, minutos: 0, duracion: 0 });
    p.horas += horasAcreditadas(r, duracion, r.minutos);
    p.minutos += r.minutos;
    p.duracion += duracion;
  }
  return [...por.values()];
}
const ANIOS = `select distinct extract(year from s.fecha)::int as a from sesiones s where`;

/** Las horas de quien tiene la sesión abierta. */
horas.get('/horas', exigir('participante'), async (req, res) => {
  const u = yo(res);
  const { rows } = await bd.query(`${ANIOS} s.asistencia_en is not null and exists (select 1 from inscripciones i where i.curso_id = s.curso_id and i.usuario_id = $1) order by a desc`, [u.id]);
  const anios = rows.map((x) => x.a as number), anio = z.coerce.number().int().min(2000).max(2999).optional().parse(req.query.anio) ?? anios[0];
  const { rows: certificados } = await bd.query('select curso_id, codigo from certificados where usuario_id = $1', [u.id]);
  res.json({ anios, anio: anio ?? null, filas: anio ? await calcular(bd, { desde: `${anio}-01-01`, hasta: `${anio}-12-31`, usuarioId: u.id }) : [], certificados });
});
/** Reporte general: los cursos impartidos en el periodo y el detalle de cada persona en cada curso. */
horas.get('/horas/reporte', exigir('admin'), async (req, res) => {
  const { rows } = await bd.query(`${ANIOS} s.fecha <= ${HOY} order by a desc`);
  const anios = rows.map((x) => x.a as number), fecha = z.iso.date('La fecha no es válida.').optional();
  const q = z.object({ desde: fecha, hasta: fecha }).parse(req.query);
  const desde = q.desde ?? `${anios[0] ?? 2000}-01-01`, hasta = q.hasta ?? `${anios[0] ?? 2000}-12-31`;
  if (desde > hasta) throw new ErrorHttp(400, 'La fecha inicial debe ser anterior a la final.');
  const [cursos, filas] = await Promise.all([
    bd.query(`select c.id, c.titulo, c.categoria, e.nombre as expositor, min(s.fecha) as desde, max(s.fecha) as hasta,
        count(*) as sesiones, count(s.asistencia_en) as registradas, sum(extract(epoch from s.hora_fin - s.hora_inicio)) / 3600 as horas,
        (select count(*) from inscripciones i where i.curso_id = c.id) as inscritos
      from cursos c join usuarios e on e.id = c.expositor_id join sesiones s on s.curso_id = c.id
      where s.fecha between $1 and $2 and s.fecha <= ${HOY} group by c.id, e.nombre order by min(s.fecha) desc, c.id`, [desde, hasta]),
    calcular(bd, { desde, hasta }),
  ]);
  res.json({ anios, desde, hasta, cursos: cursos.rows, filas });
});

// Sin caracteres que se confundan (0/O, 1/I). Es aleatorio para que nadie recorra la lista de códigos.
const codigo = (anio: string) => `ITF-${anio}-${Array.from({ length: 8 }, () => '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'[randomInt(32)]).join('')}`;

/** Emite los certificados que faltan de un curso con toda su asistencia registrada. */
horas.post('/cursos/:id/certificados', exigir('admin'), async (req, res) => {
  const emitidos = await transaccion(async (t) => {
    const { rows: [c] } = await t.query('select c.*, u.nombre as expositor from cursos c join usuarios u on u.id = c.expositor_id where c.id = $1 for update of c', [id(req)]);
    if (!c) throw noEncontrado();
    const { rows: [s] } = await t.query('select min(fecha) as desde, max(fecha) as hasta, count(*) as total, count(asistencia_en) as listas from sesiones where curso_id = $1', [c.id]);
    if (!s.total || s.total !== s.listas) throw new ErrorHttp(409, 'Falta registrar la asistencia de alguna sesión.');
    let n = 0;
    for (const p of await calcular(t, { cursoId: c.id })) {
      if (p.horas <= 0) continue;
      const r = await t.query(`insert into certificados (codigo, curso_id, usuario_id, nombre, curso, expositor, horas, desde, hasta) values ($1, $2, $3, $4, $5, $6, $7, $8, $9) on conflict (curso_id, usuario_id) do nothing`,
        [codigo(s.hasta.slice(0, 4)), c.id, p.usuarioId, p.nombre, c.titulo, c.expositor, p.horas, s.desde, s.hasta]);
      n += r.rowCount ?? 0;
    }
    return n;
  });
  res.json({ emitidos });
});

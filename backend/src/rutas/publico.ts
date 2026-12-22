import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { bd, HOY, transaccion, type Consulta } from '../lib/bd.ts';
import { COMPROBANTE, conArchivo, recibir } from '../lib/archivos.ts';
import { config } from '../lib/config.ts';
import { receptorDte } from '../lib/dte.ts';
import { correo, ErrorHttp, id, noEncontrado, texto } from '../lib/http.ts';

export const publico = Router();

const CURSO = `select c.id, c.titulo, c.descripcion, c.categoria, c.precio, u.nombre as expositor,
  greatest(c.cupo - (select count(*) from inscripciones i where i.curso_id = c.id), 0) as libres,
  json_agg(json_build_object('tema', s.tema, 'fecha', s.fecha, 'inicio', left(s.hora_inicio::text, 5), 'fin', left(s.hora_fin::text, 5)) order by s.fecha, s.hora_inicio) as sesiones,
  sum(extract(epoch from s.hora_fin - s.hora_inicio)) / 3600 as horas
  from cursos c join usuarios u on u.id = c.expositor_id join sesiones s on s.curso_id = c.id
  where c.publicado`;
// Solo se ofrecen cursos que todavía no empiezan o que siguen en marcha.
const VIGENTE = `group by c.id, u.nombre having max(s.fecha) >= ${HOY}`;

publico.get('/cursos', async (_req, res) => {
  const { rows } = await bd.query(`${CURSO} ${VIGENTE} order by min(s.fecha)`);
  res.json(rows);
});
publico.get('/cursos/:id', async (req, res) => {
  const { rows: [c] } = await bd.query(`${CURSO} and c.id = $1 ${VIGENTE}`, [id(req)]);
  if (!c) throw noEncontrado();
  res.json({ ...c, banco: config.banco });
});

const persona = z.object({ nombre: texto('nombre del participante', 120), correo, registro: z.string().trim().max(40).default('') });
const base = { contacto: texto('nombre', 120), correo, telefono: texto('teléfono', 30) };
const solicitud = z.discriminatedUnion('estado', [
  z.object({ estado: z.literal('informacion'), ...base }),
  z.object({
    estado: z.literal('por_validar'), ...base,
    tipo: z.enum(['persona', 'empresa']),
    referencia: z.string().trim().max(60).default(''),
    participantes: z.array(persona).min(1, 'Agrega al menos un participante.').max(100, 'Máximo 100 participantes por solicitud.')
      .refine((l) => new Set(l.map((p) => p.correo)).size === l.length, 'Cada participante necesita un correo distinto.'),
    dte: receptorDte,
  }),
]);
const limite = rateLimit({ windowMs: 60 * 60_000, limit: 20, standardHeaders: true, legacyHeaders: false, message: { error: 'Enviaste muchas solicitudes. Inténtalo más tarde.' } });

publico.post('/cursos/:id/solicitudes', limite, ...recibir('comprobante', 10), async (req, res) => {
  const cursoId = id(req);
  let crudo: unknown;
  try { crudo = JSON.parse(req.body?.datos); } catch { throw new ErrorHttp(400, 'Datos no válidos.'); }
  const guardar = (c: Consulta, archivo: string | null, d: z.infer<typeof solicitud>, precio: number) => {
    const ins = d.estado === 'por_validar' ? d : null;
    return c.query(
      `insert into solicitudes (curso_id, tipo, estado, contacto, correo, telefono, monto, referencia, comprobante_id, dte_tipo, dte_receptor)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) returning id`,
      [cursoId, ins?.tipo ?? 'persona', d.estado, d.contacto, d.correo, d.telefono, precio * (ins?.participantes.length ?? 0), ins?.referencia ?? '', archivo, ins?.dte.tipo ?? null, ins?.dte ?? {}],
    );
  };
  const enviar = async (guardarArchivo?: (c: Consulta) => Promise<string>) => {
    const d = solicitud.parse(crudo);
    if (d.estado === 'por_validar' && d.tipo === 'persona' && d.participantes.length !== 1) throw new ErrorHttp(400, 'Una inscripción personal lleva un solo participante.');
    const { rows: [c] } = await bd.query(`${CURSO} and c.id = $1 ${VIGENTE}`, [cursoId]);
    if (!c) throw noEncontrado();
    if (d.estado === 'por_validar' && d.participantes.length > c.libres) throw new ErrorHttp(409, c.libres ? `Solo quedan ${c.libres} cupos en este curso.` : 'Este curso ya no tiene cupos.');
    await transaccion(async (t) => {
      const { rows: [s] } = await guardar(t, guardarArchivo ? await guardarArchivo(t) : null, d, c.precio);
      if (d.estado === 'por_validar') for (const p of d.participantes) await t.query('insert into solicitud_participantes values ($1, $2, $3, $4)', [s.id, p.correo, p.nombre, p.registro]);
    });
  };
  if ((crudo as { estado?: string })?.estado === 'informacion' && !req.file) await enviar();
  else if (!req.file) throw new ErrorHttp(400, 'Adjunta el comprobante de la transferencia.');
  else await conArchivo(req.file, COMPROBANTE, enviar);
  res.status(201).json({ ok: true });
});

publico.get('/certificados/:codigo', rateLimit({ windowMs: 60_000, limit: 30, message: { error: 'Demasiadas consultas. Espera un minuto.' } }), async (req, res) => {
  const { rows: [k] } = await bd.query('select * from certificados where codigo = upper($1)', [req.params.codigo]);
  if (!k) throw new ErrorHttp(404, 'No existe un certificado con ese código.');
  const { usuario_id: _u, curso_id: _c, ...datos } = k;
  res.json(datos);
});

import { Router } from 'express';
import { z } from 'zod';
import { despertar, encolar, type Nuevo } from '../correo/cola.ts';
import { datosDeInscripcion } from '../correo/datos.ts';
import { crearEnlace } from '../lib/acceso.ts';
import { transaccion, type Consulta } from '../lib/bd.ts';
import { correo, ErrorHttp, exigir, id, noEncontrado, texto, yo } from '../lib/http.ts';

export const inscripciones = Router();
const admin = exigir('admin');

const fila = z.object({
  nombre: texto('nombre', 120), correo,
  registro: z.string().trim().max(40, 'El registro es demasiado largo.').default(''),
  telefono: z.string().trim().max(30, 'El teléfono es demasiado largo.').default(''),
  empresa: z.string().trim().max(160, 'La empresa es demasiado larga.').default(''),
});
const cuerpo = z.object({
  filas: z.array(z.record(z.string(), z.unknown())).min(1, 'La lista está vacía.').max(500, 'Máximo 500 personas por carga.'),
  cursoIds: z.array(z.number().int()).max(50).transform((l) => [...new Set(l)]),
  nota: z.string().trim().max(200).default(''),
  avisar: z.boolean().default(false),
});
type Persona = z.infer<typeof fila> & { usuarioId: number | null; faltan: number[] };
type Revision = { nombre: string; correo: string; estado: 'nueva' | 'existente' | 'inscrita' | 'error'; detalle: string };

/** Compara la lista con lo que ya existe. No guarda nada. */
async function revisar(t: Consulta, d: z.infer<typeof cuerpo>) {
  // El bloqueo impide que otra inscripción ocupe los cupos entre la revisión y el guardado.
  const { rows: cursos } = await t.query('select id, titulo, cupo from cursos where id = any($1::bigint[]) order by id for update', [d.cursoIds]);
  if (cursos.length !== d.cursoIds.length) throw noEncontrado();
  const leidas = d.filas.map((f) => fila.safeParse(f));
  const correos = leidas.flatMap((r) => (r.success ? [r.data.correo] : []));
  const { rows: usuarios } = await t.query('select id, nombre, correo, rol, activo from usuarios where correo = any($1)', [correos]);
  const { rows: previas } = await t.query('select i.curso_id, i.usuario_id from inscripciones i join usuarios u on u.id = i.usuario_id where u.correo = any($1) and i.curso_id = any($2::bigint[])', [correos, d.cursoIds]);
  const porCorreo = new Map(usuarios.map((u) => [u.correo, u])), ya = new Set(previas.map((p) => `${p.curso_id}:${p.usuario_id}`)), vistos = new Set<string>();
  const personas: Persona[] = [];
  const filas = leidas.map((r, i): Revision => {
    const base = { nombre: String(d.filas[i].nombre ?? '').slice(0, 120), correo: String(d.filas[i].correo ?? '').slice(0, 160) };
    const error = (detalle: string): Revision => ({ ...base, estado: 'error', detalle });
    if (!r.success) return error(r.error.issues[0].message);
    const p = r.data, u = porCorreo.get(p.correo);
    if (vistos.has(p.correo)) return error('Este correo está repetido en la lista.');
    vistos.add(p.correo);
    if (u && u.rol !== 'participante') return error('Es una cuenta del equipo. Usa otro correo.');
    if (u && !u.activo) return error('La cuenta está suspendida.');
    const faltan = d.cursoIds.filter((c) => !u || !ya.has(`${c}:${u.id}`));
    personas.push({ ...p, usuarioId: u?.id ?? null, faltan });
    if (!u) return { ...p, estado: 'nueva', detalle: 'Se creará su cuenta.' };
    const otroNombre = u.nombre !== p.nombre ? ` Se conserva el nombre registrado: ${u.nombre}.` : '';
    if (d.cursoIds.length && !faltan.length) return { ...p, estado: 'inscrita', detalle: `Ya está en ${d.cursoIds.length === 1 ? 'el curso' : 'todos los cursos'}.${otroNombre}` };
    return { ...p, estado: 'existente', detalle: `Ya tiene cuenta.${otroNombre}` };
  });
  const { rows: ocupados } = await t.query('select curso_id, count(*) as n from inscripciones where curso_id = any($1::bigint[]) group by 1', [d.cursoIds]);
  const resumen = cursos.map((c) => ({
    id: c.id as number, titulo: c.titulo as string,
    libres: Math.max(0, c.cupo - (ocupados.find((o) => o.curso_id === c.id)?.n ?? 0)),
    nuevas: personas.filter((p) => p.faltan.includes(c.id)).length,
  }));
  return { filas, personas, cursos: resumen };
}

inscripciones.post('/inscripciones/revisar', admin, async (req, res) => {
  const { filas, cursos } = await transaccion((t) => revisar(t, cuerpo.parse(req.body)));
  res.json({ filas, cursos });
});
/** Crea las cuentas que falten e inscribe a todos en los cursos elegidos, o no guarda nada. */
inscripciones.post('/inscripciones/guardar', admin, async (req, res) => {
  const d = cuerpo.parse(req.body);
  if (d.cursoIds.length && !d.nota) throw new ErrorHttp(400, 'Escribe el motivo de la inscripción directa.');
  const r = await transaccion(async (t) => {
    const { filas, personas, cursos } = await revisar(t, d);
    const mala = filas.findIndex((f) => f.estado === 'error');
    if (mala >= 0) throw new ErrorHttp(409, `Fila ${mala + 1}: ${filas[mala].detalle}`);
    const lleno = cursos.find((c) => c.nuevas > c.libres);
    if (lleno) throw new ErrorHttp(409, `No alcanzan los cupos en ${lleno.titulo}: quedan ${lleno.libres} y la lista necesita ${lleno.nuevas}.`);
    const enlaces: { nombre: string; correo: string; enlace: string }[] = [];
    const correos: Nuevo[] = [], textos = new Map<string, Record<string, string>>();
    let inscritas = 0;
    for (const p of personas) {
      let usuarioId = p.usuarioId;
      if (!usuarioId) {
        const { rows: [u] } = await t.query(`insert into usuarios (nombre, correo, telefono, registro_cvpcpa, rol) values ($1, $2, $3, $4, 'participante') on conflict do nothing returning id`, [p.nombre, p.correo, p.telefono, p.registro]);
        if (!u) throw new ErrorHttp(409, `La cuenta ${p.correo} se acaba de crear. Revisa la lista otra vez.`);
        usuarioId = u.id as number;
        // Si se avisa por correo, el enlace se crea al enviarlo y no hace falta mostrarlo.
        if (!d.avisar) enlaces.push({ nombre: p.nombre, correo: p.correo, enlace: await crearEnlace(t, usuarioId) });
      } else {
        // Completa datos que faltaban, sin pisar los que ya existen.
        await t.query(`update usuarios set telefono = coalesce(nullif(telefono, ''), $2), registro_cvpcpa = coalesce(nullif(registro_cvpcpa, ''), $3) where id = $1`, [usuarioId, p.telefono, p.registro]);
      }
      const i = await t.query('insert into inscripciones (curso_id, usuario_id, empresa, nota, inscrito_por) select c, $2, $3, $4, $5 from unnest($1::bigint[]) c', [p.faltan, usuarioId, p.empresa, d.nota, yo(res).id]);
      inscritas += i.rowCount ?? 0;
      if (d.avisar && (p.faltan.length || !p.usuarioId)) {
        const k = p.faltan.join();
        if (p.faltan.length && !textos.has(k)) textos.set(k, await datosDeInscripcion(t, p.faltan));
        correos.push({ plantilla: p.faltan.length ? 'inscripcion' : 'acceso', para: p.correo, nombre: p.nombre, usuarioId, cursoId: p.faltan[0], datos: textos.get(k) });
      }
    }
    if (d.avisar) await encolar(t, yo(res).id, correos);
    return { inscritas, nuevas: personas.filter((p) => !p.usuarioId).length, enlaces, correos: correos.length };
  });
  if (d.avisar) despertar();
  res.status(201).json(r);
});

/** Enlaces nuevos para todos los inscritos que todavía no crean su contraseña. Anula los anteriores. */
inscripciones.post('/cursos/:id/enlaces', admin, async (req, res) => {
  const enlaces = await transaccion(async (t) => {
    const { rows } = await t.query('select u.id, u.nombre, u.correo from inscripciones i join usuarios u on u.id = i.usuario_id where i.curso_id = $1 and u.activo and u.clave_hash is null order by u.nombre', [id(req)]);
    const l = [];
    for (const u of rows) l.push({ nombre: u.nombre as string, correo: u.correo as string, enlace: await crearEnlace(t, u.id) });
    return l;
  });
  res.json({ enlaces });
});
/** Quita a alguien del curso. No se permite si ya tiene asistencia o certificado: se perdería el respaldo de sus horas. */
inscripciones.delete('/cursos/:id/inscritos/:usuarioId', admin, async (req, res) => {
  const c = id(req), u = id(req, 'usuarioId');
  await transaccion(async (t) => {
    const { rowCount } = await t.query('select 1 from inscripciones where curso_id = $1 and usuario_id = $2 for update', [c, u]);
    if (!rowCount) throw noEncontrado();
    const { rowCount: con } = await t.query(`select 1 from certificados where curso_id = $1 and usuario_id = $2
      union all select 1 from asistencias a join sesiones s on s.id = a.sesion_id where s.curso_id = $1 and a.usuario_id = $2 and a.minutos > 0`, [c, u]);
    if (con) throw new ErrorHttp(409, 'Ya tiene asistencia o certificado en este curso.');
    await t.query('delete from asistencias a using sesiones s where s.id = a.sesion_id and s.curso_id = $1 and a.usuario_id = $2', [c, u]);
    await t.query('delete from inscripciones where curso_id = $1 and usuario_id = $2', [c, u]);
  });
  res.json({ ok: true });
});

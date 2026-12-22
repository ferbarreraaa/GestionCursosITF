import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { despertar, encolar, enviar, exigirCorreo, explicar, type Nuevo } from '../correo/cola.ts';
import { datosDelCurso, fechaLarga, horasTexto } from '../correo/datos.ts';
import { CLAVES, PLANTILLAS, type Clave } from '../correo/plantillas.ts';
import { variables, vista } from '../correo/render.ts';
import { bd, HOY } from '../lib/bd.ts';
import { config } from '../lib/config.ts';
import { correo, ErrorHttp, exigir, id, noEncontrado, texto, yo } from '../lib/http.ts';

export const correos = Router();
correos.use(exigir('admin'));

const clave = z.enum(CLAVES, 'Esa plantilla no existe.');
const contenido = z.object({ asunto: texto('asunto', 200), cuerpo: texto('contenido', 20_000) });
function revisar(k: Clave, body: unknown) {
  const p = contenido.parse(body), malas = variables(p.asunto + p.cuerpo).filter((v) => !(v in PLANTILLAS[k].ejemplo));
  if (malas.length) throw new ErrorHttp(400, `Esta plantilla no tiene el dato {{${malas[0]}}}.`);
  return p;
}

correos.get('/', async (_req, res) => {
  const [propias, historial] = await Promise.all([
    bd.query('select clave, asunto, cuerpo from plantillas_correo'),
    bd.query(`select m.id, m.plantilla, m.para, m.nombre, m.estado, m.asunto, m.error, m.creado_en, m.enviado_en, c.titulo as curso from correos m left join cursos c on c.id = m.curso_id order by m.id desc limit 200`),
  ]);
  res.json({
    modo: config.correo.modo,
    plantillas: CLAVES.map((k) => {
      const { ejemplo, ...p } = PLANTILLAS[k], propia = propias.rows.find((x) => x.clave === k);
      return { ...p, ...propia, clave: k, variables: Object.keys(ejemplo), modificada: !!propia };
    }),
    historial: historial.rows,
  });
});
correos.post('/plantillas/:clave/vista', (req, res) => {
  const k = clave.parse(req.params.clave), { asunto, html } = vista(k, revisar(k, req.body));
  res.json({ asunto, html });
});
correos.put('/plantillas/:clave', async (req, res) => {
  const k = clave.parse(req.params.clave), p = revisar(k, req.body);
  await bd.query('insert into plantillas_correo (clave, asunto, cuerpo, actualizada_por) values ($1, $2, $3, $4) on conflict (clave) do update set asunto = $2, cuerpo = $3, actualizada_por = $4, actualizada_en = now()', [k, p.asunto, p.cuerpo, yo(res).id]);
  res.json({ ok: true });
});
correos.delete('/plantillas/:clave', async (req, res) => {
  await bd.query('delete from plantillas_correo where clave = $1', [clave.parse(req.params.clave)]);
  res.json({ ok: true });
});
/** Manda la plantilla con datos de ejemplo, solo a quien la pide. */
correos.post('/plantillas/:clave/prueba', rateLimit({ windowMs: 60 * 60_000, limit: 30, message: { error: 'Enviaste muchas pruebas. Inténtalo más tarde.' } }), async (req, res) => {
  exigirCorreo();
  const k = clave.parse(req.params.clave), p = revisar(k, req.body), u = yo(res);
  try { await enviar({ name: u.nombre, address: u.correo }, p, PLANTILLAS[k].ejemplo); } catch (e) {
    console.error('Correo de prueba:', (e as Error).message);
    throw new ErrorHttp(502, explicar(e));
  }
  res.json({ para: u.correo });
});
correos.post('/:id/reintentar', async (req, res) => {
  exigirCorreo();
  const { rowCount } = await bd.query(`update correos set estado = 'pendiente', intentos = 0, proximo_en = now() where id = $1 and estado = 'fallido'`, [id(req)]);
  if (!rowCount) throw new ErrorHttp(409, 'Este correo ya no está fallido.');
  despertar();
  res.json({ ok: true });
});

/** Enlaces de acceso para las cuentas indicadas. */
correos.post('/acceso', async (req, res) => {
  const d = z.object({ correos: z.array(correo).min(1).max(500) }).parse(req.body);
  const { rows } = await bd.query('select id as "usuarioId", correo as para, nombre from usuarios where correo = any($1) and activo', [d.correos]);
  if (!rows.length) throw noEncontrado();
  const enviados = await encolar(bd, yo(res).id, rows.map((u): Nuevo => ({ ...u, plantilla: 'acceso' })));
  despertar();
  res.status(202).json({ enviados });
});
/** Responde a quien pidió información de un curso. */
correos.post('/solicitud/:id', async (req, res) => {
  const { rows: [s] } = await bd.query('select curso_id, contacto, correo from solicitudes where id = $1', [id(req)]);
  if (!s) throw noEncontrado();
  await encolar(bd, yo(res).id, [{ plantilla: 'informacion', para: s.correo.toLowerCase(), nombre: s.contacto, cursoId: s.curso_id, datos: { ...(await datosDelCurso(bd, s.curso_id)), enlace: `${config.appUrl}/curso/${s.curso_id}` } }]);
  despertar();
  res.status(202).json({ enviados: 1 });
});
/** Un correo para los inscritos de un curso. */
correos.post('/curso/:id', async (req, res) => {
  const d = z.discriminatedUnion('plantilla', [
    z.object({ plantilla: z.literal('aviso'), asunto: texto('asunto', 160), mensaje: texto('mensaje', 4000) }),
    z.object({ plantilla: z.literal('recordatorio'), sesionId: z.number().int() }),
    z.object({ plantilla: z.literal('certificado') }),
  ]).parse(req.body);
  const cursoId = id(req), curso = await datosDelCurso(bd, cursoId), enlace = `${config.appUrl}/panel/cursos/${cursoId}`;
  const { rows: gente } = await bd.query(`select u.id, u.nombre, u.correo, k.codigo, k.horas from inscripciones i join usuarios u on u.id = i.usuario_id
    left join certificados k on k.curso_id = i.curso_id and k.usuario_id = u.id where i.curso_id = $1 and u.activo order by u.nombre`, [cursoId]);
  let datos: Record<string, string> = { curso: curso.curso, enlace };
  if (d.plantilla === 'aviso') datos = { ...datos, asunto: d.asunto, mensaje: d.mensaje };
  if (d.plantilla === 'recordatorio') {
    const { rows: [s] } = await bd.query(`select tema, fecha, hora_inicio, hora_fin from sesiones where id = $1 and curso_id = $2 and fecha >= ${HOY}`, [d.sesionId, cursoId]);
    if (!s) throw new ErrorHttp(409, 'Elige una sesión que todavía no se imparte.');
    datos = { ...datos, tema: s.tema, fecha: fechaLarga(s.fecha), hora: `${s.hora_inicio} a ${s.hora_fin}` };
  }
  const lista = gente.filter((p) => d.plantilla !== 'certificado' || p.codigo).map((p): Nuevo => ({
    plantilla: d.plantilla, para: p.correo, nombre: p.nombre, cursoId,
    // El certificado es público: su enlace no depende de la cuenta. Los demás llevan a crear la contraseña si falta.
    ...(p.codigo && d.plantilla === 'certificado' ? { datos: { ...datos, codigo: p.codigo, horas: horasTexto(p.horas), enlace: `${config.appUrl}/verificar/${p.codigo}` } } : { datos, usuarioId: p.id }),
  }));
  if (!lista.length) throw new ErrorHttp(409, d.plantilla === 'certificado' ? 'Este curso todavía no tiene certificados emitidos.' : 'Este curso todavía no tiene inscritos.');
  const enviados = await encolar(bd, yo(res).id, lista);
  despertar();
  res.status(202).json({ enviados });
});

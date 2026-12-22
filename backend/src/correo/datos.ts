import type { Consulta } from '../lib/bd.ts';
import { minutosEntre } from '../lib/horas.ts';
import { noEncontrado } from '../lib/http.ts';

const MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
export const fechaLarga = (s: string) => `${Number(s.slice(8, 10))} ${MES[Number(s.slice(5, 7)) - 1]} ${s.slice(0, 4)}`;
export const horasTexto = (n: number) => `${Number(n.toFixed(2))} h`;

/** Los datos de un curso, ya escritos como van en el correo. */
export async function datosDelCurso(c: Consulta, cursoId: number) {
  const { rows: [k] } = await c.query('select c.titulo, c.descripcion, c.precio, u.nombre as expositor from cursos c join usuarios u on u.id = c.expositor_id where c.id = $1', [cursoId]);
  if (!k) throw noEncontrado();
  const { rows: ses } = await c.query('select tema, fecha, hora_inicio, hora_fin from sesiones where curso_id = $1 order by fecha, hora_inicio', [cursoId]);
  return {
    curso: k.titulo as string, descripcion: k.descripcion as string, expositor: k.expositor as string, precio: `$${k.precio.toFixed(2)}`,
    horas: horasTexto(ses.reduce((t, s) => t + minutosEntre(s.hora_inicio, s.hora_fin) / 60, 0)),
    horario: ses.map((s) => `${fechaLarga(s.fecha)}, ${s.hora_inicio} a ${s.hora_fin}: ${s.tema}`).join('\n'),
  };
}
/** Une los datos de varios cursos en un solo correo de inscripción. */
export async function datosDeInscripcion(c: Consulta, cursoIds: number[]) {
  const l = [];
  for (const x of cursoIds) l.push(await datosDelCurso(c, x));
  return {
    curso: new Intl.ListFormat('es').format(l.map((x) => x.curso)),
    horario: l.length === 1 ? l[0].horario : l.map((x) => `${x.curso}\n${x.horario}`).join('\n\n'),
  };
}

import { useState } from 'react';
import { useNavigate } from 'react-router';
import { api, usarAccion } from './api.ts';
import { FormatoCsv } from './formato-csv.tsx';
import { Campo, Dialogo, Formulario, Soltar } from './ui.tsx';

type Revision = { duracion: number; inscritos: { id: number; nombre: string }[]; conexiones: { nombre: string; correo: string; minutos: number; usuarioId: number | null }[] };

/** Paso 1: leer el reporte. Paso 2: aclarar a quién pertenece cada conexión y guardar. */
export function ImportarMeet({ sesion, cerrar }: { sesion: { id: number; titulo: string; cursoId: number }; cerrar: () => void }) {
  const [r, setR] = useState<Revision | null>(null), ir = useNavigate();
  const revisar = usarAccion(async (d: FormData) => api<Revision>(`/sesiones/${sesion.id}/asistencia/revisar`, 'POST', { reporte: await (d.get('reporte') as File).text() }), (x) => setR(x));
  const guardar = usarAccion((d: FormData) => api(`/sesiones/${sesion.id}/asistencia`, 'PUT', {
    registros: r!.conexiones.map((c, i) => ({ usuarioId: c.usuarioId ?? Number(d.get(`c${i}`)), minutos: c.minutos })).filter((x) => x.usuarioId),
  }), () => { cerrar(); ir(`/panel/cursos/${sesion.cursoId}?ver=asistencia`); return 'Asistencia guardada y horas calculadas'; });
  if (!r) return (
    <Dialogo titulo="Importar asistencia de Meet" cerrar={cerrar} ancho>
      <p className="mute">{sesion.titulo}</p>
      <Formulario enviar={revisar.mutate} accion={revisar} boton="Continuar" cerrar={cerrar}><Soltar nombre="reporte" acepta=".csv,.tsv,.txt" texto="El reporte de Meet, descargado como CSV" />
        <FormatoCsv archivo="ejemplo-asistencia.csv" columnas={[
          { t: 'Nombre', pide: 'Nombre o correo', ej: ['Camila', 'Mario'] },
          { t: 'Apellido', pide: 'Opcional', ej: ['Torres', 'López'] },
          { t: 'Correo', pide: 'Nombre o correo', ej: ['camila@empresa.com', 'mario@correo.com'] },
          { t: 'Duración', pide: 'Obligatorio', ej: ['1 h 52 min', '95 min'] },
        ]} reglas={['Las columnas también se reconocen en inglés: First name, Last name, Email y Duration.', 'La duración puede ir como 1 h 52 min, 1:52:00 o 112 (minutos).', 'Las demás columnas del reporte se ignoran. Si alguien aparece varias veces, sus tiempos se suman.']} /></Formulario>
    </Dialogo>
  );
  const vistos = new Set(r.conexiones.map((c) => c.usuarioId)), faltan = r.inscritos.filter((p) => !vistos.has(p.id)), dudas = r.conexiones.filter((c) => !c.usuarioId);
  return (
    <Dialogo titulo="Revisar antes de guardar" cerrar={cerrar}>
      <Formulario enviar={guardar.mutate} accion={guardar} boton="Guardar asistencia" cerrar={cerrar}>
        <div className="kv"><span>Reconocidos</span><b className="num">{r.inscritos.length - faltan.length} de {r.inscritos.length} inscritos</b><span>Sin conexión registrada</span><b className="num">{faltan.length}</b><span>Sin identificar</span><b className="num">{dudas.length}</b></div>
        {!!dudas.length && <p>Indica a quién corresponde cada conexión que Meet no identificó.</p>}
        {r.conexiones.map((c, i) => !c.usuarioId && <Campo key={i} t={`${c.nombre}${c.correo && c.correo !== c.nombre ? ` (${c.correo})` : ''}, ${c.minutos} min`}><select name={`c${i}`} defaultValue=""><option value="">Ignorar</option>{r.inscritos.map((p) => <option key={p.id} value={p.id}>{p.nombre}{vistos.has(p.id) ? ' (se suma a su tiempo)' : ''}</option>)}</select></Campo>)}
        <p className="mute">Si alguien se desconectó y volvió, sus tiempos ya están sumados. Guardar reemplaza la asistencia anterior de esta sesión, incluidas las correcciones a mano.</p>
      </Formulario>
    </Dialogo>
  );
}

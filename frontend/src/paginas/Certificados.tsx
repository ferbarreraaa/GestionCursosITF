import { useState } from 'react';
import { Link } from 'react-router';
import { api, usar, usarAccion, type Curso, type CursoLista } from '../api.ts';
import { CertificadoHoja } from '../certificado.tsx';
import { hrs, plural } from '../formato.ts';
import { Campo, Encabezado, Estado, Vacio } from '../ui.tsx';

export function Certificados() {
  const q = usar<CursoLista[]>('/cursos'), [id, setId] = useState(0);
  return (
    <>
      <Encabezado titulo="Certificados" texto="Se llenan con las horas de asistencia y llevan un código que cualquiera puede verificar." />
      <Estado q={q}>{() => {
        const l = q.data!.filter((c) => c.inscritos), listo = l.find((c) => c.sesiones.every((s) => s.registrada)), elegido = id || (listo ?? l[0])?.id;
        if (!elegido) return <Vacio titulo="Todavía no hay cursos con inscritos" />;
        return <><div className="tools"><Campo t="Curso"><select className="claro" value={elegido} onChange={(e) => setId(Number(e.target.value))}>{l.map((c) => <option key={c.id} value={c.id}>{c.titulo}</option>)}</select></Campo></div><Lista key={elegido} id={elegido} /></>;
      }}</Estado>
    </>
  );
}
function Lista({ id }: { id: number }) {
  const q = usar<Curso>(`/cursos/${id}`), emitir = usarAccion(() => api<{ emitidos: number }>(`/cursos/${id}/certificados`, 'POST'), (r) => plural(r.emitidos, 'certificado emitido', 'certificados emitidos'));
  return <Estado q={q}>{() => {
    const c = q.data!, listo = c.sesiones.length > 0 && c.sesiones.every((s) => s.registrada), con = c.participantes.filter((p) => p.horas > 0), faltan = con.filter((p) => !p.certificado), ej = con[0];
    return (
      <div className="two">
        <section className="card stackv"><div className="row sp"><h2>Vista previa</h2><span className="badge o">Diseño por definir</span></div>{ej ? <CertificadoHoja k={{ codigo: ej.certificado ?? 'Se asigna al emitir', nombre: ej.nombre, curso: c.titulo, expositor: c.expositor, horas: ej.horas, desde: c.sesiones[0].fecha, hasta: c.sesiones.at(-1)!.fecha }} /> : <p className="mute">Aparecerá cuando alguien tenga horas acreditadas.</p>}</section>
        <section className="card flush"><header><h2>Participantes</h2>{listo && !!faltan.length && <button className="btn" disabled={emitir.isPending} onClick={() => emitir.mutate()}>Emitir {faltan.length}</button>}</header>
          {!listo && <p className="empty">Podrás emitirlos cuando todas las sesiones tengan su asistencia.</p>}
          {c.participantes.map((p) => <div className="li" key={p.id}><span className="grow"><h3>{p.nombre}</h3><span className="mute num">{hrs(p.horas)}</span></span>{p.certificado ? <Link className="btn o" to={`/verificar/${p.certificado}`}>Ver</Link> : listo && !p.horas && <span className="badge o">Sin horas</span>}</div>)}</section>
      </div>
    );
  }}</Estado>;
}

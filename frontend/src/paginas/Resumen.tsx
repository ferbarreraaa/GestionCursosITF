import { useState } from 'react';
import { Link } from 'react-router';
import { usar, type CursoLista, type Solicitud } from '../api.ts';
import { fecha, hoy, mes, plural, usd } from '../formato.ts';
import { Avatar, Dia, Encabezado, Estado, Icono } from '../ui.tsx';
import { ImportarMeet } from '../importar.tsx';
import { NuevoCurso } from './Cursos.tsx';

export function Resumen() {
  const qs = usar<Solicitud[]>('/solicitudes'), qc = usar<CursoLista[]>('/cursos');
  const [nuevo, setNuevo] = useState(false), [importar, setImportar] = useState<{ id: number; titulo: string; cursoId: number } | null>(null);
  return (
    <>
      <Encabezado titulo="Resumen"><button className="btn" onClick={() => setNuevo(true)}><Icono n="mas" />Nuevo curso</button></Encabezado>
      <Estado q={qs}>{() => <Estado q={qc}>{() => {
        const s = qs.data!, c = qc.data!, pago = s.filter((x) => x.estado === 'por_validar'), fac = s.filter((x) => x.estado === 'confirmada' && !x.dte_codigo);
        const ses = c.flatMap((x) => x.sesiones.map((y) => ({ ...y, curso: x })));
        const falta = ses.filter((x) => x.fecha < hoy() && !x.registrada), prox = ses.filter((x) => x.fecha >= hoy() && x.curso.publicado).sort((a, b) => a.fecha.localeCompare(b.fecha)).slice(0, 6);
        const datos: [string, number, string][] = [
          ['Pagos por validar', pago.length, `${s.filter((x) => x.estado === 'informacion').length} pidieron información`],
          ['DTE por emitir', fac.length, `${usd(fac.reduce((t, x) => t + x.monto, 0))} en total`],
          ['Asistencias sin importar', falta.length, 'de sesiones ya impartidas'],
          ['Inscripciones', c.reduce((t, x) => t + x.inscritos, 0), `en ${plural(c.length, 'curso', 'cursos')}`],
        ];
        return (
          <>
            <dl className="stats">{datos.map(([t, v, d]) => <div key={t}><dt>{t}</dt><dd><div className="v num">{v}</div><span className="mute">{d}</span></dd></div>)}</dl>
            <div className="two"><div className="stackv">
              <section className="card flush"><header><h2>Pagos por validar</h2><Link className="btn g" to="/panel/inscripciones">Ver todo</Link></header>
                {pago.map((a) => <Link className="li" key={a.id} to={`/panel/inscripciones?id=${a.id}`}><Avatar nombre={a.contacto} /><span className="grow"><h3>{a.tipo === 'empresa' ? a.dte_receptor.nombre : a.contacto}</h3><span className="mute">{a.curso}, {plural(a.participantes.length, 'participante', 'participantes')}</span></span><span className="num">{usd(a.monto)}</span></Link>)}
                {!pago.length && <p className="empty">No hay pagos por validar.</p>}</section>
              <section className="card flush"><header><h2>Asistencias sin importar</h2></header>
                {falta.map((x) => <div className="li" key={x.id}><span className="ft"><Icono n="reloj" /></span><span className="grow"><h3>{x.tema}</h3><span className="mute">{x.curso.titulo}, {fecha(x.fecha)}</span></span><button className="btn g" onClick={() => setImportar({ id: x.id, titulo: x.tema, cursoId: x.curso.id })}>Importar de Meet</button></div>)}
                {!falta.length && <p className="empty">Todas las sesiones impartidas tienen su asistencia.</p>}</section></div>
              <section className="card flush"><header><h2>Próximas sesiones</h2></header>
                {prox.map((x) => <Link className="li" key={x.id} to={`/panel/cursos/${x.curso.id}`}><Dia f={x.fecha} mes={mes(x.fecha)} /><span className="grow"><h3>{x.curso.titulo}</h3><span className="mute num">{x.tema}, {x.inicio}</span></span></Link>)}
                {!prox.length && <p className="empty">No hay sesiones programadas.</p>}</section></div>
          </>
        );
      }}</Estado>}</Estado>
      {nuevo && <NuevoCurso cerrar={() => setNuevo(false)} />}
      {importar && <ImportarMeet sesion={importar} cerrar={() => setImportar(null)} />}
    </>
  );
}

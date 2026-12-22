import { useState } from 'react';
import { Link } from 'react-router';
import { usar, usarSesion, type FilaHoras, type Horas as THoras, type ReporteHoras } from '../api.ts';
import { descargarCsv, type Celda } from '../csv.ts';
import { fecha, hrs, periodo, plural, sinTildes } from '../formato.ts';
import { Buscar, Campo, Encabezado, Estado, Icono, Segmentos, Vacio } from '../ui.tsx';

export const Horas = () => (usarSesion().rol === 'participante' ? <MisHoras /> : <Reporte />);

function MisHoras() {
  const [anio, setAnio] = useState<number | null>(null), q = usar<THoras>(`/horas${anio ? `?anio=${anio}` : ''}`), h = q.data;
  return (
    <>
      <Encabezado titulo="Mis horas" />
      <Estado q={q}>{() => !h!.anio ? <Vacio titulo="Todavía no hay asistencia registrada" texto="Tus horas aparecen cuando ITF registra la asistencia de una sesión." /> : (
        <>
          <div className="tools"><Segmentos etiqueta="Año" valor={h!.anio} cambiar={setAnio} opciones={h!.anios.map((a) => [a, String(a)])} /></div>
          <dl className="stats"><div><dt>Acreditadas en {h!.anio}</dt><dd><div className="v num">{hrs(suma(h!.filas, 'horas'))}</div></dd></div></dl>
          <section className="card flush"><header><h2>Por curso</h2></header>{h!.filas.map((f) => { const k = h!.certificados.find((x) => x.curso_id === f.cursoId); return <div className="li" key={f.cursoId}><span className="grow"><h3>{f.curso}</h3><span className="mute num">{hrs(f.horas)}</span></span>{k ? <Link className="btn o" to={`/verificar/${k.codigo}`}>Ver certificado</Link> : <span className="mute">Certificado sin emitir</span>}</div>; })}</section>
        </>
      )}</Estado>
    </>
  );
}

type CursoReporte = ReporteHoras['cursos'][number];
type Vista = 'curso' | 'persona' | 'empresa' | 'expositor' | 'categoria';
type Tabla = { cab: [titulo: string, tipo: 't' | 'n' | 'h' | '%'][]; filas: { k: string; celdas: Celda[]; sub?: string; cursoId?: number }[]; total: Celda[] };
const PARTICULAR = 'Por su cuenta';
const suma = <K extends string>(l: Record<K, number>[], k: K) => l.reduce((t, x) => t + x[k], 0);
const distintos = (l: (string | number)[]) => new Set(l).size;
const asistencia = (f: FilaHoras[]) => { const d = suma(f, 'duracion'); return d ? (suma(f, 'minutos') / d) * 100 : null; };
const acreditan = (f: FilaHoras[]) => distintos(f.filter((x) => x.horas > 0).map((x) => x.usuarioId));
const agrupar = <T,>(l: T[], clave: (x: T) => string) => [...Map.groupBy(l, clave)].sort((a, b) => a[0].localeCompare(b[0], 'es'));
const mostrar = (v: Celda, tipo: string) => (v === null || v === '' ? '—' : typeof v === 'string' ? v : tipo === 'h' ? hrs(v) : tipo === '%' ? `${Math.round(v)}%` : String(v));

function armar(vista: Vista, cursos: CursoReporte[], filas: FilaHoras[], filtroGente: boolean): Tabla {
  if (vista === 'curso') {
    const inscritos = (c: CursoReporte, f: FilaHoras[]) => (filtroGente ? f.length : c.inscritos);
    const l = cursos.map((c) => ({ c, f: filas.filter((x) => x.cursoId === c.id) }));
    return {
      cab: [['Curso', 't'], ['Expositor', 't'], ['Fechas', 't'], ['Horas impartidas', 'h'], ['Inscritos', 'n'], ['Acreditan', 'n'], ['Horas acreditadas', 'h'], ['Asistencia', '%']],
      filas: l.map(({ c, f }) => ({ k: String(c.id), cursoId: c.id, sub: c.registradas < c.sesiones ? `${c.categoria}. ${plural(c.sesiones - c.registradas, 'sesión', 'sesiones')} sin asistencia` : c.categoria, celdas: [c.titulo, c.expositor, periodo(c.desde, c.hasta), c.horas, inscritos(c, f), acreditan(f), suma(f, 'horas'), asistencia(f)] })),
      total: ['Total', null, null, suma(cursos, 'horas'), l.reduce((t, x) => t + inscritos(x.c, x.f), 0), l.reduce((t, x) => t + acreditan(x.f), 0), suma(filas, 'horas'), asistencia(filas)],
    };
  }
  if (vista === 'persona') return {
    cab: [['Participante', 't'], ['Registro CVPCPA', 't'], ['Empresa', 't'], ['Cursos', 'n'], ['Horas acreditadas', 'h'], ['Asistencia', '%']],
    filas: [...Map.groupBy(filas, (f) => f.usuarioId).values()].map((f) => ({ k: String(f[0].usuarioId), sub: f[0].correo, celdas: [f[0].nombre, f[0].registro, [...new Set(f.map((x) => x.empresa).filter(Boolean))].join(', '), f.length, suma(f, 'horas'), asistencia(f)] })),
    total: ['Total', null, null, distintos(filas.map((f) => f.cursoId)), suma(filas, 'horas'), asistencia(filas)],
  };
  if (vista === 'empresa') return {
    cab: [['Empresa', 't'], ['Personas', 'n'], ['Cursos', 'n'], ['Horas acreditadas', 'h'], ['Asistencia', '%']],
    filas: agrupar(filas, (f) => f.empresa || PARTICULAR).map(([k, f]) => ({ k, celdas: [k, distintos(f.map((x) => x.usuarioId)), distintos(f.map((x) => x.cursoId)), suma(f, 'horas'), asistencia(f)] })),
    total: ['Total', distintos(filas.map((x) => x.usuarioId)), distintos(filas.map((x) => x.cursoId)), suma(filas, 'horas'), asistencia(filas)],
  };
  const de = (c: CursoReporte[]) => { const f = filas.filter((x) => c.some((y) => y.id === x.cursoId)); return [c.length, suma(c, 'horas'), distintos(f.map((x) => x.usuarioId)), suma(f, 'horas'), asistencia(f)]; };
  return {
    cab: [[vista === 'expositor' ? 'Expositor' : 'Categoría', 't'], ['Cursos', 'n'], ['Horas impartidas', 'h'], ['Personas', 'n'], ['Horas acreditadas', 'h'], ['Asistencia', '%']],
    filas: agrupar(cursos, (c) => c[vista]).map(([k, c]) => ({ k, celdas: [k, ...de(c)] })),
    total: ['Total', ...de(cursos)],
  };
}

const SIN_FILTROS = { curso: '', expositor: '', categoria: '', empresa: '' };
function Reporte() {
  const [rango, setRango] = useState<{ desde: string; hasta: string } | null>(null), [libre, setLibre] = useState(false), [vista, setVista] = useState<Vista>('curso'), [f, setF] = useState(SIN_FILTROS), [b, setB] = useState('');
  const q = usar<ReporteHoras>(`/horas/reporte${rango ? `?desde=${rango.desde}&hasta=${rango.hasta}` : ''}`), r = q.data;
  const poner = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const anioDe = (x: { desde: string; hasta: string }) => (x.desde.slice(0, 4) === x.hasta.slice(0, 4) && x.desde.endsWith('-01-01') && x.hasta.endsWith('-12-31') ? x.desde.slice(0, 4) : 'libre');
  return (
    <>
      <Encabezado titulo="Horas acreditables" texto="Calculadas con la asistencia de cada sesión." />
      <Estado q={q}>{() => {
        if (!r!.anios.length) return <Vacio titulo="Todavía no hay sesiones impartidas" texto="El reporte aparece después de la primera sesión." />;
        const filtroGente = !!(f.empresa || b);
        const elegidos = r!.cursos.filter((c) => (!f.curso || c.id === Number(f.curso)) && (!f.expositor || c.expositor === f.expositor) && (!f.categoria || c.categoria === f.categoria));
        const ids = new Set(elegidos.map((c) => c.id));
        const filas = r!.filas.filter((x) => ids.has(x.cursoId) && (!f.empresa || (x.empresa || PARTICULAR) === f.empresa) && sinTildes(x.nombre + x.correo).includes(sinTildes(b)));
        const cursos = filtroGente ? elegidos.filter((c) => filas.some((x) => x.cursoId === c.id)) : elegidos;
        const t = armar(vista, cursos, filas, filtroGente), faltan = suma(cursos, 'sesiones') - suma(cursos, 'registradas'), nombre = `${r!.desde}-a-${r!.hasta}`;
        const opciones = (k: 'expositor' | 'categoria') => [...new Set(r!.cursos.map((c) => c[k]))].sort((x, y) => x.localeCompare(y, 'es'));
        const detalle = () => { const c = new Map(r!.cursos.map((x) => [x.id, x])); descargarCsv(`horas-detalle-${nombre}.csv`, [['Participante', 'Correo', 'Registro CVPCPA', 'Empresa', 'Curso', 'Categoría', 'Expositor', 'Desde', 'Hasta', 'Horas del curso', 'Minutos conectados', 'Asistencia %', 'Horas acreditadas'], ...filas.map((x) => { const y = c.get(x.cursoId)!; return [x.nombre, x.correo, x.registro, x.empresa || PARTICULAR, x.curso, y.categoria, y.expositor, y.desde, y.hasta, y.horas, x.minutos, asistencia([x]), x.horas]; })]); };
        return (
          <>
            <section className="card filtros">
              <Campo t="Periodo"><select value={libre ? 'libre' : anioDe(r!)} onChange={(e) => { const v = e.target.value; setLibre(v === 'libre'); if (v !== 'libre') { setRango({ desde: `${v}-01-01`, hasta: `${v}-12-31` }); setF(SIN_FILTROS); } }}>{r!.anios.map((a) => <option key={a} value={a}>{a}</option>)}<option value="libre">Otras fechas</option></select></Campo>
              <Campo t="Curso"><select value={f.curso} onChange={poner('curso')}><option value="">Todos</option>{r!.cursos.map((c) => <option key={c.id} value={c.id}>{c.titulo}</option>)}</select></Campo>
              <Campo t="Categoría"><select value={f.categoria} onChange={poner('categoria')}><option value="">Todas</option>{opciones('categoria').map((x) => <option key={x}>{x}</option>)}</select></Campo>
              <Campo t="Expositor"><select value={f.expositor} onChange={poner('expositor')}><option value="">Todos</option>{opciones('expositor').map((x) => <option key={x}>{x}</option>)}</select></Campo>
              <Campo t="Empresa"><select value={f.empresa} onChange={poner('empresa')}><option value="">Todas</option>{[...new Set(r!.filas.map((x) => x.empresa || PARTICULAR))].sort((x, y) => x.localeCompare(y, 'es')).map((x) => <option key={x}>{x}</option>)}</select></Campo>
              {(libre || anioDe(r!) === 'libre') && <form className="fechas" onSubmit={(e) => { e.preventDefault(); const d = new FormData(e.currentTarget); setRango({ desde: String(d.get('desde')), hasta: String(d.get('hasta')) }); setLibre(true); setF(SIN_FILTROS); }}>
                <Campo t="Desde"><input type="date" name="desde" defaultValue={r!.desde} required /></Campo><Campo t="Hasta"><input type="date" name="hasta" defaultValue={r!.hasta} required /></Campo><button className="btn g">Aplicar fechas</button></form>}
            </section>
            <dl className="stats">
              <div><dt>Cursos impartidos</dt><dd><div className="v num">{cursos.length}</div><span className="mute">{periodo(r!.desde, r!.hasta)}</span></dd></div>
              <div><dt>Horas impartidas</dt><dd><div className="v num">{Number(suma(cursos, 'horas').toFixed(2))}</div><span className="mute">en {plural(suma(cursos, 'sesiones'), 'sesión', 'sesiones')}</span></dd></div>
              <div><dt>Personas con horas</dt><dd><div className="v num">{acreditan(filas)}</div><span className="mute">de {distintos(filas.map((x) => x.usuarioId))} con asistencia registrada</span></dd></div>
              <div><dt>Horas acreditadas</dt><dd><div className="v num">{Number(suma(filas, 'horas').toFixed(2))}</div><span className="mute">sumando a todas las personas</span></dd></div>
            </dl>
            {!!faltan && <p className="aviso"><Icono n="reloj" /><span>{faltan === 1 ? 'Una sesión impartida no tiene' : `${faltan} sesiones impartidas no tienen`} asistencia. Sus horas acreditadas todavía no se cuentan.</span></p>}
            <div className="tools"><Segmentos etiqueta="Agrupar por" valor={vista} cambiar={setVista} opciones={[['curso', 'Por curso'], ['persona', 'Por persona'], ['empresa', 'Por empresa'], ['expositor', 'Por expositor'], ['categoria', 'Por categoría']]} /><Buscar valor={b} cambiar={setB} texto="Buscar participante" />
              {(filtroGente || Object.values(f).some(Boolean)) && <button className="btn g" onClick={() => { setF(SIN_FILTROS); setB(''); }}>Quitar filtros</button>}
              <div className="row wrap descargas"><button className="btn o" disabled={!t.filas.length} onClick={() => descargarCsv(`horas-por-${vista}-${nombre}.csv`, [t.cab.map((c) => c[0]), ...t.filas.map((x) => x.celdas), t.total])}><Icono n="bajar" />Esta tabla</button><button className="btn" disabled={!filas.length} onClick={detalle}><Icono n="bajar" />Detalle completo</button></div></div>
            {t.filas.length ? <section className="card flush"><div className="scroll"><table className="att reporte"><thead><tr>{t.cab.map(([x, tipo]) => <th key={x} className={tipo === 't' ? '' : 'der'}>{x}</th>)}</tr></thead>
              <tbody>{t.filas.map((x) => <tr key={x.k}>{x.celdas.map((v, i) => { const tipo = t.cab[i][1], texto = mostrar(v, tipo); return <td key={i} className={tipo === 't' ? '' : 'num der'}>{i ? texto : <>{x.cursoId ? <button className="enlace" title="Ver las personas de este curso" onClick={() => { setF({ ...f, curso: String(x.cursoId) }); setVista('persona'); }}>{texto}</button> : <b>{texto}</b>}{x.sub && <><br /><span className="mute">{x.sub}</span></>}</>}</td>; })}</tr>)}</tbody>
              <tfoot><tr>{t.total.map((v, i) => <td key={i} className={t.cab[i][1] === 't' ? '' : 'num der'}><b>{i && v === null ? '' : mostrar(v, t.cab[i][1])}</b></td>)}</tr></tfoot></table></div></section>
              : <Vacio titulo="No hay datos con estos filtros" texto={`Del ${fecha(r!.desde)} al ${fecha(r!.hasta)}.`} />}
          </>
        );
      }}</Estado>
    </>
  );
}

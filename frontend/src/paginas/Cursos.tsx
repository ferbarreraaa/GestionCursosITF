import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { api, usar, usarAccion, usarSesion, type Ajustes, type Curso, type CursoLista, type SesionPublica, type UsuarioLista } from '../api.ts';
import { armarSesiones, leerTemas, redactar } from '../temario.ts';
import { CamposTemario, usarTemario } from '../temas.tsx';
import { fecha, hoy, hrs, sinTildes } from '../formato.ts';
import { avisar, Barra, Buscar, Campo, Categoria, Dialogo, Encabezado, Estado, Formulario, Icono, Segmentos, Vacio } from '../ui.tsx';

const TEXTO = { admin: 'Crea cursos, programa sesiones y controla los cupos.', encargado: 'Sube el material y las grabaciones de cualquier curso.', expositor: 'Sube tu material y consulta la asistencia.', participante: 'Material, grabaciones y horas de tus cursos.' };
export function Cursos() {
  const rol = usarSesion().rol, q = usar<CursoLista[]>('/cursos'), [b, setB] = useState(''), [f, setF] = useState('todos'), [nuevo, setNuevo] = useState(false), alumno = rol === 'participante';
  return (
    <>
      <Encabezado titulo={rol === 'admin' || rol === 'encargado' ? 'Cursos' : 'Mis cursos'} texto={TEXTO[rol]}>{rol === 'admin' && <button className="btn" onClick={() => setNuevo(true)}><Icono n="mas" />Nuevo curso</button>}</Encabezado>
      <div className="tools"><Buscar valor={b} cambiar={setB} texto="Buscar curso o expositor" />{!alumno && <Segmentos etiqueta="Estado" valor={f} cambiar={setF} opciones={[['todos', 'Todos'], ['publicados', 'Publicados'], ['borradores', 'Borradores']]} />}</div>
      <Estado q={q}>{() => {
        const l = q.data!.filter((c) => (f === 'todos' || c.publicado === (f === 'publicados')) && sinTildes(c.titulo + c.categoria + c.expositor).includes(sinTildes(b)));
        if (!l.length) return <Vacio titulo={q.data!.length ? 'Ningún curso coincide' : 'Todavía no hay cursos'} />;
        return <div className="grid">{l.map((c) => {
          const prox = c.sesiones.find((s) => s.fecha >= hoy());
          return <Link key={c.id} className="card course" to={`/panel/cursos/${c.id}`}><div className="row sp"><Categoria t={c.categoria} />{c.publicado ? <span className="mute">{hrs(c.horas)}</span> : <span className="badge o">Borrador</span>}</div><div><h2>{c.titulo}</h2><p className="mute">{c.expositor}</p></div>
            <footer>{alumno ? <><div className="row sp"><span className="mute">Horas acreditadas</span><span className="num">{Number(c.acreditadas.toFixed(2))} de {hrs(c.horas)}</span></div><Barra v={(c.acreditadas / c.horas) * 100} /></> : <><div className="row sp"><span className="mute">{prox ? `Próxima: ${fecha(prox.fecha)}` : 'Finalizado'}</span><span className="num">{c.inscritos} de {c.cupo}</span></div><Barra v={(c.inscritos / c.cupo) * 100} /></>}</footer></Link>;
        })}</div>;
      }}</Estado>
      {nuevo && <NuevoCurso cerrar={() => setNuevo(false)} />}
    </>
  );
}
export const CamposSesion = ({ s }: { s: SesionPublica }) => (
  <><Campo t="Tema"><input name="tema" required maxLength={160} defaultValue={s.tema} /></Campo><Campo t="Fecha"><input name="fecha" type="date" required defaultValue={s.fecha} /></Campo>
    <div className="pair"><Campo t="Inicio"><input name="inicio" type="time" required defaultValue={s.inicio} /></Campo><Campo t="Fin"><input name="fin" type="time" required defaultValue={s.fin} /></Campo></div></>
);
export const leerSesion = (d: FormData) => ({ tema: d.get('tema'), fecha: d.get('fecha'), inicio: d.get('inicio'), fin: d.get('fin') });

export function CamposCurso({ c }: { c?: Curso }) {
  const exp = usar<UsuarioLista[]>('/usuarios').data?.filter((u) => u.rol === 'expositor' && (u.activo || u.id === c?.expositor_id)), cats = [...new Set(usar<CursoLista[]>('/cursos').data?.map((x) => x.categoria))];
  return (
    <><Campo t="Nombre"><input name="titulo" required maxLength={160} defaultValue={c?.titulo} /></Campo>
      <div className="pair"><Campo t="Categoría"><input name="categoria" list="cats" required maxLength={60} defaultValue={c?.categoria} /><datalist id="cats">{cats.map((x) => <option key={x} value={x} />)}</datalist></Campo>
        <Campo t="Expositor"><select key={String(!!exp)} name="expositor" required defaultValue={c?.expositor_id ?? ''}><option value="" disabled>Elegir</option>{exp?.map((u) => <option key={u.id} value={u.id}>{u.nombre}</option>)}</select></Campo>
        <Campo t="Inversión (USD)"><input name="precio" type="number" min="0" step="0.01" required defaultValue={c?.precio} /></Campo><Campo t="Cupo"><input name="cupo" type="number" min="1" max="1000" required defaultValue={c?.cupo ?? 25} /></Campo></div>
      {exp?.length === 0 && <p className="aviso" role="status">Primero agrega a quien impartirá el curso, con el rol Expositor. <Link to="/panel/usuarios">Ir a Usuarios</Link></p>}</>
  );
}
export const leerCurso = (d: FormData) => ({ titulo: d.get('titulo'), categoria: d.get('categoria'), expositorId: Number(d.get('expositor')), precio: Number(d.get('precio')), cupo: Number(d.get('cupo')) });

type Propuesta = { descripcion: string; temas: string[] };
export function NuevoCurso({ cerrar }: { cerrar: () => void }) {
  const ir = useNavigate(), [desc, setDesc] = useState(''), [t, setT] = usarTemario(21), [cuantas, setCuantas] = useState(4), [previa, setPrevia] = useState({ desc: '', temas: '' }), ia = usar<Ajustes>('/ajustes').data?.ia;
  const crear = usarAccion((d: FormData) => api<{ id: number }>('/cursos', 'POST', { ...leerCurso(d), descripcion: desc, sesiones: armarSesiones(t) }), (r) => { cerrar(); ir(`/panel/cursos/${r.id}`); return 'Curso creado como borrador'; });
  // La propuesta solo ocupa lo que está vacío o lo que escribió otra propuesta: nunca pisa lo que escribiste.
  const libreDesc = !desc.trim() || desc === previa.desc, libreTemas = !t.temas.trim() || t.temas === previa.temas;
  const proponer = usarAccion((d: { titulo: string; categoria: string }) => api<Propuesta>('/cursos/propuesta', 'POST', { ...d, sesiones: cuantas }), (r) => {
    const temas = r.temas.join('\n');
    if (libreDesc) setDesc(r.descripcion);
    if (libreTemas) setT({ ...t, temas, cambios: {} });
    setPrevia({ desc: r.descripcion, temas });
    return 'Propuesta lista. Revísala antes de crear el curso';
  });
  const pedir = (form: HTMLFormElement) => {
    const d = new FormData(form), titulo = String(d.get('titulo')).trim();
    if (!titulo) return avisar('Escribe primero el nombre del curso.', 'aviso');
    if (!libreDesc && !libreTemas) return avisar('Borra la descripción o los temas que quieras reemplazar.', 'aviso');
    proponer.mutate({ titulo, categoria: String(d.get('categoria')) });
  };
  return (
    <Dialogo titulo="Nuevo curso" cerrar={cerrar} ancho><Formulario enviar={crear.mutate} accion={crear} bloqueado={proponer.isPending} boton="Crear curso" cerrar={cerrar}>
      <CamposCurso />
      {ia && <div className="caja propuesta"><h3>Propuesta con IA</h3><p className="mute">A partir del nombre y la categoría, escribe una descripción y los temas. Tú los revisas.</p><div className="row wrap"><label className="row">Sesiones<input className="numero" type="number" min={1} max={20} value={cuantas} onChange={(e) => setCuantas(Math.min(20, Math.max(1, Number(e.target.value))))} /></label><button type="button" className="btn" disabled={proponer.isPending} onClick={(e) => pedir(e.currentTarget.form!)}><Icono n="idea" />{proponer.isPending ? 'Preparando…' : 'Proponer'}</button></div></div>}
      <CamposTemario v={t} cambiar={setT} />
      <CampoDescripcion v={desc} cambiar={setDesc} temas={leerTemas(t.temas)} />
    </Formulario></Dialogo>
  );
}
/** Descripción corta, con un botón que la redacta a partir de los temas. */
export const CampoDescripcion = ({ v, cambiar, temas }: { v: string; cambiar: (v: string) => void; temas: string[] }) => (
  <div className="field"><div className="row sp"><label htmlFor="descripcion">Descripción</label><button type="button" className="btn g xs" disabled={!temas.length || !!v.trim()} title={v.trim() ? 'Borra el texto actual para redactarla de nuevo' : undefined} onClick={() => cambiar(redactar(temas))}>Redactar con los temas</button></div>
    <textarea id="descripcion" value={v} maxLength={1200} onChange={(e) => cambiar(e.target.value)} placeholder="Qué sabrá hacer la persona al terminar" /><small className="mute">Se muestra en la página del curso y en los correos de información.</small></div>
);

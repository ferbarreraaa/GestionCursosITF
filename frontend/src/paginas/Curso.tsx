import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { api, usar, usarAccion, usarSesion, type Curso as TCurso, type Enlace, type Material, type Participante, type Sesion } from '../api.ts';
import { fecha, hrs, mes, plural, tamano } from '../formato.ts';
import { DialogoEnlaces, InscribirPersonas } from '../cargar.tsx';
import { ImportarMeet } from '../importar.tsx';
import { Avatar, Campo, Categoria, Dialogo, Encabezado, Estado, Formulario, Icono, Segmentos, Soltar } from '../ui.tsx';
import { EnviarAlCurso, usarCorreo } from '../correos.tsx';
import { armarSesiones } from '../temario.ts';
import { CamposTemario, usarTemario } from '../temas.tsx';
import { CampoDescripcion, CamposCurso, CamposSesion, leerCurso, leerSesion } from './Cursos.tsx';

type Abierto = { t: 'sesion' | 'inscribir' | 'enlaces' | 'editar' | 'correo' } | { t: 'listos'; enlaces: Enlace[] } | { t: 'sacar'; p: Participante } | { t: 'material' | 'grabacion' | 'importar' | 'cambiar'; s: Sesion } | { t: 'quitar'; m: Material } | { t: 'corregir'; s: Sesion; p: Participante; minutos: number } | null;

export function Curso() {
  const { id } = useParams(), rol = usarSesion().rol, q = usar<TCurso>(`/cursos/${id}`), [sp, setSp] = useSearchParams(), [d, abrir] = useState<Abierto>(null);
  const admin = rol === 'admin', alumno = rol === 'participante', cerrar = () => abrir(null), ruta = `/cursos/${id}`;
  const cambiar = usarAccion((x: object) => api(ruta, 'PATCH', x), () => 'Curso actualizado');
  const mover = usarAccion(({ s, f }: { s: Sesion; f: FormData }) => api(`/sesiones/${s.id}`, 'PATCH', leerSesion(f)), () => { cerrar(); return 'Sesión actualizada'; });
  const borrar = usarAccion((s: Sesion) => api(`/sesiones/${s.id}`, 'DELETE'), () => { cerrar(); return 'Sesión quitada'; });
  const hayCorreo = usarCorreo() && admin;
  const subir = usarAccion(({ s, f }: { s: Sesion; f: FormData }) => api(`/sesiones/${s.id}/materiales`, 'POST', f), () => { cerrar(); return 'Material subido: los inscritos ya pueden verlo'; });
  const grabar = usarAccion(({ s, url }: { s: Sesion; url: string | null }) => api(`/sesiones/${s.id}/grabacion`, 'PUT', { url }), (_, v) => { cerrar(); return v.url ? 'Grabación guardada' : 'Grabación quitada'; });
  const quitar = usarAccion((m: Material) => api(`/materiales/${m.id}`, 'DELETE'), () => { cerrar(); return 'Material quitado'; });
  const corregir = usarAccion(({ s, p, minutos }: { s: Sesion; p: Participante; minutos: number }) => api(`/sesiones/${s.id}/asistencia/${p.id}`, 'PUT', { minutos }), () => { cerrar(); return 'Asistencia corregida'; });
  const sacar = usarAccion((p: Participante) => api(`${ruta}/inscritos/${p.id}`, 'DELETE'), (_, p) => { cerrar(); return `${p.nombre} ya no está en el curso`; });
  const enlazar = usarAccion(() => api<{ enlaces: Enlace[] }>(`${ruta}/enlaces`, 'POST'), (r) => abrir({ t: 'listos', enlaces: r.enlaces }));
  return <Estado q={q}>{() => {
    const c = q.data!, ver = admin || rol === 'expositor' ? (sp.get('ver') ?? 'sesiones') : 'sesiones', sinClave = c.participantes.filter((p) => p.pendiente).length;
    return (
      <>
        <div className="crumb"><Link to="/panel/cursos">Cursos</Link><Icono n="derecha" /><span>{c.titulo}</span></div>
        <div className="row etiquetas"><Categoria t={c.categoria} />{!alumno && <span className={`badge ${c.publicado ? 's' : 'o'}`}>{c.publicado ? 'Publicado' : 'Borrador'}</span>}</div>
        <Encabezado titulo={c.titulo} texto={`${c.expositor}. ${hrs(c.horas)} acreditables en ${plural(c.sesiones.length, 'sesión', 'sesiones')}.`}>{admin && <div className="row wrap"><button className="btn o" onClick={() => abrir({ t: 'editar' })}><Icono n="lapiz" />Editar</button>{hayCorreo && c.inscritos > 0 && <button className="btn o" onClick={() => abrir({ t: 'correo' })}><Icono n="correo" />Enviar correo</button>}<button className={`btn ${c.publicado ? 'o' : ''}`} disabled={cambiar.isPending} onClick={() => cambiar.mutate({ publicado: !c.publicado })}>{c.publicado ? 'Pasar a borrador' : 'Publicar curso'}</button></div>}</Encabezado>
        {c.descripcion && <p className="prosa">{c.descripcion}</p>}
        {(admin || rol === 'expositor') && <div className="tools"><Segmentos etiqueta="Sección" valor={ver} cambiar={(v) => setSp({ ver: v }, { replace: true })} opciones={[['sesiones', 'Sesiones y material'], ['asistencia', 'Asistencia'], ['inscritos', `Inscritos (${c.inscritos})`]]} /></div>}
        {ver === 'sesiones' && <div className="stackv">
          {c.sesiones.map((s, i) => {
            const mia = alumno ? c.participantes[0]?.asistencia.find((a) => a.sesionId === s.id) : undefined;
            return (
              <section className="card flush" key={s.id}>
                <header><div><h2>{i + 1}. {s.tema}</h2><span className="mute num">{fecha(s.fecha)}, {s.inicio} a {s.fin}, {hrs(s.duracion / 60)}</span></div>
                  {!alumno ? <div className="row wrap"><button className="btn g" onClick={() => abrir({ t: 'material', s })}><Icono n="subir" />Material</button><button className="btn g" onClick={() => abrir({ t: 'grabacion', s })}><Icono n="video" />{s.grabacion ? 'Cambiar grabación' : 'Grabación'}</button>{admin && <button className="btn o sq" aria-label={`Editar la sesión ${i + 1}`} title="Editar sesión" onClick={() => abrir({ t: 'cambiar', s })}><Icono n="lapiz" /></button>}</div>
                    : s.registrada && <span className={`badge ${mia?.horas ? 's' : 'o'}`}>{mia?.horas ? `${hrs(mia.horas)} acreditadas` : 'Sin horas acreditadas'}</span>}</header>
                {s.grabacion && <div className="li"><span className="ft"><Icono n="video" /></span><span className="grow"><h3>Grabación de la sesión</h3><span className="mute">{new URL(s.grabacion).hostname}</span></span><a className="btn o" href={s.grabacion} target="_blank" rel="noreferrer">Ver</a></div>}
                {s.materiales.map((m) => <div className="li" key={m.id}><span className="ft"><Icono n="archivo" /></span><span className="grow"><h3>{m.titulo}</h3><span className="mute quiebra">{m.archivo}, {tamano(m.bytes)}{!alumno && `. Subido por ${m.subido_por}`}</span></span><a className="btn o" href={`/api/materiales/${m.id}/archivo`}>Descargar</a>{!alumno && <button className="btn d" onClick={() => abrir({ t: 'quitar', m })} aria-label={`Quitar ${m.titulo}`}>Quitar</button>}</div>)}
                {!s.materiales.length && !s.grabacion && <p className="empty">Todavía no hay material en esta sesión.</p>}
              </section>
            );
          })}
          {admin && <div><button className="btn o" onClick={() => abrir({ t: 'sesion' })}><Icono n="mas" />Agregar sesiones</button></div>}
        </div>}
        {ver === 'asistencia' && <div className="stackv">
          {admin && <section className="card reglas"><Campo t="Asistencia mínima por sesión"><select value={c.asistencia_minima} onChange={(e) => cambiar.mutate({ asistenciaMinima: Number(e.target.value) })}>{[...new Set([50, 60, 70, 75, 80, 90, 100, c.asistencia_minima])].sort((a, b) => a - b).map((n) => <option key={n} value={n}>{n}%</option>)}</select></Campo>
            <Campo t="Horas que se acreditan"><select value={c.acreditacion} onChange={(e) => cambiar.mutate({ acreditacion: e.target.value })}><option value="completa">La sesión completa</option><option value="proporcional">Solo el tiempo conectado</option></select></Campo><p className="mute">Quien no llega al mínimo no acredita esa sesión.</p></section>}
          <section className="card flush"><div className="scroll"><table className="att"><thead><tr><th>Participante</th>{c.sesiones.map((s, i) => <th key={s.id}><div className="num">Sesión {i + 1}<br /><span className="mute">{Number(s.fecha.slice(8))} {mes(s.fecha)}, {s.duracion} min</span></div>{admin && s.impartida && <button className={`btn xs ${s.registrada ? 'g' : ''}`} onClick={() => abrir({ t: 'importar', s })}>{s.registrada ? 'Reimportar' : 'Importar'}</button>}</th>)}<th>Acredita</th></tr></thead>
            <tbody>{c.participantes.map((p) => <tr key={p.id}><td>{p.nombre}</td>{p.asistencia.map((a, i) => { const s = c.sesiones[i], cl = `cell num ${a.horas ? '' : 'no'}`, t = `${a.minutos} min${a.corregida ? ' *' : ''}`; return <td key={a.sesionId}>{!s.registrada ? <span className="mute">Pendiente</span> : admin ? <button className={cl} aria-label={`${a.minutos} minutos de ${p.nombre}, corregir`} onClick={() => abrir({ t: 'corregir', s, p, minutos: a.minutos })}>{t}</button> : <span className={cl}>{t}</span>}</td>; })}<td className="num"><b>{hrs(p.horas)}</b></td></tr>)}
              {!c.participantes.length && <tr><td colSpan={c.sesiones.length + 2} className="mute">Todavía no hay inscritos.</td></tr>}</tbody></table></div></section>
          <p className="mute">Los minutos tachados no llegan al {c.asistencia_minima}% de la sesión. El asterisco marca una corrección a mano.</p>
        </div>}
        {ver === 'inscritos' && <section className="card flush"><header><h2>{c.inscritos} de {c.cupo} cupos ocupados</h2>{admin && <div className="row wrap">{sinClave > 0 && <button className="btn o" onClick={() => abrir({ t: 'enlaces' })}>Enlaces de acceso ({sinClave})</button>}<button className="btn" onClick={() => abrir({ t: 'inscribir' })}><Icono n="mas" />Inscribir personas</button></div>}</header>{c.participantes.map((p) => <div className="li" key={p.id}><Avatar nombre={p.nombre} /><span className="grow"><h3>{p.nombre} {p.pendiente && <span className="badge o">Sin contraseña</span>}</h3><span className="mute quiebra">{[p.correo, p.empresa, p.nota].filter(Boolean).join('. ')}</span></span><span className="num">{hrs(p.horas)}</span>{admin && <button className="btn d" aria-label={`Quitar a ${p.nombre}`} onClick={() => abrir({ t: 'sacar', p })}>Quitar</button>}</div>)}{!c.participantes.length && <p className="empty">Todavía no hay inscritos.</p>}</section>}

        {d?.t === 'sesion' && <AgregarSesiones ruta={ruta} cerrar={cerrar} />}
        {d?.t === 'editar' && <EditarCurso c={c} cerrar={cerrar} />}
        {d?.t === 'correo' && <EnviarAlCurso c={c} cerrar={cerrar} />}
        {d?.t === 'cambiar' && <Dialogo titulo="Editar sesión" cerrar={cerrar}><Formulario enviar={(f) => mover.mutate({ s: d.s, f })} accion={mover} boton="Guardar" cerrar={cerrar}><CamposSesion s={d.s} />{d.s.registrada ? <p className="mute">Ya tiene asistencia: solo se puede cambiar el tema.</p> : c.sesiones.length > 1 && !d.s.materiales.length && !d.s.grabacion && <div><button type="button" className="btn d" disabled={borrar.isPending} onClick={() => borrar.mutate(d.s)}>Quitar esta sesión</button></div>}</Formulario></Dialogo>}
        {d?.t === 'material' && <Dialogo titulo="Subir material" cerrar={cerrar}><Formulario enviar={(f) => subir.mutate({ s: d.s, f })} accion={subir} boton="Subir" cerrar={cerrar}><p className="mute">{d.s.tema}. Los inscritos lo verán de inmediato.</p><Campo t="Título"><input name="titulo" required maxLength={160} /></Campo><Soltar nombre="archivo" acepta=".pdf,.pptx,.xlsx,.docx,.jpg,.jpeg,.png" texto="PDF, PPTX, XLSX, DOCX o imagen, hasta 50 MB" /></Formulario></Dialogo>}
        {d?.t === 'grabacion' && <Dialogo titulo="Grabación de la sesión" cerrar={cerrar}><Formulario enviar={(f) => grabar.mutate({ s: d.s, url: String(f.get('url')) })} accion={grabar} boton="Guardar" cerrar={cerrar}><Campo t="Enlace de Google Drive" ayuda="Revisa en Drive que los participantes tengan permiso para verla."><input name="url" type="url" required placeholder="https://drive.google.com/…" defaultValue={d.s.grabacion ?? ''} /></Campo>{d.s.grabacion && <div><button type="button" className="btn d" onClick={() => grabar.mutate({ s: d.s, url: null })}>Quitar grabación</button></div>}</Formulario></Dialogo>}
        {d?.t === 'quitar' && <Dialogo titulo="¿Quitar el material?" cerrar={cerrar}><Formulario enviar={() => quitar.mutate(d.m)} accion={quitar} boton="Quitar" cerrar={cerrar} peligro><p>«{d.m.titulo}» se borrará y los participantes dejarán de verlo.</p></Formulario></Dialogo>}
        {d?.t === 'corregir' && <Dialogo titulo="Corregir asistencia" cerrar={cerrar}><Formulario enviar={(f) => corregir.mutate({ s: d.s, p: d.p, minutos: Number(f.get('minutos')) })} accion={corregir} boton="Guardar" cerrar={cerrar}><p className="mute">{d.p.nombre}, {d.s.tema}</p><Campo t={`Minutos conectados, de ${d.s.duracion}`}><input name="minutos" type="number" min="0" max={d.s.duracion} required defaultValue={d.minutos} /></Campo></Formulario></Dialogo>}
        {d?.t === 'inscribir' && <InscribirPersonas curso={c} cerrar={cerrar} />}
        {d?.t === 'enlaces' && <Dialogo titulo="Generar enlaces de acceso" cerrar={cerrar}><Formulario enviar={() => enlazar.mutate()} accion={enlazar} boton="Generar" cerrar={cerrar}><p>{sinClave === 1 ? 'Una persona inscrita no ha creado' : `${sinClave} personas inscritas no han creado`} su contraseña. Se generará un enlace nuevo para cada una, y los que ya hayas enviado dejarán de servir.</p></Formulario></Dialogo>}
        {d?.t === 'listos' && <DialogoEnlaces titulo="Enlaces de acceso" enlaces={d.enlaces} cerrar={cerrar} />}
        {d?.t === 'sacar' && <Dialogo titulo={`¿Quitar a ${d.p.nombre}?`} cerrar={cerrar}><Formulario enviar={() => sacar.mutate(d.p)} accion={sacar} boton="Quitar" cerrar={cerrar} peligro><p>Dejará de ver el curso y se liberará su cupo. Su cuenta se conserva.</p></Formulario></Dialogo>}
        {d?.t === 'importar' && <ImportarMeet sesion={{ id: d.s.id, titulo: d.s.tema, cursoId: c.id }} cerrar={cerrar} />}
      </>
    );
  }}</Estado>;
}

function AgregarSesiones({ ruta, cerrar }: { ruta: string; cerrar: () => void }) {
  const [t, setT] = usarTemario(7), agregar = usarAccion(() => api(`${ruta}/sesiones`, 'POST', { sesiones: armarSesiones(t) }), () => { cerrar(); return 'Sesiones agregadas'; });
  return <Dialogo titulo="Agregar sesiones" cerrar={cerrar} ancho><Formulario enviar={() => agregar.mutate()} accion={agregar} boton="Agregar" cerrar={cerrar}><CamposTemario v={t} cambiar={setT} /></Formulario></Dialogo>;
}
function EditarCurso({ c, cerrar }: { c: TCurso; cerrar: () => void }) {
  const [desc, setDesc] = useState(c.descripcion), guardar = usarAccion((d: FormData) => api(`/cursos/${c.id}`, 'PATCH', { ...leerCurso(d), descripcion: desc }), () => { cerrar(); return 'Curso actualizado'; });
  return <Dialogo titulo="Editar curso" cerrar={cerrar} ancho><Formulario enviar={guardar.mutate} accion={guardar} boton="Guardar" cerrar={cerrar}><CamposCurso c={c} /><CampoDescripcion v={desc} cambiar={setDesc} temas={c.sesiones.map((s) => s.tema)} /></Formulario></Dialogo>;
}

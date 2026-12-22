import { useState } from 'react';
import { api, usar, usarAccion, usarSesion, type Rol, type UsuarioLista } from '../api.ts';
import { BotonEnviarEnlaces } from '../correos.tsx';
import { InscribirPersonas } from '../cargar.tsx';
import { plural, sinTildes } from '../formato.ts';
import { ROL } from '../marcos.tsx';
import { Avatar, Buscar, Campo, copiar, Dialogo, Encabezado, Estado, Formulario, Icono, Segmentos } from '../ui.tsx';

export function Usuarios() {
  const yo = usarSesion(), q = usar<UsuarioLista[]>('/usuarios'), [b, setB] = useState(''), [f, setF] = useState<Rol | 'todos'>('todos');
  const [d, abrir] = useState<{ t: 'nuevo' | 'cargar' } | { t: 'enlace'; enlace: string; nombre: string; correo: string } | { t: 'suspender'; u: UsuarioLista } | null>(null), cerrar = () => abrir(null);
  const crear = usarAccion((x: FormData) => api<{ enlace: string }>('/usuarios', 'POST', Object.fromEntries(x)), (r, x) => abrir({ t: 'enlace', enlace: r.enlace, nombre: String(x.get('nombre')), correo: String(x.get('correo')) }));
  const enlace = usarAccion((u: UsuarioLista) => api<{ enlace: string }>(`/usuarios/${u.id}/enlace`, 'POST'), (r, u) => abrir({ t: 'enlace', enlace: r.enlace, nombre: u.nombre, correo: u.correo }));
  const cambiar = usarAccion(({ u, x }: { u: UsuarioLista; x: Partial<UsuarioLista> }) => api(`/usuarios/${u.id}`, 'PATCH', x), (_, { u }) => { cerrar(); return `Cuenta de ${u.nombre} actualizada`; });
  return (
    <>
      <Encabezado titulo="Usuarios" texto="Los participantes se crean al confirmar su pago. También puedes cargarlos desde Excel."><div className="row wrap"><button className="btn o" onClick={() => abrir({ t: 'cargar' })}><Icono n="subir" />Cargar participantes</button><button className="btn" onClick={() => abrir({ t: 'nuevo' })}><Icono n="mas" />Agregar usuario</button></div></Encabezado>
      <div className="tools"><Buscar valor={b} cambiar={setB} texto="Buscar por nombre o correo" /><Segmentos etiqueta="Rol" valor={f} cambiar={setF} opciones={[['todos', 'Todos'], ['admin', 'Administradores'], ['encargado', 'Encargados'], ['expositor', 'Expositores'], ['participante', 'Participantes']]} /></div>
      <Estado q={q}>{() => {
        const l = q.data!.filter((u) => (f === 'todos' || u.rol === f) && sinTildes(u.nombre + u.correo).includes(sinTildes(b)));
        return <section className="card flush">{l.map((u) => <div className="li usuario" key={u.id}><Avatar nombre={u.nombre} /><span className="grow"><h3>{u.nombre} {(!u.activo || u.pendiente) && <span className="badge o">{u.activo ? 'Sin contraseña' : 'Suspendido'}</span>}</h3><span className="mute quiebra">{u.correo}</span></span>
          {u.cursos || u.id === yo.id ? <span className="mute rol">{ROL[u.rol]}{!!u.cursos && `, ${plural(u.cursos, 'curso', 'cursos')}`}</span> : <select className="rol" aria-label={`Rol de ${u.nombre}`} value={u.rol} onChange={(e) => cambiar.mutate({ u, x: { rol: e.target.value as Rol } })}>{Object.entries(ROL).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>}
          <span className="row acciones">{u.id === yo.id ? <span className="mute">Tu cuenta</span> : u.activo ? <><button className="btn o" onClick={() => enlace.mutate(u)}>Enlace de acceso</button><button className="btn d" onClick={() => abrir({ t: 'suspender', u })} aria-label={`Suspender a ${u.nombre}`}>Suspender</button></> : <button className="btn g" onClick={() => cambiar.mutate({ u, x: { activo: true } })}>Reactivar</button>}</span></div>)}{!l.length && <p className="empty">Ningún usuario coincide con la búsqueda.</p>}</section>;
      }}</Estado>
      {d?.t === 'nuevo' && <Dialogo titulo="Agregar usuario" cerrar={cerrar}><Formulario enviar={crear.mutate} accion={crear} boton="Agregar" cerrar={cerrar}><Campo t="Nombre completo"><input name="nombre" required maxLength={120} /></Campo><Campo t="Correo"><input name="correo" type="email" required /></Campo><Campo t="Rol"><select name="rol" defaultValue="expositor">{Object.entries(ROL).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></Campo></Formulario></Dialogo>}
      {d?.t === 'cargar' && <InscribirPersonas cerrar={cerrar} />}
      {d?.t === 'enlace' && <Dialogo titulo={`Enlace para ${d.nombre}`} cerrar={cerrar}><p>Envíaselo para que cree su contraseña. Sirve una sola vez y vence en 7 días.</p><input readOnly aria-label="Enlace de acceso" value={d.enlace} onFocus={(e) => e.target.select()} /><div className="row fin"><button className="btn g" onClick={cerrar}>Cerrar</button><button className="btn o" onClick={() => copiar(d.enlace, 'Enlace copiado')}><Icono n="copiar" />Copiar</button><BotonEnviarEnlaces enlaces={[d]} listo={cerrar} /></div></Dialogo>}
      {d?.t === 'suspender' && <Dialogo titulo={`¿Suspender a ${d.u.nombre}?`} cerrar={cerrar}><Formulario enviar={() => cambiar.mutate({ u: d.u, x: { activo: false } })} accion={cambiar} boton="Suspender" cerrar={cerrar} peligro><p>Se cerrará su sesión y no podrá entrar hasta que reactives la cuenta. Sus cursos y horas se conservan.</p></Formulario></Dialogo>}
    </>
  );
}

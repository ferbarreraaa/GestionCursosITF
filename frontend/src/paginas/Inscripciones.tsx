import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { api, usar, usarAccion, type CursoPublico, type Solicitud } from '../api.ts';
import { textoCola, usarCorreo } from '../correos.tsx';
import { CamposDte, leerReceptor } from '../dte.tsx';
import { DTE, fecha, fechaDe, plural, usd } from '../formato.ts';
import { Avatar, Campo, copiar, Dialogo, Encabezado, Estado, Formulario, Icono, Segmentos, Vacio } from '../ui.tsx';

const FILTROS = {
  informacion: ['Información', (s: Solicitud) => s.estado === 'informacion'],
  por_validar: ['Por validar', (s: Solicitud) => s.estado === 'por_validar'],
  dte: ['DTE por emitir', (s: Solicitud) => s.estado === 'confirmada' && !s.dte_codigo],
  confirmada: ['Confirmadas', (s: Solicitud) => s.estado === 'confirmada'],
  rechazada: ['Rechazadas', (s: Solicitud) => s.estado === 'rechazada'],
} as const;
type Filtro = keyof typeof FILTROS;
const titulo = (s: Solicitud) => (s.tipo === 'empresa' ? s.dte_receptor.nombre : s.contacto);

export function Inscripciones() {
  const q = usar<Solicitud[]>('/solicitudes'), [p, setP] = useSearchParams();
  const f = (p.get('estado') ?? 'por_validar') as Filtro, elegida = Number(p.get('id'));
  return (
    <>
      <Encabezado titulo="Inscripciones" texto="Al confirmar la transferencia se crean las cuentas y se inscribe a todo el grupo." />
      <Estado q={q}>{() => {
        const l = q.data!.filter((FILTROS[f] ?? FILTROS.por_validar)[1]), s = l.find((x) => x.id === elegida) ?? l[0];
        return (
          <>
            <div className="tools"><Segmentos etiqueta="Estado" valor={f} cambiar={(v) => setP({ estado: v })} opciones={(Object.keys(FILTROS) as Filtro[]).map((k) => [k, `${FILTROS[k][0]} (${q.data!.filter(FILTROS[k][1]).length})`])} /></div>
            {s ? <div className="review">
              <section className="card flush lista">{l.map((x) => <button className="li" key={x.id} aria-current={x === s} onClick={() => setP({ estado: f, id: String(x.id) })}><Avatar nombre={titulo(x)} /><span className="grow"><h3>{titulo(x)}</h3><span className="mute cut bloque">{x.curso}</span></span></button>)}</section>
              <Detalle key={s.id} s={s} />
            </div> : <Vacio titulo="No hay solicitudes en este estado" />}
          </>
        );
      }}</Estado>
    </>
  );
}

function Detalle({ s }: { s: Solicitud }) {
  const [dialogo, setDialogo] = useState<'rechazar' | 'dte' | null>(null), cerrar = () => setDialogo(null), hayCorreo = usarCorreo(), [avisa, setAvisa] = useState(true), avisar = hayCorreo && avisa;
  const Casilla = <label className="row marca-opcion"><input type="checkbox" checked={avisa} onChange={(e) => setAvisa(e.target.checked)} />{dialogo === 'rechazar' ? 'Avisar por correo con este motivo' : 'Avisar por correo a cada participante'}</label>;
  const informar = usarAccion(() => api<{ enviados: number }>(`/correos/solicitud/${s.id}`, 'POST'), (r) => textoCola(r.enviados));
  const confirmar = usarAccion(() => api<{ inscritos: number; nuevas: number }>(`/solicitudes/${s.id}/confirmar`, 'POST', { avisar }), (r) => `${plural(r.inscritos, 'persona inscrita', 'personas inscritas')}. Cuentas nuevas: ${r.nuevas}`);
  const rechazar = usarAccion((d: FormData) => api(`/solicitudes/${s.id}/rechazar`, 'POST', { motivo: d.get('motivo'), avisar }), () => { cerrar(); return 'Solicitud rechazada'; });
  const reabrir = usarAccion(() => api(`/solicitudes/${s.id}/reabrir`, 'POST'), () => 'La solicitud volvió a revisión');
  const dte = usarAccion((d: FormData) => api(`/solicitudes/${s.id}/dte`, 'PUT', { receptor: leerReceptor(d), codigo: d.get('codigo') ?? '' }), () => { cerrar(); return 'Documento tributario guardado'; });
  const mensaje = usarAccion(async () => {
    const c = await api<CursoPublico>(`/publico/cursos/${s.curso_id}`);
    await copiar(`Hola, ${s.contacto.split(' ')[0]}. Te comparto la información del curso ${c.titulo}.\n\nExpositor: ${c.expositor}\nHoras acreditables: ${c.horas}\nInversión: ${usd(c.precio)} por persona\n\nHorario:\n${c.sesiones.map((x) => `- ${fecha(x.fecha)}, ${x.inicio} a ${x.fin}: ${x.tema}`).join('\n')}\n\nPara inscribirte, haz la transferencia y sube el comprobante aquí:\n${location.origin}/curso/${c.id}`, 'Mensaje copiado');
  });
  const r = s.dte_receptor, NOMBRES: Record<string, string> = { nombre: 'A nombre de', dui: 'DUI', nit: 'NIT', nrc: 'NRC', giro: 'Actividad', documento: 'Documento', pais: 'País', direccion: 'Dirección', correo: 'Correo' };
  return (
    <section className="card stackv">
      <div className="row sp arriba"><div><h2>{titulo(s)}</h2><p className="mute">{s.tipo === 'empresa' ? `Empresa, inscribe ${s.contacto}` : 'Persona'}. {fechaDe(s.creado_en)}</p></div>
        <span className={`badge ${s.estado === 'por_validar' ? 's' : s.estado === 'confirmada' ? 'morado' : 'o'}`}>{{ informacion: 'Pidió información', por_validar: 'Por validar', confirmada: 'Confirmada', rechazada: 'Rechazada' }[s.estado]}</span></div>
      <div className="kv"><span>Curso</span><b>{s.curso}</b><span>Cupos libres</span><b className="num">{s.cupo - s.inscritos} de {s.cupo}</b><span>Correo</span><b>{s.correo}</b><span>Teléfono</span><b className="num">{s.telefono}</b></div>
      {s.estado === 'informacion' && <><p>Envíale el horario, la inversión y el enlace para inscribirse.</p><div className="row wrap">{hayCorreo && <button className="btn" onClick={() => informar.mutate()} disabled={informar.isPending}><Icono n="correo" />Enviar por correo</button>}<button className={hayCorreo ? 'btn o' : 'btn'} onClick={() => mensaje.mutate()} disabled={mensaje.isPending}><Icono n="copiar" />Copiar mensaje</button></div></>}
      {s.estado !== 'informacion' && <>
        <div className="caja"><div className="row sp"><h3>Pago</h3><b className="precio num">{usd(s.monto)}</b></div><p className="mute">Total esperado por {plural(s.participantes.length, 'participante', 'participantes')}. Referencia: {s.referencia || 'sin referencia'}.</p>
          <a className="btn o" href={`/api/solicitudes/${s.id}/comprobante`}><Icono n="bajar" />Descargar comprobante</a></div>
        <div><h3>Participantes</h3><ul className="simple">{s.participantes.map((p) => <li key={p.correo}><span>{p.nombre}</span><span className="mute">{p.correo}{p.registro && `, CVPCPA ${p.registro}`}</span></li>)}</ul></div>
        <div className="caja"><div className="row sp"><h3>{s.dte_tipo} {DTE[s.dte_tipo!]}</h3><button className="btn o" onClick={() => setDialogo('dte')}>{s.estado === 'confirmada' && !s.dte_codigo ? 'Registrar DTE' : 'Editar'}</button></div>
          <div className="kv">{Object.entries(NOMBRES).filter(([k]) => r[k]).map(([k, t]) => <span className="par" key={k}><span>{t}</span><b>{r[k]}</b></span>)}{s.dte_codigo && <span className="par"><span>Emitido</span><b className="num">{s.dte_codigo}, {fecha(s.dte_emitido_en!)}</b></span>}</div></div>
      </>}
      {s.estado === 'por_validar' && hayCorreo && Casilla}
      {s.estado === 'por_validar' && <div className="row wrap"><button className="btn" disabled={confirmar.isPending} onClick={() => confirmar.mutate()}>{confirmar.isPending ? 'Confirmando…' : 'Confirmar pago e inscribir'}</button><button className="btn d" onClick={() => setDialogo('rechazar')}>Rechazar</button></div>}
      {s.estado === 'rechazada' && <><p className="caja"><b>Motivo:</b> {s.motivo_rechazo}</p><div><button className="btn g" onClick={() => reabrir.mutate()}>Volver a revisar</button></div></>}
      {dialogo === 'rechazar' && <Dialogo titulo="Rechazar solicitud" cerrar={cerrar}><Formulario enviar={rechazar.mutate} accion={rechazar} boton="Rechazar" cerrar={cerrar} peligro><Campo t="Motivo" ayuda={avisar ? 'La persona leerá este texto.' : 'Queda guardado aquí. Avísale a la persona por correo o teléfono.'}><textarea name="motivo" required maxLength={500} /></Campo>{hayCorreo && Casilla}</Formulario></Dialogo>}
      {dialogo === 'dte' && <Dialogo titulo="Documento tributario" cerrar={cerrar}><Formulario enviar={dte.mutate} accion={dte} boton="Guardar" cerrar={cerrar}><CamposDte inicial={r} />{s.estado === 'confirmada' && <Campo t="Número de control o código de generación" ayuda="Escríbelo cuando lo emitas en tu sistema de facturación."><input name="codigo" defaultValue={s.dte_codigo} maxLength={60} /></Campo>}</Formulario></Dialogo>}
    </section>
  );
}

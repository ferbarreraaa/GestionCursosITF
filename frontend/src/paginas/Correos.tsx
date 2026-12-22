import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { api, usar, usarAccion, type CorreoEnviado, type Correos as TCorreos, type PlantillaCorreo } from '../api.ts';
import { fechaDe } from '../formato.ts';
import { Campo, Dialogo, Encabezado, Estado, Formulario, Icono, Segmentos, Vacio } from '../ui.tsx';

type Borrador = { asunto: string; cuerpo: string };
const ESTADO = { pendiente: ['En cola', 'oro'], enviando: ['Enviando', 'celeste'], enviado: ['Enviado', 'morado'], fallido: ['No salió', 'vino'] } as const;

export function Correos() {
  const q = usar<TCorreos>('/correos'), [sp, setSp] = useSearchParams(), ver = sp.get('ver') === 'historial' ? 'historial' : 'plantillas';
  const [borradores, setB] = useState<Record<string, Borrador>>({});
  // Mientras haya correos en camino, el historial se actualiza solo.
  const enCamino = q.data?.historial.some((m) => m.estado === 'pendiente' || m.estado === 'enviando');
  const { refetch } = q;
  useEffect(() => { if (!enCamino) return; const x = setInterval(refetch, 4000); return () => clearInterval(x); }, [enCamino, refetch]);
  return (
    <>
      <Encabezado titulo="Correos" texto="Diseña los mensajes que reciben los participantes y revisa cuáles ya salieron." />
      <Estado q={q}>{() => {
        const d = q.data!, p = d.plantillas.find((x) => x.clave === sp.get('plantilla')) ?? d.plantillas[0];
        return (
          <>
            {d.modo === 'prueba' && <p className="aviso"><Icono n="alerta" /><span>Modo de prueba: los correos no salen. Se guardan como archivos en <b>archivos/correos-prueba</b>.</span></p>}
            {d.modo === 'inactivo' && <p className="aviso"><Icono n="alerta" /><span>El envío está apagado. Falta configurar SMTP_URL y CORREO_DE en el servidor.</span></p>}
            <div className="tools"><Segmentos etiqueta="Sección" valor={ver} cambiar={(v) => setSp({ ver: v }, { replace: true })} opciones={[['plantillas', 'Plantillas'], ['historial', `Historial (${d.historial.length})`]]} /></div>
            {ver === 'plantillas' ? <div className="review">
              <section className="card flush lista">{d.plantillas.map((x) => <button className="li" key={x.clave} aria-current={x === p} onClick={() => setSp({ plantilla: x.clave }, { replace: true })}><span className="grow"><h3>{x.nombre} {(borradores[x.clave] || x.modificada) && <span className="badge o">{borradores[x.clave] ? 'Sin guardar' : 'Modificada'}</span>}</h3><span className="mute">{x.uso}</span></span></button>)}</section>
              <Editor key={p.clave} p={p} puede={d.modo !== 'inactivo'} borrador={borradores[p.clave]} cambiar={(b) => setB(({ [p.clave]: _, ...resto }) => (b ? { ...resto, [p.clave]: b } : resto))} />
            </div> : <Historial l={d.historial} />}
          </>
        );
      }}</Estado>
    </>
  );
}

function Editor({ p, puede, borrador, cambiar }: { p: PlantillaCorreo; puede: boolean; borrador?: Borrador; cambiar: (b: Borrador | null) => void }) {
  const v = borrador ?? { asunto: p.asunto, cuerpo: p.cuerpo }, [modo, setModo] = useState<'vista' | 'html'>('vista'), [restablecer, setR] = useState(false), area = useRef<HTMLTextAreaElement>(null);
  const [vista, setVista] = useState<{ asunto: string; html: string } | null>(null), [error, setError] = useState(''), ruta = `/correos/plantillas/${p.clave}`;
  useEffect(() => {
    let vigente = true;
    const x = setTimeout(() => api<{ asunto: string; html: string }>(`${ruta}/vista`, 'POST', { asunto: v.asunto, cuerpo: v.cuerpo }).then((r) => { if (vigente) { setVista(r); setError(''); } }, (e: Error) => { if (vigente) setError(e.message); }), vista ? 350 : 0);
    return () => { vigente = false; clearTimeout(x); };
  }, [v.asunto, v.cuerpo]);
  const guardar = usarAccion(() => api(ruta, 'PUT', v), () => 'Plantilla guardada');
  const prueba = usarAccion(() => api<{ para: string }>(`${ruta}/prueba`, 'POST', v), (r) => `Prueba enviada a ${r.para}`);
  const original = usarAccion(() => api(ruta, 'DELETE'), () => { setR(false); cambiar(null); return 'Se restableció el diseño original'; });
  // El borrador se quita cuando ya llegaron los datos guardados, para que no parpadee el texto anterior.
  useEffect(() => { if (borrador && borrador.asunto === p.asunto && borrador.cuerpo === p.cuerpo) cambiar(null); }, [borrador, p.asunto, p.cuerpo]);
  const insertar = (x: string) => {
    const a = area.current!, i = a.selectionStart, t = `{{${x}}}`;
    cambiar({ ...v, cuerpo: v.cuerpo.slice(0, i) + t + v.cuerpo.slice(a.selectionEnd) });
    requestAnimationFrame(() => { a.focus(); a.setSelectionRange(i + t.length, i + t.length); });
  };
  return (
    <section className="card stackv">
      <div className="row sp wrap"><h2>{p.nombre}</h2><Segmentos etiqueta="Modo" valor={modo} cambiar={setModo} opciones={[['vista', 'Vista previa'], ['html', 'Editar HTML']]} /></div>
      {modo === 'html' ? <>
        <Campo t="Asunto"><input value={v.asunto} maxLength={200} onChange={(e) => cambiar({ ...v, asunto: e.target.value })} /></Campo>
        <Campo t="Contenido en HTML" ayuda="El logo, el fondo y la tarjeta se agregan solos. Para un botón, usa un enlace con class=&quot;boton&quot;."><textarea ref={area} className="codigo-html" value={v.cuerpo} maxLength={20000} spellCheck={false} onChange={(e) => cambiar({ ...v, cuerpo: e.target.value })} /></Campo>
        <div className="field"><span>Datos que puedes insertar</span><div className="row wrap">{p.variables.map((x) => <button type="button" key={x} className="btn g xs" onClick={() => insertar(x)}>{x}</button>)}</div></div>
      </> : vista && <div className="sobre"><p><span className="mute">Asunto:</span> <b>{vista.asunto}</b></p><iframe title={`Vista previa de ${p.nombre}`} sandbox="" srcDoc={vista.html} /></div>}
      {error && <p className="red" role="alert">{error}</p>}
      <div className="row fin wrap">{p.modificada && <button className="btn d" onClick={() => setR(true)}>Restablecer</button>}{borrador && <button className="btn g" onClick={() => cambiar(null)}>Descartar</button>}
        {puede && <button className="btn o" disabled={prueba.isPending || !!error} onClick={() => prueba.mutate()}><Icono n="correo" />{prueba.isPending ? 'Enviando…' : 'Enviarme una prueba'}</button>}
        <button className="btn" disabled={!borrador || guardar.isPending || !!error} onClick={() => guardar.mutate()}>{guardar.isPending ? 'Guardando…' : 'Guardar'}</button></div>
      {restablecer && <Dialogo titulo="¿Restablecer la plantilla?" cerrar={() => setR(false)}><Formulario enviar={() => original.mutate()} accion={original} boton="Restablecer" cerrar={() => setR(false)} peligro><p>Se perderán los cambios que guardaste en «{p.nombre}».</p></Formulario></Dialogo>}
    </section>
  );
}

function Historial({ l }: { l: CorreoEnviado[] }) {
  const otra = usarAccion((id: number) => api(`/correos/${id}/reintentar`, 'POST'), () => 'El correo volvió a la cola');
  if (!l.length) return <Vacio titulo="Todavía no hay correos" texto="Aparecerán aquí cuando confirmes un pago o escribas a un curso." />;
  return <section className="card flush lista">{l.map((m) => <div className="li" key={m.id}><span className="ft"><Icono n="correo" /></span><span className="grow"><h3>{m.asunto || m.plantilla}</h3><span className="mute quiebra">{m.nombre}, {m.para}. {fechaDe(m.enviado_en ?? m.creado_en)}{m.curso && `. ${m.curso}`}</span>{m.error && <span className="red bloque">{m.error}</span>}</span><span className={`badge ${ESTADO[m.estado][1]}`}>{ESTADO[m.estado][0]}</span>{m.estado === 'fallido' && <button className="btn o" disabled={otra.isPending} onClick={() => otra.mutate(m.id)}>Reintentar</button>}</div>)}</section>;
}

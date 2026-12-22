import { useState } from 'react';
import { CampoLista } from '../cargar.tsx';
import { leerLista } from '../lista.ts';
import { Link, useNavigate, useParams } from 'react-router';
import { api, usar, usarAccion, type CertificadoDatos, type CursoPublico as TCurso } from '../api.ts';
import { CertificadoHoja } from '../certificado.tsx';
import { CamposDte, leerReceptor } from '../dte.tsx';
import { fecha, hoy, hrs, mes, plural, usd } from '../formato.ts';
import { Campo, Categoria, Dia, Encabezado, Estado, Formulario, Icono, Segmentos, Soltar, Vacio } from '../ui.tsx';

export function Catalogo() {
  const q = usar<TCurso[]>('/publico/cursos');
  return (
    <>
      <section className="hero"><div><h1>Cursos con horas acreditables para contadores y auditores</h1><p>Elige un curso, haz tu transferencia e inscríbete tú o a todo tu equipo.</p></div><img src="/marca/isotipo-blanco.svg" alt="" /></section>
      <Estado q={q}>{() => q.data!.length ? (
        <div className="grid">{q.data!.map((c) => (
          <Link key={c.id} className="card course" to={`/curso/${c.id}`}>
            <div className="row sp"><Categoria t={c.categoria} /><span className="mute">{hrs(c.horas)} acreditables</span></div>
            <div><h2>{c.titulo}</h2><p className="mute">{c.expositor}</p>{c.descripcion && <p className="extracto">{c.descripcion}</p>}</div>
            <footer><div className="row sp"><span className="mute">{c.sesiones[0].fecha > hoy() ? 'Inicia' : 'Inició'} el {fecha(c.sesiones[0].fecha)}</span><b className="precio num">{usd(c.precio)}</b></div></footer>
          </Link>))}</div>
      ) : <Vacio titulo="Pronto habrá cursos nuevos" texto="Vuelve en unos días para ver las próximas fechas." />}</Estado>
    </>
  );
}

export function CursoPublico() {
  const { id } = useParams(), q = usar<TCurso>(`/publico/cursos/${id}`);
  return <Estado q={q}>{() => {
    const c = q.data!;
    return (
      <>
        <div className="crumb"><Link to="/">Cursos</Link><Icono n="derecha" /><span>{c.titulo}</span></div>
        <Encabezado titulo={c.titulo} texto={`${c.expositor}. ${hrs(c.horas)} acreditables.`} />
        <div className="two rev">
          <div className="stackv">
            {c.descripcion && <section className="card"><h2>Sobre el curso</h2><p className="prosa">{c.descripcion}</p></section>}
            <section className="card flush"><header><h2>Horario</h2></header>{c.sesiones.map((s, i) => <div className="li" key={i}><Dia f={s.fecha} mes={mes(s.fecha)} /><span className="grow"><h3>{s.tema}</h3><span className="mute num">{s.inicio} a {s.fin}</span></span></div>)}</section>
            <section className="card stackv"><h2>Datos para la transferencia</h2><div className="kv"><span>Inversión</span><b className="num">{usd(c.precio)} por persona</b><span>Banco</span><b>{c.banco!.nombre}</b><span>Cuenta</span><b className="num">{c.banco!.cuenta}</b><span>A nombre de</span><b>{c.banco!.titular}</b></div></section>
          </div>
          <section className="card"><Solicitar c={c} /></section>
        </div>
      </>
    );
  }}</Estado>;
}

type Fila = { k: number; nombre: string; correo: string; registro: string };
let clave = 0;
const fila = (nombre = '', correo = '', registro = ''): Fila => ({ k: ++clave, nombre, correo, registro });

function Solicitar({ c }: { c: TCurso }) {
  const [modo, setModo] = useState<'persona' | 'empresa' | 'info'>(c.libres ? 'persona' : 'info');
  const [gente, setGente] = useState([fila()]), [lista, setLista] = useState<string | null>(null), [enviada, setEnviada] = useState(false);
  const grupo = modo === 'empresa', n = grupo ? gente.length : 1;
  const enviar = usarAccion((d: FormData) => {
    const t = (k: string) => String(d.get(k) ?? ''), cuerpo = new FormData();
    const base = { contacto: t('contacto'), correo: t('correo'), telefono: t('telefono') };
    cuerpo.set('datos', JSON.stringify(modo === 'info' ? { estado: 'informacion', ...base } : {
      estado: 'por_validar', tipo: modo, ...base, referencia: t('referencia'), dte: leerReceptor(d),
      participantes: grupo ? gente.map(({ k: _, ...p }) => p) : [{ nombre: base.contacto, correo: base.correo, registro: t('registro') }],
    }));
    if (modo !== 'info') cuerpo.set('comprobante', d.get('comprobante') as File);
    return api(`/publico/cursos/${c.id}/solicitudes`, 'POST', cuerpo);
  }, () => setEnviada(true));
  const cambiar = (k: number, campo: keyof Fila, v: string) => setGente((g) => g.map((p) => (p.k === k ? { ...p, [campo]: v } : p)));
  const agregarLista = () => {
    const nuevas = leerLista(lista ?? '').map((p) => fila(p.nombre, p.correo, p.registro));
    setGente((g) => [...g.filter((p) => p.nombre || p.correo), ...nuevas]);
    setLista(null);
  };
  if (enviada) return (
    <div className="stackv" role="status"><span className="ft marcado"><Icono n="listo" /></span><h2>{modo === 'info' ? 'Recibimos tu consulta' : 'Recibimos tu comprobante'}</h2>
      <p>{modo === 'info' ? 'ITF te enviará la información del curso a tu correo.' : `Revisaremos la transferencia. Cuando se confirme, ${grupo ? 'cada participante recibirá' : 'recibirás'} un enlace de acceso. El documento tributario llega aparte.`}</p>
      <div><button className="btn g" onClick={() => { setEnviada(false); setGente([fila()]); }}>Enviar otra solicitud</button></div></div>
  );
  return (
    <div className="stackv">
      <h2>Inscripción</h2>
      <Segmentos etiqueta="Tipo de solicitud" valor={modo} cambiar={setModo} opciones={[...(c.libres ? [['persona', 'Para mí'], ['empresa', 'Para mi empresa']] as ['persona' | 'empresa', string][] : []), ['info', 'Pedir información']]} />
      <p className="mute">{c.libres ? `Quedan ${plural(c.libres, 'cupo', 'cupos')}.` : 'Ya no quedan cupos. Puedes pedir información de la próxima fecha.'}</p>
      <Formulario enviar={enviar.mutate} accion={enviar} boton="Enviar solicitud">
        <Campo t={grupo ? 'Nombre de quien inscribe' : modo === 'persona' ? 'Nombre completo, como irá en el certificado' : 'Nombre completo'}><input name="contacto" autoComplete="name" maxLength={120} required /></Campo>
        <div className="pair"><Campo t="Correo"><input name="correo" type="email" autoComplete="email" required /></Campo><Campo t="Teléfono"><input name="telefono" type="tel" autoComplete="tel" maxLength={30} required /></Campo></div>
        {modo === 'persona' && <><p className="mute">Usa el mismo correo con el que entras a Google Meet: con él se registra tu asistencia.</p><Campo t="Registro CVPCPA (opcional)"><input name="registro" maxLength={40} /></Campo></>}
        {grupo && (
          <fieldset><legend>Participantes</legend>
            <p className="mute">Usa el correo con el que cada persona entra a Google Meet.</p>
            {gente.map((p, i) => <div className="persona" key={p.k}>
              <input aria-label={`Nombre del participante ${i + 1}`} placeholder="Nombre para el certificado" value={p.nombre} onChange={(e) => cambiar(p.k, 'nombre', e.target.value)} required maxLength={120} />
              <input aria-label={`Correo del participante ${i + 1}`} placeholder="Correo" type="email" value={p.correo} onChange={(e) => cambiar(p.k, 'correo', e.target.value)} required />
              <button type="button" className="btn d" disabled={gente.length === 1} onClick={() => setGente((g) => g.filter((x) => x.k !== p.k))} aria-label={`Quitar participante ${i + 1}`}>Quitar</button></div>)}
            {lista === null ? <div className="row wrap"><button type="button" className="btn o" onClick={() => setGente((g) => [...g, fila()])}><Icono n="mas" />Agregar persona</button><button type="button" className="btn o" onClick={() => setLista('')}>Cargar lista de Excel</button></div>
              : <div className="stackv"><CampoLista corta texto={lista} cambiar={setLista} /><div className="row"><button type="button" className="btn g" onClick={() => setLista(null)}>Cancelar</button><button type="button" className="btn" onClick={agregarLista} disabled={!lista.trim()}>Agregar lista</button></div></div>}
          </fieldset>)}
        {modo !== 'info' && <>
          <fieldset><legend>Documento tributario</legend><CamposDte key={modo} sugerido={grupo ? '03' : '01'} /></fieldset>
          <fieldset><legend>Pago</legend><div className="total"><span>{plural(n, 'participante', 'participantes')}</span><b className="num">{usd(n * c.precio)}</b></div>
            <Campo t="Referencia de la transferencia (opcional)"><input name="referencia" maxLength={60} /></Campo><Soltar nombre="comprobante" acepta=".pdf,.jpg,.jpeg,.png" texto="Comprobante en PDF, JPG o PNG, hasta 10 MB" /></fieldset></>}
      </Formulario>
    </div>
  );
}

export function Verificar() {
  const { codigo } = useParams(), ir = useNavigate();
  return (
    <>
      <div className="noprint"><Encabezado titulo="Verificar un certificado" texto="Escribe el código que aparece al pie del certificado." />
        <form className="tools" onSubmit={(e) => { e.preventDefault(); const v = String(new FormData(e.currentTarget).get('codigo')).trim(); if (v) ir(`/verificar/${encodeURIComponent(v)}`); }}>
          <input name="codigo" aria-label="Código" placeholder="ITF-2026-XXXXXXXX" defaultValue={codigo} key={codigo} required className="claro" /><button className="btn">Verificar</button></form></div>
      {codigo && <Resultado codigo={codigo} />}
    </>
  );
}
function Resultado({ codigo }: { codigo: string }) {
  const q = usar<CertificadoDatos>(`/publico/certificados/${encodeURIComponent(codigo)}`);
  if (q.error) return <div className="card vacio"><h2>No pudimos verificarlo</h2><p className="mute">{q.error.message}</p></div>;
  return <Estado q={q}>{() => <div className="stackv"><div className="row sp wrap noprint"><p className="row"><span className="ft marcado"><Icono n="listo" /></span><b>Certificado válido emitido por ITF</b></p><button className="btn" onClick={() => print()}>Imprimir o guardar en PDF</button></div><CertificadoHoja k={q.data!} /></div>}</Estado>;
}

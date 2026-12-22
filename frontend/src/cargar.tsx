import { useState } from 'react';
import { api, usar, usarAccion, type CursoLista, type Enlace, type UsuarioLista } from './api.ts';
import { descargarCsv } from './csv.ts';
import { plural, sinTildes } from './formato.ts';
import { archivoATexto, leerLista, type PersonaLista } from './lista.ts';
import { BotonEnviarEnlaces, textoCola, usarCorreo } from './correos.tsx';
import { FormatoCsv, type Columna } from './formato-csv.tsx';
import { avisar, Buscar, Campo, copiar, Dialogo, Formulario, Icono, Segmentos } from './ui.tsx';

const COLUMNAS: Columna[] = [
  { t: 'Nombre', pide: 'Obligatorio', ej: ['Camila Torres', 'Mario López'] },
  { t: 'Correo', pide: 'Obligatorio', ej: ['camila@empresa.com', 'mario@correo.com'] },
  { t: 'Registro CVPCPA', pide: 'Opcional', ej: ['1234', ''] },
  { t: 'Teléfono', pide: 'Opcional', ej: ['7000-0000', ''] },
  { t: 'Empresa', pide: 'Opcional', ej: ['Empresa, S.A. de C.V.', ''] },
];
/** Pegar desde Excel o subir un archivo. El archivo se muestra como texto para poder corregirlo. */
export function CampoLista({ texto, cambiar, corta }: { texto: string; cambiar: (t: string) => void; corta?: boolean }) {
  return (
    <div className="stackv">
      <Campo t="Pega las celdas de Excel o sube el archivo">
        <textarea className="lista-texto" value={texto} onChange={(e) => cambiar(e.target.value)} placeholder={'Nombre\tCorreo\tRegistro CVPCPA'} wrap="off" />
      </Campo>
      <div className="row wrap">
        <label className="btn o elegir"><Icono n="subir" />Subir Excel o CSV<input type="file" accept=".xlsx,.csv,.txt" onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) try { cambiar(await archivoATexto(f)); } catch (x) { avisar((x as Error).message, 'error'); }
        }} /></label>
      </div>
      <FormatoCsv archivo="plantilla-participantes.csv" columnas={corta ? COLUMNAS.slice(0, 3) : COLUMNAS} reglas={[
        'La primera fila lleva los nombres de las columnas. El orden puede cambiar.',
        'Se separa con comas, punto y coma o tabuladores. Si un dato lleva coma, va entre comillas.',
        `Una fila por persona, sin correos repetidos, hasta ${corta ? 100 : 500} personas.`,
        'Guárdalo como «CSV UTF-8» para conservar las tildes, o sube el .xlsx directamente.',
      ]} />
    </div>
  );
}

/** Los enlaces dan acceso a la cuenta: solo se muestran una vez. */
export function DialogoEnlaces({ titulo, enlaces, cerrar }: { titulo: string; enlaces: Enlace[]; cerrar: () => void }) {
  return (
    <Dialogo titulo={titulo} cerrar={cerrar}>
      {enlaces.length ? <><p>{enlaces.length === 1 ? 'Una persona necesita' : `${enlaces.length} personas necesitan`} crear su contraseña. Cada enlace sirve una sola vez y vence en 7 días.</p>
        <p className="mute">No compartas la lista completa, porque cada enlace abre una cuenta. Al cerrar esta ventana no se vuelven a mostrar.</p></> : <p>Todos ya tenían cuenta, así que no hay enlaces por enviar.</p>}
      <div className="row fin wrap"><button className="btn g" onClick={cerrar}>Cerrar</button>
        {!!enlaces.length && <><button className="btn o" onClick={() => copiar(enlaces.map((e) => `${e.nombre}\t${e.correo}\t${e.enlace}`).join('\n'), 'Enlaces copiados')}><Icono n="copiar" />Copiar</button>
          <button className="btn o" onClick={() => descargarCsv('enlaces-de-acceso.csv', [['Nombre', 'Correo', 'Enlace de acceso'], ...enlaces.map((e) => [e.nombre, e.correo, e.enlace])])}><Icono n="bajar" />Descargar</button><BotonEnviarEnlaces enlaces={enlaces} listo={cerrar} /></>}</div>
    </Dialogo>
  );
}

type Fila = { nombre: string; correo: string; estado: 'nueva' | 'existente' | 'inscrita' | 'error'; detalle: string };
type Revision = { filas: Fila[]; cursos: { id: number; titulo: string; libres: number; nuevas: number }[] };
type Envio = { filas: Partial<PersonaLista>[]; cursoIds: number[]; nota: string; avisar?: boolean };
const ESTADO = { nueva: ['Cuenta nueva', 's'], existente: ['Con cuenta', 'morado'], inscrita: ['Ya inscrita', 'o'], error: ['Revisar', 'vino'] } as const;
const alternar = <T,>(l: T[], x: T) => (l.includes(x) ? l.filter((y) => y !== x) : [...l, x]);

/** Paso 1: a quiénes y a qué cursos. Paso 2: revisar. Paso 3: enlaces de las cuentas nuevas. */
export function InscribirPersonas({ curso, cerrar }: { curso?: { id: number; titulo: string }; cerrar: () => void }) {
  const [origen, setOrigen] = useState<'lista' | 'cuentas'>('lista'), [texto, setTexto] = useState(''), [elegidas, setElegidas] = useState<number[]>([]), [cursoIds, setCursos] = useState<number[]>(curso ? [curso.id] : []);
  const hayCorreo = usarCorreo(), [avisa, setAvisa] = useState(true);
  const [nota, setNota] = useState(''), [b, setB] = useState(''), [envio, setEnvio] = useState<Envio | null>(null), [enlaces, setEnlaces] = useState<Enlace[] | null>(null);
  const cuentas = (usar<UsuarioLista[]>('/usuarios').data ?? []).filter((u) => u.rol === 'participante' && u.activo), cursos = usar<CursoLista[]>('/cursos').data ?? [];
  const visibles = cuentas.filter((u) => sinTildes(u.nombre + u.correo).includes(sinTildes(b)));
  const filas = origen === 'lista' ? leerLista(texto) : cuentas.filter((u) => elegidas.includes(u.id)).map((u) => ({ nombre: u.nombre, correo: u.correo }));
  const revisar = usarAccion((x: Envio) => api<Revision>('/inscripciones/revisar', 'POST', x), (_, x) => setEnvio(x));
  const guardar = usarAccion((x: Envio) => api<{ inscritas: number; nuevas: number; correos: number; enlaces: Enlace[] }>('/inscripciones/guardar', 'POST', x), (r, x) => {
    if (x.avisar) cerrar(); else setEnlaces(r.enlaces);
    return `${x.cursoIds.length ? plural(r.inscritas, 'inscripción guardada', 'inscripciones guardadas') : plural(r.nuevas, 'cuenta creada', 'cuentas creadas')}${r.correos ? `. ${textoCola(r.correos)}` : ''}`;
  });
  if (enlaces) return <DialogoEnlaces titulo="Lista guardada" enlaces={enlaces} cerrar={cerrar} />;
  if (envio && revisar.data) {
    const r = revisar.data, buenas = envio.filas.filter((_, i) => r.filas[i].estado !== 'error'), malas = r.filas.length - buenas.length, lleno = r.cursos.some((c) => c.nuevas > c.libres);
    const pendientes = r.filas.map((f, i) => ({ ...f, i })).sort((x, y) => Number(y.estado === 'error') - Number(x.estado === 'error'));
    return (
      <Dialogo titulo="Revisar antes de guardar" cerrar={cerrar} ancho>
        <Formulario enviar={() => guardar.mutate({ ...envio, filas: buenas, avisar: hayCorreo && avisa })} accion={guardar} bloqueado={lleno || !buenas.length} boton={malas ? `Guardar las ${buenas.length} correctas` : 'Guardar'} cancelar="Volver" cerrar={() => { setEnvio(null); guardar.reset(); }}>
          <div className="kv">{(Object.keys(ESTADO) as Fila['estado'][]).map((k) => { const n = r.filas.filter((f) => f.estado === k).length; return !!n && <div className="par" key={k}><span>{ESTADO[k][0]}</span><b className="num">{n}</b></div>; })}</div>
          {!!r.cursos.length && <ul className="simple">{r.cursos.map((c) => <li key={c.id}><span>{c.titulo}</span><span className={c.nuevas > c.libres ? 'red' : 'mute'}>{plural(c.nuevas, 'inscripción nueva', 'inscripciones nuevas')}, {plural(c.libres, 'cupo libre', 'cupos libres')}</span></li>)}</ul>}
          {lleno && <p className="red" role="alert">No alcanzan los cupos. Amplía el cupo del curso o reduce la lista.</p>}
          <div className="caja-lista">{pendientes.map((f) => <div className="li" key={f.i}><span className="grow"><h3>{f.nombre || `Fila ${f.i + 1}, sin nombre`}</h3><span className="mute quiebra">{f.correo || 'Sin correo'}. {f.detalle}</span></span><span className={`badge ${ESTADO[f.estado][1]}`}>{ESTADO[f.estado][0]}</span></div>)}</div>
          {hayCorreo && <label className="row marca-opcion"><input type="checkbox" checked={avisa} onChange={(e) => setAvisa(e.target.checked)} />Avisar por correo a cada persona, con su enlace de acceso</label>}
        </Formulario>
      </Dialogo>
    );
  }
  return (
    <Dialogo titulo={curso ? 'Inscribir personas' : 'Cargar participantes'} cerrar={cerrar} ancho>
      <Formulario enviar={() => revisar.mutate({ filas, cursoIds, nota })} accion={revisar} espera="Revisando…" bloqueado={!filas.length} boton={filas.length ? `Revisar ${plural(filas.length, 'persona', 'personas')}` : 'Revisar'} cerrar={cerrar}>
        {curso && <p className="mute">{curso.titulo}</p>}
        <Segmentos etiqueta="Origen" valor={origen} cambiar={setOrigen} opciones={[['lista', 'Lista de Excel'], ['cuentas', 'Personas con cuenta']]} />
        {origen === 'lista' ? <CampoLista texto={texto} cambiar={setTexto} /> : <div className="stackv">
          <div className="row wrap"><Buscar valor={b} cambiar={setB} texto="Buscar por nombre o correo" />{!!visibles.length && <button type="button" className="btn o" onClick={() => { const v = visibles.map((u) => u.id), todas = v.every((x) => elegidas.includes(x)); setElegidas(todas ? elegidas.filter((x) => !v.includes(x)) : [...new Set([...elegidas, ...v])]); }}>{visibles.every((u) => elegidas.includes(u.id)) ? 'Quitar' : 'Elegir'} {visibles.length === 1 ? 'la mostrada' : `las ${visibles.length} mostradas`}</button>}</div>
          <div className="caja-lista">{visibles.map((u) => <label className="li opcion" key={u.id}><input type="checkbox" checked={elegidas.includes(u.id)} onChange={() => setElegidas(alternar(elegidas, u.id))} /><span className="grow"><h3>{u.nombre}</h3><span className="mute quiebra">{u.correo}</span></span></label>)}{!visibles.length && <p className="empty">Nadie coincide con la búsqueda.</p>}</div></div>}
        {!curso && <fieldset><legend>Cursos</legend><p className="mute">Puedes elegir varios. Si no eliges ninguno, solo se crean las cuentas.</p><div className="caja-lista">{cursos.map((c) => <label className="li opcion" key={c.id}><input type="checkbox" checked={cursoIds.includes(c.id)} onChange={() => setCursos(alternar(cursoIds, c.id))} /><span className="grow"><h3>{c.titulo}</h3></span><span className="mute num">{plural(Math.max(0, c.cupo - c.inscritos), 'cupo', 'cupos')}</span></label>)}</div></fieldset>}
        {!!cursoIds.length && <Campo t="Motivo de la inscripción directa" ayuda="Queda como respaldo, porque esta inscripción no pasa por un comprobante."><input value={nota} onChange={(e) => setNota(e.target.value)} required maxLength={200} placeholder="Convenio, cortesía o número de factura" /></Campo>}
      </Formulario>
    </Dialogo>
  );
}

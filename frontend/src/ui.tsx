import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { ErrorApi } from './api.ts';
import { PaginaError } from './error.tsx';

const P: Record<string, ReactNode> = {
  inicio: <path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z" />,
  libro: <path d="M12 7v14M3 18V4h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5v14h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z" />,
  bandeja: <path d="M22 12h-6l-2 3h-4l-2-3H2M5.5 5.1 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.5-6.9A2 2 0 0 0 16.8 4H7.2a2 2 0 0 0-1.7 1.1z" />,
  reloj: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  medalla: <><circle cx="12" cy="8" r="6" /><path d="M15.5 12.9 17 22l-5-3-5 3 1.5-9.1" /></>,
  usuarios: <><circle cx="9" cy="7" r="4" /><path d="M2 21v-2a4 4 0 0 1 4-4h6a4 4 0 0 1 4 4v2M16 3.1a4 4 0 0 1 0 7.8M22 21v-2a4 4 0 0 0-3-3.9" /></>,
  subir: <path d="M12 15V3M7 8l5-5 5 5M3 15v4a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-4" />,
  bajar: <path d="M12 3v12M7 10l5 5 5-5M3 15v4a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-4" />,
  mas: <path d="M12 5v14M5 12h14" />,
  buscar: <><circle cx="11" cy="11" r="7" /><path d="m21 21-4.3-4.3" /></>,
  salir: <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" />,
  derecha: <path d="m9 18 6-6-6-6" />,
  correo: <><rect x="2" y="4" width="20" height="16" rx="3" /><path d="m2.5 7 9.5 6 9.5-6" /></>,
  lapiz: <path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" />,
  alerta: <path d="M12 9v4M12 17h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" />,
  cerrar: <path d="M18 6 6 18M6 6l12 12" />,
  idea: <path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9zM19 16v4M21 18h-4" />,
  listo: <path d="M20 6 9 17l-5-5" />,
  copiar: <><rect x="9" y="9" width="12" height="12" rx="3" /><path d="M5 15a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2" /></>,
  archivo: <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M8 13h8M8 17h5" />,
  video: <><rect x="2" y="5" width="20" height="14" rx="3" /><path d="m10 9 5 3-5 3z" /></>,
};
export const Icono = ({ n }: { n: keyof typeof P & string }) => <svg className="i" viewBox="0 0 24 24" aria-hidden="true">{P[n]}</svg>;
export const Avatar = ({ nombre }: { nombre: string }) => <span className="av" aria-hidden="true">{nombre.split(' ').slice(0, 2).map((x) => x[0]).join('').toUpperCase()}</span>;
export const Barra = ({ v }: { v: number }) => <div className="prog"><i style={{ width: `${Math.min(100, v || 0)}%` }} /></div>;
export const Dia = ({ f, mes }: { f: string; mes: string }) => <span className="day num"><b>{Number(f.slice(8, 10))}</b><span className="mute">{mes}</span></span>;

const TONOS = ['morado', 'naranja', 'celeste', 'vino', 'oro'];
export const Categoria = ({ t }: { t: string }) => <span className={`badge ${TONOS[[...t].reduce((a, c) => a + c.charCodeAt(0), 0) % 5]}`}>{t}</span>;

export const Encabezado = ({ titulo, texto, children }: { titulo: string; texto?: ReactNode; children?: ReactNode }) => (
  <div className="head"><div><h1>{titulo}</h1>{texto && <p>{texto}</p>}</div>{children}</div>
);
export const Vacio = ({ titulo, texto }: { titulo: string; texto?: string }) => <div className="card vacio"><h2>{titulo}</h2>{texto && <p className="mute">{texto}</p>}</div>;
export const Campo = ({ t, children, ayuda }: { t: string; children: ReactNode; ayuda?: string }) => <label className="field"><span>{t}</span>{children}{ayuda && <small className="mute">{ayuda}</small>}</label>;
export function Estado({ q, children }: { q: { isPending: boolean; error: Error | null; refetch: () => unknown }; children: () => ReactNode }) {
  if (q.isPending) return <div className="esqueleto" role="status"><span className="solo-lector">Cargando…</span><i /><i /><i /></div>;
  if (q.error instanceof ErrorApi && [401, 403, 404].includes(q.error.estado)) return <PaginaError codigo={q.error.estado} />;
  if (q.error) return <div className="card vacio"><h2>No pudimos cargar esta página</h2><p className="mute">{q.error.message}</p><button className="btn" onClick={() => q.refetch()}>Intentar de nuevo</button></div>;
  return children();
}
export function Segmentos<T extends string | number>({ valor, cambiar, opciones, etiqueta }: { valor: T; cambiar: (v: T) => void; opciones: [T, string][]; etiqueta: string }) {
  return <div className="seg" role="group" aria-label={etiqueta}>{opciones.map(([v, t]) => <button key={v} type="button" aria-pressed={v === valor} onClick={() => cambiar(v)}>{t}</button>)}</div>;
}
export const Buscar = ({ valor, cambiar, texto }: { valor: string; cambiar: (v: string) => void; texto: string }) => (
  <label className="search"><Icono n="buscar" /><input type="search" placeholder={texto} aria-label={texto} value={valor} onChange={(e) => cambiar(e.target.value)} /></label>
);

export function Dialogo({ titulo, cerrar, children, ancho }: { ancho?: boolean; titulo: string; cerrar: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = ref.current!; if (!d.open) d.showModal(); return () => d.close(); }, []);
  return <dialog ref={ref} className={ancho ? 'ancho' : undefined} aria-label={titulo} onCancel={(e) => { e.preventDefault(); cerrar(); }}><div className="stackv"><h2>{titulo}</h2>{children}</div></dialog>;
}
type Accion = { isPending: boolean; error: Error | null };
export function Formulario({ enviar, accion, boton, cerrar, peligro, bloqueado, cancelar = 'Cancelar', espera = 'Guardando…', children }: { bloqueado?: boolean; cancelar?: string; espera?: string; enviar: (d: FormData) => void; accion: Accion; boton: string; cerrar?: () => void; peligro?: boolean; children?: ReactNode }) {
  return (
    <form className="stackv" onSubmit={(e: FormEvent<HTMLFormElement>) => { e.preventDefault(); enviar(new FormData(e.currentTarget)); }}>
      {children}
      {accion.error && <p className="red" role="alert">{accion.error.message}</p>}
      <div className="row fin">
        {cerrar && <button type="button" className="btn g" onClick={cerrar}>{cancelar}</button>}
        <button className={peligro ? 'btn d lleno' : 'btn'} disabled={accion.isPending || bloqueado}>{accion.isPending ? espera : boton}</button>
      </div>
    </form>
  );
}
export function Soltar({ nombre, acepta, texto }: { nombre: string; acepta: string; texto: string }) {
  const [archivo, setArchivo] = useState(''), [sobre, setSobre] = useState(false);
  return (
    <div className={`drop ${sobre ? 'on' : ''}`} onDragOver={() => setSobre(true)} onDragLeave={() => setSobre(false)} onDrop={() => setSobre(false)}>
      <Icono n="subir" /><b>{archivo || 'Arrastra un archivo o haz clic para elegirlo'}</b><span className="mute">{texto}</span>
      <input type="file" name={nombre} accept={acepta} aria-label="Archivo" required onChange={(e) => setArchivo(e.target.files?.[0]?.name ?? '')} />
    </div>
  );
}

export type TipoAviso = 'exito' | 'error' | 'aviso';
type Aviso = { id: number; t: string; tipo: TipoAviso; sale?: boolean };
const ICONO_AVISO = { exito: 'listo', error: 'alerta', aviso: 'reloj' } as const;
let agregar: (a: Aviso) => void = () => {}, numero = 0;
export const avisar = (t: string, tipo: TipoAviso = 'exito') => agregar({ id: ++numero, t, tipo });
/** Alertas flotantes. `popover` las mantiene por encima de los diálogos abiertos. */
export function Avisos() {
  const [l, setL] = useState<Aviso[]>([]), ref = useRef<HTMLDivElement>(null);
  useEffect(() => { agregar = (a) => setL((x) => [...x.filter((y) => y.t !== a.t), a].slice(-3)); }, []);
  const ultimo = l.at(-1)?.id;
  useEffect(() => {
    const d = ref.current!;
    if (d.matches(':popover-open')) d.hidePopover();
    if (ultimo) d.showPopover();
  }, [ultimo]);
  const salir = (id: number) => { setL((x) => x.map((a) => (a.id === id ? { ...a, sale: true } : a))); setTimeout(() => setL((x) => x.filter((a) => a.id !== id)), 180); };
  return <div id="avisos" popover="manual" ref={ref}>{l.map((a) => <Tarjeta key={a.id} a={a} salir={salir} />)}</div>;
}
function Tarjeta({ a, salir }: { a: Aviso; salir: (id: number) => void }) {
  const [quieto, setQuieto] = useState(false);
  useEffect(() => { if (quieto) return; const x = setTimeout(() => salir(a.id), a.tipo === 'error' ? 9000 : 5000); return () => clearTimeout(x); }, [quieto]);
  return (
    <div className={`toast ${a.tipo} ${a.sale ? 'sale' : ''}`} role={a.tipo === 'error' ? 'alert' : 'status'} onMouseEnter={() => setQuieto(true)} onMouseLeave={() => setQuieto(false)}>
      <span className="ico"><Icono n={ICONO_AVISO[a.tipo]} /></span><p>{a.t}</p><button type="button" onClick={() => salir(a.id)} aria-label="Cerrar aviso"><Icono n="cerrar" /></button>
    </div>
  );
}
export async function copiar(texto: string, listo: string) {
  try { await navigator.clipboard.writeText(texto); avisar(listo); } catch { avisar('No se pudo copiar. Selecciona el texto y cópialo a mano.', 'error'); }
}

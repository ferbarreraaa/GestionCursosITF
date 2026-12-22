import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { PaginaError } from './error.tsx';
import { api, Sesion, usar, usarYo, type Rol, type Solicitud } from './api.ts';
import { Avatar, avisar, Estado, Icono } from './ui.tsx';

export const ROL: Record<Rol, string> = { admin: 'Administrador', encargado: 'Encargado de material', expositor: 'Expositor', participante: 'Participante' };
const Subir = () => { const { pathname } = useLocation(); useEffect(() => { scrollTo(0, 0); }, [pathname]); return null; };

/** Cada página entra con una transición corta. */
const Pagina = () => <div className="pagina" key={useLocation().pathname}><Outlet /></div>;

export function MarcoPublico() {
  const yo = usarYo().data;
  return (
    <div className="publico">
      <Subir />
      <header className="tope">
        <Link to="/" className="marca"><img src="/marca/logo-corto.svg" alt="ITF, inicio" width="106" height="42" /></Link>
        <nav aria-label="Principal"><NavLink to="/" end>Cursos</NavLink><NavLink to="/verificar">Verificar certificado</NavLink></nav>
        <Link className="btn" to={yo ? '/panel' : '/entrar'}>{yo ? 'Ir a mi panel' : 'Iniciar sesión'}</Link>
      </header>
      <main><Pagina /></main>
      <footer className="pie"><img src="/marca/logo-horizontal-blanco.svg" alt="Instituto de Estudios Tributarios y Financieros" width="190" height="109" /></footer>
    </div>
  );
}

type Enlace = [ruta: string, titulo: string, icono: string, roles: Rol[]];
/** El menú va por grupos de tareas. Un grupo solo aparece si el rol tiene algo en él. */
const NAV: [grupo: string, enlaces: Enlace[]][] = [
  ['', [['/panel', 'Resumen', 'inicio', ['admin']]]],
  ['Formación', [
    ['/panel/cursos', 'Cursos', 'libro', ['admin', 'encargado', 'expositor', 'participante']],
    ['/panel/horas', 'Horas acreditables', 'reloj', ['admin', 'participante']],
    ['/panel/certificados', 'Certificados', 'medalla', ['admin']],
  ]],
  ['Personas', [
    ['/panel/inscripciones', 'Inscripciones', 'bandeja', ['admin']],
    ['/panel/usuarios', 'Usuarios', 'usuarios', ['admin']],
  ]],
  ['Comunicación', [['/panel/correos', 'Correos', 'correo', ['admin']]]],
];
const Pendientes = () => {
  const n = usar<Solicitud[]>('/solicitudes').data?.filter((s) => s.estado === 'por_validar').length;
  return n ? <b className="badge s num" aria-label={`${n} por validar`}>{n}</b> : null;
};
export function Panel() {
  const q = usarYo(), cliente = useQueryClient(), ir = useNavigate();
  const salir = async () => {
    try { await api('/auth/salir', 'POST'); } catch (e) { return avisar((e as Error).message, 'error'); }
    cliente.clear();
    ir('/entrar');
  };
  if (q.isPending || q.error) return <main className="suelto"><Estado q={q}>{() => null}</Estado></main>;
  const yo = q.data;
  if (!yo) return <main className="suelto"><PaginaError codigo={401} /></main>;
  const grupos = NAV.map(([g, l]) => [g, l.filter((n) => n[3].includes(yo.rol))] as const).filter(([, l]) => l.length);
  return (
    <div id="app">
      <Subir />
      <aside>
        <Link to="/panel" className="marca"><img src="/marca/logo-corto.svg" alt="ITF, inicio del panel" width="116" height="46" /></Link>
        <nav aria-label="Principal">{grupos.map(([g, l]) => <div className="grupo" key={g} role="group" aria-label={g || undefined}>{g && grupos.length > 1 && <span className="titulo-grupo">{g}</span>}{l.map(([a, t, i]) => <NavLink key={a} to={a} end={a === '/panel'}><Icono n={i} />{t}{a.endsWith('inscripciones') && <Pendientes />}</NavLink>)}</div>)}</nav>
        <div className="me"><Avatar nombre={yo.nombre} /><div className="grow"><h3 className="cut">{yo.nombre}</h3><span className="mute">{ROL[yo.rol]}</span></div><button className="btn sq" onClick={salir} aria-label="Cerrar sesión" title="Cerrar sesión"><Icono n="salir" /></button></div>
      </aside>
      <main><Sesion value={yo}><Pagina /></Sesion></main>
    </div>
  );
}

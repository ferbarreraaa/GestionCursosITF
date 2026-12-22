import type { ReactNode } from 'react';
import { Link, useLocation, useParams } from 'react-router';

const TEXTOS: Record<number, [string, string]> = {
  401: ['Inicia sesión para continuar', 'Todavía no has entrado o tu sesión terminó.'],
  403: ['No tienes acceso a esta página', 'Tu cuenta no tiene permiso para verla. Si lo necesitas, pídelo a un administrador de ITF.'],
  404: ['No encontramos esta página', 'El enlace puede estar incompleto o lo que buscas ya no existe.'],
};
/** Página única para 401, 403 y 404. El cero es el isotipo de ITF. */
export function PaginaError({ codigo, children }: { codigo: number; children?: ReactNode }) {
  const c = TEXTOS[codigo] ? codigo : 404, [titulo, texto] = TEXTOS[c], [a, , b] = String(c), { pathname, search } = useLocation();
  const volver = pathname.startsWith('/panel') ? `?volver=${encodeURIComponent(pathname + search)}` : '';
  return (
    <section className="falla">
      <p className="codigo" role="img" aria-label={`Error ${c}`}><span>{a}</span><img src="/marca/isotipo.svg" alt="" /><span>{b}</span></p>
      <h1>{titulo}</h1>
      <p className="mute">{texto}</p>
      <div className="row wrap">{children ?? <>{c === 401 && <Link className="btn" to={`/entrar${volver}`}>Iniciar sesión</Link>}{c !== 401 && pathname.startsWith('/panel') && <Link className="btn" to="/panel">Volver a mi panel</Link>}<Link className={c === 401 || pathname.startsWith('/panel') ? 'btn g' : 'btn'} to="/">Ver los cursos</Link></>}</div>
    </section>
  );
}
export const ErrorDeRuta = () => <PaginaError codigo={Number(useParams().codigo ?? 404)} />;

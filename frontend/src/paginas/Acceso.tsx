import { useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router';
import { api, usarAccion, usarYo } from '../api.ts';
import { Campo, Formulario } from '../ui.tsx';

const Marco = ({ children }: { children: ReactNode }) => (
  <div className="entrada">
    <img className="foto" src="/marca/evento.webp" alt="" />
    <main><Link to="/"><img src="/marca/logo-horizontal.svg" alt="ITF, Instituto de Estudios Tributarios y Financieros" width="210" height="120" /></Link>{children}</main>
  </div>
);
export function Entrar() {
  const yo = usarYo().data, cliente = useQueryClient(), v = useSearchParams()[0].get('volver') ?? '', destino = /^\/panel(?:[/?]|$)/.test(v) ? v : '/panel';
  const entrar = usarAccion((d: FormData) => api('/auth/entrar', 'POST', Object.fromEntries(d)), () => cliente.removeQueries({ predicate: (q) => q.queryKey[0] !== '/auth/yo' }));
  if (yo) return <Navigate to={destino} replace />;
  return (
    <Marco>
      <h1>Iniciar sesión</h1>
      <Formulario enviar={entrar.mutate} accion={entrar} boton="Entrar">
        <Campo t="Correo"><input name="correo" type="email" autoComplete="username" required /></Campo>
        <Campo t="Contraseña"><input name="clave" type="password" autoComplete="current-password" required /></Campo>
      </Formulario>
      <p className="mute">¿Olvidaste tu contraseña? Pide un enlace nuevo a ITF.</p>
    </Marco>
  );
}
export function Acceso() {
  const [token] = useState(() => location.hash.slice(1)), ir = useNavigate();
  const crear = usarAccion((d: FormData) => {
    if (d.get('clave') !== d.get('otra')) return Promise.reject(new Error('Las contraseñas no coinciden.'));
    return api('/auth/acceso', 'POST', { token, clave: d.get('clave') });
  }, () => { ir('/panel', { replace: true }); return 'Contraseña guardada'; });
  return (
    <Marco>
      <h1>Crea tu contraseña</h1>
      {token ? (
        <Formulario enviar={crear.mutate} accion={crear} boton="Guardar y entrar">
          <Campo t="Contraseña nueva" ayuda="Al menos 10 caracteres"><input name="clave" type="password" autoComplete="new-password" minLength={10} required /></Campo>
          <Campo t="Repite la contraseña"><input name="otra" type="password" autoComplete="new-password" required /></Campo>
        </Formulario>
      ) : <p>El enlace está incompleto. Ábrelo de nuevo desde el mensaje que recibiste.</p>}
    </Marco>
  );
}

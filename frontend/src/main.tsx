import '@fontsource-variable/geist';
import '@fontsource-variable/league-spartan';
import '@fontsource/libre-baskerville/400.css';
import '@fontsource/libre-baskerville/700.css';
import './estilos.css';
import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StrictMode, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
import { ErrorApi, usarSesion, type Rol } from './api.ts';
import { ErrorDeRuta, PaginaError } from './error.tsx';
import { MarcoPublico, Panel } from './marcos.tsx';
import { Acceso, Entrar } from './paginas/Acceso.tsx';
import { Certificados } from './paginas/Certificados.tsx';
import { Correos } from './paginas/Correos.tsx';
import { Curso } from './paginas/Curso.tsx';
import { Cursos } from './paginas/Cursos.tsx';
import { Horas } from './paginas/Horas.tsx';
import { Inscripciones } from './paginas/Inscripciones.tsx';
import { Catalogo, CursoPublico, Verificar } from './paginas/Publico.tsx';
import { Resumen } from './paginas/Resumen.tsx';
import { Usuarios } from './paginas/Usuarios.tsx';
import { Avisos } from './ui.tsx';

// Si la sesión venció, el panel muestra la página 401 en lugar de un error en cada pantalla.
const revisar = (e: Error) => { if (e instanceof ErrorApi && e.estado === 401) cliente.setQueryData(['/auth/yo'], null); };
const cliente: QueryClient = new QueryClient({ queryCache: new QueryCache({ onError: revisar }), mutationCache: new MutationCache({ onError: revisar }), defaultOptions: { queries: { staleTime: 15_000, retry: (n, e) => n < 2 && !(e instanceof ErrorApi && e.estado >= 400 && e.estado < 500) } } });
const Solo = ({ roles, children }: { roles: Rol[]; children: ReactNode }) => (roles.includes(usarSesion().rol) ? children : <PaginaError codigo={403} />);
const Portada = () => (usarSesion().rol === 'admin' ? <Resumen /> : <Navigate to="/panel/cursos" replace />);

createRoot(document.getElementById('raiz')!).render(
  <StrictMode>
    <QueryClientProvider client={cliente}>
      <BrowserRouter>
        <Routes>
          <Route element={<MarcoPublico />}>
            <Route index element={<Catalogo />} />
            <Route path="curso/:id" element={<CursoPublico />} />
            <Route path="error/:codigo" element={<ErrorDeRuta />} />
            <Route path="*" element={<ErrorDeRuta />} />
            <Route path="verificar/:codigo?" element={<Verificar />} />
          </Route>
          <Route path="entrar" element={<Entrar />} />
          <Route path="acceso" element={<Acceso />} />
          <Route path="panel" element={<Panel />}>
            <Route index element={<Portada />} />
            <Route path="inscripciones" element={<Solo roles={['admin']}><Inscripciones /></Solo>} />
            <Route path="cursos" element={<Cursos />} />
            <Route path="cursos/:id" element={<Curso />} />
            <Route path="horas" element={<Solo roles={['admin', 'participante']}><Horas /></Solo>} />
            <Route path="certificados" element={<Solo roles={['admin']}><Certificados /></Solo>} />
            <Route path="usuarios" element={<Solo roles={['admin']}><Usuarios /></Solo>} />
            <Route path="correos" element={<Solo roles={['admin']}><Correos /></Solo>} />
            <Route path="*" element={<PaginaError codigo={404} />} />
          </Route>
        </Routes>
      </BrowserRouter>
      <Avisos />
    </QueryClientProvider>
  </StrictMode>,
);

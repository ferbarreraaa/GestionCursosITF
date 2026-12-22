import { createContext, useContext } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { avisar } from './ui.tsx';

export type Rol = 'admin' | 'encargado' | 'expositor' | 'participante';
export type Yo = { id: number; nombre: string; correo: string; rol: Rol };
export type Ajustes = { correo: 'smtp' | 'prueba' | 'inactivo'; ia: boolean };
export type PlantillaCorreo = { clave: string; nombre: string; uso: string; asunto: string; cuerpo: string; variables: string[]; modificada: boolean };
export type CorreoEnviado = { id: number; plantilla: string; para: string; nombre: string; estado: 'pendiente' | 'enviando' | 'enviado' | 'fallido'; asunto: string; error: string; creado_en: string; enviado_en: string | null; curso: string | null };
export type Correos = { modo: Ajustes['correo']; plantillas: PlantillaCorreo[]; historial: CorreoEnviado[] };
export type SesionPublica = { tema: string; fecha: string; inicio: string; fin: string };
export type CursoPublico = { id: number; titulo: string; descripcion: string; categoria: string; precio: number; expositor: string; libres: number; horas: number; sesiones: SesionPublica[]; banco?: { nombre: string; cuenta: string; titular: string } };
export type CursoLista = { id: number; titulo: string; categoria: string; publicado: boolean; cupo: number; expositor: string; inscritos: number; horas: number; acreditadas: number; sesiones: (SesionPublica & { id: number; registrada: boolean })[] };
export type Material = { id: number; titulo: string; archivo: string; bytes: number; subido_por: string };
export type Sesion = SesionPublica & { id: number; grabacion: string | null; registrada: boolean; impartida: boolean; duracion: number; materiales: Material[] };
export type Participante = { id: number; nombre: string; correo: string; pendiente?: boolean; nota?: string; empresa?: string; horas: number; certificado: string | null; asistencia: { sesionId: number; minutos: number; corregida: boolean; horas: number }[] };
export type Curso = { id: number; titulo: string; descripcion: string; expositor_id: number; categoria: string; publicado: boolean; expositor: string; precio: number; cupo: number; asistencia_minima: number; acreditacion: string; inscritos: number; horas: number; sesiones: Sesion[]; participantes: Participante[] };
export type TipoDte = '01' | '03' | '11';
export type Receptor = { tipo: TipoDte } & Record<string, string>;
export type Solicitud = { id: number; curso_id: number; curso: string; precio: number; cupo: number; inscritos: number; tipo: 'persona' | 'empresa'; estado: 'informacion' | 'por_validar' | 'confirmada' | 'rechazada'; contacto: string; correo: string; telefono: string; monto: number; referencia: string; comprobante: string | null; motivo_rechazo: string; dte_tipo: TipoDte | null; dte_receptor: Receptor; dte_codigo: string; dte_emitido_en: string | null; creado_en: string; participantes: { nombre: string; correo: string; registro: string }[] };
export type FilaHoras = { usuarioId: number; nombre: string; correo: string; registro: string; cursoId: number; curso: string; empresa: string; horas: number; minutos: number; duracion: number };
export type ReporteHoras = { anios: number[]; desde: string; hasta: string; cursos: { id: number; titulo: string; categoria: string; expositor: string; desde: string; hasta: string; sesiones: number; registradas: number; horas: number; inscritos: number }[]; filas: FilaHoras[] };
export type Enlace = { nombre: string; correo: string; enlace: string };
export type Horas = { anios: number[]; anio: number | null; filas: FilaHoras[]; certificados: { curso_id: number; codigo: string }[] };
export type UsuarioLista = Yo & { activo: boolean; pendiente: boolean; cursos: number };
export type CertificadoDatos = { codigo: string; nombre: string; curso: string; expositor: string; horas: number; desde: string; hasta: string; emitido_en: string };

export class ErrorApi extends Error {
  estado: number;
  constructor(estado: number, mensaje: string) { super(mensaje); this.estado = estado; }
}
export async function api<T = unknown>(ruta: string, metodo = 'GET', cuerpo?: unknown): Promise<T> {
  const fd = cuerpo instanceof FormData;
  let r: Response;
  try {
    r = await fetch(`/api${ruta}`, { method: metodo, headers: cuerpo && !fd ? { 'Content-Type': 'application/json' } : undefined, body: fd ? cuerpo : cuerpo ? JSON.stringify(cuerpo) : undefined });
  } catch {
    throw new ErrorApi(0, 'No hay conexión con el servidor. Revisa tu internet e inténtalo de nuevo.');
  }
  const datos = await r.json().catch(() => null);
  if (!r.ok) throw new ErrorApi(r.status, datos?.error ?? 'Algo falló. Inténtalo de nuevo.');
  return datos as T;
}
export const usar = <T,>(ruta: string, activa = true) => useQuery({ queryKey: [ruta], queryFn: () => api<T>(ruta), enabled: activa });
export const usarYo = () => usar<Yo | null>('/auth/yo');
/** Quien está dentro del panel. Lo entrega el marco, así ninguna página se dibuja sin sesión. */
export const Sesion = createContext<Yo | null>(null);
export const usarSesion = () => useContext(Sesion)!;

/** Ejecuta un cambio, avisa el resultado y vuelve a pedir los datos en pantalla. */
export function usarAccion<V = void, R = unknown>(fn: (v: V) => Promise<R>, alTerminar?: (r: R, v: V) => string | void) {
  const cliente = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: async (r, v) => {
      const m = alTerminar?.(r, v);
      if (m) avisar(m);
      await cliente.invalidateQueries();
    },
    // Los formularios ya muestran su error; el aviso es para los botones sueltos.
    onError: (e) => setTimeout(() => { if (!document.querySelector('form [role=alert]')) avisar(e.message, 'error'); }, 50),
  });
}

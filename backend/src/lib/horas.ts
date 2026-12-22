export type Regla = { asistencia_minima: number; acreditacion: string };

export const minutosEntre = (a: string, b: string) => {
  const m = (x: string) => Number(x.slice(0, 2)) * 60 + Number(x.slice(3, 5));
  return m(b) - m(a);
};
/**
 * Horas que acredita una persona en una sesión.
 * Bajo el mínimo no acredita nada. Desde el mínimo: la sesión completa,
 * o solo el tiempo conectado en bloques de 15 minutos.
 */
export function horasAcreditadas(regla: Regla, duracion: number, minutos: number) {
  if (minutos * 100 < duracion * regla.asistencia_minima) return 0;
  return regla.acreditacion === 'completa' ? duracion / 60 : Math.floor(Math.min(minutos, duracion) / 15) / 4;
}

/** Empresa que inscribió a la persona, en SQL. Usa los alias i (inscripciones) y s (solicitudes). */
export const EMPRESA = `coalesce(nullif(i.empresa, ''), case when s.tipo = 'empresa' then s.dte_receptor->>'nombre' end, '')`;

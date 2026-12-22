// Convierte una lista de temas y un horario en sesiones con fecha.
export type Temario = { temas: string; fecha: string; dias: number[]; inicio: string; fin: string; cambios: Record<number, string> };
export type SesionNueva = { tema: string; fecha: string; inicio: string; fin: string };

/** Un tema por línea. Quita viñetas y numeración que vengan de Word o Excel. */
export const leerTemas = (t: string) => t.split('\n').map((l) => l.replace(/^\s*(?:\d{1,2}[.)-]|[-•*·])\s+/, '').replace(/\s+/g, ' ').trim()).filter(Boolean);

/** Reparte los temas en los días elegidos desde la fecha inicial. Sin días elegidos, va uno por semana. */
export function armarSesiones(t: Temario): SesionNueva[] {
  const temas = leerTemas(t.temas), d = new Date(`${t.fecha}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return [];
  const dias = t.dias.length ? t.dias : [d.getUTCDay()];
  return temas.map((tema, i) => {
    while (!dias.includes(d.getUTCDay())) d.setUTCDate(d.getUTCDate() + 1);
    const fecha = d.toISOString().slice(0, 10);
    d.setUTCDate(d.getUTCDate() + 1);
    return { tema, fecha: t.cambios[i] || fecha, inicio: t.inicio, fin: t.fin };
  });
}
/** Descripción sencilla a partir de los temas, sin IA. */
export function redactar(temas: string[]) {
  const l = temas.map((t) => t.replace(/[.\s]+$/, '')).map((t) => (/^\p{Lu}\p{Ll}/u.test(t) ? t[0].toLowerCase() + t.slice(1) : t));
  const lista = l.length > 5 ? [...l.slice(0, 4), 'otros temas'] : l;
  return `En este curso verás ${new Intl.ListFormat('es').format(lista)}.`;
}

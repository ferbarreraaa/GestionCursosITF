// Lee el reporte de asistencia de Google Meet exportado como CSV.
export type Conexion = { nombre: string; correo: string; minutos: number };

export const normalizar = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim().replace(/\s+/g, ' ');

export function leerCSV(t: string) {
  t = t.replace(/^\ufeff/, '');
  const cabeza = t.split('\n')[0];
  const sep = ['\t', ';', ','].sort((a, b) => cabeza.split(b).length - cabeza.split(a).length)[0];
  const filas: string[][] = [];
  let fila: string[] = [], celda = '', comillas = false;
  for (let i = 0; i < t.length; i++) {
    const x = t[i];
    if (comillas) {
      if (x !== '"') celda += x;
      else if (t[i + 1] === '"') { celda += '"'; i++; } else comillas = false;
    } else if (x === '"') comillas = true;
    else if (x === sep) { fila.push(celda); celda = ''; }
    else if (x === '\n') { fila.push(celda); filas.push(fila); fila = []; celda = ''; }
    else if (x !== '\r') celda += x;
  }
  if (celda || fila.length) { fila.push(celda); filas.push(fila); }
  return filas.filter((f) => f.some((x) => x.trim()));
}

/** Acepta "1 h 52 min", "1 hr", "95", "1:52:00" o "45 s". Devuelve null si no lo entiende. */
export function leerDuracion(v: string): number | null {
  const x = normalizar(v);
  const reloj = x.match(/^(\d+):(\d{2})(?::(\d{2}))?$/);
  if (reloj) return Number(reloj[1]) * 60 + Number(reloj[2]);
  const h = x.match(/([\d.]+)\s*h/), m = x.match(/([\d.]+)\s*m/);
  if (h || m) return Math.round((h ? Number(h[1]) * 60 : 0) + (m ? Number(m[1]) : 0));
  if (/^[\d.]+\s*s/.test(x)) return 0;
  return /^\d+(\.\d+)?$/.test(x) ? Math.round(Number(x)) : null;
}

/** Suma las reconexiones de una misma persona. Lanza un mensaje legible si el formato no sirve. */
export function leerReporteMeet(texto: string): Conexion[] {
  const [cabeza = [], ...filas] = leerCSV(texto);
  const col = (re: RegExp) => cabeza.findIndex((c) => re.test(normalizar(c)));
  const iN = col(/^(first name|nombre|name|participant)/), iA = col(/^(last name|surname|apellido)/);
  const iC = col(/mail|correo/), iD = col(/^dura/);
  if (iD < 0 || (iN < 0 && iC < 0)) throw new Error('No reconocimos las columnas. El reporte debe tener nombre o correo, y duración.');
  const por = new Map<string, Conexion>();
  for (const f of filas) {
    const nombre = [f[iN], f[iA]].filter(Boolean).join(' ').trim(), correo = normalizar(f[iC] ?? '');
    if (!nombre && !correo) continue;
    const minutos = leerDuracion(f[iD] ?? '');
    if (minutos === null) throw new Error(`No entendimos la duración «${f[iD] ?? ''}» de ${nombre || correo}.`);
    const clave = correo || normalizar(nombre), previa = por.get(clave);
    if (previa) previa.minutos += minutos;
    else por.set(clave, { nombre: nombre || correo, correo, minutos });
  }
  if (!por.size) throw new Error('El reporte no tiene participantes.');
  return [...por.values()];
}

// Convierte una lista pegada o un archivo de Excel en personas. Todo ocurre en el navegador.
import { sinTildes } from './formato.ts';

export type PersonaLista = { nombre: string; correo: string; registro: string; telefono: string; empresa: string };

function separar(t: string) {
  const linea = t.trimStart().split('\n')[0], sep = ['\t', ';', ','].sort((a, b) => linea.split(b).length - linea.split(a).length)[0];
  const filas: string[][] = [];
  let fila: string[] = [], celda = '', comillas = false;
  for (let i = 0; i < t.length; i++) {
    const x = t[i];
    if (comillas) {
      if (x !== '"') celda += x;
      else if (t[i + 1] === '"') { celda += '"'; i++; } else comillas = false;
    } else if (x === '"' && !celda) comillas = true;
    else if (x === sep) { fila.push(celda); celda = ''; }
    else if (x === '\n') { fila.push(celda); filas.push(fila); fila = []; celda = ''; }
    else if (x !== '\r') celda += x;
  }
  fila.push(celda);
  filas.push(fila);
  return filas.map((f) => f.map((c) => c.trim().replace(/\s+/g, ' '))).filter((f) => f.some(Boolean));
}

/** Con encabezados acepta las columnas en cualquier orden. Sin ellos, ubica el correo y toma el nombre y el registro de los lados. */
export function leerLista(texto: string): PersonaLista[] {
  const [cabeza, ...resto] = separar(texto.replace(/^\ufeff/, ''));
  if (!cabeza) return [];
  const col = (re: RegExp) => cabeza.findIndex((c) => re.test(sinTildes(c)));
  const iC = col(/correo|mail/);
  if (iC >= 0 && !cabeza.some((c) => c.includes('@'))) {
    const iN = col(/nombre|participante/), iA = col(/apellido/), iR = col(/registro|cvpcpa|inscripcion/), iT = col(/tel|cel/), iE = col(/empresa|compan|organiza/);
    return resto.map((f) => ({ nombre: [f[iN], f[iA]].filter(Boolean).join(' '), correo: f[iC] ?? '', registro: f[iR] ?? '', telefono: f[iT] ?? '', empresa: f[iE] ?? '' }));
  }
  return [cabeza, ...resto].map((f) => {
    const i = f.findIndex((x) => x.includes('@')), base = { telefono: '', empresa: '' };
    if (i < 0) return { ...base, nombre: f[0], correo: '', registro: '' };
    return { ...base, nombre: f.slice(0, i).filter(Boolean).join(' ') || (f[i + 1] ?? ''), correo: f[i], registro: (i ? f[i + 1] : f[i + 2]) ?? '' };
  });
}

/** Lee la primera hoja de un .xlsx. */
async function leerExcel(datos: Uint8Array) {
  const { unzipSync, strFromU8 } = await import('fflate');
  const partes = unzipSync(datos, { filter: (f) => /^xl\/(workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|worksheets\/[^/]+\.xml)$/.test(f.name) && f.originalSize < 30e6 });
  const xml = (n: string) => (partes[n] ? new DOMParser().parseFromString(strFromU8(partes[n]), 'application/xml') : null);
  const todos = (n: ParentNode | null | undefined, e: string) => [...((n as Element | null)?.getElementsByTagName(e) ?? [])];
  const textoDe = (n: Element) => todos(n, 't').filter((t) => t.parentElement?.tagName !== 'rPh').map((t) => t.textContent).join('');
  const rid = todos(xml('xl/workbook.xml'), 'sheet')[0]?.getAttribute('r:id');
  const destino = todos(xml('xl/_rels/workbook.xml.rels'), 'Relationship').find((r) => r.getAttribute('Id') === rid)?.getAttribute('Target');
  const hoja = destino ? xml(destino.startsWith('/') ? destino.slice(1) : `xl/${destino}`) : null;
  if (!hoja) throw new Error();
  const comunes = todos(xml('xl/sharedStrings.xml'), 'si').map(textoDe);
  return todos(hoja, 'row').map((r) => {
    const fila: string[] = [];
    todos(r, 'c').forEach((c, i) => {
      const letras = c.getAttribute('r')?.replace(/\d+/g, ''), n = letras ? [...letras].reduce((a, l) => a * 26 + l.charCodeAt(0) - 64, 0) - 1 : i;
      if (n > 50) return;
      const v = todos(c, 'v')[0]?.textContent ?? '', tipo = c.getAttribute('t');
      fila[n] = tipo === 's' ? (comunes[Number(v)] ?? '') : tipo === 'inlineStr' ? textoDe(c) : v;
    });
    return Array.from(fila, (x) => (x ?? '').replace(/\s+/g, ' ').trim());
  });
}
/** Devuelve el archivo como texto separado por tabuladores, para mostrarlo y poder corregirlo. */
export async function archivoATexto(f: File) {
  if (f.size > 5e6) throw new Error('El archivo pasa de 5 MB. Copia y pega solo las columnas que necesitas.');
  const datos = new Uint8Array(await f.arrayBuffer());
  if (datos[0] === 0x50 && datos[1] === 0x4b) {
    try { return (await leerExcel(datos)).filter((x) => x.some(Boolean)).map((x) => x.join('\t')).join('\n'); } catch { throw new Error('No pudimos leer el Excel. Copia las celdas y pégalas aquí.'); }
  }
  if (/\.xls$/i.test(f.name)) throw new Error('Guarda el archivo como .xlsx, o copia las celdas y pégalas aquí.');
  // Excel en español suele guardar los CSV en Windows-1252, no en UTF-8.
  try { return new TextDecoder('utf-8', { fatal: true }).decode(datos); } catch { return new TextDecoder('windows-1252').decode(datos); }
}

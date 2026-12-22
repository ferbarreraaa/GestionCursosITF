import { descargarCsv } from './csv.ts';
import { copiar, Icono } from './ui.tsx';

export type Columna = { t: string; pide: 'Obligatorio' | 'Opcional' | 'Nombre o correo'; ej: [string, string] };
const celda = (x: string) => (/[",\n]/.test(x) ? `"${x.replaceAll('"', '""')}"` : x);

/** Muestra el formato exacto del archivo: columnas, qué es obligatorio y cómo se ve por dentro. */
export function FormatoCsv({ columnas, reglas, archivo }: { columnas: Columna[]; reglas: string[]; archivo: string }) {
  const filas = [columnas.map((c) => c.t), columnas.map((c) => c.ej[0]), columnas.map((c) => c.ej[1])], csv = filas.map((f) => f.map(celda).join(',')).join('\n');
  return (
    <section className="formato" aria-label="Formato del archivo">
      <div className="row sp wrap"><h3>Formato del archivo</h3><div className="row wrap"><button type="button" className="btn o xs" onClick={() => copiar(csv, 'Ejemplo copiado')}><Icono n="copiar" />Copiar ejemplo</button><button type="button" className="btn o xs" onClick={() => descargarCsv(archivo, [filas[0]])}><Icono n="bajar" />Plantilla vacía</button></div></div>
      <div className="scroll" tabIndex={0}><table><thead><tr>{columnas.map((c) => <th key={c.t}>{c.t}<small className={c.pide === 'Opcional' ? 'mute' : 'pide'}>{c.pide}</small></th>)}</tr></thead><tbody>{filas.slice(1).map((f, i) => <tr key={i}>{f.map((x, j) => <td key={j}>{x || <span className="mute">vacío</span>}</td>)}</tr>)}</tbody></table></div>
      <details><summary>Ver el CSV como texto</summary><pre tabIndex={0}>{csv}</pre></details>
      <ul className="reglas-csv">{reglas.map((r) => <li key={r}>{r}</li>)}</ul>
    </section>
  );
}

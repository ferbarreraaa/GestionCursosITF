export type Celda = string | number | null;
/** El apóstrofo evita que Excel ejecute como fórmula un texto escrito por otra persona. */
const celda = (v: Celda) => {
  const t = typeof v === 'number' ? String(Number(v.toFixed(2))) : (v ?? '');
  return `"${(typeof v === 'string' && /^[=+\-@\t\r]/.test(t) ? `'${t}` : t).replaceAll('"', '""')}"`;
};
export function descargarCsv(nombre: string, filas: Celda[][]) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['\ufeff', filas.map((f) => f.map(celda).join(',')).join('\r\n')], { type: 'text/csv' }));
  a.download = nombre;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

import type { TipoDte } from './api.ts';

const MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const zona = 'America/El_Salvador';
export const fecha = (s: string) => { const [a, m, d] = s.slice(0, 10).split('-'); return `${Number(d)} ${MES[Number(m) - 1]} ${a}`; };
export const fechaDe = (marca: string) => fecha(new Date(marca).toLocaleDateString('en-CA', { timeZone: zona }));
export const mes = (s: string) => MES[Number(s.slice(5, 7)) - 1];
export const hoy = () => new Date().toLocaleDateString('en-CA', { timeZone: zona });
export const enDias = (n: number) => new Date(Date.now() + n * 86400_000).toLocaleDateString('en-CA', { timeZone: zona });
export const usd = (n: number) => `$${n.toFixed(2)}`;
export const hrs = (n: number) => `${Number(n.toFixed(2))} h`;
export const periodo = (a: string, b: string) => (a === b ? fecha(a) : `${fecha(a)} al ${fecha(b)}`);
export const tamano = (b: number) => (b < 1e6 ? `${Math.max(1, Math.round(b / 1e3))} KB` : `${(b / 1e6).toFixed(1)} MB`);
export const sinTildes = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;
export const DTE: Record<TipoDte, string> = { '01': 'Factura', '03': 'Comprobante de crédito fiscal', '11': 'Factura de exportación' };

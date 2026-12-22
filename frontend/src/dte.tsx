import { useState } from 'react';
import type { Receptor, TipoDte } from './api.ts';
import { DTE } from './formato.ts';
import { Campo } from './ui.tsx';

const AYUDA: Record<TipoDte, string> = { '01': 'Para consumidor final.', '03': 'Para contribuyentes con NRC que deducen el IVA.', '11': 'Para clientes fuera de El Salvador.' };
export const leerReceptor = (d: FormData) => Object.fromEntries([...d].filter(([k]) => k.startsWith('dte.')).map(([k, v]) => [k.slice(4), String(v)]));

/** Datos fiscales de quien recibe el documento. Cambian según el tipo de DTE. */
export function CamposDte({ inicial, sugerido = '01' }: { inicial?: Receptor; sugerido?: TipoDte }) {
  const [tipo, setTipo] = useState<TipoDte>(inicial?.tipo ?? sugerido);
  const c = (n: string, t: string, extra: object = {}) => <Campo t={t}><input name={`dte.${n}`} defaultValue={inicial?.[n] ?? ''} required maxLength={200} {...extra} /></Campo>;
  return (
    <>
      <Campo t="Documento que necesitas" ayuda={AYUDA[tipo]}><select name="dte.tipo" value={tipo} onChange={(e) => setTipo(e.target.value as TipoDte)}>{Object.entries(DTE).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></Campo>
      {c('nombre', tipo === '03' ? 'Razón social' : 'Nombre para el documento')}
      {tipo === '01' && c('dui', 'DUI (opcional)', { required: false, inputMode: 'numeric', placeholder: '00000000-0' })}
      {tipo === '03' && <><div className="pair">{c('nit', 'NIT', { placeholder: '0000-000000-000-0' })}{c('nrc', 'NRC', { placeholder: '000000-0' })}</div>{c('giro', 'Actividad económica')}</>}
      {tipo === '11' && <div className="pair">{c('documento', 'Pasaporte o documento')}{c('pais', 'País')}</div>}
      {tipo !== '01' && c('direccion', 'Dirección')}
      {c('correo', 'Correo para recibir el documento', { type: 'email' })}
    </>
  );
}

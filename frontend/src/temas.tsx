import { useState } from 'react';
import { armarSesiones, type Temario } from './temario.ts';
import { enDias } from './formato.ts';
import { Campo } from './ui.tsx';

export const usarTemario = (dias: number) => useState<Temario>({ temas: '', fecha: enDias(dias), dias: [], inicio: '18:00', fin: '20:00', cambios: {} });
const DIAS: [number, string, string][] = [[1, 'L', 'Lunes'], [2, 'M', 'Martes'], [3, 'X', 'Miércoles'], [4, 'J', 'Jueves'], [5, 'V', 'Viernes'], [6, 'S', 'Sábado'], [0, 'D', 'Domingo']];

/** Se escriben los temas y el horario, y se ven al momento las sesiones que resultan. */
export function CamposTemario({ v, cambiar }: { v: Temario; cambiar: (v: Temario) => void }) {
  const poner = (x: Partial<Temario>) => cambiar({ ...v, cambios: {}, ...x }), sesiones = armarSesiones(v);
  return (
    <>
      <Campo t="Temas, uno por línea" ayuda="Cada tema será una sesión. Puedes pegarlos desde Word o Excel."><textarea required value={v.temas} onChange={(e) => cambiar({ ...v, temas: e.target.value })} placeholder={'Hechos generadores\nDeclaración mensual\nCaso práctico'} /></Campo>
      <div className="trio"><Campo t="Primera fecha"><input type="date" required value={v.fecha} onChange={(e) => poner({ fecha: e.target.value })} /></Campo>
        <Campo t="Inicio"><input type="time" required value={v.inicio} onChange={(e) => cambiar({ ...v, inicio: e.target.value })} /></Campo><Campo t="Fin"><input type="time" required value={v.fin} onChange={(e) => cambiar({ ...v, fin: e.target.value })} /></Campo></div>
      <div className="field"><span id="dias">Días de clase</span><div className="dias" role="group" aria-labelledby="dias">{DIAS.map(([n, l, t]) => <button key={n} type="button" aria-label={t} title={t} aria-pressed={v.dias.includes(n)} onClick={() => poner({ dias: v.dias.includes(n) ? v.dias.filter((x) => x !== n) : [...v.dias, n] })}>{l}</button>)}</div><small className="mute">Si no eliges ninguno, habrá una sesión por semana.</small></div>
      {!!sesiones.length && <div className="field"><span>{sesiones.length === 1 ? 'Se creará 1 sesión' : `Se crearán ${sesiones.length} sesiones`}</span><div className="caja-lista">{sesiones.map((s, i) => <div className="li" key={i}><span className="mute num">{i + 1}</span><span className="grow quiebra">{s.tema}</span><input className="corta" type="date" aria-label={`Fecha de la sesión ${i + 1}`} required value={s.fecha} onChange={(e) => cambiar({ ...v, cambios: { ...v.cambios, [i]: e.target.value } })} /></div>)}</div></div>}
    </>
  );
}

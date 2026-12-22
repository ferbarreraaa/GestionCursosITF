import { useState } from 'react';
import { api, usar, usarAccion, usarYo, type Ajustes, type Curso, type Enlace } from './api.ts';
import { fecha, hoy, plural } from './formato.ts';
import { Campo, Dialogo, Formulario, Icono, Segmentos } from './ui.tsx';

/** Si el envío está apagado, los botones de correo no se muestran. */
export const usarCorreo = () => { const m = usar<Ajustes>('/ajustes', usarYo().data?.rol === 'admin').data?.correo; return !!m && m !== 'inactivo'; };
export const textoCola = (n: number) => `${plural(n, 'correo', 'correos')} en camino`;

export function BotonEnviarEnlaces({ enlaces, listo }: { enlaces: Pick<Enlace, 'correo'>[]; listo: () => void }) {
  const hay = usarCorreo(), enviar = usarAccion(() => api<{ enviados: number }>('/correos/acceso', 'POST', { correos: enlaces.map((e) => e.correo) }), (r) => { listo(); return textoCola(r.enviados); });
  return hay && <button className="btn" disabled={enviar.isPending} onClick={() => enviar.mutate()}><Icono n="correo" />{enviar.isPending ? 'Enviando…' : 'Enviar por correo'}</button>;
}

type Tipo = 'aviso' | 'recordatorio' | 'certificado';
export function EnviarAlCurso({ c, cerrar }: { c: Curso; cerrar: () => void }) {
  const [t, setT] = useState<Tipo>('aviso'), proximas = c.sesiones.filter((s) => s.fecha >= hoy()), con = c.participantes.filter((p) => p.certificado).length;
  const n = t === 'certificado' ? con : c.inscritos;
  const enviar = usarAccion((d: FormData) => api<{ enviados: number }>(`/correos/curso/${c.id}`, 'POST', { plantilla: t, ...(t === 'recordatorio' ? { sesionId: Number(d.get('sesion')) } : t === 'aviso' ? { asunto: d.get('asunto'), mensaje: d.get('mensaje') } : {}) }), (r) => { cerrar(); return textoCola(r.enviados); });
  const opciones: [Tipo, string][] = [['aviso', 'Aviso'], ...(proximas.length ? [['recordatorio', 'Recordatorio'] as [Tipo, string]] : []), ...(con ? [['certificado', 'Certificados'] as [Tipo, string]] : [])];
  return (
    <Dialogo titulo="Enviar correo al curso" cerrar={cerrar}>
      <Formulario enviar={enviar.mutate} accion={enviar} espera="Enviando…" boton={`Enviar a ${plural(n, 'persona', 'personas')}`} cerrar={cerrar}>
        {opciones.length > 1 && <Segmentos etiqueta="Tipo de correo" valor={t} cambiar={setT} opciones={opciones} />}
        {t === 'aviso' && <><Campo t="Asunto"><input name="asunto" required maxLength={160} /></Campo><Campo t="Mensaje"><textarea name="mensaje" required maxLength={4000} rows={6} /></Campo></>}
        {t === 'recordatorio' && <Campo t="Sesión"><select name="sesion">{proximas.map((s) => <option key={s.id} value={s.id}>{fecha(s.fecha)}, {s.inicio}: {s.tema}</option>)}</select></Campo>}
        {t === 'certificado' && <p>Cada persona recibe el enlace a su certificado y el código para comprobarlo.</p>}
        <p className="mute">El diseño se cambia en Correos.</p>
      </Formulario>
    </Dialogo>
  );
}

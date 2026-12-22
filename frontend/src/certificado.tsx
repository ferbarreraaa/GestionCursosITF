import type { CertificadoDatos } from './api.ts';
import { hrs, periodo } from './formato.ts';

export const CertificadoHoja = ({ k }: { k: Omit<CertificadoDatos, 'emitido_en'> }) => (
  <article className="cert">
    <img className="arco" src="/marca/isotipo.svg" alt="" />
    <img className="logo" src="/marca/logo-horizontal.svg" alt="ITF, Instituto de Estudios Tributarios y Financieros" />
    <div><p>Certifica que</p><strong>{k.nombre}</strong><p>participó en el curso</p><h2>{k.curso}</h2><p>con {hrs(k.horas)} acreditables, {periodo(k.desde, k.hasta)}.</p></div>
    <div className="row sp fin2"><span><b>{k.expositor}</b><br />Expositor</span><span><b className="num">{k.codigo}</b><br />Código de verificación</span></div>
  </article>
);

// Datos de ejemplo para desarrollo. Las fechas se calculan alrededor de hoy.
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { bd, transaccion } from '../backend/src/lib/bd.ts';
import { cifrarClave } from '../backend/src/lib/clave.ts';
import { config } from '../backend/src/lib/config.ts';

if (config.produccion) throw new Error('La semilla es solo para desarrollo.');
const clave = process.env.SEMILLA_CLAVE;
if (!clave) throw new Error('Define SEMILLA_CLAVE en .env.');
if ((await bd.query('select 1 from usuarios limit 1')).rowCount) {
  console.log('Ya hay datos: no se cambió nada.');
  process.exit(0);
}
const hash = await cifrarClave(clave);
const equipo = [['Lucía Herrera', 'admin'], ['Karla Menjívar', 'encargado'], ['Valeria Rojas', 'expositor'], ['Martín Quispe', 'expositor'], ['Diego Salas', 'expositor']];
const gente = ['Camila Torres', 'Andrés Vega', 'Paula Medina', 'Jorge Castillo', 'Sofía Paredes', 'Renato Flores', 'Daniela Cruz', 'Hugo Campos', 'Mariana León', 'Iván Ríos', 'Elena Navarro', 'Tomás Aguilar'];
const correoDe = (n: string) => n.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replaceAll(' ', '.') + '@ejemplo.com';
const dia = (n: number) => new Date(Date.now() - 6 * 3600_000 + n * 86400_000).toISOString().slice(0, 10);

// PDF mínimo de una página, para que el comprobante de ejemplo se pueda abrir.
const texto = 'BT /F1 18 Tf 40 90 Td (Comprobante de ejemplo) Tj ET';
const pdf = `%PDF-1.4
1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj
2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj
3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 180]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj
4 0 obj<</Length ${texto.length}>>stream
${texto}
endstream endobj
5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj
trailer<</Root 1 0 R>>
%%EOF`;
await mkdir(config.archivos, { recursive: true });

await transaccion(async (t) => {
  const uid: Record<string, number> = {};
  for (const [n, rol] of [...equipo, ...gente.map((g) => [g, 'participante'])]) {
    uid[n] = (await t.query('insert into usuarios (nombre, correo, rol, clave_hash) values ($1, $2, $3, $4) returning id', [n, correoDe(n), rol, hash])).rows[0].id;
  }
  // [título, categoría, expositor, precio, cupo, publicado, [tema, día, inicio, fin][]]
  const cursos: [string, string, string, number, number, boolean, [string, number, string, string][]][] = [
    ['NIIF para PYMES: actualización', 'Contabilidad', 'Valeria Rojas', 75, 20, true, [['Cambios principales', -14, '18:00', '20:00'], ['Ingresos y arrendamientos', -12, '18:00', '20:00'], ['Instrumentos financieros', -7, '18:00', '20:00'], ['Casos prácticos', -5, '18:00', '20:00']]],
    ['Normas Internacionales de Auditoría', 'Auditoría', 'Martín Quispe', 110, 18, true, [['Planeación y riesgos', -6, '18:00', '21:00'], ['Evidencia de auditoría', -4, '18:00', '21:00'], ['Muestreo', 8, '18:00', '21:00']]],
    ['Cierre fiscal y declaración de renta', 'Impuestos', 'Valeria Rojas', 75, 25, true, [['Conciliación fiscal', 20, '18:00', '20:00'], ['Gastos deducibles', 22, '18:00', '20:00'], ['Declaración paso a paso', 27, '18:00', '20:00']]],
    ['Prevención de lavado de dinero', 'Cumplimiento', 'Diego Salas', 50, 30, true, [['Marco legal y señales de alerta', 33, '08:00', '12:00']]],
    ['Excel para auditoría', 'Herramientas', 'Diego Salas', 60, 20, false, [['Pruebas analíticas', 47, '08:00', '12:00']]],
  ];
  const cid: number[] = [], sid: number[][] = [];
  for (const [titulo, cat, exp, precio, cupo, pub, ses] of cursos) {
    const c = (await t.query('insert into cursos (titulo, categoria, expositor_id, precio, cupo, publicado) values ($1, $2, $3, $4, $5, $6) returning id', [titulo, cat, uid[exp], precio, cupo, pub])).rows[0].id;
    cid.push(c);
    const l: number[] = [];
    for (const [tema, d, a, b] of ses) l.push((await t.query('insert into sesiones (curso_id, tema, fecha, hora_inicio, hora_fin) values ($1, $2, $3, $4, $5) returning id', [c, tema, dia(d), a, b])).rows[0].id);
    sid.push(l);
  }
  const solicitud = async (c: number, estado: string, nombres: string[], empresa?: string, dte = '01', codigo = '') => {
    const contacto = nombres[0], correo = correoDe(contacto), precio = cursos[c][3];
    const archivo = estado === 'informacion' ? null : (await t.query(`insert into archivos (nombre, mime, bytes) values ('comprobante-ejemplo.pdf', 'application/pdf', $1) returning id`, [pdf.length])).rows[0].id;
    if (archivo) await writeFile(join(config.archivos, archivo), pdf);
    const receptor = dte === '03'
      ? { tipo: '03', nombre: empresa, correo, nit: '06140000000000', nrc: '000000', giro: 'Servicios de contabilidad', direccion: 'San Salvador' }
      : { tipo: '01', nombre: contacto, correo, dui: '' };
    const s = (await t.query(`insert into solicitudes (curso_id, tipo, estado, contacto, correo, telefono, monto, referencia, comprobante_id, dte_tipo, dte_receptor, dte_codigo, dte_emitido_en)
      values ($1, $2, $3, $4, $5, '7000-0000', $6, 'TR-EJEMPLO', $7, $8, $9, $10::text, case when $10::text = '' then null else current_date end) returning id`,
      [cid[c], empresa ? 'empresa' : 'persona', estado, contacto, correo, estado === 'informacion' ? 0 : precio * nombres.length, archivo, archivo && dte, archivo ? receptor : {}, codigo])).rows[0].id;
    if (estado === 'informacion') return;
    for (const n of nombres) await t.query('insert into solicitud_participantes values ($1, $2, $3)', [s, correoDe(n), n]);
    if (estado === 'confirmada') for (const n of nombres) await t.query('insert into inscripciones values ($1, $2, $3)', [cid[c], uid[n], s]);
  };
  await solicitud(0, 'confirmada', gente.slice(0, 5), 'Auditores del Valle, S.A. de C.V.', '03', 'EJEMPLO-0001');
  for (const g of gente.slice(5, 10)) await solicitud(0, 'confirmada', [g]);
  await solicitud(1, 'confirmada', ['Camila Torres']);
  await solicitud(1, 'confirmada', gente.slice(4, 9), 'Consultores Unidos, S.A. de C.V.', '03');
  await solicitud(2, 'por_validar', ['Gabriela Solís']);
  await solicitud(3, 'por_validar', ['Ernesto Pineda', 'Mónica Barrera', 'Luis Zelaya'], 'Grupo Contable Pineda, S.A. de C.V.', '03');
  await solicitud(3, 'informacion', ['Rosa Delgado']);

  const asistir = async (c: number, k: number) => {
    const { rows } = await t.query('select usuario_id from inscripciones where curso_id = $1', [cid[c]]);
    const [, , a, b] = cursos[c][6][k], total = (Number(b.slice(0, 2)) - Number(a.slice(0, 2))) * 60;
    for (const { usuario_id: u } of rows) await t.query('insert into asistencias values ($1, $2, $3)', [sid[c][k], u, Math.round(total * [1, 0.95, 0.45, 0.9, 0.98, 0.88, 0][(u * 3 + k * 2) % 7])]);
    await t.query('update sesiones set asistencia_en = now() where id = $1', [sid[c][k]]);
  };
  for (const k of [0, 1, 2, 3]) await asistir(0, k);
  await asistir(1, 0);
});
console.log('Datos de ejemplo creados. Cuentas: lucia.herrera@ejemplo.com (admin), karla.menjivar, valeria.rojas y camila.torres. Contraseña: SEMILLA_CLAVE de tu .env');
await bd.end();

// Prueba la API completa contra una base temporal. Necesita `npm run db:up`.
import assert from 'node:assert/strict';
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer as crearHttp, get, type IncomingMessage } from 'node:http';
import { createServer as crearTcp } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { strToU8, zipSync } from 'fflate';
import pg from 'pg';

pg.types.setTypeParser(20, Number);

const raiz = fileURLToPath(new URL('../..', import.meta.url));
const servidorBd = process.env.PRUEBA_BD ?? 'postgres://itf:itf_local@localhost:5433';
const nombre = `itf_prueba_${process.pid}`, puerto = 3900 + (process.pid % 90), base = `http://localhost:${puerto}`;
const carpeta = mkdtempSync(join(tmpdir(), 'itf-'));
const puertoSmtp = puerto + 100, puertoIa = puerto + 200;
const env = { ...process.env, NODE_ENV: 'development', API_PORT: String(puerto), APP_URL: base, DATABASE_URL: `${servidorBd}/${nombre}`, SESSION_SECRET: 'prueba', ARCHIVOS_DIR: carpeta, SEMILLA_CLAVE: 'clave-de-prueba',
  SMTP_URL: `smtp://localhost:${puertoSmtp}`, CORREO_DE: 'ITF <cursos@ejemplo.com>', IA_ACTIVA: 'si', ANTHROPIC_API_KEY: 'prueba', ANTHROPIC_BASE_URL: `http://localhost:${puertoIa}` };
let proceso: ChildProcess, bd: pg.Client;
const admin = async (sql: string) => { const c = new pg.Client(`${servidorBd}/postgres`); await c.connect(); await c.query(sql); await c.end(); };

// Servidor de correo mínimo: guarda lo que recibe y rechaza a rebota@.
const buzon: { para: string; texto: string }[] = [];
const smtp = crearTcp((s) => {
  let para = '', datos: string | null = null, resto = '';
  s.on('error', () => {});
  s.write('220 prueba\r\n');
  s.on('data', (b) => {
    resto += b.toString('utf8');
    for (let i; (i = resto.indexOf('\r\n')) >= 0;) {
      const l = resto.slice(0, i);
      resto = resto.slice(i + 2);
      if (datos !== null) {
        if (l !== '.') { datos += `${l}\n`; continue; }
        buzon.push({ para, texto: datos }); datos = null; s.write('250 ok\r\n');
      } else if (/^RCPT/i.test(l)) { para = l.match(/<(.*)>/)![1]; s.write(para.startsWith('rebota') ? '550 no existe\r\n' : '250 ok\r\n'); }
      else if (/^DATA/i.test(l)) { datos = ''; s.write('354 adelante\r\n'); }
      else s.write('250 ok\r\n');
    }
  });
});
// Imita la respuesta de la API de Claude.
let pedidoIa: any;
const ia = crearHttp((req, res) => {
  let t = '';
  req.on('data', (b) => { t += b; }).on('end', () => {
    pedidoIa = JSON.parse(t);
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ id: 'msg_1', type: 'message', role: 'assistant', model: pedidoIa.model, stop_reason: 'end_turn', stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 },
      content: [{ type: 'text', text: JSON.stringify({ descripcion: 'Aprende a declarar.', temas: ['Bases', ' Práctica  guiada ', 'De más'] }) }] }));
  });
});
const esperar = async (listo: () => unknown) => { for (let i = 0; i < 100; i++) { if (await listo()) return; await new Promise((r) => setTimeout(r, 50)); } throw new Error('No llegó a tiempo.'); };
/** El cuerpo en texto plano de un correo. Quita la codificación quoted-printable. */
const legible = (t: string) => Buffer.from(t.replace(/=\n/g, '').replace(/=([0-9A-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16))), 'latin1').toString('utf8');

before(async () => {
  await Promise.all([new Promise<void>((r) => smtp.listen(puertoSmtp, r)), new Promise<void>((r) => ia.listen(puertoIa, r))]);
  await admin(`create database ${nombre}`);
  for (const f of ['db/migrar.ts', 'db/semilla.ts']) execFileSync(process.execPath, [f], { cwd: raiz, env });
  proceso = spawn(process.execPath, ['backend/src/servidor.ts'], { cwd: raiz, env, stdio: 'inherit' });
  for (let i = 0; ; i++) {
    try { if ((await fetch(`${base}/api/salud`)).ok) break; } catch { /* todavía arranca */ }
    if (i > 80) throw new Error('El servidor no arrancó.');
    await new Promise((r) => setTimeout(r, 100));
  }
  bd = new pg.Client(env.DATABASE_URL);
  await bd.connect();
});
after(async () => {
  await bd?.end();
  proceso?.kill();
  await new Promise((r) => (proceso?.exitCode === null ? proceso.once('exit', r) : r(0)));
  await admin(`drop database if exists ${nombre} with (force)`);
  smtp.close();
  ia.close();
  rmSync(carpeta, { recursive: true, force: true });
});

type Resp = { estado: number; datos: any; crudo: Response };
function cliente() {
  let cookie = '';
  return async (metodo: string, ruta: string, cuerpo?: unknown, cab: Record<string, string> = { origin: base }): Promise<Resp> => {
    const fd = cuerpo instanceof FormData;
    const r = await fetch(`${base}/api${ruta}`, { method: metodo, headers: { ...cab, cookie, ...(cuerpo && !fd ? { 'content-type': 'application/json' } : {}) }, body: fd ? cuerpo : cuerpo ? JSON.stringify(cuerpo) : undefined });
    const c = r.headers.get('set-cookie');
    if (c) cookie = c.split(';')[0];
    const tipo = r.headers.get('content-type') ?? '';
    return { estado: r.status, datos: tipo.includes('json') ? await r.json() : await r.text(), crudo: r };
  };
}
async function entrar(persona: string) {
  const c = cliente(), r = await c('POST', '/auth/entrar', { correo: `${persona}@ejemplo.com`, clave: 'clave-de-prueba' });
  assert.equal(r.estado, 200);
  return c;
}
const idCurso = async (t: string) => (await bd.query('select id from cursos where titulo like $1', [`${t}%`])).rows[0].id;
const idUsuario = async (c: string) => (await bd.query('select id from usuarios where correo = $1', [`${c}@ejemplo.com`])).rows[0].id;
const PDF = new Blob(['%PDF-1.4 prueba']);
const inscribir = (curso: number, datos: object, archivo: Blob | null = PDF, nom = 'pago.pdf') => {
  const f = new FormData();
  f.set('datos', JSON.stringify(datos));
  if (archivo) f.set('comprobante', archivo, nom);
  return cliente()('POST', `/publico/cursos/${curso}/solicitudes`, f);
};
const empresa = (participantes: object[], dte: object = {}) => ({
  estado: 'por_validar', tipo: 'empresa', contacto: 'Compras', correo: 'compras@empresa.com', telefono: '70000000', participantes,
  dte: { tipo: '03', nombre: 'Empresa, S.A. de C.V.', correo: 'dte@empresa.com', nit: '0614-000000-000-0', nrc: '12345-6', giro: 'Comercio', direccion: 'San Salvador', ...dte },
});

test('sesión: cookie segura, clave incorrecta y origen ajeno', async () => {
  const c = cliente();
  assert.equal((await c('POST', '/auth/entrar', { correo: 'lucia.herrera@ejemplo.com', clave: 'mala' })).estado, 401);
  assert.equal((await c('POST', '/auth/entrar', { correo: 'lucia.herrera@ejemplo.com', clave: 'clave-de-prueba' }, { origin: 'https://otro.com' })).estado, 403);
  assert.equal((await c('POST', '/auth/entrar', { correo: 'lucia.herrera@ejemplo.com', clave: 'clave-de-prueba' }, {})).estado, 403);
  const r = await c('POST', '/auth/entrar', { correo: 'LUCIA.herrera@ejemplo.com ', clave: 'clave-de-prueba' });
  assert.match(r.crudo.headers.get('set-cookie')!, /HttpOnly; SameSite=Lax/);
  assert.equal((await c('GET', '/auth/yo')).datos.rol, 'admin');
  await c('POST', '/auth/salir');
  assert.equal((await c('GET', '/auth/yo')).datos, null);
});

test('permisos por rol', async () => {
  const [anonimo, participante, expositor, encargado] = [cliente(), await entrar('camila.torres'), await entrar('valeria.rojas'), await entrar('karla.menjivar')];
  const ajeno = await idCurso('Normas'), propio = await idCurso('NIIF'), sinInscribir = await idCurso('Cierre');
  assert.equal((await anonimo('GET', '/cursos')).estado, 401);
  for (const c of [participante, expositor, encargado]) for (const r of ['/solicitudes', '/usuarios']) assert.equal((await c('GET', r)).estado, 403);
  assert.equal((await expositor('GET', `/cursos/${ajeno}`)).estado, 404);
  assert.equal((await participante('GET', `/cursos/${sinInscribir}`)).estado, 404);
  assert.equal((await expositor('GET', '/horas')).estado, 403);
  const v = (await participante('GET', `/cursos/${propio}`)).datos;
  assert.deepEqual(v.participantes.map((p: any) => p.correo), ['camila.torres@ejemplo.com']);
  assert.equal((await encargado('GET', `/cursos/${propio}`)).datos.participantes.length, 0);
  assert.equal((await participante('GET', '/horas')).datos.filas.every((f: any) => f.correo === 'camila.torres@ejemplo.com'), true);
  assert.equal((await participante('PUT', `/sesiones/${v.sesiones[0].id}/grabacion`, { url: null })).estado, 403);
});

test('una empresa inscribe a un grupo con crédito fiscal', async () => {
  const curso = await idCurso('Cierre'), a = await entrar('lucia.herrera');
  const grupo = [{ nombre: 'Uno Prueba', correo: 'uno@empresa.com' }, { nombre: 'Dos Prueba', correo: 'DOS@empresa.com' }];
  assert.match((await inscribir(curso, empresa(grupo, { nrc: '' }))).datos.error, /NRC/);
  assert.match((await inscribir(curso, empresa([grupo[0], grupo[0]]))).datos.error, /correo distinto/);
  assert.match((await inscribir(curso, empresa(grupo), null)).datos.error, /comprobante/);
  assert.match((await inscribir(curso, empresa(grupo), new Blob(['<script>']))).datos.error, /no corresponde/);
  assert.equal((await inscribir(await idCurso('Excel'), empresa(grupo))).estado, 404, 'un borrador no recibe solicitudes');
  assert.equal((await inscribir(curso, empresa(grupo))).estado, 201);
  const s = (await a('GET', '/solicitudes')).datos.find((x: any) => x.correo === 'compras@empresa.com');
  assert.equal(s.monto, 150);
  assert.equal(s.dte_receptor.nit, '06140000000000');
  const archivo = await a('GET', `/solicitudes/${s.id}/comprobante`);
  assert.equal(archivo.datos, '%PDF-1.4 prueba');
  assert.match(archivo.crudo.headers.get('content-disposition')!, /attachment/);
  assert.equal((await a('PUT', `/solicitudes/${s.id}/dte`, { receptor: s.dte_receptor, codigo: 'X-1' })).estado, 409);
  const dos = await Promise.all([1, 2].map(() => a('POST', `/solicitudes/${s.id}/confirmar`)));
  assert.deepEqual(dos.map((r) => r.estado).sort(), [200, 409], 'solo se confirma una vez');
  assert.equal((await a('PUT', `/solicitudes/${s.id}/dte`, { receptor: s.dte_receptor, codigo: 'x-1' })).estado, 200);
  assert.equal((await bd.query('select dte_codigo from solicitudes where id = $1', [s.id])).rows[0].dte_codigo, 'X-1');
});

test('si una persona del grupo falla, no se inscribe a nadie', async () => {
  const curso = await idCurso('NIIF');
  // El curso ya terminó: se agrega una sesión futura para que acepte solicitudes.
  const a = await entrar('lucia.herrera');
  await a('POST', `/cursos/${curso}/sesiones`, { sesiones: [{ tema: 'Extra', fecha: '2099-01-01', inicio: '08:00', fin: '09:00' }] });
  assert.equal((await inscribir(curso, empresa([{ nombre: 'Nueva', correo: 'nueva@empresa.com' }, { nombre: 'Camila', correo: 'camila.torres@ejemplo.com' }]))).estado, 201);
  const s = (await a('GET', '/solicitudes')).datos.find((x: any) => x.participantes.some((p: any) => p.correo === 'nueva@empresa.com'));
  assert.match((await a('POST', `/solicitudes/${s.id}/confirmar`)).datos.error, /ya está inscrito/);
  assert.equal((await bd.query(`select 1 from usuarios where correo = 'nueva@empresa.com'`)).rowCount, 0);
  assert.equal((await a('POST', `/solicitudes/${s.id}/rechazar`, { motivo: '' })).estado, 400);
  assert.equal((await a('POST', `/solicitudes/${s.id}/rechazar`, { motivo: 'Repetida' })).estado, 200);
  await bd.query(`delete from sesiones where tema = 'Extra'`);
});

test('asistencia de Meet, horas y certificados', async () => {
  const a = await entrar('lucia.herrera'), curso = await idCurso('Normas');
  const v = (await a('GET', `/cursos/${curso}`)).datos, s = v.sesiones[1];
  const reporte = 'Nombre,Apellido,Correo,Duración\nMartín,Quispe,martin.quispe@ejemplo.com,3 h\nCamila,Torres,camila.torres@ejemplo.com,1 h\nCamila,Torres,camila.torres@ejemplo.com,1 h 30 min\nsofia,paredes,,170 min\niPhone,,,160 min';
  const r = (await a('POST', `/sesiones/${s.id}/asistencia/revisar`, { reporte })).datos;
  assert.deepEqual(r.conexiones.map((c: any) => [c.nombre, c.minutos, !!c.usuarioId]), [['Camila Torres', 150, true], ['sofia paredes', 170, true], ['iPhone', 160, false]]);
  assert.equal((await a('PUT', `/sesiones/${s.id}/asistencia`, { registros: r.conexiones.filter((c: any) => c.usuarioId).map(({ usuarioId, minutos }: any) => ({ usuarioId, minutos })) })).estado, 200);
  const camila = (await a('GET', `/cursos/${curso}`)).datos.participantes.find((p: any) => p.nombre === 'Camila Torres');
  assert.equal(camila.asistencia[1].horas, 3);
  await a('PUT', `/sesiones/${s.id}/asistencia/${camila.id}`, { minutos: 10 });
  assert.equal((await a('GET', `/cursos/${curso}`)).datos.participantes.find((p: any) => p.id === camila.id).asistencia[1].horas, 0);
  assert.equal((await a('PUT', `/sesiones/${s.id}/asistencia/${camila.id}`, { minutos: 999 })).estado, 400);
  assert.equal((await a('POST', `/sesiones/${v.sesiones[2].id}/asistencia/revisar`, { reporte })).estado, 409, 'sesión futura');
  assert.equal((await a('POST', `/cursos/${curso}/certificados`)).estado, 409);
  const niif = await idCurso('NIIF');
  assert.ok((await a('POST', `/cursos/${niif}/certificados`)).datos.emitidos > 0);
  assert.equal((await a('POST', `/cursos/${niif}/certificados`)).datos.emitidos, 0, 'no se duplican');
  const { codigo, horas } = (await bd.query('select codigo, horas from certificados limit 1')).rows[0];
  const pub = await cliente()('GET', `/publico/certificados/${codigo.toLowerCase()}`);
  assert.equal(pub.datos.horas, Number(horas));
  assert.equal('usuario_id' in pub.datos, false);
});

test('material: se sube, se descarga según el rol y se borra', async () => {
  const e = await entrar('karla.menjivar'), curso = await idCurso('NIIF'), s = (await e('GET', `/cursos/${curso}`)).datos.sesiones[0].id;
  const f = new FormData();
  f.set('titulo', 'Guía'); f.set('archivo', PDF, 'guía ñ.pdf');
  assert.equal((await e('POST', `/sesiones/${s}/materiales`, f)).estado, 201);
  const m = (await e('GET', `/cursos/${curso}`)).datos.sesiones[0].materiales[0];
  assert.equal(m.archivo, 'guía ñ.pdf');
  assert.equal((await (await entrar('camila.torres'))('GET', `/materiales/${m.id}/archivo`)).estado, 200);
  assert.equal((await (await entrar('tomas.aguilar'))('GET', `/materiales/${m.id}/archivo`)).estado, 404);
  assert.match((await e('PUT', `/sesiones/${s}/grabacion`, { url: 'javascript:alert(1)' })).datos.error, /https/);
  assert.equal((await e('DELETE', `/materiales/${m.id}`)).estado, 200);
});

test('usuarios: enlace de un solo uso y suspensión inmediata', async () => {
  const a = await entrar('lucia.herrera');
  const token = (await a('POST', '/usuarios', { nombre: 'Nuevo', correo: 'nuevo@itf.com', rol: 'encargado' })).datos.enlace.split('#')[1];
  const n = cliente();
  assert.equal((await n('POST', '/auth/acceso', { token, clave: 'corta' })).estado, 400);
  assert.equal((await n('POST', '/auth/acceso', { token, clave: 'una clave larga' })).estado, 200);
  assert.equal((await cliente()('POST', '/auth/acceso', { token, clave: 'otra clave larga' })).estado, 400);
  assert.equal((await n('GET', '/cursos')).estado, 200);
  const uid = await idUsuario('camila.torres'), c = await entrar('camila.torres');
  assert.equal((await a('PATCH', `/usuarios/${uid}`, { rol: 'admin' })).estado, 409);
  assert.equal((await a('PATCH', `/usuarios/${uid}`, { activo: false })).estado, 200);
  assert.equal((await c('GET', '/cursos')).estado, 401);
});

test('archivos: se revisa el contenido, no solo la extensión', async () => {
  const e = await entrar('karla.menjivar'), s = (await e('GET', `/cursos/${await idCurso('NIIF')}`)).datos.sesiones[0].id;
  const zip = (...n: string[]) => new Blob([zipSync(Object.fromEntries(n.map((x) => [x, strToU8('x')]))) as BlobPart]);
  const subir = (b: Blob, nom: string) => { const f = new FormData(); f.set('titulo', 'Prueba'); f.set('archivo', b, nom); return e('POST', `/sesiones/${s}/materiales`, f); };
  assert.equal((await subir(zip('[Content_Types].xml', 'xl/workbook.xml'), 'bien.xlsx')).estado, 201);
  assert.match((await subir(zip('virus.exe'), 'falso.xlsx')).datos.error, /no corresponde/);
  assert.match((await subir(zip('[Content_Types].xml', 'xl/workbook.xml'), 'cambiado.docx')).datos.error, /no corresponde/);
  assert.match((await subir(zip('[Content_Types].xml', 'xl/workbook.xml', 'xl/vbaProject.bin'), 'macro.xlsx')).datos.error, /macros/);
  assert.match((await subir(new Blob(['PK\x03\x04 cortado']), 'roto.pptx')).datos.error, /dañado/);
  assert.match((await subir(PDF, 'pagina.html')).datos.error, /Formato/);
  const curso = await idCurso('Cierre'), uno = [{ nombre: 'Pdf Prueba', correo: 'pdf@empresa.com' }];
  assert.match((await inscribir(curso, empresa(uno), new Blob(['%PDF-1.4 /S /Java#53cript']))).datos.error, /contenido activo/);
});

test('carga masiva: revisa, guarda todo o nada y entrega enlaces', async () => {
  const a = await entrar('lucia.herrera'), c1 = await idCurso('Excel'), c2 = await idCurso('Prevención');
  const filas = [{ nombre: 'Masiva Uno', correo: 'M1@lista.com', empresa: 'Lista, S.A.', registro: '123' }, { nombre: 'Otro Nombre', correo: 'paula.medina@ejemplo.com' }];
  const d = { filas, cursoIds: [c1, c2], nota: 'Convenio' };
  const malas = (await a('POST', '/inscripciones/revisar', { ...d, filas: [...filas, filas[0], { nombre: 'X', correo: 'mal' }, { nombre: 'V', correo: 'valeria.rojas@ejemplo.com' }] })).datos;
  assert.deepEqual(malas.filas.map((f: any) => f.estado), ['nueva', 'existente', 'error', 'error', 'error']);
  assert.match(malas.filas[1].detalle, /Paula Medina/);
  assert.equal((await bd.query(`select 1 from usuarios where correo = 'm1@lista.com'`)).rowCount, 0, 'revisar no guarda');
  assert.equal((await a('POST', '/inscripciones/guardar', { ...d, filas: [...filas, { nombre: 'X', correo: 'mal' }] })).estado, 409);
  assert.match((await a('POST', '/inscripciones/guardar', { ...d, nota: '' })).datos.error, /motivo/);
  await bd.query('update cursos set cupo = 1 where id = $1', [c1]);
  assert.match((await a('POST', '/inscripciones/guardar', d)).datos.error, /cupos/);
  assert.equal((await bd.query(`select 1 from usuarios where correo = 'm1@lista.com'`)).rowCount, 0);
  await bd.query('update cursos set cupo = 20 where id = $1', [c1]);
  const r = (await a('POST', '/inscripciones/guardar', d)).datos;
  assert.equal(r.inscritas, 4);
  assert.deepEqual(r.enlaces.map((e: any) => e.correo), ['m1@lista.com']);
  assert.equal((await a('POST', '/inscripciones/guardar', d)).datos.inscritas, 0, 'repetir la carga no duplica');
  const nuevo = (await a('POST', `/cursos/${c1}/enlaces`)).datos.enlaces;
  assert.equal(nuevo.length, 1);
  assert.equal((await cliente()('POST', '/auth/acceso', { token: r.enlaces[0].enlace.split('#')[1], clave: 'una clave larga' })).estado, 400, 'el enlace anterior ya no sirve');
  assert.equal((await cliente()('POST', '/auth/acceso', { token: nuevo[0].enlace.split('#')[1], clave: 'una clave larga' })).estado, 200);
  const p = (await a('GET', `/cursos/${c1}`)).datos.participantes.find((x: any) => x.correo === 'm1@lista.com');
  assert.deepEqual([p.empresa, p.nota], ['Lista, S.A.', 'Convenio']);
  assert.equal((await a('DELETE', `/cursos/${c1}/inscritos/${p.id}`)).estado, 200);
  assert.equal((await a('DELETE', `/cursos/${await idCurso('NIIF')}/inscritos/${await idUsuario('daniela.cruz')}`)).estado, 409, 'con asistencia no se quita');
  for (const rol of ['karla.menjivar', 'valeria.rojas', 'andres.vega']) {
    const x = await entrar(rol);
    assert.equal((await x('POST', '/inscripciones/guardar', d)).estado, 403);
    assert.equal((await x('POST', `/cursos/${c1}/enlaces`)).estado, 403);
    assert.equal((await x('GET', '/horas/reporte')).estado, 403);
  }
  const visto = (await (await entrar('valeria.rojas'))('GET', `/cursos/${await idCurso('NIIF')}`)).datos.participantes[0];
  assert.equal('nota' in visto || 'empresa' in visto, false, 'el expositor no ve datos administrativos');
});

test('reporte de horas por curso, empresa y periodo', async () => {
  const a = await entrar('lucia.herrera'), niif = await idCurso('NIIF');
  const { rows: ses } = await bd.query('select to_char(fecha, $2) as f from sesiones where curso_id = $1 order by fecha', [niif, 'YYYY-MM-DD']);
  const r = (await a('GET', `/horas/reporte?desde=${ses[0].f}&hasta=${ses[3].f}`)).datos, c = r.cursos.find((x: any) => x.id === niif), filas = r.filas.filter((x: any) => x.cursoId === niif);
  assert.deepEqual([c.horas, c.sesiones, c.inscritos, filas.length], [8, 4, 10, 10]);
  assert.equal(filas.filter((x: any) => x.empresa === 'Auditores del Valle, S.A. de C.V.').length, 5);
  const curso = (await a('GET', `/cursos/${niif}`)).datos;
  assert.equal(filas.reduce((t: number, x: any) => t + x.horas, 0), curso.participantes.reduce((t: number, x: any) => t + x.horas, 0), 'coincide con la pestaña de asistencia');
  const uno = (await a('GET', `/horas/reporte?desde=${ses[0].f}&hasta=${ses[0].f}`)).datos.cursos.find((x: any) => x.id === niif);
  assert.equal(uno.horas, 2, 'solo cuenta las sesiones del periodo');
  assert.equal((await a('GET', '/horas/reporte?desde=2026-02-01&hasta=2026-01-01')).estado, 400);
});

test('temas: varias sesiones a la vez, cambios, borrado y descripción pública', async () => {
  const a = await entrar('lucia.herrera'), ses = (tema: string, fecha: string) => ({ tema, fecha, inicio: '18:00', fin: '20:00' });
  const base1 = { titulo: 'Curso con temario', categoria: 'IVA', expositorId: await idUsuario('valeria.rojas'), precio: 50, cupo: 10, descripcion: 'Una descripción breve.' };
  assert.equal((await a('POST', '/cursos', { ...base1, sesiones: [] })).estado, 400);
  const { id } = (await a('POST', '/cursos', { ...base1, sesiones: [ses('Uno', '2099-01-05'), ses('Dos', '2099-01-07')] })).datos;
  assert.equal((await a('POST', `/cursos/${id}/sesiones`, { sesiones: [ses('Tres', '2099-01-09'), { ...ses('Mala', '2099-01-10'), fin: '17:00' }] })).estado, 400);
  assert.equal((await a('POST', `/cursos/${id}/sesiones`, { sesiones: [ses('Tres', '2099-01-09')] })).estado, 201);
  let c = (await a('GET', `/cursos/${id}`)).datos;
  assert.deepEqual(c.sesiones.map((s: any) => s.tema), ['Uno', 'Dos', 'Tres']);
  assert.equal((await a('PATCH', `/sesiones/${c.sesiones[0].id}`, ses('Uno corregido', '2099-01-20'))).estado, 200);
  assert.equal((await a('DELETE', `/sesiones/${c.sesiones[1].id}`)).estado, 200);
  c = (await a('GET', `/cursos/${id}`)).datos;
  assert.deepEqual(c.sesiones.map((s: any) => s.tema), ['Tres', 'Uno corregido']);
  assert.equal((await a('DELETE', `/sesiones/${c.sesiones[0].id}`)).estado, 200);
  assert.equal((await a('DELETE', `/sesiones/${c.sesiones[1].id}`)).estado, 409, 'la última no se borra');
  await a('PATCH', `/cursos/${id}`, { publicado: true });
  assert.equal((await cliente()('GET', `/publico/cursos/${id}`)).datos.descripcion, 'Una descripción breve.');
  const hecha = (await bd.query('select id, fecha from sesiones where asistencia_en is not null limit 1')).rows[0].id;
  assert.equal((await a('DELETE', `/sesiones/${hecha}`)).estado, 409);
  assert.equal((await a('PATCH', `/sesiones/${hecha}`, ses('Otra', '2099-01-01'))).estado, 409);
  const v = await entrar('valeria.rojas');
  assert.equal((await v('PATCH', `/sesiones/${c.sesiones[1].id}`, ses('X', '2099-01-20'))).estado, 403);
});

test('propuesta con IA: solo datos del curso, formato fijo y solo para administradores', async () => {
  const a = await entrar('lucia.herrera'), r = await a('POST', '/cursos/propuesta', { titulo: 'IVA básico', sesiones: 2 });
  assert.deepEqual(r.datos, { descripcion: 'Aprende a declarar.', temas: ['Bases', 'Práctica guiada'] });
  assert.equal(pedidoIa.output_config.format.type, 'json_schema');
  assert.match(pedidoIa.messages[0].content, /IVA básico/);
  assert.equal((await (await entrar('valeria.rojas'))('POST', '/cursos/propuesta', { titulo: 'IVA', sesiones: 2 })).estado, 403);
});

test('correos: confirmación con enlace que funciona, escape, rebote y plantillas', async () => {
  const a = await entrar('lucia.herrera'), curso = (await bd.query(`select id from cursos where titulo = 'Curso con temario'`)).rows[0].id;
  await bd.query(`insert into usuarios (nombre, correo, rol) values ('<b>Ana</b> López', 'correo.uno@ejemplo.com', 'participante')`);
  const filas = [{ nombre: 'Ana López', correo: 'correo.uno@ejemplo.com' }, { nombre: 'Rebota Pérez', correo: 'rebota@ejemplo.com' }];
  const r = await a('POST', '/inscripciones/guardar', { filas, cursoIds: [curso], nota: 'Cortesía', avisar: true });
  assert.deepEqual([r.datos.inscritas, r.datos.correos, r.datos.enlaces.length], [2, 2, 0]);
  await esperar(async () => (await bd.query(`select 1 from correos where estado in ('enviado', 'fallido')`)).rowCount === 2);
  const m = legible(buzon.find((x) => x.para === 'correo.uno@ejemplo.com')!.texto);
  assert.match(m, /Curso con temario/);
  assert.doesNotMatch(m, /<b>Ana/);
  const token = m.match(/acceso#([\w-]{43})/)![1];
  const guardado = (await bd.query('select row_to_json(c)::text as t from correos c')).rows.map((x) => x.t).join();
  assert.ok(!guardado.includes(token), 'el enlace no queda en la base');
  assert.equal((await cliente()('POST', '/auth/acceso', { token, clave: 'una-clave-larga' })).estado, 200);
  const h = (await a('GET', '/correos')).datos.historial, malo = h.find((x: any) => x.para === 'rebota@ejemplo.com');
  assert.equal(malo.estado, 'fallido');
  assert.match(malo.error, /rechazó la dirección/);
  assert.equal((await a('POST', `/correos/${malo.id}/reintentar`)).estado, 200);

  assert.equal((await a('PUT', '/correos/plantillas/aviso', { asunto: '{{asunto}}', cuerpo: '<p>{{inventado}}</p>' })).estado, 400);
  assert.equal((await a('PUT', '/correos/plantillas/aviso', { asunto: 'ITF: {{asunto}}', cuerpo: '<p>{{mensaje}}</p>' })).estado, 200);
  assert.match((await a('POST', '/correos/plantillas/aviso/vista', { asunto: 'x', cuerpo: '<p>{{mensaje}}</p>' })).datos.html, /empezará a las 18:30/);
  buzon.length = 0;
  assert.equal((await a('POST', `/correos/curso/${curso}`, { plantilla: 'aviso', asunto: 'Cambio\nBcc: x@x.com', mensaje: 'Hola <script>' })).datos.enviados, 2);
  await esperar(() => buzon.length);
  const aviso = legible(buzon[0].texto);
  assert.doesNotMatch(aviso, /^Bcc:/m);
  assert.doesNotMatch(aviso.slice(aviso.indexOf('<!doctype')), /<script>/);
  assert.equal((await a('POST', `/correos/curso/${curso}`, { plantilla: 'certificado' })).estado, 409);
  assert.equal((await a('DELETE', '/correos/plantillas/aviso')).estado, 200);
  assert.equal((await (await entrar('valeria.rojas'))('GET', '/correos')).estado, 403);
});

test('una descarga sin permiso lleva a una página del sitio', async () => {
  // `fetch` no permite fijar esta cabecera, que en el navegador pone la propia navegación.
  const r = await new Promise<IncomingMessage>((ok, mal) => get(`${base}/api/materiales/1/archivo`, { headers: { 'sec-fetch-mode': 'navigate' } }, ok).on('error', mal));
  r.resume();
  assert.deepEqual([r.statusCode, r.headers.location], [303, '/error/401']);
});

test('despliegue nuevo: solo existe el administrador inicial', async () => {
  const otra = `${nombre}_nueva`;
  await admin(`create database ${otra}`);
  const entorno = { ...env, NODE_ENV: 'production', SESSION_SECRET: 'x'.repeat(40), DATABASE_URL: `${servidorBd}/${otra}`, ADMIN_CORREO: ' Jefa@ITF.com ', ADMIN_NOMBRE: 'Jefa' };
  const correr = (extra = {}) => execFileSync(process.execPath, ['db/primer-admin.ts'], { cwd: raiz, env: { ...entorno, ...extra }, encoding: 'utf8' });
  const c = new pg.Client(entorno.DATABASE_URL);
  try {
    execFileSync(process.execPath, ['db/migrar.ts'], { cwd: raiz, env: entorno });
    await c.connect();
    const lista = async () => (await c.query('select nombre, correo, rol from usuarios')).rows;
    assert.match(correr({ ADMIN_CORREO: '' }), /Define ADMIN_CORREO/);
    assert.deepEqual(await lista(), []);
    const primero = correr(), segundo = correr();
    assert.match(primero, /\/acceso#\S{40,}/);
    assert.notEqual(primero, segundo, 'mientras no cree su contraseña, cada arranque da un enlace nuevo');
    assert.equal((await c.query('select 1 from enlaces_acceso')).rowCount, 1);
    assert.doesNotMatch(correr({ ADMIN_CORREO: 'otro@itf.com' }), /acceso#/);
    await c.query(`update usuarios set clave_hash = 'x'`);
    assert.equal(correr(), '');
    assert.deepEqual(await lista(), [{ nombre: 'Jefa', correo: 'jefa@itf.com', rol: 'admin' }]);
    assert.equal((await c.query('select 1 from cursos')).rowCount, 0);
  } finally {
    await c.end();
    await admin(`drop database ${otra} with (force)`);
  }
});

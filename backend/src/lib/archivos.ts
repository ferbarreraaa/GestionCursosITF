import { mkdir, open, readdir, readFile, rename, rm, stat, statfs, type FileHandle } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, RequestHandler, Response } from 'express';
import multer from 'multer';
import { bd, type Consulta } from './bd.ts';
import { config } from './config.ts';
import { ErrorHttp, noEncontrado } from './http.ts';

const temporal = join(config.archivos, 'tmp');
await mkdir(temporal, { recursive: true });
// Restos de subidas que quedaron a medias si el servidor se apagó.
for (const n of await readdir(temporal)) if ((await stat(join(temporal, n))).mtimeMs < Date.now() - 3600_000) await rm(join(temporal, n), { force: true });

const MIME: Record<string, string> = {
  '.pdf': 'application/pdf', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
};
export const COMPROBANTE = ['.pdf', '.jpg', '.jpeg', '.png'];
export const MATERIAL = Object.keys(MIME);

/** Deja siempre espacio libre: llenar el disco con archivos también tumbaría el servidor. */
const conEspacio = async (_req: Request, _res: Response, next: NextFunction) => {
  const d = await statfs(config.archivos);
  if (d.bavail * d.bsize < 500 * 1024 * 1024) {
    console.error('Queda poco espacio para archivos en', config.archivos);
    throw new ErrorHttp(507, 'Por ahora no podemos recibir archivos. Inténtalo más tarde.');
  }
  next();
};
export const recibir = (campo: string, megas: number): RequestHandler[] =>
  [conEspacio, multer({ dest: temporal, limits: { fileSize: megas * 1024 * 1024, files: 1, fields: 5, fieldSize: 256 * 1024 }, defParamCharset: 'utf8' }).single(campo)];

/** Lista los nombres dentro de un ZIP leyendo su índice, sin descomprimir nada. */
async function nombresZip(h: FileHandle, tamano: number) {
  const cola = Buffer.alloc(Math.min(tamano, 65_557));
  await h.read(cola, 0, cola.length, tamano - cola.length);
  const fin = cola.lastIndexOf(Buffer.from('504b0506', 'hex'));
  if (fin < 0 || fin + 22 > cola.length) return [];
  const largo = cola.readUInt32LE(fin + 12), inicio = cola.readUInt32LE(fin + 16);
  if (largo > 4 * 1024 * 1024 || inicio + largo > tamano) return [];
  const indice = Buffer.alloc(largo), nombres: string[] = [];
  await h.read(indice, 0, largo, inicio);
  for (let i = 0; i + 46 <= largo && indice.readUInt32LE(i) === 0x02014b50;) {
    const n = indice.readUInt16LE(i + 28);
    nombres.push(indice.toString('utf8', i + 46, i + 46 + n));
    i += 46 + n + indice.readUInt16LE(i + 30) + indice.readUInt16LE(i + 32);
  }
  return nombres;
}
const CARPETA: Record<string, string> = { '.docx': 'word/', '.xlsx': 'xl/', '.pptx': 'ppt/' };
/** Comprueba la extensión y el contenido: el nombre solo no es prueba de nada. */
async function validar(f: Express.Multer.File, permitidas: string[]) {
  const ext = extname(f.originalname).toLowerCase();
  if (!permitidas.includes(ext)) throw new ErrorHttp(400, `Formato no permitido. Usa ${permitidas.map((x) => x.slice(1).toUpperCase()).join(', ')}.`);
  const h = await open(f.path);
  let buffer: Buffer, partes: string[] = [];
  try {
    ({ buffer } = await h.read(Buffer.alloc(8), 0, 8, 0));
    if (CARPETA[ext]) partes = await nombresZip(h, f.size);
  } finally { await h.close(); }
  const firma = ext === '.pdf' ? '25504446' : ext === '.png' ? '89504e47' : ext.startsWith('.jp') ? 'ffd8ff' : '504b0304';
  if (!buffer.toString('hex').startsWith(firma)) throw new ErrorHttp(400, 'El archivo está dañado o no corresponde a su extensión.');
  if (CARPETA[ext]) {
    if (!partes.includes('[Content_Types].xml') || !partes.some((n) => n.startsWith(CARPETA[ext]))) throw new ErrorHttp(400, 'El archivo está dañado o no corresponde a su extensión.');
    if (partes.some((n) => /vbaproject|\/activex\//i.test(n))) throw new ErrorHttp(400, 'El archivo contiene macros. Guárdalo sin macros y súbelo de nuevo.');
  }
  // El formulario público lo usa cualquiera: ahí no se acepta un PDF que ejecute acciones al abrirse.
  if (ext === '.pdf' && permitidas === COMPROBANTE) {
    const pdf = (await readFile(f.path, 'latin1')).replace(/#([0-9a-f]{2})/gi, (_, x) => String.fromCharCode(parseInt(x, 16)));
    if (/\/(JavaScript|Launch)\b/.test(pdf)) throw new ErrorHttp(400, 'El PDF tiene contenido activo. Envía una captura o una foto del comprobante.');
  }
  return MIME[ext];
}

/** Ejecuta fn con el archivo ya guardado. Si algo falla, borra el archivo. */
export async function conArchivo<T>(f: Express.Multer.File | undefined, permitidas: string[], fn: (guardar: (c: Consulta) => Promise<string>) => Promise<T>) {
  if (!f) throw new ErrorHttp(400, 'Adjunta un archivo.');
  const uuid = randomUUID(), destino = join(config.archivos, uuid);
  try {
    const mime = await validar(f, permitidas);
    return await fn(async (c) => {
      await c.query('insert into archivos (id, nombre, mime, bytes) values ($1, $2, $3, $4)', [uuid, f.originalname.slice(-200), mime, f.size]);
      await rename(f.path, destino);
      return uuid;
    });
  } catch (e) {
    await rm(destino, { force: true });
    throw e;
  } finally {
    await rm(f.path, { force: true });
  }
}
export async function enviarArchivo(res: Response, uuid: string) {
  const { rows: [a] } = await bd.query('select * from archivos where id = $1', [uuid]);
  if (!a) throw noEncontrado();
  res.setHeader('Content-Type', a.mime);
  res.setHeader('Cache-Control', 'private, no-store');
  res.attachment(a.nombre);
  res.type(a.mime);
  await new Promise<void>((ok, mal) => res.sendFile(uuid, { root: config.archivos }, (e) => (e ? mal(e) : ok())));
}
export const borrarArchivo = async (uuid: string) => {
  await bd.query('delete from archivos where id = $1', [uuid]);
  await rm(join(config.archivos, uuid), { force: true });
};

import { randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from 'node:crypto';

const OPC: ScryptOptions = { N: 2 ** 16, r: 8, p: 1, maxmem: 128 * 1024 * 1024 };
const derivar = (clave: string, sal: Buffer) =>
  new Promise<Buffer>((ok, mal) => scrypt(clave.normalize('NFKC'), sal, 32, OPC, (e, k) => (e ? mal(e) : ok(k))));

export async function cifrarClave(clave: string) {
  const sal = randomBytes(16);
  return `${sal.toString('base64')}:${(await derivar(clave, sal)).toString('base64')}`;
}
export async function verificarClave(clave: string, guardada: string | null | undefined) {
  // Si la cuenta no existe se calcula igual, para que el tiempo de respuesta no lo revele.
  const [sal, hash] = (guardada ?? `${'A'.repeat(22)}==:${'A'.repeat(43)}=`).split(':').map((x) => Buffer.from(x, 'base64'));
  return timingSafeEqual(await derivar(clave, sal), hash) && !!guardada;
}

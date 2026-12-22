import { createHash, randomBytes } from 'node:crypto';
import type { Consulta } from './bd.ts';
import { config } from './config.ts';

export const hashToken = (t: string) => createHash('sha256').update(t).digest('hex');

/** Crea un enlace de un solo uso para definir la contraseña. Al usar uno, los demás dejan de servir. */
export async function crearEnlace(c: Consulta, usuarioId: number, anularAnteriores = true) {
  const token = randomBytes(32).toString('base64url');
  await c.query('delete from enlaces_acceso where usuario_id = $1 and ($2 or expira_en < now())', [usuarioId, anularAnteriores]);
  await c.query(`insert into enlaces_acceso values ($1, $2, now() + interval '7 days')`, [hashToken(token), usuarioId]);
  // Va en el fragmento (#) para que no llegue a registros ni a otros sitios.
  return `${config.appUrl}/acceso#${token}`;
}

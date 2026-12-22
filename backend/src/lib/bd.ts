import pg from 'pg';
import { config } from './config.ts';

pg.types.setTypeParser(20, Number); // bigint
pg.types.setTypeParser(1700, Number); // numeric
pg.types.setTypeParser(1082, (v) => v); // date como 'AAAA-MM-DD'
pg.types.setTypeParser(1083, (v) => v.slice(0, 5)); // time como 'HH:MM'

export const bd = new pg.Pool({ connectionString: config.baseDatos, max: 10 });
bd.on('error', (e) => console.error('Conexión inactiva con error:', e.message));
export type Consulta = Pick<pg.Pool, 'query'>;

export async function transaccion<T>(fn: (c: pg.PoolClient) => Promise<T>): Promise<T> {
  const c = await bd.connect();
  try {
    await c.query('begin');
    const r = await fn(c);
    await c.query('commit');
    return r;
  } catch (e) {
    await c.query('rollback');
    throw e;
  } finally {
    c.release();
  }
}
/** Fecha de hoy en El Salvador, sin importar la zona horaria del servidor. */
export const HOY = `(now() at time zone 'America/El_Salvador')::date`;

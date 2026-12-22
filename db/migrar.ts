// Aplica en orden los archivos .sql de db/migraciones que falten.
import { readdir, readFile } from 'node:fs/promises';
import pg from 'pg';

const dir = new URL('./migraciones/', import.meta.url);
const bd = new pg.Client({ connectionString: process.env.DATABASE_URL });
await bd.connect();
try {
  await bd.query('select pg_advisory_lock(727001)');
  await bd.query('create table if not exists migraciones (nombre text primary key, aplicada_en timestamptz not null default now())');
  const hechas = new Set((await bd.query('select nombre from migraciones')).rows.map((f) => f.nombre));
  for (const nombre of (await readdir(dir)).filter((f) => f.endsWith('.sql')).sort()) {
    if (hechas.has(nombre)) continue;
    await bd.query('begin');
    await bd.query(await readFile(new URL(nombre, dir), 'utf8'));
    await bd.query('insert into migraciones (nombre) values ($1)', [nombre]);
    await bd.query('commit');
    console.log('Aplicada:', nombre);
  }
  console.log('Base de datos al día.');
} finally {
  await bd.end();
}

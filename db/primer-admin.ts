// Al arrancar por primera vez crea el único usuario: el administrador de ADMIN_CORREO.
// Muestra su enlace de acceso en el registro. Cuando alguien ya tiene contraseña, no hace nada.
import { bd, transaccion } from '../backend/src/lib/bd.ts';
import { crearEnlace } from '../backend/src/lib/acceso.ts';

const correo = (process.env.ADMIN_CORREO ?? '').trim().toLowerCase(), nombre = (process.env.ADMIN_NOMBRE ?? '').trim() || 'Administrador';
try {
  const enlace = await transaccion(async (t) => {
    await t.query('select pg_advisory_xact_lock(727002)');
    const { rows } = await t.query('select id, correo, rol, clave_hash is not null as lista from usuarios');
    // Solo actúa con la base vacía, o si el único usuario es ese administrador y todavía no crea su contraseña.
    const pendiente = rows.length === 1 && rows[0].correo === correo && rows[0].rol === 'admin' && !rows[0].lista;
    if (rows.length && !pendiente) return null;
    if (!correo) { console.log('Todavía no hay usuarios. Define ADMIN_CORREO y reinicia para crear el administrador.'); return null; }
    if (!/^\S+@\S+\.\S+$/.test(correo)) throw new Error('ADMIN_CORREO no es un correo válido.');
    const id = pendiente ? rows[0].id : (await t.query(`insert into usuarios (nombre, correo, rol) values ($1, $2, 'admin') returning id`, [nombre, correo])).rows[0].id;
    return crearEnlace(t, id);
  });
  if (enlace) console.log(`Primer administrador: ${correo}\nAbre este enlace para crear la contraseña (un solo uso, vence en 7 días):\n${enlace}`);
} finally {
  await bd.end();
}

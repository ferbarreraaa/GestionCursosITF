// Uso: npm run admin:crear -- correo@dominio.com "Nombre completo"
import { bd } from '../backend/src/lib/bd.ts';
import { crearEnlace } from '../backend/src/lib/acceso.ts';

const [correo, nombre] = process.argv.slice(2);
if (!correo?.includes('@') || !nombre) {
  console.error('Uso: npm run admin:crear -- correo@dominio.com "Nombre completo"');
  process.exit(1);
}
const { rows } = await bd.query(
  `insert into usuarios (nombre, correo, rol) values ($1, $2, 'admin')
   on conflict (correo) do update set rol = 'admin', activo = true returning id`,
  [nombre, correo.trim().toLowerCase()],
);
console.log('Abre este enlace para crear la contraseña (vence en 7 días):');
console.log(await crearEnlace(bd, rows[0].id));
await bd.end();

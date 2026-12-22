import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import connectPg from 'connect-pg-simple';
import express from 'express';
import session from 'express-session';
import helmet from 'helmet';
import { detenerCola, iniciarCola } from './correo/cola.ts';
import { bd } from './lib/bd.ts';
import { config } from './lib/config.ts';
import { cargarUsuario, ErrorHttp, manejarError, mismoOrigen } from './lib/http.ts';
import { auth } from './rutas/auth.ts';
import { correos } from './rutas/correos.ts';
import { cursos } from './rutas/cursos.ts';
import { inscripciones } from './rutas/inscripciones.ts';
import { horas } from './rutas/horas.ts';
import { publico } from './rutas/publico.ts';
import { solicitudes } from './rutas/solicitudes.ts';
import { usuarios } from './rutas/usuarios.ts';

const app = express();
if (config.produccion) app.set('trust proxy', 1); // un proxy delante, como en Railway, Render o Nginx
app.use(helmet({
  contentSecurityPolicy: { directives: { defaultSrc: ["'self'"], styleSrc: ["'self'", "'unsafe-inline'"], imgSrc: ["'self'", 'data:'], upgradeInsecureRequests: config.appUrl.startsWith('https:') ? [] : null } },
}));

app.get('/api/salud', async (_req, res) => { await bd.query('select 1'); res.json({ ok: true }); });

const api = express.Router();
const Almacen = connectPg(session);
api.use((_req, res, next) => { res.setHeader('Cache-Control', 'no-store'); next(); });
api.use(mismoOrigen, express.json({ limit: '1mb' }), session({
  name: 'itf.sid',
  secret: config.secreto,
  store: new Almacen({ pool: bd, tableName: 'sesiones_web' }),
  resave: false,
  saveUninitialized: false,
  rolling: true,
  cookie: { httpOnly: true, sameSite: 'lax', secure: config.appUrl.startsWith('https:'), maxAge: 12 * 60 * 60 * 1000 },
}), cargarUsuario);
api.use('/auth', auth);
api.use('/publico', publico);
api.use('/solicitudes', solicitudes);
api.use('/usuarios', usuarios);
api.use('/correos', correos);
api.use(cursos);
api.use(inscripciones);
api.use(horas);
api.use(() => { throw new ErrorHttp(404, 'No encontramos lo que buscas.'); });
app.use('/api', api);

// En producción, el mismo servidor entrega la interfaz compilada.
const web = fileURLToPath(new URL('../../frontend/dist', import.meta.url));
if (existsSync(web)) {
  app.use('/assets', express.static(`${web}/assets`, { immutable: true, maxAge: '1y' }));
  app.use(express.static(web));
  app.get('/{*ruta}', (_req, res) => res.sendFile('index.html', { root: web }));
}
app.use(manejarError);

iniciarCola();
const servidor = app.listen(config.puerto, () => console.log(`API lista en http://localhost:${config.puerto}`));
for (const s of ['SIGTERM', 'SIGINT'] as const) process.on(s, () => servidor.close(() => detenerCola().then(() => bd.end()).then(() => process.exit(0))));

# Gestión de cursos ITF

Sistema para inscripciones, material, asistencia, horas acreditables y certificados. Es un monolito: una sola aplicación, dividida en tres carpetas.

| Carpeta | Contenido |
|---|---|
| `frontend/` | React + Vite + TypeScript. Logos en `public/marca` |
| `backend/` | Express + TypeScript. Una ruta por módulo en `src/rutas` |
| `db/` | Migraciones SQL, datos de ejemplo y creación del primer administrador |

## Empezar

Necesitas Node 24 y Docker Desktop abierto.

```powershell
npm install
Copy-Item .env.example .env
npm run db:up
npm run db:migrar
npm run db:semilla
npm run dev
```

Abre http://localhost:5173. La contraseña de las cuentas de ejemplo es `SEMILLA_CLAVE`, en tu `.env`:

| Correo | Rol |
|---|---|
| lucia.herrera@ejemplo.com | Administrador |
| karla.menjivar@ejemplo.com | Encargado de material |
| valeria.rojas@ejemplo.com | Expositor |
| camila.torres@ejemplo.com | Participante |

## Comandos

- `npm test`: pruebas. Usan una base temporal, no tocan tus datos.
- `npm run tipos`: revisa los tipos.
- `npm run admin:crear -- correo@dominio.com "Nombre"`: crea un administrador y muestra su enlace de acceso.

Para cambiar la base, agrega un archivo `db/migraciones/004_nombre.sql` y ejecuta `npm run db:migrar`. No edites una migración ya aplicada.

## Mapa del código

Graphify guarda un mapa del código en `graphify-out/` para que Claude Code ubique funciones y relaciones. Ábrelo en `graphify-out/graph.html` y actualízalo con `graphify update .`. No incluye `archivos/`, `.env` ni datos de la base. Se quita con `graphify uninstall`.

## Desplegar

El `Dockerfile` genera una sola imagen. Al arrancar aplica las migraciones y crea el primer administrador. La base empieza vacía: los usuarios y cursos de ejemplo son solo para desarrollo.

### Variables

| Variable | Valor |
|---|---|
| `DATABASE_URL` | La conexión a PostgreSQL |
| `APP_URL` | La dirección pública con `https://`, sin barra al final |
| `SESSION_SECRET` | Un valor propio de al menos 32 caracteres |
| `ADMIN_CORREO` y `ADMIN_NOMBRE` | El único usuario inicial, con rol administrador |
| `BANCO_NOMBRE`, `BANCO_CUENTA`, `BANCO_TITULAR` | Los datos para recibir transferencias |
| `SMTP_URL` y `CORREO_DE` | Opcionales. Sin ellos no se envían correos |
| `IA_ACTIVA=si` y `ANTHROPIC_API_KEY` | Opcionales. Activan las propuestas con IA |

Monta un volumen persistente en `/datos`: ahí se guardan comprobantes y material. Debe poder escribirlo el usuario `node` (uid 1000). Programa copias de seguridad de la base y de ese volumen.

### Ejemplo con Railway

1. Sube el proyecto a un repositorio privado de GitHub.
2. En Railway crea un proyecto desde ese repositorio y agrega una base PostgreSQL.
3. Al servicio de la aplicación agrégale un volumen en `/datos` y la variable `RAILWAY_RUN_UID=0`, para que pueda escribir en él.
4. Genera el dominio del servicio y define las variables de la tabla. `DATABASE_URL` es `${{Postgres.DATABASE_URL}}`.
5. Despliega y abre el registro del servicio. Ahí está el enlace para crear la contraseña del administrador.

### El primer administrador

- El enlace sirve una vez y vence en 7 días. Quien pueda leer el registro puede usarlo: ábrelo en cuanto despliegues.
- Si venció, reinicia el servicio y saldrá otro. Cuando el administrador ya tiene contraseña, `ADMIN_CORREO` no hace nada y se puede quitar.
- Desde **Usuarios**, el administrador crea a los demás. Para el primer curso hace falta al menos un expositor.
- Si pierde su contraseña, ejecuta `node db/crear-admin.ts correo@dominio.com "Nombre"` dentro del servicio.

Asume un solo proxy delante (Railway, Render, Nginx). Si hay más, ajusta `trust proxy` en `backend/src/servidor.ts`.

## Correos

El administrador edita el asunto y el HTML de cada plantilla en **Correos**, con vista previa. Las plantillas originales están en `backend/src/correo/plantillas.ts`; el logo y el marco se agregan en `render.ts`.

- **Sin `SMTP_URL` en desarrollo:** nada sale. Cada correo se guarda como `.eml` en `archivos/correos-prueba`.
- **Con `SMTP_URL`:** los correos salen de verdad. Funciona con cualquier proveedor SMTP. Antes de usarlo, configura SPF y DKIM del dominio con tu proveedor.
- Los envíos van a una cola en la base de datos, con tres intentos. El historial muestra los que fallaron y permite reintentar.
- El enlace para crear la contraseña se genera al enviar y no se guarda en el historial.

## Temas y descripción de un curso

Al crear un curso se pegan los temas, uno por línea. El sistema crea una sesión por tema y reparte las fechas según los días de clase. «Redactar con los temas» arma una descripción sin usar IA.

Con `IA_ACTIVA=si` aparece «Propuesta con IA», que usa la API de Claude (`backend/src/lib/ia.ts`). Solo envía el nombre del curso, la categoría y el número de sesiones; nunca datos de personas. Para probarlo en tu equipo:

```
ant auth login   # or set ANTHROPIC_API_KEY, ant CLI: https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart
```

## Reglas del negocio

- **Horas:** una sesión se acredita completa desde el 80% de asistencia. Se cambia por curso en su pestaña Asistencia; el cálculo está en `backend/src/lib/horas.ts`.
- **DTE:** el sistema no emite documentos. Guarda el tipo (01, 03 u 11), los datos del receptor y el número emitido. Los campos están en `backend/src/lib/dte.ts`.
- **Empresas:** una solicitud puede llevar hasta 100 participantes, con un comprobante y un DTE. Se inscribe a todo el grupo o a nadie.
- **Inscripción directa:** un administrador puede cargar hasta 500 personas por lista e inscribirlas en varios cursos sin comprobante. Pide un motivo, que queda guardado.

## Seguridad de los archivos

- Los comprobantes solo los descarga un administrador. El material, solo el equipo a cargo y los inscritos del curso.
- Se guardan fuera de la carpeta pública, con nombre aleatorio, y siempre se descargan; nunca se abren dentro del sitio.
- Se valida extensión, contenido y tamaño. Se rechazan los archivos de Office con macros y los comprobantes en PDF con contenido activo.
- Si queda menos de 500 MB libres, no se aceptan más archivos.
- No hay antivirus ni cifrado propio en disco. En producción, usa un volumen cifrado y limita quién puede leer las copias de seguridad.

create type rol as enum ('admin', 'encargado', 'expositor', 'participante');

create table usuarios (
  id          bigint generated always as identity primary key,
  nombre      text not null check (length(nombre) between 1 and 120),
  correo      text not null unique check (correo = lower(correo)),
  telefono    text not null default '',
  registro_cvpcpa text not null default '',
  clave_hash  text,                          -- null hasta que la persona crea su contraseña
  rol         rol not null,
  activo      boolean not null default true,
  creado_en   timestamptz not null default now()
);

-- Enlaces de un solo uso para crear o cambiar la contraseña. Solo se guarda el hash.
create table enlaces_acceso (
  token_hash  text primary key,
  usuario_id  bigint not null references usuarios on delete cascade,
  expira_en   timestamptz not null
);

-- Tabla que usa connect-pg-simple para las sesiones de la cookie.
create table sesiones_web (
  sid    varchar primary key,
  sess   json not null,
  expire timestamp(6) not null
);
create index on sesiones_web (expire);

create table archivos (
  id        uuid primary key default gen_random_uuid(),
  nombre    text not null,
  mime      text not null,
  bytes     bigint not null,
  creado_en timestamptz not null default now()
);

create table cursos (
  id           bigint generated always as identity primary key,
  titulo       text not null check (length(titulo) between 1 and 160),
  categoria    text not null,
  expositor_id bigint not null references usuarios,
  precio       numeric(10,2) not null check (precio >= 0),
  cupo         int not null check (cupo > 0),
  publicado    boolean not null default false,
  -- Regla para acreditar horas. Se define por curso porque puede cambiar.
  asistencia_minima int not null default 80 check (asistencia_minima between 1 and 100),
  acreditacion text not null default 'completa' check (acreditacion in ('completa', 'proporcional')),
  creado_en    timestamptz not null default now()
);

create table sesiones (
  id          bigint generated always as identity primary key,
  curso_id    bigint not null references cursos on delete cascade,
  tema        text not null,
  fecha       date not null,
  hora_inicio time not null,
  hora_fin    time not null check (hora_fin > hora_inicio),
  grabacion_url text,
  asistencia_en timestamptz                  -- null: todavía no se registra la asistencia
);
create index on sesiones (curso_id);

create table materiales (
  id         bigint generated always as identity primary key,
  sesion_id  bigint not null references sesiones on delete cascade,
  titulo     text not null,
  archivo_id uuid not null references archivos,
  subido_por bigint not null references usuarios,
  creado_en  timestamptz not null default now()
);
create index on materiales (sesion_id);

-- Una solicitud es de una persona o de una empresa que inscribe a varias.
create table solicitudes (
  id         bigint generated always as identity primary key,
  curso_id   bigint not null references cursos,
  tipo       text not null check (tipo in ('persona', 'empresa')),
  estado     text not null check (estado in ('informacion', 'por_validar', 'confirmada', 'rechazada')),
  contacto   text not null,
  correo     text not null,
  telefono   text not null,
  monto      numeric(10,2) not null default 0, -- total esperado al enviar la solicitud
  referencia text not null default '',
  comprobante_id uuid references archivos,
  motivo_rechazo text not null default '',
  -- Documento tributario electrónico. Se emite fuera del sistema; aquí queda el control.
  dte_tipo      text check (dte_tipo in ('01', '03', '11')),
  dte_receptor  jsonb not null default '{}',
  dte_codigo    text not null default '',
  dte_emitido_en date,
  creado_en  timestamptz not null default now(),
  check (estado = 'informacion' or (comprobante_id is not null and dte_tipo is not null))
);
create index on solicitudes (curso_id);
create index on solicitudes (estado);

create table solicitud_participantes (
  solicitud_id bigint not null references solicitudes on delete cascade,
  correo       text not null check (correo = lower(correo)),
  nombre       text not null,
  registro_cvpcpa text not null default '',
  primary key (solicitud_id, correo)
);

create table inscripciones (
  curso_id     bigint not null references cursos,
  usuario_id   bigint not null references usuarios,
  solicitud_id bigint not null references solicitudes,
  creado_en    timestamptz not null default now(),
  primary key (curso_id, usuario_id)
);
create index on inscripciones (usuario_id);

create table asistencias (
  sesion_id  bigint not null references sesiones on delete cascade,
  usuario_id bigint not null references usuarios,
  minutos    int not null check (minutos >= 0),
  corregida_por bigint references usuarios,  -- null: viene del reporte de Meet
  primary key (sesion_id, usuario_id)
);

-- Guarda una copia de los datos: el certificado no cambia aunque cambie el curso.
create table certificados (
  codigo     text primary key,
  curso_id   bigint not null references cursos,
  usuario_id bigint not null references usuarios,
  nombre     text not null,
  curso      text not null,
  expositor  text not null,
  horas      numeric(6,2) not null check (horas > 0),
  desde      date not null,
  hasta      date not null,
  emitido_en timestamptz not null default now(),
  unique (curso_id, usuario_id)
);

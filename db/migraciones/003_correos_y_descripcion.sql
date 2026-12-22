alter table cursos add column descripcion text not null default '' check (length(descripcion) <= 1200);

-- Solo guarda las plantillas que se cambiaron. Las originales están en backend/src/correo/plantillas.ts.
create table plantillas_correo (
  clave          text primary key,
  asunto         text not null,
  cuerpo         text not null,
  actualizada_por bigint not null references usuarios,
  actualizada_en timestamptz not null default now()
);

-- Cola de envío e historial. El correo se arma al enviarlo: los enlaces de acceso nunca se guardan aquí.
create table correos (
  id         bigint generated always as identity primary key,
  plantilla  text not null,
  para       text not null check (para = lower(para)),
  nombre     text not null,
  datos      jsonb not null default '{}',
  usuario_id bigint references usuarios,       -- a quién se le crea el enlace de acceso, si la plantilla lo lleva
  curso_id   bigint references cursos on delete set null,
  estado     text not null default 'pendiente' check (estado in ('pendiente', 'enviando', 'enviado', 'fallido')),
  asunto     text not null default '',
  error      text not null default '',
  intentos   int not null default 0,
  proximo_en timestamptz not null default now(),
  pedido_por bigint references usuarios,
  creado_en  timestamptz not null default now(),
  enviado_en timestamptz
);
create index on correos (proximo_en) where estado in ('pendiente', 'enviando');
create index on correos (creado_en desc);

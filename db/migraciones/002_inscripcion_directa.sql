-- Un administrador puede inscribir sin solicitud pública (convenio, cortesía, pago recibido por otra vía).
alter table inscripciones alter column solicitud_id drop not null;
alter table inscripciones add column empresa text not null default '';
alter table inscripciones add column nota text not null default '';
alter table inscripciones add column inscrito_por bigint references usuarios;
alter table inscripciones add check (solicitud_id is not null or (inscrito_por is not null and nota <> ''));

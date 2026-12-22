import assert from 'node:assert/strict';
import { test } from 'node:test';
import { leerLista } from './src/lista.ts';
const corto = (t: string) => leerLista(t).map((p) => [p.nombre, p.correo, p.registro, p.empresa]);

test('lista de participantes: con y sin encabezados', () => {
  assert.deepEqual(corto('Empresa;Correo electrónico;Nombres;Apellidos\nACME;ana@x.com;Ana;Pérez\n'), [['Ana Pérez', 'ana@x.com', '', 'ACME']]);
  assert.deepEqual(corto('Ana Pérez\tana@x.com\t123\r\nLuis\tluis@x.com'), [['Ana Pérez', 'ana@x.com', '123', ''], ['Luis', 'luis@x.com', '', '']]);
  assert.deepEqual(corto('ana@x.com, Ana, 77'), [['Ana', 'ana@x.com', '77', '']]);
  assert.deepEqual(corto('Nombre,Correo\n"Pérez, Ana",ana@x.com'), [['Pérez, Ana', 'ana@x.com', '', '']]);
  assert.deepEqual(corto('Solo Nombre'), [['Solo Nombre', '', '', '']]);
  assert.deepEqual(corto('  \n '), []);
});

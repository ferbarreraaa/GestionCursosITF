import assert from 'node:assert/strict';
import { test } from 'node:test';
import { armarSesiones, leerTemas, redactar } from './src/temario.ts';

test('quita numeración y viñetas, y conserva los números del tema', () => {
  assert.deepEqual(leerTemas('1. Bases\n\n • IVA  mensual\n3) Caso\n13% del IVA\n2027 en cifras'), ['Bases', 'IVA mensual', 'Caso', '13% del IVA', '2027 en cifras']);
});
test('reparte los temas en los días elegidos y cruza de año', () => {
  const t = { temas: 'A\nB\nC', fecha: '2026-12-30', dias: [2, 4], inicio: '18:00', fin: '20:00', cambios: {} };
  assert.deepEqual(armarSesiones(t).map((s) => s.fecha), ['2026-12-31', '2027-01-05', '2027-01-07']);
  assert.deepEqual(armarSesiones({ ...t, dias: [] }).map((s) => s.fecha), ['2026-12-30', '2027-01-06', '2027-01-13']);
  assert.equal(armarSesiones({ ...t, cambios: { 1: '2027-02-01' } })[1].fecha, '2027-02-01');
  assert.deepEqual(armarSesiones({ ...t, fecha: '' }), []);
});
test('redacta sin romper las siglas', () => {
  assert.equal(redactar(['Hechos generadores', 'IVA mensual', 'Caso práctico.']), 'En este curso verás hechos generadores, IVA mensual y caso práctico.');
});

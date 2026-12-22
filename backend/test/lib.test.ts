import assert from 'node:assert/strict';
import test from 'node:test';
import { horasAcreditadas, minutosEntre } from '../src/lib/horas.ts';
import { leerDuracion, leerReporteMeet } from '../src/lib/meet.ts';

test('acredita la sesión completa desde el mínimo y nada por debajo', () => {
  const r = { asistencia_minima: 80, acreditacion: 'completa' };
  assert.equal(minutosEntre('18:00', '20:00'), 120);
  assert.equal(horasAcreditadas(r, 120, 96), 2);
  assert.equal(horasAcreditadas(r, 120, 95), 0);
});
test('la acreditación proporcional cuenta bloques de 15 minutos', () => {
  const r = { asistencia_minima: 50, acreditacion: 'proporcional' };
  assert.equal(horasAcreditadas(r, 120, 100), 1.5);
  assert.equal(horasAcreditadas(r, 120, 500), 2);
});
test('entiende las formas comunes de duración', () => {
  for (const [v, m] of [['1 h 52 min', 112], ['1 hr', 60], ['45 min', 45], ['1:52:00', 112], ['95', 95], ['30 s', 0], ['ayer', null]] as const) assert.equal(leerDuracion(v), m, v);
});
test('lee el reporte en español o inglés y suma reconexiones', () => {
  const es = 'Nombre,Apellido,Correo electrónico,Duración\n"Ana","Paz",ANA@x.com,50 min\nAna,Paz,ana@x.com,1 h\n"iPhone, de Luis",,,20 min';
  assert.deepEqual(leerReporteMeet(es), [{ nombre: 'Ana Paz', correo: 'ana@x.com', minutos: 110 }, { nombre: 'iPhone, de Luis', correo: '', minutos: 20 }]);
  assert.equal(leerReporteMeet('\ufeffFirst name;Last name;Email;Duration;Time joined\r\nAna;Paz;ana@x.com;1 hr 5 min;18:00\r\n')[0].minutos, 65);
});
test('rechaza reportes que no puede leer', () => {
  assert.throws(() => leerReporteMeet('a,b\n1,2'), /columnas/);
  assert.throws(() => leerReporteMeet('Nombre,Duración\nAna,mucho'), /duración/);
});

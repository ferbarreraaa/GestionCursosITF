// Reinicia la API al guardar en backend/src.
// No usa `node --watch` porque OneDrive toca archivos de node_modules y la reiniciaba sin motivo.
import { spawn, type ChildProcess } from 'node:child_process';
import { statSync, watch } from 'node:fs';

let api: ChildProcess, desde = 0, espera: NodeJS.Timeout | undefined;
const iniciar = () => {
  desde = Date.now();
  api = spawn(process.execPath, ['--env-file=../.env', 'src/servidor.ts'], { stdio: 'inherit' });
};
const reiniciar = () => {
  if (api.exitCode !== null || api.signalCode !== null) return iniciar();
  api.once('exit', iniciar);
  api.kill();
};
watch('src', { recursive: true }, (_, archivo) => {
  // Solo cuenta si el contenido cambió después de arrancar.
  const cambio = archivo && statSync(`src/${archivo}`, { throwIfNoEntry: false });
  if (!cambio || !cambio.isFile() || cambio.mtimeMs < desde) return;
  clearTimeout(espera);
  espera = setTimeout(reiniciar, 150);
});
for (const s of ['SIGINT', 'SIGTERM'] as const) process.on(s, () => { api.kill(); process.exit(); });
iniciar();

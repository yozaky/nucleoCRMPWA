import { spawnSync } from 'node:child_process';
import { loadEnvFile } from 'node:process';
import pg from 'pg';

try {
  loadEnvFile();
} catch (error) {
  if (error.code !== 'ENOENT') throw new Error('No se pudo leer el archivo de entorno.');
}

console.log(`Sistema: ${process.platform} (${process.arch})`);
console.log(`Node: ${process.version}`);
for (const [nombre, comando] of [['pnpm', 'pnpm'], ['Git', 'git'], ['Ionic CLI', 'ionic']]) {
  // Comandos fijos: Windows necesita el intérprete para los lanzadores .cmd.
  const resultado = spawnSync(comando, ['--version'], {
    encoding: 'utf8', shell: process.platform === 'win32', timeout: 30_000,
    windowsHide: true,
  });
  if (resultado.status === 0) console.log(`${nombre}: ${resultado.stdout.trim()}`);
  else {
    console.error(`${nombre}: no disponible; revisa su instalación y PATH.`);
    process.exitCode = 1;
  }
}

if (!process.env.DATABASE_ADMIN_URL) {
  console.log('PostgreSQL: pendiente. Configura DATABASE_ADMIN_URL en .env para T0.5.');
} else {
  const cliente = new pg.Client({ connectionString: process.env.DATABASE_ADMIN_URL, connectionTimeoutMillis: 5_000 });
  try {
    await cliente.connect();
    const resultado = await cliente.query('SHOW server_version');
    console.log(`PostgreSQL: ${resultado.rows[0].server_version}`);
  } catch {
    console.error('PostgreSQL: no fue posible conectar; revisa el servicio y DATABASE_ADMIN_URL en .env.');
    process.exitCode = 1;
  } finally {
    await cliente.end();
  }
}

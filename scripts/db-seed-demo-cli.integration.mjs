import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const ejecutar = promisify(execFile);
const comando = fileURLToPath(
  new URL('../apps/api/dist/demo/cargar-produccion.js', import.meta.url),
);

for (const modo of ['diagnóstico', 'carga']) {
  test(`el modo de ${modo} termina si PostgreSQL acepta la sesión y deja de responder`, async (t) => {
    let consulto = false;
    const servidor = createServer((socket) => {
      t.after(() => socket.destroy());
      socket.on('error', () => socket.destroy());
      socket.once('data', () => {
        // AuthenticationOk y ReadyForQuery. La primera consulta queda sin respuesta.
        socket.write(Buffer.from('5200000008000000005a0000000549', 'hex'));
        socket.once('data', () => {
          consulto = true;
        });
      });
    });
    servidor.listen(0, '127.0.0.1');
    t.after(() => {
      servidor.close();
    });
    await once(servidor, 'listening');
    const direccion = servidor.address();
    assert.ok(direccion && typeof direccion !== 'string');
    const correo = 'demo@example.test';
    const clave = 'clave-sintetica';

    const diagnostico = modo === 'diagnóstico';
    const args = [comando, '--correo', correo];
    if (diagnostico) args.push('--diagnostico');
    const etapa = diagnostico
      ? 'Verificando la conexión a PostgreSQL y la cuenta'
      : 'Conectando con PostgreSQL y revisando la migración de la demo';

    await assert.rejects(
      ejecutar(process.execPath, args, {
        timeout: 40_000,
        env: {
          SystemRoot: process.env.SystemRoot,
          NODE_ENV: 'production',
          DATABASE_URL: `postgres://nucleo_app:${clave}@127.0.0.1:${direccion.port}/nucleo_prod`,
          SMTP_URL: 'smtp://correo:prueba@localhost:2525',
          MAIL_FROM: 'correo@example.test',
          JWT_ACCESS_SECRET: 'a'.repeat(64),
        },
      }),
      (error) => {
        const fallo = /** @type {{ code: unknown; stdout: string; stderr: string }} */ (error);
        assert.equal(fallo.code, 1);
        assert.ok(fallo.stdout.includes(etapa));
        assert.ok(fallo.stderr.includes(`Última etapa: ${etapa}`));
        assert.equal(fallo.stdout.includes('Tiempo transcurrido'), !diagnostico);
        assert.equal(fallo.stdout.includes('1 % de avance estimado'), !diagnostico);
        assert.ok(!fallo.stdout.includes('100 % completado'));
        assert.ok(!`${fallo.stdout}${fallo.stderr}`.includes(clave));
        assert.ok(!`${fallo.stdout}${fallo.stderr}`.includes(correo));
        return true;
      },
    );
    assert.ok(consulto);
  });
}

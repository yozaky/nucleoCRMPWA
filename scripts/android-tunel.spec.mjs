import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { test } from 'node:test';
import { comandoPnpm, extraerOrigenTunel, iniciarTunel, opcionTunel } from './android-tunel.mjs';

function procesoTunel() {
  /** @type {EventEmitter & { stdout: PassThrough, stderr: PassThrough, killed: boolean, kill: () => boolean }} */
  const proceso =
    /** @type {EventEmitter & { stdout: PassThrough, stderr: PassThrough, killed: boolean, kill: () => boolean }} */ (
      new EventEmitter()
    );
  proceso.stdout = new PassThrough();
  proceso.stderr = new PassThrough();
  proceso.killed = false;
  proceso.kill = () => {
    proceso.killed = true;
    proceso.emit('exit', 0);
    return true;
  };
  return proceso;
}

test('acepta exclusivamente el origen HTTPS temporal publicado por Cloudflare', () => {
  assert.equal(
    extraerOrigenTunel('INF | https://bikes-fuzzy-ticket-governing.trycloudflare.com | conectado'),
    'https://bikes-fuzzy-ticket-governing.trycloudflare.com',
  );
  for (const texto of [
    'http://bikes-fuzzy-ticket-governing.trycloudflare.com',
    'https://trycloudflare.com.ejemplo.invalid',
    'https://bikes-fuzzy-ticket-governing.ejemplo.invalid',
  ])
    assert.equal(extraerOrigenTunel(texto), null);
});

test('el comando no admite argumentos que cambien el destino local', () => {
  assert.equal(opcionTunel([]), 'ejecutar');
  assert.equal(opcionTunel(['--help']), 'ayuda');
  for (const argumentos of [['--url', 'http://ajeno.invalid'], ['debug'], ['--help', 'extra']])
    assert.throws(() => opcionTunel(argumentos), /sin argumentos/);
});

test('detecta una URL aunque cloudflared la entregue por fragmentos', async () => {
  const proceso = procesoTunel();
  const espera = iniciarTunel({
    spawnProceso: () =>
      /** @type {import('node:child_process').ChildProcess} */ (/** @type {unknown} */ (proceso)),
    escribirSalida: () => true,
    escribirError: () => true,
    esperaMs: 1000,
  });
  proceso.stderr.write('https://bikes-fuzzy-ticket-');
  proceso.stderr.write('governing.trycloudflare.com\n');
  const resultado = await espera;
  assert.equal(resultado.origen, 'https://bikes-fuzzy-ticket-governing.trycloudflare.com');
  assert.equal(resultado.proceso, proceso);
  proceso.kill();
});

test('explica cómo instalar cloudflared cuando no está disponible', async () => {
  const proceso = procesoTunel();
  const espera = iniciarTunel({
    spawnProceso: () => {
      queueMicrotask(() => proceso.emit('error', { code: 'ENOENT' }));
      return /** @type {import('node:child_process').ChildProcess} */ (
        /** @type {unknown} */ (proceso)
      );
    },
    escribirSalida: () => true,
    escribirError: () => true,
    esperaMs: 1000,
  });
  await assert.rejects(espera, /winget install --id Cloudflare\.cloudflared/);
});

test('el comando de compilación conserva el ejecutable de pnpm que inició el proceso', () => {
  const anterior = process.env.npm_execpath;
  try {
    process.env.npm_execpath = 'C:/herramientas/pnpm.cjs';
    assert.deepEqual(comandoPnpm(), {
      comando: process.execPath,
      argumentos: ['C:/herramientas/pnpm.cjs', 'android:debug'],
    });
  } finally {
    if (anterior === undefined) delete process.env.npm_execpath;
    else process.env.npm_execpath = anterior;
  }
});

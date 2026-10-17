import { servirAppPrueba } from './servidor-app-prueba.mjs';

const argumentos = process.argv.slice(2);
if (argumentos[0] === '--help') {
  console.log(
    'Uso: node scripts/preview-pwa.mjs [--port 8100]. Sirve el build y reenvía /api/v1 a 127.0.0.1:3000.',
  );
} else {
  if (
    argumentos.length &&
    (argumentos.length !== 2 ||
      argumentos[0] !== '--port' ||
      !/^\d{1,5}$/.test(argumentos[1] ?? ''))
  )
    throw new Error('Usa --help para consultar las opciones.');
  const puerto = argumentos[1] ? Number(argumentos[1]) : 8100;
  if (puerto < 1024 || puerto > 65535) throw new Error('El puerto debe estar entre 1024 y 65535.');
  const servidor = await servirAppPrueba('http://127.0.0.1:3000', { puerto });
  console.log(
    `PWA local: http://localhost:${puerto}. Detén con Ctrl+C. Los cambios necesitan un build nuevo.`,
  );
  let cerrando = false;
  const cerrar = async () => {
    if (cerrando) return;
    cerrando = true;
    await servidor.cerrar();
  };
  process.once('SIGINT', () => {
    void cerrar();
  });
  process.once('SIGTERM', () => {
    void cerrar();
  });
}

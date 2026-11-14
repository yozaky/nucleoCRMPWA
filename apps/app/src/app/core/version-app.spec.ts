import { compararVersionesApp, esVersionApp } from 'shared';
import { describe, expect, it } from 'vitest';
import { version } from '../../../package.json';

// La guardia del servidor compara la cabecera X-App-Version con MIN_APP_VERSION:
// una versión 0.0.0 o inválida retiraría el acceso de todos los clientes al subir
// el mínimo. api-context.ts envía exactamente esta versión del paquete.
describe('versión de la aplicación en X-App-Version', () => {
  it('es una versión estable, posterior a la primera, que el servidor puede exigir', () => {
    expect(esVersionApp(version)).toBe(true);
    expect(compararVersionesApp(version, '1.0.0')).toBeGreaterThanOrEqual(0);
  });
});

export function origenNativo(configuracion: unknown): string {
  const valor =
    typeof configuracion === 'object' && configuracion !== null && 'apiOrigin' in configuracion
      ? configuracion.apiOrigin
      : null;
  try {
    if (typeof valor !== 'string') throw new Error();
    const url = new URL(valor);
    if (
      url.protocol !== 'https:' ||
      valor !== url.origin ||
      url.username ||
      url.password ||
      url.origin === 'https://localhost'
    )
      throw new Error();
    return url.origin;
  } catch {
    throw new Error('Falta configurar el servidor HTTPS de Android. Revisa apps/app/ANDROID.md.');
  }
}

export function leerConfiguracionNativa(): unknown {
  return (globalThis as typeof globalThis & { NUCLEO_CONFIG?: unknown }).NUCLEO_CONFIG;
}

export function fcmNativoConfigurado(configuracion = leerConfiguracionNativa()): boolean {
  return (
    typeof configuracion === 'object' &&
    configuracion !== null &&
    'fcm' in configuracion &&
    configuracion.fcm === true
  );
}

export function googleClientIdNativo(configuracion = leerConfiguracionNativa()): string {
  if (
    typeof configuracion === 'object' &&
    configuracion !== null &&
    'googleClientId' in configuracion &&
    typeof configuracion.googleClientId === 'string'
  ) {
    return configuracion.googleClientId.trim();
  }
  return '';
}

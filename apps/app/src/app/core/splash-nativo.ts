import { Capacitor } from '@capacitor/core';

async function cargarSplash() {
  const { SplashScreen } = await import('@capacitor/splash-screen');
  return (duracion: number) => SplashScreen.hide({ fadeOutDuration: duracion });
}

/** No retrasa el arranque si el puente no responde; el sistema también tiene cierre automático. */
export async function retirarSplash(
  nativo = Capacitor.isNativePlatform(),
  reducirMovimiento = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false,
  cargar = cargarSplash,
): Promise<void> {
  if (!nativo) return;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      cargar().then((retirar) => retirar(reducirMovimiento ? 0 : 150)),
      new Promise<void>((resolve) => {
        timer = setTimeout(resolve, 1000);
      }),
    ]);
  } catch {
    // El cierre automático configurado en Capacitor queda como respaldo.
  } finally {
    clearTimeout(timer);
  }
}

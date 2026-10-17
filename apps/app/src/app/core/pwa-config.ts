import { isDevMode } from '@angular/core';
import { Capacitor } from '@capacitor/core';

export function habilitarPwa(
  desarrollo = isDevMode(),
  nativo = Capacitor.isNativePlatform(),
): boolean {
  return !desarrollo && !nativo;
}

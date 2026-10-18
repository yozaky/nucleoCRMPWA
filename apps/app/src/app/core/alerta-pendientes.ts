import type { Injector } from '@angular/core';
import { AlertController } from '@ionic/angular';

/** Mantiene la implementación del modal fuera del JavaScript inicial. */
export function crearAlertaPendientes(
  injector: Injector,
  opciones: Parameters<AlertController['create']>[0],
) {
  return injector.get(AlertController).create(opciones);
}

import { type EnvironmentProviders, inject, makeEnvironmentProviders } from '@angular/core';
import { DatosDispositivoService } from './datos-dispositivo.service.js';
import { PendientesService } from './pendientes.service.js';
import { errorAlmacenLocal } from './error-almacen-local.js';
import { ApiError } from './api-error.js';
import type { OpcionesLimpiezaLocal } from '../data/base-local.js';
import { PERMITIR_RECARGA_PWA } from './actualizacion-pwa.service.js';
import { LIMPIAR_PDF_NATIVOS } from './pdf-nativo.js';
import { PushNativoService } from './push-nativo.service.js';
import {
  LIMPIAR_DATOS_SESION,
  PERMITIR_CIERRE_SESION,
  PREPARAR_DATOS_SESION,
  RESTAURAR_DATOS_SESION,
} from './session.service.js';

export function proveerDatosSesion(): EnvironmentProviders {
  return makeEnvironmentProviders([
    {
      provide: PREPARAR_DATOS_SESION,
      useFactory: () => {
        const datos = inject(DatosDispositivoService);
        return async (
          ...entrada: Parameters<import('../data/datos-sesion.js').DatosSesion['preparar']>
        ) => {
          await (await datos.abrir()).preparar(...entrada);
        };
      },
    },
    {
      provide: LIMPIAR_DATOS_SESION,
      useFactory: () => {
        const datos = inject(DatosDispositivoService);
        const limpiarPdf = inject(LIMPIAR_PDF_NATIVOS);
        const push = inject(PushNativoService);
        return async (opciones?: OpcionesLimpiezaLocal) => {
          try {
            if (opciones?.sinPendientes) await (await datos.abrir()).limpiar(opciones);
            const resultados = await Promise.allSettled([
              limpiarPdf(),
              push.retirar(),
              ...(opciones?.sinPendientes
                ? []
                : [(async () => (await datos.abrir()).limpiar(opciones))()]),
            ]);
            for (const resultado of resultados)
              if (resultado.status === 'rejected') throw resultado.reason;
          } catch (error) {
            if (error instanceof ApiError && error.code === 'ESTADO_INVALIDO') throw error;
            throw errorAlmacenLocal(error, 'limpieza');
          }
        };
      },
    },
    {
      provide: RESTAURAR_DATOS_SESION,
      useFactory: () => {
        const datos = inject(DatosDispositivoService);
        return async () => (await datos.abrir()).restaurarLectura();
      },
    },
    {
      provide: PERMITIR_CIERRE_SESION,
      useFactory: () => {
        const pendientes = inject(PendientesService);
        return () => pendientes.permitir('cerrar');
      },
    },
    {
      provide: PERMITIR_RECARGA_PWA,
      useFactory: () => {
        const pendientes = inject(PendientesService);
        return () => pendientes.permitir('recargar');
      },
    },
  ]);
}

import { Dexie, liveQuery } from 'dexie';
import type { BaseLocal } from '../data/base-local.js';
import type { ContextoLocal } from '../data/modelos-locales.js';
import { MotorSync } from './motor-sync.js';
import type { ControlMotorSync } from './motor-sync.js';
import type { TransporteSync } from './transporte-sync.js';
export { solicitarPersistencia } from '../data/base-local.js';

export interface ResumenColaSync {
  readonly ordenes: readonly number[];
  readonly pendientes: number;
  readonly enviando: number;
  readonly errores: number;
}

/** Consulta solo llaves y contadores; no carga propuestas ni datos personales en el observador. */
export function observarCola(
  base: BaseLocal,
  contexto: ContextoLocal,
  siguiente: (resumen: ResumenColaSync) => void,
  error: () => void,
): () => void {
  const suscripcion = liveQuery(() =>
    base.transaction('r', base.meta, base.outbox, async () => {
      await base.comprobarContexto(contexto);
      const grupos = await Promise.all(
        (['pendiente', 'sincronizando', 'error'] as const).map((estado) =>
          base.outbox
            .where('[empresa_id+estado+orden]')
            .between(
              [contexto.empresa_id, estado, Dexie.minKey],
              [contexto.empresa_id, estado, Dexie.maxKey],
            )
            .primaryKeys(),
        ),
      );
      return {
        ordenes: grupos.flat().sort((a, b) => a - b),
        pendientes: grupos[0]?.length ?? 0,
        enviando: grupos[1]?.length ?? 0,
        errores: grupos[2]?.length ?? 0,
      };
    }),
  ).subscribe({ next: siguiente, error });
  return () => suscripcion.unsubscribe();
}

export function crearMotor(
  base: BaseLocal,
  contexto: ContextoLocal,
  transporte: TransporteSync,
  control: ControlMotorSync,
) {
  return new MotorSync(base, contexto, transporte, control);
}

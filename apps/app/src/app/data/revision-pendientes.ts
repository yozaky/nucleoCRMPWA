import { Dexie, liveQuery } from 'dexie';
import { BaseLocal } from './base-local.js';
import type { ContextoLocal, OperacionLocal } from './modelos-locales.js';

export interface PendienteRevision {
  readonly orden: number;
  readonly op_id: string;
  readonly titulo: string;
  readonly fecha: string | null;
  readonly motivo: string;
  readonly reintentable: boolean;
}
export interface PaginaRevision {
  readonly filas: readonly PendienteRevision[];
  readonly siguiente: number | null;
}
function resumir(op: OperacionLocal): PendienteRevision {
  const incidencia = op.incidencia;
  let motivo = 'El servidor no aceptó este cambio. Revisa los datos y tu acceso.';
  if (incidencia?.tipo === 'transitorio')
    motivo = 'No se pudo confirmar el envío después de varios intentos. Puedes volver a intentar.';
  else if (incidencia?.tipo === 'conflicto')
    motivo =
      'El registro cambió en otro dispositivo. Se conserva la copia del servidor y tu propuesta.';
  else if (incidencia?.code === 'LIMITE_DEL_PLAN') {
    motivo =
      'Se alcanzó un límite del plan. Pide al dueño revisar el uso antes de volver a capturar.';
    if (Number.isSafeInteger(incidencia.usado) && Number.isSafeInteger(incidencia.maximo))
      motivo += ` Uso: ${incidencia.usado}. Máximo: ${incidencia.maximo}.`;
  } else if (incidencia?.code === 'SIN_PERMISO' || incidencia?.code === 'CAPACIDAD_NO_DISPONIBLE')
    motivo = 'Tu acceso o plan no permite este cambio. Pide al dueño revisar tu acceso.';
  else if (incidencia?.code === 'VALIDACION')
    motivo = 'Los datos necesitan una corrección. Revisa el registro antes de volver a capturar.';
  const titulos: Record<string, string> = {
    'cliente.crear': 'Crear cliente',
    'cliente.actualizar': 'Editar cliente',
    'cliente.eliminar': 'Eliminar cliente',
    'contacto.crear': 'Crear contacto',
    'contacto.actualizar': 'Editar contacto',
    'contacto.eliminar': 'Eliminar contacto',
    'direccion.crear': 'Crear dirección',
    'direccion.actualizar': 'Editar dirección',
    'direccion.eliminar': 'Eliminar dirección',
    'etiqueta.crear': 'Crear etiqueta',
    'etiqueta.actualizar': 'Editar etiqueta',
    'etiqueta.eliminar': 'Retirar etiqueta',
    'cliente_etiqueta.asignar': 'Asignar etiqueta',
    'cliente_etiqueta.reactivar': 'Reactivar etiqueta del cliente',
    'cliente_etiqueta.eliminar': 'Retirar etiqueta del cliente',
  };
  return {
    orden: op.orden ?? 0,
    op_id: op.op_id,
    titulo: titulos[op.tipo] ?? 'Cambio guardado',
    fecha: Number.isFinite(Date.parse(op.creada_en)) ? op.creada_en : null,
    motivo,
    reintentable:
      ['cliente', 'contacto', 'direccion', 'etiqueta', 'cliente_etiqueta'].includes(op.entidad) &&
      incidencia?.tipo === 'transitorio',
  };
}

/** La bandeja solo recibe resúmenes: las propuestas conservadas nunca salen de esta capa. */
export class RevisionPendientes {
  private readonly contexto: ContextoLocal;
  constructor(
    private readonly base: BaseLocal,
    contexto: ContextoLocal,
    private readonly vigente: () => boolean = () => true,
  ) {
    this.contexto = Object.freeze({ ...contexto });
  }
  async listar(desde = 0): Promise<PaginaRevision> {
    if (!Number.isSafeInteger(desde) || desde < 0) throw new Error('Cursor de revisión inválido.');
    return this.base.transaction('r', this.base.meta, this.base.outbox, async () => {
      await this.base.comprobarContexto(this.contexto);
      if (!this.vigente()) throw new Error('El acceso a los datos cambió.');
      const filas = await this.base.outbox
        .where('[empresa_id+estado+orden]')
        .between(
          [this.contexto.empresa_id, 'error', desde],
          [this.contexto.empresa_id, 'error', Dexie.maxKey],
          false,
          true,
        )
        .limit(51)
        .toArray();
      if (!this.vigente()) throw new Error('El acceso a los datos cambió.');
      return {
        filas: filas.slice(0, 50).map(resumir),
        siguiente: filas.length > 50 ? (filas[49]?.orden ?? null) : null,
      };
    });
  }
  observar(
    desde: number,
    siguiente: (pagina: PaginaRevision) => void,
    error: () => void,
  ): () => void {
    const sub = liveQuery(() => this.listar(desde)).subscribe({ next: siguiente, error });
    return () => sub.unsubscribe();
  }
  async reintentar(orden: number, op_id: string): Promise<boolean> {
    return this.base.transaction('rw', this.base.meta, this.base.outbox, async () => {
      await this.base.comprobarContexto(this.contexto);
      const op = await this.base.outbox.get(orden);
      if (
        !this.vigente() ||
        !op ||
        op.empresa_id !== this.contexto.empresa_id ||
        op.op_id !== op_id ||
        op.estado !== 'error' ||
        !['cliente', 'contacto', 'direccion', 'etiqueta', 'cliente_etiqueta'].includes(
          op.entidad,
        ) ||
        op.incidencia?.tipo !== 'transitorio' ||
        (await this.base.meta.get('sync:envio'))
      )
        return false;
      if (!this.vigente()) return false;
      const nueva = { ...op, estado: 'pendiente' as const, intentos: 0 };
      delete nueva.incidencia;
      await this.base.outbox.put(nueva);
      return true;
    });
  }
}

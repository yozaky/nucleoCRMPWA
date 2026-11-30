import { Dexie, liveQuery } from 'dexie';
import { BaseLocal } from './base-local.js';
import type { ContextoLocal, OperacionLocal } from './modelos-locales.js';
import { ReglasCrmLocales } from './reglas-crm-locales.js';
import { AccesoCotizacionesLocal } from './acceso-cotizaciones-local.js';
import { AccesoPedidosLocal } from './acceso-pedidos-local.js';
import { AccesoNotasVentaLocal } from './acceso-notas-venta-local.js';
import { AccesoPagosLocal } from './acceso-pagos-local.js';
import { TEXTOS_INTERFAZ } from '../core/textos-interfaz.js';
import type { RequisitoAcceso } from '../core/acceso.service.js';
import { leerSesionGuardada } from './lectura-sesion.js';
import {
  compararImportes,
  crearId,
  cotizacionDatosOperacionSchema,
  cotizacionCopiaSyncSchema,
  pedidoDatosOperacionSchema,
  pedidoCopiaSyncSchema,
  notaVentaOperacionSyncSchema,
  notaVentaCopiaSyncSchema,
  conservaOrigenNotaVenta,
  notaVentaEmitirOperacionSyncSchema,
  pagoOperacionSyncSchema,
  pagoCopiaSyncSchema,
} from 'shared';
const ENTIDADES_REINTENTABLES = [
  'cliente',
  'contacto',
  'direccion',
  'etiqueta',
  'cliente_etiqueta',
  'nota',
  'actividad',
  'tarea',
  'oportunidad',
  'cotizacion',
  'pedido',
  'nota_venta',
  'pago',
];

export interface PendienteRevision {
  readonly orden: number;
  readonly op_id: string;
  readonly titulo: string;
  readonly fecha: string | null;
  readonly motivo: string;
  readonly reintentable: boolean;
  readonly requiereNuevaClave: boolean;
  readonly acceso: RequisitoAcceso;
}
export interface PaginaRevision {
  readonly filas: readonly PendienteRevision[];
  readonly siguiente: number | null;
}

function rechazoDelPlan(op: OperacionLocal): boolean {
  return (
    op.incidencia?.tipo === 'rechazo' &&
    ['CAPACIDAD_NO_DISPONIBLE', 'LIMITE_DEL_PLAN'].includes(op.incidencia.code)
  );
}

function requisito(op: OperacionLocal): RequisitoAcceso {
  switch (op.entidad) {
    case 'cotizacion':
    case 'pedido':
      return { permiso: 'ventas.cotizar', capacidad: 'ventas', escritura: true };
    case 'nota_venta':
      return { permiso: 'ventas.emitir', capacidad: 'ventas', escritura: true };
    case 'pago':
      return { permiso: 'cobranza.cobrar', capacidad: 'ventas', escritura: true };
    case 'tarea':
      return { permiso: 'crm.tareas', capacidad: 'crm_avanzado', escritura: true };
    case 'oportunidad':
      return { permiso: 'crm.oportunidades', capacidad: 'crm_avanzado', escritura: true };
    default:
      return { permiso: 'clientes.editar', capacidad: 'crm', escritura: true };
  }
}

function resumir(op: OperacionLocal): PendienteRevision {
  const incidencia = op.incidencia;
  const requiereNuevaClave = rechazoDelPlan(op);
  let motivo = 'El servidor no aceptó este cambio. Revisa los datos y tu acceso.';
  if (incidencia?.tipo === 'transitorio')
    motivo = 'No se pudo confirmar el envío después de varios intentos. Puedes volver a intentar.';
  else if (incidencia?.tipo === 'conflicto')
    motivo =
      'El registro cambió en otro dispositivo. Se conserva la copia del servidor y tu propuesta.';
  else if (incidencia?.code === 'LIMITE_DEL_PLAN') {
    motivo =
      'Se alcanzó un límite del plan. Pide al dueño revisar el uso antes de volver a enviar.';
    if (Number.isSafeInteger(incidencia.usado) && Number.isSafeInteger(incidencia.maximo))
      motivo += ` Uso: ${incidencia.usado}. Máximo: ${incidencia.maximo}.`;
  } else if (incidencia?.code === 'SIN_PERMISO' || incidencia?.code === 'CAPACIDAD_NO_DISPONIBLE')
    motivo = 'Tu acceso o plan no permite este cambio. Pide al dueño revisar tu acceso.';
  else if (incidencia?.code === 'VALIDACION')
    motivo = 'Los datos necesitan una corrección. Revisa el registro antes de volver a capturar.';
  else if (incidencia?.code === 'ESTADO_INVALIDO' && op.tipo === 'nota_venta.emitir')
    motivo =
      'La nota no pudo emitirse. Revisa existencias, almacén y estado antes de volver a capturar.';
  else if (incidencia?.code === 'ESTADO_INVALIDO' && op.entidad === 'pago')
    motivo =
      'El cobro necesita revisión. Comprueba las notas y los saldos actuales. Se conserva la captura.';
  const titulos: Record<string, string> = {
    'cotizacion.crear': 'Crear cotización',
    'cotizacion.actualizar': 'Editar cotización',
    'pedido.crear': 'Crear pedido',
    'pedido.actualizar': 'Editar pedido',
    'nota_venta.crear': 'Crear nota de venta',
    'nota_venta.actualizar': 'Editar nota de venta',
    'nota_venta.emitir': 'Emitir nota de venta',
    'pago.registrar': TEXTOS_INTERFAZ.cobranza.registrar,
    'nota.crear': 'Crear nota',
    'actividad.crear': 'Registrar actividad',
    'tarea.crear': 'Crear tarea',
    'oportunidad.crear': 'Crear posible venta',
    'oportunidad.actualizar': 'Editar posible venta',
    'oportunidad.mover': 'Cambiar etapa de posible venta',
    'oportunidad.eliminar': 'Retirar posible venta',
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
    requiereNuevaClave,
    acceso: requisito(op),
    reintentable:
      ENTIDADES_REINTENTABLES.includes(op.entidad) &&
      (incidencia?.tipo === 'transitorio' || requiereNuevaClave) &&
      (op.entidad !== 'pago' || op.tipo === 'pago.registrar'),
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
  async reintentar(orden: number, op_id: string, accesoActualizado = false): Promise<boolean> {
    return this.base.transaction('rw', this.base.tables, async () => {
      await this.base.comprobarContexto(this.contexto);
      const op = await this.base.outbox.get(orden);
      const reemplazar = !!op && accesoActualizado && rechazoDelPlan(op);
      if (
        !this.vigente() ||
        !op ||
        op.empresa_id !== this.contexto.empresa_id ||
        op.op_id !== op_id ||
        op.estado !== 'error' ||
        !ENTIDADES_REINTENTABLES.includes(op.entidad) ||
        (op.incidencia?.tipo !== 'transitorio' && !reemplazar) ||
        (await this.base.meta.get('sync:envio'))
      )
        return false;
      if (reemplazar && !(await this.autorizarReemplazo(op))) return false;
      if (op.entidad === 'pago' || op.tipo === 'nota_venta.emitir') {
        if (!(await this.autorizarDinero(op, reemplazar)) || !this.vigente()) return false;
        await this.volverAEncolar(op, reemplazar);
        return true;
      }
      if (['nota', 'actividad', 'tarea', 'oportunidad'].includes(op.entidad)) {
        const reglas = new ReglasCrmLocales(this.base, this.contexto);
        const permiso =
          op.entidad === 'tarea'
            ? 'crm.tareas'
            : op.entidad === 'oportunidad'
              ? 'crm.oportunidades'
              : 'clientes.editar';
        try {
          const alcance = await reglas.autorizar(
            permiso,
            op.referencias?.find((r) => r.entidad === 'cliente')?.id,
          );
          if (alcance === 'propios' && op.entidad === 'oportunidad') {
            const fila = await this.base
              .entidad('oportunidad')
              .get([this.contexto.empresa_id, op.entidad_id]);
            const responsable = fila
              ? fila.datos.responsable_id
              : op.tipo === 'oportunidad.crear'
                ? op.datos['responsable_id'] === undefined
                  ? this.contexto.membresia_id
                  : op.datos['responsable_id']
                : null;
            if (responsable !== this.contexto.membresia_id) return false;
          }
          if (alcance === 'propios' && op.entidad === 'tarea') {
            const fila = await this.base
              .entidad('tarea')
              .get([this.contexto.empresa_id, op.entidad_id]);
            const asignada = fila
              ? fila.datos.asignada_a
              : op.tipo === 'tarea.crear'
                ? op.datos['asignada_a'] === undefined
                  ? this.contexto.membresia_id
                  : op.datos['asignada_a']
                : null;
            if (asignada !== this.contexto.membresia_id) return false;
          }
          const oportunidad = op.referencias?.find((r) => r.entidad === 'oportunidad');
          if (oportunidad) await reglas.oportunidad(oportunidad.id, null, permiso);
        } catch {
          return false;
        }
      }
      if (!this.vigente()) return false;
      if (op.entidad === 'cotizacion') {
        try {
          const reglas = new AccesoCotizacionesLocal(this.base, this.contexto);
          await reglas.autorizar();
          const captura = cotizacionDatosOperacionSchema.parse(op.datos).captura;
          await reglas.cliente(captura.cliente_id);
          if (captura.oportunidad_id)
            await reglas.oportunidad(captura.oportunidad_id, captura.cliente_id);
          const fila = await this.base
            .entidad('cotizacion')
            .get([this.contexto.empresa_id, op.entidad_id]);
          const copia = cotizacionCopiaSyncSchema.parse(fila?.datos);
          if (
            fila?.eliminado_en ||
            copia.estado !== 'borrador' ||
            copia.creado_por !== this.contexto.membresia_id ||
            (await this.base.remotos.get([this.contexto.empresa_id, 'cotizacion', op.entidad_id]))
              ?.accion === 'delete'
          )
            return false;
        } catch {
          return false;
        }
      }
      if (op.entidad === 'pedido') {
        try {
          const reglas = new AccesoPedidosLocal(this.base, this.contexto);
          const captura = pedidoDatosOperacionSchema.parse(op.datos).captura;
          const { perfil } = await reglas.cliente(captura.cliente_id);
          if (captura.direccion_entrega_id)
            await reglas.direccion(captura.direccion_entrega_id, captura.cliente_id);
          const fila = await this.base
            .entidad('pedido')
            .get([this.contexto.empresa_id, op.entidad_id]);
          const copia = pedidoCopiaSyncSchema.parse(fila?.datos);
          await reglas.cliente(copia.cliente_id);
          if (copia.direccion_entrega_id)
            await reglas.direccion(copia.direccion_entrega_id, copia.cliente_id);
          if (
            fila?.eliminado_en ||
            copia.estado !== 'borrador' ||
            copia.creado_por !== this.contexto.membresia_id ||
            (perfil.permisos.find((p) => p.clave === 'ventas.ver')?.alcance === 'propios' &&
              (copia.vendedor_id !== this.contexto.membresia_id ||
                (captura.vendedor_id === undefined ? copia.vendedor_id : captura.vendedor_id) !==
                  this.contexto.membresia_id)) ||
            (await this.base.remotos.get([this.contexto.empresa_id, 'pedido', op.entidad_id]))
              ?.accion === 'delete'
          )
            return false;
        } catch {
          return false;
        }
      }
      if (op.entidad === 'nota_venta') {
        try {
          const reglas = new AccesoNotasVentaLocal(this.base, this.contexto);
          const { op_id, tipo, entidad, entidad_id, base_version, datos, creada_en } = op;
          const {
            datos: { captura },
          } = notaVentaOperacionSyncSchema.parse({
            op_id,
            tipo,
            entidad,
            entidad_id,
            base_version,
            datos,
            creada_en,
          });
          const { perfil } = await reglas.cliente(captura.cliente_id);
          if (captura.almacen_id) await reglas.almacen(captura.almacen_id);
          const fila = await this.base
            .entidad('nota_venta')
            .get([this.contexto.empresa_id, op.entidad_id]);
          const copia = notaVentaCopiaSyncSchema.parse(fila?.datos);
          await reglas.cliente(copia.cliente_id);
          if (copia.almacen_id) await reglas.almacen(copia.almacen_id);
          if (
            fila?.eliminado_en ||
            copia.id !== op.entidad_id ||
            copia.empresa_id !== this.contexto.empresa_id ||
            copia.estado !== 'borrador' ||
            copia.creado_por !== this.contexto.membresia_id ||
            !conservaOrigenNotaVenta(copia, captura) ||
            (perfil.permisos.some(
              (p) => ['ventas.ver', 'ventas.emitir'].includes(p.clave) && p.alcance === 'propios',
            ) &&
              (copia.vendedor_id !== this.contexto.membresia_id ||
                (captura.vendedor_id === undefined ? copia.vendedor_id : captura.vendedor_id) !==
                  this.contexto.membresia_id)) ||
            (await this.base.remotos.get([this.contexto.empresa_id, 'nota_venta', op.entidad_id]))
              ?.accion === 'delete'
          )
            return false;
        } catch {
          return false;
        }
      }
      if (!this.vigente()) return false;
      await this.volverAEncolar(op, reemplazar);
      return true;
    });
  }

  private async autorizarReemplazo(op: OperacionLocal): Promise<boolean> {
    const guardada = leerSesionGuardada((await this.base.meta.get('sesion:lectura'))?.valor);
    const acceso = requisito(op);
    const c = this.contexto;
    if (
      !guardada ||
      guardada.huella !== (await this.base.meta.get('sync:acceso'))?.valor ||
      guardada.epoca !== c.epoca ||
      guardada.lectura.empresa.id !== c.empresa_id ||
      guardada.lectura.usuario.id !== c.usuario_id ||
      guardada.lectura.membresia.id !== c.membresia_id ||
      guardada.lectura.modo !== 'escritura' ||
      !guardada.lectura.permisos.some((p) => p.clave === acceso.permiso) ||
      !acceso.capacidad ||
      !guardada.lectura.capacidades.includes(acceso.capacidad)
    )
      return false;
    const remoto = await this.base.remotos.get([c.empresa_id, op.entidad, op.entidad_id]);
    if ((remoto?.version ?? null) !== op.base_version || remoto?.accion === 'delete') return false;
    if (acceso.permiso === 'clientes.editar') {
      const cliente =
        op.entidad === 'cliente' && op.base_version !== null
          ? op.entidad_id
          : op.referencias?.find((r) => r.entidad === 'cliente')?.id;
      try {
        await new ReglasCrmLocales(this.base, c).autorizar('clientes.editar', cliente);
      } catch {
        return false;
      }
    }
    return true;
  }

  private async volverAEncolar(op: OperacionLocal, reemplazar: boolean): Promise<void> {
    const nueva = { ...op, estado: 'pendiente' as const, intentos: 0 };
    delete nueva.incidencia;
    if (reemplazar) {
      nueva.op_id = crearId();
      nueva.reemplaza_op_id = op.op_id;
      await this.base.outbox
        .where('empresa_id')
        .equals(op.empresa_id)
        .filter((fila) => fila.depende_de === op.op_id)
        .modify({ depende_de: nueva.op_id });
    }
    await this.base.outbox.put(nueva);
  }

  private async autorizarDinero(op: OperacionLocal, reemplazar: boolean): Promise<boolean> {
    const { op_id, tipo, entidad, entidad_id, base_version, datos, creada_en } = op;
    const wire = { op_id, tipo, entidad, entidad_id, base_version, datos, creada_en };
    try {
      if (entidad === 'pago') {
        const e = pagoOperacionSyncSchema.parse(wire);
        if (e.tipo !== 'pago.registrar') return false;
        const acceso = new AccesoPagosLocal(this.base, this.contexto);
        await acceso.cliente(e.datos.captura.cliente_id);
        if (reemplazar)
          for (const aplicacion of e.datos.captura.aplicaciones) {
            const nota = await acceso.nota(aplicacion.nota_venta_id, e.datos.captura.cliente_id);
            if (compararImportes(aplicacion.monto_aplicado, nota.saldo) > 0) return false;
          }
        const fila = await this.base.entidad('pago').get([this.contexto.empresa_id, entidad_id]);
        if (fila) {
          const copia = pagoCopiaSyncSchema.parse(fila.datos);
          if (
            fila.eliminado_en ||
            copia.empresa_id !== this.contexto.empresa_id ||
            copia.id !== entidad_id ||
            copia.cliente_id !== e.datos.captura.cliente_id ||
            copia.creado_por !== this.contexto.membresia_id
          )
            return false;
        }
        // No recalcular contra saldo local: el primer envío pudo haberse aplicado.
        return (
          (await this.base.remotos.get([this.contexto.empresa_id, 'pago', entidad_id]))?.accion !==
          'delete'
        );
      }
      notaVentaEmitirOperacionSyncSchema.parse(wire);
      const fila = await this.base
        .entidad('nota_venta')
        .get([this.contexto.empresa_id, entidad_id]);
      const copia = notaVentaCopiaSyncSchema.parse(fila?.datos),
        acceso = new AccesoNotasVentaLocal(this.base, this.contexto);
      const { perfil } = await acceso.cliente(copia.cliente_id);
      if (
        !fila ||
        fila.eliminado_en ||
        copia.id !== entidad_id ||
        copia.empresa_id !== this.contexto.empresa_id ||
        copia.creado_por !== this.contexto.membresia_id ||
        (reemplazar && copia.estado !== 'borrador') ||
        op.referencias?.find((r) => r.entidad === 'cliente')?.id !== copia.cliente_id ||
        (perfil.permisos.some(
          (p) => ['ventas.ver', 'ventas.emitir'].includes(p.clave) && p.alcance === 'propios',
        ) &&
          copia.vendedor_id !== this.contexto.membresia_id) ||
        (await this.base.remotos.get([this.contexto.empresa_id, 'nota_venta', entidad_id]))
          ?.accion === 'delete'
      )
        return false;
      return true;
    } catch {
      return false;
    }
  }
}

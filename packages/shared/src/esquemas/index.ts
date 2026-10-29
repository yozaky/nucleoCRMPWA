import type { z } from 'zod';
import * as identidad from './identidad.js';
import * as crm from './crm-catalogo.js';
import * as ventas from './ventas.js';
import * as transversales from './transversales.js';

export * from './base.js';
export * from './notificaciones.js';
export * from './identidad.js';
export * from './planes.js';
export * from './usuarios.js';
export * from './crm-catalogo.js';
export * from './catalogos.js';
export * from './clientes.js';
export * from './contactos.js';
export * from './notas.js';
export * from './pipeline.js';
export * from './oportunidades.js';
export * from './tareas.js';
export * from './actividades.js';
export * from './plantillas-mensaje.js';
export * from './direcciones.js';
export * from './etiquetas.js';
export * from './cliente-etiquetas.js';
export * from './importaciones.js';
export * from './ventas.js';
export * from './cotizaciones.js';
export * from './transversales.js';
export * from './sync.js';

/** Contratos públicos del modelo; las columnas secretas se quedan en la API. */
export const ESQUEMAS_ENTIDAD = {
  usuario: identidad.usuarioSchema,
  empresa: identidad.empresaSchema,
  rol: identidad.rolSchema,
  permiso: identidad.permisoSchema,
  rol_permiso: identidad.rolPermisoSchema,
  membresia: identidad.membresiaSchema,
  invitacion: identidad.invitacionSchema,
  sesion: identidad.sesionSchema,
  dispositivo: identidad.dispositivoSchema,
  push_suscripcion: identidad.pushSuscripcionSchema,
  mfa_metodo: identidad.mfaMetodoSchema,
  plan: identidad.planSchema,
  capacidad: identidad.capacidadSchema,
  plan_capacidad: identidad.planCapacidadSchema,
  plan_limite: identidad.planLimiteSchema,
  suscripcion: identidad.suscripcionSchema,
  suscripcion_ajuste: identidad.suscripcionAjusteSchema,
  cobro_suscripcion: identidad.cobroSuscripcionSchema,
  uso_empresa: identidad.usoEmpresaSchema,
  cliente: crm.clienteSchema,
  contacto: crm.contactoSchema,
  direccion: crm.direccionSchema,
  etiqueta: crm.etiquetaSchema,
  cliente_etiqueta: crm.clienteEtiquetaSchema,
  pipeline_etapa: crm.pipelineEtapaSchema,
  oportunidad: crm.oportunidadSchema,
  tarea: crm.tareaSchema,
  nota: crm.notaSchema,
  actividad: crm.actividadSchema,
  plantilla_mensaje: crm.plantillaMensajeSchema,
  importacion: crm.importacionSchema,
  importacion_error: crm.importacionErrorSchema,
  categoria_producto: crm.categoriaProductoSchema,
  unidad_medida: crm.unidadMedidaSchema,
  impuesto: crm.impuestoSchema,
  producto: crm.productoSchema,
  almacen: crm.almacenSchema,
  existencia: crm.existenciaSchema,
  movimiento_inventario: crm.movimientoInventarioSchema,
  serie_folio: ventas.serieFolioSchema,
  cotizacion: ventas.cotizacionSchema,
  cotizacion_partida: ventas.cotizacionPartidaSchema,
  pedido: ventas.pedidoSchema,
  pedido_partida: ventas.pedidoPartidaSchema,
  nota_venta: ventas.notaVentaSchema,
  nota_venta_partida: ventas.notaVentaPartidaSchema,
  metodo_pago: ventas.metodoPagoSchema,
  pago: ventas.pagoSchema,
  pago_aplicacion: ventas.pagoAplicacionSchema,
  recordatorio_cobro: ventas.recordatorioCobroSchema,
  config_cobranza: ventas.configCobranzaSchema,
  archivo: transversales.archivoSchema,
  adjunto: transversales.adjuntoSchema,
  bitacora_auditoria: transversales.bitacoraAuditoriaSchema,
  notificacion: transversales.notificacionSchema,
  operacion_sync: transversales.operacionSyncSchema,
  aviso_privacidad_version: transversales.avisoPrivacidadVersionSchema,
  consentimiento: transversales.consentimientoSchema,
  solicitud_arco: transversales.solicitudArcoSchema,
  exportacion: transversales.exportacionSchema,
  incidente_seguridad: transversales.incidenteSeguridadSchema,
} as const;

export type Entidad = keyof typeof ESQUEMAS_ENTIDAD;
export type DatosEntidad<T extends Entidad> = z.infer<(typeof ESQUEMAS_ENTIDAD)[T]>;

export * from './pedidos.js';
export * from './notas-venta.js';
export * from './cotizacion-sync.js';
export * from './pedido-sync.js';

export * from './nota-venta-sync.js';
export * from './pagos.js';
export * from './pago-sync.js';
export * from './recordatorios-cobro.js';
export * from './cobranza.js';
export * from './panel.js';
export * from './aviso-negocio.js';
export * from './privacidad-cliente.js';
export * from './arco.js';
export * from './acceso-datos.js';
export * from './conservacion.js';
export * from './incidentes.js';
export * from './admin.js';

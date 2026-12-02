export const ROLES = ['dueno', 'vendedor', 'caja_almacen', 'contador'] as const;
export const ALCANCES = ['todos', 'propios'] as const;
export const PERMISOS = [
  'clientes.ver',
  'clientes.editar',
  'importar.ejecutar',
  'datos.exportar',
  'crm.oportunidades',
  'crm.tareas',
  'ventas.ver',
  'ventas.cotizar',
  'ventas.emitir',
  'cobranza.cobrar',
  'cobranza.ver',
  'ventas.cancelar',
  'cobranza.cancelar',
  'costos.ver',
  'inventario.ver',
  'inventario.mover',
  'panel.ver',
  'usuarios.administrar',
  'plan.administrar',
  'privacidad.administrar',
  'bitacora.ver',
] as const;
export const CAPACIDADES = [
  'crm',
  'ventas',
  'inventario',
  'crm_avanzado',
  'cotizacion_pdf',
  'importar_excel',
  'panel',
  'contador',
  'soporte_prioritario',
  'datos_cfdi',
] as const;
export const MODULOS = ['crm', 'ventas', 'inventario'] as const;
// Los valores efectivos provienen de la suscripción en la base, nunca de esta lista.
export const LIMITES = ['usuarios', 'clientes', 'productos', 'archivos_mb'] as const;
export const PLANES = ['gratis', 'inicio', 'negocio', 'crece'] as const;
export const CODIGOS_ERROR = [
  'VALIDACION',
  'NO_AUTENTICADO',
  'SIN_PERMISO',
  'NO_ENCONTRADO',
  'CAPACIDAD_NO_DISPONIBLE',
  'LIMITE_DEL_PLAN',
  'VERSION_CONFLICT',
  'ESTADO_INVALIDO',
  'ACTUALIZAR_APP',
  'LIMITE_DE_PETICIONES',
  'ERROR_INTERNO',
] as const;
export const ESTADOS_COTIZACION = [
  'borrador',
  'enviada',
  'aceptada',
  'rechazada',
  'vencida',
  'convertida',
] as const;
export const ESTADOS_PEDIDO = [
  'borrador',
  'confirmado',
  'parcial',
  'surtido',
  'cancelado',
] as const;
export const ESTADOS_NOTA_VENTA = ['borrador', 'emitida', 'cancelada'] as const;
export const ESTADOS_COBRO = ['pendiente', 'parcial', 'pagada', 'vencida'] as const;
export const ESTADOS_PAGO = ['aplicado', 'cancelado'] as const;
export const ESTADOS_SUSCRIPCION = [
  'prueba',
  'activa',
  'en_gracia',
  'vencida',
  'cancelada',
] as const;
export const ESTADOS_MEMBRESIA = ['invitada', 'activa', 'suspendida', 'baja'] as const;
export const CICLOS_CLIENTE = ['prospecto', 'cliente', 'inactivo'] as const;
export const TIPOS_CLIENTE = ['persona', 'empresa'] as const;
export const ESTADOS_TAREA = ['pendiente', 'hecha', 'cancelada'] as const;
export const PRIORIDADES = ['baja', 'media', 'alta'] as const;
export const TIPOS_MOVIMIENTO = [
  'entrada',
  'salida',
  'ajuste',
  'merma',
  'devolucion',
  'inventario_inicial',
] as const;
export const METODOS_PAGO = [
  'efectivo',
  'transferencia',
  'tarjeta',
  'deposito',
  'cheque',
  'otro',
] as const;
export const IMPUESTOS = ['iva_16', 'iva_8', 'iva_0', 'exento'] as const;
export const TIPOS_DOCUMENTO = ['cotizacion', 'pedido', 'nota_venta', 'recibo'] as const;
export const ZONA_HORARIA_PREDETERMINADA = 'America/Mexico_City';
export const MONEDA = 'MXN';
export const MONEDAS_NEGOCIO = ['MXN', 'USD', 'EUR'] as const;
export type MonedaNegocio = (typeof MONEDAS_NEGOCIO)[number];
export const IDIOMA = 'es-MX';
export const MAX_OPERACIONES_SYNC = 50;
export type Rol = (typeof ROLES)[number];
export type Permiso = (typeof PERMISOS)[number];
export type Capacidad = (typeof CAPACIDADES)[number];
export type Limite = (typeof LIMITES)[number];
export type TipoDocumento = (typeof TIPOS_DOCUMENTO)[number];

/** El límite nulo permite crecimiento sin un máximo; bajar de plan no elimina datos. */
export function cabeEnLimite(usado: number, maximo: number | null, incremento = 1): boolean {
  if (
    !Number.isSafeInteger(usado) ||
    usado < 0 ||
    !Number.isSafeInteger(incremento) ||
    incremento < 0 ||
    (maximo !== null && (!Number.isSafeInteger(maximo) || maximo < 0))
  ) {
    throw new Error('El uso y el límite deben ser enteros no negativos.');
  }
  return maximo === null || BigInt(usado) + BigInt(incremento) <= BigInt(maximo);
}

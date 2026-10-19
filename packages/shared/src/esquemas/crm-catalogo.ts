import { Decimal } from 'decimal.js';
import { z } from 'zod';
import {
  CICLOS_CLIENTE,
  ESTADOS_TAREA,
  IMPUESTOS,
  PRIORIDADES,
  TIPOS_CLIENTE,
  TIPOS_MOVIMIENTO,
} from '../constantes.js';
import {
  camposEmpresa,
  camposEntidad,
  camposGlobal,
  camposMixtos,
  cantidadCeroSchema,
  cantidadConSignoSchema,
  correoSchema,
  cpSchema,
  enteroSchema,
  fechaHoraSchema,
  fechaSchema,
  idSchema,
  importeConSignoSchema,
  importeSchema,
  nombreSchema,
  rfcSchema,
  tasaSchema,
  telefonoSchema,
  textoSchema,
  versionSchema,
} from './base.js';

const colorSchema = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/, 'Usa un color hexadecimal de seis dígitos.');
const camposCliente = {
  tipo: z.enum(TIPOS_CLIENTE),
  nombre: nombreSchema,
  razon_social: nombreSchema.nullable(),
  rfc: rfcSchema.nullable(),
  regimen_fiscal: z
    .string()
    .regex(/^\d{3}$/)
    .nullable(),
  cp_fiscal: cpSchema.nullable(),
  uso_cfdi_defecto: z
    .string()
    .regex(/^[A-Z]{1,2}\d{2}$/)
    .nullable(),
  correo: correoSchema.nullable(),
  telefono: telefonoSchema.nullable(),
  whatsapp: telefonoSchema.nullable(),
  ciclo: z.enum(CICLOS_CLIENTE),
  responsable_id: idSchema.nullable(),
  limite_credito: importeSchema.nullable(),
  dias_credito: enteroSchema,
  acepta_contacto: z.boolean(),
};

export const clienteSchema = z.strictObject({
  ...camposEntidad,
  ...camposCliente,
  origen: z.enum(['manual', 'importacion']),
  saldo_cache: importeConSignoSchema,
  aviso_entregado_en: fechaHoraSchema.nullable(),
  bloqueado_en: fechaHoraSchema.nullable(),
  anonimizado_en: fechaHoraSchema.nullable(),
});
/** Proyección de consulta para caja; no concede campos ni comandos de edición. */
export const clienteConsultaSchema = clienteSchema.pick({
  id: true,
  nombre: true,
  telefono: true,
  saldo_cache: true,
});
export type ClienteConsulta = z.infer<typeof clienteConsultaSchema>;
export const clienteCrearSchema = z.strictObject({
  ...camposCliente,
  razon_social: camposCliente.razon_social.optional(),
  rfc: camposCliente.rfc.optional(),
  regimen_fiscal: camposCliente.regimen_fiscal.optional(),
  cp_fiscal: camposCliente.cp_fiscal.optional(),
  uso_cfdi_defecto: camposCliente.uso_cfdi_defecto.optional(),
  correo: camposCliente.correo.optional(),
  telefono: camposCliente.telefono.optional(),
  whatsapp: camposCliente.whatsapp.optional(),
  responsable_id: camposCliente.responsable_id.optional(),
  limite_credito: camposCliente.limite_credito.optional(),
  dias_credito: camposCliente.dias_credito.optional(),
  acepta_contacto: camposCliente.acepta_contacto.optional(),
});
export const clienteActualizarSchema = clienteCrearSchema
  .partial()
  .extend({ version: versionSchema });

const camposContacto = {
  cliente_id: idSchema,
  nombre: nombreSchema,
  puesto: nombreSchema.nullable(),
  correo: correoSchema.nullable(),
  telefono: telefonoSchema.nullable(),
  whatsapp: telefonoSchema.nullable(),
  es_principal: z.boolean(),
};
export const contactoSchema = z.strictObject({ ...camposEntidad, ...camposContacto });
export const contactoCrearSchema = z.strictObject({
  ...camposContacto,
  puesto: camposContacto.puesto.optional(),
  correo: camposContacto.correo.optional(),
  telefono: camposContacto.telefono.optional(),
  whatsapp: camposContacto.whatsapp.optional(),
});
export const contactoActualizarSchema = contactoCrearSchema
  .partial()
  .extend({ version: versionSchema });

const camposDireccion = {
  cliente_id: idSchema,
  tipo: z.enum(['fiscal', 'entrega']),
  calle: nombreSchema,
  num_exterior: z.string().max(40).nullable(),
  num_interior: z.string().max(40).nullable(),
  colonia: nombreSchema.nullable(),
  municipio: nombreSchema.nullable(),
  estado: nombreSchema.nullable(),
  cp: cpSchema.nullable(),
  referencias: textoSchema.nullable(),
};
export const direccionSchema = z.strictObject({ ...camposEntidad, ...camposDireccion });
export const direccionCrearSchema = z.strictObject({
  ...camposDireccion,
  num_exterior: camposDireccion.num_exterior.optional(),
  num_interior: camposDireccion.num_interior.optional(),
  colonia: camposDireccion.colonia.optional(),
  municipio: camposDireccion.municipio.optional(),
  estado: camposDireccion.estado.optional(),
  cp: camposDireccion.cp.optional(),
  referencias: camposDireccion.referencias.optional(),
});
export const direccionActualizarSchema = direccionCrearSchema
  .partial()
  .extend({ version: versionSchema });

export const etiquetaSchema = z.strictObject({
  ...camposEntidad,
  nombre: nombreSchema,
  color: colorSchema.nullable(),
});
export const etiquetaCrearSchema = z.strictObject({
  nombre: nombreSchema,
  color: colorSchema.nullable().optional(),
});
export const etiquetaActualizarSchema = etiquetaCrearSchema
  .partial()
  .extend({ version: versionSchema });
export const clienteEtiquetaSchema = z.strictObject({
  ...camposEntidad,
  cliente_id: idSchema,
  etiqueta_id: idSchema,
});
export const pipelineEtapaSchema = z.strictObject({
  ...camposEntidad,
  nombre: nombreSchema,
  orden: enteroSchema,
  probabilidad: z.int().min(0).max(100),
  tipo: z.enum(['abierta', 'ganada', 'perdida']),
});

const camposOportunidad = {
  cliente_id: idSchema,
  etapa_id: idSchema,
  responsable_id: idSchema.nullable(),
  titulo: nombreSchema,
  monto_estimado: importeSchema.nullable(),
  cierre_estimado: fechaSchema.nullable(),
  motivo_perdida: textoSchema.nullable(),
};
export const oportunidadSchema = z.strictObject({
  ...camposEntidad,
  ...camposOportunidad,
  cerrada_en: fechaHoraSchema.nullable(),
});
export const oportunidadCrearSchema = z.strictObject({
  ...camposOportunidad,
  responsable_id: camposOportunidad.responsable_id.optional(),
  monto_estimado: camposOportunidad.monto_estimado.optional(),
  cierre_estimado: camposOportunidad.cierre_estimado.optional(),
  motivo_perdida: camposOportunidad.motivo_perdida.optional(),
});
export const oportunidadActualizarSchema = oportunidadCrearSchema
  .partial()
  .extend({ version: versionSchema });

const camposTarea = {
  asignada_a: idSchema.nullable(),
  cliente_id: idSchema.nullable(),
  oportunidad_id: idSchema.nullable(),
  titulo: nombreSchema,
  descripcion: textoSchema.nullable(),
  vence_en: fechaHoraSchema.nullable(),
  recordar_en: fechaHoraSchema.nullable(),
  prioridad: z.enum(PRIORIDADES),
};
export const tareaSchema = z.strictObject({
  ...camposEntidad,
  ...camposTarea,
  estado: z.enum(ESTADOS_TAREA),
  completada_en: fechaHoraSchema.nullable(),
  origen_tipo: z.enum(['manual', 'cobranza']),
  origen_id: idSchema.nullable(),
});
export const tareaCrearSchema = z.strictObject({
  ...camposTarea,
  asignada_a: camposTarea.asignada_a.optional(),
  cliente_id: camposTarea.cliente_id.optional(),
  oportunidad_id: camposTarea.oportunidad_id.optional(),
  descripcion: camposTarea.descripcion.optional(),
  vence_en: camposTarea.vence_en.optional(),
  recordar_en: camposTarea.recordar_en.optional(),
});
export const tareaActualizarSchema = tareaCrearSchema.partial().extend({
  version: versionSchema,
  estado: z.enum(ESTADOS_TAREA).optional(),
});

const camposNota = {
  cliente_id: idSchema,
  oportunidad_id: idSchema.nullable(),
  contenido: textoSchema.trim().min(1),
  fijada: z.boolean(),
};
export const notaSchema = z.strictObject({ ...camposEntidad, ...camposNota, autor_id: idSchema });
export const notaCrearSchema = z.strictObject({
  ...camposNota,
  oportunidad_id: camposNota.oportunidad_id.optional(),
});
export const notaActualizarSchema = notaCrearSchema.partial().extend({ version: versionSchema });
export const actividadSchema = z.strictObject({
  ...camposEmpresa,
  cliente_id: idSchema,
  autor_id: idSchema.nullable(),
  tipo: z.enum(['llamada', 'whatsapp', 'correo', 'visita', 'cambio_etapa', 'documento']),
  resumen: textoSchema.trim().min(1),
  ref_tipo: nombreSchema.nullable(),
  ref_id: idSchema.nullable(),
  ocurrio_en: fechaHoraSchema,
});
export const plantillaMensajeSchema = z.strictObject({
  ...camposEntidad,
  clave: z.enum(['cobro', 'cotizacion', 'seguimiento']),
  canal: z.enum(['whatsapp', 'correo']),
  texto: textoSchema.trim().min(1),
  activa: z.boolean(),
});
export const importacionSchema = z
  .strictObject({
    ...camposEntidad,
    tipo: z.enum(['clientes', 'productos']),
    archivo_id: idSchema,
    estado: z.enum(['cargada', 'validada', 'aplicada', 'fallida']),
    total_filas: enteroSchema,
    filas_ok: enteroSchema,
    filas_error: enteroSchema,
    mapeo_columnas: z.record(z.string(), z.string()),
    creada_por: idSchema,
  })
  .refine((valor) => valor.filas_ok + valor.filas_error <= valor.total_filas, {
    message: 'Las filas procesadas no pueden superar el total del archivo.',
    path: ['total_filas'],
  })
  .refine(
    (valor) =>
      !['validada', 'aplicada'].includes(valor.estado) ||
      valor.filas_ok + valor.filas_error === valor.total_filas,
    {
      message: 'Todas las filas deben estar validadas antes de continuar.',
      path: ['total_filas'],
    },
  );
export const importacionErrorSchema = z.strictObject({
  ...camposEntidad,
  importacion_id: idSchema,
  fila: z.int().min(1).max(2_147_483_647),
  campo: nombreSchema.nullable(),
  mensaje: textoSchema.trim().min(1),
});

export const categoriaProductoSchema = z.strictObject({
  ...camposEntidad,
  padre_id: idSchema.nullable(),
  nombre: nombreSchema,
});
export const categoriaProductoCrearSchema = z.strictObject({
  padre_id: idSchema.nullable().optional(),
  nombre: nombreSchema,
});
export const categoriaProductoActualizarSchema = categoriaProductoCrearSchema
  .partial()
  .extend({ version: versionSchema });
export const unidadMedidaSchema = z.strictObject({
  ...camposGlobal,
  clave_sat: z.string().min(1).max(10).nullable(),
  nombre: nombreSchema,
  abreviatura: z.string().trim().min(1).max(20),
});
const camposImpuesto = {
  clave: z.enum(IMPUESTOS),
  nombre: nombreSchema,
  tipo: z.enum(['IVA', 'IEPS']),
  tasa: tasaSchema.nullable(),
  codigo_sat: z.string().min(1).max(10).nullable(),
};

function validarTasaIva(
  valor: { clave: (typeof IMPUESTOS)[number]; tipo: 'IVA' | 'IEPS'; tasa: string | null },
  contexto: z.RefinementCtx,
): void {
  if (valor.tipo !== 'IVA') return;
  if (valor.tasa !== null && !tasaSchema.safeParse(valor.tasa).success) return;
  const tasas = { iva_16: '0.16', iva_8: '0.08', iva_0: '0' } as const;
  if (valor.clave === 'exento') {
    if (valor.tasa !== null)
      contexto.addIssue({
        code: 'custom',
        path: ['tasa'],
        message: 'Un impuesto exento no tiene tasa.',
      });
  } else if (valor.tasa === null || !new Decimal(valor.tasa).equals(tasas[valor.clave])) {
    contexto.addIssue({
      code: 'custom',
      path: ['tasa'],
      message: 'La tasa de IVA debe corresponder con su clave.',
    });
  }
}

export const impuestoSchema = z
  .strictObject({ ...camposMixtos, ...camposImpuesto })
  .superRefine(validarTasaIva);

const impuestoCrearBaseSchema = z.strictObject({
  ...camposImpuesto,
  codigo_sat: z.string().trim().min(1).max(10).nullable().optional(),
});
export const impuestoCrearSchema = impuestoCrearBaseSchema
  .superRefine(validarTasaIva)
  .superRefine((valor, contexto) => {
    if (valor.tasa !== null && !tasaSchema.safeParse(valor.tasa).success) return;
    // Las restricciones generales coinciden con impuesto_tasa_check para IVA e IEPS.
    if (
      (valor.clave === 'exento' && valor.tasa !== null) ||
      (valor.clave !== 'exento' && valor.tasa === null) ||
      (valor.tasa !== null && new Decimal(valor.tasa).gt(1))
    )
      contexto.addIssue({
        code: 'custom',
        path: ['tasa'],
        message: 'Usa una tasa entre cero y uno; un impuesto exento no tiene tasa.',
      });
  });
export type ImpuestoCrearEntrada = z.infer<typeof impuestoCrearSchema>;
export const impuestoDetalleSchema = z
  .strictObject({ ...camposEntidad, empresa_id: idSchema.nullable(), ...camposImpuesto })
  .superRefine(validarTasaIva);
export const impuestoActualizarSchema = impuestoCrearBaseSchema
  .partial()
  .extend({ version: versionSchema })
  .refine(
    (entrada) =>
      Object.entries(entrada).some(([campo, valor]) => campo !== 'version' && valor !== undefined),
    'Indica al menos un dato del impuesto que quieres cambiar.',
  );
export const impuestoEliminarSchema = z.strictObject({ version: versionSchema });
export type ImpuestoActualizarEntrada = z.infer<typeof impuestoActualizarSchema>;

const camposProducto = {
  tipo: z.enum(['producto', 'servicio']),
  sku: z.string().trim().min(1).max(100).nullable(),
  codigo_barras: z.string().trim().min(1).max(100).nullable(),
  nombre: nombreSchema,
  descripcion: textoSchema.nullable(),
  categoria_id: idSchema.nullable(),
  unidad_id: idSchema,
  impuesto_id: idSchema,
  precio_venta: importeSchema,
  precio_incluye_iva: z.boolean(),
  costo: importeSchema.nullable(),
  controla_inventario: z.boolean(),
  stock_minimo: cantidadCeroSchema.nullable(),
  clave_prod_serv_sat: z
    .string()
    .regex(/^\d{8}$/)
    .nullable(),
  imagen_archivo_id: idSchema.nullable(),
  activo: z.boolean(),
};
const productoEntradaSchema = z.strictObject({
  ...camposProducto,
  sku: camposProducto.sku.optional(),
  codigo_barras: camposProducto.codigo_barras.optional(),
  descripcion: camposProducto.descripcion.optional(),
  categoria_id: camposProducto.categoria_id.optional(),
  costo: camposProducto.costo.optional(),
  stock_minimo: camposProducto.stock_minimo.optional(),
  clave_prod_serv_sat: camposProducto.clave_prod_serv_sat.optional(),
  imagen_archivo_id: camposProducto.imagen_archivo_id.optional(),
});
function inventarioCompatible(valor: {
  tipo?: string | undefined;
  controla_inventario?: boolean | undefined;
}): boolean {
  return !(valor.tipo === 'servicio' && valor.controla_inventario === true);
}
const errorInventario = {
  message: 'Un servicio no controla inventario.',
  path: ['controla_inventario'],
};
export const productoSchema = z
  .strictObject({ ...camposEntidad, ...camposProducto })
  .refine(inventarioCompatible, errorInventario);
// Ausente significa sin permiso; null conserva el significado de costo sin capturar.
export const productoRespuestaSchema = z
  .strictObject({ ...camposEntidad, ...camposProducto, costo: camposProducto.costo.optional() })
  .refine(inventarioCompatible, errorInventario);
export type ProductoRespuesta = z.infer<typeof productoRespuestaSchema>;
export const productoCrearSchema = productoEntradaSchema.refine(
  inventarioCompatible,
  errorInventario,
);
// Después de combinar un PATCH con el registro, la API valida el producto completo.
export const productoActualizarSchema = productoEntradaSchema
  .partial()
  .extend({ version: versionSchema })
  .refine(inventarioCompatible, errorInventario)
  .refine(
    (entrada) =>
      Object.entries(entrada).some(([campo, valor]) => campo !== 'version' && valor !== undefined),
    'Indica al menos un dato del producto que quieres cambiar.',
  );
export const productoEliminarSchema = z.strictObject({ version: versionSchema });
export const productoImagenCargaSchema = z.strictObject({
  version: z
    .string()
    .regex(/^[1-9][0-9]{0,9}$/)
    .transform(Number)
    .pipe(versionSchema),
});
export const productoImagenConsultaSchema = z.strictObject({
  variante: z.enum(['imagen', 'miniatura']).default('imagen'),
});
export type ProductoCrearEntrada = z.infer<typeof productoCrearSchema>;
export type ProductoActualizarEntrada = z.infer<typeof productoActualizarSchema>;
export const almacenSchema = z.strictObject({
  ...camposEntidad,
  nombre: nombreSchema,
  es_principal: z.boolean(),
  activo: z.boolean(),
});
const almacenCrearBaseSchema = z.strictObject({
  nombre: nombreSchema,
  es_principal: z.boolean().optional(),
  activo: z.boolean().optional(),
});
export const almacenCrearSchema = almacenCrearBaseSchema.refine(
  (entrada) => !(entrada.es_principal && entrada.activo === false),
  'El almacén principal debe estar activo.',
);
export const almacenActualizarSchema = almacenCrearBaseSchema
  .partial()
  .extend({ version: versionSchema })
  .refine(
    (entrada) =>
      Object.entries(entrada).some(([campo, valor]) => campo !== 'version' && valor !== undefined),
    'Indica al menos un dato del almacén que quieres cambiar.',
  );
export const almacenEliminarSchema = z.strictObject({ version: versionSchema });
export type AlmacenCrearEntrada = z.infer<typeof almacenCrearSchema>;
export type AlmacenActualizarEntrada = z.infer<typeof almacenActualizarSchema>;
export const existenciaSchema = z.strictObject({
  ...camposEntidad,
  almacen_id: idSchema,
  producto_id: idSchema,
  cantidad: cantidadConSignoSchema,
});
export const movimientoInventarioSchema = z.strictObject({
  ...camposEmpresa,
  almacen_id: idSchema,
  producto_id: idSchema,
  tipo: z.enum(TIPOS_MOVIMIENTO),
  cantidad: cantidadConSignoSchema.pipe(
    z
      .string()
      .refine((valor) => !new Decimal(valor).isZero(), 'El movimiento debe cambiar la existencia.'),
  ),
  costo_unitario: importeSchema.nullable(),
  motivo: textoSchema.nullable(),
  ref_tipo: z.enum(['nota_venta', 'ajuste', 'importacion']).nullable(),
  ref_id: idSchema.nullable(),
  ref_partida_id: idSchema.nullable(),
  revierte_a: idSchema.nullable(),
  clave_idempotencia: z.string().min(1).max(200),
  ocurrio_en: fechaHoraSchema,
});

// Entrada interna del servidor; empresa, identidad y columnas comunes salen de la sesión.
export const movimientoInventarioRegistrarSchema = movimientoInventarioSchema
  .pick({
    almacen_id: true,
    producto_id: true,
    tipo: true,
    cantidad: true,
    costo_unitario: true,
    motivo: true,
    ref_tipo: true,
    ref_id: true,
    ref_partida_id: true,
    revierte_a: true,
    clave_idempotencia: true,
    ocurrio_en: true,
  })
  .extend({
    costo_unitario: importeSchema.nullable().optional().default(null),
    motivo: textoSchema.nullable().optional().default(null),
    ref_tipo: z.enum(['nota_venta', 'ajuste', 'importacion']).nullable().optional().default(null),
    ref_id: idSchema.nullable().optional().default(null),
    ref_partida_id: idSchema.nullable().optional().default(null),
    revierte_a: idSchema.nullable().optional().default(null),
    clave_idempotencia: z.string().trim().min(1).max(200),
  })
  .superRefine((datos, contexto) => {
    if (!cantidadConSignoSchema.safeParse(datos.cantidad).success) return;
    const cantidad = new Decimal(datos.cantidad);
    const entrada = ['entrada', 'devolucion', 'inventario_inicial'].includes(datos.tipo);
    const salida = ['salida', 'merma'].includes(datos.tipo);
    if ((entrada && cantidad.isNegative()) || (salida && cantidad.isPositive())) {
      contexto.addIssue({
        code: 'custom',
        path: ['cantidad'],
        message: 'Usa cantidad positiva para entradas y negativa para salidas.',
      });
    }
  });

export type Cliente = z.infer<typeof clienteSchema>;
export type Contacto = z.infer<typeof contactoSchema>;
export type Direccion = z.infer<typeof direccionSchema>;
export type Etiqueta = z.infer<typeof etiquetaSchema>;
export type ClienteEtiqueta = z.infer<typeof clienteEtiquetaSchema>;
export type PipelineEtapa = z.infer<typeof pipelineEtapaSchema>;
export type Oportunidad = z.infer<typeof oportunidadSchema>;
export type Tarea = z.infer<typeof tareaSchema>;
export type Nota = z.infer<typeof notaSchema>;
export type Actividad = z.infer<typeof actividadSchema>;
export type PlantillaMensaje = z.infer<typeof plantillaMensajeSchema>;
export type Importacion = z.infer<typeof importacionSchema>;
export type ImportacionError = z.infer<typeof importacionErrorSchema>;
export type CategoriaProducto = z.infer<typeof categoriaProductoSchema>;
export type UnidadMedida = z.infer<typeof unidadMedidaSchema>;
export type Impuesto = z.infer<typeof impuestoSchema>;
export type Producto = z.infer<typeof productoSchema>;
export type Almacen = z.infer<typeof almacenSchema>;
export type Existencia = z.infer<typeof existenciaSchema>;
export type MovimientoInventario = z.infer<typeof movimientoInventarioSchema>;
export type MovimientoInventarioRegistrar = z.input<typeof movimientoInventarioRegistrarSchema>;

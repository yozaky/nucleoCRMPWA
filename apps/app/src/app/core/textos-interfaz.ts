/** Vocabulario visible; las rutas, permisos y entidades conservan sus claves. */
export const TEXTOS_INTERFAZ = {
  oportunidades: {
    titulo: 'Posibles ventas',
    descripcion:
      'Personas o negocios que podrían comprarte. Aquí les das seguimiento hasta cerrar la venta.',
    crear: 'Nueva posible venta',
    guardar: 'Guardar posible venta',
    volver: 'Volver a posibles ventas',
  },
  cobranza: {
    titulo: 'Cobros',
    registrar: 'Registrar cobro',
    historial: 'Historial de cobros',
    detalle: 'Detalle del cobro',
    hoy: 'Cobros de hoy',
  },
  panel: { titulo: 'Resumen' },
  sincronizacion: {
    titulo: 'Estado de guardado',
    alDia: 'Al día',
    enviando: 'Enviando',
    pendiente: 'Pendiente de enviar',
    atencion: 'Requiere atención',
    sinConexion: 'Se enviará cuando haya internet',
    reintentar: 'Reintentar',
  },
  bitacora: { titulo: 'Historial de movimientos' },
} as const;

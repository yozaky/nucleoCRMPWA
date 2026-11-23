/** Vocabulario visible; las rutas, permisos y entidades conservan sus claves. */
export const TEXTOS_INTERFAZ = {
  oportunidades: {
    titulo: 'Posibles ventas',
    descripcion:
      'Personas o negocios que podrían comprarte. Aquí les das seguimiento hasta cerrar la venta.',
    crear: 'Nueva posible venta',
    guardar: 'Guardar posible venta',
    volver: 'Volver a posibles ventas',
    campoTitulo: 'Nombre de la posible venta',
    tituloObligatorio: 'Escribe el nombre de la posible venta.',
    vacio: 'No hay posibles ventas guardadas. Crea una para darle seguimiento.',
    errorLectura:
      'No se pudieron leer las posibles ventas. Revisa tu acceso y el estado de guardado.',
    errorCatalogos: 'No se pudieron leer clientes y etapas. Revisa el estado de guardado.',
    guardada: 'Posible venta guardada en este dispositivo. Pendiente de enviar.',
    errorGuardado: 'No se pudo guardar la posible venta.',
    motivoPerdida: 'Escribe por qué se perdió esta posible venta.',
    descripcionCorta: 'Da seguimiento a tus posibles ventas.',
    planNoDisponible: 'Las posibles ventas están disponibles desde el plan Inicio.',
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
  bitacora: {
    titulo: 'Historial de movimientos',
    consultar: 'Consultar movimientos',
    paginacion: 'Páginas del historial de movimientos',
  },
} as const;

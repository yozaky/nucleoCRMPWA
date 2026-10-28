### 9. Modelo de datos

**Leyenda.** `(E)` tabla de negocio: lleva `empresa_id` obligatorio, RLS y las columnas comunes. `(G)` tabla global, sin RLS por empresa. `(EN)` admite `empresa_id` nulo (filas del sistema) con política mixta. `(T)` es la propia empresa. En las columnas: `col->tabla` llave foránea; `col?` admite nulo; `col*` único; `col[a|b]` enumeración con CHECK; `col:tipo` tipo explícito (`numeric`, `int`, `bigint`, `bool`, `date`, `time`, `timestamptz`, `jsonb`, `citext`); sin tipo es `text` (o `uuid` si termina en `_id`).

**Columnas comunes de toda tabla (E):** `id uuid` (v7, generado en la app o con `uuidv7()`), `empresa_id->empresa`, `creado_en`, `actualizado_en`, `eliminado_en?` (borrado lógico), `creado_por?->membresia`, `actualizado_por?->membresia` y `version int` (sube en cada cambio mediante un trigger genérico, junto con `actualizado_en`). No llevan `eliminado_en` las tablas de solo agregado: `movimiento_inventario`, `bitacora_auditoria`, `operacion_sync`, `actividad` y `pago_aplicacion`.

**Tipos:** importes `numeric(14,2)`, cantidades `numeric(14,3)`, tasas `numeric(6,4)`; fechas con hora en `timestamptz` (UTC).

**A. Identidad, empresa y seguridad (11 tablas y dos internas de autenticación)**

```
usuario (G) - correo:citext*, correo_verificado_en?, password_hash, nombre, telefono?, idioma='es-MX', estado[activo|bloqueado], intentos_fallidos:int=0, bloqueado_hasta?, ultimo_acceso_en?, creado_en, actualizado_en
empresa (T) - slug*, nombre_comercial, razon_social?, rfc?, regimen_fiscal?, cp_fiscal?, telefono?, correo:citext?, logo_archivo_id?->archivo, zona_horaria='America/Mexico_City', moneda='MXN', permite_stock_negativo:bool=true, estado[activa|suspendida|cancelada], terminos_version?, terminos_aceptados_en?, creado_en, actualizado_en
rol (EN) - empresa_id?, clave, nombre, es_sistema:bool; UNIQUE(empresa_id, clave)
permiso (G) - clave PK, modulo, descripcion
rol_permiso (G) - rol_id->rol, permiso_clave->permiso, alcance[todos|propios]; PK(rol_id, permiso_clave)
membresia (E) - usuario_id->usuario, rol_id->rol, estado[invitada|activa|suspendida|baja], alcance_datos[todos|propios], desde, hasta?; UNIQUE(empresa_id, usuario_id)
invitacion (E) - correo:citext, rol_id->rol, token_hash, expira_en, aceptada_en?, invitada_por->membresia
sesion (G) - usuario_id->usuario, empresa_id->empresa (activa), dispositivo_id?->dispositivo, refresh_hash, familia_id:uuid, expira_en, usada_en? (rotación; exige revocada_en), revocada_en?, ip_truncada?, user_agent?, creado_en
auth_token (G; soporte de autenticación) - usuario_id->usuario, tipo[verificar_correo|restablecer_password], token_hash:char(64) UNIQUE (SHA-256; nunca el token original), expira_en, usado_en?, revocado_en?, creado_en
acceso_membresia (G; soporte de autenticación) - membresia_id PK, usuario_id->usuario, empresa_id->empresa; FK compuesta a membresia(empresa_id,id), solo lectura para la API y mantenimiento por trigger
dispositivo (G) - usuario_id->usuario, plataforma[web|android|ios], nombre?, version_app?, ultimo_sync_en?
push_suscripcion (G) - dispositivo_id->dispositivo, tipo[webpush|fcm], endpoint_o_token, claves:jsonb?, activa:bool
mfa_metodo (G) - usuario_id->usuario, tipo[totp], secreto_cifrado, confirmado_en?   -- fase 2, tabla vacía
```

**B. Planes y suscripción (8 tablas)**

```
plan (G) - clave*[gratis|inicio|negocio|crece], nombre, precio_mensual_mxn:numeric, precio_anual_mxn:numeric, dias_prueba:int, visible:bool, orden:int
capacidad (G) - clave PK, tipo[modulo|funcion], nombre, descripcion?
plan_capacidad (G) - plan_id->plan, capacidad_clave->capacidad; PK compuesta
plan_limite (G) - plan_id->plan, limite_clave[usuarios|clientes|productos|archivos_mb], valor:int? (nulo = ilimitado); PK compuesta
suscripcion (E) - plan_id->plan, estado[prueba|activa|en_gracia|vencida|cancelada], periodicidad[mensual|anual], inicio_en, periodo_actual_fin?, gracia_hasta?, cancelar_al_final:bool, proveedor_pago[manual|mercadopago|stripe], referencia_externa?
suscripcion_ajuste (E) - suscripcion_id->suscripcion, tipo[capacidad|limite], clave, valor:int?, activo:bool, vigente_hasta?, motivo?
cobro_suscripcion (E) - suscripcion_id->suscripcion, monto:numeric, moneda='MXN', estado[pendiente|pagado|fallido], proveedor?, referencia_externa?, periodo_inicio?, periodo_fin?, pagado_en?   -- vacía en el MVP
uso_empresa (E) - limite_clave, periodo ('total' o 'AAAA-MM'), valor:numeric, actualizado_en; PK(empresa_id, limite_clave, periodo)
```

**C. CRM (13 tablas)**

```
cliente (E) - tipo[persona|empresa], nombre, razon_social?, rfc?, regimen_fiscal?, cp_fiscal?, uso_cfdi_defecto?, correo:citext?, telefono?, whatsapp? (E.164), origen[manual|importacion], ciclo[prospecto|cliente|inactivo], responsable_id?->membresia, limite_credito:numeric?, dias_credito:int=0, saldo_cache:numeric=0, acepta_contacto:bool=true, aviso_entregado_en?, bloqueado_en?, anonimizado_en?
contacto (E) - cliente_id->cliente, nombre, puesto?, correo:citext?, telefono?, whatsapp?, es_principal:bool
direccion (E) - cliente_id->cliente, tipo[fiscal|entrega], calle, num_exterior?, num_interior?, colonia?, municipio?, estado?, cp?, referencias?
etiqueta (E) - nombre, color?; UNIQUE(empresa_id, nombre)
cliente_etiqueta (E) - cliente_id->cliente, etiqueta_id->etiqueta; PK compuesta
pipeline_etapa (E) - nombre, orden:int, probabilidad:int, tipo[abierta|ganada|perdida]
oportunidad (E) - cliente_id->cliente, etapa_id->pipeline_etapa, responsable_id?->membresia, titulo, monto_estimado:numeric?, cierre_estimado:date?, motivo_perdida?, cerrada_en?
tarea (E) - asignada_a?->membresia, cliente_id?->cliente, oportunidad_id?->oportunidad, titulo, descripcion?, vence_en?, recordar_en?, prioridad[baja|media|alta], estado[pendiente|hecha|cancelada], completada_en?, origen_tipo[manual|cobranza], origen_id?:uuid
nota (E) - cliente_id->cliente, oportunidad_id?->oportunidad, autor_id->membresia, contenido, fijada:bool
actividad (E) - cliente_id->cliente, autor_id?->membresia, tipo[llamada|whatsapp|correo|visita|cambio_etapa|documento], resumen, ref_tipo?, ref_id?:uuid, ocurrio_en
plantilla_mensaje (E) - clave[cobro|cotizacion|seguimiento], canal[whatsapp|correo], texto (variables como {{cliente}}, {{saldo}}, {{folio}}, {{vencimiento}}, {{empresa}}), activa:bool
importacion (E) - tipo[clientes|productos], archivo_id->archivo, estado[cargada|validada|aplicada|fallida], total_filas:int, filas_ok:int, filas_error:int, mapeo_columnas:jsonb, creada_por->membresia
importacion_error (E) - importacion_id->importacion, fila:int, campo?, mensaje
```

**D. Catálogo e inventario (7 tablas)**

```
categoria_producto (E) - padre_id?->categoria_producto, nombre
unidad_medida (G) - clave_sat?, nombre, abreviatura   -- siembra: pieza (H87), kilogramo (KGM), litro (LTR), metro (MTR), caja (XBX), servicio (E48)
impuesto (EN) - empresa_id?, clave[iva_16|iva_8|iva_0|exento], nombre, tipo[IVA|IEPS], tasa:numeric?, codigo_sat?
producto (E) - tipo[producto|servicio], sku?, codigo_barras?, nombre, descripcion?, categoria_id?->categoria_producto, unidad_id->unidad_medida, impuesto_id->impuesto, precio_venta:numeric, precio_incluye_iva:bool, costo:numeric?, controla_inventario:bool, stock_minimo:numeric?, clave_prod_serv_sat?, imagen_archivo_id?->archivo, activo:bool
almacen (E) - nombre, es_principal:bool, activo:bool   -- se crea uno principal al crear la empresa
existencia (E) - almacen_id->almacen, producto_id->producto, cantidad:numeric, actualizado_en; PK(almacen_id, producto_id)
movimiento_inventario (E) - almacen_id->almacen, producto_id->producto, tipo[entrada|salida|ajuste|merma|devolucion|inventario_inicial], cantidad:numeric (con signo), costo_unitario:numeric?, motivo?, ref_tipo?[nota_venta|ajuste|importacion], ref_id?:uuid, ref_partida_id?:uuid, revierte_a?->movimiento_inventario, clave_idempotencia, ocurrio_en; UNIQUE(empresa_id, clave_idempotencia)
```

Desde T4.1c3b1, `impuesto` añade creado_en, actualizado_en, eliminado_en,
creado_por, actualizado_por y version. Los autores usan llaves compuestas por
empresa y membresía. Los globales no admiten retirada ni autores de empresa;
el rol de la API no tiene DELETE. La clave sigue siendo única por empresa,
incluidas las filas retiradas. Las proyecciones del catálogo conservan siete campos;
la versión oficial viaja también en el sobre de sincronización.

**E. Ventas y cobranza (12 tablas)**

```
serie_folio (E) - tipo_documento[cotizacion|pedido|nota_venta|recibo], prefijo, ultimo_numero:bigint; UNIQUE(empresa_id, tipo_documento, prefijo)
cotizacion (E) - folio, folio_local?, cliente_id->cliente, oportunidad_id?->oportunidad, vendedor_id?->membresia, estado[borrador|enviada|aceptada|rechazada|vencida|convertida], fecha_emision:date, vigencia_hasta:date?, moneda='MXN', subtotal:numeric, descuento_total:numeric, impuestos_total:numeric, total:numeric, condiciones?, notas_internas?, pdf_archivo_id?->archivo, enviada_en?, aceptada_en?; UNIQUE(empresa_id, folio)
cotizacion_partida (E) - cotizacion_id->cotizacion, orden:int, producto_id?->producto, descripcion, unidad, cantidad:numeric, precio_unitario:numeric, precio_incluye_iva:bool, descuento_pct:numeric(7,4), impuesto_id?->impuesto, tasa_impuesto:numeric, exento:bool=false, importe:numeric, impuesto_monto:numeric, total_partida:numeric
pedido (E) - folio, folio_local?, cliente_id->cliente, cotizacion_id?->cotizacion, vendedor_id?->membresia, direccion_entrega_id?->direccion, estado[borrador|confirmado|parcial|surtido|cancelado], fecha_pedido:date, entrega_estimada:date?, subtotal, descuento_total, impuestos_total, total (numeric), notas?; UNIQUE(empresa_id, folio)
pedido_partida (E) - pedido_id->pedido, cotizacion_partida_id?->cotizacion_partida, producto_id?->producto, descripcion, unidad, cantidad:numeric, cantidad_surtida:numeric=0, precio_unitario, precio_incluye_iva:bool, descuento_pct, impuesto_id?->impuesto, tasa_impuesto, importe, impuesto_monto, total_partida (numeric)
nota_venta (E) - folio, folio_local?, cliente_id->cliente, pedido_id?->pedido, cotizacion_id?->cotizacion, vendedor_id?->membresia, almacen_id?->almacen, estado[borrador|emitida|cancelada], condicion_pago[contado|credito], fecha_emision:date, fecha_vencimiento:date?, subtotal, descuento_total, impuestos_total, total (numeric), total_pagado:numeric=0, saldo:numeric, estatus_cobro[pendiente|parcial|pagada|vencida], cancelada_en?, motivo_cancelacion?, cfdi_estado[sin_factura|solicitada|timbrada]='sin_factura'; UNIQUE(empresa_id, folio)
nota_venta_partida (E) - nota_venta_id->nota_venta, producto_id?->producto, descripcion, unidad, cantidad:numeric, precio_unitario:numeric, precio_incluye_iva:bool, costo_unitario:numeric?, descuento_pct, impuesto_id?->impuesto, tasa_impuesto, importe, impuesto_monto, total_partida (numeric)
metodo_pago (G) - clave PK[efectivo|transferencia|tarjeta|deposito|cheque|otro], nombre, codigo_sat?
pago (E) - folio_recibo, cliente_id->cliente, metodo_clave->metodo_pago, fecha_pago:date, monto:numeric(14,2), monto_aplicado:numeric(14,2)=0, referencia?, comprobante_archivo_id?->archivo, estado[aplicado|cancelado], clave_idempotencia, solicitud_hash:char(64), registrado_por?->membresia, cancelado_en?, motivo_cancelacion?; UNIQUE(empresa_id, clave_idempotencia); UNIQUE(empresa_id, folio_recibo)
pago_aplicacion (E; sin eliminado_en) - pago_id->pago, nota_venta_id->nota_venta, monto_aplicado:numeric(14,2); UNIQUE(empresa_id, pago_id, nota_venta_id)
recordatorio_cobro (E) - nota_venta_id->nota_venta, cliente_id->cliente, destinatario_id?->membresia, programado_para:date, tipo[antes|vence_hoy|vencida], canal[whatsapp_manual|correo|push], estado[pendiente|notificado|enviado|omitido], mensaje_sugerido?, atendido_en?
config_cobranza (E) - empresa_id PK, dias_recordatorio:int[] (por omisión {-3,0,3,7,15}), notificar_push:bool, hora_aviso:time
```

La implementación de pagos conserva `pago.eliminado_en` siempre nulo y no concede
DELETE a la API; `pago_aplicacion` solo admite INSERT/SELECT. Sus referencias de
negocio son compuestas por empresa. Una aplicación exige pago activo, nota
emitida y el mismo cliente. Las restricciones diferidas verifican los acumulados
del pago y los abonos de las notas al confirmar la transacción. Cancelar conserva
las aplicaciones históricas, deja `monto_aplicado` en cero y recalcula notas y
cliente excluyendo ese pago. `clave_idempotencia` y `solicitud_hash` son internos
del servidor y no se incluyen en respuestas públicas. El verificador nocturno y
la API sync de pagos conservan T7.1p y T7.1q.

**F. Transversales, sincronización y privacidad (15 tablas)**

```
archivo (E) - categoria[logo|producto|comprobante|importacion|pdf], nombre_original, mime, tamano_bytes:bigint, sha256, ruta_storage, subido_por?->membresia
  -- T4.1e2a: miniatura_ruta_storage?, miniatura_tamano_bytes:bigint?, miniatura_sha256?;
  -- los tres completos o ausentes; solo producto WebP, rutas de la empresa y tamaño acotado.
adjunto (E) - archivo_id->archivo, entidad_tipo, entidad_id:uuid   -- polimórfico: lo valida la API
bitacora_auditoria (E; id bigint) - usuario_id?->membresia(empresa_id,usuario_id), dispositivo_id?->dispositivo(usuario_id,id), accion[crear|actualizar|eliminar|exportar|login|login_fallido|cambio_rol|cambio_plan|arco|consultar], entidad_tipo?, entidad_id?:uuid, cambios:jsonb? (sin secretos), ip_truncada?, request_id?, ocurrio_en   -- solo INSERT y SELECT
notificacion (E) - usuario_id->usuario, tipo[cobro|tarea|limite_plan|sistema], titulo, cuerpo, ref_tipo?, ref_id?:uuid, leida_en?, push_enviada_en?
operacion_sync (E) - op_id:uuid, dispositivo_id?->dispositivo, tipo, entidad_tipo, entidad_id:uuid, resultado[ok|duplicada|conflicto|rechazada], codigo_error?, resultado_json:jsonb?, recibida_en; PK(empresa_id, op_id)
aviso_privacidad_version (EN) - empresa_id? (nulo = aviso de Núcleo), tipo[integral|simplificado], version, contenido, vigente_desde, vigente_hasta?
aviso_negocio (E) - configuracion:jsonb, publicacion:jsonb? (copia explícita y revocable del borrador); UNIQUE(empresa_id)
acceso_aviso_publico (G; localizador técnico) - aviso_id PK->aviso_negocio, empresa_id; sin contenido ni configuración privada
consentimiento (E) - cliente_id?->cliente, usuario_id?->usuario, finalidad[principal|comunicaciones|marketing], otorgado:bool, aviso_version_id->aviso_privacidad_version, medio[app|verbal|formulario|importado], otorgado_en, revocado_en?; CHECK exactamente uno de cliente_id o usuario_id
entrega_aviso (E; solo agregado) - cliente_id->cliente, aviso_version_id->aviso_privacidad_version, medio[app|verbal|formulario|importado], entregado_en, registrado_por->membresia
solicitud_arco (E) - cliente_id?->cliente, usuario_id?->usuario, creado_por->membresia, derecho[acceso|rectificacion|cancelacion|oposicion|revocacion], solicitante, contacto, descripcion, estado[recibida|en_proceso|atendida|rechazada], recibida_en, fecha_limite:date, ampliada_en?, identidad_verificada_en?, resuelta_en?, resolucion?; CHECK exactamente uno de cliente_id o usuario_id
evento_arco (E; solo agregado) - solicitud_id->solicitud_arco, registrado_por->membresia, accion[recibir|iniciar|verificar_identidad|revisar_plazo|ampliar|atender|rechazar], estado, fecha_limite:date, comentario?, ocurrio_en
conservacion_cliente (E) - cliente_id->cliente, creado_por->membresia, fecha:date, motivo, estado[programada|cancelada|ejecutada], revisada_en, ejecutada_en?; UNIQUE(empresa_id,cliente_id)
exportacion (E) - tipo[clientes|ventas|datos_de_cliente|empresa_completa], estado[pendiente|lista|expirada], archivo_id?->archivo, solicitada_por->membresia, expira_en
incidente_seguridad (EN) - empresa_id?, creado_por?->membresia, descripcion, severidad[baja|media|alta], estado[abierto|contenido|cerrado], detectado_en, notificado_en?, acciones?, huella_creacion; la constancia de notificación no dispara un envío
```

**Índices, restricciones y siembra**

- **Índices:** `(empresa_id, actualizado_en)` en toda tabla sincronizable (para `pull`); índices parciales `WHERE eliminado_en IS NULL`; búsqueda por parecido y sin acentos en `cliente.nombre` y `producto.nombre` con `pg_trgm` (`unaccent` no es `IMMUTABLE`: crea una función envoltorio `f_unaccent` marcada así para poder indexar).
- **Restricciones:** `CHECK (total >= 0)`, `CHECK (cantidad > 0)` en partidas, llaves foráneas compuestas `(empresa_id, id)` entre tablas de negocio y los CHECK de “exactamente uno” indicados arriba.
- **Triggers:** uno genérico que fija `actualizado_en` y sube `version` en cada `UPDATE` de las tablas (E).
- **RLS:** la función `habilitar_rls(tabla)` se aplica a todas las tablas (E); `empresa` filtra por `id`; las tablas (EN) permiten leer filas con `empresa_id` nulo y escribir solo las propias.
- **Siembra (`pnpm db:seed`):** roles del sistema (`dueno`, `vendedor`, `caja_almacen`, `contador`) y sus permisos (sección 7.3); capacidades; planes con sus límites (sección 4); unidades de medida; impuestos del sistema (IVA 16 %, 8 %, 0 % y exento); métodos de pago. Al registrar una empresa: suscripción Gratis, almacén principal, series de folio, etapas de pipeline (Prospecto, Contactado, Cotizado, Negociación, Ganada y Perdida), plantillas de mensaje y `config_cobranza`.

**Persistencia técnica de verificación de saldos (T7.1p)**

La migración `202610240002_verificacion_saldos` agrega dos tablas técnicas fuera
de las entidades públicas y sincronizables:

- `nucleo_jobs.revision_saldo`: `empresa_id` PK/FK con borrado en cascada,
  `revisar_desde` y `ultima_publicacion`. Proyección global sin información
  comercial, SELECT/UPDATE para aplicación. Un trigger restringido la crea y
  reactiva al cambiar estado o zona de empresa; no admite ejecución directa.
- `nucleo_jobs.diferencia_saldo`: PK `(empresa_id,id)`, `entidad_tipo`
  (`cliente`, `nota_venta`, `pago`), `entidad_id`, `huella` SHA-256,
  `observado`/`esperado` JSONB y `detectado_en`. RLS habilitada y forzada;
  INSERT/SELECT para aplicación. UNIQUE por empresa, tipo, entidad y huella
  evita evidencias duplicadas. Los valores contienen solo importes como texto;
  no incluyen nombres, contactos, tokens ni capturas completas.

Los eventos de bitácora `saldo_programacion`, `saldo_verificacion` y
`saldo_diferencia` tienen actor nulo. Verificar no cambia pagos, aplicaciones,
notas ni caché de cliente. La consulta usa agregados NUMERIC del libro de
aplicaciones y no confía en otras cachés para validar el saldo del cliente.

**Persistencia de recordatorios (T7.2)**

- `config_cobranza`: una fila por empresa; días únicos (hasta 32 entre -365 y
  365), hora local y preferencia push. Identidad inmutable, versión y RLS forzada.
  La configuración inicial se crea al registrar la empresa. La API no tiene DELETE.
- `recordatorio_cobro`: PK `(empresa_id,id)` y UNIQUE por empresa, nota y fecha.
  La FK `(empresa_id,nota_venta_id,cliente_id)` comprueba el cliente de la nota;
  destinatario y actores usan membresía de la misma empresa. Conserva referencias
  y mensaje inicial. Solo cambian atención, estado y metadatos de actualización;
  los estados atendidos no se reactivan. La consulta prepara el mensaje vigente.
- `notificacion`: PK `(empresa_id,id)`; destinatario por membresía compuesta
  `(empresa_id,usuario_id)`; referencia genérica y unicidad por usuario y referencia.
  RLS forzada y sin DELETE para aplicación. Los avisos de cobro no contienen datos
  personales ni importes. La bandeja y el envío push siguen en T8.2.
- `nucleo_jobs.agenda_cobranza`: proyección técnica sin datos comerciales, con
  `empresa_id` PK/FK, `revisar_desde` y `ultima_publicacion`. Aplicación solo puede
  leer y actualizar marcas. Triggers restringidos reactivan la agenda al cambiar
  configuración, zona o estado; su función no se puede ejecutar directamente.

Los eventos automáticos `cobranza_programacion` y la creación de
`recordatorio_cobro` tienen actor nulo. La confirmación manual conserva el actor
autenticado. No hay envíos automáticos de WhatsApp ni cambios de dinero.

`operacion_sync.solicitud_hash` es una columna privada y nullable: las operaciones
de pago nuevas guardan una huella SHA-256 de su comando para impedir cambiar la
captura con el mismo op_id. No forma parte del esquema público ni de la descarga.

## Extensión técnica de inventario (T7.4)

- `movimiento_inventario.solicitud_hash` es una columna privada y nullable de
  64 caracteres hexadecimales. La huella une comando, actor y captura normalizada;
  las claves manuales usan un espacio separado del de ventas. No se descarga por
  REST ni cambia la identidad de movimientos históricos. El libro sigue inmutable.
- El índice `(empresa_id,almacen_id,producto_id,id)` soporta el kardex acumulado.
- `nucleo_jobs.revision_inventario` contiene solo empresa, próxima revisión y
  última publicación. La función de trigger es restringida y reactiva cambios
  de zona o estado; el despacho usa las próximas 03:00 locales.
- `nucleo_jobs.diferencia_inventario` tiene PK `(empresa_id,id)`, unicidad por
  empresa/almacén/producto/huella y FK compuestas a producto y almacén. RLS
  forzada, solo INSERT/SELECT para aplicación y JSON observado/esperado sin datos
  personales ni costos. El verificador nunca modifica `existencia` o el libro.

Migraciones 202610250006, 007 y 008. No se altera el contrato público del modelo
original ni los derechos de los planes. La conservación de archivos incluye los
vínculos de pago y PDF de cotización, incluso cuando la fila del archivo fue retirada.

## Copias e intenciones de inventario en el dispositivo (T7.5)

Se reutilizan producto, unidad, almacén y existencia de la descarga de sync.
La cantidad ausente solo equivale a cero tras completar la descarga; una copia
incompleta o retirada queda por actualizar. Las lecturas locales no mueven stock.

En `BaseLocal.meta`, `inventario:intencion` conserva una clave y un comando REST
estricto por contexto, sin agregarlo al outbox. Corregir conserva la clave y la
comprobación devuelve el movimiento aceptado del mismo actor y un indicador de
coincidencia de captura. El servidor nunca publica la huella privada.

El prefijo `inventario:kardex:` conserva diez consultas recientes con huella de
derechos, fecha y respuesta pública exacta, incluido el acumulado del servidor.
No contiene claves internas ni modifica versiones de existencia. Retirar lecturas
borra estas copias; perder costos.ver retira también el costo de una intención
pendiente sin cambiar su clave. Cerrar sesión borra los datos y otra cuenta no
reutiliza ese contexto. No requiere migraciones PostgreSQL ni otra tabla Dexie.

## Intenciones de emisión y recibos locales (T7.6)

Se reutilizan las lecturas `nota_venta`, `pago`, `cliente`, `meta` y `outbox` de
Dexie, sin otra versión de esquema. `nota_venta.emitir` guarda `base_version`,
`datos: {}` y las referencias necesarias tras crear o editar el borrador. El
borrador no cambia saldos ni existencias mientras espera confirmación.

La captura de `pago.registrar` y su proyección se escriben en una transacción.
La proyección tiene identidad estable, folio **Recibo local** y sobre con
`version_servidor: null`. Sus aplicaciones e importes son por confirmar, no son
una segunda fuente de saldos. Las referencias incluyen cliente y notas; el
outbox evita enviar el abono antes de la emisión o después de un rechazo padre.

`meta['pagos:metodos']` contiene el catálogo público y su huella de acceso; se
retira junto con las lecturas. `meta['pago:intencion']` sigue representando solo
el intento REST incierto existente e impide crear otro pago local paralelo. No
contiene tokens ni permite reutilizar el contexto de otra cuenta.

`operacion_sync.solicitud_hash` conserva también las emisiones nuevas. No cambia
su definición SQL ni se publica la huella. La clave interna de emisión deriva
de la nota y mantiene una sola salida por partida ante repeticiones. El libro
de inventario y los saldos oficiales siguen siendo transaccionales del servidor.

## Resumen del panel (T8.1b-t)

El panel consulta las tablas existentes con RLS; no crea tablas ni migra datos.
La respuesta pública estricta reúne periodo y día local, fecha de generación,
vigencia y cinco indicadores nullable según permisos y capacidades. Ventas,
deuda y porcentajes conservan texto decimal exacto; no contiene clientes,
costos, contactos, claves de idempotencia ni huellas privadas.

`BaseLocal.meta['panel:resumen']` guarda solo el resumen público, su fecha de
guardado, huella de derechos y generación. `meta['panel:generacion']` identifica
las lecturas vigentes. Ambas se comprueban dentro de la transacción local junto
con contexto y acceso; retirar lecturas elimina el resumen y rota la generación.
Una instancia anterior no puede restaurar ni borrar una copia de otra generación.
No cambia el outbox ni adelanta saldos, ventas o existencias por confirmar.

La caché en memoria de la API conserva hasta 200 contextos, durante dos minutos.
Su revisión privada usa identidades y versiones de cliente, nota, cotización,
tarea, producto, almacén y existencia, después de autorizar la lectura dentro
de RLS. Las definiciones, aislamiento y mediciones están en docs/PANEL.md y
docs/REGRESION_PANEL.md. No hay una caché compartida entre procesos.

## Entrega y copia de notificaciones (T8.2a-j)

Se conserva notificacion de T7.2. push_suscripcion agrega registrada_en y un
índice único para una suscripción activa por dispositivo y tipo; las versiones
anteriores se conservan para las referencias de entrega. No se publica el
endpoint, token ni las claves. La API liga el dispositivo propio a la sesión
vigente; el worker comprueba una sesión activa del destinatario y ese negocio.

notificacion_entrega es una tabla técnica con PK
(empresa_id,notificacion_id,push_suscripcion_id), FK compuesta a notificacion,
RLS forzada, estado, intentos (hasta cinco), proximo_intento y enviada_en.
Un trigger comprueba que la suscripción pertenezca al destinatario. No contiene
payloads ni errores del proveedor. Se consulta por SQL tipado, sin modelo Prisma
nuevo. nucleo_jobs.agenda_push guarda solo empresa, próxima revisión y última
publicación; el despacho limitado se audita y publica por la cola existente.
Migración 202610260001_entregas_push.

La copia local usa meta['avisos:generacion'], páginas por filtro/cursor y tickets
de solicitud. Guarda como máximo diez páginas de cincuenta avisos públicos,
con fecha, huella y generación. El acuse de lectura actualiza las páginas e
invalida solicitudes anteriores. Retirar lecturas elimina esas claves y rota
la generación. meta['push:dispositivo'] solo contiene el UUID propio, sin claves
o endpoints; cerrar sesión borra esa base. No agrega entidades al outbox ni
altera el esquema Dexie.

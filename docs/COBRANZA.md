# Recordatorios de cobro

## Comprobantes privados

`POST /api/v1/pagos/comprobantes` recibe multipart con `cliente_id` y
`comprobante` (PDF, JPEG, PNG o WebP, hasta 5 MiB). Exige permiso de cobro,
cliente accesible y suscripción en escritura. Verifica contenido real, regenera
imágenes sin metadatos, asigna nombre y clave propios y cuenta bytes en la cuota.
Devuelve metadatos públicos con autor; nunca rutas. Un rollback puede dejar un
objeto huérfano que retira el mantenimiento conservador existente después de 24 h.
`GET /api/v1/pagos/:id/comprobante` autoriza primero el pago y su cliente actuales.
Comprueba tamaño y SHA-256 del objeto y lo entrega como adjunto privado sin caché,
con sandbox y nosniff. No existe descarga pública por identificador de archivo.
La baja del cliente, la pérdida de alcance o un archivo retirado impiden descargar.

Subir no registra dinero. El pago solo acepta un comprobante de su misma empresa
subido por la membresía que cobra. En Registrar pago, Archivo opcional sube el
comprobante después de elegir cliente. No registra dinero. El fallo de subida
bloquea Registrar pago hasta reintentar o elegir Continuar sin comprobante.
El identificador confirmado se guarda en el intento persistente de pago; recarga
y reintento conservan archivo, cuerpo y clave. Cambiar cliente retira el adjunto
de la captura. El recibo ofrece Descargar comprobante, también en consulta para
contador. Requiere conexión y revalida acceso en el servidor; no precarga ni guarda
el binario en IndexedDB. Salir, cambiar de sesión o perder permisos descarta una
respuesta tardía. El PDF del estado de cuenta conserva su visor y compartir existentes.
Pruebas: `node --test scripts/comprobantes-*.integration.mjs` tras build.

En Ajustes > Recordatorios de cobro, el dueño puede consultar y guardar los días
y la hora local. Un calendario vacío suspende nuevos recordatorios. Un conflicto
o respuesta incierta exige volver a consultar; nunca se reintenta automáticamente.
La preferencia de notificación existente se conserva; los adaptadores push son T8.2.
Prueba: `node scripts/cobranza-configuracion-ui.e2e.mjs` después de `pnpm build`.

T7.2 prepara recordatorios, notificaciones internas y mensajes sugeridos. El
envío por WhatsApp es manual. La persona revisa el texto y decide abrir el enlace;
el servidor no abre chats, envía mensajes ni comprueba su entrega o recepción.
La pantalla «Cobros de hoy» está disponible desde Cobranza. La configuración en
la app conserva T7.3c.

## Configuración

Las rutas privadas usan el prefijo `/api/v1`. Solo el dueño puede consultar
`GET /cobranza/configuracion` y guardar `PUT /cobranza/configuracion`, con la
capacidad `ventas`. La respuesta incluye la zona horaria actual del negocio.
Ejemplo sintético para una configuración cuya versión conocida es 1:

```json
{
  "version": 1,
  "dias_recordatorio": [-3, 0, 3, 7, 15],
  "hora_aviso": "09:00:00",
  "notificar_push": false
}
```

Los desplazamientos son días respecto al vencimiento: -3 es tres días antes;
0 es el día de vencimiento; 3 es tres días después. Se admiten hasta 32 valores
distintos entre -365 y 365. Un arreglo vacío suspende la generación. El servidor
ordena los valores; una versión anterior produce `409 VERSION_CONFLICT`.
La notificación interna se crea siempre. `notificar_push` guarda la preferencia
para T8.2; esta entrega no envía Web Push ni FCM.

Al registrar una empresa se crea una sola configuración con estos cinco días,
las 09:00 y push desactivado. La migración completa los negocios existentes.
Una suscripción de consulta permite leer la configuración; no permite cambiarla.
Gratis y el modo de solo exportación no habilitan estas rutas de cobranza.

## Proceso diario

El proceso se ejecuta con el worker del repositorio:

```text
pnpm worker:api
```

Al iniciar y cada minuto revisa las marcas pendientes, sin superponer ciclos.
La agenda global solo contiene identificadores y marcas técnicas. Cada operación
de negocio fija su empresa dentro de una transacción RLS usando `nucleo_app`.
No se necesitan credenciales privilegiadas nuevas ni otra base de datos.

La publicación espera la hora de la empresa y programa la siguiente fecha en su
calendario local, incluso cuando un día dura 23 o 25 horas. Trabajo, marca y
auditoría se confirman juntos. Cambiar hora, días, zona o estado reactiva la marca.
El generador vuelve a comprobar la hora y zona vigentes de un trabajo encolado.
Una empresa suspendida se omite; generar requiere suscripción de escritura y ventas.

Se recorren hasta cien notas por transacción, con cursor por UUID. Solo cuentan
notas emitidas con saldo positivo y clientes activos que aceptan contacto.
Se usa la plantilla activa `cobro` de WhatsApp. El mensaje conserva centavos con
decimal.js y el formateador exacto; no transforma importes monetarios a `number`.

El destinatario es el vendedor de la nota si puede cobrar y tiene acceso al cliente;
en otro caso, un integrante activo de Caja o el dueño. El recordatorio es único
por empresa, nota y día. Su notificación tiene texto genérico, sin nombre del
cliente, folio, teléfono ni importe. Un fallo revierte ambas filas y la auditoría.
Repetir un trabajo, incluso concurrentemente, conserva una sola notificación.

El worker cede después de diez lotes o sesenta segundos y deja una continuación
durable. La cola permite cinco reintentos con espera creciente. Los errores
persistidos y los logs son generales. Un trabajo de un día ya terminado se omite;
el proceso diario continúa con los desplazamientos correspondientes al día actual.

## Consulta y confirmación manual

- `GET /recordatorios-cobro`: usa la fecha de la empresa por omisión; acepta
  `fecha`, `estado`, `q`, `limit` de hasta 50 y `cursor`. Respeta el alcance actual
  de clientes y notas. Devuelve saldo y mensaje calculados con los datos vigentes.
  El enlace solo se entrega a quien puede cobrar y si existe un teléfono válido.
- `POST /recordatorios-cobro/{id}/marcar-enviado`: requiere `{"version": 1}`,
  permiso de cobro, cliente y deuda vigentes, teléfono válido y plantilla activa.
  Registra la declaración manual con fecha y actor en bitácora. No ejecuta el enlace.
  Otra versión produce `409 VERSION_CONFLICT`. No cambia el saldo ni registra pagos.
- `POST /recordatorios-cobro/{id}/whatsapp`: requiere la misma versión y permiso
  de cobro. Prepara el enlace al solicitar abrir el chat, con saldo, consentimiento,
  teléfono, plantilla y acceso vigentes. Rechaza avisos ya atendidos. No modifica
  versión, estado, dinero ni auditoría. La app debe usar esta respuesta actual
  al abrir WhatsApp; el enlace de una lista anterior no sustituye la comprobación.

Un pago completo, oposición, bloqueo, anonimización o pérdida de acceso retira
el recordatorio de la consulta operativa e impide confirmar una captura anterior.
Se conserva la historia en la base. Las respuestas privadas usan `no-store`.

## Cobros de hoy en la app

Desde Cobranza abre «Cobros de hoy». La lista móvil y la tabla de escritorio
muestran avisos del día de la empresa. Puedes buscar cliente o folio y recorrer
páginas de cincuenta; el orden de la tabla solo afecta esa página. «Confirmados»
muestra avisos cuyo envío fue confirmado y que aún tienen deuda y contacto vigentes.

Abre un mensaje para revisar cliente, folio, vencimiento y saldo. «Enviar por
WhatsApp» prepara una copia vigente en la API antes de solicitar abrir el chat.
La persona revisa y envía en WhatsApp. Al volver, «Marcar enviado» registra su
confirmación manual; preparar el chat nunca confirma el envío por sí mismo.

Las acciones requieren permiso de cobro y suscripción de escritura. Contador
puede consultar sin atender. Cambiar usuario, empresa, permisos, filtro, conexión
o ruta invalida una preparación pendiente. Una respuesta incierta de confirmación
pide actualizar la lista para revisar su estado, sin repetir automáticamente.

La consulta operativa requiere conexión, igual que el resumen vigente de cobranza.
Al desconectarse se retiran mensajes y enlaces de la vista. Los recibos locales y
los datos persistentes existentes conservan su consulta sin red. No se guardan
enlaces de contacto para abrirlos después sin revalidar consentimiento.

## Verificación de la vista

```text
pnpm e2e:cobros-hoy
node scripts/cobros-hoy-ui.e2e.mjs --capturas
```

El segundo comando reutiliza el build y genera las capturas. Las pruebas
interceptan la navegación externa y nunca contactan WhatsApp o personas.

## Verificación general

```text
pnpm test:recordatorios:api
pnpm test:pagos:sync
pnpm e2e:pagos
pnpm lint
pnpm typecheck
pnpm check:emoji
```

Las variantes `:compilada` reutilizan el build. CI descubre las integraciones por
el patrón existente; `e2e:pagos:compilada` incluye los recibos locales. Todas las
cuentas, notas y contactos de prueba son sintéticos en `nucleo_test`.

T7.2m aprobó build, 2298 pruebas generales, la batería completa de 1214
integraciones y 16 E2E. Después del refuerzo de horario repitió las 37 integraciones
de recordatorios y la suite API. Lint, tipos y detector quedaron en verde.
Los fixtures independientes limpian la configuración con el migrador de la base
de pruebas, sin conceder borrado al rol de la API. No hubo push ni CI remoto.

La captura de pagos y la emisión de notas sin conexión están terminadas en
T7.6a-o. Consulta [la guía de venta y cobro sin conexión](VENTA_COBRO_SIN_CONEXION.md)
para preparar el dispositivo, registrar abonos dependientes y revisar rechazos.
La captura local conserva el recibo provisional y la operación juntos; los saldos
oficiales cambian al confirmar el servidor. Un intento REST incierto conserva su
identidad y exige conectar para comprobarlo. Cancelaciones y comprobantes siguen
requiriendo conexión.

La bandeja de notificaciones y los adaptadores push conservan T8.2. El verificador
nocturno de saldos sigue detectando diferencias sin reparar dinero automáticamente.

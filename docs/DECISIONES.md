# Decisiones de Núcleo

## 2026-12-02 · Lectura de documentos por lote (T3.3f)

El historial de producción reportó alrededor de 16 segundos para una página de
cinco registros con documentos. La API pedía la cabecera, la autorización y las
partidas de cada documento por separado. El tiempo de cada viaje a Supabase se
acumulaba.

Bootstrap y pull primero eligen hasta 26 referencias por lector. Para las
copias activas bloquean sus clientes y cabeceras por lote, verifican versión
y alcance y reúnen sus partidas o aplicaciones en una sola consulta. Esto
mantiene en cuatro las consultas del lector que devuelve documentos activos
en la página. La API entrega hasta 25 registros por página, con el mismo
cursor y la misma ventana de descarga. Las copias inválidas conservan su
posición para que el cursor pueda entregar los registros siguientes.

## 2026-12-01 · Reanudar la sincronización web (T3.3e)

Cambiar de pestaña deja avanzar la sincronización mientras el navegador pueda
ejecutarla. Volver al primer plano aprovecha el ciclo que ya está en curso.
Si el navegador suspende o cierra Núcleo, el motor retoma el cursor de la última
página confirmada. IndexedDB guarda juntos los datos de esa página y su avance.

Los cortes de red y errores HTTP 500 reintentan la página pendiente con espera
creciente. Si el servidor rechaza el cursor con `409 ESTADO_INVALIDO`, el motor
retira las lecturas anteriores y descarga los datos autorizados. El navegador
determina cuándo se puede ejecutar una pestaña en segundo plano. [Ciclo de vida de páginas en Chrome](https://developer.chrome.com/docs/web-platform/page-lifecycle-api).

## 2026-12-01 · Vincular cotizaciones de una demo anterior (T9.7d)

Las cotizaciones emitidas conservan sus datos históricos. Las primeras demos
omitían el vínculo con la oportunidad. Una migración permite completar ese
campo solo cuando la empresa, el cliente, el folio original y la bitácora
identifican una cotización y una oportunidad de demostración. El comando
reutiliza ambas filas y conserva las asociaciones existentes. El disparador de
versión registra el cambio para que llegue al dispositivo al sincronizar.

## 2026-11-27 · Adopción de Android One UI 9 sobre Ionic (`feat/one-ui-9`)

Por instrucción y aprobación explícita del usuario sobre el diseño de `galeriaoneui.html`, se adopta la estética e interacción de Android One UI 9 en `apps/app` manteniendo íntegras todas las etiquetas `<ion-*>` existentes (sin reemplazarlas por elementos planos):

1. **Conservación de `<ion-*>`:** los componentes de Ionic (`ion-button`, `ion-input`, `ion-select`, `ion-modal`, `ion-alert`, `ion-list`, `ion-item`, `ion-segment`, `ion-toggle`, `ion-radio`, `ion-checkbox`, etc.) se mantienen y se estilizan mediante tokens CSS y `::part(...)` para conservar contratos de accesibilidad, formularios reactivos y pruebas existentes. Los controles propios de One UI 9 que complementan la interfaz (combobox con typeahead, selector de hora, calendario interactivo, anillo de salud, barras segmentadas, ripple/FLIP) se integran sin romper los selectores de Ionic.
2. **Superficies, color y temas:** se habilita el efecto vidrio translúcido (`.glass` con `backdrop-filter` y respaldo sólido con `prefers-reduced-transparency`), blobs ambientales discretos (`aria-hidden="true"`), radios One UI (`28px` / `20px` y píldoras `999px`), curvas con resorte (`--spring`, `--emph`, `--expo`), matiz configurable (`--hue`), y el cuarto tema **AMOLED** además de Auto, Claro y Oscuro. La personalización visual completa vive en **Ajustes**.
3. **Cero emojis:** todo emoji presente en la referencia `galeriaoneui.html` se sustituye por iconos SVG de Ionicons, manteniendo `scripts/check-no-emoji.mjs` en verde.
4. **Contraste AA y CSP:** las paletas base `:root` y `:root.ion-palette-dark` en `apps/app/src/theme/tokens.css` conservan valores hexadecimales que superan `scripts/contraste.spec.mjs`, y cualquier actualización al script inicial de tema en `index.html` actualiza su hash SHA-256 en `infra/Caddyfile`.

## 2026-11-24 · Stripe Checkout en modo de prueba (T-SUS.5a)

La solicitud de integrar pagos amplía la exclusión de pasarela del MVP para
un piloto local de Inicio mensual, en MXN y con tarjeta. El total proviene de
una oferta de prueba configurada en Stripe, se compara en el servidor y se
guarda con el intento. El Dueño activo y verificado con mayor antigüedad
puede autorizarlo con su contraseña. La autorización dura cinco minutos y
se asocia con la sesión y el negocio. La transferencia de titularidad y la
reautenticación exclusiva con Google se revisarán antes de producción.

El evento confirmado se concilia en la misma petición, con reintentos de
Stripe y registro transaccional por factura. La cobertura vence al final del
periodo confirmado. Puede cancelarse la renovación con efecto al final del
periodo. Las cuentas de prueba deberían dedicarse a Núcleo y mantener activo
el endpoint hasta que expiren los intentos y las suscripciones abiertas.

## 2026-11-24 · Historial y reactivación en la PWA (T-SUS.3c)

Tras el vencimiento, el Dueño ve su historial en **Ajustes > Plan y uso**.
Cuando el operador aplica Gratis manualmente, el Dueño lo puede abrir con
**Consultar historial y exportar**. La misma vista permite filtrar registros
y descargar los datos del negocio en JSON.

Al subir de plan, las membresías excedentes permanecen suspendidas hasta que
el Dueño cambia su estado a **Activa** en **Ajustes > Equipo e invitaciones**.
La API verifica el cupo del plan vigente antes de guardar la reactivación.

## 2026-11-23 · Registrar vigencia manual (T-SUS.3b)

El operador autorizado por `OPERADORES_PLANES_IDS` puede enviar al
`POST /api/v1/admin/cambiar-plan` los campos opcionales `periodo_actual_fin` y
`gracia_hasta`, además de `empresa_id`, `plan_clave` y `motivo`. Las fechas
incluyen hora y zona en formato ISO 8601. El fin debe quedar en el futuro.
Si se registra gracia, debe terminar después del periodo. Gratis no admite
fechas de cobertura. Durante la gracia se conservan los derechos pagados.

Registrar una cobertura nueva inicia el periodo al momento del cambio y
conserva el anterior para auditoría. Repetir las mismas fechas del plan vigente
mantiene su identificador. Al terminar la cobertura y, si se registró, la
gracia, la API aplica Gratis al comprobar el acceso. Si el operador activa un
plan después del vencimiento de un negocio inactivo, se concilia primero el
cupo y el Dueño decide a quién reactivar.

En desarrollo o prueba, compila `shared` con `pnpm --filter shared build`.
Después, usa el UUID del negocio y la base local correspondiente. Por ejemplo:

```sh
pnpm admin:cambiar-plan <empresa_id> negocio "Registro manual" --dev --fin=2027-01-01T00:00:00-06:00 --gracia=2027-01-08T00:00:00-06:00
```

## 2026-11-23 · Cambios manuales y cupo de Gratis (T-SUS.3a)

La API y la consola local usan la misma función de cupo con permisos del
invocador y contexto RLS. La suspensión, revocación y bitácora comparten una
transacción. El criterio de vencimiento se reutiliza también al cambiar el plan
de un negocio que no abrió la app después de terminar su cobertura.

Al bajar manualmente a Gratis, se registra una suscripción nueva y se conserva
el contrato anterior con sus ajustes. Se aplica el cupo de Gratis antes de
activar su registro. La consola limita el contexto de empresa a la transacción
y conserva su restricción a bases de desarrollo y prueba.

## 2026-11-23 · Cupo de usuarios al volver a Gratis (T-SUS.2)

Al regresar a Gratis por fecha, el servidor conserva al Dueño activo y
verificado con la membresía más antigua. Este criterio es provisional hasta
contar con un titular designado. Si falta un Dueño elegible, conserva el equipo
para recuperación. El límite se toma del catálogo y se reserva al menos un
lugar para el Dueño. Las membresías vencidas, invitadas o ya suspendidas
conservan su estado.

La primera petición autenticada de la empresa concilia los excedentes y la
operación manual de cambio de plan por API también concilia antes de cambiar
la oferta. La suspensión, la revocación de sesiones de esa empresa y la
auditoría se confirman juntas bajo el bloqueo de cupos. Login, refresh y cambio
de empresa comprueban el cupo incluso antes de que se confirme una suspensión.
El cambio manual quita una fecha de cobertura concluida y la registra en la
bitácora. Las membresías suspendidas conservan su identidad y el Dueño las
reactiva explícitamente desde Equipo con el cupo vigente.

## 2026-11-23 · Regreso a Gratis por fin de cobertura (T-SUS.1)

Al concluir el periodo de un plan de pago o la gracia registrada, los derechos
efectivos provienen de la oferta Gratis sembrada. Una cancelación programada
termina con el periodo pagado. La API realiza el cálculo por petición, conserva
la suscripción anterior y deja de aplicar sus ajustes. Las restricciones
administrativas sin fecha de cobertura conservan sus modos de acceso.

La baja conserva clientes, ventas, pagos, inventario y CRM. El cupo de Gratis
se usa para nuevas altas. El historial que se consulta por `/exportaciones/historial`
requiere los permisos de administración de plan y exportación, se pagina por
sección y usa el aislamiento de la sesión. La descarga existente de empresa
incluye los movimientos del inventario y conserva las partidas y aplicaciones
históricas. La consulta muestra resúmenes y el archivo JSON contiene el detalle.

El cambio aplica derechos efectivos por fecha. T-SUS.2 incorporó la suspensión
de excedentes. La designación de titular corresponde a una tarea posterior.

## 2026-11-23 · Operadores de cambio manual de plan (T-SUS.0)

La marca `es_sistema` identifica roles sembrados, incluido Dueño. Para autorizar
`POST /api/v1/admin/cambiar-plan`, la API exige una sesión vigente y que su
`usuario_id` figure en `OPERADORES_PLANES_IDS`. La lista procede de la configuración
de la API, se valida como UUIDv7 separados por comas y queda vacía por omisión.
Esto separa la operación de Núcleo de `plan.administrar`, que conserva su alcance
de negocio. El servicio comprueba al operador antes de consultar el plan o asumir
el contexto RLS de la empresa destino, y registra su identidad en la auditoría.

Para otorgar o retirar acceso HTTP, actualizar la configuración de la API y
reiniciar sus réplicas. Usar cuentas internas con correo verificado y membresía
activa, y aprovisionarlas explícitamente por entorno. El CLI local conserva
su autorización por credenciales de la base y su restricción a desarrollo y
pruebas. La fase 0 puede desplegarse con la lista vacía para cerrar el cambio por
HTTP mientras se configuran los operadores.

## 2026-11-16 · Retiro de ilustraciones decorativas de la lista negra visual

Por instrucción explícita del usuario, se retira la prohibición de ilustraciones decorativas de la lista negra de la sección 6.5 y de las pautas de imágenes de la sección 6.4 de `AGENTS.md`. Se permiten ilustraciones sobrias (por ejemplo en estados vacíos, ayuda contextual o pantallas de incorporación) siempre que respeten la paleta y tokens del sistema, sin perder la densidad y sobriedad de la aplicación. La prohibición de gradientes/degradados se mantiene estricta y vigente en la lista negra.

## 2026-11-12 · Despliegue autoalojado: almacenamiento híbrido, Supavisor y proxy de confianza

La infraestructura de producción cambia a un servidor local administrado con
Dokploy, con el frente en Cloudflare Pages conectado por Cloudflare Tunnel y la
base en Supabase (PostgreSQL 18). Cuatro ajustes de la API lo soportan:

**Almacenamiento híbrido (disco principal, R2 respaldo).** Antes la fábrica de
`ArchivosModule` elegía R2 o disco de forma exclusiva. Ahora, con R2
configurado, `HibridoStorageService` escribe primero en el disco del contenedor
(la copia que sirve las lecturas) y replica la misma clave en R2; un fallo del
respaldo no regresa la escritura local, solo deja aviso en el registro. Si el
disco no tiene el objeto, la lectura cae a R2 y re-materializa la copia local.
La clave nace una sola vez en el híbrido; `guardar` de disco y R2 delega en un
nuevo método `escribir(empresa_id, clave, contenido)` para que ambos destinos
respeten esa clave. La limpieza sigue iterando por el disco (fuente de verdad).

**Pool de Prisma detrás de Supavisor (puerto 6543, modo transacción).** El
adaptador `PrismaPg` ya no cachea sentencias preparadas con nombre (requisito
del multiplexado por transacción), agrega keep-alive y TLS exigido cuando el
servidor no es local, y `conexionAplicacionSchema` acepta la base `/postgres`
de Supabase además de `nucleo_dev`, `nucleo_test` y `nucleo_prod`. El pool
sigue en `max: 10`: agrandarlo solo consume puertos del pooler.

**Proxy de confianza y CORS.** Con `NODE_ENV=production` Express confía un
solo salto (`trust proxy`, el túnel de cloudflared) para que el throttler lea
la IP real del cliente. El CORS permitía solo orígenes de Capacitor y ahora
incluye el frente desplegado mediante `APP_ORIGIN` (mismo valor que ya usa la
verificación de origen del refresh).

**Cookie de sesión entre dominios.** El frente (Pages) y la API viven en
dominios distintos: en producción la cookie de refresh pasa de `SameSite=Lax`
a `SameSite=None; Secure`; el cliente nativo no cambia (no usa cookie).
La app web debe enviar las peticiones con credenciales incluidas.

## 2026-11-11 · Envío de correo real por SMTP

El `Mailer` solo tenía el adaptador de desarrollo (`LocalMailer`, escribe en
`tmp/correos`); verificación de correo, invitaciones y recuperación de contraseña
nunca salían por Internet y, con `NODE_ENV=production`, el envío local lanzaba
error dentro de la transacción de registro. Se agrega `SmtpMailer` sobre
`nodemailer` con `SMTP_URL` y `MAIL_FROM` del entorno, ambas obligatorias en
producción: la API no arranca sin correo real porque el registro y las
invitaciones dependen de él. En desarrollo siguen funcionando sin configurar.

La selección es por fábrica en `AuthModule`: con `SMTP_URL` presente usa SMTP y,
sin ella, el adaptador local. El mensaje es de texto plano con remitente, asunto
y contenido validados por `correoSalidaSchema` (rechaza saltos para impedir
inyección de cabeceras). Falta por decidir más adelante: plantillas HTML y
dominio propio de envío; para el MVP basta texto plano y el proveedor que
configure cada despliegue.

## 2026-11-11 · Almacenamiento de objetos en Cloudflare R2

La API se despliega en Render, donde el disco es efímero: los archivos (imágenes
de producto, comprobantes, PDF y exportaciones) no pueden vivir solo en
`STORAGE_DIR` si el proceso se recrea. Se implementa el adaptador `R2StorageService`
sobre la API de S3 con `@aws-sdk/client-s3` 3.1165.0 (R2 es compatible con S3);
la elección del adaptador es por entorno: con las cuatro variables
`R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` y `R2_BUCKET`
completas la API guarda en R2 y, sin ellas, sigue usando disco local. El esquema
de entorno exige las cuatro juntas para no quedar a medias.

El cubo se mantiene privado: los objetos solo salen por las rutas autenticadas
de la API, igual que con el disco; no hay acceso público ni URLs firmadas.
Las claves conservan la forma `empresa_id/uuidv7` del contrato `StorageService`,
con la misma validación, límite de 10 MB y limpieza de huérfanos por antigüedad
(recorrido con `ListObjectsV2` paginado por `LastModified`). El borrado es
idempotente y un objeto ausente se traduce a `NO_ENCONTRADO`. La verificación se
hace con `pnpm r2:check`, que sube, lee y elimina un objeto de prueba sin
imprimir credenciales. No se cambia el contrato ni los consumidores; el costo de
R2 es de uso y no se habilita nada público.

## 2026-10-30 · Google en Android con Credential Manager (T8.6e)

La prueba inicial con Custom Tabs y una redirección de esquema personalizado no se
conserva: la guía vigente de Google deja de admitir esos esquemas en Android por
riesgo de suplantación. Se sustituye por un plugin local de Capacitor que usa
Credential Manager y `GetSignInWithGoogleOption`, con el cliente web ya usado por
la API para recibir exclusivamente un ID Token. No se añade una URI de redirección,
un secreto ni un token de Google al WebView.

El ID Token se entrega al endpoint existente `/auth/google`; la sesión de Núcleo
continúa guardando únicamente el refresh rotatorio en SecureStorage. Las versiones
fijas son Credentials 1.6.0 y Google ID 1.2.1. Esta elección sigue la guía oficial
de [Credential Manager](https://developer.android.com/identity/sign-in/credential-manager-siwg-implementation)
y evita el flujo nativo de Custom Tabs que Google ya desaconseja.

El wrapper de Capacitor 8 requiere un compilador Java 21. El JDK 25 disponible
en la terminal no satisface esa selección de toolchain; el JBR 21 ya incluido en
Android Studio sí. `android:debug` prioriza `NUCLEO_JAVA_HOME`, así que ese valor
debe estar vacío o apuntar a Java 21 para no ocultar el JBR compatible.

## 2026-10-29 · Autenticación con Google OAuth2 (T8.6)

- Se aprueba la creación de la tarea T8.6 para integrar inicio de sesión con Google (OAuth2 / OpenID Connect) en el login.
- Flujo de autenticación: se prioriza la verificación del Google ID Token (emitido por Google Identity Services en web o por flujo OAuth2 PKCE/Capacitor en Android). El backend valida criptográficamente el token (emisor accounts.google.com, audiencia coincidente con GOOGLE_CLIENT_ID, expiración y email_verified = true).
- Identidad global multiempresa: usuario es una tabla global. Si existe un usuario con el mismo correo verificado, se vincula con google_id. Si es nuevo, se crea el usuario con contraseña inhabilitada y se continúa con el flujo de selección o creación de empresa y membresía.
- Sesiones y refresh tokens: se reutiliza completamente la infraestructura de sesiones existente (JWT de 15 minutos en memoria, refresh token rotatorio de 256 bits guardado como SHA-256 en cookie HttpOnly en web y almacenamiento seguro en Capacitor).
- Entornos de desarrollo y CI: las credenciales de Google (GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET) son opcionales en .env; si no se configuran, el módulo opera en modo desactivado sin romper el inicio de sesión local por contraseña ni los entornos de prueba.
- Interfaz: el botón de acceso con Google respeta el sistema de diseño de Núcleo (sección 6 de AGENTS.md), usando un SVG sobrio sin emojis, colores y contraste AA acordes a los tokens --nu-*.

## 2026-10-24 · Actualización incremental de recibos (T7.1q3)

- La copia completa conserva las aplicaciones históricas de pagos cancelados,
  sin idempotencia ni hashes internos. Se aplica la misma autorización de la consulta REST.
- Bootstrap incluye noventa días locales y pagos aplicados con saldo sin aplicar.
  Pull agrega cambios del cliente y aplicaciones, y emite bajas sin datos por
  privacidad o al terminar esa ventana a medianoche del día 91.
- La generación del contexto firmado de descarga pasa a 2. Los checkpoints de
  la etapa que solo descargaba pagos en bootstrap se reemplazan por una descarga
  completa; así no queda una cancelación antigua fuera del traslape. Se conserva
  el formato y la firma de cursores existentes y el manejo de 409 del motor.
- Registro y cancelación por push conservan T7.1q6; la captura sin red, T7.6.

## 2026-10-23 · Lista de pedidos conectada al dispositivo (T6.3i15)

- La lista usa PedidosLocales y observación reactiva, con filtros, cursores,
  nombres autorizados y pendientes. Actualizar solicita sync y no ejecuta GET
  /pedidos. Al cambiar identidad se retira la colección anterior.
- El E2E descarga 52 pedidos reales, corta la red, pagina 50/2, regresa y filtra
  por folio sin lecturas REST del dominio. Contador consulta sin captura; Caja
  no accede. Se verifican seis capturas con axe en ambos temas.
- El botón de captura conserva su requisito de conexión hasta conectar el
  formulario local en T6.3i17; el detalle conserva su integración de T6.3i16.

## 2026-10-23 · Lectura reactiva de pedidos (T6.3i13)

- Lista y detalle consultan exclusivamente IndexedDB con liveQuery. Revalidan
  identidad, huella, permisos, modo, alcance de vendedor y cliente vigente dentro
  de la misma transacción. Un retiro o cliente bloqueado deja de exponer el documento.
- La vista usa el nombre autorizado actual del cliente y distingue folio local,
  revisión, pendientes y operaciones por revisar. Pagina por UUID con filtros
  de estado, cliente y texto sin depender de acentos o mayúsculas.
- Cambiar identidad invalida el lector retenido. Los derechos restaurados
  permiten consultar sin guardar credenciales ni habilitar transporte HTTP.
  La ficha CRM y el PDF de pedido conservan sus entregas de integración separadas.

## 2026-10-23 · Copias oficiales y propuestas de pedido (T6.3i12)

- Descargar otro borrador conserva la propuesta pendiente y guarda su copia
  oficial aparte. Una copia confirmada, parcial, surtida o cancelada prevalece
  en la vista; la propuesta íntegra sigue en outbox sin cambiar una operación
  en vuelo ni adelantar su confirmación.
- Las marcas del servidor ordenan retiros y restauraciones de igual versión.
  Una página antigua no revive un pedido retirado. Adoptar una respuesta REST
  autorizada no avanza el cursor; una versión igual o menor no reemplaza la copia.
- El comportamiento existente de cotizaciones se conserva y se verifica junto
  a los casos de pedidos dentro de la misma suite de descargas.

## 2026-10-23 · Edición local de pedidos (T6.3i11)

- Editar exige revisión local vigente, borrador propio, cliente disponible y
  ausencia de retiro o errores pendientes. Encadena una nueva captura sin
  cambiar el sobre anterior ni el folio/versión oficiales.
- Se resuelven vendedor y dirección omitidos contra la copia anterior antes de
  revalidar referencias. Esto impide conservar una dirección retirada o del
  cliente anterior al cambiar de cliente. Un nulo explícito permite retirarla.
- La confirmación atrasada del alta incorpora el folio y conserva la edición
  posterior; IndexedDB revierte propuesta y revisión si no logra encolar.

## 2026-10-23 · Borradores persistentes de pedido (T6.3i10)

- Crear guarda captura completa y operación en una transacción IndexedDB que
  revalida identidad, época, huella, permisos, modo, cliente y vendedor. Un fallo
  de outbox revierte el documento y el borrador sobrevive a reabrir la base.
- La dirección opcional debe pertenecer al cliente y seguir disponible. Se
  registra como referencia local junto al cliente; el motor genérico espera
  sus confirmaciones antes de enviar el pedido. Los metadatos de presentación
  y dependencias nunca forman parte del sobre HTTP.
- La API vuelve a autorizar al reconectar. Este repositorio todavía no conecta
  pantallas ni habilita escrituras HTTP desde una sesión local restaurada.

## 2026-10-23 · Confirmaciones locales de pedidos (T6.3i9)

- La propuesta local usa Decimal y conserva folio/versión oficiales. Los
  surtidos son cero en borradores; una copia confirmada o parcial prevalece
  sobre propuestas atrasadas y conserva sus cantidades históricas.
- El adaptador valida identidad, empresa, autor, versión y cliente antes de
  confirmar. Reaplica solo propuestas no bloqueadas; conflictos y dependientes
  se conservan para revisión. No modifica operaciones en vuelo.
- vista_pedido guarda únicamente el nombre autorizado de presentación fuera
  del sobre HTTP. Dirección, entrega y notas conservan la diferencia entre
  opcional ausente y nulo explícito, igual que el contrato REST existente.

## 2026-10-23 · Regresión de API de pedidos sync (T6.3i8)

- La suite específica cubre 24 casos reales de PostgreSQL/HTTP: altas/ediciones,
  duplicados, permisos de consulta/captura, capacidad retirada, autoría mediante
  dos membresías válidas, UUID coincidente entre empresas, conflictos y retiros.
- Veinte altas concurrentes conservan folios consecutivos. Un fallo de auditoría
  revierte pedido, partidas, operación y folio; un segundo intento crea una copia.
  La conversión a nota conserva el vínculo y los precios históricos sin surtir
  ni generar movimientos de inventario desde el pedido.
- Se añaden pnpm test:pedidos:sync y la suite al comando test:pedidos:api. CI la
  descubre mediante el patrón de integraciones existente. La regresión conjunta
  con pedidos, estados, persistencia y folios tiene 55 casos aprobados.

## 2026-10-23 · Pull y revisión de alcance de pedidos (T6.3i7)

- Pull incorpora cambios de cabecera, partidas/surtidos, nombre y estado del
  cliente y nota vinculada. El orden agrega esas marcas con microsegundos y
  conserva el traslape existente. Las bajas por privacidad y salida de ventana
  se entregan como delete sin datos; la ventana vence a la medianoche local del día 91.
- Se replica el contador interno de alcance ya usado por cotizaciones. Solo
  reasignar cliente o vendedor lo incrementa; el trigger impide alterarlo desde
  aplicación. Nunca se serializa en REST ni sync. Su revisión forma parte del
  contexto firmado de vendedores para rehacer bootstrap al perder propiedad.
- La migración no cambia RLS ni privilegios de negocio. Se aplica en nucleo_dev
  y nucleo_test; estados, surtidos y conversiones mantienen sus servicios existentes.

## 2026-10-23 · Descarga inicial de pedidos (T6.3i6)

- Bootstrap incorpora pedido como copia completa, con bloqueo de cliente y
  cabecera durante su construcción. Se conserva el alcance de ventas/clientes
  y la selección de clientes del plan; Caja no recibe pedidos y Contador consulta.
- Se descargan borradores, confirmados y parciales, además de pedidos de los
  últimos noventa días locales. Surtidos/cancelados antiguos quedan fuera.
  Los precios históricos y cantidades surtidas viajan juntos; no se publican
  partidas por separado ni se recalculan precios desde el catálogo vigente.
- El cliente acepta la copia completa desde esta entrega para mantener la
  compatibilidad del protocolo. La persistencia de propuestas y las pantallas
  se conectan después. Pull de pedidos permanece desactivado hasta T6.3i7.

## 2026-10-23 · Copia atómica de pedido (T6.3i2)

- La unidad de descarga es pedido completo: cabecera, nombre autorizado del
  cliente, una a cien partidas históricas, cantidades surtidas y nota vinculada.
  Se conservan las referencias a cotización y sus partidas sin exigir que el
  dispositivo haya descargado el documento de origen.
- La copia valida empresa/pedido de cada partida, ids y órdenes únicos, importes
  calculados y totales. Un retiro se comunica como delete; una copia visible no
  contiene filas eliminadas, costos ni datos personales adicionales del cliente.
- La coherencia de surtidos se comprueba en milésimas con el cálculo compartido:
  borrador/confirmado/cancelado sin surtir, parcial con entrega y pendiente, y
  surtido sin pendiente. Cancelado exige fecha y motivo; los demás no los llevan.
  Los surtidos no cambian precios ni totales. Las versiones de partidas pueden
  diferir de la cabecera: el lector de API agregará sus marcas dentro del bloqueo.
- Se publica el contrato sin activar aún bootstrap/pull; esa integración incluye
  el consumidor compatible en T6.3i6, siguiendo la entrega de cotizaciones.
- Verificación: 54 casos nuevos de copia, 846 pruebas shared y 1883 generales;
  lint, tipos, detector y compilación completa aprobados. No cambia la interfaz,
  las migraciones ni los permisos de negocio.

## 2026-10-23 · Contrato de borradores de pedido sin conexión (T6.3i1)

- T6.3i se divide antes de implementar en veinte entregas pequeñas. Se conserva
  el orden de contratos/API, persistencia/vistas y regresiones específicas, sin
  rehacer los estados, surtidos, conversiones ni PDF terminados.
- pedido.crear y pedido.actualizar llevan la captura completa validada con la
  entrada REST existente. La identidad local va en entidad_id; crear exige
  base_version nula y editar la versión oficial conocida. No se admiten empresa,
  actor, folio, totales, estado, cantidades surtidas ni vínculos de conversión
  elegibles por quien envía. El servidor revalidará acceso y recalculará importes.
- Se limita datos a 128 KiB de JSON UTF-8, como en cotizaciones, conservando los
  importes decimales como texto. La cola seguirá limitada a 200 KiB por envío.
- Confirmar, surtir, cancelar y convertir mantienen sus comandos transaccionales
  en línea. El contrato aún no registra manejadores ni activa escritura local:
  ambas integraciones tienen sus propias tareas y pruebas de RLS/idempotencia.

## 2026-10-21 · Descarga privada de cotización (T6.2b)

- GET /cotizaciones/:id/pdf usa ventas.ver, clientes.ver y las capacidades
  ventas y cotizacion_pdf, con los derechos efectivos del negocio. Reutiliza
  el alcance y los bloqueos de consulta de cotizaciones y clientes. Contador
  consulta; Caja y los clientes bloqueados o eliminados quedan fuera.
- La proyección se toma en la transacción de petición: partidas e importes
  históricos; datos comerciales vigentes de empresa y cliente. No se usa
  información de contacto del vendedor ni notas internas. No hay caché de PDF.
- Se genera el binario completo antes de responder, con descarga adjunta,
  nombre saneado y Cache-Control private, no-store. No se crea archivo ni se
  consume cuota. Un evento exportar guarda solo actor, empresa, entidad e
  información técnica; un fallo de auditoría impide entregar el documento.
- La vista previa/compartir continúa en T6.2c; la generación local depende
  del contrato de borradores y sync de T6.1e. T6.2 sigue en curso.

## 2026-10-21 · PDF de cotización compartido (T6.2a)

- Se divide T6.2 antes de ampliar su implementación: plantilla/renderizador,
  endpoint privado, vista previa/compartir y PDF local/regresión de interfaz.
  Esta sesión completa las primeras dos entregas solicitadas.
- La plantilla pura vive en shared/pdf, separado del índice principal. La app
  podrá cargarla de forma diferida junto al generador; hoy el motor pdfmake solo
  se instala en la API. No se agrega su peso al arranque de la PWA.
- El documento usa fondo blanco, el monograma N y Roboto incrustada y recortada
  por pdfmake. Las fuentes vienen con la dependencia, conservan acentos y se
  compartirán con el renderizador local. La tipografía de la interfaz no cambia.
- La entrada del PDF es una proyección estricta sin notas internas, costos ni
  identificadores personales del vendedor. Valida partidas y totales contra el
  cálculo Decimal compartido. El descuento es informativo: ya está incluido.
- La tabla repite cabecera, permite partir filas extensas y numera las páginas.
  No acepta imágenes o fuentes externas ni resuelve URLs o archivos del usuario.
- Roboto conserva sus cifras tabulares por omisión; no requiere activar tnum.
  Las filas ordinarias se mantienen juntas y las extensas pueden continuar.
  Poppler 26.07 omitió fragmentos al rasterizar algunas secuencias de texto;
  PDFium mostró el texto completo en las mismas coordenadas que pdfplumber.
  Las capturas finales se generan con PDFium y ambas páginas se revisan completas.
- pdfmake 0.3.12 y sus tipos 0.3.3 se verificaron en el registro y se fijaron.
  Referencias oficiales: [servidor](https://pdfmake.github.io/docs/0.3/getting-started/server-side/),
  [métodos](https://pdfmake.github.io/docs/0.3/getting-started/server-side/methods/)
  y [tablas](https://pdfmake.github.io/docs/0.3/document-definition-object/tables/).

## 2026-10-21 · Conversión a nota de venta (T6.4f)

- Una cotización aceptada o un pedido confirmado, parcial o surtido crea una nota
  en borrador con todas sus partidas históricas. El surtido sigue registrando la
  entrega física; la nota documenta la venta acordada completa. Emitir es una
  acción separada y explícita que mueve inventario y saldo.
- La nota de origen conserva cliente, vendedor y partidas. Antes de emitir pueden
  ajustarse fecha, condición de pago, almacén y notas; no se sustituyen sus partidas
  al editar la cabecera. El costo vigente se captura al emitir, como en notas directas.
- Hay una sola nota por pedido y por cotización, incluso tras cancelar. Se conservan
  ambos vínculos en conversiones desde pedidos originados en cotización. La relación
  existente se devuelve en el detalle del origen para abrir la nota sin duplicarla.
- El pedido conserva su estado de surtido y avanza su versión al convertir. No se
  cancela mientras tenga una nota activa; una nota cancelada permite cancelar el
  pedido si tampoco tuvo surtidos. La cotización directa pasa a convertida.
- El controlador común de conversiones vive en notas-venta y delega el destino
  pedido al servicio existente. Evita rutas duplicadas y dependencias circulares;
  se conserva el contrato de conversión a pedido ya utilizado por la app.

## 2026-10-21 · Emisión transaccional (T6.4d)

- Emitir genera salidas nv por partida mediante InventarioService aunque el actor
  no pueda registrar movimientos manuales. Se autoriza ventas.emitir y el módulo
  ventas; no se concede inventario.mover. La política de existencia negativa del
  negocio sigue vigente. Costo, movimientos, nota, saldo, actividad y auditoría
  comparten la transacción de petición; cualquier fallo revierte todo.
- La escritura bloquea al cliente antes de la cabecera. Evita el interbloqueo que
  ocurriría si un lector retuviera el cliente mientras espera la nota y el emisor
  intentara subir después el bloqueo del cliente para actualizar su saldo.
- Mientras no existen pagos (T7.1), saldo_cache se recalcula como suma de saldos
  de notas emitidas. T7.1 incorporará aplicaciones y saldos a favor a este cálculo;
  no se presenta esta entrega como implementación de cobranza.

## 2026-10-21 · Preparación de notas de venta (T6.4a-c)

- Notas de venta conserva el cálculo compartido y admite Caja con ventas.emitir.
  Caja solo consulta la referencia operativa y nombre del cliente; no se amplían
  sus permisos para relaciones del CRM. Vendedor y Caja no reciben costo_unitario.
- Emitir exige una clave por empresa y versión de borrador. La clave y su versión
  permanecen en el servidor. Repetir la misma emisión no vuelve a mover inventario
  ni saldo; devuelve el estado autorizado actual, incluso si la nota se canceló
  después. Otra nota o versión con la misma clave se rechaza.
- El costo se toma del producto vigente al emitir; los precios y descripciones
  conservan sus copias históricas. El almacén indicado debe estar activo; si no se
  indicó y hay productos inventariables, se usa el principal activo del negocio.
- El vencimiento usa la fecha documental más los días de crédito actuales del
  cliente; contado vence en la misma fecha. Son días de calendario de la empresa.
- El primer intento de 202610210004 revirtió por un nombre duplicado de CHECK.
  Se corrigió antes de aplicarla, se comprobó con ROLLBACK y se registró el intento
  como revertido; la migración corregida está aplicada en ambas bases.

## 2026-10-21 · Pedidos y conversión de cotizaciones (T6.3f)

- Convertir una cotización aceptada crea un pedido confirmado: la aceptación ya
  fijó lo acordado. Se copian descripciones, unidades, IVA, precios, descuentos e
  importes históricos, incluso si el catálogo cambió. Las condiciones pasan a
  notas del pedido; las notas internas de la cotización permanecen en su origen.
- Cada partida conserva cotizacion_partida_id. Una restricción única por empresa
  y cotización evita crear dos pedidos; la cotización pasa a convertida en la
  misma transacción que el pedido, su folio, actividad y auditoría.
- Surtir registra cantidades acumuladas y estado; no mueve inventario. Las
  salidas se realizarán al emitir la nota de venta en T6.4. Cancelar exige permiso,
  motivo y ningún surtido. Los borradores directos se editan y confirman por autor.
- API y vistas de pedidos requieren internet hasta su tarea de sincronización.
  Las nuevas pruebas integrales y revisión visual de este lote se concentran en
  T6.3g por el orden solicitado por el usuario.

## 2026-10-21 · Cotizaciones conectadas y regresión específica (T6.5m)

- Marcar enviada registra que la persona compartirá la cotización por su medio;
  no realiza un envío externo. Enviar exige borrador propio; aceptar o rechazar
  exige estado enviada, versión vigente y vigencia no terminada según el día de
  la empresa. Cabecera, actividad y auditoría comparten la transacción. El trigger
  impide retroceder y reserva convertida para una cotización aceptada; su comando
  se implementará junto con los destinos documentales en T6.3/T6.4.
- Las vistas conectadas de este lote requieren internet para consultar y guardar.
  Se conserva la captura en memoria ante un conflicto o pérdida de red; no se
  guarda una cotización en Dexie antes de tener su contrato de sincronización.
  Una respuesta de guardado incierta bloquea repetir el alta y pide revisar la
  lista. Borrar la captura al salir o recargar una versión exige confirmación.
- El límite de paginación es numérico después de validar y textual en la consulta
  HTTP. El cliente ahora lo serializa antes de validar y devuelve los errores
  como promesas rechazadas: el error síncrono anterior impedía completar el
  montaje de la página en Ionic. Una regresión unitaria reproduce ese caso.
- Cada cliente REST pertenece a la identidad de su pantalla y la comprueba antes
  y después de la petición. Los resultados de búsquedas anteriores se descartan.
  El selector recibe nombre, unidad, precio e IVA, sin el costo del catálogo.
- Se mantiene la prioridad solicitada para continuar con API y vistas de pedidos
  en T6.3/T6.6. Vencimiento automático, PDF, conversiones, sync y sus respectivas
  integraciones/pruebas siguen registrados como pendientes, sin cerrar T6.1/T6.5.

## 2026-10-21 · Orden de entrega solicitado por el usuario

- El usuario pide priorizar vistas y API, integrar después y dedicar una tarea
  específica a pruebas. PROGRESO.md registra quince entregas: presentación,
  contratos/API, integración y T6.5m para regresión, capturas y accesibilidad.
- Se conservan lint, tipos y pruebas existentes por commit. Las nuevas pruebas
  integrales y la revisión visual conjunta se realizan en T6.5m, después de
  conectar las vistas. Esto modifica el orden de validación visual por pantalla
  de AGENTS.md por instrucción explícita del usuario, sin eliminar la validación.
- Los componentes de presentación se entregan antes de conectarlos. Los módulos
  principales siguen en curso hasta completar también PDF, conversiones,
  vencimiento y sincronización; ninguna vista usa datos de ejemplo en producción.

## 2026-10-20 · Borradores REST de cotizaciones (T6.1c)

- La entrega se limita a listar, consultar, crear y editar borradores. T6.1 sigue
  en curso: estados/vencimiento, conversión y sync deben cerrarse en sus partes.
  No se exponen transiciones incompletas ni se anuncian borradores offline todavía.
- La entrada es estricta, sin ids de documento/partida, empresa, estado ni totales.
  Se reutiliza la validación monetaria compartida y se acotan a cien partidas con
  orden único. Nombre y unidad del producto se copian desde el catálogo del servidor;
  el precio acordado al cotizar se conserva y el servidor recalcula el resultado.
- La condición exenta queda en el snapshot de la cotización. En dinero, el tipo
  opcional admite undefined explícito, como ya hacía su validación en ejecución,
  para interoperar con salidas opcionales de Zod bajo exactOptionalPropertyTypes.
- Lecturas respetan ventas.ver y clientes.ver, y bloquean cabecera/cliente durante
  el detalle. Guardar vuelve a comprobar membresía, derechos y alcance tras el
  bloqueo usuario/cupos. Solo el autor edita su borrador; Contador conserva consulta
  y Caja no recibe datos de cotizaciones. Las API de emisión quedan en sus fases.
- Cabecera, partidas, auditoría y contador comparten la transacción de petición.
  Reemplazar partidas conserva las anteriores como baja lógica. Un fallo no consume
  folio. No hay límites de cotizaciones inventados: se usan capacidades y estados
  de suscripción persistidos; las cuotas existentes son clientes/productos/usuarios/archivos.
- Las filas globales de impuesto se consultan sin bloqueo de escritura; las propias
  se recuperan con FOR SHARE. PostgreSQL aplica también las políticas UPDATE a
  SELECT FOR SHARE, por lo que bloquear filas globales las ocultaría al rol de API.
  Se conserva RLS sin ampliar privilegios. Referencia: [CREATE POLICY de PostgreSQL 18](https://www.postgresql.org/docs/18/sql-createpolicy.html).
- Si el cliente cambia entre su comprobación y el bloqueo de la cabecera, el
  detalle responde VERSION_CONFLICT. No devuelve datos con un padre distinto al
  que comprobó y bloqueó. Una prueba coordinada reproduce esa carrera real.

## 2026-10-20 · Persistencia de cotizaciones (T6.1a)

- Las series ya existen y se siembran al registrar una empresa; no se recrean ni
  se reinician sus contadores. Se agregan cotizacion y cotizacion_partida con RLS
  forzado, índices por empresa y referencias compuestas de negocio/actores.
- Descuento porcentual usa numeric(7,4) para admitir 100.0000; la tasa fraccional
  de IVA conserva numeric(6,4). Una copia booleana exento preserva la distinción
  histórica entre tasa cero y exento aunque cambie el catálogo. T6.1c extenderá
  los contratos documentales para devolverla; no se inventan respuestas ahora.
- Los triggers impiden editar datos/partidas mientras el documento está enviado.
  El control de transiciones, incluido no volver a borrador, se completa en T6.1d.
  Borradores REST, folios y sync permanecen en sus partes hasta verificarlas.
- El primer intento de migración encontró dos CHECK con el mismo nombre y revirtió
  toda su transacción. Se corrigió antes de aplicarla; se verificó el SQL con
  ROLLBACK y se registró el intento como revertido mediante migrate resolve.
  La migración corregida se aplica y repite en ambas bases, sin tocar datos previos.
- La regresión estructural exige también los índices activos comunes de cada
  tabla de negocio. Se agregan en 202610200004, conservando la migración ya aplicada
  y los índices documentales específicos; no se debilita esa prueba.

## 2026-10-20 · Captura local y cierre del CRM sin conexión (T5.3)

- Se dividió T5.3 antes de implementar en once entregas por su alcance. Las altas
  de notas, tareas y actividades son de solo agregado; las oportunidades conservan
  comandos separados por campos, etapa y baja. Se reutilizan Dexie, la cola, el
  motor y las API de T5.1, sin otro protocolo ni transacciones de red en IndexedDB.
- Las referencias locales ordenan cliente, oportunidad y sus hijos. Confirmar
  una operación actualiza la copia oficial y reconstruye las pendientes en la
  misma transacción. El conflicto conserva el servidor y bloquea sus dependientes.
  Los reintentos transitorios conservan el op_id y comprueban derechos actuales.
- Completar tareas permanece en REST, después del alta confirmada. WhatsApp
  prepara el mensaje con autorización en línea y registra localmente la solicitud
  de apertura, sin afirmar que el mensaje se envió.
- Se conserva la decisión de sesión restaurada de solo consulta. No se amplía la
  vigencia de credenciales ni se guardan JWT/refresh en IndexedDB. La captura sin
  red requiere la sesión verificada todavía abierta y los recursos ya preparados.
- El E2E integral navega dentro de la misma sesión para preparar módulos: una
  recarga completa de la fixture sin service worker descarta su caché de módulos.
  Crea cliente, etiqueta, nota y tarea sin red y pierde una respuesta tras el commit
  del servidor, comprobando el mismo lote reenviado y ausencia de duplicados.

## 2026-10-20 · Cierre de interfaz CRM (T5.2d)

- El selector ofrece plantillas activas de WhatsApp; el render vuelve a comprobar
  permiso y consentimiento en el servidor. Gratis conserva el mensaje libre.
  Las plantillas documentales se activarán desde sus documentos en T6/T7.
- La actividad dice que se solicitó abrir el chat: no afirma que el mensaje se
  envió. La persona confirma el envío en WhatsApp. Las pruebas interceptan wa.me
  y no envían mensajes a terceros.
- Siete E2E con NestJS/PostgreSQL verifican nota, tarea, oportunidad, cambio de
  etapa con motivo, WhatsApp e historial; capturas y axe en tres tamaños/dos temas.
  La captura y cola sin conexión siguen en T5.3; no se cambia esa decisión.

## 2026-10-20 · Cierre de sincronización del CRM (T5.1g2-g4)

- Notas, tareas y actividad solo se agregan por sync, como fija AGENTS. Sus
  cambios REST conservan versiones; no se habilitan ediciones offline implícitas.
  Las altas usan id local, actor y fechas del servidor y auditoría de dispositivo.
- Las oportunidades editan campos independientes con sus marcas de versión.
  Mover es un comando separado con etapa/motivo como grupo: no se aplica una
  mitad de la transición. La baja prevalece y su reenvío confirma el mismo dato.
- Antes de entregar respuestas conservadas se espera el bloqueo y se comprueba
  el registro persistido, su padre y el alcance vigente. Datos reenviados no
  eligen el padre de una respuesta antigua. Una colisión con actividad automática
  no puede recuperar sus datos por el canal manual.
- Plantillas usan variables cerradas en texto plano, sin sustitución recursiva.
  Render toma cliente/empresa del servidor; no acepta importes/folios del cuerpo.
  El render documental se conectará con registros autorizados en T6.1/T7.2 y los
  eventos documentales con T6.1/T6.3/T6.4. No se inventan datos de esos dominios.
- Esta sesión completa las diez entregas de API y sync. No activa pantallas ni
  escrituras Dexie nuevas: UI en T5.2, operaciones de la app y E2E sin red en T5.3.

## 2026-10-20 · Lecturas y retirada de CRM (T5.1g1)

- Se agregan lectores a la paginación firmada existente; no se crea otro protocolo.
  Los hijos respetan el mismo presupuesto de padres del bootstrap. Los catálogos
  avanzados se anuncian solo con sus capacidades y permisos, aun en planes activos.
- La marca del padre propaga baja, bloqueo y anonimización incluso a actividad,
  que es inmutable. Las bajas descargan únicamente id/versión/marca, sin contenido.
- La revisión de alcance incorpora las marcas por campo de responsable de
  oportunidades y asignación de tareas. Reasignar invalida también al vendedor
  que conserva clientes todos; las altas y ediciones ordinarias no invalidan
  páginas en curso. Se conserva el mecanismo anterior de limpieza y bootstrap.

## 2026-10-20 · Tareas y zona horaria (T5.1d)

- La función de tareas con recordatorio pertenece a crm_avanzado desde Inicio;
  todas sus rutas exigen esa función. Gratis conserva el CRM básico descrito
  en AGENTS (contactos/notas), sin introducir otro producto de tareas sin avisos.
- Hoy/vencidas se calculan en PostgreSQL con zona de empresa y límites entre
  medianoches locales, incluidos cambios de horario. Los filtros se intersectan
  con el alcance de asignación y de clientes; mias=false nunca amplía el rol.
- Los vínculos de una tarea son inmutables. Al crear con oportunidad se deriva
  su cliente y se valida el alcance de ambos dominios. Origen manual, estado
  inicial y fecha de completar son del servidor. Los avisos se conectan en T8.2.

## 2026-10-20 · Etapas y continuación del CRM (T5.1c1)

- Antes de implementar, c se divide en etapas, CRUD de oportunidades y movimiento
  con eventos; g en lectura y tres manejadores. Son las diez entregas autorizadas
  junto con d/e/f. No se adelanta la interfaz ni se modifican los datos sembrados.
- Consultar etapas usa crm.oportunidades; configurarlas se limita al dueño, dado
  que el vendedor tiene alcance propio y no administra el catálogo de la empresa.
  Se conservan tipos abierta/ganada/perdida; el lote exige versiones exactas y es
  atómico. No se agrega un permiso ni se permite cambiar el tipo por PATCH.
- CrmAccesoService aplica usuario -> cupos -> revalidación antes de escribir.
  La comprobación de padres reutiliza ClienteRelacionesService y las personas
  usan las reglas vigentes de membresía; no se crean transacciones anidadas.

## 2026-10-19 · Persistencia y notas del CRM (T5.1a/b)

- Se divide T5.1 antes de implementar por superar unas quince fuentes. Se
  añaden únicamente las cuatro tablas ausentes: nota, tarea, oportunidad y
  actividad. Pipeline y plantillas ya existen desde el registro; no se cambian
  ni se vuelven a sembrar. Los contratos de entidad compartidos se conservan.
- Las notas REST usan ClienteRelacionesService y el orden de bloqueo ya
  establecido. No se incorpora un permiso nuevo ni se exige CRM avanzado para
  notas básicas. Se exige crm, clientes.ver y, al escribir, clientes.editar.
  Caja no recupera contenido privado y Contador conserva consulta.
- Vincular una oportunidad usa además crm_avanzado y crm.oportunidades, con
  alcance propio independiente de clientes y referencia vigente del mismo padre.
  Un descenso de plan conserva las notas y permite editar texto o limpiar el
  vínculo; no permite asignar una oportunidad nueva. El autor y el cliente no
  cambian por PATCH. No se admiten campos internos de la petición.
- Actividad es de solo agregado para el rol API. Las otras tablas usan RLS
  forzado, referencias compuestas, baja lógica y versión/marcas automáticas.
  Se reutilizan las funciones SQL existentes. El arnés limpia solo las cuentas
  sintéticas de esta ejecución con el migrador de nucleo_test, antes de sus padres.
- Estas entregas no adelantan endpoints de tareas, oportunidades o plantillas,
  ni sus manejadores sync. Siguen registrados en T5.1c-g, con eventos de etapa
  y documentos en c/e y captura sin conexión en T5.3.
- La regresión general detectó que faltaba registrar las tablas nuevas en su
  inventario fijo y completar el patrón de índices parciales activos. Se actualiza
  esa prueba conservando sus aserciones y se agrega la migración incremental
  202610200002_crm_indices_activos, sin editar la migración ya aplicada.

## 2026-10-19 · Encabezados para el asistente de importación (T4.6a)

- El contrato T4.3 exige mapeo antes de persistir el archivo. El asistente necesita
  conocer sus encabezados, incluido xlsx, sin añadir un segundo lector Excel a la
  app ni duplicar validación. Se agrega POST /importaciones/columnas, efímero y
  con los mismos permisos, límites, lector seguro y control de frecuencia de carga.
- Devuelve formato, encabezados y cantidad de filas; nunca valores de celdas. No
  conserva archivo, importación, cuota o trabajo. Tras elegir el mapeo se usa POST
  /importaciones existente; el worker valida y la persona decide si aplica.
- El archivo se transfiere dos veces (inspección y carga definitiva), hasta 5 MiB
  cada vez. Se acepta este costo acotado para mantener un solo lector seguro en el
  servidor; modo ahorro exige Wi-Fi/Ethernet o desactivar el ajuste. No cambian las
  decisiones de T4.3 ni la aplicación transaccional por lotes.

## 2026-10-19 · Lista local de productos (T4.5a)

- Antes de implementar se divide T4.5 en lista, formulario, imagen, categorías y
  cierre real por su tamaño. T4.6 se divide en carga/plantilla, mapeo/vista previa
  y aplicación/cierre. Esas ocho entregas son el lote adicional solicitado tras
  T4.4d, sin adelantar la fase 5. Una parte se cierra y confirma antes de la siguiente.
- Productos tiene ruta propia /productos, accesible desde Más y lateral con
  inventario.ver y algún módulo de catálogo (CRM, Ventas o Inventario), conservando
  T4.1f. RequisitoAcceso admite algunaCapacidad para expresar la misma regla antes
  de descargar la vista. Inventario de existencias mantiene su requisito específico.
- ListaProductos pagina 50 con memoria acotada a 51 resúmenes. Recorre solo el índice
  de empresa, busca nombre/SKU/código sin acentos y filtra tipo/estado. Ordena nombre
  o precio exacto con ID de desempate. Revalida contexto, contrato, identidad y acceso;
  los errores del callback de cursor se propagan después del recorrido, evitando
  que una copia inválida se convierta silenciosamente en una lista incompleta.
- La proyección omite costo sin costos.ver incluso si la caché contiene una copia
  completa. null conserva el significado de no capturado. No se calcula existencia
  ni se escribe catálogo/outbox. Se muestran estados, precio y condición de IVA.
- CDK en móvil/tableta y tabla semántica en escritorio, sin fotos decorativas ni
  controles hacia rutas sin implementar. Los recursos técnicos compartidos de Ionic
  se preparan también desde Productos; solo importa esos recursos, no pantallas CRM.
- Ocho pruebas nuevas cubren páginas, centavos, búsquedas, filtros, proyección,
  aislamiento/contexto, capacidades y consulta viva. Las guardias reales también
  prueban /productos con CRM básico, consulta vencida, sin permiso y exportación.
  E2E de 125 registros sin red, seis vistas, capturas y axe; cierre real en T4.5e.

## 2026-10-19 · Cierre integral de clientes (T4.4d)

- scripts/clientes.e2e.mjs usa el build de producción, el servidor con CSP y proxy
  existentes, NestJS y nucleo_test con nucleo_app. No agrega rutas de prueba a la
  app ni reemplaza HTTP por respuestas sintéticas. La fixture registra/verifica
  cuentas sintéticas y solo limpia las empresas/usuarios creados por la ejecución.
- Seis recorridos crean, editan y buscan clientes sin red y en línea; comprueban
  pendiente local, envío automático al reconectar y SQL con versión, autoría,
  teléfono canónico y centavos exactos. También prueban contactos, direcciones,
  etiquetas y asociaciones desde sus formularios finales hasta PostgreSQL.
- Otros tres casos comprueban vendedor propio, Caja reducida y Contador sin
  escritura con sus derechos reales. No se altera la matriz de roles ni el
  comportamiento de consultas de notas/documentos todavía sin API.
- La condición asíncrona de cola/descarga se sondea con expect.poll y se compara
  con true. Se consultó el código instalado de Playwright: waitForFunction evalúa
  la verdad del retorno del predicado antes de resolver su promesa; usarlo así
  podía terminar la espera sin haber vaciado la cola. Una segunda lectura exige
  cola vacía y SQL confirma el resultado. Fue un defecto de la espera del test,
  no pérdida de registros en la app; no se cambió el motor ni los repositorios.
- Axe revisa lista/formulario/ficha en seis tamaños/temas sin fallas graves/críticas;
  capturas finales en docs/capturas/T4.4. Se conserva el resto de las regresiones
  focalizadas. El comando e2e:clientes:real compila y ejecuta; CI añade el recorrido.
  T4.4 queda completa y la siguiente tarea de producto es T4.5.
- La revisión final detectó que el texto directo de las cinco pestañas podía quedar
  junto en móvil. Se usa ion-label dentro de cada ion-segment-button para que Ionic
  reconozca la etiqueta y respete su tamaño/espaciado. Se repiten la regresión real,
  contactos y consultas sin red sobre ese build, junto con las capturas finales.

## 2026-10-19 · Notas, documentos y saldo del cliente (T4.4c3)

- La ficha completa tiene las cinco pestañas previstas, con segmento desplazable
  para conservar zonas táctiles en móvil. Caja mantiene su proyección de nombre,
  teléfono y saldo; no se crean consultas de notas/documentos para ese rol.
- ConsultaCliente lee notas, cotizaciones, pedidos y notas de venta ya descargadas,
  con páginas de 50, contexto/época, padre, ficha y derechos vigentes. Documentos
  exige ventas y ventas.ver, respetando su alcance propio por vendedor; se conserva
  la decisión de permisos de consulta de T1.3c, incluido Contador sin escribir.
  No se conceden permisos de cotizar/emitir para poder consultar.
- sync:entidades distingue una lista disponible vacía de una entidad que aún no
  se descarga. Las API/manejadores de notas y ventas siguen en fases 5/6: esta
  entrega presenta estados honestos y no inventa endpoints, documentos ni escrituras.
  Los E2E usan descargas sintéticas validadas por los contratos compartidos.
- Las notas se interpolan como texto, conservan saltos y muestran fijada/pendiente.
  Documentos solo proyecta folio, fecha, estado, total y envío; no expone notas
  internas, costos ni partidas. Cambiar pestaña/tipo reinicia el cursor para evitar
  que una página de notas oculte documentos con identificadores anteriores.
- Saldo usa cliente.saldo_cache, informa que procede de la última sincronización y
  distingue deuda, cero y saldo a favor. No suma documentos incompletos ni anticipa
  estado de cuenta, aplicaciones de pagos o escritura de cobranza de T7.1.
- DatosSesion conserva la zona horaria validada de la empresa en meta local (sin
  credenciales ni datos de contacto); se borra con la sesión. Así las fechas de
  notas siguen usando la zona del negocio al restaurar consulta sin red. Una copia
  antigua sin ese metadato usa UTC; fechas civiles de documentos no cambian de día.
  No requiere migración de IndexedDB ni base de datos nueva.
- Doce pruebas de lectura cubren permisos/capacidad, Caja/Contador, propiedad,
  aislamiento, bajas, contexto, proyecciones, paginación, consulta viva y zona local.
  E2E en seis vistas con dieciocho capturas y axe; incluye tres tipos de documento,
  segunda página de notas seguida de Documentos, falta de descarga/permisos y saldo
  a favor de un centavo. T4.4c se cierra; T4.4d sigue para la regresión con API real.

## 2026-10-19 · Direcciones y etiquetas en la ficha (T4.4c2b)

- Se ubican bajo Resumen para conservar las cinco pestañas previstas. Las direcciones
  usan formularios compartidos de dominio, CP como texto y números alfanuméricos,
  con alta/edición/baja local, revisión conocida y confirmaciones. Se reutiliza
  RepositorioDirecciones; filas Ionic en móvil/tableta y tabla semántica en escritorio.
- Etiquetas ofrece búsqueda sin acentos, selección de catálogo, asignación y quita.
  Crear/asignar es atómico y exige alcance todos; conserva la regla de catálogo de
  T4.2. Un nombre local conocido se reutiliza. No se cambia la identidad canónica ni
  la reactivación: los tombstones oficiales se reactivan con versión conocida y una
  baja todavía sin versión oficial pide sincronizar antes de volver a asignar.
- El adaptador comprueba ficha/propietario, contexto y derechos vigentes y delega a
  repositorios existentes. Tres paginaciones independientes de 50 para direcciones,
  asignadas y catálogo. Caja no ve relaciones; consulta sin edición no ve comandos.
  El guardado de dirección y la captura de etiqueta comparten guarda de salida en la
  ficha y mantienen una sola acción primaria. Sin API, migración o dependencia nuevas.
- PreparacionCrm se comparte por inyección entre lista y ficha para cubrir enlaces
  directos. El grafo compilado sigue preparando los recursos técnicos de widgets sin
  fijar rutas internas de Ionic ni descargar módulos de negocio inactivos.
- La ficha observa una huella de derechos y no cada renovación equivalente de sesión,
  para conservar la dirección sucia. La búsqueda mantiene su control montado al
  reconsultar y limpia datos al cambiar el acceso o fallar la lectura. El E2E avanza
  901 segundos con el reloj oficial de Playwright, reconecta/renueva y conserva el
  campo; también escribe la búsqueda con pausas para comprobar el foco.
- Nueve pruebas nuevas cubren direcciones, padre/revisión, atomicidad de etiqueta y
  vínculo, reutilización, reactivación oficial, baja pendiente, páginas y permisos.
  E2E en seis vistas con doce capturas y axe sin fallas graves/críticas. C2 queda
  completa; c3 agregará consulta de notas/documentos/saldo y d cerrará API real.

## 2026-10-19 · Contactos del cliente (T4.4c2a)

- El bloque c2 de relaciones se divide antes de implementar: a contactos y b
  direcciones/etiquetas, por el tamaño de formularios, comandos y verificaciones.
  Las tres entregas restantes del lote solicitado son c2a, c2b y c3; T4.4d queda
  después para cerrar la regresión integral. T4.4 no se declara HECHA todavía.
- La ficha incorpora Resumen y Contactos. ContactosCliente pagina 50 registros por
  padre y empresa, revalida la ficha y no publica relaciones completas a caja. El
  adaptador delega escrituras a los repositorios de T4.2 dentro de una transacción;
  comprueba derechos/propietario actual, padre, revisión local y versión conocida.
- Formularios con esquemas compartidos, normalización telefónica, contacto principal
  y validación al salir/guardar. La baja es lógica y exige Eliminar contacto. Los
  mensajes de confirmación no interpolan nombres como HTML. Se comunica guardado
  local y pendiente de envío. No se añaden endpoints ni otra cola de sincronización.
- Cambiar de pestaña o navegar con una captura sucia exige Descartar cambios. La
  alerta está preparada para funcionar sin red. Mientras se guarda se bloquean
  controles/salida; Editar cliente pasa a contorno para conservar una sola acción
  primaria. Se ajusta el texto de pestañas a --nu-text-muted porque el color por
  omisión de Ionic quedó en 4.4:1 y no cumplía AA; axe confirma ambos temas.
- Se añaden seis pruebas de lectura/comandos y E2E de alta/edición/baja y descarte
  sin red en seis vistas con axe y capturas. Se reutilizan los contratos y la base
  local; sin nuevas dependencias o migraciones. API/PostgreSQL real se cerrará en d.

- La regresión de primera apertura sin red detectó una dependencia técnica que Ionic
  solicita al montar las pestañas. Precargar la vista no bastaba. configurar-pwa
  ahora infiere del grafo compilado las importaciones dinámicas de Ionic alcanzables
  desde ficha/formulario y genera nu-crm-ionic.js. La lista lo carga solo con CRM
  autorizado en producción; en desarrollo no se intenta cargar un archivo generado.
  No se fijan rutas internas o nombres hash de la biblioteca ni se siguen módulos
  dinámicos de negocio. Un error retira el script y permite reintentar al reconectar.
- Dos pruebas de grafo comprueban exclusión de módulos inactivos, ciclos y rutas;
  dos pruebas del preparador comprueban carga única y recuperación tras error. El
  E2E de ficha vuelve a pasar con red apagada antes de montarla. Los diez recursos
  técnicos suman 5,139 bytes gzip en este build, sin contar dependencias estáticas
  que las vistas ya cargan. Transferencia inicial estimada 181.99 kB; ficha con
  contactos 8.28 kB. Se mantiene diferida la descarga de otros módulos de negocio.
- pnpm e2e:pwa confirma instalación, apertura de estructura sin red y exclusión del
  API de CacheStorage. Lint, tipos, compilación, 1,484 pruebas generales y regresiones
  de contactos/ficha/formulario en seis vistas están en verde; sin emojis.

## 2026-10-19 · Resumen y acciones del cliente (T4.4c1)

- T4.4c se divide antes de implementar en c1 resumen/acciones, c2 relaciones y c3
  notas/documentos/saldo. Esta entrega añade /clientes/:id y todos los nombres de la
  lista abren la ficha, aunque el rol no pueda editar. Editar conserva su control
  de propiedad dentro de la ficha y del comando local. Se retira de la lista el
  responsable que solo necesitaba para los enlaces directos de edición.
- FichaClientes valida el contrato y vuelve a comprobar identidad, ámbito, derechos
  de lectura y responsable cuando el alcance es propio. Caja se proyecta a cuatro
  campos incluso ante una copia local completa. Se omiten bajas, bloqueados y
  anonimizados; la consulta viva se retira al cambiar el acceso.
- Llamar usa tel: canónico; WhatsApp reutiliza enlaceWhatsApp, se oculta sin número
  o consentimiento y solo abre el enlace. Ninguna prueba abre un chat o contacta a
  alguien. No se inventan permisos o campos ausentes de la proyección reducida.
- Abrir la lista en línea prepara los módulos de ficha y, con escritura, formulario.
  Solo se prepara el CRM autorizado; los demás módulos siguen diferidos. La prueba
  apaga la red antes de la primera apertura del detalle. Sin esa preparación, un
  componente diferido todavía no descargado no podría abrirse sin conexión.
- Se añaden seis pruebas del lector/proyecciones/acciones y E2E en seis tamaños y
  temas con axe. Se revisan las capturas contra AGENTS.md. Transferencia inicial
  estimada: 181.76 kB, ficha diferida 3.19 kB (compilador, no medición de red real).
  No se añaden API, migraciones o dependencias; las otras pestañas siguen en c2/c3.

## 2026-10-19 · Alta y edición local de clientes (T4.4b)

- Se añaden /clientes/nuevo y /clientes/:id/editar con esquemas compartidos,
  etiquetas persistentes, teclados de correo/teléfono y errores al salir o guardar.
  Capturan datos básicos, crédito y consentimiento; conservan campos fiscales no
  presentes en el formulario. Los teléfonos quedan en E.164 y el dinero como texto.
- EditorClientes verifica el ámbito vigente, identidad, permiso, capacidad y modo
  de escritura en la transacción local. Para alcance propio también comprueba al
  responsable del registro actual. RepositorioClientes sigue siendo el único que
  escribe cliente y outbox; no se introduce una llamada HTTP paralela al guardado.
- La edición conserva versión oficial y revisión local de apertura y rechaza si
  alguna cambió. Errores inesperados de almacenamiento muestran un mensaje seguro.
  Al guardar se bloquean campos/salida y se comunica guardado local, sin prometer
  aceptación del API. La sesión restaurada local sigue siendo solo consulta, según
  las decisiones previas; perder la red durante una sesión activa permite capturar.
- Ionic puede conservar una página al navegar; ionViewWillEnter vuelve a cargar su
  formulario. Renovar una sesión con los mismos derechos no borra una captura sucia.
  Salir con cambios pide confirmación con verbo específico. La prueba sin red mostró
  que cargar la alerta al cancelar no era suficiente: IonAlert se prepara dentro del
  módulo diferido del formulario para que el aviso esté disponible sin red.
- Diez pruebas nuevas cubren autoridad vigente, alcance, identidad, revisiones,
  preservación fiscal, centavos y rollback. El E2E de presentación recorre crear,
  editar, buscar y descartar sin red en seis vistas, con axe y capturas. La regresión
  con API/PostgreSQL reales sigue reservada a T4.4d. Sin migraciones ni dependencias
  nuevas; el API conserva la autoridad definitiva de permisos/cupos al sincronizar.

## 2026-10-19 · Lista de clientes local y adaptable (T4.4a)

- T4.4 se divide antes de implementar en lista, formulario, detalle/relaciones y
  regresión completa. Esta entrega sustituye el encabezado vacío de /clientes por
  consulta de la base local, sin añadir endpoints ni otra descarga por búsqueda.
- ListaClientes recorre el índice de empresa bajo el contexto vigente. Filtra bajas,
  bloqueados y anonimizados; busca nombre/teléfono sin acentos y filtra etapa. Retiene
  hasta 51 resúmenes en memoria y entrega páginas de 50 con cursor nombre/saldo/ID.
  El conteo recorre la colección local. Cambiar un filtro/orden reinicia la página.
- El nombre usa Intl.Collator es-MX y el saldo las utilidades decimales compartidas.
  CDK virtualiza filas de 96 px en móvil/tableta; escritorio usa tabla semántica con
  cabecera fija, aria-sort y teclado. Ambas vistas comparten la misma página y orden.
  No se inventa etapa en la proyección reducida de caja. Se conserva Pendiente de
  enviar y se aclara que los saldos corresponden a la última sincronización.
- Se reutilizan sesión, Dexie, liveQuery, sincronización y componentes visuales.
  Cada lectura comprueba contexto/vigencia y el componente retira las suscripciones
  al cambiar de acceso. No hay cambios al esquema local, API o decisiones previas.
- Se fija @axe-core/playwright 4.14.0 (versión estable consultada en el registro) como
  herramienta de desarrollo. Se consultó su README oficial instalado para la API.
  El E2E de presentación usa los contratos y sync real del navegador con HTTP
  sintético; cubre 125 clientes, seis combinaciones y axe sin fallas graves/críticas.
  Se añaden seis pruebas de lector; T4.4d cubrirá el flujo UI con PostgreSQL real.
- Se revisaron las seis capturas contra la sección 6.5 de AGENTS.md. Axe detectó
  paginación parcialmente tapada; la lista ahora ocupa el espacio disponible y deja
  visibles los controles. Se corrigieron semántica/foco de la región virtual.
- Compilación de producción: transferencia inicial estimada de 181.11 kB y módulo
  de clientes diferido de 12.03 kB. Son estimaciones del compilador de este equipo;
  la consulta entrega páginas de 50 y no añade transferencias al buscar/filtrar.

## 2026-10-19 · Plantillas HTTP y cierre de importaciones (T4.3d2)

- GET /importaciones/plantillas/:tipo acepta clientes o productos mediante esquema
  compartido y devuelve CSV UTF-8 con BOM, una fila sintética y nombre fijo de descarga.
  Reutiliza el generador existente y conserva escapeFormulae. Se entrega como archivo
  con attachment, no-store, tamaño exacto y nosniff, documentado en OpenAPI.
- Las columnas se ajustan a derechos actuales: datos_cfdi habilita las fiscales y
  costos.ver habilita costo. Esto permite usar todo el mapeo de la plantilla en Inicio
  sin exigir funciones de Crece. Se siguen comprobando sesión, membresía, permisos
  de importación/dominio y capacidades. La descarga en solo lectura está permitida;
  no reserva derechos, referencias o cupos para la carga y aplicación posteriores.
- El caso integral usa HTTP y worker pg-boss real en CSV y xlsx: 200 filas, diez errores,
  reporte paginado, muestra sin valores inválidos, rechazo atómico por límite de 189,
  ampliación a 190 y aplicación idempotente. Ambas plantillas descargadas se importan
  y aplican en Inicio. Se verifican roles, acceso entre cuentas y contrato OpenAPI.
- Sin nueva dependencia, migración o cambio de arquitectura. T4.3 queda completa;
  el asistente visual sigue en T4.6 y la siguiente tarea es la UI de clientes (T4.4).

## 2026-10-19 · Aplicación por lotes de importaciones (T4.3d1)

- POST /importaciones/:id/aplicar exige la versión conocida y vuelve a comprobar
  derechos, integridad y validez de las filas. Una importación representa una sola
  aplicación: tras aplicada, repetir su petición devuelve el resultado confirmado
  sin escribir, incluso con la versión de la primera solicitud. Se siguen exigiendo
  permisos/capacidades actuales. Una carga nueva representa otra importación.
- Se bloquean usuario, cupos e importación. Productos coordina inventario,
  categorías e impuestos con los mismos bloqueos que el catálogo; clientes sostiene
  las referencias de membresías dentro de la empresa. Después se valida el original
  otra vez y se cuenta la cuota exacta del conjunto de filas válidas.
- Altas y bitácora se escriben en lotes de doscientos dentro de una sola transacción,
  sin introducir una transacción por fila. Rebasar el plan rechaza todo el conjunto;
  un fallo posterior revierte altas, reporte y auditoría. UUID oficiales y actor se
  asignan en el servidor; cliente.origen es importacion y los saldos empiezan en cero.
  Importes y cantidades siguen siendo texto decimal; importar productos no mueve stock.
- Los errores finales se recalculan contra referencias vigentes. Los mensajes previos
  se retiran lógicamente y se conservan los nuevos, sin valores crudos. El resultado
  aplicado conserva total, filas creadas y filas erróneas. Si todas son inválidas,
  cierra con cero altas y no consume cupo de clientes/productos. No actualiza registros
  de negocio ya existentes ni interpreta SKU como una instrucción de actualización.
- Sin nueva migración, dependencia o interfaz. T4.3d2 sigue pendiente para plantillas
  HTTP y regresión integral; no se declara terminada T4.3 todavía.
- Verificación: lint, tipos, compilación, detector de emojis, 1,447 pruebas generales
  y 236 integraciones reales aprobados, sin fallas ni omisiones. Siete contratos y
  veinte integraciones nuevas comprueban cuotas, RLS, roles, centavos/milésimas,
  200 filas/diez errores, concurrencia, referencias vigentes y rollback de varios
  lotes/auditoría/salida. El reintento tras COMMIT confirmado no duplica datos.
- La prueba con 10,000 clientes pasó dentro del máximo transaccional de 15 segundos;
  el caso completo local (alta de cuenta, carga, validación y aplicación) tomó unos
  6.42 segundos. Es una medición de este equipo, no una garantía de rendimiento de
  otros entornos. Se conservan los límites existentes del lector.

## 2026-10-19 · Reporte y vista previa de importaciones (T4.3c2c)

- Se conserva GET de metadatos y se añaden GET /importaciones/:id/reporte y
  /vista-previa. El reporte pagina hasta cincuenta errores por fila/id con un
  cursor que debe pertenecer a la misma importación. Informa si el trabajo sigue
  pendiente/procesando, terminó o falló, sin exponer su output técnico.
- Las dos rutas exigen permisos/capacidades actuales del dominio; la muestra
  también conserva costos.ver y datos_cfdi cuando se mapearon esos campos. El modo
  de solo lectura permite consultar. RLS, no-store y DTO/OpenAPI se mantienen.
- La muestra se reconstruye del original privado con integridad comprobada, sin
  duplicar filas o datos personales en otra columna. Muestra texto de las columnas
  mapeadas, hasta veinte filas; las inválidas no contienen sus valores originales.
  Cada valor se recorta a doscientas unidades UTF-16 sin dividir un par sustituto;
  la muestra además se limita a 16,000 bytes UTF-8 y señala si hubo recortes.
- La vista previa describe lo capturado y el reporte validado, no reserva derechos,
  referencias o cuotas. La aplicación debe validar otra vez. Cada descarga de
  muestra se audita sin incluir valores; mensajes de error no copian celdas, rutas,
  errores internos ni detalles serializados de pg-boss.
- Sin migración, dependencia o interfaz nuevas. Este bloque completa T4.3c2 y c,
  pero T4.3 sigue abierta hasta aplicación, plantillas y regresión final.
- Verificación: lint, tipos, compilación, detector de emojis, 617 pruebas shared
  y 364 API, más 61 integraciones HTTP/PostgreSQL aprobados. Once contratos y once
  integraciones nuevas comprueban paginación, RLS, roles, derechos actuales,
  lectura, integridad, errores sin celdas crudas y límites de muestra/bytes.

## 2026-10-19 · Worker de validación de importaciones (T4.3c2b)

- WorkerModule registra ImportacionesWorker sin abrir HTTP. pg-boss consume un
  trabajo por lote y supervisa vencimientos cada 30 segundos; un trabajo activo
  interrumpido vuelve a reintentarse. No se activa cron ni migración automática,
  reindexado o creación de objetos desde el proceso de aplicación.
- La cola solo aporta empresa/importación. Una consulta mínima bajo RLS localiza
  al autor; la transacción de escritura usa TenantContext con esa identidad del
  servidor y revalida membresía, usuario, permisos y derechos actuales. El orden
  de bloqueo sigue usuario, cupos e importación. La fila bloqueada evita duplicar
  reporte o auditoría cuando dos ejecuciones reciben el mismo trabajo.
- Se comprueban tamaño/hash del original privado antes de leerlo. Los catálogos
  de unidad/impuesto se obtienen de la base y las referencias de responsable y
  categoría se validan dentro de la empresa. El procesador conserva importes como
  texto, errores sin valores crudos y una muestra acotada para el siguiente bloque.
- Conteos, errores por campo, estado validada y auditoría se confirman juntos.
  Errores definitivos de archivo/acceso producen fallida con un mensaje general
  en fila 1; no representan una fila de negocio validada. Fallos transitorios se
  reintentan; en el último intento de lectura se conserva un fallo visible.
  El handler siempre sustituye errores internos antes de que pg-boss los serialice.
- La migración 17 concede únicamente dos helpers de ejecución de pg-boss con
  privilegios del invocador. No concede CREATE ni funciones administrativas, ni
  modifica las migraciones anteriores. Se conserva public con 45 tablas.
- Cierre: lint, tipos, build API, 364 pruebas API, detector de emojis y 116
  integraciones focalizadas aprobados; doce casos nuevos comprueban arranque NestJS
  real, 200 filas/diez errores CSV/xlsx, recuperación, repetición, RLS, derechos,
  integridad, referencias y rollback. La prueba de health aísla la dependencia de
  cola; el consumo real usa PostgreSQL y comparte el almacenamiento sintético de
  la API. Sigue c2c; no se considera aplicada ninguna fila de negocio.

## 2026-10-19 · Cola transaccional de importaciones (T4.3c2a)

- Se fija pg-boss 12.38.0, estable del registro y compatible con Node 22.20.
  Se usa su adaptador oficial fromPrisma con Prisma 7 para publicar dentro de la
  misma transacción que importacion/archivo/auditoría, nunca después del COMMIT.
- El migrador instala el SQL oficial generado en nucleo_jobs y crea una sola
  cola sin partición propia. La API arranca de forma diferida, sin migraciones,
  supervisión, cron o registro de instancia. Solo recibe USAGE y DML del esquema
  técnico; no CREATE ni ejecución de las funciones que administran colas.
- Las tablas de pg-boss son infraestructura global de un tercero, separada de
  public y de Prisma. No contienen datos de filas: solo empresa_id/importacion_id.
  La identidad y los datos se recuperarán bajo RLS en el worker. No se otorga
  ningún permiso adicional sobre tablas de negocio ni BYPASSRLS.
- El id del trabajo coincide con el de la importación. La cola sobrevive al cierre
  de la API; la respuesta inválida o un error posterior al encolado revierten también
  el trabajo. Se mantiene el tratamiento conservador de objetos de disco huérfanos.
- El primer intento de la nueva migración omitió policy al invocar directamente
  create_queue. Se comprobó su ROLLBACK completo y la ausencia del esquema en ambas
  bases, se corrigió el SQL aún no aplicado y se registraron solo esos intentos
  como reverted con migrate resolve --rolled-back, opción comprobada con --help.
  Después se aplicó y repitió correctamente en nucleo_dev/nucleo_test. No se tocó
  ninguna migración previamente aplicada ni se borraron datos de negocio.
- Referencias oficiales: [adaptador Prisma](https://pgboss.io/api/adapters),
  [opciones de inicio](https://pgboss.io/api/constructor) y
  [publicación de trabajos](https://pgboss.io/api/jobs).
- Verificación: lint, tipos estrictos, build API, 364 pruebas API, detector de
  emojis y 38 integraciones HTTP/PostgreSQL aprobados, incluidas dos nuevas de
  publicación con rollback y privilegios. Queda listo el encolado durable; el
  worker no se considera implementado todavía.

## 2026-10-19 · Carga y consulta autenticadas de importaciones (T4.3c1)

- T4.3c se divide antes de implementar por tamaño: c1 carga/consulta de metadatos;
  c2 pg-boss, validación por fila, reporte y vista previa. No se marca cerrada la
  tarea principal ni se adelanta aplicación o interfaz. Sin dependencias nuevas.
- Se reutiliza el lector acotado de b también como comprobación estructural en
  HTTP: detecta tipo real y comprueba cabeceras/mapeo antes de persistir. El worker
  volverá a leer los bytes conservados para validar las filas con catálogos RLS;
  el estado cargada y cero filas procesadas distinguen ambas etapas.
- Multipart recibe archivo y dos campos de texto, rechaza extras y repeticiones
  y limita archivo a 5 MiB y campos a 32 KiB. El contrato convierte solo el JSON
  del mapeo y aplica las reglas estrictas por tipo. Los nombres del dispositivo
  se sustituyen por importacion.csv/xlsx, sin confiar en extensión o MIME recibidos.
- Se exigen importar.ejecutar/importar_excel y los permisos del dominio; productos
  conserva la disponibilidad del catálogo con crm, ventas o inventario. Los campos
  fiscales rfc/regimen_fiscal/cp_fiscal/uso_cfdi_defecto/clave_prod_serv_sat requieren
  datos_cfdi desde el mapeo; costo exige costos.ver. Estos controles se repetirán
  con derechos vigentes en c2/d, sin confiar en resultados de una validación anterior.
- El orden es usuario, cupos y escritura; tras esperar el bloqueo se revalidan
  membresía, permisos y capacidades. La cuota usa los bytes reales. Registros de
  archivo/importación y auditoría comparten transacción. Si esta se revierte,
  mantenimiento conserva su regla de objetos huérfanos de al menos 24 horas.
- GET devuelve solo metadatos públicos bajo RLS y permisos actuales, con no-store;
  las referencias ajenas/retiradas/inexistentes dan 404. No se entrega el contenido
  original, una URL pública ni rutas privadas. Las dos rutas se documentan en OpenAPI.
- Se conservan las quince migraciones, 45 tablas y decisiones anteriores. No hay
  cambios de arquitectura, credenciales, planes de desarrollo o despliegues.
- Cierre: lint, tipos, detector de emojis, build y 1,429 pruebas generales
  aprobados (quince nuevas de contrato); 102 integraciones focalizadas en verde,
  incluidas 32 nuevas de HTTP/PostgreSQL y una OpenAPI. Cubren dos empresas,
  cuatro roles, tipos reales, tamaño exacto, último cupo concurrente, revocación
  de capacidad/membresía durante la espera y rollback de disco/auditoría/respuesta.
  Se corrigieron dos datos sintéticos de prueba antes de la ejecución final:
  fechas que violaban el CHECK de suscripción y un mapeo que no correspondía a
  la cabecera del archivo. No se cambió código de producción por esos fallos.
  Sigue T4.3c2; la aplicación y el caso integral de 200 filas siguen en T4.3d.

## 2026-10-19 · Lectura, mapeo y validación de importaciones (T4.3b)

- Se fijan Papa Parse 5.7.0 y ExcelJS 4.4.0 para las bibliotecas decididas en
  AGENTS.md. Yauzl 3.4.0 limita el ZIP antes de cargarlo en ExcelJS; los tipos
  @types/papaparse 5.5.2 y @types/yauzl 3.4.0 solo son de desarrollo. Versiones
  consultadas en el registro; APIs contrastadas con sus documentos oficiales.
- LectorImportacion recibe bytes, detecta xlsx con file-type y admite CSV solo
  como UTF-8 estricto sin controles binarios. No confía en nombre ni MIME recibido.
  Máximos: 5 MiB, 10,000 filas, 50 columnas y 10,000 caracteres por celda. Cabecera
  en la primera fila, única y de hasta 200 caracteres. No se evalúan fórmulas.
- El ZIP se recorre sin extraer archivos: tamaños declarados y reales, máximo
  256 entradas, 8 MiB por entrada y 25 MiB total; rechaza duplicados, cifrado,
  macros, objetos incrustados, vínculos externos de libro y definiciones XML.
  Se admite una sola hoja visible. Fórmulas, fechas, hipervínculos, texto complejo,
  filas/columnas ocultas y celdas combinadas producen error sin conservar su valor.
- CSV usa Papa Parse sin dynamicTyping. La detección automática falla con dos
  columnas y una fila final vacía: se comparan las cabeceras con cada separador
  explícito (coma, punto y coma, tabulador), usando el mismo parser. Un empate
  entre separadores de varias columnas se rechaza. Se conservan ordinales de
  registros, incluidas filas vacías; saltos entre comillas no crean otro registro.
- El contrato compartido restringe el mapeo por tipo, exige nombre/precio cuando
  corresponda y prohíbe destinos repetidos o metadatos del servidor. El procesador
  reutiliza clienteCrearSchema/productoCrearSchema; devuelve filas válidas para
  la futura aplicación, conteos, errores sin valores crudos y muestra de 20 filas.
  Varios problemas en una fila cuentan una sola vez. No escribe negocio ni archivos.
- En xlsx los números escalares se convierten directamente a texto, sin cálculo
  ni redondeo. Importes/cantidades pasan por los esquemas decimales existentes;
  códigos y teléfonos deben estar como texto para evitar perder ceros. Las claves
  SAT de unidad y de impuesto se resuelven contra catálogos suministrados por el
  servidor; claves ausentes o ambiguas se reportan. La pertenencia y los derechos
  vigentes se comprobarán de nuevo al cargar/aplicar en c/d.
- Las plantillas CSV de clientes/productos usan BOM UTF-8, datos sintéticos y
  escapeFormulae. Se prueban con el mismo lector. La descarga HTTP sigue en d,
  el worker en c y el caso completo con cupos en d; T4.3 continúa abierta.
- El script compilado importa los tipos de ExcelJS con resolution-mode require
  para respetar el types de package.json; una ruta directa a index.js seleccionaba
  el index.ts adicional que publica la biblioteca. No se desactiva strict ni se
  agregan tipos any. Se utiliza el soporte oficial de
  [TypeScript](https://www.typescriptlang.org/docs/handbook/release-notes/typescript-5-3.html#stable-support-resolution-mode-in-import-types).

- Cierre: lint, tipos, detector, build y 1,414 pruebas generales aprobados; 66
  integraciones focalizadas en verde, incluidas cinco nuevas del servicio compilado
  con detección real. Se añaden 56 casos generales. Las dos partes solicitadas
  están completas; sigue T4.3c y no se adelanta interfaz.

## 2026-10-19 · Persistencia de importaciones (T4.3a)

- T4.3 se divide antes de implementar por su tamaño: a persistencia; b lectura,
  mapeo, validación y plantillas; c subida, worker y consulta; d aplicación por
  lotes, cupos y regresión de cierre. En esta sesión se cierran a y b por separado.
  La tarea principal permanece abierta hasta completar c y d; T4.4 sigue pendiente.
- Se añaden importacion e importacion_error con columnas comunes, RLS forzada,
  llaves compuestas al archivo, autor y actores, e índices por empresa. La API
  solo puede consultar, insertar y actualizar; las bajas son lógicas. El trigger
  común conserva versión y fecha oficiales. No se alteran migraciones previas.
- Los contadores son no negativos, no exceden el total y deben completar el total
  en validada/aplicada. El contrato compartido aplica la misma condición. El reporte
  admite varios errores por fila; filas_error cuenta filas distintas, no mensajes.
  Los errores guardan campo/mensaje, nunca una copia de la fila del archivo.
- LimpiezaArchivosService conserva los objetos referenciados por importaciones,
  incluso si el registro se retiró. El fixture elimina solo sus empresas sintéticas
  de nucleo_test y respeta el orden de estas nuevas referencias.
- La persistencia todavía no expone endpoints ni procesa archivos. Los controles
  de importar.ejecutar, importar_excel, tamaño/tipo y cupos se integran en c/d.
  El contrato de ejecución y las verificaciones se documentan en IMPORTACIONES.md.

- Cierre: migración aplicada y repetida en ambas bases; lint, tipos, detector,
  build, 1,358 pruebas generales y 61 integraciones focalizadas aprobadas, sin
  fallas ni omisiones. Sigue T4.3b.

## 2026-10-19 · Regresión integrada y cierre de clientes (T4.2d4c)

- La tercera parte añade el arnés /dev/relaciones y su prueba real con IndexedDB,
  SessionService, motor, API y nucleo_test. La ruta exige sesión de escritura y
  queda fuera del build de producción por dev.routes.prod. No adelanta la UI de
  clientes T4.4 ni introduce datos reales en las pruebas.
- En cada combinación de 375x812, 768x1024 y 1280x800, en claro/oscuro, se crean
  cliente, contacto, dirección y etiqueta sin conexión. Al reconectar se comprueba
  que se guardan una vez, con WhatsApp E.164 y CP/número de domicilio como texto.
- Luego se asigna y retira una etiqueta sin red. Otra sesión REST crea el mismo
  par con otro UUID; se pierde la primera respuesta del push ya confirmado y se
  reenvía idéntico. La baja dependiente usa el UUID oficial, se reactiva después
  desde la referencia local retirada y se comprueban una fila, versiones 1/2/3,
  siete operaciones distintas en el libro y tres acciones efectivas en bitácora.
  La prueba distingue asociaciones por cliente al recorrer varios casos.
- El arnés utiliza los repositorios de producción, confirma la retirada con un
  verbo específico y solo muestra datos sintéticos del caso actual. La matriz
  genera seis capturas, comprueba ausencia de desbordamiento horizontal y errores
  del navegador; la revisión visual se registra en docs/capturas/T4.2d4c.
  GitHub Actions ejecuta esta prueba después de preparar Chromium.

- Cierre: lint, tipos, detector, build y 1,354 pruebas generales en verde;
  regresión completa de PostgreSQL con 703 integraciones, sin fallas ni omisiones.
  Pasan el nuevo E2E de relaciones, el E2E entre pestañas y el E2E de pérdida
  de respuesta. Las seis capturas están revisadas. Sin dependencias ni migraciones
  nuevas; las tres partes solicitadas cierran T4.2 y sigue T4.3.

## 2026-10-19 · Etiquetas y asociaciones locales (T4.2d4b2)

- RepositorioEtiquetas administra el catálogo sin conexión con los contratos de
  nombre/color y versiones existentes. Requiere los derechos guardados de sesión
  y alcance todos. RepositorioClienteEtiquetas asigna, retira y reactiva bajo el
  alcance del cliente; vendedor propio puede asignar catálogo existente sin
  administrarlo. Asignar/reactivar requieren etiqueta vigente; retirar permite
  una etiqueta ya retirada. No se trasladan referencias.
- Las asignaciones locales concurrentes del mismo par comparten fila y operación.
  La cola espera a cliente y etiqueta y serializa las operaciones del mismo par,
  aunque sus UUID provisionales difieran. Las referencias no salen en HTTP.
- Se conserva la decisión de T4.2d3b: solo asignar puede recibir datos.id distinto
  de entidad_id. El adaptador valida empresa, par, versión y tipo antes de adoptar
  el UUID. Se concilian registro, copia oficial y dependientes nunca enviados en
  una transacción. La op_id de cada dependiente se conserva; la operación enviada
  mantiene su sobre original. Si queda en conflicto, registro_id local vincula su
  propuesta con el UUID canónico sin cambiar entidad_id que conoce el servidor.
- Copias canónicas llegadas por pull se combinan con las propuestas pendientes
  preservando versiones/marcas y serializando sus dependientes. Nunca se cambian
  sobres que ya tuvieron intentos: una inconsistencia así revierte la confirmación.
  Conflictos y rechazos mantienen propuestas en la bandeja y bloquean dependientes.
- Una asociación retirada necesita conservar su referencia para reactivarse sin
  conexión. RemotoLocal guarda asociacion como metadato local adicional: última
  copia conocida del vínculo, solo IDs y columnas comunes, sin nombres, contactos
  ni domicilios. No se envía ni altera el contrato delete/datos nulos. El cierre
  de sesión y la renovación de lecturas limpian estas referencias con remotos.
  Contactos y direcciones eliminados no conservan contenido anterior.
- Reactivar exige UUID/versión oficiales y revisión local vigente (null si la fila
  ya no está en la lectura). Conserva la creación conocida, se marca pendiente y
  nunca se convierte en una asignación vieja. Una baja heredada marcada solo se
  restablece con pull; el resultado push sin marca no prueba la vigencia del padre.
  Sin migraciones ni dependencias nuevas. La regresión integrada sigue en d4c.
- Cierre: lint, tipos, detector, build y 1,351 pruebas generales aprobados; diecisiete
  casos nuevos cubren catálogo, derechos, asignaciones concurrentes, adopción de ID,
  fusión con pull, sobres inmutables, conflictos, rollback y reactivación. Una prueba
  inicial de herramientas detectó un color literal en datos sintéticos; el ejemplo
  usa color null y la suite general completa posterior pasa. Sigue d4c.

## 2026-10-19 · Comandos locales de contactos y direcciones (T4.2d4b1)

- Por el tamaño de b se divide antes de implementar: b1 contactos/direcciones y
  mecanismos comunes; b2 etiquetas/asociaciones e identidad canónica. El tercer
  bloque solicitado será d4c, regresión y cierre de clientes. Cada parte se cierra
  con pruebas y commit independiente, sin adelantar importación.
- RepositorioContactos y RepositorioDirecciones reutilizan los contratos estrictos
  de REST/sync: padre solo al crear, edición con versión y revisión local, baja
  lógica y normalización E.164. Domicilio y CP permanecen como texto. No se aceptan
  empresa, actores ni campos privados del servidor en el comando.
- ReglasRelacionesLocales valida la lectura guardada por DatosSesion: identidad,
  época, huella, vigencia, permisos clientes.ver/editar, crm y modo escritura. Para
  alcance propio comprueba al responsable del cliente. Padre ausente, retirado,
  bloqueado, anonimizado o con tombstone impide escribir. Esto es una comprobación
  local adicional; la API sigue siendo la autoridad tras reconectar.
- Registro, operación y comprobación se ejecutan en una sola transacción Dexie
  de las tablas involucradas. El mecanismo común utiliza base.tables para incluir
  también padres/derechos y evitar una lectura fuera de la escritura atómica.
  La cola conserva referencias locales de padres, fuera del sobre HTTP. No envía
  hijos mientras esos padres tengan operaciones pendientes o en error. Confirmar
  el padre no copia su versión a la del hijo; las dependencias de un mismo registro
  conservan su comportamiento previo y su base_version oficial.
- Los adaptadores validan empresa, ID, versión y referencia del padre antes de
  confirmar el lote completo. Reconstruyen propuestas posteriores sin modificar
  envíos anteriores; conservan propuestas rechazadas/conflictivas y bloquean sus
  dependientes. La bandeja permite reintentar fallos transitorios de estas dos
  entidades con la misma op_id, sin exponer sus datos en el resumen.
- Una respuesta push no incluye la marca de visibilidad del padre. Al confirmar
  conserva la marca previa y no restablece un tombstone marcado mediante una copia
  histórica sin marca, incluso con versión superior. La descarga posterior decide
  la visibilidad vigente. Sin migraciones, dependencias o cambios de diseño.
- Cierre: lint, typecheck, detector y build aprobados; 1,334 pruebas generales,
  incluidas 23 nuevas de comandos locales, padres, revisiones, conflictos, respuestas
  inválidas, marcas, permisos y reintentos. Sigue b2; la regresión real integrada
  y el cierre de T4.2 se ejecutarán en c.

## 2026-10-19 · Descarga de relaciones y vigencia de caché (T4.2d4a)

- T4.2d4 se divide antes de implementar: a descarga y vigencia de caché, b comandos
  y conciliación local, c regresión y cierre. Las tareas principales T4.2d4/d/T4.2
  permanecen abiertas hasta completar las tres partes.
- ClienteRelacionesSyncService añade lectores de contacto, direccion, etiqueta y
  cliente_etiqueta después del catálogo existente. Exigen crm y clientes.ver;
  caja no recibe estas entidades porque su proyección es mínima. Vendedor propio
  filtra los hijos por responsable actual del cliente; el catálogo de etiquetas
  es compartido, como en REST. Contador consulta sin recibir permiso de escritura.
- Los lectores seleccionan columnas públicas explícitas, sin versiones_campos ni
  campos auxiliares. Las bajas directas o heredadas de cliente eliminado, bloqueado
  o anonimizado, y de etiqueta retirada en las asociaciones, envían delete/datos
  nulos. Bootstrap omite esas filas. El cupo inicial de clientes también limita los
  padres de los hijos con el mismo orden/intervalo; pull no se recorta por ese cupo.
  La huella de reasignaciones existente sigue invalidando los cursores propios y
  la app conserva outbox al retirar lecturas y rehacer bootstrap.
- Problema: el hijo conserva su versión cuando cambia la visibilidad del padre.
  Comparar solo actualizado_en del hijo omite la baja y una caché que privilegia
  delete para siempre impediría restaurarlo. Se añade marca opcional al sobre
  CambioSync: timestamp UTC con seis microsegundos, calculado como GREATEST de
  las fechas de relación y padres. No reemplaza la versión de fila ni el reloj
  del servidor. Los otros lectores y los resultados push conservan sus contratos.
  Los nuevos lectores utilizan esa marca tanto para ordenar/paginar el intervalo
  como para informar la vigencia efectiva, sin convertirla a Date de JavaScript.
- DescargasLocales conserva la marca en la copia oficial. A igualdad de versión,
  descarta marcas anteriores y permite restablecer un upsert únicamente si ambas
  marcas existen y la nueva es posterior. En empate gana delete; sin marcas se
  conserva la regla anterior. Una versión de fila inferior nunca prevalece sobre
  una superior. Esto evita restauraciones indebidas al repetir páginas antiguas
  y permite recuperar hijos intactos al restablecer la visibilidad del padre.
- La ampliación es aditiva para consumidores actualizados. La lista de lectores
  cambia la huella de contexto: un checkpoint anterior se renueva con bootstrap.
  Las copias remotas guardan marca sin cambiar índices ni la versión Dexie v2.
  Sin migraciones de PostgreSQL, dependencias o interfaz nuevas. Los comandos de
  relaciones y la adopción del UUID canónico permanecen pendientes en d4b.
- Cierre: lint, tipos, detector y compilación de producción aprobados; 1,311 pruebas
  generales, con un contrato compartido y cuatro casos de caché nuevos; 282
  integraciones de relaciones, catálogo, clientes, push, lectura, estructura/RLS
  y OpenAPI, incluidas dieciocho nuevas. E2E real de caos aprobado: respuesta
  perdida y reenvío del mismo op_id sin duplicados. Se verificaron microsegundos,
  paginación, cupos iniciales 0/1/ilimitado, RLS, cuatro roles, alcance y bajas
  heredadas con restauración de hijos cuya versión no cambió. Sigue T4.2d4b.

## 2026-10-19 · Push de asociaciones cliente/etiqueta (T4.2d3b)

- ClienteEtiquetaSyncService incorpora cliente_etiqueta.asignar, reactivar y
  eliminar. Asignar exige base_version nula y datos cliente_id/etiqueta_id;
  reactivar y eliminar exigen versión positiva en el sobre y datos vacíos.
  Ninguna operación traslada las referencias de una asociación existente.
- Problema de identidad: dos dispositivos pueden proponer UUID distintos para el
  mismo par sin conexión. Rechazar el segundo perdería una asignación equivalente;
  cambiar el UUID persistido rompería su historia y referencias. Se conserva la
  identidad por empresa/cliente/etiqueta: el primer alta fija el UUID oficial y
  las siguientes devuelven esa fila sin cambiar versión, fecha, autoría ni bitácora.
  El sobre conserva entidad_id propuesta para correlacionar la operación; datos.id
  contiene el UUID oficial, que puede diferir solo en esta asignación. No cambia
  el esquema genérico de resultados ni el comportamiento de las otras entidades.
- El adaptador de asociación de T4.2d4 debe validar empresa, par y versión antes
  de adoptar esa identidad; en la misma transacción debe conciliar copias oficiales,
  registro local y operaciones dependientes. No debe reenviar una baja/reactivación
  con el UUID provisional. La app aún no encola asociaciones y este commit no la
  habilita parcialmente; lectores y adaptadores permanecen pendientes en d4.
- Una asignación nueva sobre una fila retirada devuelve VERSION_CONFLICT con la
  copia oficial. Reactivar exige su UUID y versión exactos; conserva creado_en y
  creado_por. Una versión futura nunca escribe. La baja prevalece sobre versiones
  anteriores y repetirla no aumenta versión. Repetir una op_id ya confirmada nunca
  vuelve a ejecutar su efecto, aunque la fila haya cambiado después.
- ClienteEtiquetaReglasService comparte persistencia y bloqueos con REST. Conserva
  usuario -> cupos -> cliente -> etiqueta -> asociación y revalida derechos tras
  esperar. Escribir exige clientes.ver/editar, crm, modo de escritura y alcance del
  cliente: vendedor propio puede asignar etiquetas existentes a sus clientes sin
  administrar el catálogo. Caja y contador no escriben. Retirar sigue permitido si
  la etiqueta fue retirada; asignar/reactivar requieren etiqueta vigente.
  Reenviar asignaciones/reactivaciones también exige etiqueta vigente; se puede
  confirmar una baja ya aplicada aunque la etiqueta esté retirada.
- La autorización de reenvío recibe el resultado persistido además del sobre:
  comprueba el padre de datos.id oficial, sin confiar en el par reenviado ni en el
  UUID provisional. Pérdida de alcance, baja, bloqueo o anonimización del cliente
  impiden entregar la copia histórica. Rechazos no contienen filas. Las colisiones
  de UUID entre pares no revelan datos y no abortan otras operaciones del lote.
  Cambios, resultados y auditoría se confirman o revierten juntos.
- Se mantienen las versiones exactas de REST y su proyección pública. No hay
  migraciones, dependencias, pantallas ni capturas nuevas.
- Cierre: lint, tipos, detector de emojis y compilación de producción aprobados;
  1,306 pruebas generales (diez contratos nuevos) y 253 integraciones de relaciones,
  clientes, catálogo, push, lectura, estructura/RLS y OpenAPI. Incluyen 25 nuevas
  de asociaciones; estas se repitieron tras el ajuste final de visibilidad al
  retirar la etiqueta. Se verifican identidad canónica, versiones, RLS, alcance,
  concurrencia REST/sync, pérdida de acceso, esperas y rollback con datos sintéticos.
  Sigue T4.2d4; T4.2d/T4.2 permanecen abiertas.

## 2026-10-19 · Push del catálogo de etiquetas (T4.2d3a)

- T4.2d3 se divide antes de implementar en a catálogo y b asociaciones por sus
  reglas diferentes de identidad, versiones y reactivación. T4.2d3 permanece
  abierta hasta completar ambas partes; los lectores y adaptadores siguen en d4.
- EtiquetaSyncService registra etiqueta.crear, etiqueta.actualizar y
  etiqueta.eliminar. Crear exige base_version nula; editar y eliminar requieren
  base_version positiva en el sobre. Los datos editables son nombre y color;
  null limpia color y eliminar recibe datos vacíos. Los contratos son estrictos.
- EtiquetaReglasService comparte persistencia y reserva de nombres con REST.
  Ambas entradas conservan usuario -> cupos -> etiqueta y revalidación tras
  esperar. El catálogo requiere clientes.ver, clientes.editar con alcance todos,
  crm y suscripción de escritura. Vendedor con propios no modifica el catálogo
  compartido; las asignaciones sobre sus clientes siguen en T4.2d3b.
- Los conflictos usan las marcas por campo de PostgreSQL y conservan el servidor
  en campos modificados desde base_version. Se aplican los campos independientes
  y se devuelve la copia final sin metadatos internos. Valores iguales no añaden
  versión ni auditoría; una versión futura no escribe y la baja domina ediciones.
- Los nombres se comparan exactamente después de trim, distinguen mayúsculas y
  siguen reservados tras una baja. Un nombre duplicado se rechaza antes de cambiar
  cualquier campo de esa operación, sin abortar las otras operaciones del lote.
  Un nombre descartado por conflicto no impide guardar un color independiente.
  REST mantiene su requisito de versión exacta y sus mismas reglas de unicidad.
- operacion_sync conserva el resultado idéntico por op_id. Entregar un resultado
  histórico con datos exige permisos, alcance y derechos vigentes; perderlos impide
  recuperar esa copia. Los rechazos guardados no contienen datos de la etiqueta.
  Cambios, auditoría y resultados son atómicos; fallos internos revierten el lote.
  Sin dependencias, migraciones ni interfaz nuevas.
- La primera ejecución general agotó la espera de una petición HTTP de la prueba
  de transporte de sesión durante la importación diferida de shared. Se prepara
  esa dependencia en beforeAll antes de comprobar las peticiones. Las trece pruebas
  de esa suite pasan de forma focalizada; tipos y suite general completa se
  repitieron correctamente, con las mismas comprobaciones HTTP.
- Por solicitud explícita del usuario se actualizó una suscripción local a Crece,
  activa y sin ajustes restrictivos, bajo bloqueo de cupos y contexto empresarial.
  El cambio y su auditoría se confirmaron en nucleo_dev; no se versionan correo,
  identificadores personales ni credenciales. Las pruebas usan solo datos sintéticos
  en nucleo_test. La administración general de planes permanece pendiente en T8.5.
- Cierre: lint, typecheck, detector y compilación de producción correctos; 1,296
  pruebas generales aprobadas (trece contratos nuevos) y 179 integraciones de
  catálogo REST/sync, asociaciones, clientes, push, lectura, estructura/RLS y
  OpenAPI, incluidas las 25 nuevas de etiquetas. La regresión interrumpida se
  repitió completa con cero fallas y cero casos omitidos. Se confirmó Crece activo
  mediante el rol nucleo_app y contexto empresarial. Sigue T4.2d3b.

## 2026-10-18 · Push de direcciones (T4.2d2)

- DireccionSyncService registra direccion.crear, direccion.actualizar y
  direccion.eliminar en el registro existente. El alta requiere cliente_id,
  tipo fiscal/entrega, calle y base_version nula. Edición y baja requieren
  base_version positiva en el sobre; la edición recibe solo campos de contenido
  y la baja datos vacíos. No se puede trasladar la dirección a otro cliente.
- DireccionReglasService comparte autorización y persistencia con REST. Conserva
  el orden usuario -> cupos -> cliente y la revalidación posterior a la espera.
  La localización por entidad_id obtiene solo cliente_id antes de comprobar el
  padre vigente y su alcance; después recupera el domicilio. Empresa, autores y
  dispositivo proceden de la sesión comprobada. REST conserva versiones exactas.
- Se reutilizan los esquemas de domicilio y las marcas por campo de T4.2a:
  cp y números de domicilio siempre son texto, incluidos ceros iniciales, S/N y
  sufijos. Los opcionales se pueden limpiar con null. No se añade exclusividad
  por tipo ni cuotas de direcciones; el límite de clientes sigue vigente.
- Los conflictos aplican campos independientes y conservan los del servidor si
  cambiaron desde base_version. La respuesta contiene VERSION_CONFLICT y la copia
  final sin marcas internas. Valores equivalentes no aumentan versión ni auditoría.
  Una versión futura no escribe y las bajas prevalecen sobre ediciones atrasadas.
  Repetir un alta con otra op_id no resucita una identidad retirada.
- operacion_sync mantiene respuestas idénticas por op_id sin efectos adicionales.
  Antes de entregar copias históricas se valida el padre persistido, sin confiar
  en cliente_id reenviado. Baja, bloqueo, anonimización o pérdida de alcance del
  padre impiden recuperar domicilios anteriores. Colisiones de entidad_id bajo
  otro padre se rechazan sin revelar la fila ni abortar operaciones válidas del lote.
- Cambio, resultado y auditoría son atómicos. Un lote puede crear cliente, contacto
  y direcciones en ese orden. Un fallo interno o la reutilización incompatible de
  op_id revierte también las operaciones anteriores del lote. Sin migraciones,
  dependencias ni interfaz nuevas; los lectores y adaptadores locales siguen en d4.
- Cierre: lint, typecheck, detector y compilación de producción aprobados; 1,283
  pruebas generales (quince contratos nuevos) y 202 integraciones focalizadas en
  verde. Incluyen 25 nuevas de direcciones sync y regresión de direcciones/contactos
  REST y sync, clientes, push, lectura, estructura/RLS y OpenAPI. Se comprobaron
  conservación textual de domicilios, conflictos parciales, reenvíos, permisos,
  cuota de clientes, rollback y revalidación durante espera. Sigue T4.2d3.

## 2026-10-18 · Push de contactos (T4.2d1)

- T4.2d se divide antes de implementar en d1 push de contactos, d2 push de
  direcciones, d3 push de etiquetas/asociaciones y d4 lectores, caché y regresión
  de cierre. La tarea principal sigue abierta. Se conservan las tablas, versiones
  por campo y decisiones de autorización registradas en T4.2a/c.
- ContactoSyncService registra contacto.crear, contacto.actualizar y
  contacto.eliminar. El alta recibe cliente_id y base_version nula; edición y
  baja requieren base_version positiva en el sobre. La edición contiene solo
  campos de contenido y la baja datos vacíos. No se puede trasladar un contacto.
  Empresa, autores y dispositivo salen de la sesión; entidad_id identifica la fila
  creada sin conexión. Se conservan normalización E.164, correo y campos anulables.
- ContactoReglasService comparte persistencia y autorización del padre con REST.
  Sigue el orden usuario -> cupos -> cliente y revalida derechos después de esperar.
  Para localizar un contacto desde sync obtiene solo cliente_id, comprueba padre
  vigente y alcance, y después recupera el contenido. REST conserva sus versiones
  exactas y su proyección pública. No se agregan cuotas de contactos al plan.
- Sync usa las marcas por campo ya mantenidas por PostgreSQL: combina campos
  independientes y conserva el servidor en los conflictos, con la copia final y
  VERSION_CONFLICT. Valores equivalentes no producen versión ni auditoría nuevas.
  Una versión futura no escribe; una baja con versión antigua prevalece sobre
  ediciones, y editar o crear otra vez la misma identidad nunca resucita una baja.
- Se reutiliza operacion_sync para repetir idéntica la respuesta del mismo op_id.
  Antes de devolverla se localiza el padre desde la fila persistida, sin confiar
  en los datos reenviados. Perder alcance o retirar/bloquear/anonimizar el padre
  impide recuperar la copia histórica. Las colisiones de entidad_id bajo otro
  padre producen NO_ENCONTRADO sin revelar datos ni abortar la transacción SQL.
- Cambio, resultado y auditoría se confirman juntos; los errores internos y la
  reutilización de op_id para otra operación revierten el lote completo. El alta
  de un cliente y sus contactos puede enviarse en el mismo lote, en ese orden.
  Los rechazos de un dominio no impiden procesar operaciones posteriores válidas.
- Esta parte no añade lectores ni activa escrituras locales de contactos en la
  app. Los adaptadores de cola, bootstrap/pull, bajas heredadas y cambios de alcance
  en caché quedan explícitamente en T4.2d4. Sin migraciones, dependencias o interfaz
  nuevas; no requiere capturas.
- Cierre: lint, typecheck, detector de emojis y compilación de producción correctos.
  Pasaron 1,268 pruebas generales (diez contratos nuevos) y 156 integraciones
  focalizadas de contactos sync/REST, clientes, push, lectura, estructura/RLS y
  OpenAPI. Incluyen 24 casos nuevos con concurrencia, pérdida de alcance, padres
  privados, cuota de clientes, reenvíos, normalización y rollback. Sigue T4.2d2.

## 2026-10-18 · Etiquetas de cada cliente (T4.2c3b)

- GET/POST /clientes/{cliente_id}/etiquetas y GET/DELETE con /{id} usan crm y
  clientes.ver; escribir también clientes.editar. Vendedor propio opera sobre sus
  clientes sin administrar el catálogo; contador consulta y caja no recibe vínculos.
  El padre vigente y su alcance se comprueban antes de consultar la asociación.
- POST es el comando de asignación y devuelve 200 con la asociación pública.
  Recibe etiqueta_id y version obligatoria: null para alta inicial, entero para
  reactivación. Un alta repetida sobre un vínculo activo conserva versión/fechas
  y no agrega auditoría. Si se retiró, version null devuelve 409; reactivarlo exige
  la versión exacta, conservando id, creado_en y creado_por. También se rechaza
  una versión no nula que no corresponda a la fila. Repetir un alta antigua nunca
  revierte una baja posterior. Se respeta la llave empresa/cliente/etiqueta.
- Para recuperar esa versión sin ampliar Problem Details, GET admite estado
  activa (omisión) o retirada y el detalle permite consultar vínculos retirados.
  Ambos requieren cliente vigente/alcance y etiqueta vigente. El listado pagina
  por ID/cursor hasta 50 y busca literalmente sin acentos por el nombre de etiqueta;
  devuelve solo columnas de cliente_etiqueta, con no-store. No mezcla el catálogo.
- DELETE exige versión exacta y conserva historia; puede retirar un vínculo
  conocido aunque su etiqueta ya se retiró del catálogo. Nunca traslada una relación
  a otro cliente o etiqueta. Las lecturas no muestran etiquetas retiradas.
  T4.2d debe propagar bajas heredadas y cambios de alcance a la caché local.
- Las escrituras usan usuario -> cupos -> cliente -> etiqueta -> asociación,
  reutilizando los servicios de c1/a; revalidan derechos después de esperar. Alta
  y reactivación se auditan solo cuando cambian datos; la baja usa el interceptor.
  La auditoría se confirma o revierte con cada cambio. Sin migraciones, dependencias
  ni cambios de interfaz.

- Cierre: lint, tipos, detector y compilación de producción aprobados. Son 1,258
  pruebas generales, con trece contratos nuevos, y 179 integraciones focalizadas
  de asociaciones, etiquetas, clientes, contactos, direcciones, estructura/RLS,
  OpenAPI y push, incluidas 24 nuevas. Se verificaron identidad/autoría conservadas,
  altas repetidas, reactivaciones simultáneas, baja contra reenvío, permisos,
  rollback y revalidación durante espera. T4.2c3 y T4.2c quedan completas;
  sigue T4.2d para sincronización y cierre de T4.2.

## 2026-10-18 · Catálogo de etiquetas (T4.2c3a)

- T4.2c3 se divide antes de implementar en a catálogo y b asociaciones, por su
  alcance y pruebas de concurrencia/identidad. Se conserva la persistencia de a.
  GET/POST /etiquetas y GET/PATCH/DELETE con /{id} usan crm y clientes.ver;
  escribir exige también clientes.editar y modo de escritura de la suscripción.
- La matriz no define un permiso separado para el catálogo compartido y Etiqueta
  no tiene responsable. Se interpreta clientes.editar con alcance todos para
  administrar ese catálogo; permitir cambios con propios afectaría clientes fuera
  de su alcance. Vendedor con propios puede consultar etiquetas y, en c3b,
  asignarlas/retirarlas en sus clientes. Contador solo consulta; caja no recibe
  etiquetas privadas. No se inventan permisos, roles ni propietarios de etiqueta.
- EtiquetaReglasService reutiliza la autorización de ClienteReglasService:
  usuario -> cupos -> etiqueta, revalidando membresía, permisos, derechos y alcance
  después de esperar. Las asociaciones usarán usuario -> cupos -> cliente -> etiqueta.
  Los nombres se comparan exactamente, tras trim, dentro del bloqueo empresarial:
  UNIQUE(empresa_id,nombre) sigue distinguiendo mayúsculas y reserva nombres de
  etiquetas retiradas. Duplicados devuelven 409 ESTADO_INVALIDO antes de escribir.
- Listado por ID ascendente, cursor UUIDv7, hasta 50 y búsqueda literal sin acentos.
  Solo se seleccionan columnas públicas, sin versiones_campos ni clientes asociados.
  PATCH/DELETE exigen versión exacta y las bajas conservan historia. Retirar una
  etiqueta conserva sus vínculos históricos; c3b omite las etiquetas retiradas en
  consultas operativas y d debe propagar su baja a la descarga de asociaciones.
- Las respuestas llevan no-store y las mutaciones se auditan sin guardar nombre
  ni cuerpo. El arnés limpia asociaciones/etiquetas sintéticas con el migrador de
  nucleo_test. Sin migraciones, dependencias ni cambios de interfaz.
- Cierre: lint, tipos, detector, 1,245 pruebas generales, build de producción y
  89 integraciones aprobados; once contratos y 19 integraciones nuevos. Ejecutar
  typecheck/test/build secuencialmente: regeneran shared/dist con clean. Una
  ejecución simultánea dejó momentáneamente declaraciones ausentes; al repetir
  tipos por separado pasó sin cambiar la app. Sigue T4.2c3b.

## 2026-10-18 · API de direcciones de clientes (T4.2c2)

- Se reutilizan Direccion, la migración de T4.2a y ClienteRelacionesService de c1.
  GET/POST /clientes/{cliente_id}/direcciones y GET/PATCH/DELETE con /{id} exigen
  clientes.ver y crm; escribir también clientes.editar. Contador solo consulta y
  caja no recibe domicilios. La empresa y los actores vienen de TenantContext;
  cliente_id se toma de la ruta, se rechaza en cuerpos/filtros y no se cambia.
- El padre debe estar vigente y dentro del alcance actual del miembro, antes de
  recuperar hijos. La lectura conserva el bloqueo compartido del padre y la
  escritura el orden usuario -> cupos -> cliente, con revalidación de membresía,
  permisos y suscripción después de esperar. No se alteran estos servicios comunes
  ni las reglas de clientes/contactos; todas las operaciones usan su transacción RLS.
- Los contratos REST derivan de los esquemas existentes y conservan tipo fiscal o
  entrega, tamaños y campos opcionales. No se convierten cp ni números de domicilio
  a number: se preservan ceros iniciales, S/N y sufijos. Los opcionales omitidos se
  guardan como null; PATCH puede limpiarlos con null. No se añade exclusividad por
  tipo de dirección ni un límite de hijos que no exista en el modelo.
- La lista ordena por ID ascendente y admite cursor UUIDv7, hasta 50, tipo y q
  literal sin acentos sobre calle, números, colonia, municipio, estado, cp y
  referencias. Los filtros se intersectan con empresa/padre. Se seleccionan solo
  columnas públicas; no se recupera versiones_campos. direccionSchema ya describe
  la salida en OpenAPI sin reemplazar normalizadores de otros dominios.
- PATCH y DELETE exigen coincidencia de versión; 409 no mezcla campos. La baja es
  lógica y conserva historia, también cuando se retira el cliente. Las respuestas
  llevan no-store. La auditoría guarda acción e identidad sin el domicilio y se
  confirma o revierte con la mutación. El arnés limpia direcciones sintéticas con
  el migrador de nucleo_test antes de sus padres. Sin dependencias o migraciones
  nuevas; las etiquetas y la sincronización siguen en c3/d, respectivamente.
- Verificación: 1,234 pruebas generales aprobadas, incluidas 17 nuevas de contratos.
  Compilación de producción correcta y regresión focalizada de 136 integraciones
  de clientes, contactos, direcciones, estructura/RLS, OpenAPI y push. Incluye las
  21 nuevas de direcciones, con versiones concurrentes, rollback de auditoría y
  revalidación de padre/membresía durante espera. Sin cambios de interfaz o capturas.
- Lint, tipos y detector de emojis aprobados. Sigue T4.2c3, etiquetas y asociaciones.

## 2026-10-18 · API de contactos y acceso a relaciones (T4.2c1)

- Se divide T4.2c antes de implementar: c1 contactos y acceso al padre compartido;
  c2 direcciones; c3 etiquetas y asociaciones. Se conservan las tablas, migraciones,
  contratos de entidad y reglas registradas en a/b. La sincronización de relaciones
  y la retirada de sus cachés siguen en T4.2d; esta parte no incorpora escrituras
  sin conexión ni cambia la app.
- GET/POST /clientes/{cliente_id}/contactos y GET/PATCH/DELETE con /{id} exigen
  clientes.ver y crm; escribir también clientes.editar. Contador solo consulta;
  caja recibe 403 antes de buscar el padre o los contactos porque su proyección
  autorizada se limita a nombre/teléfono/saldo del cliente. Empresa y autoría salen
  de TenantContext. El padre viene exclusivamente de la ruta; cliente_id se rechaza
  en cuerpos y filtros, y un contacto no se traslada mediante PATCH.
- ClienteRelacionesService comprueba primero el padre vigente, sin eliminado_en,
  bloqueado_en ni anonimizado_en, e intersecta el alcance por responsable. La lectura
  recupera solo su id con FOR SHARE, hasta terminar la transacción: baja y reasignación
  esperan a que termine de recuperar los hijos. La escritura reutiliza
  ClienteReglasService con usuario -> cupos -> cliente y revalida membresía,
  permisos y suscripción después de esperar. Las mutaciones del cliente y sus
  relaciones se coordinan bajo el mismo bloqueo, sin transacciones adicionales.
- Listado por ID ascendente con cursor UUIDv7, hasta 50 y q literal sin acentos en
  nombre, puesto, correo y teléfonos. No se selecciona versiones_campos ni se expone
  por el serializador. Las respuestas canónicas describen correo/E.164 sin
  transformaciones en OpenAPI; las entradas conservan normalización. Las salidas
  HTTP llevan no-store. No hay unicidad de es_principal ni cuota nueva para hijos.
- PATCH y DELETE exigen coincidencia exacta de versión. Una baja es lógica y no
  borra relaciones históricas; la baja del padre conserva sus contactos y los
  retira de las rutas operativas. Los opcionales se limpian con null; Prisma recibe
  valores definidos con exactOptionalPropertyTypes. La auditoría guarda acción e
  identidad sin datos personales y se confirma o revierte con el cambio.
- El arnés de integración elimina contactos sintéticos con el migrador de
  nucleo_test antes de sus padres, conservando la prohibición de DELETE del rol API.
  Las pruebas cubren CRUD, búsqueda/páginas, dos empresas, padres cruzados, cuatro
  roles, alcance actualizado, estados privados, derechos, validación, auditoría,
  concurrencia y revalidación durante espera. No cambia ninguna dependencia.
- Cierre: lint, tipos, detector y 1,217 pruebas generales aprobados, con once
  contratos nuevos. Las 21 integraciones nuevas de contactos y la regresión
  completa de 522 integraciones pasaron, incluida la compilación de producción.
  Sin migraciones ni capturas nuevas. Sigue T4.2c2, API de direcciones.

## 2026-10-18 · Consulta y CRUD de clientes (T4.2b)

- GET/POST /clientes y GET/PATCH/DELETE /clientes/{id} reutilizan Cliente y sus
  migraciones. Se exige crm y clientes.ver; las escrituras también clientes.editar.
  Los filtros por responsable/ciclo se combinan con empresa y alcance, nunca los
  sustituyen. Lista por ID ascendente, cursor UUIDv7 y hasta 50; búsqueda literal
  sin acentos por nombre/contacto/RFC y parecido de nombre. Incluye ciclo inactivo,
  sin retirados, bloqueados ni anonimizados. Las respuestas usan no-store.
- Caja conserva la proyección mínima registrada en T1.6b2. Su SELECT no recupera
  columnas privadas ni metadatos. Buscar campos privados o filtrar responsable y
  ciclo permitiría inferir información: q se limita a nombre/teléfono y esos filtros
  se rechazan con 403. Contador conserva lectura completa sin escritura.
- ClienteReglasService extrae las reglas previas del manejador sync: autorización,
  recuperación bajo bloqueo con alcance, responsable vigente, alta con cuota,
  cambios y baja. REST y sync usan esos mismos métodos dentro de TenantContext,
  sin nueva transacción ni otro cliente Prisma. La autorización de escritura toma
  usuario -> cupos y revalida membresía, permisos y derechos después de esperar;
  después se bloquea la fila. La API de membresías usa el mismo cupo, por lo que la
  asignación no compite con su suspensión. Cada alta usa LimitesService.ejecutar
  del dominio, sin un segundo interceptor de cupos que invierta ese orden.
- REST exige versión exacta para PATCH y DELETE: una diferencia devuelve 409 sin
  mezcla parcial. Sync conserva su regla por campo, su respuesta repetida y el
  predominio de la baja; una edición sin cambios aplicables no aumenta versión ni
  agrega auditoría. La actualización SQL también filtra la versión bloqueada.
  Se mantienen UUID oficiales de servidor para REST y entidad_id del sobre para sync.
- Se reutilizan la normalización E.164, el consentimiento acepta_contacto y los
  decimales compartidos. No se reciben saldos, origen, empresa, actores ni marcas
  de privacidad. La auditoría guarda acción/ID sin cuerpo y se confirma o revierte
  con el cambio. La baja conserva las relaciones históricas y libera cupo real.
- Los DTO de salida describen E.164 y correo canónicos sin transformadores Zod;
  las entradas y ClienteSync conservan los validadores normalizadores previos.
  Zod no puede representar transformaciones arbitrarias como JSON Schema de salida.
  Se mantiene la unión estricta entre cliente completo y proyección de caja. Se usa
  createZodDto sin extends para esa unión (TypeScript impide extender un constructor
  con retorno unión) y un nombre estable propio para OpenAPI. No se debilita el
  esquema para ocultar el error ni se cambian los contratos previos de sync.
- Cierre: lint, tipos, detector y 1,206 pruebas generales aprobados (14 contratos
  nuevos). La regresión completa compiló producción y pasó 501 integraciones,
  incluidas 19 nuevas de clientes y las previas de sync. E2E real --caos aprobado:
  perder la respuesta y reenviar el mismo op_id no duplica datos. Sin interfaz,
  capturas ni migración nuevas; siguen 43 tablas, catorce migraciones y Dexie v2.
  No se usaron cuentas de desarrollo como datos de prueba. Sigue T4.2c.

## 2026-10-18 · Persistencia de relaciones de clientes (T4.2a)

- Se divide T4.2 antes de implementar: a) persistencia y pruebas de almacenamiento;
  b) consultas y CRUD de clientes; c) API de contactos, direcciones y etiquetas;
  d) sincronización de relaciones y regresión de cierre. Se reutilizan Cliente,
  ClienteSyncService, sus reglas de alcance y conflictos y las migraciones aplicadas.
- La decimocuarta migración añade contacto, direccion, etiqueta y cliente_etiqueta.
  Conserva las columnas comunes, RLS forzada incluso para el migrador, las llaves
  compuestas de cliente/etiqueta/actores y todos los índices con empresa_id primero.
  La API solo recibe SELECT/INSERT/UPDATE; las bajas usan eliminado_en y el trigger
  oficial de versión. La migración prepara índices de nombre sin acentos y ciclo
  de cliente, sin cambiar sus datos ni el protocolo de sincronización vigente.
- Se respeta UNIQUE(empresa_id,nombre) de etiqueta y la llave compuesta
  (empresa_id,cliente_id,etiqueta_id) de la asociación. Esta última conserva un UUID
  único por empresa para los contratos públicos y sync, como UsoEmpresa. Las bajas
  no liberan esas identidades: la API de relaciones deberá reactivar la fila previa
  en lugar de crear otra asociación con el mismo par. No se agrega una unicidad de
  contacto principal ni un nombre insensible a mayúsculas que el modelo no exige.
- Contacto, dirección y etiqueta incluyen versiones_campos internas desde su
  creación para preparar la regla de conflicto por campo. Un trigger de invocador
  reutiliza el criterio de cliente con listas fijas de columnas declaradas en SQL;
  ignora metadatos enviados en INSERT/UPDATE y conserva marcas de campos sin cambios.
  La función no es ejecutable directamente por la API, fija search_path y no guarda
  copias de datos personales. Cliente_etiqueta conserva versión de fila; no tiene
  campos de contenido editables. Los manejadores y lectores siguen en T4.2d.
- Los CHECK conservan E.164, correo citext, código postal de cinco caracteres con
  ceros iniciales, tipos fiscal/entrega, tamaños de texto y color hexadecimal.
  Retirar un cliente no borra sus relaciones históricas; sus endpoints deberán
  comprobar también el alcance y la disponibilidad del padre, además de RLS.
- Cierre: migración ensayada con ROLLBACK y aplicada/repetida en ambas bases,
  Prisma validado/generado y 48 pruebas SQL directas aprobadas. La prueba Prisma
  comprueba escritura, relaciones anidadas, metadatos y rollback. Lint, tipado,
  detector, 1,192 pruebas generales y 482 integraciones completas en verde, con
  compilación de producción. Sin interfaz ni capturas nuevas. Sigue T4.2b.

## 2026-10-18 · Catálogo descargable con proyección de costos (T4.1f)

- Se registran categoría, almacén y producto después de los lectores existentes,
  con inventario.ver y algún módulo de catálogo disponible (crm, ventas o inventario).
  Existencia requiere además el módulo inventario. No se añaden operaciones de
  escritura sin conexión ni lectores de movimientos del libro, que siguen en T7.4.
- CatalogoSyncService selecciona columnas públicas explícitas; la consulta de
  productos ni siquiera recupera costo sin costos.ver. El payload usa el contrato
  productoRespuestaSchema existente y omite el campo, manteniendo null con su
  significado previo si el permiso existe y no se capturó costo. No descarga rutas,
  hashes, nombres originales ni bytes de las imágenes; solo imagen_archivo_id.
- Todos estos lectores paginan por (actualizado_en,id), comparado en SQL sin perder
  microsegundos, dentro del intervalo de descarga y con traslape existente. Bootstrap
  excluye retiradas; pull entrega delete con versión. Incluye productos inactivos y
  conserva el catálogo existente aunque baje el límite de creación. No aplica el
  máximo de clientes a productos ni borra datos al bajar de plan.
- Existencia conserva saldos con signo aunque producto o almacén estén retirados:
  ocultarlos contradiría el libro y las reversas históricas. La UI y las consultas
  de T7.4/T7.5 deben resolver referencias históricas cuando ya no estén en el catálogo
  activo. No se inventan nombres ni se descargan costos de movimientos.
- Los cursores ya incluyen entidades, permisos, modo y capacidades en su contexto
  firmado: incorporar lectores o cambiar permisos invalida el cursor con 409 y
  requiere bootstrap. Se conserva ese mecanismo y su protocolo, sin otra migración.
- Dexie v2 ya tiene estas tablas. DatosLectura admite ProductoRespuesta y la descarga
  valida el contrato filtrado, id, empresa, versión y JSON. Reemplaza la copia completa,
  nunca mezcla campos viejos: también elimina un costo previo de la fila y su copia
  oficial si llega una versión filtrada del mismo registro. El mecanismo vigente
  descarta continuaciones de otra descarga/contexto y no resucita retiradas con una
  versión inferior. El servidor mantiene la autoridad sobre la proyección vigente.
- Se adaptan solo dos expectativas históricas de lectores en las pruebas de sync;
  no se deshabilitan comprobaciones. Once integraciones nuevas cubren catálogo,
  cuatro roles, precisión, RLS, filtros y cambios de derechos. Dos pruebas SQL
  comprueban selección de costo y dos de IndexedDB comprueban caché y retiradas.
- Cierre: lint, tipos, detector y 1,192 pruebas generales aprobados. La regresión
  completa compiló producción y pasó 475 integraciones. E2E real de captura sin red
  y reconexión entre dos pestañas en los tres tamaños y ambos temas aprobado.
  No cambió la interfaz ni se generaron capturas nuevas. T4.1 queda completa;
  la siguiente ficha es T4.2, reutilizando cliente y su sincronización existentes.

## 2026-10-18 · Rutas privadas de imagen de producto (T4.1e2b)

- POST /productos/{id}/imagen recibe multipart con un archivo imagen y versión
  textual canónica. Solo admite una versión y un archivo; limita bytes, campos,
  partes y cabeceras antes de procesar. No confía en nombre, extensión o MIME del
  cliente. Reutiliza file-type/sharp y guarda producto.webp regenerado y miniatura.
  No se conserva el original ni su nombre. La carga está limitada a 12/minuto por
  IP y manejador, además de los límites vigentes por usuario y la autenticación.
- Requiere inventario.ver e inventario.mover, disponibilidad del catálogo y escritura
  de suscripción. Gratis conserva CRM y puede usar el catálogo. La respuesta usa
  productoRespuestaSchema y el permiso costos.ver actual. La versión cambia una vez;
  dos operaciones de la misma versión confirman una y la otra responde 409.
- GET /productos/{id}/imagen permite variante=imagen (por omisión) o miniatura.
  Comprueba producto y archivo de la empresa autenticada bajo RLS, permiso y capacidad
  actuales, y verifica tamaño y SHA-256 antes de devolver WebP. Usa StreamableFile
  para entregar bytes después de confirmar la transacción, nombre fijo y no-store;
  ninguna ruta de disco ni nombre original aparece en la respuesta. No hay archivos
  públicos ni autorización mediante enlaces de almacenamiento.
- Carga, PATCH y DELETE toman cupos antes de inventario/categorías/fila. Reemplazar
  retira lógicamente el archivo anterior solo si no tiene otra referencia de producto
  o logo; cuenta principal y miniatura del nuevo dentro del bloqueo y la transacción.
  Reemplazar al máximo no cobra ambos archivos; si el nuevo excede la cuota, todo se
  revierte. Limpiar imagen por PATCH y retirar producto liberan referencia y cuota,
  conservando referencias compartidas. No se acepta imagen_archivo_id arbitrario.
- No se borra físicamente durante una petición. Un error posterior de auditoría,
  serialización o respuesta de COMMIT revierte o deja confirmada la asociación según
  la base real, sin perder sus objetos. Los objetos no referenciados se reconcilian
  con el mantenimiento de e2a al cumplir 24 h. Una prueba confirma realmente y después
  inyecta el fallo de respuesta: el archivo confirmado sigue legible. No se cambia
  TenantContext ni se abre otra transacción para decidir desde un catch.
- Se usa FileInterceptor de la dependencia NestJS instalada, sin paquetes nuevos.
  El fixture permite sustituir explícitamente el puerto solo en pruebas, de modo
  que archivos físicos, fallos y limpieza se aíslan en temporales sintéticos en tmp.
- Referencias oficiales: [cargas y transmisión en NestJS](https://docs.nestjs.com/techniques/file-upload)
  y [límites de Multer](https://expressjs.com/en/resources/middleware/multer/).
- Cierre: lint, tipos, detector, 1,188 pruebas generales y 464 integraciones completas
  aprobadas, con compilación de producción. Incluye 25 pruebas HTTP/SQL nuevas de
  imágenes y dos de contratos. T4.1e queda completa; sigue T4.1f para descargar el
  catálogo sin exponer costos ni referencias privadas de almacenamiento.

## 2026-10-18 · Miniatura, cuota y mantenimiento seguro (T4.1e2a)

- Se divide T4.1e2 antes de implementar: e2a persistencia y mantenimiento; e2b
  rutas autenticadas, asociación y pruebas HTTP. Se conserva el puerto de disco,
  el procesador de e1 y la transacción única de cada petición.
- La decimotercera migración añade a Archivo los tres metadatos privados opcionales
  de miniatura: ruta, tamaño bigint y SHA-256. Se guardan completos o ausentes; el
  CHECK limita la variante a producto WebP, claves canónicas de la propia empresa
  y tamaños de salida del procesador. Las filas anteriores permanecen con NULL.
  Una sola fila representa ambas salidas y su retirada lógica; el contrato público
  anterior sigue describiendo el principal y no expone rutas privadas.
- ContadoresLimite y la consulta de suscripción suman ambos tamaños, con bigint y
  MB decimales de 1,000,000 bytes. Se conservan RLS, versión, privilegios y tablas;
  los índices nuevos empiezan por empresa. No se cambian migraciones aplicadas.
- Los objetos se escriben inmutables antes de asociarlos. La base decide qué quedó
  confirmado; no se borra un objeto desde un catch que pueda seguir a un COMMIT
  ambiguo. El mantenimiento separado consulta referencias confirmadas con nucleo_app
  y contexto RLS por empresa. Solo considera objetos de al menos 24 h; las cargas
  y transacciones nuevas no pueden adoptar una clave vieja enviada por un cliente.
  No se agrega una transacción adicional al flujo de una petición autenticada.
- El mantenimiento comparte el bloqueo de cupos por empresa. Conserva cualquier
  fila activa y también una retirada con referencia desde producto o logo. Ignora
  rutas desconocidas, enlaces y directorios; nunca borra recursivamente. Ante fallo
  de base o disco detiene el recorrido. No enumera ni publica rutas en el resumen.
- El comando archivos:limpiar simula por omisión; --aplicar retira los candidatos
  comprobados. No se programó ni ejecutó eliminación sobre archivos del usuario.
  Solo se prueba la aplicación sobre temporales sintéticos dentro de tmp. El
  operador debe ejecutarlo periódicamente y T7.2 incorporarlo al worker diario.
  Hasta entonces, errores de escritura o reemplazos pueden ocupar disco físico
  durante más de 24 h, aunque la cuota lógica se libere al retirar la referencia.
- Referencias: [directorios asíncronos de Node 22](https://nodejs.org/docs/latest-v22.x/api/fs.html)
  y [sumas Prisma](https://www.prisma.io/docs/orm/fundamentals/reading-data).
- Cierre: lint, tipos, detector y 1,186 pruebas generales aprobados, además de 80
  integraciones focalizadas (seis nuevas de mantenimiento). Migración aplicada y
  repetida en ambas bases; simulación local del comando sin candidatos ni borrados.

## 2026-10-18 · Almacenamiento privado y procesamiento de imágenes (T4.1e1)

- T4.1e se divide antes de implementar: e1 prepara el puerto StorageService, su
  adaptador de disco, configuración y procesador; e2 añade rutas autenticadas,
  cuota real, asociación/versiones, auditoría y pruebas HTTP/SQL. Se conserva
  Archivo y sus políticas existentes; esta parte no necesita una migración.
- El puerto usa objetos inmutables con claves opacas empresa/UUIDv7, sin rutas ni
  nombres originales. La empresa recibida por el puerto deberá proceder del contexto
  autenticado; este aislamiento de claves no sustituye RLS ni permisos. Guardar
  devuelve bytes bigint y SHA-256 reales. No se publica el directorio como estático.
  La lectura está limitada a 10 MiB, incluso ante crecimiento externo del archivo.
  Eliminar retira solo un objeto; es idempotente ante ausencia y no borra directorios.
- STORAGE_DIR entra ahora al esquema de entorno, por omisión ./tmp/archivos relativo
  a la raíz del repositorio y no a cwd. Producción conserva /datos/archivos y su
  volumen privado. Se rechazan rutas relativas fuera del repositorio, su raíz y
  la raíz del sistema. Se comprueban directorios, symlinks/junctions y objetos
  regulares sin enlaces duros; escritura exclusiva wx, modos 0700/0600 y fsync.
  Windows aplica sus ACL y no dispone de O_NOFOLLOW; lstat y el usuario exclusivo del
  directorio son necesarios. No se promete protección frente a otro proceso que
  pueda sustituir directorios privados mientras una operación está en curso.
- El procesador verifica tipo real con file-type y decodifica con sharp: JPEG,
  PNG y WebP estáticos, hasta 5 MiB y 20 millones de píxeles. Rechaza animación,
  SVG y otros tipos; regenera en sRGB con orientación aplicada y alfa, sin metadatos
  originales. Salida WebP de hasta 1024 px/150 KiB y miniatura 200 px/30 KiB,
  sin ampliar. Los intentos para bajar calidad/dimensiones son finitos; decodifica
  una vez y limita el tiempo de cada operación con el presupuesto restante.
- sharp 0.35.5 ya existía para iconos; se añade como dependencia de producción
  propia del API junto con file-type 22.2.0, versiones estables exactas compatibles
  con Node 22.20 según el registro. file-type es ESM: import() nativo en NodeNext;
  las pruebas Node sobre el build verifican ese camino además de las pruebas Jest.
- Al instalar se detectó una incompatibilidad previa: lint-staged 17.6.0 exige
  Node >=22.22.1 y bloquea incluso instalación congelada con Node 22.20. La serie
  17 consultada exige ese mínimo; se fija 16.4.0 (última estable compatible,
  Node >=20.17). Es una corrección documentada de compatibilidad de T0.4, sin
  reinstalar Node ni cambiar el contrato del hook o las decisiones de arquitectura.
  El primer alta de dependencias usó engine-strict=false solo en ese comando;
  la configuración versionada conserva engineStrict=true. La instalación congelada
  sin red vuelve a funcionar con su verificación estricta normal.
- e2 debe coordinar disco y COMMIT: no borrar el anterior antes de confirmar y
  no asumir que catch del controlador cubre fallos posteriores de auditoría,
  serialización o confirmación. Ante confirmación ambigua hay que reconciliar
  referencias confirmadas antes de retirar objetos. Respetar cupos -> inventario ->
  categorías -> fila; cubrir también PATCH que limpia imagen y DELETE de producto.
  La miniatura deberá tener persistencia/referencia y contabilización explícitas.
- Referencias oficiales: [Sharp](https://sharp.pixelplumbing.com/api-constructor/),
  [salidas y metadatos](https://sharp.pixelplumbing.com/api-output/),
  [file-type](https://github.com/sindresorhus/file-type),
  [sistema de archivos de Node 22](https://nodejs.org/docs/latest-v22.x/api/fs.html)
  y [versiones de lint-staged](https://github.com/lint-staged/lint-staged/releases).
- Verificación de cierre: 1,183 pruebas generales (318 API, 455 shared,
  388 Angular y 22 herramientas) y 52 integraciones focalizadas aprobadas:
  siete nuevas de imágenes/DI/disco y las existentes de consultas/mutaciones de
  productos y OpenAPI. Se añade cobertura de rutas relativas a otra unidad de
  Windows, colisiones, enlaces, aislamiento y fallos de disco, además de EXIF,
  orientación, color CMYK, transparencia, animación, corrupción y límites.
  Instalación congelada sin red, lint, tipos, compilación API, comprobación de
  PostgreSQL y detector de emojis correctos. Sin interfaz ni capturas nuevas.

## 2026-10-18 · Mutaciones y cuota real de productos (T4.1d2)

- POST/PATCH/DELETE /productos completan el catálogo reutilizando Producto y las
  migraciones existentes. Exigen inventario.ver e inventario.mover, algún módulo
  crm/ventas/inventario vigente y modo escritura de suscripción. No se exige el
  módulo inventario para capturar un catálogo en Gratis. Los SKU y códigos de barras
  conservan la semántica previa del modelo, sin una restricción nueva de unicidad.
- PATCH requiere un cambio y versión conocida; valida el producto completo después
  de combinarlo con la fila bloqueada. Las escrituras repiten versión y empresa en
  su filtro. DELETE es lógico, desactiva el producto y conserva relaciones y libro.
  La versión y las fechas las mantiene el trigger; los actores salen de la sesión.
- Crear o enviar costo, incluso null, requiere costos.ver además de los permisos de
  escritura. Caja puede guardar otros datos y conserva el costo omitido; ninguna
  respuesta de alta, edición o baja expone costos sin el permiso. Los eventos de
  auditoría guardan acción e id real sin cuerpo, precios ni costos, en la transacción.
- Las escrituras toman primero nucleo:inventario:<empresa_id> y después
  nucleo:categorias:<empresa_id>, antes de bloquear la fila del producto. Validan
  categoría propia vigente, unidad global e impuesto global/propio vigente; el
  impuesto propio mantiene FOR KEY SHARE hasta confirmar y coordina su retirada
  con FOR UPDATE. Para un impuesto global se usa lectura simple: la integración
  demostró que SELECT FOR KEY SHARE también exige la política UPDATE y oculta los
  globales, que son de solo lectura para nucleo_app. Ninguna ruta permite cambiarlos
  o retirarlos; se conserva esa protección y no se amplían privilegios ni políticas.
  Cambiar tipo/unidad, quitar control de inventario, desactivar o retirar
  requiere saldo cero en cada almacén, también si hay negativos o el neto suma cero.
  Además, cambiar unidad se rechaza si existe cualquier movimiento, incluso con
  saldo cero: el libro no guarda una copia de la unidad y una reversa no debe
  reinterpretar cantidades históricas en otra unidad. Se captura otro producto.
  No borra movimientos ni impide las reversas históricas previstas en T4.1b; las
  consultas futuras de existencias deben conservar esos saldos aunque la fila se retire.
- POST usa CuentaContra('productos') y el bloqueo de cupos existente. ContadoresLimite
  y GET /empresa/suscripcion cuentan productos reales sin eliminado_en; los inactivos
  consumen cupo. uso_empresa deja de ser la fuente del catálogo, aunque conserve sus
  filas históricas. Se retira registrar porque todos los contadores son reales.
  Ediciones y bajas siguen posibles al alcanzar o reducir el límite del plan.
- Hasta T4.1e no se permite asignar un imagen_archivo_id no nulo desde estas rutas;
  la carga futura deberá verificar y comprimir el archivo en el servidor. Los contratos
  de dominio conservan el campo y se permite limpiarlo. No se añade almacenamiento
  provisional ni se aceptan identificadores de archivo sin comprobación.
- La primera regresión también mostró un 401 aislado en la prueba de sync-push
  de contador/caja; su ejecución focalizada pasó. No se confirmó la causa ni se
  cambió autenticación por una hipótesis. T9.1 debe vigilar su estabilidad al
  recorrer la matriz transversal de permisos y sesiones. La repetición completa
  terminó con 426/426 integraciones aprobadas, incluida esa prueba. Lint, tipado,
  1137 pruebas generales, revisión de emojis y compilación de producción en verde.
  Trece contratos nuevos y veinticinco pruebas de mutaciones cubren las reglas de
  esta parte, incluidas asignaciones concurrentes de categoría/impuesto y último cupo.

## 2026-10-18 · Consultas de productos y costos (T4.1d1)

- T4.1d se divide antes de implementar en d1 (consultas y contratos) y d2
  (mutaciones, relaciones, cuota y concurrencia). Se reutilizan Producto, sus
  decimales, RLS y migraciones; imágenes y lectores de sync siguen en T4.1e/f.
- GET /productos y GET /productos/{id} requieren inventario.ver y algún módulo
  crm/ventas/inventario vigente. Gratis conserva acceso al catálogo. Los modos de
  suscripción existentes siguen vigentes. Las respuestas llevan no-store.
- La lista admite q, categoria_id, tipo y activo textual true/false, además de
  limit de 1 a 50 y cursor UUIDv7 por id ascendente. Por omisión incluye activos
  e inactivos, siempre sin retirados. El detalle retirado o ajeno responde 404.
  Nombre, SKU y código de barras admiten búsqueda literal sin acentos; el nombre
  también usa parecido. Los valores de consulta nunca se convierten en SQL ni
  en comodines de LIKE. La empresa procede de la sesión y conserva RLS.
- productoRespuestaSchema es un contrato público separado: omite costo sin el
  permiso vigente costos.ver y conserva null para un costo sin capturar cuando
  existe el permiso. productoSchema interno permanece completo y obligatorio.
  Lista y detalle consultan el permiso real, sin deducirlo del nombre del rol;
  el SELECT explícito tampoco recupera el costo si falta ese permiso. Importes y
  cantidades siguen como cadenas decimales exactas, sin convertirlos a number.

## 2026-10-18 · CRUD de almacenes y principal activo (T4.1c4)

- Se reutilizan Almacen, RLS, versión y el índice parcial almacen_principal_idx
  de la segunda migración. No se agrega una migración ni se cambia la semántica
  previa del índice. La API garantiza un principal vigente y activo para su flujo:
  promover otro desmarca al anterior dentro de la transacción y actualiza ambas
  versiones; no permite quitar/desactivar/retirar al principal sin elegir otro.
- GET/POST /almacenes y GET/PATCH/DELETE /almacenes/{id} usan contratos estrictos,
  permiso inventario.ver para consultar e inventario.mover para guardar. Conservan
  algún módulo crm/ventas/inventario vigente y los modos de suscripción del catálogo.
  Búsqueda literal/sin acentos y por parecido, cursor por id y páginas de hasta 50.
  Las filas inactivas siguen consultables; las retiradas se excluyen del catálogo.
- Las escrituras comparten el bloqueo nucleo:inventario:<empresa_id> del libro,
  antes de tomar filas. Así las promociones se serializan y la comprobación de stock
  se coordina también con reversas, que pueden omitir los bloqueos de filas activas.
  PATCH/DELETE exigen la versión actual y la repiten en el filtro de escritura.
- Desactivar o retirar requiere existencias en cero, incluidos saldos negativos.
  DELETE es lógico, desactiva la fila y conserva las relaciones del libro. Las
  reversas históricas posteriores conservan la regla de T4.1b; T7.4 debe consultar
  saldos del libro sin ocultarlos por el estado de un almacén. No hay movimientos
  manuales expuestos aquí ni escritura sin conexión. Los lectores quedan en T4.1f.
- Crear/promover y las deselecciones automáticas guardan auditoría con id real,
  sin nombre ni cuerpo. Los cambios de principal y sus eventos se revierten juntos
  si falla la auditoría. El fixture elimina únicamente movimientos/existencias de
  sus empresas sintéticas con migrator, antes de productos, impuestos y almacenes.
- Diecisiete pruebas nuevas de contratos y dieciséis HTTP/SQL cubren cuatro roles,
  dos empresas, versiones, búsqueda/páginas, principal, promociones simultáneas,
  saldos con signo, retirada concurrente con reversa, auditoría y rollback.
  Cierre: 1085 pruebas generales, 383 integraciones completas y compilación de
  producción aprobadas, además de lint, tipos y detector. Ambas bases conservan
  las doce migraciones versionadas y no tienen migraciones pendientes.

## 2026-10-18 · Detalle y mutaciones de impuestos propios (T4.1c3b2)

- GET /impuestos/{id} devuelve un contrato de detalle separado con metadatos y
  versión. La lista, el alta y datos de sync conservan sus siete campos; no se cambian
  validadores de registros guardados ni el esquema Dexie. Globales y propios se
  pueden consultar con inventario.ver, dentro de la disponibilidad del catálogo.
- PATCH y DELETE solo operan sobre filas propias vigentes, con inventario.mover,
  capacidad y suscripción con escritura. La versión es obligatoria; PATCH exige
  al menos un dato y valida la combinación final con el esquema de alta después
  de mezclarla con los valores del servidor. No admite empresa, fechas ni autoría.
- Un bloqueo transaccional por empresa coordina altas y cambios de clave sobre
  filas distintas. Las mutaciones bloquean también la fila y comprueban la versión;
  updateMany repite ese filtro. Dos ediciones de la misma versión solo confirman una.
  Se conserva la unicidad histórica empresa/clave, incluyendo retiradas: no se
  reutilizan claves ni se cambia silenciosamente la decisión de c3a/b1.
- DELETE requiere reasignar o eliminar lógicamente los productos que usan la fila;
  no borra las referencias históricas ni los productos. Un impuesto retirado deja
  de aparecer en lista/detalle/bootstrap y se descarga como delete con versión.
  Globales, ajenos y retirados devuelven el mismo 404 ante una mutación autorizada.
- T4.1d debe seleccionar el impuesto vigente con FOR KEY SHARE antes de asignarlo
  a un producto y conservar ese bloqueo hasta confirmar. FOR UPDATE de la retirada
  coordina esa validación con su conteo; la FK por sí sola no conoce el borrado lógico.
- Los eventos actualizar/eliminar guardan solo actor, id y metadatos técnicos.
  Un fallo de auditoría revierte el cambio y la versión. La prueba local añade
  impuestos globales/propios, aplica edición y retirada y confirma que páginas
  antiguas o de la misma versión no reactivan la fila retirada.
- Verificación: veinte contratos nuevos y una prueba nueva de IndexedDB; 1068
  pruebas generales aprobadas. Las 33 pruebas HTTP de impuestos y las regresiones
  pertinentes de catálogos, categorías, lecturas, OpenAPI y contexto suman 100
  integraciones aprobadas. Cubren cuatro roles, dos empresas, cabeceras falsas,
  combinaciones de tasas, carreras de versiones/claves, productos en uso, retirada
  por sync, rollback de auditoría, capacidad, suscripción y revocación de sesión.
  Compilación de API, lint, tipos y detector completan la verificación de cierre.

## 2026-10-18 · Persistencia de impuestos versionados (T4.1c3b1)

- T4.1c3b se divide antes de implementar en b1 persistencia/lecturas y b2 detalle,
  edición/retirada HTTP. La duodécima migración añade metadatos a Impuesto sin
  modificar migraciones anteriores ni filas de dominio. Reutiliza actualizar_version
  y conserva la unicidad empresa/clave, incluso para retiradas, según la decisión de c3a.
  Las filas previas comienzan con versión 1, fechas de migración y autoría nula;
  no se reconstruye un historial que no existía.
- Las FK de autoría son compuestas y los índices nuevos comienzan por empresa.
  Un CHECK impide autores empresariales y retirada de globales. RLS mantiene
  lectura del sistema y de filas propias, incluidas las retiradas para sincronización;
  se retira DELETE de nucleo_app y la política de eliminación física. Los fixtures
  limpian solo sus filas sintéticas con migrator después de borrar sus productos.
- GET /impuestos excluye retiradas; POST registra autoría y conserva su contrato.
  El lector proyecta explícitamente los siete campos públicos para no exponer
  metadatos ni romper validadores locales existentes. El sobre usa la versión real
  y devuelve delete/datos null para retiradas; bootstrap solo incluye filas activas.
- Se conserva la descarga completa paginada por id de este catálogo pequeño,
  como en c1/c3a. La unicidad limita a cuatro impuestos propios por empresa además
  de los cuatro globales; repetir tombstones en pull es idempotente y no requiere
  invalidar cursores existentes ni cambiar IndexedDB. b2 añadirá el detalle versionado.
- La migración se aplicó y repitió sin cambios pendientes en nucleo_dev/nucleo_test.
  Las pruebas nuevas comprueban versión no falsificable, autoría, RLS, globales,
  privilegios, compatibilidad de datos y descarga de una retirada con versión real.
  Cierre: 352 integraciones completas, 41 pruebas de estructura, 1047 pruebas generales,
  Prisma validado, compilación, lint, tipos y detector en verde. Se amplió la comprobación
  de triggers para incluir impuesto; el resto de la lista de tablas no cambia.

## 2026-10-18 · Alta de impuestos propios (T4.1c3a)

- T4.1c3 se divide antes de implementar: a alta propia; b persistencia de versión y
  borrado lógico, edición/retirada y sus lecturas/contratos. Impuesto es hoy un catálogo
  mixto de siete campos, sin columnas de entidad; completar la mutación exige cambiar
  persistencia, contratos y lectores juntos. La parte a no marca el CRUD completo como
  terminado ni cambia las once migraciones anteriores. Las unidades siguen globales.
- POST /impuestos exige inventario.ver e inventario.mover, algún módulo vigente
  crm/ventas/inventario y modo de suscripción con escritura. El contrato estricto
  rechaza empresa, id, versión y autoría. La empresa procede de la sesión y la nueva
  fila siempre es propia; no se escribe sobre los impuestos del sistema.
- Se reutilizan las validaciones de IVA del esquema histórico sin alterar su salida.
  El alta aplica además las restricciones generales ya presentes en PostgreSQL:
  tasa entre cero y uno para claves no exentas y null para exento, también en IEPS.
  Los decimales se validan con decimal.js; nunca pasan por number. Nombre y código
  SAT se recortan; el código omitido se almacena como null. La respuesta conserva
  siete campos y la tasa con cuatro decimales. No se inventan claves nuevas.
- La unicidad vigente es empresa_id/clave. INSERT ON CONFLICT DO NOTHING RETURNING
  responde ESTADO_INVALIDO si la clave ya es propia, sin sobrescribir ni reutilizar
  el id global; dos altas simultáneas solo confirman una. El evento de auditoría usa
  el id insertado sin copiar nombre/tasa/cuerpo y comparte la transacción. Una falla
  al auditar revierte la nueva fila y no consume su clave.
- Los lectores de impuestos existentes incluyen las filas propias en bootstrap y
  pull; se verifican sin reimplementarlos. Edición y borrado siguen en c3b, donde
  debe mantenerse la protección de globales y completar tombstones/versiones.
  Sin dependencias, migraciones ni pantallas nuevas en c3a.
- Verificación: 50 pruebas nuevas del contrato y 18 HTTP/PostgreSQL de impuestos;
  76 integraciones pertinentes aprobadas con catálogos, categorías, sync y OpenAPI.
  Comprueban los cuatro roles, RLS con dos empresas y cabeceras falsas, alta duplicada
  concurrente, globales intactos, revocación, capacidad/suscripción y rollback de
  auditoría. Lint, tipos, detector, compilación de API y 1047 pruebas generales en verde.
- Referencia de concurrencia y retorno: [INSERT de PostgreSQL 18](https://www.postgresql.org/docs/18/sql-insert.html).

## 2026-10-18 · Jerarquía y CRUD de categorías (T4.1c2)

- Se reutilizan CategoriaProducto, su RLS, FK compuesta y trigger de versión;
  no se necesitan migraciones ni dependencias. GET/POST /categorias y
  GET/PATCH/DELETE /categorias/{id} tienen contratos públicos separados en OpenAPI.
  Las consultas usan inventario.ver; guardar exige además
  inventario.mover, disponible para dueño/caja. Se conserva algún módulo vigente
  crm/ventas/inventario y el modo de suscripción; no se exige cuota de productos.
- Todas las escrituras adquieren el mismo bloqueo advisory transaccional por
  empresa antes de consultar la jerarquía. Una CTE recorre los ancestros con UNION
  y parámetros, sin riesgo de recorrido infinito ante filas repetidas. Impide
  autorreferencia, ciclos profundos y ciclos producidos por cambios simultáneos.
  No acepta padres ajenos, inexistentes o eliminados; devuelve el mismo 404.
- PATCH exige versión y al menos un campo; padre_id nulo devuelve la categoría a
  la raíz. DELETE recibe versión y conserva la fila, autoría y relaciones históricas.
  No se borra una categoría con hijas o productos sin borrado lógico: responde
  ESTADO_INVALIDO para reasignarlos primero. No se imponen nombres únicos ni
  se reasignan ramas automáticamente. Dos ediciones de la misma versión solo
  confirman una; los rechazos no cambian el registro ni generan auditoría.
- Las acciones crear/actualizar/eliminar guardan auditoría con id real sin copiar
  nombre ni cuerpo. Crear registra desde el servicio porque el interceptor obtiene
  el id de la ruta y POST no lo tiene. Cambio y evento comparten la transacción.
  La limpieza del fixture usa migrator solo en sus empresas sintéticas de nucleo_test
  para borrar productos y categorías antes de las membresías; no amplía privilegios.
- T4.1d debe coordinar la validación/asignación de categoría de un producto con
  el bloqueo nucleo:categorias:<empresa_id> antes de leerla, para impedir asignaciones
  concurrentes a una categoría eliminada. T4.1f conserva la descarga de categorías;
  no se habilitan escrituras sin conexión ni pantallas en esta parte.
- Verificación: 28 casos nuevos de contratos, 24 HTTP/PostgreSQL de categorías
  y regresiones de catálogos, contexto y OpenAPI. Cubren los cuatro roles, fuga entre
  empresas, búsqueda sin acentos/por parecido, páginas, ciclos de ocho niveles,
  carreras de cambios/borrado/altas y rollback ante falla de auditoría.
  Lint, tipos, detector y 997 pruebas generales aprobados.
  Compilación de producción y 331 integraciones generales aprobadas. Una falla de
  la primera regresión no se reprodujo al repetirla sin compilaciones concurrentes;
  no se le atribuye una causa sin evidencia.
- Referencias: [CTE recursivas de PostgreSQL 18](https://www.postgresql.org/docs/18/queries-with.html)
  y [bloqueos transaccionales](https://www.postgresql.org/docs/18/functions-admin.html#FUNCTIONS-ADVISORY-LOCKS).

## 2026-10-18 · Consultas de unidades e impuestos (T4.1c1)

- T4.1c se divide antes de implementar: consultas comunes (c1), categorías (c2),
  administración de impuestos propios (c3) y almacenes (c4). Las unidades globales
  sembradas conservan su condición de solo consulta; no se abren escrituras sobre
  los catálogos del sistema. Las otras partes siguen pendientes.
- GET /unidades y /impuestos usan contratos Zod públicos, permiso inventario.ver,
  sesión y transacción vigentes. Los cuatro roles fijos tienen ese permiso. Se exige
  además algún módulo crm/ventas/inventario vigente, siguiendo la disponibilidad de
  catálogo de sync: las unidades e impuestos también sirven para productos y ventas
  desde Gratis/Inicio y no requieren activar existencias del módulo inventario.
- Impuestos combina globales y propios con RLS y filtro explícito por empresa de
  sesión, conservando ambas filas si comparten clave. El cuerpo o una cabecera no
  eligen empresa. Suscripción vencida conserva consulta y cancelada solo exportación,
  conforme a las guardias existentes. Las respuestas usan Cache-Control: no-store.
- Las consultas aceptan páginas de 1–50, cursor UUID por id ascendente y búsqueda
  literal sin acentos por nombre/clave (también abreviatura en unidades). pg_trgm
  añade parecido con umbral 0.3; no se cambia el umbral de conexión. El cursor mantiene
  el orden por id, incluso al buscar, para evitar empates de puntuación. Los símbolos
  % y _ son texto literal; las consultas están parametrizadas. No se agregan índices
  ni extensiones a estos catálogos pequeños (seis unidades y cuatro impuestos base).
- Los DTO de respuesta tienen nombres distintos para conservar contratos separados
  en OpenAPI. Se documentan ambos endpoints en README. Los lectores de unidades e
  impuestos de T3.2 ya existían y se reutilizan sin reimplementarlos.
- Verificación: diez pruebas nuevas de contrato y quince HTTP/PostgreSQL, que cubren
  cuatro roles, páginas sin duplicados, José/jose, errores de escritura, ámbito entre
  empresas, sesión revocada, permisos/capacidades retirados y los contratos OpenAPI.
  El fixture limpia únicamente impuestos/roles propios de sus empresas sintéticas.
  Cierre con lint, tipos, detector, compilación de producción, 969 pruebas generales
  y las 307 integraciones PostgreSQL/HTTP en verde.

## 2026-10-18 · Movimientos idempotentes y existencia transaccional (T4.1b)

- InventarioModule exporta InventarioService.registrarMovimiento y no incorpora
  endpoints. Reutiliza la transacción y la identidad de TenantContext; el llamador
  debe comprobar permiso/capacidad al integrarlo en ventas o movimientos manuales.
  El contrato compartido estricto rechaza empresa, actor y columnas del servidor.
- Un bloqueo transaccional por empresa serializa movimientos, primeras existencias,
  comprobación de negativos y reversas. Mantiene una sola transacción para documentos
  con varias partidas y permite que otras empresas trabajen por separado. Se prefiere
  esta coordinación sencilla para el tamaño del MVP; no usa bloqueos de sesión.
- Cantidades e importes se normalizan con Prisma.Decimal (decimal.js), sin conversiones
  a number. La existencia se calcula con precisión 40, valida NUMERIC(14,3) y se guarda
  junto al movimiento. Producto/almacén y configuración de negativos se bloquean para
  que una desactivación concurrente no cambie las condiciones antes de confirmar.
- Repetir la misma clave y contenido devuelve el movimiento original, aun si después
  cambió la existencia. Formatos decimales y zonas horarias equivalentes se consideran
  iguales. Reutilizar una clave con datos distintos responde ESTADO_INVALIDO. Un rechazo
  previo a escribir no consume la clave; una falla exterior revierte ambas tablas.
- La reversa exige el mismo producto/almacén y cantidad contraria exacta, una sola vez
  por original. Puede compensar productos o almacenes desactivados, para no impedir la
  cancelación histórica de una venta. Un reintento de la misma reversa sigue siendo
  idempotente. Revertir una reversa es otro movimiento del libro, sin editar el pasado.
- Alertas/listados de existencias y endpoints manuales siguen en T7.1; integración con
  emisión/cancelación de notas sigue en T5.3. No se activan escrituras offline de catálogo.
  Verificación: 29 casos nuevos del contrato y 16 integraciones reales de inventario,
  incluidos concurrencia, claves repetidas, aislamiento, reversas, overflow y rollback.
  También pasan 11 regresiones de TenantContext/OpenAPI, lint, tipos y detector.
- Referencias consultadas: [Decimal de Prisma](https://docs.prisma.io/docs/orm/prisma-client/special-fields-and-types),
  [bloqueos de PostgreSQL 18](https://www.postgresql.org/docs/18/explicit-locking.html) y
  [bloqueos transaccionales](https://www.postgresql.org/docs/18/functions-admin.html#FUNCTIONS-ADVISORY-LOCKS).

## 2026-10-18 · Persistencia de catálogo e inventario (T4.1a)

- T4.1 se divide antes de implementar: persistencia (a), servicio de inventario (b),
  catálogos auxiliares (c), productos (d), imágenes/almacenamiento (e) y descarga
  por sync (f). Cada parte tiene pruebas y commit propios; la ficha completa sigue
  abierta hasta terminar las seis. No se adelantan pantallas ni movimientos manuales.
- La undécima migración añade categoria_producto, producto, existencia y
  movimiento_inventario; reutiliza unidades, impuestos, almacenes, f_unaccent,
  habilitar_rls y el trigger de versión. Las diez migraciones anteriores se conservan.
  Todas las relaciones empresariales son compuestas, incluso padre, imagen y reversa.
- Las cuatro tablas nuevas usan llaves e índices que empiezan por empresa_id.
  Existencia identifica cada par almacén/producto dentro de la empresa y conserva
  un UUID común único por empresa para sync, igual que UsoEmpresa. La clave de
  idempotencia del libro también es única por empresa. SKU y código de barras se
  indexan sin imponer una unicidad que el modelo de negocio no exige.
- Un trigger permite impuestos globales o de la propia empresa, siguiendo la
  estrategia existente para roles mixtos. La FK simple a impuesto no basta porque
  su empresa puede ser nula. El libro solo concede INSERT/SELECT a nucleo_app;
  catálogo y existencia admiten borrado lógico y nunca DELETE desde la API.
- Los CHECK protegen importes no negativos, tipos, servicios sin inventario y signos
  de entradas/salidas. El servicio de T4.1b validará la correspondencia de reversas
  y actualizará existencia junto al movimiento, en una sola transacción. El CRUD de
  categorías de T4.1c debe impedir ciclos de varios niveles; la base ya impide
  autorreferencia y padres de otra empresa. La búsqueda aproximada queda en T4.1d;
  esta parte solo prepara el índice normalizado por empresa sin nuevas extensiones.
- Verificación: migración aplicada y repetida sin cambios en nucleo_dev/nucleo_test;
  39 pruebas reales de estructura, incluidas siete nuevas de catálogo, precisión,
  idempotencia, permisos y aislamiento. Todas las escrituras de esas pruebas se
  revierten. Prisma validado y generado con los cuatro modelos y sus relaciones.
  Lint, tipos, detector, 930 pruebas generales, compilación y las 276 integraciones
  PostgreSQL/HTTP están en verde.

## 2026-10-18 · Caos de sincronización verificado (T3.4)

- Se reutiliza el E2E real con --caos: el navegador envía la operación al API,
  espera su respuesta 200 (transacción confirmada) y pierde esa respuesta antes
  de entregarla a la app. El motor reenvía el mismo sobre, con op_id y contenido
  idénticos. Ambas pestañas terminan sincronizadas; SQL confirma un solo cliente,
  versión 1 y un comprobante. No se simulan los resultados del servidor.
- La suite de push real conserva la prueba de doble envío concurrente, que devuelve
  el mismo resultado con una sola escritura/cupo/auditoría. No se duplica esa prueba.
  Se añade un caso de dos familias de sesión independientes sobre el mismo cliente:
  una edición fechada en 2099 y otra en 2000 parten de la misma versión.
- El campo compartido conserva el primer valor confirmado por el servidor; un campo
  independiente de la segunda propuesta sí se combina. La versión final es 3 y su
  fecha oficial corresponde al servidor, sin depender del reloj de cada sesión.
  Repetir ambas operaciones mantiene sus resultados y los conteos exactos: un
  cliente, tres operaciones y tres auditorías. Ninguna propuesta cambia de op_id.
- Verificación: 930 pruebas generales, 24 integraciones de push en nucleo_test,
  E2E de pérdida de respuesta y regresión normal en seis vistas, además de lint,
  tipos y detector aprobados. La variante de caos queda en CI. Sin cambios de UI,
  dependencias ni migraciones. El cierre de fase 3 deja T4.1 como siguiente tarea.

## 2026-10-18 · Captura y reconexión verificadas con el API real (T3.3d3)

- Para verificar el motor antes de la UI completa de clientes de T4.4 se añade
  /dev/sync, un arnés con RepositorioClientes, DatosDispositivoService y SyncService
  reales. Exige sesión, permiso, capacidad y escritura; tres pruebas de guardia
  comprueban el acceso antes de cargarlo. La sustitución de rutas de producción
  lo excluye del producto; el E2E comprueba también su ausencia en los bundles.
- El E2E compila desarrollo en tmp, con CSP y NestJS/PostgreSQL reales sobre
  nucleo_test. En seis combinaciones de tamaño/tema abre dos pestañas, corta red,
  captura desde el formulario y verifica ambas lecturas locales. Antes de conectar
  no hay fila en servidor ni push. Al volver la red ambas copias se sincronizan.
- SQL con nucleo_app y contexto RLS confirma una fila con versión 1 y un comprobante
  de operación. Las dos pestañas emiten un solo push, con máximo de uno simultáneo;
  dos solicitudes manuales posteriores no crean duplicados. La prueba no simula
  resultados ni escribe directamente en IndexedDB. El fixture limpia solo las
  empresas/usuarios sintéticos de esta ejecución y sus temporales dentro del repo.
- Pasan 930 pruebas generales y el E2E real, registrado en CI; seis capturas del
  arnés revisadas. La revisión visual detectó y corrigió el salto del icono de la
  franja sin red en móvil. T3.3 queda completa. T3.4 conserva caída de respuesta
  durante push, doble envío explícito, reloj desfasado y edición entre dispositivos.
  Este cierre no sustituye formularios/listados de producto ni marca T4.4 terminada.

## 2026-10-18 · Revisión local y reintentos explícitos (T3.3d2)

- La bandeja lee errores en páginas de 50 por empresa, época y orden. Solo entrega
  resúmenes sin datos de la propuesta ni detalles arbitrarios del servidor. Así un
  cambio de derechos no expone datos personales capturados con permisos anteriores.
  Los límites se muestran con sus cifras; el contenido original sigue en outbox.
- Se ofrece reintentar únicamente errores transitorios de cliente y con acceso
  autenticado de escritura, permiso y capacidad vigentes. Dentro de la transacción
  se comprueba contexto, vigencia, estado/op_id y ausencia de comprobante de envío.
  Se conservan op_id, datos, orden, versiones y dependencias. La petición manual
  posterior reutiliza el programador, sus esperas y la exclusión existentes.
- Conflictos y rechazos no se reenvían ni descartan automáticamente. La corrección
  de propuestas se integrará en T4.4 con los formularios, sin cambiar el contenido
  asociado a un op_id ya enviado. No se adelanta ese editor ni se ocultan pendientes.
- Nueve pruebas cubren privacidad, paginación, aislamiento, revocación, observación,
  conservación y concurrencia. E2E con IndexedDB y API sintético comprueba motivos,
  reintento HTTP explícito y conservación ante 403 en seis vistas. T3.3d3 conserva
  el flujo de captura/reconexión con API/PostgreSQL reales.

## 2026-10-18 · Medición de envíos sin duplicar descargas (T3.3c3b2)

- El contador existente conserva formato, mes, persistencia y exclusión entre
  pestañas. Resource Timing continúa midiendo descargas. Un interceptor posterior
  a auth suma exclusivamente cuerpos UTF-8 de POST /sync/push al recibir Sent;
  por eso cada repetición HTTP tras renovar se contabiliza y una respuesta no se
  suma de nuevo. No se guardan URLs, contenido ni cabeceras.
- Es aproximado: excluye cabeceras de envío, TLS, otros envíos y tráfico oculto por
  navegador/worker. Un intento interrumpido puede contar completo. No se pide
  progreso de subida ni se cambia el transporte; fallas del contador no impiden
  sincronizar. El dispositivo conserva su contador al cerrar sesión.
- Ajustes cambia a «Datos registrados» y explica descargas y cambios enviados.
  Once pruebas nuevas cubren UTF-8, repetición de auth, errores, cancelación,
  alcance al origen configurado, compatibilidad del registro y cambio de mes.
  Pasan 906 pruebas generales y seis capturas revisadas con texto Grande en
  claro/oscuro. La captura/sync con API real y la bandeja siguen en T3.3d.

## 2026-10-18 · Activación de sincronización con sesión (T3.3c3b1)

- Se divide c3b antes de implementar en activación (b1) y medición/presentación
  del contador (b2). SyncService se inicia después de restaurar sesión en main;
  reutiliza motor/programador existentes, con código de datos diferido y precargado
  por la PWA. No se cambia el contrato HTTP ni la base local.
- La observación de outbox consulta claves y estados dentro del contexto vigente.
  La primera lectura habilita el ciclo inicial; después solo nuevas claves generan
  el disparador de cambio. Acuses y estados actualizan conteos sin ciclos infinitos.
  Se conserva la instancia del motor por ámbito y su secuencia de esperas.
- Ocultar, desconectar o retirar el ámbito pausa e invalida respuestas pendientes.
  Cambiar solo consumo o renovar JWT con el mismo ámbito no duplica ciclos. El
  acceso local sin JWT solo intenta renovar ante conexión, primer plano o acción
  manual: onLine verdadero sin servidor no debe crear un sondeo de autenticación.
- La web mantiene Web Locks obligatorio. La WebView nativa usa esa API si existe;
  de lo contrario serializa ciclos en memoria dentro de la misma WebView, como
  la coordinación nativa de sesión. No garantiza exclusión entre procesos nativos;
  T8.3 conserva la comprobación en dispositivo y su modelo de ejecución.
- Se solicita persistencia una vez sin esperar su resultado para descargar.
  Denegación y fallo no bloquean el motor. La regresión con API/PostgreSQL reales
  ahora espera el checkpoint y los catálogos en IndexedDB después de iniciar sesión.
  La captura de negocio sin conexión y la bandeja siguen en T3.3d. Sin cambios de UI.

## 2026-10-17 · Programación y exclusión de ciclos (T3.3c3a)

- T3.3c3 se divide antes de implementar en programación/coordinación (a) y enlace
  con eventos, motor, persistencia y contador (b). El programador aún no se activa
  en main; b debe reutilizarlo junto con MotorSync y los enlaces de sesión activos.
- ProgramadorSync no hace polling. Agrupa cambios durante dos segundos desde el
  último cambio, consume disparadores inmediatos y preserva solicitudes recibidas
  mientras hay red. Solo agenda otro ciclo si hay solicitud, continuación de
  veinte lotes o un reintento indicado por el motor.
- Las esperas de 2/5/15/60 segundos y de 429 se respetan ante otros disparadores,
  incluido el botón manual. Pausar y reanudar conserva ese mínimo. Se usa el reloj
  monotónico performance.now, para que ajustar fecha/hora no adelante ni prolongue
  las esperas. No se persisten marcas de este reloj entre aperturas.
- El adaptador Web Locks utiliza un nombre fijo sin ids y mantiene el bloqueo
  exclusivo durante todo el ciclo. No aplica un respaldo débil en navegador si
  falta Web Locks. b definirá el adaptador nativo coherente con la coordinación
  de sesión; en web la autenticación ya requiere Web Locks.
- Pausar cancela el timer y la espera de bloqueo, e invalida el control de vigencia
  de la red en vuelo. No espera su respuesta. Reanudar no abre un segundo ciclo
  hasta que termine el anterior; resultados tardíos no publican estado ni espera.
  Destruir impide toda reactivación. b debe invocar pausa al ocultar la app, perder
  red o cambiar contexto, además de consultar disponibilidad antes de ejecutar.
- Sesión, versión, permisos, almacén, ausencia de red y cancelación detienen los
  reintentos automáticos. La UI/evento de recuperación decide cuándo reanudar tras
  comprobar contexto; una petición manual permite un intento explícito. Fallas
  imprevistas de coordinación/ejecución se informan por categoría, sin conservar
  excepciones ni datos privados.
- Pruebas con tiempo controlado cubren agrupación, reloj, espera, 429, exclusión
  entre dos instancias, pausa/cancelación, red tardía, continuación y destrucción.
  El adaptador comprueba nombre/opciones/señal de Web Locks; T3.3d verificará las
  pestañas reales junto con el API. No cambian interfaz, dependencias ni migraciones.
  Cierre: lint, tipos, 877 pruebas generales (27 nuevas), detector y build aprobados.
  Inicial sin crecimiento respecto de c2b2: 610.55 KB, unos 165.6 KB de transferencia.

## 2026-10-17 · Arranque local y protección de pendientes (T3.3c2b2)

- Se registran los proveedores de apertura, restauración, limpieza y avisos en
  main. DatosDispositivoService comparte una instancia diferida de DatosSesion;
  no depende de SessionService ni de HTTP, evitando ciclos de inyección.
- El acceso local se identifica como consulta de datos guardados. Ajustes no
  inventa un nombre de negocio ni reconstruye datos de contacto. Al cancelar el
  cierre se conserva la pantalla también si no hay JWT en memoria.
- PendientesService consulta IndexedDB, incluidos errores/envíos guardados, antes
  de login/cierre y recarga de actualización. Agrupa clics y serializa avisos.
  Cerrar exige «Cerrar y descartar cambios»; recargar explica que conserva la cola.
  Si aparecen más pendientes mientras se confirma un descarte, no permite salir.
  Una falla de lectura impide salir con un mensaje seguro. T4 conectará formularios
  aún sin guardar; hoy ninguna pantalla captura datos de negocio.
- Hallazgo del E2E real de PWA: Angular devuelve 504 si el worker no puede alcanzar
  el servidor y navigator.onLine puede seguir en true. Se clasifica 504 como
  SIN_CONEXION, conservando el status, para permitir la lectura guardada. No se
  cambia la denegación ante 401/403/426/429 ni errores de coordinación. Esta es la
  precisión de transporte que faltaba a b1; el API sigue fuera de CacheStorage.
- La estructura precargada incluye datos locales y el modal de pendientes con
  sus dependencias. Los módulos de negocio conservan carga/caché diferidas: para
  abrirlos sin red deben haberse visitado bajo control del worker. El E2E verifica
  explícitamente esa navegación y desactiva la caché HTTP del navegador.
- El modal se importa al necesitarlo. Cargar AlertController en el arranque había
  elevado el inicial a 912.52 KB; la carga diferida lo deja en 610.55 KB y unos
  165.6 KB de transferencia estimada, sin cambiar presupuestos. La precarga
  completa de estructura ocupa 1,807,658 bytes (498,859 con gzip de referencia);
  es tráfico de instalación adicional al inicial y el contador lo refleja.
- Cierre: 850 pruebas generales (10 nuevas), lint, tipos, detector y build en
  verde. E2E de sesión local y actualización con cola real en seis vistas, 18
  capturas revisadas; regresiones de Ajustes, instalación/estructura, actualización
  y acceso contra API/PostgreSQL reales aprobadas. El motor y su E2E de cliente
  contra el API siguen en c3/d; esta prueba prepara un pendiente sintético válido.

## 2026-10-17 · Restauración de lectura sin credenciales (T3.3c2b1)

- T3.3c2b se divide antes de implementar en restauración de datos/sesión (b1) y
  avisos/proveedores/presentación (b2), para mantener cambios verificables. Los
  proveedores conservan su valor por omisión hasta b2; el motor se activa en c3.
- Problema: al reabrir sin red no existen JWT ni perfil en memoria. Alternativa:
  `sesion:lectura` en meta conserva solo ids, membresía, permisos, capacidades,
  modo y fecha de la última comprobación, ligados a época y huella de derechos.
  No guarda perfil completo, nombres, correo, teléfono, JWT ni refresh. No cambia
  el esquema de IndexedDB ni el almacenamiento seguro de credenciales.
- La copia sirve para consulta local durante un máximo técnico de 30 días desde
  la comprobación en línea, sin prolongarlo al leer. Un reloj anterior a esa fecha,
  datos malformados, contexto ausente/diferente o huella diferente impiden abrirla
  sin borrar pendientes. La limpieza de sesión elimina también esta copia.
- SessionService solo intenta recuperarla tras SIN_CONEXION al renovar, nunca
  durante login, ante rechazo HTTP ni ante una falla de coordinación. Estado local
  y acceso autenticado se distinguen: no se inventa perfil ni token, y las llamadas
  privadas siguen exigiendo renovación. Rechazar una renovación permite mostrar
  datos guardados, pero no convierte esa renovación en una credencial válida.
- AccesoService expone la lectura local por separado y el requisito de escritura
  la deniega. Las capturas sin conexión autorizadas de las fases siguientes se
  conectarán a la outbox; esta parte únicamente habilita restaurar consultas.
  Al reconectar se comprueban /me y suscripción antes de recuperar acceso pleno.
- La fecha/copia se guarda atómicamente con contexto y derechos. Se prueban
  reapertura real de IndexedDB, cola intacta, límites de vigencia, alteraciones,
  rollback y revocación mientras se restaura. La integración visual/arranque y los
  avisos continúan en b2; el E2E contra el servidor permanece en T3.3d.

## 2026-10-17 · Ciclo de vida del contexto local (T3.3c2a)

- T3.3c2 se divide antes de implementar en contexto/enlaces (c2a) y restauración
  sin red/protección de pendientes (c2b), por su alcance. La activación de proveedores
  y disparadores se mantiene pendiente; las pantallas aún no escriben negocio.
- DatosSesion serializa apertura y limpieza. Una huella de derechos sin datos de
  contacto decide cuándo retirar lecturas y conservar la cola. Un cambio solo de
  consumo mantiene el ámbito. Otra identidad no adopta la base sin cierre explícito.
- Limpiar invalida el ámbito en memoria antes de esperar a IndexedDB. La limpieza
  de seguridad puede retirar también un contexto corrupto; no recrea la base ni
  modifica migraciones. La apertura pendiente de una época anterior se rechaza.
- Problema: al volver a abrir no hay JWT en memoria, pero sí puede haber outbox.
  El login debe consultar la protección de cierre aun sin token, antes de limpiar
  o enviar credenciales. Se elimina esa condición sobre el token en SessionService.
- PREPARAR_DATOS_SESION se espera antes de publicar token/perfil; conserva errores
  seguros del almacén. No se persiste JWT ni perfil completo. Proveedores de apertura,
  avisos y restauración sin red siguen en c2b/c3, sin cambiar sus valores por omisión.
- Pruebas con Dexie real y enlace a SessionService comprueban derechos, consumo,
  revocación, contexto corrupto, rollback y protección de pendientes. Sin cambios
  de dependencias ni esquema. Cierre: lint, tipos, 816 pruebas generales (17 nuevas),
  detector y build aprobados. E2E de acceso con build/API/nucleo_test reales aprobado
  en claro/móvil y oscuro/escritorio. No hay cambios de pantalla ni capturas nuevas.
  Build inicial 604.88 KB; transferencia estimada 164.84 KB; sin alterar presupuestos.

## 2026-10-17 · Núcleo del motor y transporte (T3.3c1)

- T3.3c requiere varias áreas y se divide antes de implementar: motor/transporte
  (c1), contexto/sesión (c2) y disparadores/coordinación/contador (c3). El arranque
  queda pendiente hasta completar sus garantías de sesión; no se habilita CRUD.
- Un ciclo hace bootstrap si falta checkpoint, envía lotes causales y hace pull.
  Cede al pull tras 20 lotes y pide continuar si hace falta; así las capturas
  continuas no impiden recibir cambios. La misma instancia agrupa ciclos concurrentes.
- Comprueba vigencia/época después de la red antes de confirmar o escribir. Reanuda
  continuaciones, repite op_id ante cortes y rehace bootstrap ante cursor inválido
  una sola vez por descarga. No interpreta cualquier 409 como permiso para reiniciar.
- Se calculan esperas de 2/5/15/60 segundos para fallas transitorias y 60 para 429;
  el servicio de eventos de c3 las programará. Sesión/versión/permisos detienen el
  ciclo sin rechazos definitivos. Sin conexión del dispositivo no hay peticiones.
- TransporteHttpSync reutiliza ApiClient e interceptores; esquemas diferidos,
  mismo origen, contexto privado y manejo silencioso. La capa de datos vuelve a
  validar la entidad completa antes de confirmar. No hay nuevos tokens persistidos.
- Una continuación idéntica a su entrada se rechaza para evitar un ciclo infinito
  aunque el sobre JSON sea válido. Pruebas con Dexie y frontera de red controlada;
  transporte con HTTP de Angular. E2E real y activación siguen pendientes de c2/c3/d.
- No cambian dependencias, migraciones ni pantallas. Cierre: lint, tipos, 799 pruebas
  generales (23 nuevas), detector y build aprobados. El arranque sigue pendiente.

## 2026-10-17 · Confirmación causal de la cola (T3.3b)

- Se selecciona una operación por registro y hasta 50 por lote, en orden local.
  Se persiste un comprobante con ids y se conserva el cuerpo al reintentar o
  reabrir. No se requiere otra migración: son metadatos nuevos sin índices nuevos.
- La confirmación valida todo el lote antes de mutar. ok/duplicada retiran solo
  la operación confirmada y liberan su hija inmediata; solo ajustan base_version
  de hijas nunca enviadas. Los rechazos/conflictos conservan su propuesta y sus
  dependientes para revisión, con detalles de cupo cuando corresponda.
- Adaptadores por dominio reconstruyen la lectura sobre la última copia oficial
  con las ediciones posteriores todavía pendientes. Se actualizan saldos y versión
  sin perder esas ediciones; una respuesta vieja no reemplaza una copia más nueva.
  Cliente es el primer adaptador; no se simulan reglas de documentos futuros.
- Una falla transitoria pasa a revisión tras cuatro intentos; 401/426/429 no se
  convierten en rechazo definitivo ni consumen ese presupuesto. El motor controlará
  esperas y recuperación de sesión en T3.3c. No se activa sincronización en el arranque.
- Retirar lecturas por cambio de permisos cancela también el comprobante del envío
  en curso: de otro modo una respuesta tardía podría reintroducir datos retirados.
  La cola conserva los datos originales; revocar sesión conserva su limpieza total.
- Contrato y referencias de Dexie en docs/DATOS_LOCALES.md. No hay dependencias
  nuevas, migración SQL ni cambios de interfaz. Cierre: 776 pruebas generales,
  incluidas 21 nuevas de cola; lint, tipos, detector y build aprobados.

## 2026-10-17 · Descargas locales y copias oficiales (T3.3a)

- T3.3 se divide antes de implementar: aplicar descargas (a), confirmar cola (b),
  motor/sesión (c) y bandeja/E2E real (d). La tarea principal sigue EN CURSO hasta
  comprobar el cliente creado sin conexión contra el API real; no se anuncia aún
  sincronización activa en las pantallas.
- Un pull no debe sustituir una revisión local pendiente. Se añade `remotos` en
  Dexie v2 para guardar la última copia oficial o marca de borrado, sin historial.
  Las entidades siguen conteniendo la revisión visible. La migración v1 permanece
  intacta y conserva registros, cola, contexto y secuencia autoincremental.
- Cada página y su continuación/checkpoint se confirman juntos. Un comprobante
  persistido impide avanzar dos veces la misma página, reanuda después de reabrir
  y se valida dentro del contexto/época. La red queda fuera de la transacción.
- La proyección de caja de T3.2d se declara en shared como ClienteConsulta. Las
  lecturas locales la admiten y las escrituras exigen Cliente completo. Se evita
  inventar campos privados o ampliar silenciosamente el contrato del dominio.
- Ante un cambio de derechos se retiran lecturas y copias oficiales, conservando
  únicamente las operaciones pendientes para revisión. Revocar sesión sigue
  borrando todo, como ya se decidió. Un borrado remoto retira datos visibles y no
  se revierte con una copia de igual/menor versión; un desbloqueo autorizado
  posterior sí puede llegar con versión superior desde el servidor.
- Contrato y referencias de Dexie en docs/DATOS_LOCALES.md. No hay nuevas
  dependencias, migraciones SQL, cambios de interfaz ni activación en el arranque.
  Cierre: 755 pruebas generales (16 nuevas), lint, tipos, detector y build aprobados;
  42 integraciones HTTP reales de sync/OpenAPI repetidas tras compilar. La suite
  completa de 268 integraciones ya pasó al cerrar T3.2d en esta sesión.

## 2026-10-17 · Descarga paginada y contexto de lectura (T3.2d)

- Se conservan los contratos de T3.2a y el push de T3.2c2. Un registro de lectores
  incorpora unidades, impuestos y clientes; cada fase añadirá sus propios lectores
  y restricciones de historial. No se adelantan documentos ni endpoints de catálogo.
- Los catálogos existentes no tienen fecha/versión: se vuelven a entregar en cada
  intervalo como upserts de versión 1. T4.1 deberá agregar metadatos con una migración
  nueva antes de permitir editarlos; no se modifica su esquema histórico en silencio.
- Páginas de hasta 50, orden por lector y, en clientes, fecha/id. PostgreSQL conserva
  microsegundos en el cursor. El límite superior lo fija el servidor al iniciar;
  el checkpoint solo sale al terminar. El siguiente intervalo traslapa dos minutos.
  Se evita mantener una transacción abierta entre peticiones; las modificaciones
  posteriores se recuperan en el siguiente intervalo. El API limita transacciones
  a 15 segundos; escritores externos con transacciones largas requieren coordinación.
- Cursores HMAC con dominio separado de JWT, ligados a identidad y derechos actuales,
  sin datos de contacto. No dependen del refresh ni del uso de cupo. La proyección
  de caja conserva solo nombre, teléfono y saldo. Borrados/bloqueados/anonimizados
  producen delete sin datos personales. La suscripción cancelada no sincroniza.
- Problema de alcance: filtrar solo responsable_id deja en el dispositivo un cliente
  reasignado. Se liga el cursor de propios a una huella de marcas de reasignación,
  sin entregar identificadores ajenos ni guardar otro historial personal. Cambiar
  derechos o reasignar obliga a rehacer bootstrap y retirar las lecturas anteriores;
  T3.3 debe preservar aparte la outbox para revisar pendientes. No se confunde este
  cambio con una revocación de sesión, que sí borra toda la base local.
- Bootstrap limita clientes al máximo efectivo entre todas sus páginas. Pull
  conserva los cambios de registros existentes al bajar de plan; el límite de alta
  no borra datos. Esta distinción respeta el recorte de descarga inicial del prompt.
- Contrato, límites y referencias oficiales en docs/SINCRONIZACION.md. No hay cambios
  de dependencias, migraciones ni interfaz. Cierre: 739 pruebas generales, 268
  integraciones reales (17 nuevas), lint, tipos, detector y build aprobados.

## 2026-10-17 · Aplicación atómica del push (T3.2c2)

- Se conservan las acciones que ya produce la outbox: cliente.crear,
  cliente.actualizar y cliente.eliminar. El manejador valida datos con los esquemas
  compartidos; base_version va en el sobre, nunca dentro de datos.
- Se reutiliza el bloqueo transaccional de cupos por empresa para serializar
  idempotencia y altas. Primero se bloquea el usuario con FOR KEY SHARE, siguiendo
  el orden usuario/empresa de auth y administración, y después se revalidan sesión
  y membresía. No se abre otra transacción ni se cambia el contexto CLS/RLS.
- Un lote puede mezclar dominios. Por eso sus manejadores exigen los permisos,
  capacidades y alcance por operación, en lugar de imponer un permiso único en
  el controlador. Los nuevos manejadores deben hacer sus validaciones definitivas
  antes de escribir y compartir la transacción, los cupos y la auditoría.
- La respuesta final es inmutable por empresa/op_id. Se repite idéntica cuando
  la sesión conserva acceso; si perdió permisos, alcance o el cliente quedó
  bloqueado/anonimizado, se deniega la petición antes de exponer datos históricos.
  No se modifica la respuesta guardada ni se vuelve a ejecutar el cambio.
- Reutilizar una clave para otra acción, entidad o registro produce 409 global y
  revierte el lote. Los rechazos definitivos sí se guardan; fallas internas,
  401, 426 y 429 interrumpen sin convertir pendientes en rechazos permanentes.
- Verificación de cierre: 733 pruebas generales, 251 integraciones reales (23
  nuevas de push y una de OpenAPI), lint, tipos, build y detector en verde.

## 2026-10-17 · Preparación de conflictos por campo (T3.2c1)

- T3.2c se divide antes de implementar en c1 (preparación de almacenamiento/conteo)
  y c2 (push/manejador/integración). El protocolo y la regla de conflicto se conservan.
- La versión de una fila no permite conocer qué campo cambió desde base_version.
  Se agrega una columna interna versiones_campos con enteros por campo editable,
  mantenida por trigger; no guarda copias adicionales de datos personales ni se
  entrega en el DTO público. No se usa el reloj del dispositivo para decidir.
- Al insertar se estampan los campos con la versión oficial; al actualizar solo
  avanzan los modificados. Un registro anterior sin metadatos parte de su versión
  conocida, de forma conservadora. El trigger ignora metadatos enviados por el API.
- Cliente ya existe desde T3.2b: se activa su contador real tanto en límites como
  en la consulta de suscripción. Las pruebas dejan de simular clientes con archivos
  o con uso_empresa; productos conserva su proyección hasta T4.1.
- Verificación: migración aplicada y repetida en ambas bases, Prisma validado y
  generado, tipos/lint y 733 pruebas generales más 227 integraciones en verde.

## 2026-10-17 · Orden mínimo de persistencia para sync (T3.2b)

- Problema: T3.2 exige un primer manejador real de cliente y pruebas de conflicto
  y cupo, pero su tabla estaba asignada a T4.2. Simularla en otra tabla no demostraría
  esas garantías; dejar el manejador sin almacenamiento impediría terminar sync.
- Se adelanta únicamente la tabla cliente, con todas sus columnas del modelo,
  relaciones compuestas, RLS y versión. T4.2 reutilizará esta migración y completará
  contactos, direcciones, etiquetas, búsqueda y endpoints; sus entregables siguen
  pendientes. No se adelantan esas interfaces ni se reescriben migraciones.
- La misma migración nueva prepara operacion_sync como libro de resultados finales
  por empresa/op_id, con INSERT/SELECT para la API. Las partes c/d implementarán
  idempotencia, permisos y cursores; tener tablas no da por terminadas esas pruebas.
- Se conservan los campos y la nulabilidad del modelo. Cuando resultado_json está
  presente se comprueba su correspondencia y se rechazan campos nulos que harían
  pasar inadvertidamente un CHECK por la lógica SQL de tres valores. El servicio
  guardará únicamente resultados completos validados, en la misma transacción.
- Creador/editor/responsable usan llaves compuestas. Un trigger de invocador
  comprueba que el dispositivo global pertenezca a la persona de la membresía
  creadora; no añade SECURITY DEFINER ni permiso de ejecución directa a la API.
- Antes de aplicar se ejecutó todo el SQL con ROLLBACK en nucleo_test. La migración
  se aplicó a nucleo_dev/nucleo_test y se repitió sin recrear objetos. Hay 35 tablas
  y nueve migraciones. Se conservan intactas las ocho migraciones anteriores.
- Las 31 pruebas directas de PostgreSQL incluyen seis nuevas: RLS, ausencia de
  contexto, FK compuestas, versión, centavos, dominio, unicidad, inmutabilidad y
  vínculo de dispositivos. Prisma también comprueba escritura/lectura y rollback.
- Los fixtures limpian sus propios datos sintéticos como antes; solo migrator
  elimina filas del libro. No se otorgan permisos de borrado a la API para probar.
- Cierre: 733 pruebas generales y 225 integraciones contra PostgreSQL reales
  aprobadas, más lint, tipos, detector, validación/generación de Prisma y build.
  Se repitió la prueba directa de 31 casos tras verificar el privilegio de la
  función. T3.2 sigue EN CURSO: faltan push/manejador (c) y bootstrap/pull/cierre (d).

## 2026-10-17 · Contratos y versión del protocolo (T3.2a)

- T3.2 se divide antes de implementar: contratos/versión (a), persistencia (b),
  push/manejador (c) y bootstrap/pull/integración (d). Los endpoints no se anuncian
  disponibles por preparar sus esquemas. No se modifica la capa local de T3.1.
- Los resultados de push separan errores definitivos de interrupciones de sesión,
  versión, límite de peticiones o fallas internas. El resultado persistido debe
  repetirse idéntico por op_id; las partes siguientes probarán esa garantía en BD.
- Se completa el contrato de pull existente con un checkpoint final separado de
  la continuación de páginas. Ambos son mutuamente excluyentes. Sin este campo,
  un resultado vacío no permitiría conservar un nuevo punto de consulta y se
  podría avanzar antes de aplicar todas las páginas. No había consumidores de
  ese esquema fuera de shared; ahora vive con los demás contratos en sync.ts.
- Bootstrap añade derechos vigentes y entidades descargables. Los datos de cada
  entidad seguirán validándose por manejador y filtrándose por permisos/alcance;
  el esquema JSON del sobre no sustituye esos controles.
- MIN_APP_VERSION se valida al arrancar y compara tres enteros estables. La
  guardia privada corre antes de abrir transacción; devuelve 426 seguro y conserva
  accesibles salud y acceso público. Sin cabecera se considera 0.0.0, retirado al
  subir el mínimo. No se añade una dependencia ni se codifican planes.
- Contrato y comandos en docs/SINCRONIZACION.md. No se alteran migraciones
  aplicadas ni se crean aún cliente u operacion_sync en esta parte.
- Cierre: 733 pruebas (246 shared, 266 API, 199 Angular y 22 herramientas), tipos,
  lint, detector y build aprobados. El rechazo 426 se comprueba también mediante
  HTTP real con el filtro de Problem Details y sin reflejar cabeceras privadas.
  La plantilla de Compose transmite el mínimo configurable; no se ejecuta Docker.

## 2026-10-17 · Repositorios reactivos y cola atómica (T3.1b)

- Se completa T3.1 con lectura genérica de las 25 entidades y el primer adaptador
  estricto de escritura para clientes. Los comandos de cada dominio se añaden en
  sus fases; no se habilita un CRUD genérico de tablas que deben ser de consulta.
- liveQuery alimenta signals con carga/error y limpieza por DestroyRef. La lectura
  incluye meta en su transacción, se pagina a 50 y excluye borrados. Al invalidarse
  el contexto se retiran los datos visibles y se muestra un mensaje seguro.
- Crear/editar/borrar guardan registro y operación en una misma transacción.
  La revisión local detecta ediciones concurrentes entre conexiones; el borrado
  lógico impide resurrecciones. Se valida con los esquemas compartidos y se
  conservan importes como texto, sin incrementar la versión oficial localmente.
- Las operaciones sucesivas conservan su entrada original y enlazan la anterior.
  T3.3 resolverá esa dependencia y base_version al confirmar, antes de enviar la
  siguiente. Reintentar conserva op_id. Ver docs/DATOS_LOCALES.md para el contrato.
- No se activa aún la base en el arranque: T3.3 conectará cierre/revocación,
  persistencia y avisos de pendientes antes de que T4 habilite capturas de negocio.
  No hay cambios SQL, de interfaz ni de recursos iniciales en esta tarea.
- Pruebas reales de Dexie con fake-indexeddb: rollback ante op_id duplicado,
  concurrencia, reloj atrasado, contexto inválido, página/cursor y migración con
  pendientes. Para liveQuery se configuraron también las dependencias globales
  de Dexie del entorno; no se simula su emisión. Referencias oficiales en
  docs/DATOS_LOCALES.md.
- Cierre: 694 pruebas (221 shared, 252 API, 199 Angular y 22 herramientas), tipos,
  lint, detector, compilación e instalación congelada sin red aprobados. Las 22
  pruebas locales son nuevas. Build inicial 604.59 KB, transferencia estimada
  164.77 KB; se mantienen los presupuestos. No se repiten capturas/E2E de interfaz
  porque esta capa todavía no se conecta al arranque ni cambia pantallas.

## 2026-10-17 · Esquema local y contexto (T3.1a)

- T3.1 se divide antes de implementar: esquema/contexto (a) y repositorios con
  signals y cola atómica (b). No se adelantan SQL ni endpoints de T3.2/T4.
- Dexie 4.4.6 y fake-indexeddb 6.2.6 son las versiones estables consultadas en el
  registro, fijadas exactamente y compatibles con Node 22.20. La base v1 contiene
  las 25 entidades del contrato de sync más outbox/meta, sin tablas de secretos.
- Se usa una sola base local y una identidad comprobada con época por sesión.
  Cambiar cuenta/empresa/membresía sin limpiar se rechaza; limpiar invalida también
  referencias antiguas a la misma identidad. Cada transacción incluirá meta.
- Las versiones oficiales y las revisiones locales son independientes. La outbox
  tiene orden autoincremental para conservar causalidad aunque cambie el reloj.
  Datos globales quedan dentro del ámbito descargado, sin modificar su contrato.
- No se inventa una versión histórica de producción: v1 migra desde vacío y se
  prueba una futura v2 aislada. Las migraciones posteriores deben conservar cola
  y metadatos; nunca reiniciar la base. Ver docs/DATOS_LOCALES.md y sus fuentes.
- La activación con sesión/revocación corresponde a T3.3, antes de habilitar
  escrituras de negocio. No hay cambio visible ni nuevos recursos iniciales.

## 2026-10-17 · Patrón adaptable de lista y tabla (T2.9b)

- Se reutilizan la lista y la tabla de /dev/estilos, con las clases globales de
  datos-adaptables.css. Ambas reciben la misma colección y señales de orden; cambiar
  de ancho no solicita datos ni reinicia el orden. El punto de cambio sigue en 992 px.
- Tabla semántica con aria-sort, cabecera fija, filas mínimas de 44 px, importes a
  la derecha y sin cebra. El orden se opera con botones y LiveAnnouncer. El helper
  compararImportes usa el decimal.js existente de shared; no se agrega dependencia.
  Ocho casos cubren centavos, equivalencias, negativos y rechazo de entradas inválidas.
- El E2E compila desarrollo con AOT en un temporal nuevo validado dentro de tmp/pwa,
  sin borrar el destino al compilar ni modificar www. Lo sirve con CSP y un API de
  presentación, verifica 16 combinaciones y ejecuta la regresión de seis vistas de
  componentes. Elimina solo su temporal después de cerrar navegador y servidores.
  Las comprobaciones esperan los cambios de la vista, sin esperas de tiempo fijas.
- Se revisan ocho capturas del patrón y 24 de composición. docs/ESCRITORIO.md deja
  instrucciones para los módulos posteriores, con estado compartido, lista virtual
  para volumen y permisos del API. No se adelantan pantallas ni datos de esos módulos.
- Pasan 672 pruebas de herramientas/paquetes: 221 shared, 252 API, 177 Angular y 22
  herramientas. CI incorpora los E2E de escritorio y datos; su ejecución remota
  sigue pendiente de publicación por el usuario.

## 2026-10-17 · Composición de escritorio (T2.9a)

- T2.9 se divide antes de implementar: a (pantallas actuales y cambios de ancho),
  b (patrón de datos, galería y cierre). Se conserva el menú lateral de T2.4 y el
  punto de cambio de 992 px, la misma app y las mismas rutas, permisos y sesión.
- Acceso separa encabezado y contenido en dos columnas desde 992 px; el registro
  agrupa los campos de dos en dos y sus aceptaciones/acción ocupan todo el formulario.
  Ajustes distribuye secciones en dos columnas y los datos del perfil en una rejilla.
  Más muestra navegación y ayuda de instalación lado a lado cuando está disponible.
  Son cambios de CSS: reducir el ancho no recrea formularios ni cambia su contexto.
- Los enlaces de IonItem reciben el anillo mediante su part native. Radios y
  controles de ahorro usan el anillo hacia dentro para evitar el recorte de sus filas.
  No se agregan dependencias de componentes, colores, decoraciones ni módulos de negocio.
- El E2E cubre cuatro tamaños por ambos temas y escalas: comprueba campos capturados,
  disposición de registro/Ajustes, menú, teclado y navegación, sin recrear sesión al
  cambiar de ancho. Las capturas usan datos sintéticos y el worker se comprueba aparte.

## 2026-10-17 · Pantalla completa de Ajustes (T2.8c)

- El perfil se consulta desde /me ya validado en AccesoService: nombre, correo,
  negocio y rol. No se inventa un endpoint de edición. Se reutilizan TemaService
  y CerrarSesionComponent, conservando sus contratos de pendientes/revocación.
- Aviso y términos se abren en subrutas de Ajustes; se obtienen bajo demanda de
  /auth/documentos y muestran versión, borrador y contenido como texto. No usan
  innerHTML ni guardan documentos en la caché del worker. Permiten reintentar.
  La revisión jurídica y la activación de producción siguen en T8.4.
- Se muestran preferencias del dispositivo y descargas parciales del mes con su
  alcance explícito. Las fotos/archivos futuros deben usar la política de ahorro
  de a; todavía no existen esos módulos ni se adelantan en esta tarea.
- El E2E usa build con CSP y API HTTP sintético: perfil, teclado, persistencia,
  otra pestaña, tráfico medible real, privacidad con falla/reintento y logout en
  seis vistas. Se revisan 18 capturas; CI ejecutará la misma comprobación.
- Pasan 664 pruebas (177 Angular, 252 API, 213 shared y 22 herramientas), lint,
  tipos, build, PWA sin red/actualización y regresión de acceso con API/PostgreSQL
  reales. El build inicial es 603.37 KB, transferencia estimada 164.57 KB;
  recursos diferidos y fuente agregan tráfico. No se afirma ejecución de CI remota.

## 2026-10-17 · Contador local de descargas (T2.8b)

- El contador guarda exclusivamente mes y bytes, por dispositivo y mes calendario
  local. No almacena URLs, identidad, cuerpos ni credenciales. Observa recursos del
  mismo origen y del API configurado mediante PerformanceObserver, sin peticiones
  adicionales ni temporizadores; incluye la navegación cuando termina de cargar.
- Se suman transferSize positivos. Cero no se interpreta como tráfico: puede ser
  caché o información no expuesta. Es una medición parcial de descargas, no incluye
  envíos, descargas del worker en segundo plano ni tráfico que el navegador oculta.
  El API nativo puede requerir medición de su adaptador en T3; no se inventan bytes.
  Referencia: [Resource Timing](https://developer.mozilla.org/en-US/docs/Web/API/PerformanceResourceTiming/transferSize).
- Web Locks serializa la suma entre pestañas compatibles. Sin esa API se mantiene
  una cola por pestaña y el conteo es aproximado. Las pestañas reciben los cambios de
  almacenamiento; borrar el registro reinicia el contador. Una falla de persistencia
  conserva lo contado en memoria y produce un aviso visible para Ajustes en T2.8c.
- Diez casos nuevos cubren restauración, registros inválidos, suma, cambio de mes,
  fallas de almacenamiento, sincronización, recursos ajenos/caché y limpieza de listeners.
  Pasan 177 pruebas Angular; la presentación y la prueba con navegador se cierran en c.

## 2026-10-17 · Preferencias del dispositivo (T2.8a)

- T2.8 se divide antes de implementar: a (preferencias/escala), b (contador mensual)
  y c (pantalla y verificación completa). No se rehacen el tema ni el cierre de sesión.
- Texto Normal/Grande y ahorro se guardan por dispositivo, sin identidad ni secretos.
  Grande aumenta la raíz de 16 a 18.4 px (15 %); los tokens en rem conservan la escala.
  El script inicial aplica el tamaño antes de Angular y su hash exacto sigue en la CSP.
  Se sincronizan pestañas y se avisa si el cambio solo puede conservarse en memoria.
- Con ahorro activado, la política para descargas automáticas permite Wi-Fi o cable;
  con conexión móvil o desconocida espera. No se infiere Wi-Fi a partir de velocidad.
  Las fotos/archivos de T4/T6 deben consultar permiteDescargaAutomatica. La estructura
  necesaria de la app y los datos de sincronización conservan sus reglas existentes.
- NetworkInformation.type tiene disponibilidad limitada: se trata su ausencia como
  desconocida, según la [documentación del navegador](https://developer.mozilla.org/en-US/docs/Web/API/NetworkInformation/type).
  No se agrega un plugin nativo por adelantado.

## 2026-10-17 · Verificación completa de la PWA (T2.7c)

- La app comprueba versiones al volver a primer plano y al recuperar conexión,
  únicamente mientras está visible y sin consultas concurrentes ni sondeo periódico.
  Una falla de red conserva la versión abierta. Los listeners se retiran al destruir.
- La prueba sirve dos versiones desde el mismo origen; usa una copia en tmp/pwa y
  el Generator público de Angular para producir B. Primero navega bajo control de A,
  evitando cambiar sus archivos mientras todavía se instala. VERSION_READY procede
  del worker real. Un marcador inerte en HTML distingue la versión tras recargar.
- Se verifican seis vistas con ambos temas: conservar A hasta confirmar, posponer
  y abrir B con Recargar. Las acciones se colocan debajo del texto mediante layout
  stacked de Ionic, para mantener legible el mensaje a 375 px. Capturas revisadas
  en docs/capturas/T2.7c/REVISION.md.
- Pasan instalación real según CDP, apertura sin red y exclusión del API de la caché;
  la ayuda Android/iPhone se comprueba aparte con eventos simulados. Se conserva la
  alternativa a Lighthouse documentada en T2.7a. Las tres comprobaciones se incorporan
  a CI; no se afirma ejecución remota ni instalación física en dispositivos.
- Lint, tipos, 641 pruebas de paquetes/herramientas, build, detector y E2E de acceso
  con API/PostgreSQL reales pasan. El build inicial mide 598.15 KB, con transferencia
  estimada de 163.28 KB; los recursos diferidos y la fuente agregan solicitudes.
  Medir el tráfico completo y Lighthouse de rendimiento sigue en T9.2.
- PERMITIR_RECARGA_PWA debe conectarse a pendientes/formularios de T3/T4, junto con
  los contratos de cierre/limpieza de sesión existentes. No se adelanta caché de datos
  de negocio. La actualización sigue la recomendación de
  [Angular](https://angular.dev/ecosystem/service-workers/communications) de recargar
  tras confirmar, sin activateUpdate.

## 2026-10-17 · Instalación y aviso de versión (T2.7b)

- Se captura beforeinstallprompt desde el arranque para que Más pueda usar el evento
  aunque se abra después. Solo se solicita instalación al tocar el botón; el evento
  se consume una vez. Se admite la decisión tanto en prompt como en userChoice.
- Acceso y Más muestran una sección de instalación con acción secundaria; iPhone
  recibe tres pasos para Safari. Se oculta en modo standalone, tras appinstalled y
  en nativo. Los listeners se retiran al destruir el servicio.
- VERSION_READY presenta el aviso; VERSION_DETECTED y una descarga fallida no lo
  presentan. Un estado irrecuperable usa texto propio sin copiar razones técnicas.
  Se recarga solo al tocar Recargar, sin activateUpdate ni actualización automática.
- PERMITIR_RECARGA_PWA queda como contrato para pendientes/formularios de T3/T4.
  El aviso pide guardar antes de recargar; una negativa o una falla impide la recarga.
  Posponer mientras se espera esa comprobación cancela la intención de recargar.
  Los avisos de errores conservan prioridad y un cierre anterior no quita uno nuevo.
- Doce capturas revisadas en docs/capturas/T2.7b/REVISION.md. T2.7c comprobará
  cambio de versión real y el aviso en los tres tamaños, antes de cerrar la tarea.
- Referencias: [instalación web](https://developer.mozilla.org/en-US/docs/Web/API/BeforeInstallPromptEvent),
  [Safari en iPhone](https://support.apple.com/guide/iphone/bookmark-a-website-iph42ab2f3a7/ios),
  [actualización Angular](https://angular.dev/ecosystem/service-workers/communications).

## 2026-10-17 · Estructura y caché de la PWA (T2.7a)

- T2.7 se divide antes de implementar: a (estructura/caché/preview), b (instalación
  y actualización) y c (verificaciones finales). Se conserva Angular 21 y se fija
  @angular/service-worker 21.2.25, con el mismo peer de core. Sharp 0.35.5 genera
  los iconos; ambos paquetes se comprobaron compatibles con Node 22.20.
- Manifest con identidad estable, start_url /?source=pwa y display standalone.
  Los iconos de 192/512, maskable de 512 y Apple de 180 proceden del monograma y
  colores de tokens.css; los colores escritos en assets son resultados generados.
  La prueba calcula que la marca maskable queda dentro del círculo seguro del 80 %.
- El service worker se habilita únicamente en producción web. No tiene dataGroups
  ni patrones de API, y excluye /api de las navegaciones de la app. La estructura
  de acceso se precarga; los módulos de negocio conservan installMode/updateMode lazy.
- El build usa estadísticas de esbuild para recorrer solo dependencias estáticas de
  main, rutas de acceso y login. Después ejecuta el Generator público de Angular,
  manteniendo ngsw-config.json como base. Las estadísticas se eliminan del build;
  no se editan hashes internos a mano ni se precargan todas las rutas de negocio.
  Se excluyen los scripts del propio worker de los recursos de la aplicación.
- preview:pwa usa el build, CSP de Caddy y proxy local al puerto 3000. El puerto
  predeterminado 8100 conserva APP_ORIGIN de desarrollo. Solo escucha en loopback.
- La condición de Lighthouse de la ficha ya no es viable: la categoría PWA fue
  retirada en Lighthouse 12. Se usa Page.getInstallabilityErrors de Chromium,
  con perfil temporal propio fuera del modo privado, y Playwright para cortar red.
  No se presenta esto como una auditoría Lighthouse ni como una instalación en iPhone.
- Referencias: [Angular, registro](https://angular.dev/ecosystem/service-workers/getting-started),
  [configuración](https://angular.dev/ecosystem/service-workers/config),
  [retiro de la categoría PWA](https://github.com/GoogleChrome/lighthouse/releases/tag/v12.0.0),
  [CDP Page](https://chromedevtools.github.io/devtools-protocol/tot/Page/).

## 2026-10-17 · Cierre del acceso con E2E real (T2.6d)

- Se prueba el build de producción detrás de un servidor local efímero con la CSP
  de Caddy y proxy al API real. La configuración del API usa NODE_ENV=test y la
  conexión de nucleo_app a nucleo_test; no se modifica el bloqueo legal de producción.
- Se reutiliza el fixture de autenticación, incluida la captura del correo en memoria
  y la limpieza limitada a identificadores sintéticos creados por la ejecución.
  Las peticiones del navegador llegan al API sin simulación de endpoints.
- El ciclo pasa en móvil claro y escritorio oscuro: alta, rechazo sin verificar,
  verificación, login, renovación de cookie HttpOnly, recuperación y logout sin
  sesiones activas residuales. Los selectores excluyen formularios ocultos que Ionic
  conserva al navegar; se comprueba la interacción real entre las pantallas.
- Tras solicitar correo se permite volver al formulario para corregirlo o pedir otro,
  conservando el mensaje uniforme y la indicación de esperar un minuto. No se reenvía
  al tocar esa acción. Se revisaron seis capturas en docs/capturas/T2.6d/REVISION.md.
- CI prepara Chromium y ejecuta el mismo E2E después de compilar. La comprobación
  local está aprobada; la ejecución remota queda pendiente de publicar por el usuario.

## 2026-10-17 · Confirmación de enlaces de acceso (T2.6c)

- Las rutas verificar y restablecer respetan los enlaces con fragmento emitidos por
  el API. Capturan un único token validado y retiran el fragmento con replaceState.
  No se admite token por consulta ni se consume al abrir: hace falta pulsar el botón.
- El token permanece en memoria hasta consumirlo o salir. Un enlace inválido, vencido
  o utilizado ofrece solicitar otro. La solicitud de correo conserva el mensaje
  uniforme del servidor y no permite deducir si existe una cuenta.
- Después de restablecer se limpia la sesión mediante revocar con el contexto/token
  anteriores. Una falla de limpieza no oculta el cambio ya confirmado ni permite
  consumir el enlace otra vez. Las pruebas cubren cambios de enlace durante una petición.
- 24 capturas revisadas en docs/capturas/T2.6c/REVISION.md. La verificación con HTTP
  simulado no sustituye el ciclo real de T2.6d.

## 2026-10-17 · Documentos y carga diferida del registro (T2.6b)

- El registro obtiene las versiones de /auth/documentos y envía dos aceptaciones
  explícitas. Un conflicto de versión descarta ambas y obliga a recargar documentos.
  Los términos incluyen el encargo y el aviso incluye sus dos textos; se presentan
  como texto plano en un modal accesible, conservando el carácter de borrador.
- El registro de producción sigue bloqueado como se decidió en T1.5c; T8.4 debe
  preparar correo real y documentos revisados. No se modifica el contrato del API.
- Al añadir formularios el build avisó 808.64 KB iniciales. Se usan las subrutas
  públicas de Ionic 9.0.8 (comprobadas en su package.json) para el proveedor y los
  componentes del arranque: 583.84 KB iniciales, sin modificar presupuestos.
  Las descargas diferidas siguen contando para la medición completa de T9.2.
- 18 capturas revisadas en docs/capturas/T2.6b/REVISION.md. Se reinició el servidor
  tras reconstruir shared y estabilizar la optimización de dependencias de Vite.

## 2026-10-17 · División de pantallas de acceso (T2.6)

- Se divide antes de implementar en a (login y cierre), b (registro y documentos),
  c (verificación y recuperación) y d (E2E real). Cada parte se prueba y se cierra
  con un commit; T2.6 solo será HECHA con el ciclo completo en nucleo_test.
- Las pantallas usan SessionService y los esquemas compartidos. No se duplican
  transporte, rotación ni persistencia de tokens. El cierre de Ajustes conserva
  el contrato de pendientes de T3 y avisa si falla la revocación remota.
- La revisión visual de a está en docs/capturas/T2.6a/REVISION.md; su HTTP simulado
  comprueba presentación e interacción, sin presentarse como E2E del servidor.

## 2026-10-17 · Arranque, avisos y cierre del cliente HTTP (T2.5c2b2)

- Se activa la cadena de interceptores (errores, versión y sesión) y se espera la
  restauración antes de la navegación inicial. Un 401 sin cookie permite abrir acceso
  sin aviso de error; los demás fallos se muestran sin bloquear las rutas públicas.
- AvisosService conserva solo texto público, agrupa errores concurrentes iguales y
  usa un identificador por aviso para que un cierre antiguo no descarte el nuevo.
  IonToast permanece hasta cerrar, con región viva polite y área de al menos 44 px.
  El contexto silencioso permite que formularios presenten sus propios errores.
- Se corrigió en la revisión visual el color interno del botón con rol cancel de
  Ionic mediante ::part(button), usando el primario y foco de 2 px, sin !important.
  Las doce capturas están revisadas en docs/capturas/T2.5/REVISION.md. No cambia la
  galería aprobada. /dev/http es una vista técnica excluida del build de producción.
- Los errores de red no requieren descargar validadores; si falta el módulo diferido
  al normalizar un error HTTP se usa un mensaje seguro por estado, sin perder el aviso.
- pnpm e2e:sesion comprueba el cliente Angular en navegador con HTTP simulado: cookie
  web sin refresh en cuerpo, dos pestañas con una rotación compartida, un 401 que se
  recupera, permisos antes de entrar a Clientes y rutas privadas sin sesión. También
  comprueba ausencia de tokens en almacenamiento web, avisos, foco y cierre por teclado.
  El E2E contra API y PostgreSQL reales se realiza en T2.6; nativo en T8.3.
- La prueba de navegación ahora simula explícitamente la ausencia de sesión, para que
  la disponibilidad del API local no introduzca un aviso de red sobre sus controles.
  Las pruebas de tema verifican además que /dev/http y su texto no están en producción.
- Validación: 601 pruebas (252 API, 213 shared, 19 scripts y 117 app), lint, tipos,
  detector, compilación, sesión, navegación, galería y producción con CSP aprobados.
  Selector de tema con recarga/teclado y almacenamiento bloqueado aprobado también
  en desarrollo. Instalación congelada y sin red comprobada con las dependencias nuevas.
  PostgreSQL continúa escuchando en 5432; no se modificaron datos ni migraciones.
- Build estático inicial: 679.06 KB; transferencia estimada de 171.75 KB. Los validadores
  compartidos cargados al comprobar sesión agregan unos 142.82 KB y la fuente 26.83 KB.
  Se conservan los presupuestos. La medición de Lighthouse y red real sigue en T9.2.
- Uso para T2.6: SessionService.iniciar recibe el login validado; cerrar admite todas
  las sesiones. Las llamadas públicas de ApiClient usan publica: true; silenciosa: true
  reserva el aviso a la pantalla. T3 conectará LIMPIAR_DATOS_SESION y
  PERMITIR_CIERRE_SESION con Dexie/outbox antes de habilitar cambio de empresa.
- T2.5 queda HECHA con todas sus partes. Referencia oficial del componente:
  [IonToast](https://ionicframework.com/docs/api/toast).

## 2026-10-17 · Integración de sesión y renovación HTTP (T2.5c2b1)

- La integración final se divide antes de implementar: b1 conecta los servicios e
  interceptores con pruebas; b2 los activa en el arranque y completa avisos/capturas.
  main.ts conserva los proveedores anteriores hasta cerrar b2.
- SessionService usa el coordinador en cada operación. Reutiliza la instantánea vigente
  antes de rotar y valida perfil/suscripción por contexto. Los cierres y revocaciones
  se publican; un cambio remoto retira permisos mientras comprueba los nuevos derechos.
  Un cierre no permite que una instantánea anterior vuelva a renovar la sesión.
- sessionInterceptor espera restauración, adjunta JWT solo al API y renueva/repite una
  vez ante 401. Conserva cuerpo, versión y clave de idempotencia. Omite rutas de auth,
  aceptación pública de invitaciones y contexto público. 403/409/426 no se repiten.
- El contexto cambia al iniciar/cerrar o confirmar otra cuenta, membresía o empresa.
  Una petición iniciada antes no se repite bajo la identidad nueva. Un segundo 401
  descarta el mismo contexto y va a acceso; no revoca un token vigente de otra rotación.
- Las llamadas HTTP tienen timeout de 15 segundos (opción comprobada en las declaraciones
  oficiales de Angular 21 instalado). El vencimiento del JWT se mide antes de consultar
  derechos; el tiempo de esas consultas no prolonga su vida. No se decodifica como autoridad.
- Se impide sustituir una sesión con pendientes sin confirmar, usando el contrato de T3.
  Se borra también el refresh nativo al confirmar revocación, sin llamar de nuevo al servidor.
- Verificación: 112 pruebas Angular, incluidas dos sesiones con un solo coordinador,
  cambio comprobado de empresa, cuerpo/clave conservados, omisión de rutas públicas,
  errores 401/403/409/426 y ausencia de repetición tras cambiar de contexto.

## 2026-10-17 · Coordinación de sesión entre pestañas (T2.5c2a)

- T2.5c2 se divide en a (coordinador probado) y b (integración HTTP, arranque y avisos).
  El coordinador todavía no habilita sesión en producción: c2b debe conectarlo.
- Web Locks mantiene un bloqueo exclusivo del mismo origen durante toda operación
  de sesión. Dentro se consulta BroadcastChannel durante 60 ms para recuperar el JWT
  de otro contexto antes de decidir renovar. Una pestaña suspendida puede no responder;
  en ese caso la siguiente rotación sigue serializada y usa la cookie más reciente.
- Solo se comunican JWT, vencimiento y revisión; no refresh, perfiles ni permisos.
  Las instantáneas viven en memoria y se copian antes de entregarlas. Una revisión
  nueva reemplaza la anterior; el cierre también tiene revisión, para que un anuncio
  viejo no restablezca acceso. Cada consumidor validará los derechos con el servidor.
- Sin Web Locks o BroadcastChannel se devuelve un error controlado antes de ejecutar
  la acción web. No se sustituye la exclusión por un candado inseguro en localStorage.
  Nativo usa una cola local sin canal, con su almacén seguro preparado en T2.5b.
- El control solo funciona mientras se mantiene el bloqueo; se cierran listeners
  y canal al destruirse. No hay sondeo periódico ni almacenamiento de credenciales web.
- Verificación: 94 pruebas Angular, incluidas 15 nuevas con dos contextos: rotación
  única, exclusión completa, consulta tardía, cierre, mensajes viejos/corruptos y limpieza.
  Tipos, lint y detector aprobados. Prueba de navegador real e integración en c2b.
- Referencias: [Web Locks](https://developer.mozilla.org/en-US/docs/Web/API/Web_Locks_API)
  y [BroadcastChannel](https://developer.mozilla.org/en-US/docs/Web/API/Broadcast_Channel_API).

## 2026-10-17 · Sesión en memoria y renovación única (T2.5c1)

- T2.5c se divide antes de implementar en c1 (sesión y concurrencia local) y c2
  (coordinación web, integración, avisos y capturas). SessionService no se conecta
  todavía al arranque ni a las rutas hasta completar la coordinación entre pestañas.
- JWT y vencimiento viven solo en campos privados. Se concede acceso después de
  validar /me y /empresa/suscripcion juntos con shared y AccesoService. Los derechos
  se vuelven a consultar tras cada rotación; nunca se deducen desde el rol.
- Una promesa comparte la renovación concurrente y una cola serializa login, refresh,
  cierre y revocación. Un 401 tardío de un token anterior aprovecha el vigente; un
  rechazo de un contexto anterior no descarta la cuenta iniciada después.
- Se esperan limpieza y comprobación de pendientes mediante dos contratos inyectables
  que conectará T3 con Dexie. El cierre conserva el fallo remoto para avisarlo, mientras
  descarta acceso y limpia datos locales. La limpieza debe terminar antes de otro login.
- Los validadores de sesión se cargan al ejecutar el transporte, evitando agregarlos
  al paquete inicial al integrar el servicio. Las pruebas esperan peticiones observables
  en lugar de suponer un número de microtareas para resolver imports dinámicos.
- Verificación: 79 pruebas Angular (17 nuevas), lint, tipos y detector aprobados.
  Sin pantallas nuevas ni cambios a la base o a las decisiones de autenticación.

## 2026-10-17 · Transporte seguro y carga de validadores (T2.5b)

- Se fija @aparajita/capacitor-secure-storage 8.0.1, compatible con Capacitor 8 y Node
  instalado según su manifiesto y documentación. En Android usa KeyStore y AES-GCM.
  Se carga solo en nativo, con prefijo propio y sincronización desactivada. Web nunca
  usa el plugin, cuya implementación web guarda sin cifrar en localStorage.
- TransporteSesion usa cookie y credentials en web; en nativo usa X-Client: native,
  refresh en el cuerpo y sin cookies. Valida login/respuestas con shared y solo devuelve
  el access token. Guarda el refresh rotado antes de entregar acceso. Un error del
  almacén detiene el flujo sin respaldar secretos en otro medio.
- Una falla ambigua de renovación nativa puede haber consumido el refresh del servidor:
  se descarta antes de volver a iniciar sesión. Un cierre borra la credencial local
  aunque falle la petición; no se afirma revocación remota en ese caso. T2.5c integra
  la coordinación antes de habilitar llamadas a este transporte desde la aplicación.
- La primera compilación al cargar Zod y todos los esquemas desde el interceptor
  excedió el presupuesto inicial. Se conserva un único Problem Details y se expone
  mediante shared/http (ESM y CommonJS), sin importar los validadores del dominio.
  El normalizador lo carga al recibir un error HTTP. No cambian esquemas ni presupuestos.
- Verificación: 546 pruebas aprobadas, tipos, lint, detector y build. Paquete inicial
  de 632.75 KB, transferencia estimada de 160.71 KB más la fuente local. El dispositivo
  Android y cap sync se comprobarán con la plataforma en T8.3; no se agrega iOS.
- Referencias del autor: [plugin](https://github.com/aparajita/capacitor-secure-storage),
  [contrato](https://github.com/aparajita/capacitor-secure-storage/blob/main/src/definitions.ts).

## 2026-10-17 · Cliente HTTP y errores (T2.5a)

- T2.5 se divide antes de implementar: a) cliente, versión y errores; b) transporte
  y sesión segura; c) renovación concurrente, integración y avisos. El cierre de la
  tarea principal requiere las tres partes.
- ApiClient recibe un esquema de respuesta y devuelve un Observable tipado solamente
  después de validarlo. Admite parámetros e Idempotency-Key sin reintentar escrituras.
  Las rutas no admiten orígenes, fragmentos, consultas ni segmentos de navegación.
- Web conserva el mismo origen con /api/v1. API_ORIGIN permite configurar un servidor
  HTTPS para Android en T8.3. Las cabeceras e interceptores solo afectan ese API;
  APP_VERSION toma la versión de apps/app/package.json, sin una segunda constante.
- ApiError conserva estado, código y extensiones de límites. Muestra detail únicamente
  si Problem Details cumple el esquema y coincide con el estado y código esperado.
  Cuerpos inválidos y fallos internos reciben un mensaje seguro; nunca se conservan
  cuerpos, URL, errores originales ni trazas en este error público.
- Se usan interceptores funcionales y contexto HTTP para peticiones públicas y
  silenciosas. T2.5b/c completarán la sesión sin renovar errores de acceso público.
- Verificación: 40 pruebas Angular (24 nuevas), lint, tipos y detector en verde.
  Sin cambios visuales. Referencias oficiales:
  [interceptores](https://angular.dev/guide/http/interceptors) y
  [pruebas HTTP](https://angular.dev/guide/http/testing).

## 2026-10-17 · Integración de navegación y guardias (T2.4b2b)

- El árbol de negocio exige sesión con CanMatch antes de cargar el layout y sus rutas.
  Clientes, Ventas, Cobranza e Inventario usan los mismos requisitos que el menú.
  Sin permiso/capacidad o en modo solo exportación se muestra un aviso con una acción
  para volver al Inicio. El modo lectura conserva las pantallas de consulta.
- Inicio siempre ofrece una entrada básica. El módulo panel solo se descarga si están
  presentes panel.ver, la capacidad panel y el modo de consulta; de otro modo CanMatch
  elige la ruta básica siguiente. No se deducen capacidades de nombres de plan ni rol.
- Las vistas de desarrollo reutilizan las rutas reales con un proveedor de acceso local.
  Se agrega una variante con solo CRM para comprobar filtrado y denegación. El aviso y
  los datos sintéticos están en el archivo reemplazado en producción, no en el layout.
  La prueba de producción comprueba rutas y ausencia de esos textos en los archivos JS.
- Ajustes pasa a requerir sesión. Hasta T2.5/T2.6, Playwright prueba el selector completo
  dentro de /dev/navegacion/ajustes. En producción verifica arranque, persistencia, cambios
  del sistema/pestañas y lectura bloqueada bajo CSP, además de denegar Ajustes sin sesión.
  La prueba HTTP de acceso real de T2.6 permitirá ampliar esa verificación autenticada.
- Se agregan cinco pruebas Angular del árbol real: ausencia de sesión sin descargar
  módulos, capacidad limitada, permiso ausente, lectura y exportación. Dieciocho rutas
  pasan en navegador en ambos temas; la navegación añade seis capturas de denegación.
  La revisión visual final está en docs/capturas/T2.4/REVISION.md.

## 2026-10-17 · Layout y vista de navegación (T2.4b2a)

- T2.4b2 se divide por tamaño: b2a) layout y vista de desarrollo; b2b) integración de
  rutas protegidas y comprobaciones finales. Una lista de destinos comparte etiquetas,
  iconos y requisitos de acceso entre el menú lateral, la barra móvil y Más.
- IonSplitPane se abre desde 992 px con un panel lateral fijo de 256 px. La barra móvil
  tiene Inicio, Clientes, Ventas, Cobranza y Más; filtra los destinos por los derechos
  recibidos. Más conserva su selección al abrir Inventario o Ajustes. Todos son enlaces
  de navegación con nombre visible; se evitan roles de pestaña sin paneles asociados.
- El menú usa IonList/IonItem. Los iconos y la flecha de detalle se registran como SVG
  outline de Ionicons. Las zonas táctiles superan 44 px, el foco es visible y existe
  un enlace para saltar al contenido. La prueba detectó que href de fragmento solo
  resolvía contra base href y abandonaba la página: el salto ahora enfoca sin navegar.
- La franja de conexión es una región viva persistente fuera del contenido desplazable.
  Se oculta al reconectar y solo presenta un contador cuando la outbox lo proporcione.
  No se introduce un contador ficticio ni se presupone disponibilidad del servidor.
- /dev/navegacion usa un proveedor de acceso propio de la ruta, datos sintéticos validados
  por shared y un aviso visible de ejemplo. No modifica la sesión raíz ni usa tokens.
  El reemplazo de rutas de desarrollo elimina esta vista y sus datos del build productivo.
- Se revisan doce capturas en docs/capturas/T2.4: Ajustes y desconexión, en los tres
  tamaños y ambos temas. La galería aprobada previamente se conserva sin cambios.
- Referencia: [IonSplitPane](https://ionicframework.com/docs/api/split-pane).

## 2026-10-17 · Aprobación visual y partes de navegación (T2.4b)

- El usuario revisó los diseños y los aprobó. Se conservan los tokens, la tipografía,
  los componentes y los patrones de /dev/estilos cerrados en e316c45.
- T2.4b se divide antes de escribir código: b1) estado de acceso, guardias y red con
  pruebas; b2) layout adaptable, aplicación de guardias y revisión de seis vistas.
- T2.5 conectará la sesión HTTP real. T2.4 usa un contrato en memoria derivado de
  GET /me y GET /empresa/suscripcion, inicialmente sin acceso. No se inventan permisos
  desde el rol ni se persisten tokens. La autorización definitiva sigue en el API.
- Se usa el constructor unit-test oficial de Angular con Vitest 4.1.12 (compatible
  con el peer ^4.0.8 de Angular 21) y jsdom 29.1.1. jsdom 30 requiere Node 22.22.2;
  se conserva Node 22.20 instalado. shared mantiene su Vitest 5.0.4 independiente.
  Las pruebas de la app se incluyen en pnpm test y en el chequeo estricto de tipos.
- CanMatch deniega antes de descargar el módulo y vuelve a comprobar al navegar.
  Sin sesión redirige a acceso; sin permiso, capacidad o modo de consulta, a sin-acceso.
  Las capacidades y los permisos proceden del servidor, sin inferirlos del plan o rol.
  Una respuesta de suscripción de otra empresa descarta el estado de acceso completo.
- RedService escucha los eventos del dispositivo y elimina sus listeners al destruirse.
  navigator.onLine no garantiza disponibilidad del API. El contador real de pendientes
  se conectará a la outbox de T3, sin presentar cantidades simuladas como datos reales.
- Referencias: [pruebas Angular](https://angular.dev/guide/testing),
  [guardias de rutas](https://angular.dev/guide/routing/route-guards) y el esquema
  unit-test del paquete @angular/build 21.2.27 instalado.

## 2026-10-17 · Componentes y galería de estilos (T2.4a)

- T2.4 se divide antes de implementar: a) componentes/galería; b) navegación/red/guardias.
  Importe usa el formateador compartido sin convertir dinero a number; estado siempre
  muestra texto y color; avatar es decorativo junto al nombre; vacío emite una acción;
  esqueleto anuncia carga y no anima. Solo las etiquetas de estado usan radio de píldora.
- Se registran únicamente seis SVG outline de Ionicons mediante addIcons. La app depende
  de shared por workspace; dev:app lo compila antes de servir para arrancar desde limpio.
- /dev/estilos muestra tokens, escala, importes, botones, campo validado, estados, lista,
  tabla ordenable, avisos, vacío, carga, iconos y modal con ejemplos sintéticos. Se usa
  LiveAnnouncer de CDK; el modal de Ionic conserva su propio control de foco.
- Producción reemplaza el archivo de rutas de desarrollo por una lista vacía: la ruta
  redirige a acceso y la galería no se incluye en los archivos JavaScript del build.
  No se usa una bandera de interfaz para ocultar una galería todavía navegable.
- La prueba reprodujo que el ValueAccessor de Ionic retira clases manuales de validación.
  El campo usa FormControl y ReactiveFormsModule, para que Angular mantenga touched/invalid.
  Las futuras pantallas validarán las entradas de dominio con sus esquemas compartidos.
- Se corrige la especificidad de variables del borde outline frente al CSS de Ionic.
  El navegador comprueba el token realmente aplicado. Encabezados sin sombra, botones
  de 6 px y modales sobre superficie; Ionic considera movimiento reducido al arrancar.
- IonContent ya crea la región main; se retira el main anidado de las páginas existentes.
  Las pruebas exigen una sola región principal por página y foco encerrado en el modal.
- Se revisan 24 capturas: seis iniciales y seis de cada grupo (componentes, finales y modal).
  Las primeras capturas del modal aún estaban en transición: se espera didPresent y se
  repite la revisión. No se conservan imágenes intermedias como resultado final.
- Referencia: [ayuda y errores de Ionic Input](https://ionicframework.com/docs/api/input#helper--error-text).

## 2026-10-17 · Selector de tema en Ajustes (T2.3b)

- Ajustes es una página diferida propia con opciones de radio de Ionic: Sistema,
  Claro y Oscuro. La elección se aplica y guarda al tocarla, sin botón adicional.
  Sistema sigue los cambios del dispositivo; la selección tiene nombre accesible,
  filas de 44 px y funcionamiento con flechas del teclado.
- Si el navegador impide escribir almacenamiento, el tema se aplica en la página
  y se muestra un aviso con role=status. Una recarga vuelve a Sistema sin fallar.
- Playwright elige cada modo, recarga, comprueba preferencia/clase/meta y navega
  con teclado. Repite sobre el build con CSP y cubre el fallo al guardar. Se revisan
  seis capturas de Ajustes, con dos pesos y sin desbordamiento en los tres tamaños.
- La página solo contiene ajustes de apariencia. La navegación general y las
  opciones de cuenta se agregan en T2.4/T2.5, sin simular acciones de negocio.

## 2026-10-17 · Arranque y servicio de tema (T2.3a)

- T2.3 se divide antes de implementar: a) arranque/servicio/CSP; b) selector de Ajustes.
  TemaService mantiene Sistema/Claro/Oscuro en Signals y guarda solo nu-tema en localStorage.
  Escucha cambios de sistema y otras pestañas, retira listeners al destruirse y conserva
  la preferencia fija ante cambios del sistema. Almacenamiento bloqueado usa Sistema.
- Un script clásico antes del contenido aplica clase, color-scheme y theme-color desde
  el token de fondo antes de arrancar Angular. El initializer vuelve a sincronizarlo.
  No se duplican colores hexadecimales en HTML o TypeScript.
- Se desactiva únicamente inlineCritical del CSS de producción: una hoja bloqueante
  garantiza que el script lea los tokens del tema antes del contenido, sin depender
  de reglas oscuras omitidas por la extracción crítica. Se conservan minificación y
  carga diferida; las fuentes ya son locales y no se procesan descargas externas.
- La CSP de Caddy autoriza el hash SHA-256 exacto del script, sin unsafe-inline para
  JavaScript. La prueba de herramientas detecta cualquier hash desactualizado.
- pnpm e2e:tema comprueba preferencias válidas/inválidas, cambios del sistema,
  eventos entre pestañas, almacenamiento bloqueado y los tres modos sin módulos Angular.
  Con --produccion sirve el build local mediante un servidor efímero de loopback con
  la CSP real de la plantilla; no publica ni despliega. Las capturas ya usan el tema real,
  sin forzar manualmente la clase después del arranque.
- Referencias: [configuración de optimización de Angular](https://angular.dev/reference/configs/workspace-config#optimization-configuration).

## 2026-10-17 · Tokens y contraste AA (T2.2)

- tokens.css concentra los colores de la app y sus canales RGB/variantes de Ionic.
  :root.ion-palette-dark conserva la misma especificidad que la paleta md importada;
  el mapeo posterior aplica fondos, texto, superficies y colores de negocio en ambos temas.
- El cálculo sRGB sobre los cuatro fondos detectó valores iniciales insuficientes.
  Se ajustan únicamente borde (claro 8a867e, oscuro 737b74), acento claro a34a08,
  éxito claro 1b7445 y advertencia clara 8a5b00. Texto/estados pasan 4.5:1;
  bordes y foco pasan 3:1. El resto de la paleta inicial se conserva.
- La prueba lee el CSS real y comprueba también texto sobre botones, shade/tint,
  coherencia RGB y ausencia de colores hexadecimales en otros fuentes de la app.
  Se ejecuta con pnpm test:scripts y, por tanto, en la CI existente.
- Escalas tipográficas, pesos, espaciado de 4 px, radios, tamaños táctiles, foco,
  cifras tabulares y duración con movimiento reducido se definen mediante tokens.
  Tailwind usa @theme inline, sin valores del tema predeterminado; la tipografía
  vive en la capa base para que las utilidades puedan ajustar el layout.
- Playwright comprueba el fondo real del shadow DOM de Ionic, texto de Tailwind,
  tamaño/interlineado/margen del título y movimiento reducido en ambos colores.
  Las seis capturas muestran la base actual; la galería de componentes sigue en T2.4.
- Referencias: [variables de Tailwind](https://tailwindcss.com/docs/theme),
  [colores de Ionic](https://ionicframework.com/docs/theming/colors) y
  [contraste de controles WCAG](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html).

## 2026-10-17 · Rutas por módulo (T2.1b2)

- Router standalone con enlace de datos a inputs de Signals y estrategia de Ionic.
  Acceso, CRM, ventas, inventario, panel y ajustes tienen rutas diferidas separadas;
  sin precarga. Raíz y rutas desconocidas redirigen a acceso.
- Las páginas comparten solo el componente vacío con título. No consultan datos;
  las guardias y la sesión se incorporan en T2.4/T2.5 junto con las pantallas reales.
- Playwright verifica ocho rutas en claro/oscuro, idioma, título y modo md con agente
  de iPhone simulado en Chromium; no equivale a una prueba en Safari real.
  Se revisaron las seis capturas requeridas sin desbordamiento ni errores JavaScript.
- Build inicial de 415.91 KB y transferencia estimada de 113.75 KB más la fuente local.
  Las 696 pruebas de API, shared, herramientas y PostgreSQL/HTTP pasan.

## 2026-10-17 · Utilidades CSS y fuente local (T2.1b1)

- T2.1b se divide antes de implementar en b1 (herramientas/fuente) y b2 (rutas/páginas).
  Tailwind 4.3.3 se procesa con @tailwindcss/postcss 4.3.3 y PostCSS 8.5.30 mediante
  .postcssrc.json de Angular. Solo se importan theme/utilities con capas, sin preflight
  y sin Sass; p-6 sustituye el espaciado manual de 24 px en el esqueleto.
- Se fija Angular CDK 21.2.14 compatible con Angular 21. Las utilidades y CDK no añaden
  componentes alternos a Ionic; se usarán en listas, accesibilidad y overlays donde
  corresponda. Los valores propios de Tailwind se mapearán a tokens en T2.2.
- Fontsource Public Sans Variable 5.3.0 no ofrece CSS separado para latino. Se declara
  @font-face con su archivo latino normal, peso variable y font-display swap. Solo
  se genera un WOFF2 de 26,832 bytes: sin otros alfabetos ni descarga de fuentes externas.
- Se reinició el servidor al agregar la configuración PostCSS; la revisión visual
  detectó la utilidad aún sin procesar en el servidor anterior y se repitieron las
  seis capturas después del reinicio. El resultado conserva el margen de 24 px.
- Capturar-app comprueba también la fuente disponible. Se validaron instalación
  congelada sin red, tipos estrictos, build y seis vistas claro/oscuro. La transferencia
  estimada del build pasa a 104.62 KB, más el archivo de fuente local de 26.83 KB.
- Referencia: [integración oficial de Tailwind con Angular](https://tailwindcss.com/docs/installation/framework-guides/angular).

## 2026-10-17 · Contratos OpenAPI sin colisión (T1.8d)

- La comprobación del proxy con el API de desarrollo reveló un aviso de Swagger:
  las listas de usuarios y auditoría se llamaban ListaDto y compartían ListaDto_Output.
  El JSON real seguía validado por Zod, pero la documentación podía representar un
  endpoint con el esquema del otro. La prueba nueva reprodujo esa referencia idéntica.
- Los DTO de usuarios, invitaciones y bitácora usan nombres con su dominio. El contrato
  HTTP no cambia. Los siguientes módulos deben evitar clases DTO de nombre genérico,
  pues Swagger registra componentes en un solo espacio de nombres para todo el API.
- La prueba genera el documento de todos los módulos y exige referencias distintas
  con los campos públicos correctos de cada lista. También se comprobó /api/docs-json
  desde el servidor de desarrollo y su arranque sin el aviso de DTO duplicados.
  Se reejecutaron los 39 casos HTTP de usuarios, invitaciones, auditoría y OpenAPI.

## 2026-10-17 · Base Ionic compatible con el entorno (T2.1a)

- T2.1 se divide en a (generación y compilación base) y b (estructura/rutas/utilidades).
  Ionic CLI 7.2.1 generó blank angular-standalone con Capacitor en tmp/ionic-inicial;
  se adaptan los archivos necesarios a apps/app, sin otro repositorio, lock npm o
  configuración de calidad distinta. Los archivos temporales permanecen ignorados.
- La plantilla actual usa Angular 22, cuyo mínimo es Node 22.22.3; el equipo tiene
  22.20.0 y no se reinstala. Se fija Angular 21.2.25, CLI/build 21.2.27 y TypeScript
  5.9.3 solo en app. El API/shared conservan TypeScript 6.0.3. Ionic 9.0.8, Capacitor
  8.5.3 y todas las dependencias directas quedan exactas en package.json y pnpm-lock.
- La opción --capacitor del generador ejecutó su instalación npm aun con --no-deps;
  se usa únicamente el esqueleto generado. La instalación final es pnpm, con control
  estricto de motores. Se permiten lmdb/msgpackr-extract, dependencias nativas de la
  caché del compilador, con paquetes precompilados; no se habilitan otros scripts.
- Arranque standalone sin Zone.js, compatible con Ionic 9, provideIonicAngular modo
  md y locale es-MX. TS y plantillas estrictos heredan la base del repositorio. No se
  agrega plataforma nativa; Capacitor apunta a www y Android se prepara en T8.3.
- pnpm dev:app escucha solo loopback en 8100; /api/** se reenvía a 3000 sin cambiar
  Host/Origin. Se comprobó health 200 y refresh sin sesión 401 a través del proxy.
  El favicon y las pantallas funcionales se completarán con el sistema de diseño.
- Build inicial: 378.85 KB sin comprimir y transferencia estimada de 104.35 KB por
  Angular. Los presupuestos iniciales son 800 KB de aviso y 1 MB de error sin comprimir;
  T9.2 vuelve a medir el producto completo contra unos 350 KB comprimidos.
- Se instala Playwright 1.64.1 para capturas reproducibles. El script usa Edge si está
  disponible y Chromium de Playwright en otros entornos. Se revisaron seis capturas
  a 375x812, 768x1024 y 1280x800, claro/oscuro, sin errores JS ni desbordamiento.
- Referencias: [compatibilidad de Angular](https://angular.dev/reference/versions),
  [ionic start](https://ionicframework.com/docs/cli/commands/start),
  [Ionic sin Zone.js](https://ionicframework.com/docs/angular/zoneless) y
  [requisitos de Capacitor](https://capacitorjs.com/docs/getting-started/environment-setup).

## 2026-10-17 · Auditoría de autenticación y altas públicas (T1.8c)

- Registro, verificación, login, cambio de empresa, cierre y aceptación de invitación
  escriben dentro de su transacción de autenticación, mediante BitacoraService. La
  identidad procede de filas comprobadas por contraseña, token o refresh; no se simula
  un JWT ni se admite empresa/usuario del cuerpo para seleccionar el contexto.
- El registro anota crear empresa; login/cambio anotan login en la empresa elegida.
  Un cierre anota actualizar sesion; cerrar todos, actualizar sesiones en la empresa
  del refresh. La aceptación anota crear/actualizar/cambio_rol de la membresía y usa
  como actor a quien comprobó el correo y su contraseña, con campos seguros antes/después.
- Login fallido de una cuenta conocida se registra en su primera membresía activa
  comprobada, junto con el contador, antes de responder 401/403. usuario_id identifica
  la cuenta intentada; creado_por queda NULL porque la persona no se autenticó. Un
  correo desconocido o sin empresa asociable conserva el error y registro técnico
  minimizados; no se inventa una empresa ni se almacena el correo recibido.
- Verificar correo y restablecer contraseña registran actualizar verificacion_correo
  o credencial en las membresías localizadas desde el usuario del token de un uso.
  Se fija RLS y se vuelve a comprobar cada relación. El evento no contiene contraseña,
  hash, token, nombre, correo ni identificadores de los demás negocios.
- Si falla auditoría, se revierten alta, emisión/revocación de sesiones, contador de
  intentos, cambio de contraseña y consumo del enlace, según la operación. El envío
  local del registro ocurre después de insertar el evento dentro de la misma transacción.
- Las pruebas reales cubren identidad/privacidad, intentos confirmados, aislamiento,
  cierres, cambio de empresa, reset multiempresa e invitaciones; inyectan fallos de
  auditoría para comprobar que no quedan altas, sesiones o cambios de credencial parciales.
  No se cambia el bloqueo de producción por correo local y textos legales pendientes.

## 2026-10-16 · Interceptor y consulta de auditoría (T1.8b2)

- Auditar declara eventos en cuenta, suscripción, usuarios, invitaciones y bitácora.
  El interceptor corre después de sesión/permisos/capacidades/cupos y antes de Zod:
  espera la salida validada y escribe en TenantContext.db antes del commit exterior.
  Un error de controlador, serialización o auditoría revierte también el cambio.
- En PATCH de membresía toma los mismos bloqueos reentrantes de usuario y empresa
  que UsuariosService antes de capturar el estado anterior. Así no registra un antes
  desactualizado al esperar otra edición. Solo copia rol, estado, alcance, cobro y
  versión; cambiar rol usa cambio_rol. No copia cuerpos, query, nombres, correos ni tokens.
- El actor procede del JWT verificado; el dispositivo procede de la sesión guardada.
  La IP sale del socket y se reduce a /24 en IPv4 o /48 en IPv6; request_id lo genera
  el servidor. No se confía en X-Forwarded-For sin configurar un proxy conocido, que
  queda para el endurecimiento de T9.4. La dirección vista tras Caddy puede ser la del proxy.
- GET /bitacora exige bitacora.ver (dueño/contador), conserva RLS y solo consulta.
  Usa cursor bigint como texto, orden descendente por id, máximo 50 y filtros de
  acción, entidad, usuario y fechas. Se registra también su consulta, después de obtener
  la página. No existen endpoints de actualización, eliminación ni inserción manual.
- Solo se registran operaciones declaradas que terminaron correctamente; rechazos
  conservan el registro técnico minimizado. T1.8c completará eventos públicos de acceso
  dentro de sus propias transacciones, sin inventar una identidad JWT.
- La limpieza de pruebas abre una conexión nucleo_migrator exclusivamente a nucleo_test
  y borra eventos únicamente de empresas creadas por esa ejecución. El resto de la
  limpieza conserva nucleo_app; nunca se dan permisos de borrado de auditoría a la API.
- Pruebas reales verifican cambio de rol, suspensión, privacidad, dos empresas,
  paginación/filtros, cuatro roles, suscripción y rollback al fallar auditoría. Las
  pruebas unitarias cubren IPv4/IPv6, cabeceras falsificadas y rechazo de campos privados.

## 2026-10-16 · Referencia de actor sin bloqueo redundante (T1.8b1)

- Al revisar el interceptor se detecta un ciclo posible: una operación tiene el
  bloqueo de empresa e inserta auditoría de su actor, mientras otra tiene FOR UPDATE
  de ese usuario y espera la empresa. La FK directa a usuario pediría KEY SHARE y
  produciría un bloqueo cruzado. La FK compuesta a membresía ya prueba la existencia
  del usuario y su pertenencia al negocio; membresía conserva su propia FK a usuario.
- La octava migración elimina únicamente esa referencia redundante. Se mantienen
  usuario_id, la FK compuesta a membresía, las de creador/editor/dispositivo y RLS.
  No se reescribe la séptima migración aplicada ni se relajan permisos de la API.
- T1.8b se divide en b1 (esta corrección) y b2 (interceptor/consulta), antes de ampliar
  el conjunto de archivos. El avance de b2 se guarda temporalmente en stash y se
  restaura al cerrar esta parte; no se mezcla con el commit de persistencia.
- Una prueba real mantiene el usuario bloqueado en una conexión y, en otra, toma el
  bloqueo de empresa e inserta el evento con un lock_timeout de 500 ms. La inserción
  debe completarse sin esperar al usuario. Las pruebas de integridad entre empresas
  y dispositivos de T1.8a siguen siendo obligatorias.

## 2026-10-16 · Persistencia de auditoría de solo agregado (T1.8a)

- T1.8 se divide antes de implementar en a (persistencia/contratos), b (interceptor y
  consulta) y c (accesos públicos de autenticación). La séptima migración agrega
  bitacora_auditoria: bigint secuencial, campos comunes sin borrado lógico, actor,
  dispositivo, acción, entidad, cambios, IP truncada, request_id y fecha del evento.
- Usa RLS forzada y la función habilitar_rls; los índices de consulta empiezan con
  empresa_id. Las referencias a actor/creador/editor son compuestas, y un dispositivo
  debe corresponder al usuario. El libro no tiene trigger de edición de versión.
- Se revocan todos los privilegios por omisión de la API sobre tabla/secuencia y se
  conceden únicamente INSERT/SELECT y USAGE de la secuencia. UPDATE, DELETE, TRUNCATE
  y setval se rechazan. Las FK son RESTRICT: borrar empresa/membresía no destruye sus
  evidencias por cascada. La futura retención y eliminación legal usará un proceso
  privilegiado documentado en T8.4, sin conceder borrado al rol habitual de la API.
- Se agrega la acción consultar para distinguir lecturas de login. cambios admite
  solo objetos y la base limita su representación a 10 KB; T1.8b registrará únicamente
  campos expresamente permitidos, nunca cuerpos de petición, tokens ni datos personales.
  id/cursor bigint viajan como texto decimal para conservar precisión; páginas de 50.
- El contrato de consulta valida acción, entidad, usuario y rango de fechas; no acepta
  empresa del cliente. Todavía no se expone GET /bitacora ni se registran eventos HTTP:
  se completan en la siguiente parte, antes de cerrar la tarea principal.
- Pruebas SQL reales cubren privilegios, ausencia de contexto, dos empresas, dueño
  sujeto a RLS, referencias, índices, límites JSON y rollback. La migración fue aplicada
  y repetida en nucleo_dev y nucleo_test sin reescribir las seis anteriores.

## 2026-10-16 · Selección de empresa de la sesión (T1.7c)

- Se agrega la parte c de T1.7 antes de implementarla: la sección 10 exige cambiar
  de empresa y una cuenta invitada existente debe poder entrar al nuevo negocio.
  POST /auth/empresas lista membresías propias y POST /auth/cambiar-empresa recibe
  membresia_id. Ambos usan el transporte de refresh existente, no un JWT de otra empresa.
- La consulta usa POST para enviar el refresh nativo en el cuerpo y exigir Origin en
  web con la cookie limitada a /api/v1/auth. No rota ni prolonga sesión. Página de
  máximo 50 candidatos propios, orden por UUID y cursor; omite membresías/empresas
  inactivas, eliminadas o fuera de vigencia. Una página vacía puede tener siguiente cursor.
- El usuario sale del refresh comprobado; acceso_membresia solo localiza sus empresas.
  Se verifica también la sesión y membresía de origen. Cada candidata se comprueba
  con RLS dentro de la transacción pública de autenticación, como login; no se cambia
  la identidad inmutable ni el contexto de una petición empresarial autenticada.
- Elegir una membresía ajena, inexistente o no vigente devuelve el mismo 404 y conserva
  la sesión. Un destino válido rota los dos tokens, lee su rol actual, invalida el JWT
  anterior y conserva familia, dispositivo y vencimiento original de 30 días. No se
  amplía la duración por cambiar de empresa. No se crean usuarios ni consumen cupos.
- Login, refresh, cambio, consulta y suspensión se coordinan con el mismo bloqueo de
  usuario. Reutilizar el refresh consumido revoca toda su familia, aunque haya cambiado
  de empresa, antes de responder 401; los demás dispositivos permanecen independientes.
- T2.5 coordinará una sola rotación/cambio entre llamadas y pestañas. Antes del cambio,
  T3 debe impedirlo mientras haya escrituras locales pendientes y limpiar los datos
  del negocio anterior al confirmar la sesión nueva. Esta parte solo implementa el API.
- Pruebas reales verifican invitación seguida de cambio, dos empresas y perfiles/roles,
  cursor con páginas vacías, aislamiento, cookies/Origin, sesiones revocadas/vencidas,
  cambio concurrente con refresh y conservación de familia/vencimiento.

## 2026-10-16 · Envío y aceptación de invitaciones (T1.7b2)

- POST /invitaciones exige usuarios.administrar y permite vendedor, caja_almacen o
  contador. Comprueba capacidad y un cupo disponible; las invitaciones pendientes no
  reservan lugares. Al aceptar se cuentan nuevamente los usuarios dentro del bloqueo
  de empresa: dos destinatarios no pueden ocupar el último lugar ni dejar cuentas huérfanas.
- El enlace dura siete días y lleva el token aleatorio de 256 bits en el fragmento.
  Se guarda únicamente SHA-256. Reenviar reemplaza el enlace pendiente del destinatario
  en ese negocio; si falla Mailer, la transacción conserva el anterior. Correo local y
  documentos siguen limitados a desarrollo hasta preparar transporte y revisión en T8.4.
- POST /invitaciones/aceptar recibe el token en el cuerpo, en lugar de incluirlo en la
  ruta indicada originalmente: evita secretos en registros de acceso. Exige contraseña
  y aceptación de términos/aviso vigentes. Una cuenta nueva necesita nombre y verifica
  el correo mediante el enlace; una existente comprueba su contraseña y conserva su
  nombre y hash. No se entrega sesión: se inicia sesión después de aceptar.
- El localizador por hash aporta la empresa; luego una sola transacción fija RLS y
  comprueba destinatario, invitador aún autorizado, negocio activo, rol, suscripción,
  capacidad, cupo y consumo único. No inventa identidad JWT ni admite empresa del cliente.
  Reactivar conserva el identificador de membresía; vendedor inicia propio y sin cobrar.
- Se comparte el bloqueo por correo del registro y se bloquea usuario antes de empresa.
  Argon2 se ejecuta bajo ese bloqueo en este flujo público para distinguir cuenta nueva
  o existente sin carreras de identidad. Los intentos fallidos usan el mismo contador y
  bloqueo temporal de login; su 401 se lanza después del commit para conservarlos.
- Las pruebas PostgreSQL/HTTP cubren cuentas nuevas/existentes, consentimiento, dos
  empresas, roles, vencimiento, reenvío, fallo de correo, cambios de derechos/invitador,
  aceptación simultánea y último cupo. T2.5 debe excluir los 401 de aceptación pública
  de la renovación automática del JWT, pues representan credenciales o enlaces inválidos.

## 2026-10-16 · Localización segura de invitaciones (T1.7b1)

- La aceptación es pública y su token es opaco; sin empresa, RLS impide localizar la
  invitación. Se aplica el patrón ya aprobado de acceso_membresia: acceso_invitacion
  es un localizador global con solo invitacion_id, empresa_id y SHA-256 único. No
  contiene correo, rol, nombres, contraseña ni token original y no es sincronizable.
- Una sexta migración agrega la tabla, su FK compuesta a invitación y un trigger
  SECURITY DEFINER de cuerpo fijo y search_path pg_catalog, public, pg_temp. La API
  solo tiene SELECT y no puede ejecutar la función ni escribir la proyección. El
  trigger actualiza cambios de hash y la FK elimina la entrada al borrar la invitación.
  El traslado de filas previas usa una política temporal exclusiva del migrador,
  creada y retirada dentro de la misma transacción; ninguna RLS de negocio se abre.
- Las variantes enTransaccion de derechos, contadores y límites reciben un cliente
  Prisma transaccional y una empresa comprobada por el servidor. Permitirán aceptar
  invitaciones atómicamente sin inventar sesión ni membresía para quien aún no existe.
  No cambian app.empresa_id, no abren otra transacción y no usan un cliente base como
  alternativa. Sus envoltorios habituales conservan TenantContext para peticiones con JWT.
- T1.7b2 deberá resumir el token recibido, localizar su identidad y fijar RLS dentro
  de la transacción de autenticación. Después comprueba destinatario, credenciales,
  vigencia, invitador, empresa, capacidad/cupo y consumo atómico. Nunca aceptará empresa
  del cuerpo o cabeceras. La proyección por sí sola no autoriza crear una membresía.
- Las pruebas comprueban columnas mínimas, aislamiento de invitación, ausencia de
  escritura/EXECUTE, trigger y borrado, permisos transaccionales sin sesión artificial,
  mismo txid y rechazo de otra empresa sin cambiar el contexto. Todavía no se exponen
  endpoints de invitación; el envío/aceptación se implementa en T1.7b2.

## 2026-10-16 · Consulta y edición de membresías (T1.7a)

- T1.7 se divide antes de implementar en a (membresías) y b (invitaciones/aceptación,
  subdivisible por tamaño). GET /usuarios y PATCH /usuarios/{id} exigen usuarios.administrar.
  id identifica la membresía de la empresa de sesión; no modifica el usuario global.
  Devuelven nombre/correo, rol, estado, opciones, vigencia y versión, sin hashes o sesiones.
- El listado usa cursor UUID v7 de membresía, máximo 50, filtros de estado y búsqueda
  de nombre/correo. Solo proyecta usuarios y roles de las membresías visibles por RLS,
  mediante consultas secuenciales para conservar una sola conexión transaccional.
- PATCH exige la versión conocida y al menos un cambio; una versión anterior devuelve
  VERSION_CONFLICT. No acepta usuario_id, empresa_id, correo ni contraseña. El dueño
  configura alcance/cobro de vendedores; al cambiar a ese rol inicia en propios y sin
  cobrar, y al salir del rol limpia esas opciones. Otros roles conservan alcance todos.
- Asignar Contador activo o reactivar ese rol exige la capacidad contador. Reactivar una membresía
  no vigente comprueba el cupo de usuarios, reinicia su vigencia y no restaura sesiones
  revocadas. La suspensión/baja revoca únicamente las sesiones de ese usuario en esa
  empresa; los negocios restantes de la cuenta no se alteran. Cambiar solo rol permite
  renovar el refresh vigente para obtener nuevos claims, como se decidió en T1.5g.
- Se bloquea primero el usuario global y después la empresa con LimitesService; se
  relee versión/membresía tras ambos bloqueos. Login/refresh/recuperación toman el mismo
  bloqueo de usuario: ninguna sesión concurrente escapa a la suspensión y revive luego.
  El bloqueo de empresa serializa reactivaciones y protege al último dueño activo,
  incluso si dos dueños intentan degradarse simultáneamente. No se permite dejar el
  negocio sin un dueño activo, vigente, verificado y con cuenta habilitada.
- La base no cambia en esta parte. Las pruebas cubren listado/paginación/búsqueda,
  cuatro roles, dos empresas, contratos mínimos, versiones, opciones, Contador, último
  dueño, reactivación concurrente, suspensión contra refresh y suscripción vencida.
  Invitaciones y correos siguen en T1.7b; todavía no se marca T1.7 como terminada.

## 2026-10-16 · Cupos transaccionales y concurrencia (T1.6c2)

- LimitesService toma un bloqueo asesor de transacción por empresa, consulta derechos,
  cuenta registros reales y ejecuta la escritura dentro de TenantContext.db. El bloqueo
  usa hashtextextended con un prefijo fijo y UUID de empresa, mediante parámetros;
  se libera al confirmar o revertir la transacción exterior. No se bloquea la fila
  empresa, que referencian sesiones y membresías mediante llaves foráneas.
- TenantContext declara ReadCommitted explícito. Después de esperar el bloqueo, el
  conteo debe ver el commit que ocupó el último lugar; no depende del aislamiento
  configurado por omisión en PostgreSQL. T1.7/T4/T8.5 deberán usar el mismo bloqueo
  al activar membresías, crear/restaurar registros o cambiar el plan/cupo.
- ContadoresLimite cuenta membresías activas/vigentes y suma bytes de archivos no
  eliminados. T4.1/T4.2 registrarán el conteo real de productos/clientes al iniciar sus
  módulos. Sin contador se rechaza la operación como error de configuración; nunca
  se asume cero ni se usa uso_empresa como autoridad para autorizar nuevas altas.
  Esas tareas mantienen además la proyección de uso para la consulta de suscripción.
- CuentaContra declara uno o más cupos de registros y comprueba una fila por cada uno,
  después de sesión/permisos/capacidades y antes del controlador y Zod. Combina los
  requisitos de clase/método. Los lotes usan LimitesService con su incremento completo;
  los archivos lo usan con bytes verificados por el servidor, después de validar el archivo.
- Se cuentan/comparan enteros BigInt. Los MB del plan se multiplican por 1,000,000 y
  se rechaza incluso un byte adicional. LIMITE_DEL_PLAN incluye límite, uso y máximo;
  para archivos el uso del error se expresa en MB enteros hacia arriba. La consulta
  de suscripción conserva los seis decimales exactos para mostrar el detalle.
- Problem Details amplía usado hasta el entero seguro de JavaScript: el uso puede
  superar int32 aunque el máximo del plan sea int32. No cambia el dinero ni permite
  decimales/enteros imprecisos. Cero bloquea e ilimitado permite crecer; bajar de plan
  no elimina filas. El servicio también exige modo escritura cuando se usa sin HTTP.
- Las pruebas registran contadores del ejemplo sobre marcadores sintéticos en archivo;
  todavía no se crean las tablas de clientes/productos de T4. Cada marcador es una fila
  real aislada por RLS y solo existe en nucleo_test, sin archivos físicos. No se publica
  un CRUD provisional ni se registran esos contadores en la aplicación de producto.
- Verifican el lugar 31 de Gratis, seis peticiones por el último lugar, lotes, dos
  cupos en una operación, rollback por controlador/serialización, datos eliminados,
  caché de uso desactualizada, ajuste inmediato, ilimitado/cero, bytes exactos, conteo
  de usuarios y dos empresas. Futuros endpoints y sync deben acompañarse de sus
  propias pruebas sobre el modelo real y reutilizar estos servicios dentro de la transacción.

## 2026-10-16 · Capacidades y modos de acceso (T1.6c1)

- T1.6c se divide antes de implementar en c1 (capacidades/modos) y c2 (cupos y
  exclusión mutua). RequiereCapacidad declara una o más capacidades y autenticación;
  CapacidadGuard exige todas las del controlador y método, obtenidas de DerechosService.
  Un rechazo devuelve 403 CAPACIDAD_NO_DISPONIBLE. No se codifican planes comerciales.
- CapacidadInterceptor lo invoca después de permisos y dentro de TenantInterceptor,
  antes del controlador y de Zod. No se abre otra transacción ni se usan datos de
  petición para elegir empresa. Una función avanzada puede requerir también su módulo,
  por ejemplo crm y crm_avanzado; una capacidad por sí sola no concede un permiso.
- Los endpoints con permisos/capacidades son operaciones de negocio. Vencida permite
  GET/HEAD/OPTIONS y exportación, pero rechaza otras escrituras. Cancelada admite solo
  exportación. La excepción de exportación exige datos.exportar y que los demás permisos
  sean de consulta (.ver); agregar ese permiso a una operación de escritura no la habilita.
  Los rechazos por estado usan SIN_PERMISO y una instrucción de renovación/exportación.
- Health, auth y las consultas técnicas /me y /empresa/suscripcion siguen accesibles
  con sus requisitos actuales. No se impide cerrar sesión o consultar la cuenta por
  vencimiento. Un endpoint nuevo de negocio debe declarar sus permisos/capacidades;
  GET no debe producir cambios de negocio. Sync y trabajos deberán aplicar las mismas
  reglas en sus servicios al implementar T3/T7; el interceptor HTTP no sustituye eso.
- La vigencia por fechas se reevalúa en cada petición: no depende de un trabajo diario
  ni de renovar JWT. Las pruebas verifican plan/ajustes, módulos y funciones combinados,
  gracia que termina, lectura y exportación, ausencia de ejecución al rechazar, matriz
  de permisos y dos empresas concurrentes. Los endpoints de ejemplo solo existen en pruebas.

## 2026-10-16 · Cobro opcional y límite por usuario (T1.6b3)

- La matriz exige cobro configurable para vendedores, pero el modelo inicial no tenía
  dónde guardar esa opción por negocio. Se añade membresia.puede_cobrar, booleano y falso
  por omisión, con una quinta migración; no se modifican las cuatro ya aplicadas.
  El contrato de membresía lo incluye. T1.7 expondrá el ajuste solo al dueño, junto con
  alcance_datos; no se añade un endpoint administrativo provisional en esta parte.
- AutorizacionService agrega cobranza.cobrar con alcance propio únicamente al vendedor
  cuya membresía lo autoriza. Retirarlo se refleja en la siguiente petición y /me,
  sin renovar JWT. Clientes en alcance todos no amplía cobro. La opción no cambia los
  permisos de dueño/caja ni concede escritura al contador. El perfil de sesión entrega
  el permiso efectivo, sin exponer la columna adicional de configuración.
- Después del límite por IP y la firma JWT, UsuarioThrottlerGuard limita por usuario
  global, ruta y proceso. Reutiliza el almacenamiento y opciones de @nestjs/throttler:
  120 peticiones por minuto, con identificadores de seguimiento separados de los de IP.
  Cambiar de empresa, dispositivo o IP no renueva ese cupo. No confía en cabeceras para
  la identidad y omite rutas públicas; auth mantiene sus controles propios por IP/cuenta.
- Las cabeceras X-RateLimit-Usuario indican el cupo; un rechazo entrega Retry-After y
  Problem Details 429. El alcance sigue siendo por proceso, como el límite por IP:
  escalar a varios procesos requerirá almacenamiento compartido antes de ese despliegue.
- Se verifica que una persona pueda cobrar en una empresa y no en otra, que revocar
  la opción sea inmediato, que contador siga sin cobrar y que cabeceras no activen
  permisos. Las pruebas del limitador comprueban varias IP, empresas, otra cuenta,
  ausencia de identidad comprobada y liberación de su almacenamiento al terminar.

## 2026-10-16 · Permisos efectivos y alcance por rol (T1.6b2)

- `@Permisos` declara una o más acciones y exige autenticación incluso en clases
  públicas. PermisosGuard exige la unión de los requisitos del controlador y método;
  todos deben cumplirse. PermisosInterceptor lo invoca después de validar sesión y
  membresía, dentro de la transacción de empresa y antes del controlador/serializador.
- AutorizacionService consulta membresía y rol_permiso usando TenantContext.db, sin
  caché global ni transacción adicional. /me usa ese mismo cálculo. Los endpoints
  técnicos de cuenta (/me y suscripción) siguen admitiendo cualquier miembro vigente;
  cada endpoint de negocio debe declarar sus permisos. Los ejemplos solo viven en pruebas.
- El vendedor usa alcance_datos de la membresía para clientes.ver/clientes.editar.
  Cambiarlo a todos no amplía CRM, ventas ni panel: conservan el alcance del rol.
  T1.7 deberá iniciar vendedores con propios y permitir ajustes solo al dueño.
  El vendedor todavía no cobra por omisión; la opción por membresía y el límite por
  usuario se completan en T1.6b3 antes de cerrar la autorización.
- filtroPropiedad genera condiciones con la membresía de la sesión para combinar
  con AND; nunca deben sobrescribirse con filtros del cliente. verificarPropiedad
  compara el responsable de un registro recuperado con RLS y responde 404 para los
  ajenos o sin responsable cuando el alcance es propio. Esas comprobaciones deberán
  integrarse con consultas reales en T4/T5/T6; todavía no se adelantan sus tablas.
- La proyección de clientes para caja/almacén devuelve solo id, nombre, teléfono y
  saldo. No entrega correo, RFC ni notas. Contador conserva lectura/exportación sin
  permisos para emitir, cobrar o mover inventario. Las consultas de costos deben
  exigir costos.ver al implementar el catálogo y los documentos.
- Las pruebas recorren los 21 permisos para los cuatro roles, con expectativas
  independientes de la semilla, JWT y PostgreSQL reales. También cubren requisitos
  combinados, /me, ampliación limitada de alcance, campos de caja, datos ajenos,
  dos empresas concurrentes y revocación. No se publica un CRUD de clientes de prueba.

## 2026-10-16 · Autenticación global y membresía vigente (T1.6b1)

- Se divide T1.6b en b1 (protección global) y b2 (permisos/alcances) para mantener
  cambios pequeños y verificables. La autorización por permiso se conserva pendiente
  hasta b2; ningún endpoint de negocio nuevo se publica en esta parte.
- JwtAuthGuard se registra globalmente después del límite por IP. Toda ruta NestJS
  exige bearer por omisión, aunque no lleve decorador. `@Publico()` declara la excepción
  en health y AuthController; las rutas de auth que usan refresh mantienen su transporte
  y comprobaciones propias. Un bearer en una ruta pública no se procesa ni abre contexto.
- `@Autenticado()` marca sesión obligatoria y documenta bearer; ya no registra otra
  guardia de ruta que verifique dos veces la firma. Los metadatos del método prevalecen
  sobre el controlador, por lo que puede proteger un método dentro de una clase pública.
  Swagger continúa montado solo en desarrollo mediante configurarHttp.
- Se conserva el orden TenantInterceptor, SesionVigenteInterceptor y Zod. Se extrae
  TenantGuard para la comprobación de membresía activa/vigente, usuario verificado,
  empresa activa y rol del JWT. SesionVigenteInterceptor lo invoca después de comprobar
  sid dentro de la misma transacción. No se enlaza con UseGuards, porque Nest ejecutaría
  esa comprobación antes de fijar RLS. Es la coordinación prevista en T1.4/T1.5g.
- Las pruebas de contexto sustituyen el middleware de identidad ficticia por JWT
  firmados y filas reales de sesión. Sus controladores carecen de anotación de acceso,
  de modo que verifican también la protección por omisión con dos empresas concurrentes.
  Los controladores públicos de pruebas HTTP siguen existiendo solo en sus archivos.

## 2026-10-16 · Derechos vigentes y consulta de suscripción (T1.6a)

- T1.6 se divide antes de implementar en derechos/consulta (a), autorización por rol
  (b) y capacidades/límites transaccionales (c). Esta parte permite consultar derechos;
  su aplicación obligatoria a las operaciones de negocio se completa en b/c.
- DerechosService consulta exclusivamente TenantContext.db. Selecciona la suscripción
  no eliminada que ya inició, con inicio más reciente; desempata por creación e id.
  Las suscripciones futuras e históricas no aportan ajustes a la elegida. Si falta
  una suscripción disponible responde ESTADO_INVALIDO, sin adoptar un plan por omisión.
- Los precios, capacidades y límites vienen de las tablas; no se codifican valores
  comerciales en los servicios. Se exige una fila para cada límite: faltar un límite
  es un error de configuración, nunca una autorización ilimitada.
- Se conserva la restricción SQL existente: un ajuste de capacidad usa 1 para activar
  y 0 para retirar; uno de límite sustituye el máximo, con cero como bloqueo y NULL
  como ilimitado. No es una cantidad que se suma. Solo se aplican ajustes activos,
  no eliminados y sin vencer; entre varios para la misma clave gana el de creación
  más reciente, con id como desempate. Desactivar o vencer un ajuste permite aplicar
  el anterior que siga vigente. No se modifican las migraciones ya aplicadas.
- El estado efectivo se calcula en cada consulta: al terminar el periodo pasa a gracia
  si gracia_hasta es posterior al instante actual, y de otro modo a vencida. Si estaba
  programada la cancelación al final pasa a cancelada. Una prueba sin fin no concede
  escritura; activa sin fin permite el plan Gratis. Vencida/cancelada explícitas se
  conservan. Los modos son escritura, lectura y exportacion; b/c harán cumplirlos.
  La retención y eliminación tras cancelación se mantienen en T8.4/T8.5.
- GET /empresa/suscripcion admite cualquier miembro autenticado y vigente para que la
  app conozca los módulos disponibles; no permite cambiar el plan. Devuelve una selección
  pública, fechas, estado guardado/efectivo, precios y uso con Cache-Control no-store.
  No incluye referencias de pago, motivos de ajustes, correo ni rutas de archivos.
- Usuarios cuenta membresías activas, no eliminadas y dentro de su vigencia. Archivos
  suma bytes no eliminados y convierte exactamente a MB decimales (1 MB = 1,000,000 bytes)
  con seis decimales y BigInt. El uso público se entrega como texto para evitar pérdida
  de precisión. Usuarios/archivos no dependen de sus contadores guardados.
- Clientes/productos leen la proyección total de uso_empresa, inicializada en el registro;
  todavía no existen esas tablas de negocio. T4.1/T4.2 deben actualizar esa proyección en
  la misma transacción de sus altas/bajas y contar registros reales al aplicar límites.
  Un contador ausente o fraccionario falla sin sustituirse por cero. T1.6c prepara el
  conteo y su exclusión mutua; esta consulta por sí sola no garantiza cupos concurrentes.
- No hay caché global: cambios de plan y ajustes aparecen en la siguiente petición sin
  renovar JWT. Bajar de plan conserva el uso y todos los datos; no se elimina nada.
  Las pruebas usan ambas empresas con RLS, fechas, ajustes, proyecciones y archivos
  sintéticos; solo borran los registros de sus propias altas en nucleo_test.

## 2026-10-16 · Guardia JWT y perfil de sesión (T1.5g)

- `@Autenticado()` enlaza JwtAuthGuard y marca la ruta para la validación de sesión.
  La guardia solo acepta bearer, verifica firma/claims y después asigna símbolos del
  servidor con identidad y sid. No consulta empresa del cuerpo, consulta ni cabeceras.
- El orden global es TenantInterceptor, SesionVigenteInterceptor y serialización Zod.
  El primero abre la transacción y fija empresa; el segundo valida allí la sesión
  activa, no usada, no revocada y sin vencer, vinculada al usuario y empresa del JWT.
  También exige usuario activo/verificado, empresa activa, membresía vigente sin baja
  y el mismo rol del JWT antes de ejecutar el controlador. Todas las consultas usan
  TenantContext.db. No se agrega otra transacción ni se usa el cliente base como alternativa.
- El JWT anterior deja de autorizar peticiones después de rotar, cerrar sesión,
  restablecer contraseña o cambiar el rol. La nueva petición comprueba el estado
  vigente; la verificación de firma por sí sola no comprueba revocación.
- GET /me devuelve exclusivamente perfil propio, empresa activa, membresía y permisos
  del rol, con Cache-Control no-store. Son selecciones explícitas sin hashes, tokens ni
  datos de control de acceso. T1.6 resolverá autorización/capacidades y el alcance efectivo
  para cada endpoint; la lista del rol no sustituye sus comprobaciones del servidor.
- El esquema de salida valida correo y teléfono ya canónicos, sin transformaciones de
  captura que Swagger no puede representar como JSON Schema. Las consultas del perfil
  se esperan secuencialmente en la misma conexión, sin provocar la advertencia de pg
  por consultas simultáneas que apareció con la selección anidada de relaciones.
- La guardia se aplica a /me; health y las rutas públicas de auth siguen disponibles.
  T1.6 deberá reutilizarla al activar protección global y declarar las excepciones públicas.
  Las pruebas verifican dos empresas concurrentes, claims firmados incompatibles,
  revocación, estados/fechas de membresía, rol, una sola transacción y pool sin contexto.
- Referencias: [guardias de NestJS](https://docs.nestjs.com/guards),
  [metadatos y Reflector](https://docs.nestjs.com/fundamentals/execution-context)
  y [orden de ejecución HTTP](https://docs.nestjs.com/faq/request-lifecycle).

## 2026-10-16 · Recuperación de acceso (T1.5f)

- `olvide-password` y `reenviar-verificacion` responden 202 con el mismo mensaje,
  exista o no la cuenta. El correo se normaliza; no se entregan tokens en respuestas.
  Cada ruta admite cinco peticiones por minuto e IP y hay una espera mínima de 60
  segundos entre correos del mismo tipo por usuario, incluso con solicitudes concurrentes.
- Los enlaces de recuperación vencen en 45 minutos y los de verificación en 24 horas.
  Se envían en un fragmento y se guardan únicamente como SHA-256. Al emitir otro enlace
  se revocan los anteriores del mismo tipo dentro de la transacción. La falla del Mailer
  local revierte también esa revocación; sigue aplicando la limitación de entrega local
  descrita en T1.5c. El transporte de producción continúa pendiente y esas rutas se rechazan allí.
- Restablecer exige una contraseña válida y el consumo atómico de un token vigente
  del tipo correcto. Cambia el hash, limpia el bloqueo temporal, revoca todas las sesiones
  y los demás enlaces de recuperación del usuario, sin crear sesión ni verificar el correo
  de forma implícita. Un bloqueo administrativo del usuario no se elimina.
- Recuperación, reenvío y verificación bloquean primero la fila de usuario y después
  consumen/modifican tokens. Se ajusta verificarCorreo al mismo orden que login, refresh
  y logout para evitar carreras y bloqueos cruzados. Argon2 se calcula antes de abrir
  la transacción. Las pruebas reales cubren consumo concurrente, login/refresh contra
  restablecimiento y verificación contra reenvío.
- T1.5g completará guardia JWT y GET /me. Aún no se marca T1.5 como terminada.

## 2026-10-16 · Rotación y revocación (T1.5e)

- Refresh, logout y logout-todos autentican mediante el refresh opaco. Comparten el
  bloqueo de fila de usuario con login; T1.5f deberá usarlo también al recuperar la
  contraseña. Se vuelve a leer la sesión después del bloqueo y no se confía en el
  resultado previo de la búsqueda de su hash.
- Una rotación marca el token anterior usado/revocado y crea otra fila con hash y JWT
  nuevos, en la misma familia. La familia vence 30 días después del login original;
  las rotaciones no prolongan indefinidamente el acceso. El nuevo JWT usa el rol vigente.
  Se rechazan usuarios bloqueados, correo sin verificar y membresías/empresas inactivas.
  El bloqueo temporal por intentos fallidos no cierra dispositivos previamente verificados.
- Reutilizar un token rotado revoca todas las filas activas de su familia y confirma
  el cambio antes de responder 401. Dos renovaciones simultáneas producen una rotación
  y una detección de reutilización: ninguna sesión de esa familia queda utilizable.
  El cliente de T2.5 deberá compartir una sola renovación y conservar el último token.
- Logout cierra la familia de ese dispositivo y admite reintento. Logout-todos exige
  un refresh vigente y cierra solo las familias de su usuario; un token rotado revoca
  su propia familia pero no autoriza cerrar otras. Otras cuentas no se ven afectadas.
- PWA exige `Origin` exactamente igual a APP_ORIGIN y refresh exclusivamente en la
  cookie; native exige `X-Client: native` y el token en el cuerpo, sin leer cookies.
  Se rechazan cookies duplicadas. Logout y un 401 web borran la cookie con su ruta y
  atributos originales; un 403 por origen ajeno no la borra. Los clientes de T2.5
  borrarán también su base local al cerrar o detectar revocación.
- Las pruebas HTTP incluyen carreras entre refresh/logout, persistencia de revocación,
  familias independientes, rechazo de origen y rollback si falla la firma JWT.
  `auth-fixture.mjs` concentra la preparación y limpieza sintética compartida, sin
  introducir autenticación ficticia en la aplicación.

## 2026-10-16 · Inicio de sesión e identidad multiempresa (T1.5d)

- Un usuario global debe localizar sus membresías antes de tener empresa activa.
  Consultar `membresia` sin contexto no devuelve filas por diseño. Se agrega la tabla
  interna global `acceso_membresia`, proyección de únicamente tres identificadores:
  usuario, empresa y membresía. No replica nombres, permisos ni datos comerciales.
  Como `sesion` y `usuario`, es soporte de identidad y no una entidad sincronizable.
- `nucleo_app` solo puede leer esa proyección; un trigger de membresía la mantiene
  con una función SECURITY DEFINER de cuerpo fijo, esquema explícito y sin ejecución
  directa para la aplicación. La FK compuesta elimina la proyección al borrar la
  membresía. La migración traslada identificadores anteriores con una política temporal
  solo para el dueño, retirada dentro de la misma transacción. No hay rol nuevo ni
  credenciales de administrador en la API, y ninguna política de negocio se abre a la API.
- Después de verificar la contraseña, login consulta únicamente el índice del usuario
  comprobado. Cada candidata se valida con RLS: usuario activo, correo verificado,
  membresía activa y vigente, rol y empresa activa. Se elige la primera válida por UUID
  de membresía. Las cabeceras y el cuerpo no pueden seleccionar empresa. El cambio
  explícito de empresa deberá comprobar pertenencia y emitir otra sesión.
- Se permite login con JWT de 15 minutos y refresh aleatorio de 30 días, persistido
  solo como SHA-256. Web recibe cookie HttpOnly, SameSite=Lax y ruta `/api/v1/auth`,
  Secure en producción. `X-Client: native` recibe refresh en JSON sin cookie.
- Cinco fallos consecutivos bloquean el acceso 15 minutos. Un bloqueo vencido reinicia
  el conteo; el acceso correcto limpia fallos y guarda último acceso. El bloqueo de fila
  evita perder incrementos concurrentes y detecta una contraseña cambiada mientras
  se verificaba. El error se lanza después del COMMIT para conservar los fallos.
  Un correo desconocido también ejecuta verificación Argon2 sobre un hash ficticio.
- La llave JWT local se genera aleatoriamente solo cuando está vacía, dentro del `.env`
  ignorado. No se imprime ni se guarda en otro archivo. Las pruebas usan una llave
  sintética y conexiones limitadas a `nucleo_test`.
- T1.5e implementará el uso y revocación del refresh, y T1.5f conectará la guardia JWT
  con la comprobación transaccional de sesión y GET /me. Emitir tokens todavía no
  habilita endpoints de negocio sin esa guardia. T1.6 añadirá autorización global.
- La cuarta migración fija además `pg_temp` al final del search_path de la función
  privilegiada. Se conserva la tercera ya aplicada y se sigue la guía oficial de
  [funciones SECURITY DEFINER de PostgreSQL 18](https://www.postgresql.org/docs/18/sql-createfunction.html#SQL-CREATEFUNCTION-SECURITY).

## 2026-10-16 · Registro y verificación (T1.5c)

- El registro es público y crea atómicamente usuario, empresa, membresía dueña,
  suscripción Gratis, uso inicial, almacén, cuatro series, cinco etapas, tres plantillas,
  consentimiento principal y token de verificación de 24 horas. Los valores iniciales
  están en `registro-defaults.json`; precios, límites y permisos se leen de las tablas.
  Etapas/plantillas se preparan para planes posteriores; sus endpoints deberán seguir
  exigiendo `crm_avanzado` en T5.1. El plan Gratis no obtiene esa capacidad por registrarse.
- Un bloqueo transaccional por correo normalizado impide altas simultáneas duplicadas.
  La respuesta 202 no revela si el correo existía y nunca contiene identificadores,
  hashes o tokens. La contraseña se calcula antes de adquirir la transacción.
- Los documentos se consultan antes de aceptar, y una versión distinta responde 409.
  Avisos integral/simplificado se siembran sin sobrescribir versiones existentes.
  La aceptación de términos incluye el contrato de encargo mostrado con la misma versión.
  La empresa guarda versión/fecha y el consentimiento referencia el aviso integral.
- Todos los textos legales llevan `BORRADOR: requiere revisión de un abogado`. Faltan
  datos reales del prestador y la revisión jurídica de T8.4: estas rutas rechazan
  producción; health continúa disponible. Referencia consultada el 16 de octubre de 2026:
  [texto de la LFPDPPP de la Cámara de Diputados](https://www.diputados.gob.mx/LeyesBiblio/pdf/LFPDPPP.pdf),
  artículos 14 a 16. No se afirma cumplimiento legal ni se inventan contactos del prestador.
- La verificación consume SHA-256 mediante `UPDATE ... RETURNING` con expiración,
  tipo y consumo/revocación; verificar usuario y consumir el enlace se confirman juntos.
  El enlace usa un fragmento para evitar enviarlo como consulta en la navegación inicial.
- En esta etapa el Mailer escribe localmente dentro de la transacción: una falla de
  escritura revierte el alta. Un archivo escrito antes de un fallo excepcional de COMMIT
  puede contener un enlace inválido. Antes de correo externo, preparar entrega con
  reintentos y compensación; no introducir esperas de SMTP dentro de esta transacción.
- Las rutas de registro/verificación tienen límites de 5/10 peticiones por minuto e IP.
  La cobertura del modelo público excluye explícitamente `auth_token` y comprueba que
  nunca se publique; la prueba completa detectó esta distinción pendiente tras T1.5b.

## 2026-10-16 · Persistencia del registro (T1.5b)

- Se agrega una segunda migración, sin modificar la inicial aplicada: `auth_token`
  guarda solo SHA-256, tipo, expiración y marcas de consumo/revocación. Es global como
  `usuario` y `sesion`; las credenciales nunca son recursos sincronizables ni respuestas públicas.
  `sesion.usada_en` distingue la rotación del cierre y exige revocación simultánea.
- Se adelantan exclusivamente `almacen`, `serie_folio`, `pipeline_etapa`,
  `plantilla_mensaje`, `aviso_privacidad_version` y el consentimiento de usuarios:
  T1.5 necesita crear esos datos durante el registro. Sus módulos, endpoints y demás
  tablas siguen pendientes en sus tareas originales. Hay un solo almacén principal
  activo por empresa; folios empiezan en cero y las series no aceptan negativos.
- Las cinco tablas E nuevas usan el mismo RLS forzado, autores compuestos y trigger
  de versión existente. Los avisos EN permiten leer versiones globales pero la API
  solo puede escribir las propias. Las versiones globales no se duplican con empresa nula.
  Un trigger rechaza consentimientos ligados al aviso privado de otra empresa.
- Etapa del modelo: `consentimiento.usuario_id` es obligatorio y una FK compuesta a
  membresía impide aceptar por una persona ajena. `cliente_id` todavía no existe porque
  su tabla llega en T4.2. Al incorporar consentimientos de clientes en T8.4, agregar
  esa FK, hacer opcional usuario y exigir exactamente uno de ambos, conservando las filas.
  No se dejan columnas con referencias sin verificar. Los esquemas públicos de shared
  ya describen la forma final; la conversión HTTP de T1.5c incluirá cliente nulo.
- No se insertan textos legales ni usuarios con esta migración. T1.5c incorporará
  documentos de registro versionados y marcados como borradores para revisión jurídica.

## 2026-10-16 · Fundamentos de autenticación (T1.5a)

- Se fija `@nestjs/jwt` 11.0.2: la 12.0.3 estable es ESM y falló en Jest con Node
  22.20.0. La última 11.x conserva compatibilidad con la API CommonJS existente.
- `@node-rs/argon2` 2.2.2 usa su binario precompilado de Windows. Argon2id se
  configura con 64 MiB, tres pasadas, un hilo y salida de 32 bytes; cada hash usa sal propia.
- JWT usa HS256, emisor y destinatario fijos, duración de 900 segundos y los claims
  `sub`, `emp`, `mem`, `rol`, `sid`. `sid` permite consultar la revocación de la sesión.
  La verificación comprueba firma, algoritmo, fechas y estructura estricta antes de
  producir una identidad. T1.5d conectará la guardia y comprobará sesión/membresía.
- `JWT_ACCESS_SECRET` admite únicamente 32 bytes en hexadecimal, sin llave por omisión.
  Su ausencia permite health/worker, pero impide firmar o verificar accesos. Cada entorno
  deberá generar su propia llave y conservarla solo en su archivo ignorado.
- El contrato Mailer tiene un adaptador local que guarda el contenido en `tmp/correos/`
  y escribe en consola únicamente un identificador y mensaje fijo. Registrar destinatario
  o enlaces de recuperación contradiría la prohibición de datos personales/tokens en logs.
  El adaptador rechaza producción; el transporte SMTP se conectará antes de habilitar
  allí el registro. Windows aplica sus permisos del directorio; los modos de archivo
  también restringen acceso en sistemas POSIX.
- Referencias: [tipos oficiales de Argon2](https://github.com/napi-rs/node-rs/blob/main/packages/argon2/index.d.ts)
  y [API oficial de JWT](https://github.com/nestjs/jwt/blob/master/README.md).

## Plantilla

- Fecha:
- Decisión:
- Motivo:
- Alternativa considerada:
- Verificación:

## 2026-10-15: preparación sobre el repositorio existente

- Decisión: conservar `main` y el commit inicial del usuario. No agregar remotos ni publicar.
- Motivo: el repositorio ya estaba inicializado; no es necesario recrearlo.
- Alternativa: reiniciar Git; descartada porque perdería historial.
- Verificación: T0.1 en `d14c8c4`, instalación correcta y árbol limpio tras el commit.

## 2026-10-15: orden de preparación y referencias de commits

- Decisión: crear seguimiento mínimo en T0.1 y completar la tabla en T0.2.
  Hasta T0.4, lint/typecheck/test son delegadores a paquetes todavía inexistentes;
  no se presentan como análisis estático o pruebas de producto.
- Motivo: el prompt exige estas verificaciones antes de crear sus herramientas.
  Se validan instalación, JSON y estructura durante la preparación.
- Alternativa: implementar T0.4 antes de tiempo; descartada para respetar el orden.
- Decisión: el cierre de una tarea referencia su etiqueta única `[Tn.n]`;
  la siguiente actualización añade el hash definitivo. Un commit no puede contener su propio hash.
- Motivo: conservar un commit por tarea y referencias verificables mediante `git log --grep`.
- Verificación: historial local y `docs/PROGRESO.md`.

## 2026-10-15: extracción literal del prompt

- Decisión: `scripts/split-prompt.mjs` extrae las secciones sin reescribirlas.
  Las copias literales se excluyen del formateador desde T0.4.
- Motivo: T0.2 pide conservar literalmente las instrucciones y el modelo.
- Alternativa: resumir o reformatear; descartada por pérdida de fidelidad.

## 2026-10-15: entorno confirmado (T0.3)

- Windows x64; Node 22.20.0; pnpm 11.25.0; Git 2.55.0.windows.5; Ionic CLI 7.2.1.
- PostgreSQL 18.6 accesible en localhost:5432; consulta de versión de solo lectura.
- La credencial proporcionada se guardó únicamente en .env, ignorado por Git.
- pg 8.23.1 fijado tras consultar el registro; conexión según https://node-postgres.com/features/connecting.
- No fue necesario instalar ni actualizar herramientas globales.
- Verificación: pnpm check:env termina con código 0. No faltan credenciales para T0.5.

## 2026-10-15: herramientas de calidad compatibles (T0.4)

- TypeScript 6.0.3 es la última estable compatible con typescript-eslint 8.71.2 (requiere <6.1); se descartó 7.0.2 por incompatibilidad declarada.
- Tipos de Node fijados a la rama 22 del runtime instalado. ESLint 10.12.0, Prettier 3.9.10 y lint-staged 17.6.0 con versiones exactas.
- pnpm 11 lee saveExact y engineStrict desde pnpm-workspace.yaml; .npmrc se conserva según el prompt. Se corrigieron los rangos iniciales y el lockfile. Documentación: https://pnpm.io/settings.
- simple-git-hooks instala el pre-commit portable. Solo se aprobó su script de instalación.
- Las reglas Angular se incorporan al crear la app en T2.1: aún no hay archivos Angular.
- ESLint: https://typescript-eslint.io/getting-started/. Formato: https://prettier.io/docs/install.

- El hook invoca lint-staged mediante Node directamente: el pnpm.cmd del entorno no está disponible como comando pnpm en el intérprete de Git para Windows. Se conserva el hook activo y se verifica al crear el commit.

## 2026-10-15: preparación segura de PostgreSQL (T0.5)

- Se limita la preparación a localhost:5432 y a nucleo_dev/nucleo_test. La conexión administrativa a postgres solo administra roles y creación de bases; no modifica sus tablas.
- Los roles existentes incompatibles se rechazan en lugar de cambiar sus credenciales o privilegios silenciosamente. Los nombres destinados a Núcleo estaban libres antes de ejecutar la preparación.
- nucleo_app recibe SELECT/INSERT/UPDATE/DELETE y acceso a secuencias, nunca TRUNCATE ni propiedad de tablas. Los permisos por omisión corresponden a objetos futuros creados por nucleo_migrator.
- Referencias oficiales: https://www.postgresql.org/docs/18/sql-createrole.html y https://www.postgresql.org/docs/18/sql-alterdefaultprivileges.html.

- Verificación real: db:setup ejecutado dos veces, ambas correctas; hash del contenido .env idéntico tras la segunda ejecución. db:check confirma las cuatro conexiones, propietarios, ausencia de privilegios/membresías, extensiones y UUID v7.
- Prueba transaccional en nucleo_test: tabla creada como migrator, CRUD como app permitido; CREATE TABLE y TRUNCATE como app rechazados con 42501. ROLLBACK final sin tablas ni filas de prueba persistidas.
- Diez pruebas de herramientas aprobadas, incluidas cinco para validar los destinos y ocultar credenciales.

## 2026-10-15: integración continua y plantillas (T0.6)

- CI instala desde el lockfile y usa PostgreSQL 18 efímero con credenciales sintéticas exclusivas del job. Las credenciales locales no se suben.
- Las acciones se fijan por SHA a versiones oficiales verificadas; Dependabot propone actualizaciones.
- Despliegues disponibles solo como plantillas workflow_dispatch con trabajos deshabilitados; no se configuraron servidores, remotos ni publicación.
- La verificación local cubre sintaxis YAML y las mismas comprobaciones de código; una ejecución real en GitHub queda pendiente hasta que el usuario suba el repositorio.

## 2026-10-15: plantillas de infraestructura (T0.7)

- Docker no está instalado: se validaron sintaxis YAML con Prettier, shell con bash -n y revisión manual de puertos/redes/variables. No se afirma que se hayan construido o ejecutado contenedores.
- PostgreSQL 18 monta /var/lib/postgresql según su imagen oficial. Solo Caddy publica puertos; API y worker usan nucleo_app, sin credenciales de migración o administración.
- Dockerfile multietapa usa pnpm deploy --legacy --prod (opción verificada con --help) y USER node. API/PWA todavía no existen; verificar construcción tras T1.2/T2.1.
- Respaldo con pg_dump y restic, sin eliminación automática. Restauración y tiempos reales quedan para T9.5. No se desplegó nada.

## 2026-10-15: paquete compartido, primera parte (T1.1a)

- T1.1 se divide en T1.1a (reglas y utilidades) y T1.1b (esquemas). La tarea principal no se considera terminada hasta completar ambas.
- Dinero recibido y devuelto como cadenas decimales, Decimal.clone de precisión 40, half-up y límites NUMERIC14,2/14,3. Los totales siempre se recalculan.
- descuento_pct usa porcentaje 0..100 con cuatro decimales; al persistir necesita NUMERIC(7,4), mientras las tasas fraccionales usan NUMERIC(6,4). Exento conserva indicador propio con tasa cero.
- RFC solo valida estructura y fecha de manera local; no confirma inscripción ante el SAT ni calcula situación fiscal.
- tsup 8.5.1 falló generando declaraciones con TypeScript 6 por baseUrl interno obsoleto. tsup 9.0.0 estable compatible resolvió el fallo; la selección explícita añadió una excepción de antigüedad para esa versión en pnpm-workspace.yaml. No hay rangos de versiones.
- Referencias: https://mikemcl.github.io/decimal.js/, https://github.com/uuidjs/uuid, https://github.com/catamphetamine/libphonenumber-js y https://zod.dev/api.
- Verificación: 48 pruebas compartidas y 10 de scripts; compilación ESM/CommonJS y consumo real de ambas salidas.

## 2026-10-15: contratos compartidos (T1.1b)

- Los 61 esquemas de entidad describen respuestas públicas, no filas internas completas. Se excluyen hashes, tokens, secretos MFA, claves push y rutas privadas; la API debe seleccionar explícitamente los campos de salida.
- Los cuerpos de escritura usan objetos estrictos sin empresa, autoría o importes calculados. El manejador recalcula, comprueba permisos y aplica el contexto de sesión; los esquemas no reemplazan RLS.
- El modelo global de usuario carece de version. Se conserva esa estructura y el contrato de perfil no inventa una columna; al implementar su endpoint debe definirse control de concurrencia con actualizado_en o una migración explícita. Las entidades de negocio sí exigen version al editar.
- El JSON de los contratos se prevalida iterativamente con límites de profundidad y tamaño: Zod por sí solo lanza RangeError ante un JSON pequeño con miles de niveles. La prueba reproduce ese caso y comprueba el rechazo controlado.
- Sync dispone de sobres de entrada y salida; los datos de cada operación se validarán con el manejador correspondiente en T3.2. Una actualización del pull exige datos, y una base_version presente debe empezar en 1.
- Referencia del contrato y refinamientos: https://zod.dev/api.

- Verificación de T1.1b: 194 pruebas del paquete y 10 de scripts aprobadas; lint, typecheck, detector de emojis, build y consumo ESM/CommonJS correctos. No se han creado tablas de negocio por adelantado.

## 2026-10-15: arranque del API (T1.2a)

- T1.2 se divide en arranque/configuración (T1.2a) y seguridad HTTP/observabilidad (T1.2b), con cierre y commit independiente.
- Se fija NestJS 11.2.7, última rama estable compatible con Node 22.20 y Jest. NestJS 12 requiere Node 24.9 o posterior para Jest según https://docs.nestjs.com/migration-guide. Se conserva el runtime instalado y CommonJS; no se instala otro CLI global.
- Config 4.0.4 usa validate con Zod y skipProcessEnv para exponer solo variables seleccionadas. No carga .env en pruebas o producción. Todavía no se exigen llaves JWT ni acceso a la base, que corresponden a T1.3/T1.5.
- Jest 30.5.2 y ts-jest 29.4.15 declaran compatibilidad con TypeScript 6. isolatedModules evita el uso incompatible de transformación NodeNext; typecheck completo se ejecuta por separado.
- Se revisaron y habilitaron los scripts de @parcel/watcher y unrs-resolver para los binarios precompilados de las herramientas de prueba. pnpm añadió excepción de antigüedad para la versión estable explícita de ts-jest. La segunda instalación congelada terminó correctamente.
- Arranque manual de pnpm dev:api confirmado con HTTP 200 en /api/v1/health; cierre con Ctrl+C y puerto 3000 liberado. worker:api compila e inicializa sin publicar HTTP; todavía no hay colas (T7.2).
- Las pruebas HTTP necesitan permiso de loopback fuera del sandbox local: fallaron con EACCES dentro y aprobaron al ejecutarlas con ese permiso. No se alteró el alcance de red de la aplicación.
- Referencias: https://docs.nestjs.com/v11/techniques/configuration, https://docs.nestjs.com/v11/fundamentals/testing, https://docs.nestjs.com/standalone-applications y https://kulshekhar.github.io/ts-jest/.

## 2026-10-16: seguridad HTTP y observabilidad (T1.2b)

- Se retoma el trabajo sin commit de la sesión anterior y se completa la segunda parte
  de T1.2. Se conservan las versiones exactas instaladas: nestjs-pino 5.3.1, Pino 10.4.0,
  pino-http 11.0.0, Swagger 11.4.7, throttler 6.7.1, nestjs-zod 5.5.0, nestjs-cls 7.0.1
  y Helmet 8.3.0. nestjs-cls queda preparado para el contexto transaccional de T1.4.
- Los registros HTTP usan serializadores que seleccionan campos técnicos, mensajes fijos
  y eliminación de campos sensibles. No se registra IP en esta etapa; la truncada de la
  bitácora corresponde a T1.8. Los errores internos se registran sin su mensaje ni traza.
  Un hook impide que Pino copie automáticamente `error.message` al campo `msg` antes de
  aplicar el serializador; se prueba tanto el error directo como el estructurado.
- El filtro global normaliza códigos y estados, y solo admite detalles explícitos de
  `ProblemException` escritos por el servidor. Las extensiones de límites se validan
  con el contrato compartido. Los errores del analizador JSON también se normalizan.
- La CSP permite únicamente scripts propios. Swagger genera estilos en línea: se admite
  `unsafe-inline` solo en estilos y solo en desarrollo, sin relajar scripts. Producción
  y pruebas conservan CSP sin esa excepción y no sirven Swagger ni su especificación.
  HSTS solo se envía en producción.
- CORS se limita a los dos orígenes de Capacitor; la PWA usa el mismo origen. Incluye
  PUT para la configuración de cobranza. El cuerpo JSON se limita a 256 KiB y CORS se
  aplica antes del analizador para permitir leer los errores desde los orígenes nativos.
- Throttler limita inicialmente por IP y manejador, con almacenamiento en memoria por
  proceso (120/minuto); los límites por usuario y acceso se completarán en T1.5/T1.6.
  No se habilita confianza indiscriminada en proxies. Antes de desplegar detrás de Caddy,
  T9.4 debe comprobar las IP de proxies autorizadas y su configuración de encabezados.
- Jest transforma únicamente el UUID ESM que llega por el paquete compartido, conservando
  CommonJS en la API y Node 22. Se deshabilita el script de telemetría de `@scarf/scarf`.
  La instalación congelada y sin red termina correctamente.
- Verificación: 147 pruebas API aprobadas, incluidas solicitudes reales de Supertest
  para CORS, CSP/HSTS, validación y serialización Zod, errores, límite 429 y privacidad de
  registros. Arranque manual con `pnpm dev:api`: health, Swagger, OpenAPI y recursos JS/CSS
  devuelven 200. Las pruebas HTTP se ejecutaron con permiso de loopback; el sandbox
  restringido devuelve EACCES. No se publicó ningún servicio fuera del equipo.
- Referencias oficiales: [Helmet](https://helmet.js.org/),
  [límites en NestJS 11](https://docs.nestjs.com/v11/security/rate-limiting),
  [Swagger](https://docs.nestjs.com/openapi/introduction),
  [nestjs-pino](https://github.com/iamolegga/nestjs-pino) y
  [nestjs-zod](https://github.com/BenLorantfy/nestjs-zod).

## 2026-10-16: esquema Prisma inicial (T1.3a)

- T1.3 se divide en tres commits: Prisma/esquema (a), migración SQL y pruebas reales
  de PostgreSQL (b), y siembra/conexión de la API/CI (c). El cierre de la tarea principal
  requiere las tres partes.
- Se fija Prisma, su cliente y adapter-pg en 7.10.1: última estable de la rama 7 en el
  registro consultado; la etiqueta latest apunta a una versión candidata de la rama 8.
  Los tres paquetes son compatibles con Node 22.20. Se conserva CommonJS mediante
  `moduleFormat = "cjs"` e imports `.js` del generador `prisma-client`.
- El esquema incluye los grupos A/B, archivo y únicamente los tres catálogos exigidos
  por la siembra: unidad_medida, impuesto y metodo_pago. No se adelantan tablas de CRM,
  documentos, inventario ni privacidad. UsoEmpresa conserva su llave primaria compuesta
  y añade el id/columnas comunes requeridos por los contratos existentes.
- Las relaciones entre tablas de negocio usan llaves compuestas con empresa; el logo
  también referencia `(empresa.id, logo_archivo_id)` para impedir archivos de otro negocio.
  Las sesiones vinculan dispositivo y usuario mediante una llave compuesta adicional.
- Las restricciones CHECK, unicidad de filas del sistema, índices parciales, triggers y
  políticas RLS se administran en SQL (T1.3b). No se sustituyen por validaciones del cliente.
- El cliente generado se ignora en Git, lint, formato y detector de emojis porque es
  código de un tercero; permanece sujeto a la compilación de TypeScript. Solo se aprueban
  los scripts revisados del motor de Prisma y su comprobación de runtime. Las excepciones
  de antigüedad que agregó pnpm corresponden a las versiones estables elegidas.
- La herramienta Node no pasa conexiones por argumentos, no entrega DATABASE_ADMIN_URL
  ni DATABASE_URL al CLI y no refleja su salida, que puede incluir conexiones en errores.
  Generar/validar/formatear no cargan credenciales ni necesitan una base. Migrar usa el
  rol nucleo_migrator y una lista cerrada de las dos bases locales; no hay reset ni shadow.
- Referencias oficiales:
  [generador de Prisma 7](https://www.prisma.io/docs/orm/v7/prisma-schema/overview/generators),
  [configuración de Prisma 7](https://www.prisma.io/docs/orm/v7/reference/prisma-config-reference).

## 2026-10-16: migración inicial y aislamiento desde la creación (T1.3b)

- La migración inicial conserva el SQL estructural generado por Prisma y añade CHECK,
  índices parciales, funciones y políticas propias. Se ejecuta en una transacción;
  no se usa migrate dev, shadow database, db push ni reset. Las credenciales del migrador
  se validan antes de conectar y nunca se pasan como argumentos del proceso.
- `habilitar_rls(regclass)` se adelanta desde T1.4 para que ninguna tabla de negocio
  quede abierta entre tareas. Exige tabla ordinaria de public y empresa_id UUID obligatorio,
  es repetible y usa seguridad de invocador. La API no tiene permiso para ejecutarla.
  T1.4 completará el contexto transaccional de NestJS; no se considera cerrada todavía.
- Las siete tablas E y empresa tienen aislamiento forzado incluso para su dueño. Rol
  e impuesto permiten leer el sistema y modificar únicamente la empresa vigente;
  nucleo_migrator tiene una política explícita para sembrar esas filas del sistema,
  sin BYPASSRLS. Los catálogos globales son de solo consulta para nucleo_app.
- RolPermiso necesita filtrar según la visibilidad del rol que referencia: aunque el
  modelo lo clasifica G, sus roles admiten empresa. Se añade RLS de lectura para impedir
  que una asignación de permiso revele un rol de otro negocio; solo migrator escribe.
  La alternativa sin política filtraría esa relación al incorporar roles privados.
- PostgreSQL no considera iguales dos valores NULL en una llave única normal. Los índices
  de rol e impuesto usan NULLS NOT DISTINCT para impedir claves del sistema duplicadas.
  Prisma no representa esta opción, ni los CHECK/RLS/triggers: deben conservarse y
  revisarse explícitamente en las siguientes migraciones SQL.
- La relación de un rol privado con membresía/invitación se verifica con un trigger:
  una llave compuesta normal impediría usar los roles globales con empresa nula. Las
  relaciones estrictamente empresariales sí usan llaves compuestas. Las sesiones
  verifican que el dispositivo pertenezca al mismo usuario mediante otra llave compuesta.
- Los ajustes de capacidad usan valor 0/1; los de límite usan un máximo no negativo o
  NULL (ilimitado). Exento conserva tasa NULL y los demás impuestos una tasa fraccional.
  El trigger de versión ignora cualquier versión/fecha enviada y usa OLD.version + 1.
- Verificación: ejecución previa completa con ROLLBACK en nucleo_test; después se
  aplicó la migración dos veces en cada base y no se recrearon objetos. Diez pruebas
  reales demuestran aislamiento de SELECT/INSERT/UPDATE/DELETE, ausencia de contexto,
  llaves compuestas, roles privados, RLS forzada, UUID v7 y restricciones. Cada prueba
  revierte sus datos. No se ha sembrado ni conectado la API a la base todavía.
- Referencias: [políticas de PostgreSQL 18](https://www.postgresql.org/docs/18/sql-createpolicy.html)
  y [restricciones de tablas](https://www.postgresql.org/docs/18/sql-createtable.html).

## 2026-10-16: siembra y cliente real de la API (T1.3c)

- La semilla declarativa inicial vive en JSON versionado y escribe transaccionalmente
  como nucleo_migrator con bloqueo de ejecución concurrente. Los importes son cadenas
  decimales, los límites NULL representan ilimitados y los derechos se consultarán de
  las tablas. ON CONFLICT DO NOTHING conserva identificadores y ajustes administrativos;
  los cambios posteriores requieren una migración explícita, sin restablecer precios
  o permisos al reiniciar ni al volver a sembrar.
- Se crean los cuatro planes con sus precios/límites/capacidades del prompt, cuatro
  roles, 21 permisos, seis unidades, cuatro impuestos y seis métodos de pago. Los
  supuestos de productos/clientes/almacenamiento siguen siendo los indicados por el
  prompt. No se activan periodos de prueba nuevos: dias_prueba conserva el valor 0
  del esquema hasta que se defina una oferta. MFA y cobros de suscripción siguen vacíos.
- La matriz pide que Contador consulte ventas/cobros sin modificarlos, pero los permisos
  originales solo distinguían acciones de escritura. Se agregan ventas.ver y cobranza.ver
  al contrato y a la siembra; asignar cotizar/emitir/cobrar a Contador sería inseguro.
  El vendedor empieza con alcance propio y sin cobrar, por ser opciones configurables.
  Los filtros de campos de caja y las guardias por permiso/capacidad siguen en T1.6;
  sembrar estos registros no sustituye su comprobación en cada endpoint.
- PrismaService usa adapter-pg, un pool limitado y un cliente por contexto con apertura
  diferida y cierre al destruirlo. No registra consultas, parámetros ni errores crudos.
  DATABASE_URL se valida con Zod y solo admite nucleo_app con bases conocidas de Núcleo;
  en modo test se exige nucleo_test. El health del proceso permanece independiente de
  PostgreSQL. Todavía no existen endpoints autenticados de negocio; el contexto por
  petición se implementa en T1.4 antes de agregarlos.
- Los comandos raíz preparan shared y el cliente generado antes de tipos/pruebas/build,
  y las pruebas de base compilan la API antes de cargarla. Se habilita la sintaxis de
  decoradores en el chequeo de scripts para comprobar las referencias a tipos NestJS
  de la integración, manteniendo strict. La plantilla Docker genera el cliente antes
  de compilar; Docker sigue sin estar disponible localmente y no se afirma su ejecución.
- CI queda configurada para migrar bases vacías, repetir la migración, sembrar ambas
  y probar la API/Prisma/RLS con PostgreSQL 18. La ejecución de GitHub Actions sigue
  pendiente de que el usuario publique el repositorio; no se ha hecho push ni despliegue.
- Verificación: siembra correcta en ambas bases; 15 pruebas reales de PostgreSQL,
  idempotencia, conservación de valores modificados, límites/capacidades y permisos.
  La integración de NestJS usa current_user=nucleo_app, opera con Prisma y revierte
  sus datos sintéticos. Pasan además 156 pruebas API, 194 shared y 12 de scripts.
  Instalación congelada sin red, lint, tipos, detector de emojis y compilación correctos.

## 2026-10-16: contexto transaccional por empresa (T1.4)

- Se conserva la función SQL y RLS ya verificadas en T1.3b, sin reescribir la migración
  aplicada. nestjs-cls inicia un almacén por petición; TenantContext mantiene la identidad
  inmutable y el cliente Prisma transaccional en una clave Symbol privada.
- La identidad entra por SESION_AUTENTICADA, otra propiedad Symbol que solo asigna el
  servidor después de verificar el token. Se valida de nuevo su forma y UUID v7. No se
  leen cuerpo, rutas ni cabeceras para seleccionar empresa. La guardia JWT se completa
  en T1.5/T1.6; no se agrega autenticación simulada a la aplicación.
- TenantInterceptor se suscribe al controlador dentro de una transacción interactiva y
  ejecuta primero set_config parametrizado con alcance local. Se registra antes del
  serializador Zod para que una respuesta inválida también provoque ROLLBACK. La respuesta
  se entrega después de confirmar. Sin identidad no se abre una transacción empresarial.
- Las operaciones anidadas reutilizan el mismo cliente solo si coinciden empresa,
  membresía, usuario y rol. Cambiar la identidad se rechaza. Al terminar, incluso por
  error, se borra el contexto para impedir que trabajo asíncrono heredado acceda al
  cliente ya cerrado. Los trabajos por empresa pueden abrir su contexto explícitamente.
- Los máximos iniciales son 5 segundos para adquirir conexión y 15 para la transacción;
  no se deben realizar esperas externas largas dentro de ella. Estos endpoints REST
  devuelven un resultado finito; una transmisión continua necesitará tratamiento propio.
- Orden de NestJS para T1.6: las guardias se ejecutan antes de los interceptores.
  Las comprobaciones de membresía/plan que necesiten datos empresariales deberán
  coordinarse dentro de esta transacción antes de invocar el controlador, sin abrir
  transacciones adicionales ni consultar con el cliente base fuera del contexto.
- Verificación: 170 pruebas API y 23 pruebas reales de PostgreSQL/HTTP, además de 194
  shared y 12 de scripts. Se prueban dos empresas, falsificación por cuerpo/cabeceras,
  ausencia de sesión, concurrencia, transacción anidada, rollback por error y por salida
  inválida, y devolución de conexiones al pool sin conservar empresa. Las pruebas HTTP
  crean identidades sintéticas y eliminan exactamente sus empresas y usuario al terminar.
- Referencias: [contexto HTTP con CLS](https://papooch.github.io/nestjs-cls/setting-up-cls-context/using-a-middleware),
  [API de ClsService](https://papooch.github.io/nestjs-cls/api/service-interface) y
  [transacciones Prisma 7](https://www.prisma.io/docs/orm/v7/prisma-client/queries/transactions).

## 2026-10-21 · PDF de pedido (T6.3h1)

La plantilla de pedido reutiliza el diseño de ventas y el cálculo validado de
partidas, sin cambiar la salida de cotización. Incluye estado y entrega estimada.
Las notas de pedido, motivos internos, identificadores y costos se excluyen del
contrato que se comparte. Un pedido cancelado indica expresamente No surtir.
La capacidad cotizacion_pdf habilita los PDF comerciales; no se agrega una
capacidad fija ni se cambian los planes sembrados.

## 2026-10-21 · Vista previa PDF local (T6.2c2)

PDF.js 6.4.299, compatible con Node instalado y verificado en npm y la
documentación oficial de Mozilla, se importa dinámicamente. El worker se copia
del mismo paquete al origen propio y el service worker lo guarda solo al usarlo.
El visor recibe bytes privados en memoria, sin URL pública, CDN ni servicios
externos. Desactiva formularios, anotaciones, fuentes externas y WebAssembly.
Los glifos se dibujan con rutas: no requiere ampliar font-src ni habilitar eval.
Cambiar página cancela el render anterior; cerrar destruye el worker.
Referencia: https://mozilla.github.io/pdf.js/api/draft/module-pdfjsLib.html

## 2026-10-21 · Datos del cliente en PDF de Caja (T6.2e1)

Caja puede descargar notas de venta autorizadas, pero el PDF incluye solo el
nombre del cliente. La consulta no selecciona su RFC ni razón social; respeta
la proyección operativa del rol. Los costos e identificadores se excluyen para
todos los roles. Dueño, Vendedor y Contador conservan su consulta autorizada.

## 2026-10-21 · PDF de captura local (T6.2d1 y T6.2d2)

La captura actual puede proyectarse a Borrador local sin guardar ni asignar
folio oficial. No sustituye los borradores persistentes ni sync de T6.1e.
Se requiere la misma identidad, permiso de captura y capacidad cotizacion_pdf
antes y después de generar. Al cambiar sesión se descarta el resultado.
El formulario prepara pdfmake, el visor y dos fuentes Roboto del propio origen
solo cuando el plan lo permite. Son recursos estáticos diferidos; no hay datos
comerciales en cachés HTTP. La PWA los conserva con sus grupos técnicos lazy.
Una cabecera de captura cargada conserva el nombre del cliente validado por id;
no se comparten notas internas ni costos. El PDF queda en memoria hasta cerrar.

## 2026-10-21 · Programación mínima de vencimientos (T6.1d2a)

- Se divide T6.1d2 en cinco entregas: persistencia técnica, servicio RLS,
  despacho diario, worker y pruebas integrales. T6.1e conserva el alcance de sync.
- No existe todavía una conexión de sistema para recorrer empresas. En lugar de
  agregar credenciales o ampliar RLS, se extiende la infraestructura global de
  nucleo_jobs con una proyección de empresa_id y dos marcas de programación.
  El rol nucleo_app solo puede leer/actualizar esa proyección; no crearla,
  borrarla ni consultar datos comerciales sin fijar la empresa.
- Un trigger de privilegios acotados registra NEW.id al crear el negocio y
  reactiva la revisión al cambiar zona/estado. La copia inicial usa una política
  exclusiva del migrador que desaparece dentro de la misma transacción.
  No hay nombres, contactos, documentos ni zona horaria en la proyección global.
- El despacho abrirá una transacción por empresa bajo RLS, publicará el trabajo
  y registrará auditoría automática en esa misma transacción. El vencimiento
  usará actor nulo, sin atribuir cambios automáticos a una persona.
- Se conserva pg-boss sin cron, migración automática ni privilegios de CREATE.
  La cola cotizaciones_vencer tiene cinco reintentos y vencimiento de 120 segundos.

## 2026-10-21 · Vencimiento bajo RLS (T6.1d2b)

- El mantenimiento automático no representa una edición de una persona: usa
  nucleo_app, fija app.empresa_id dentro de cada transacción y deja el actor nulo.
  No requiere suplantar una membresía ni concede permisos a vendedores o caja.
- Solo empresas activas y cotizaciones enviadas, no eliminadas, con vigencia
  estrictamente anterior al día local del servidor. La comparación se hace en
  PostgreSQL con la zona de la empresa; no se toma una fecha del payload.
- Se conserva la vigencia durante todo su día. Los documentos sin vigencia y los
  estados borrador/aceptada/rechazada/convertida no cambian. Este mantenimiento
  conserva el estado correcto incluso si el plan perdió ventas o es de consulta;
  no crea ventas ni elimina datos al bajar de plan.
- Cada lote bloquea hasta 200 documentos con SKIP LOCKED, cambia el estado y
  registra auditoría y actividad en la misma transacción. El trigger existente
  incrementa versión/actualizado_en, preparando su lectura posterior en sync.
  Una repetición no vuelve a cambiar la versión ni duplica actividad/auditoría.
  Partidas, totales, folios y marcas de envío se conservan.

## 2026-10-21 · Despacho diario atómico (T6.1d2c)

- Se seleccionan hasta 50 identificadores técnicos pendientes, ordenados por
  revisión. Cada uno se procesa en su propia transacción RLS, con bloqueo de su
  marca y SKIP LOCKED para permitir varias instancias sin duplicar publicaciones.
- Publicar en pg-boss, registrar la auditoría de revisión y avanzar la próxima
  medianoche local son atómicos mediante fromPrisma. Cualquier fallo revierte
  también el trabajo. Si el proceso estuvo detenido, la marca vencida recupera
  la revisión al arrancar; no necesita reproducir todos los días omitidos.
- La próxima medianoche se calcula en el calendario de PostgreSQL, sin sumar
  24 horas al instante. Se verificó el día de 25 horas de Tijuana con diez
  despachos concurrentes y una sola publicación.
- Una empresa inactiva no publica trabajos; se revisa de nuevo al día siguiente.
  Cambiar estado o zona reactiva inmediatamente la programación por el trigger.
  Un fallo individual queda pendiente y no impide revisar las otras empresas.
  Los registros no contienen identificadores ni errores originales.

## 2026-10-21 · Worker de vencimiento conectado (T6.1d2d)

- WorkerModule consume la nueva cola junto a importaciones, sin abrir HTTP.
  La API no inicia el despachador ni sus temporizadores. Se revisa al arrancar y
  un minuto después de terminar cada ciclo, sin ciclos superpuestos.
- Se conservan las opciones de pg-boss existentes: supervisión de trabajos
  interrumpidos, migraciones y cron deshabilitados, sin CREATE desde aplicación.
  El rol no recibe privilegios adicionales sobre documentos de negocio.
- Cada trabajo procesa hasta diez lotes de 200 con transacciones independientes.
  Si el último lote se llenó, publica una continuación antes de terminar. Un fallo
  al continuar provoca reintento del trabajo original; los lotes confirmados son
  idempotentes. Toda excepción entregada a pg-boss es general y sin datos internos.
- Al cerrar se cancela el temporizador y se espera la revisión activa. El servicio
  de cola conserva el cierre de consumidores ya existente. Se verificó consumo
  real NestJS/PostgreSQL y cierre sin HTTP, además de seis integraciones y las
  364 pruebas API. La regresión persistente ampliada corresponde a d2e.

## 2026-10-21 · Regresión del vencimiento diario (T6.1d2e)

- Veinte integraciones específicas comprueban el consumo NestJS/pg-boss real,
  recuperación de ejecución interrumpida, medianoches de Cancún/México/Tijuana,
  días de 23 y 25 horas, estados finales, snapshots, versiones y aislamiento RLS.
  Cinco consumidores vencen 450 documentos con una sola evidencia por documento.
- Fallos de auditoría o actividad revierten el estado; un fallo después de send
  revierte también el trabajo y la marca. Suspensión, reactivación, cambio de zona,
  revisión atrasada, plan reducido y modo consulta se verifican sin datos reales.
- La regresión de tiempo detectó que diez lotes extremadamente lentos podrían
  alcanzar el vencimiento de 120 segundos. El worker conserva el máximo de diez
  lotes y cede a una continuación al cumplir 60 segundos; una transacción activa
  puede terminar dentro de su plazo de 15 segundos. La prueba simula esa demora.
- Once pruebas unitarias verifican reintentos, privacidad de errores, continuidad,
  aislamiento de fallos y cierre del temporizador. CI descubre las integraciones
  por el patrón existente; se añade test:cotizaciones:vencimiento para verificarlas.
- Cierre: 1711 pruebas generales (718 shared, 594 app, 375 API, 24 scripts),
  183 integraciones pertinentes de base/cotizaciones/importaciones y todos los
  controles en verde. T6.1d/d2 terminan; T6.1 sigue abierta por T6.1e.

## 2026-10-21 · Desglose y contrato de cotizaciones sin conexión (T6.1e1)

- Tras cerrar las cinco entregas de vencimiento, el usuario autoriza veinte más.
  Se registran antes de implementarlas: ocho de contratos/API, datos/vistas e
  integración, con regresiones específicas en T6.1e8 y T6.5n11. Se conservan las
  API y pantallas terminadas; se cambia su fuente a persistencia local por partes.
- cotizacion.crear y cotizacion.actualizar llevan una captura completa con
  cabecera y partidas; los datos de entrada reutilizan las reglas REST estrictas.
  El sobre usa el UUID local y base_version, sin empresa, identidad, estado,
  folio ni totales elegibles por quien envía. Crear requiere base nula; editar,
  la versión oficial conocida. Enviar/aceptar/rechazar siguen siendo acciones
  en línea y no se aceptan como mutaciones de borrador por este manejador.
- La copia de sync reunirá cabecera y partidas en un solo cambio cotizacion.
  Las partidas no se publican ni escriben por separado: evita cabeceras de una
  revisión con partidas de otra, aun cuando una página se interrumpa.
  Las tablas locales existentes se conservan sin cambiar su migración inicial.

## 2026-10-21 · Descarga inicial atómica de cotizaciones (T6.1e6)

- Bootstrap ofrece cotizacion a roles autorizados con ventas.ver/clientes.ver
  y capacidad ventas; Caja no recibe esta entidad. Incluye abiertos y documentos
  emitidos en los últimos noventa días locales, dentro del alcance y la selección
  de clientes descargables del plan. No descarga toda la historia del negocio.
- Cada cambio contiene cabecera, nombre autorizado, partidas y vínculo a nota.
  La cabecera y el cliente permanecen bloqueados mientras se construye la copia;
  una versión que cambió durante la selección obliga a reintentar la descarga.
- Se añade el reconocimiento de esta copia al cliente local en la misma entrega
  que la activa en API. Es compatibilidad del protocolo: las pantallas aún usan
  REST hasta sus tareas y no hay mutaciones locales de cotización activas.
  T6.5n4 conserva las reglas ampliadas de aplicación/retiro y sus regresiones.
- Lint, tipos, compilación de app/API, 595 pruebas app, 375 API y 23 integraciones
  de sync aprobadas. Pull de cotizaciones se incorpora en T6.1e7.

## 2026-10-21 · Pull y alcance de cotizaciones (T6.1e7)

- Pull usa marcas con microsegundos y traslape del motor existente. Incluye
  cambios de cabecera, partidas, nombre/estado del cliente y nota vinculada.
  Bloqueo, anonimización, baja y salida de la ventana histórica envían delete
  sin datos personales. La marca de salida usa la medianoche local del día 91.
- Una nueva revisión interna de alcance cambia únicamente cuando se reasigna
  cliente o vendedor. Su trigger ignora intentos de alterar el contador desde
  aplicación y el serializador lo excluye de todas las respuestas de cotización.
  El contexto firmado de vendedores incorpora esa revisión: una pérdida de
  propiedad obliga a rehacer la descarga, sin revelar ids de documentos ajenos.
  Crear o editar precios/condiciones no invalida el cursor por esta revisión.
- La migración se aplicó y repitió en nucleo_dev/nucleo_test. No se amplían RLS,
  privilegios de negocio ni contratos públicos. Treinta y una integraciones,
  375 pruebas API, lint, tipos, detector y compilación API aprobados.

## 2026-10-21 · Regresión de API de cotizaciones sync (T6.1e8)

- La suite específica tiene 21 casos reales: altas/ediciones, duplicados,
  conflictos, folios concurrentes, permisos, capacidad retirada, autoría con dos
  membresías válidas, UUID coincidente entre empresas y rechazo de datos internos.
  El caso de autoría usa un cambio de empresa autenticado, sin alterar el autor
  inmutable del documento ni desactivar sus triggers.
- Se comprueba rollback de cotización, partidas, operación y folio; retiro por
  bloqueo del cliente; pérdida de alcance; descarga de vencimiento; y nota vinculada
  desde pedido aun cuando no cambia la versión de la cotización origen.
- Cierre: 1735 pruebas generales (741 shared, 595 app, 375 API y 24 scripts),
  199 integraciones de base/cotizaciones/sync/CRM y compilación completa aprobadas.
  Se añade pnpm test:cotizaciones:sync; CI descubre la suite con su patrón actual.
- La API y la lectura compatible están terminadas. Continúan los doce entregables
  de cola, persistencia, vistas y pruebas sin red. No se declara completa la
  persistencia de borradores ni T6.1/T6.2/T6.5 hasta terminar esa integración.

## 2026-10-21 · Copias oficiales y propuestas locales (T6.5n4)

- Una descarga de borrador conserva la propuesta pendiente y guarda aparte su
  copia oficial. Si llega enviada/aceptada/rechazada/vencida/convertida, se muestra
  inmediatamente ese estado y la propuesta íntegra permanece en outbox.
  No se cambia una operación en vuelo ni se adelanta su confirmación.
- Las bajas y restauraciones de igual versión se ordenan por la marca del
  servidor. Una página vieja no puede revivir una cotización retirada.
- Respuestas REST autorizadas pueden adoptar una versión superior sin avanzar
  el cursor de sync. REST no aporta la marca agregada: una respuesta de igual
  versión no reemplaza una copia existente; pull actualiza nombre, partidas o
  nota vinculada que cambien sin aumentar la versión de cabecera.
- La proyección local y sus partidas no cambian el folio/versión oficiales al
  editar. Los opcionales ausentes se serializan como JSON sin convertir importes.
  El nombre local de presentación permanece fuera del sobre enviado a la API.
- 620 pruebas app, lint, tipos, detector y compilación aprobados. Las pantallas
  se conectan después del lector local; todavía no se declaran integradas.

## 2026-10-21 · Capturas de cotización restauradas (T6.5n9)

- Se conecta la excepción de captura en outbox prevista en T3.3: los derechos
  locales vigentes permiten crear y editar borradores de cotización, incluso al
  reabrir sin conexión. AccesoService conserva la prohibición general de escritura
  HTTP desde una sesión local. Enviar, aceptar y convertir siguen requiriendo red
  y una copia oficial sin pendientes.
- El guard y los botones solo anticipan esa autorización; la transacción local
  revalida contexto, época, huella, permisos, modo, cliente y autor. Al reconectar,
  la API reautoriza cada operación con los derechos actuales. Los rechazos conservan
  la propuesta en la cola para revisión; no se inventan tokens ni credenciales.
- El formulario confirma captura y outbox antes de navegar, con revisión local
  para impedir sobrescrituras. Los selectores consultan clientes y productos ya
  descargados. Guardar no depende de una respuesta HTTP ni permite repetir altas
  por una respuesta incierta.
- Al abrir cotizaciones con derechos vigentes se preparan sus vistas de detalle
  y, si puede cotizar, formulario. El service worker mantiene la carga diferida:
  no precarga módulos ajenos al acceso. Esto permite navegar al guardar sin red
  aunque sea la primera captura de ese documento.

## 2026-10-21 · Tamaño de envíos de sincronización (T6.5n10a)

Los lotes se limitan a 200 KiB de JSON en UTF-8, por debajo del límite HTTP de
256 KiB, además del máximo de cincuenta operaciones. Una captura de cotización
se limita a 128 KiB antes de confirmarla localmente. El texto y los importes no
se recortan ni se transforman. Los comprobantes heredados grandes se dividen
conservando op_id y contenido; un cambio individual excesivo queda para revisión
sin bloquear otros registros. Los reintentos de cotización solo se permiten ante
fallos transitorios, tras revalidar derechos, autor, borrador y referencias.

## 2026-10-22 · Integración de alcance y verificación (T6.5n10b)

La actividad automática de una cotización conserva autor nulo. Para alcance propio,
REST y sync comprueban su referencia, cliente y vendedor actual; la lectura local
exige una cotización disponible del mismo cliente. Esto no amplía la visibilidad
de otras actividades con autor nulo. Los cambios del documento actualizan la marca
de descarga. La ficha del cliente admite la copia completa de cotización.

Vitest de la app usa como máximo cuatro trabajadores. Dos ejecuciones completas
agotaron cinco segundos en una prueba anterior de IndexedDB con muchos entornos
jsdom concurrentes. Se limita la competencia de recursos, conservando aislamiento,
tiempos y todas las comprobaciones de las pruebas.

## 2026-10-22 · Cierre de cotizaciones persistentes (T6.5n11)

- La lectura reactiva conserva el detalle validado al concluir un ciclo de sync
  de la misma identidad. Vaciarlo antes de releer podía dejar una confirmación sin
  documento durante un instante. Cambiar identidad, acceso o documento sigue
  limpiando la vista, y un fallo de autorización retira su contenido.
- El cliente de acciones REST puede nacer con la identidad local restaurada,
  pero exige sesión autenticada antes de transferir. Al reconectar continúa con
  la misma identidad; no necesita recrear la página ni habilita HTTP con derechos locales.
- Se guarda únicamente id y nombre comercial de empresa en empresa:pdf para
  imprimir la copia local. No amplía sesion:lectura ni guarda credenciales. Se
  comprueba contexto/capacidad/cliente y se elimina junto con el resto de la base
  al cerrar sesión. El PDF no contiene notas internas, costos ni un folio inventado.
- Los errores desconocidos del almacén usan texto controlado en español y no
  exponen su mensaje técnico. El fallo de espacio inyectado comprueba rollback
  de documento y cola, campos conservados y un segundo intento sin duplicación.
- La PWA prepara vistas de cotización y recursos PDF al usarlos con acceso vigente.
  El E2E reinicia sin red, edita la captura persistida, imprime, reconecta y convierte.
  Los cambios de estado/conversión conservan su requisito de conexión y versión oficial.
- Este bloque no declara terminados pedidos/notas sin conexión ni el botón directo
  de WhatsApp de cotización. T6.3i y T6.5o conservan esos pendientes de forma explícita.

## 2026-10-23 · Detalle persistente de pedidos (T6.3i16)

La lista y el detalle consultan el lector local autorizado. Confirmar, surtir,
cancelar y convertir requieren sesión autenticada, conexión y copia oficial sin
pendientes. Cada respuesta se adopta en IndexedDB antes de continuar; al convertir
se consulta también el pedido para conservar su versión y vínculo reales con la nota.
No se adelantan versiones ni se cambian partidas históricas desde la interfaz.

Una respuesta incierta mantiene bloqueada la repetición. Actualizar comprueba ese
estado con la API y adopta la respuesta antes de retirar el bloqueo. El cliente REST
puede crearse con identidad restaurada, pero no transfiere hasta reautenticar a la
misma persona y empresa. El PDF local queda en T6.3i18.

## 2026-10-23 · Cierre de pedidos persistentes (T6.3i20b)

- Se completó la captura de pedidos en IndexedDB y outbox con revisión local,
  UUID estable, confirmación causal y referencias de cliente y dirección. La
  API conserva sus contratos REST y reautoriza cada operación de sincronización.
  Confirmar, surtir, cancelar y convertir mantienen sus endpoints transaccionales.
- El PDF local usa únicamente los campos públicos de la copia persistida y datos
  autorizados de empresa y cliente. Identifica la copia local, conserva folios y
  estados oficiales y excluye costos y notas. Los recursos se preparan al usar
  las vistas con acceso vigente; no se precargan módulos ajenos al acceso.
- Una descarga idéntica no reinicia la captura de surtido. El formulario de surtido
  solo reinicia cantidades cuando cambia su identidad, cantidad o avance oficial.
  Tras una respuesta incierta se comprueba y adopta el resultado antes de repetir.
- Las actividades automáticas de pedido con autor nulo se validan por documento,
  vendedor y cliente en REST, sync y lector local. La negación de visibilidad en SQL
  convierte NULL en falso para producir el retiro; no se amplían otros tipos de actividad.
- Los reintentos transitorios comprueban tanto la captura guardada como la copia
  actual. Los conflictos conservan la propuesta y muestran la copia oficial; no se
  habilita su reenvío automático. El detalle y la ficha del cliente comparten la
  copia atómica sin inventar versiones ni modificar snapshots históricos.
- La tarea de pruebas T6.3i20a precedió a esta documentación: 1937 casos generales,
  66 integraciones y 50 E2E aprobados por suite. Se corrigió un selector ambiguo y
  su suite de 14 E2E se repitió en verde. Se revisaron seis capturas del almacén y
  las capturas previas de PDF y revisión; axe y controles quedaron aprobados.

Quedan separados los siguientes bloques autorizados: WhatsApp desde cotización,
sincronización de borradores de nota de venta y su persistencia local. Emitir notas
y registrar pagos sin conexión conserva T7.6; los pedidos nunca mueven inventario.

## 2026-10-23 · WhatsApp desde la cotización (T6.5o4)

- Un endpoint privado prepara el enlace con la versión conocida del documento.
  Reutiliza su consulta autorizada y los bloqueos de documento y cliente para
  comprobar contacto vigente, consentimiento, rol, alcance y modo de suscripción.
  Solo entrega estado, enlace y texto; no amplía las descargas locales del cliente.
- La acción requiere conexión, sesión autenticada y copia oficial sin pendientes.
  Al tocarla se prepara el enlace, se confirma la solicitud de apertura en la cola
  CRM y se navega al chat. La persona revisa el mensaje y adjunta el PDF por su
  cuenta. No se usa la API oficial ni se envían mensajes automáticamente.
- La evidencia CRM dice que se solicitó abrir WhatsApp, sin afirmar entrega. La
  cotización conserva su estado y versión; marcarla enviada sigue siendo explícito.
  Cambiar identidad, documento, permisos, conexión o ruta cancela una respuesta
  pendiente y evita que una solicitud anterior libere otra más reciente.
- T6.5o3 verificó siete integraciones y cuatro E2E con navegación externa
  interceptada, sin contactar personas. Nueve casos de componente verifican
  cancelación y doble pulsación. Se revisaron las seis capturas en ambos temas;
  axe, las 700 pruebas de app y los controles quedaron verdes antes de documentar.

Cotizaciones conserva sus decisiones de folio, snapshots, PDF y captura persistida.
Este cierre completa T6.5; el trabajo siguiente es la API sync de borradores de
nota de venta, sin adelantar emisión o pagos sin conexión.

## 2026-10-24 · Borradores de nota: API sync y persistencia (T6.6s3)

- La identidad local se conserva en el servicio interno; REST sigue asignando sus
  identificadores. Sync acepta capturas completas de borrador, revalida autor y
  derechos al repetir y devuelve copias sin costos, incluso al dueño. No admite
  comandos de emisión ni cobro.
- Descarga notas completas y sus saldos en una sola copia. La ventana incluye
  borradores, notas emitidas con deuda y documentos cerrados de los últimos noventa
  días. Las marcas consideran cabecera, cliente y partidas; los cambios de saldo
  actualizan la cabecera. Una revisión interna detecta reasignaciones y nunca se
  exporta. Los retiros no incluyen datos personales.
- Una captura completa de una conversión solo modifica fecha, condición de pago,
  almacén y notas. La comparación decimal comprueba las partidas históricas antes
  de aplicar esa cabecera; no se reemplazan sus identificadores ni referencias.
- IndexedDB guarda nota y outbox de forma atómica. Las ediciones usan revisión
  local y encadenan operaciones sin modificar la que está en vuelo. Se revalidan
  identidad, permisos, cliente y almacén; caja admite la referencia mínima. La
  copia oficial emitida o cancelada prevalece sobre una propuesta pendiente.
- T6.4i8 comprobó 98 integraciones de ventas y 2079 pruebas generales antes de
  documentar. Las vistas de notas conservan su flujo REST; la conexión local,
  el PDF y la revisión de pendientes siguen en T6.6s4 y siguientes. La emisión y
  los pagos sin conexión conservan T7.6.

## 2026-10-24 · Cierre de vistas persistentes de notas (T6.6s11)

- Lista, detalle, formulario y selectores usan la copia autorizada de IndexedDB.
  Captura y outbox se confirman juntos, con revisión local, autor y referencias
  vigentes. Caja usa la ficha mínima del cliente. Las conversiones conservan sus
  partidas; editar su cabecera no reemplaza los snapshots ni sus identificadores.
- Emitir, cancelar y convertir mantienen sus transacciones REST y exigen copia
  oficial sin pendientes. Las respuestas se adoptan antes de navegar; se comprueba
  la misma sesión, usuario, empresa, membresía y ámbito local antes y después de
  escribir. Si cambia ese acceso, la escritura se revierte. Los costos se excluyen
  de la copia local y el cursor de descarga conserva su avance real.
- La descarga de una nota usa bloqueos de lectura de cliente y cabecera. Convertir
  dos bloqueos compartidos del cliente a escritura podía interbloquear descarga y
  emisión; la regresión concurrente comprueba que una descarga no hace esa conversión.
- El formulario mantiene el motivo de cancelación al actualizar la misma nota.
  Una emisión incierta conserva su clave; la cancelación y la conversión se
  comprueban con el estado oficial antes de repetirse. Los reintentos de borrador
  conservan identidad y contenido, revalidan el sobre completo y no admiten emitir.
- La proyección PDF selecciona únicamente campos públicos, conserva folio, estado,
  pagos y saldo y añade el aviso de copia guardada. Revalida empresa, cliente,
  capacidad y revisión; no imprime pendientes por revisar, costos ni notas internas.
  El aviso de disponibilidad aparece al terminar de preparar visor, worker y fuentes.
- Las actividades automáticas de nota con autor nulo y alcance propio comprueban
  documento, vendedor y cliente en REST, sync y lector local. La marca de descarga
  incluye el cambio de la nota para producir el retiro cuando deja de ser visible.
- La pantalla pública de acceso denegado forma parte de la estructura precargada
  de la PWA. Permite explicar una ruta rechazada al reiniciar sin red; conserva
  diferidos los módulos de negocio y no incorpora credenciales ni datos privados.
- T6.6s10a aprobó 18 E2E con API real, incluidos reinicio y respuesta sync perdida.
  T6.6s10b aprobó 2166 pruebas generales, 98 integraciones y 45 E2E de ventas, más
  tres casos de cierre. Se revisaron las seis capturas finales y las de PDF y
  conflictos; axe y controles quedaron verdes antes de documentar.

Este lote cierra T6.6s4-T6.6s11. Emitir notas y registrar pagos sin conexión
conserva T7.6. Sigue la API de pagos y saldos de T7.1, conforme a las quince
entregas adicionales autorizadas por el usuario.

## 24 oct 2026 — Pagos y primeras vistas de cobranza (T7.1a-o)

Se cerraron las quince entregas autorizadas después de las quince vistas
persistentes de notas. El refuerzo T7.1l2 se separó antes de implementarlo.
Las pruebas m/n precedieron al cierre documental o; no cambia el stack ni las
decisiones de autenticación, RLS, dinero, inventario o captura sin conexión.

- `pago` y `pago_aplicacion` usan RLS forzada y relaciones compuestas. El recibo
  conserva folio, captura, autor, clave y hash de solicitud inmutables; la API
  no devuelve clave ni hash. Aplicaciones admite INSERT/SELECT desde la API,
  sin UPDATE/DELETE. Pago no admite borrado. Las restricciones diferidas validan
  importes de pago y nota al confirmar la transacción. La migración se aplicó y
  repitió en `nucleo_dev` y `nucleo_test`.
- La escritura bloquea usuario, empresa y cliente antes de modificar saldos;
  las notas se bloquean en orden de UUID. Se reautorizan membresía, capacidad y
  modo de suscripción después de esperar. Folio, aplicaciones, notas, cliente
  y auditoría se confirman o revierten juntos. Repetir una captura con la misma
  clave no repite efectos; cambiar su cuerpo después de registrarla produce 409.
- El saldo del cliente suma notas emitidas y resta importes sin aplicar de pagos
  activos. Emitir o cancelar una nota reutiliza ese cálculo y conserva créditos
  anteriores. Cancelar un pago excluye sus abonos del cálculo, mantiene sus filas
  históricas y recalcula los estados de cobro en la fecha de la empresa.
- El estado de cuenta y el resumen calculan importes del alcance autorizado.
  Vendedor recibe alcance propio explícito; Caja recibe datos mínimos. Las fechas
  filtran filas y no convierten el saldo en un saldo histórico. JSON pagina notas
  y pagos por separado; PDF recorre las páginas hasta 2000 filas de cada tipo y
  exige acotar el periodo si lo supera. Todo PDF se genera en claro, con recursos
  locales y acceso privado; no contiene costos ni identificadores internos.
- Los agregados pueden superar una fila NUMERIC(14,2). Se comparan con decimal.js
  y se presentan con BigInt y partes de Intl, conservando los centavos. No se
  convierten a number. Las restricciones de una fila y de `cliente.saldo_cache`
  permanecen iguales; un resultado fuera de rango revierte la operación.
- El formulario en línea guarda `pago:intencion` en meta de IndexedDB antes de
  llamar a la API. No es una operación de outbox ni un pago sin conexión. Un error
  de almacenamiento impide enviar. Recargar restaura el mismo intento; cerrar
  sesión lo elimina con la base local. La limpieza y las respuestas tardías se
  ligan al contexto de usuario, empresa, membresía y época del dispositivo.
- Una respuesta perdida seguida de un rechazo no prueba que el cobro falló.
  Por eso corregir conserva la misma clave. `GET /pagos/comprobar` la recibe en
  cabecera, espera las escrituras de la empresa y devuelve solo un recibo aún
  autorizado, sin registrar dinero. Si ya existe, se abre el original y se
  informa que fue recuperado; tampoco una carrera entre pestañas crea otro pago.
- Al volver a una vista conservada por Ionic se actualizan las lecturas REST.
  Una captura confirmada se limpia y la siguiente vuelve a proteger el descarte.
  Cobrar, recuperar o cancelar solicita la descarga ya existente de clientes y
  notas, para actualizar sus saldos locales. Esto no implementa sync de pagos.
- Se revisaron las capturas de tres tamaños en ambos temas y axe quedó sin
  incidencias graves. Los controles cortados por el área desplazable se vuelven
  a comprobar a la vista; no se omite la regla. Se espera a fuentes y transiciones
  antes de medir. El selector de vistas usa los tokens de contraste del proyecto.
- La regresión final aprobó 2213 pruebas generales (1024 shared, 790 app, 375 API
  y 24 scripts), 1139 integraciones PostgreSQL y 45 E2E (18 PWA de notas, 12 de
  cobranza y 15 de ventas). Las 34 integraciones específicas de pagos forman
  parte de esas 1139. El flujo real incluye nota, cobro, cancelación del cobro,
  cancelación de nota y devolución de inventario. Lint, tipos, detector y build
  quedaron verdes. Carga inicial: estimación de transferencia del build de
  186.25 kB para JS y CSS; la medición Lighthouse conserva su tarea de rendimiento.
- CI mantiene toda la batería y añade `e2e:pagos:compilada`; su presupuesto pasa
  a 45 minutos. La batería PostgreSQL completa local tardó unos 12 minutos.
  Solo se verificó localmente; no hubo push, ejecución remota ni despliegue.

Sigue T7.1p: verificador nocturno con rol de sistema limitado y auditado, incluido
un caso de diferencia forzada. T7.1q conserva la API sync de pagos. T7.2 conserva
recordatorios; T7.3 conserva «Cobros de hoy», comprobantes desde la vista y sus
entregables restantes. Emitir y cobrar sin conexión conserva T7.6. T7.1 y T7.3
no se declaran HECHAS hasta cumplir sus fichas completas.

## 2026-10-24 · Verificación nocturna de saldos (T7.1p1-p5)

- T7.1p se divide en cinco entregas antes de implementar: persistencia,
  verificación, programación/worker, regresión y documentación. El cierre
  documental se realiza después de las pruebas de p4. T7.1q conserva sync de pagos.
- Se conserva la decisión de T6.1d2a: el proceso automático usa `nucleo_app`
  sin ampliar RLS ni agregar credenciales privilegiadas. Solo la proyección
  técnica `nucleo_jobs.revision_saldo` permite enumerar identificadores de empresa.
  Cada transacción fija `app.empresa_id`, lee negocio bajo RLS y registra actor
  nulo. No se suplanta una membresía ni se atribuye el trabajo al autor del pago.
- La siguiente revisión se agenda a las 03:00 del día siguiente en el calendario
  local. El arranque recupera marcas atrasadas y el temporizador revisa cada
  minuto sin superponerse. Cola, marca y auditoría son atómicas mediante
  `fromPrisma`. Los cambios de estado o zona reactivan la marca. Una empresa
  suspendida se omite; los planes de consulta conservan la verificación.
- Se verifican lotes de 100 clientes ordenados por UUID, incluidos bloqueados
  y eliminados, con cursor de continuación. El bloqueo compartido de empresa
  espera cobros/emisiones y evita mezclar dos estados de dinero. La transacción
  tiene límite de quince segundos; el worker cede tras diez lotes o sesenta
  segundos. Repetir un lote confirmado es seguro si falla su continuación.
- La comprobación recalcula aplicaciones vigentes, importes aplicados, saldos de
  notas y saldo de cliente desde el libro, con NUMERIC exacto. El saldo de cliente
  no se valida sumando otras cachés, porque eso escondería errores compensados.
  Los agregados admiten superar una fila NUMERIC(14,2). El vencimiento natural
  del estatus de cobro no es una diferencia monetaria y no crea una evidencia.
- Se registra evidencia técnica inmutable bajo RLS, en lugar de reparar dinero
  automáticamente. La huella de tipo, entidad e importes observados/esperados
  impide repetir la misma evidencia. Cada evidencia nueva tiene auditoría en su
  misma transacción; cada lote no vacío deja auditoría de revisión. No se añaden
  endpoints ni notificaciones de T7.2. Los errores de pg-boss y logs son generales.
- La migración se aplicó dos veces en ambas bases locales. Las pruebas fuerzan
  diferencias separadas de pago, nota y cliente, revisan 205 clientes con reinicio,
  conservan aplicaciones canceladas, respetan RLS y verifican rollback/concurrencia.
  El caso de pago usa exclusivamente el migrador de `nucleo_test`: deshabilita
  su trigger dentro de una transacción y lo restablece antes de confirmar;
  un rollback también restaura su estado. El rol de aplicación no recibe ese permiso.
- La regresión descubrió una anotación de `pago_aplicacion` que impedía reconocer
  la entidad en la prueba de cobertura del modelo. Se corrigió al formato existente
  `(E; sin eliminado_en)` sin modificar su contrato público.
- P4 aprobó 2222 pruebas generales (1024 shared, 790 app, 384 API, 24 scripts),
  211 integraciones PostgreSQL pertinentes y 12 E2E de cobranza. Las 21 del
  verificador están incluidas en las 55 de pagos/saldos; las otras 156 cubren base,
  vencimientos e importaciones. Lint, tipos, detector y build verdes. CI incorpora
  los casos por el patrón existente; no se ejecutó remotamente ni se repitió la
  batería completa de PostgreSQL. La documentación se vuelve a comprobar en p5.

T7.1p termina con este lote; T7.1 continúa por T7.1q. Recordatorios de T7.2,
entregables restantes de T7.3 y emisión/cobro sin red de T7.6 siguen pendientes.

## 2026-10-24 · Origen canónico en desarrollo (T2.1c)

- El usuario reportó que `dev:api`/`dev:app` impedían operar con un 403 al renovar
  sesión. Se reprodujo con su configuración: `APP_ORIGIN=http://localhost:8100`,
  mientras Angular anunciaba `http://127.0.0.1:8100`. La renovación sin cookie
  devolvía 401 desde localhost y el 403 indicado desde 127.0.0.1.
- `dev:app` escucha y anuncia localhost en 8100, coherente con el origen ya
  documentado y configurado por omisión. Se conserva la decisión de coincidencia
  exacta de Origin, la cookie HttpOnly y el proxy sin cambiar Host/Origin.
- La regresión inicia el comando Angular configurado y lee su dirección anunciada,
  sin reemplazar `APP_ORIGIN`. El proxy real de 3000 reenvía a la API aislada de
  `nucleo_test`; comprueba login, rotación en la recarga, Clientes y cierre.
  Origen ausente, 127.0.0.1 y un dominio ajeno siguen devolviendo 403 sin consumir
  ni borrar la cookie. La prueba anterior de acceso cambiaba APP_ORIGIN al origen
  efímero del fixture y por eso no cubría esta discrepancia entre comandos.
- Las cuentas de prueba son sintéticas; la comprobación de desarrollo no modifica
  cuentas del usuario. El comando `e2e:desarrollo` requiere libres 3000/8100 y CI
  ejecuta su variante compilada después de instalar el navegador.

## 2026-10-24 · Carga vigente de shared y recuperación local (T2.1d1-d2)

- El segundo bloqueo se producía antes de enviar login. Se reprodujo en navegador
  limpio: el módulo DatosSesion importaba `notaVentaCopiaSyncSchema`, pero la copia
  optimizada de `shared.js` que servía Vite no exportaba ese símbolo. El paquete
  compilado del workspace sí lo incluía. El 401 inicial sin cookie era independiente
  y conserva el comportamiento documentado.
- Se excluyen `shared`, `zod`, `decimal.js`, `libphonenumber-js` y `uuid` de prebundle.
  Es la lista de dependencias de ejecución de shared. Excluir solo shared dejaba
  imports transitivos sin resolver en el raíz virtual de Vite con pnpm; compilar
  también esas dependencias con la app evita ese problema sin agregar dependencias
  duplicadas a apps/app. La opción y su cobertura de subrutas se comprobaron en el
  schema oficial del builder Angular instalado. La caché de los demás paquetes sigue activa.
- El servicio de dispositivo comprueba `base.open()` antes de publicar DatosSesion.
  Una apertura fallida no deja una instancia fallida en caché; una conexión que se
  cerró se reabre sobre la misma base, conservando ámbito y cola. Nunca reinicia
  IndexedDB para recuperar la apertura.
- Los errores de carga, estructura, apertura, consulta y limpieza se clasifican con
  nombres conocidos. El código de apoyo no copia mensajes, rutas, contactos, claves
  ni contenido del error original. El guardia sigue impidiendo salir o enviar login
  si no puede revisar los pendientes; la limpieza fallida tampoco activa otra cuenta.
- El usuario confirmó que ya puede entrar después de la corrección. Se conservan
  procesos de desarrollo persistentes, con Node y ventana oculta, para que no dependan
  de una sesión efímera de comandos del agente. Se usa localhost:8100 y el API en 3000.
- La regresión Angular/API real ahora fuerza una apertura fallida, comprueba el
  bloqueo de login, vuelve a intentar con almacenamiento disponible y completa
  inicio, recarga con rotación, Clientes y cierre. Verifica que no se solicite una
  copia optimizada de shared. El modo `--aislado` comprueba el host/puerto canónico
  del comando antes de asignar puertos temporales y ajustar solo el origen del fixture.
- La prueba y sus cuentas son sintéticas en nucleo_test. Capturas de tres tamaños
  en ambos temas revisadas, con axe sin incidencias graves. Las 804 pruebas app de
  d1 incluyen preservación de cola y contexto, reintento, conexión cerrada, limpieza
  fallida y privacidad de errores. D2 aprobó lint, tipos, detector, build de app y
  la regresión ampliada antes del cierre documental. Transferencia inicial estimada
  del build: 186.71 kB de JS/CSS; Lighthouse conserva su tarea. T7.1q sigue pendiente.

## 2026-10-25 · Comandos de pago por sincronización (T7.1q6a-f)

- La identidad local se asigna únicamente mediante la entrada interna del servicio;
  REST sigue creando sus propios identificadores. Una clave privada derivada del
  recibo permite repetir su registro bajo otro op_id sin duplicar dinero. Se reutilizan
  los bloqueos, permisos, capacidades, cálculo decimal y auditoría de pagos.
- El libro de operaciones conserva una huella privada de los comandos de pago.
  Ordena las claves de objetos, conserva el orden de matrices y excluye la fecha de
  transporte. Cambiar la captura, versión o motivo con el mismo op_id produce 409.
  Una operación de pago antigua sin huella no se reutiliza: se rechaza de forma
  cerrada. Los demás dominios mantienen su contrato previo. La huella y las claves
  de dinero nunca aparecen en la respuesta pública ni en la copia local.
- Cancelar requiere el permiso vigente antes de entregar incluso una copia por
  conflicto. Una repetición vuelve a comprobar cliente, empresa, membresía y modo
  de suscripción. El historial de aplicaciones permanece intacto y el saldo se
  recalcula una sola vez. Un error SQL o de infraestructura revierte todo el lote.
- Se probaron diez solicitudes concurrentes, colisiones de identidad, aislamiento,
  cambio de captura, rechazo, conflicto y rollback. La migración se aplicó y repitió
  en ambas bases locales. La captura de pagos y la emisión sin conexión conservan
  T7.6; las vistas existentes de recibos mantienen su lectura desde IndexedDB.

La regresión de q6f aprobó 2264 pruebas generales (1034 shared, 822 app, 384 API
y 24 scripts), 55 integraciones de pagos/saldos y 18 de identidad/descarga/sync.
Build, lint, tipos y detector se comprobaron antes del commit. No se modificaron
vistas en este lote ni se ejecutó CI remoto. Sigue T7.2 según el desglose registrado.

## 2026-10-25 · Recordatorios de cobro (T7.2a-n)

- Se conserva el patrón limitado y auditado de los workers anteriores: `nucleo_app`,
  proyección global de identificadores y fechas en `nucleo_jobs.agenda_cobranza`, y
  una transacción RLS por empresa para negocio. No se amplían roles privilegiados.
- Configuración, recordatorio y notificación interna tienen RLS forzada, relaciones
  compuestas, índices por empresa y versión. La configuración se inicia mediante
  un trigger con los valores de la ficha. Se acota su entrada a 32 desplazamientos
  distintos entre -365 y 365, y hora HH:mm:ss; un arreglo vacío suspende los avisos.
- La publicación bloquea empresa antes de la marca, en el mismo orden que una
  edición de configuración. Publicación, siguiente fecha y auditoría son atómicas.
  Se calcula el siguiente día en la zona local, con cambios de horario estacional.
  El generador revalida fecha, hora, zona, suscripción, plantilla y cliente actuales.
  Un trabajo atrasado al siguiente día no recupera contactos de días anteriores.
- El vendedor habilitado para cobrar y autorizado sobre el cliente es la primera
  opción de destinatario; siguen Caja y el dueño. No se suplanta su identidad: la
  auditoría automática tiene actor nulo. La notificación siempre usa texto genérico.
  La preferencia push queda almacenada; el envío y la bandeja pertenecen a T8.2.
- Recordatorio, notificación y auditoría se confirman juntos, con unicidad por
  nota y fecha. Se procesan cien notas por transacción; después de diez lotes o
  sesenta segundos se publica continuación. Un reintento no repite notificaciones.
- La consulta recompone el mensaje con saldo y plantilla actuales y oculta clientes
  sin contacto vigente y notas sin deuda. Confirmar enviado registra una declaración
  humana con versión y auditoría; no verifica entrega ni contacta un servicio externo.
- La regresión m aprobó 2298 pruebas generales (1053 shared, 822 app, 399 API y
  24 scripts), 1214 integraciones PostgreSQL completas y 16 E2E de cobranza/pagos.
  El refuerzo final de hora vigente y reloj fijo del worker repitió las 37
  integraciones de recordatorios y la suite API. Se corrigieron dos limpiadores
  independientes de fixtures para borrar su configuración solo con el migrador
  de nucleo_test; no se concedió DELETE a la API ni se modificaron datos del usuario.
- Build, lint, tipos y detector verdes. Transferencia inicial estimada del build:
  186.70 kB de JS/CSS; Lighthouse conserva T9.2. No se cambiaron vistas en este lote.
  CI descubre las integraciones y ahora incluye los recibos locales en pagos;
  solo se verificó localmente. La documentación se cierra después de estas pruebas.

Terminan las veinte entregas T7.1q6a-f y T7.2a-n. Sigue T7.3 con «Cobros de hoy»
y sus entregables restantes; no rehacer pagos, recibos locales ni estado de cuenta.
La emisión y el cobro sin conexión conservan T7.6.

## 2026-10-25 · Preparación vigente de WhatsApp de cobro (T7.3a)

Antes de conectar Cobros de hoy, la API agrega un comando privado de preparación.
Reutiliza la autorización y los bloqueos de atención para comprobar versión,
empresa, membresía, permiso de cobro, modo de suscripción y cliente vigentes.
El saldo y el mensaje se reconstruyen al pulsar la acción, porque un enlace
obtenido en una lista anterior puede quedar desactualizado tras un abono u oposición.

Preparar no cambia estado, versión, dinero ni auditoría; devuelve la proyección
pública del aviso con texto y enlace actuales. Confirmar enviado sigue siendo
una declaración manual separada. La proyección del registro selecciona campos
explícitos y nunca copia relaciones internas. No se contactan servicios externos.
Las cinco integraciones nuevas forman parte de las 42 de recordatorios verificadas
en nucleo_test, con regresión de confirmación e historia. Sigue T7.3b, la vista.

## 2026-10-25 · Vista Cobros de hoy (T7.3b)

- Se conecta desde Cobranza con lista móvil, tabla ordenable en escritorio,
  búsqueda y cursor. Los avisos usan la fecha de la empresa recibida del servidor;
  Confirmados conserva solo notas con deuda y contacto vigentes. Mensaje y saldo
  se vuelven a preparar antes de solicitar abrir WhatsApp. Marcar enviado es una
  acción manual distinta y nunca se ejecuta por abrir el enlace.
- Se conserva el patrón de consulta operativa REST del resumen y estado de cuenta.
  Requiere conexión para comprobar contacto y derechos actuales; desconectarse
  retira mensajes y enlaces. No cambia la consulta persistente de recibos ni la
  captura sin red prevista en T7.6. La configuración en la app conserva T7.3c.
- Las respuestas de lectura y acciones se ligan a sesión, permisos, empresa,
  membresía, ruta, filtro y selección vigentes. Una solicitud anterior no libera
  otra más reciente. Se comprueba identidad y versión de la respuesta antes de
  navegar o afirmar confirmación. Una respuesta incierta pide actualizar sin
  reenvío automático. El servidor sigue siendo la autoridad de cobro y contacto.
- La revisión de tres tamaños en ambos temas corrigió el espacio de búsqueda
  móvil. El modal se revisó con acciones y en consulta; axe y desbordamiento se
  comprobaron. Las pruebas externas interceptan la navegación sin contactar personas.

El usuario amplió el trabajo con veinte entregas después de T7.3b. Su desglose
se registrará al cerrar este lote, conservando el orden y un commit por entrega.

## 2026-10-25 · Comprobantes privados de cobranza (T7.3c-g)

La configuración usa el calendario y horario existentes; preserva la preferencia
push hasta T8.2. Un conflicto o resultado incierto exige consultar antes de repetir.
Los comprobantes usan StorageService, cuota transaccional, nombres propios y autor
de membresía. Las imágenes se regeneran; los PDF se descargan como adjuntos con
sandbox, sin caché ni vista incrustada. La descarga autoriza el pago y su cliente
actuales y verifica tamaño y hash antes de entregar bytes. No hay URL pública.

Subir no registra un pago. El formulario espera un archivo confirmado o la decisión
expresa de continuar sin él. El intento persistente conserva su identificador ante
recarga y respuestas perdidas. El recibo descarga bajo acceso vigente; los binarios
no se incorporan a IndexedDB. El PDF de estado de cuenta conserva el visor y la
función de compartir ya terminados. La captura de dinero sin red sigue en T7.6.

## 2026-10-25 · API y verificación de inventario (T7.4a-o)

Se conserva InventarioService como primitiva transaccional de ventas y cancelaciones.
La capa REST manual autoriza permiso, capacidad y modo vigentes antes de crear o
confirmar un reintento. La clave y la huella privadas fijan comando, membresía y
captura; el reloj y el delta de un conteo no forman parte del cuerpo del cliente.
Un ajuste representa un conteo físico; un reintento confirma el movimiento anterior
y no vuelve a fijar la existencia después de operaciones posteriores.

Las lecturas incluyen ceros sin fila previa, alertas por mínimo o negativo y kardex
con acumulado anterior a los filtros y el cursor. La respuesta usa UUID canónico.
Los costos solo se entregan a quien tiene costos.ver; las claves y huellas nunca
se entregan. Los reversos preservan el original y no sustituyen la cancelación de ventas.

La revisión usa pg-boss y el rol existente de aplicación, una proyección técnica
global mínima y RLS por empresa en cada transacción. Comparte el bloqueo del libro,
incluye historia de productos retirados, pagina cien productos y deduplica evidencia.
Programa las próximas 03:00 de la zona del negocio. Conserva los permisos operativos
ya registrados de pg-boss; las definiciones se crean en migraciones. No agrega
credenciales ni servicios. No repara stock ni inventa un actor humano.

La revisión final conservó archivos retirados que aún referencia un pago o PDF de
cotización. Se recompiló y repitió la batería de mantenimiento con dos casos nuevos.
Resultados: build, 2346 pruebas generales, 1278 integraciones completas, dos casos
adicionales y 28 E2E aprobados. El detalle vive en REGRESION_INVENTARIO.md.

Termina el bloque de veinte entregas T7.3c-g y T7.4a-o. El usuario autorizó continuar
durante la regresión: siguen las vistas T7.5, sin rehacer recibos, PDF ni API terminados.

## 2026-10-25 · Intención REST de inventario (T7.5e)

Los movimientos manuales requieren conexión y conservan una intención local antes
de enviar; no usan el outbox ni fabrican existencias o versiones. Se reutiliza la
misma clave al corregir una captura. Una consulta 404 no demuestra que una solicitud
anterior no pueda terminar después; conservar la clave mantiene la exclusión por
el índice único incluso en esa carrera.

La comprobación recibe el comando y entrega el movimiento aceptado de la misma
membresía junto con un indicador de coincidencia de captura. La huella permanece
privada. Una captura anterior aceptada se presenta para revisión y nunca se anuncia
como aplicación del cuerpo corregido. La comprobación solo exige consulta vigente
y admite modo de lectura, sin alterar libro, existencia ni auditoría. El servidor
mantiene su autorización de escritura en cada envío real.

El guard de planes admite una marca explícita `OperacionDeConsulta` para peticiones
con cuerpo que solo leen. Solo aplica si todos los permisos exigidos terminan en
`.ver`; no omite capacidades ni habilita consulta de negocios en modo exportación.
Se usa en la comprobación de inventario; los demás POST siguen exigiendo escritura.

## 2026-10-25 · Historia de inventario sin conexión (T7.5i)

El libro sigue siendo del servidor. Dexie conserva diez consultas recientes de
kardex con sus acumulados exactos, filtros, cursores, detalle y fecha de descarga.
No descarga toda la historia ni fabrica resultados para filtros no consultados.
La vista sin red indica que puede faltar actividad reciente; las existencias y su
búsqueda completa conservan las descargas de sincronización existentes.

La copia comprueba contexto y huella de derechos dentro de su transacción. Retirar
lecturas elimina esas copias y una respuesta de la huella anterior no puede volver
a guardarlas. Al perder costos.ver se retira el costo de una intención de entrada,
manteniendo su clave; la comprobación puede devolver coincidencia falsa y el
movimiento aceptado con su proyección vigente, según el contrato de T7.5e. La
captura incierta puede recuperarse sin red, pero los movimientos manuales y su
comprobación siguen requiriendo conexión. No se agregan al outbox.

## 2026-10-25 · Emisión de notas mediante sincronización (T7.6a-c)

El comando identifica nota y versión, sin aceptar importes ni fechas de cobro.
La clave interna de emisión deriva de la nota para impedir repetir inventario
incluso con otro op_id; se reutiliza la emisión transaccional existente. El libro
de operaciones guarda la misma huella privada usada para pagos, ahora también
en emisiones. Una repetición revalida autor, cliente, plan y permisos actuales.

Como sync conserva rechazos de negocio, la emisión usa un savepoint dentro de
la transacción de la petición: un rechazo en una partida posterior revierte todas
sus salidas y cambios antes de guardar el rechazo. Los errores de infraestructura
siguen revirtiendo el lote completo. No se amplían roles ni contratos REST.

## 2026-10-26 · Captura local de venta y cobro (T7.6d-o)

Se conserva la autoridad del servidor sobre dinero, folios y existencias. La
intención de emisión bloquea editar el borrador y no adelanta sus efectos. El
pago y su recibo provisional se escriben juntos; las reservas de abonos evitan
ofrecer dos veces el mismo disponible local. Las referencias ordenan cliente,
borrador, edición, emisión y pago. No hay dependencias ni migraciones nuevas.

Los métodos descargados se ligan a la huella de derechos y se retiran con las
lecturas. Los lectores comprueban contexto, permisos y cliente antes de mostrar
un recibo pendiente u oficial. Contador conserva consulta. Los comandos no
incluyen claves privadas, y no se guardan binarios de comprobantes en Dexie.

Se mantiene la intención REST en línea ya registrada para respuestas inciertas.
Mientras exista, se impide crear otro pago por outbox; transformarla en una
captura nueva podría duplicar un cobro que el servidor ya aceptó. Cancelar y
subir o descargar comprobantes siguen requiriendo conexión.

Reintentar dinero conserva identidad, versión y cuerpo. Solo los errores
transitorios son reintentables; no se recalcula el saldo local de un envío
incierto porque puede estar aplicado. Los rechazos y conflictos permanecen en
revisión y bloquean dependientes. No se incorpora edición ni descarte de esos
comandos en esta entrega. Un conflicto de emisión admite el cliente actual
autorizado por el servidor sin debilitar identidad, empresa, autor ni versión.

La regresión observa respuestas perdidas en el proxy real de pruebas: el
navegador puede repetir internamente una petición sin emitir otro evento de
Playwright. Se comprueban las identidades recibidas y los efectos en PostgreSQL,
no solo eventos del navegador. Las pruebas usan datos sintéticos en nucleo_test.
Resultados y límites de la selección están en REGRESION_DINERO_SIN_CONEXION.md.

## 2026-10-26 · Caché privada del panel (T8.1j)

Se conservan RLS y una transacción por petición. La caché interna dura dos minutos
y guarda hasta 200 copias por proceso; HTTP conserva private, no-store. Cada
lectura revalida sesión, permiso, capacidad y modo antes de consultar una clave
ligada a la identidad y a sus derechos. No se comparten promesas ni clientes de
transacción entre peticiones.

Una huella privada de identidades y versiones de cliente, nota, cotización,
tarea, producto, almacén y existencia invalida cambios de datos y privacidad.
Se calcula por empresa dentro de RLS. Evita servir un agregado anterior tras una
reasignación o bloqueo, sin otra migración ni un servicio de caché externo. Leer
esas revisiones tiene costo proporcional a las filas; la caché evita repetir
las sumas, uniones, calendarios y agrupaciones mientras no cambian los datos.
Las mediciones del cierre registrarán el alcance probado.

## 2026-10-26 · Serie visual del panel (T8.1n)

T8.1 permite SVG para su gráfica ligera. Se elige esa alternativa para una sola
serie de hasta 31 días, con tabla semántica de importes y colores de los tokens.
La proyección usa decimal.js en shared y conserva el dinero como texto; solo
produce coordenadas SVG. Cero ventas muestra el estado vacío, sin una gráfica
decorativa. No se agregan dependencias ni recursos externos. La comparación se
identifica como mes anterior completo y no inventa porcentaje cuando no hay base.

## 2026-10-26 · Cierre del panel y última copia (T8.1b-t)

Se conserva Inicio operativo de T8.1a y se enlaza una vista propia en /panel,
con carga diferida después de comprobar permiso y capacidad. Los cinco
indicadores usan los datos oficiales y las definiciones publicadas en PANEL.md.
Los anticipos sin aplicar quedan fuera de la deuda de notas; el inventario se
identifica como compartido del negocio. Sin acceso se devuelve null, no cero.

La copia Dexie queda ligada a contexto, derechos y generación de lecturas.
Retirar lecturas o recibir 401/403 impide reutilizarla; una instancia anterior
no puede borrar una copia de otra generación. La última copia sin conexión
conserva su fecha y aviso, sin proyectar como oficiales los comandos pendientes.
No hay dependencias, migraciones, módulos sustituidos ni cambios de planes.

La regresión local aprobó build, 2485 pruebas generales, 69 integraciones
seleccionadas y 22 E2E. El resumen de una siembra pequeña ocupó 1573 bytes para
26 días; las dos lecturas observadas tardaron 50.93 y 20.01 ms. El informe
REGRESION_PANEL.md delimita esa medición: la revisión de versiones sigue siendo
proporcional a las filas y no se afirma capacidad de carga de producción.
T9.2 conserva rendimiento y red limitada; T9.3, la revisión visual transversal.
CI incorpora los E2E del panel, sin haber ejecutado un flujo remoto ni publicado.

## 2026-10-26 · Transportes de notificaciones (T8.2e)

Se fijan web-push 3.6.7 y firebase-admin 14.5.0, compatibles con Node 22 del
repositorio; FCM se importa únicamente al enviar con configuración completa.
Sin las credenciales del transporte no hay envío. El mensaje es fijo, genérico
y abre la bandeja autenticada. Las pruebas sustituyen ambos proveedores.

Se revisaron los postinstall de @firebase/util y protobufjs. El primero genera
configuración para Firebase web/App Hosting y puede consultar servicios externos;
el segundo solo avisa sobre versiones. No son necesarios para este adaptador
servidor. allowBuilds los conserva explícitamente en false, sin ejecutar sus
scripts. Las claves VAPID se crean en un archivo nuevo dentro de tmp, ignorado
por Git; nunca se imprimen ni se sustituyen claves existentes.

## 2026-10-26 · Bandeja, entrega y consentimiento de push (T8.2a-j)

Se reutilizan las notificaciones y los productores de cobranza existentes.
La bandeja es una función personal de cuenta, como /me, disponible para roles
activos sin inventar otro permiso de negocio. La API filtra empresa y usuario
de la sesión; la preferencia de lectura funciona en suscripción vencida, pero
el modo de solo exportación retira la bandeja. Los destinos no amplían permisos.

La API y el push publican textos genéricos constantes. No se expone el texto
libre de productores ni referencias, clientes, importes o identificadores en
el payload externo. El dispositivo queda ligado a una sesión vigente y el
worker vuelve a comprobar consentimiento, deuda, asignación y derechos.

La tabla técnica de entregas y la agenda siguen el patrón de cobranza, con RLS,
FK compuesta, trazabilidad limitada y pg-boss. Cada proveedor usa timeout y una
vigencia corta; cinco fallos agotan una entrega. Una confirmación perdida puede
repetir un push externo, agrupado con la misma etiqueta. No se promete entrega
exactamente una vez. La bandeja mantiene consulta aunque el transporte no exista.

La copia Dexie guarda diez páginas, sin endpoints o claves. Marcar leída requiere
conexión y adopta el acuse oficial; invalida consultas anteriores. La suscripción
solo se solicita tras un toque, y una respuesta de otra cuenta no puede activar
ni retirar la actual. Falta de soporte o bloqueo del service worker es recuperable.
La regresión y sus límites se registran en REGRESION_NOTIFICACIONES.md.

## 2026-10-27 · Ensamblado local Android (T8.3q)

Se conserva Capacitor 8 y su línea de herramientas compatible: Gradle 8.14.6
con checksum de la distribución binaria, Android Gradle Plugin 8.13.2 y
AppCompat 1.8.0. El JDK 25 y SDK 36 locales ensamblan debug sin reinstalar
herramientas. No se migra a AGP 9 durante esta entrega.
[Gradle 8.14.6](https://docs.gradle.org/8.14.6/release-notes.html),
[AGP 8.13](https://developer.android.com/build/releases/agp-8-13-0-release-notes) y
[AppCompat](https://developer.android.com/jetpack/androidx/releases/appcompat).

El launcher referencia mipmap con variante adaptable y monocromática para
Android 13. Los vectores conservan tokens y monograma existentes; el generador
produce las mismas rutas que el manifiesto. No se amplía el alcance a firma
de publicación, instalación o envío por FCM. El APK sintético usa un dominio
.invalid y no representa una conexión funcional al API. Las comprobaciones
de dispositivo y los avisos de lint se distinguen del ensamblado en ANDROID.md.

## 2026-10-27 · Cierre de preparación Android (T8.3s)

Se terminan las diecinueve entregas a-s, con marca dividida en dos commits.
La apertura de apps/app/android en Studio se comprobó mediante su interfaz:
aparecen app y los módulos de plugins. El ensamblado debug con origen sintético
y la revisión del APK son locales; no se ejecutó en dispositivo ni se configuró
una firma de publicación. La guía distingue esos resultados y describe el
respaldo de llaves fuera del repositorio para la distribución posterior.

La regresión aprueba 2586 pruebas generales, 119 integraciones seleccionadas y
42 E2E, más sesión local/actualización PWA en seis vistas. La inicial conserva
694.44 kB y 192.40 kB de transferencia estimada, sin aumentar el presupuesto.
Los puentes y proveedores se sustituyen: no se envían avisos externos ni se
comparte un PDF con otras apps. REGRESION_ANDROID.md registra comandos y límites.
La siguiente entrega es T8.4, reutilizando aceptación y documentos existentes.

## 2026-10-27 · Aviso del negocio y alcance de privacidad (T8.4a)

Se reutilizan consentimiento, avisos y aceptación del registro y GET /bitacora.
El contrato del aviso del negocio admite solo datos declarados para esa finalidad;
el texto se genera como texto plano, marcado BORRADOR: requiere revisión de un abogado.
Guardar no publica ni registra entrega o consentimiento. La publicación posterior
será explícita y expondrá una copia separada del borrador editable, revocable.

Se consultó la [ley vigente de la Cámara de Diputados](https://www.diputados.gob.mx/LeyesBiblio/pdf/LFPDPPP.pdf),
última reforma indicada 14 nov 2025: artículos 2, 15 y 31 para autoridad, elementos
del aviso y plazos. El texto define días hábiles y respuesta de veinte días,
con una ampliación justificada; el calendario y la revisión de conservación
se concretarán en T8.4f/l. No se afirma cumplimiento ni se ofrece asesoría legal.
El negocio debe revisar tratamiento, conservación y transferencias de su caso.

## 2026-10-27 · Publicación mínima del aviso (T8.4b)

El borrador de cada negocio tiene RLS forzada, una fila por empresa y revisión
optimista. Guardar no cambia la copia pública; publicar requiere permiso y versión,
genera ambas versiones históricas y registra solo identificadores en la bitácora.
Retirar elimina el acceso público y conserva historia y borrador. Las operaciones
se serializan con el bloqueo de empresa y revierten junto con la auditoría.

El acceso anónimo usa el patrón de acceso_invitacion: un localizador técnico
sin texto, escribible únicamente por trigger del migrador, resuelve la empresa
de una publicación explícita. La lectura del contenido ocurre bajo RLS en una
transacción nueva y devuelve solo la copia pública validada. La petición no
selecciona empresa ni obtiene configuración, membresías, clientes o consentimientos.
El contrato no usa una transformación de correo en el esquema de salida: su
normalización conserva representación JSON Schema para OpenAPI y tiene regresión.

## 2026-10-27 · Consentimiento y entrega por cliente (T8.4d)

El consentimiento existente admite exactamente un cliente o un usuario; conserva
las aceptaciones del registro. Un cliente solo puede referir un aviso de su empresa,
con llave compuesta y validación de aviso también al cambiar el titular. Registrar
una decisión nueva requiere el aviso publicado vigente y la versión del cliente.
Cada finalidad conserva sus decisiones anteriores y la revocación agrega fecha,
sin borrar el otorgamiento original. Revocar una autorización anterior no sustituye
una decisión posterior de esa finalidad.

La entrega declarada del aviso usa un registro separado con RLS y permiso de solo
inserción y consulta para la API. No crea consentimiento ni activa contacto.
La oposición detiene contacto sin exigir aviso publicado; solo una decisión
explícita de comunicaciones puede reactivarlo, nunca la de marketing o principal.
Clientes bloqueados o anonimizados no admiten nuevas entregas ni autorizaciones,
pero permiten oposición y revocación. Los cambios, versiones y bitácora comparten
transacción y bloqueo de empresa. Se prueban con datos sintéticos, incluida la
omisión efectiva de recordatorios tras la oposición.

## 2026-10-27 · Calendario y alcance ARCO (T8.4f1)

BORRADOR: requiere revisión de un abogado. Se revalidó la
[LFPDPPP vigente](https://www.diputados.gob.mx/LeyesBiblio/pdf/LFPDPPP.pdf),
artículos 2 y 31. PLAZO_ARCO_DIAS conserva veinte días; el cálculo operativo
excluye fines de semana, empieza al día siguiente de recepción y acepta días
no laborables declarados. No sustituye el calendario jurídico aplicable: la
fecha orientativa se revisa explícitamente con motivo; solo hay una ampliación
registrada y no se aplica por omisión. La interfaz identifica esa limitación.

La bandeja del negocio registra solicitudes de clientes o de usuarios con
membresía de esa empresa. No ofrece acciones sobre la cuenta global del usuario
ni datos de sus otras empresas. Verificar identidad es una declaración explícita
de quien atiende, no una validación automática; no se solicitan identificaciones
ni documentos sensibles. Exportar un cliente exige esa declaración vinculada
a una solicitud de acceso. Resolver una solicitud no bloquea, envía ni elimina
datos por sí mismo; cada acción se confirma por separado.

## 2026-10-27 · Copia de acceso y revisión de terceros (T8.4h1)

La copia JSON requiere permiso de exportación, administración de privacidad y
una solicitud de acceso de ese cliente con verificación de identidad declarada.
Conserva consulta/exportación en suscripción vencida. No tiene una capacidad de
pago adicional. Cliente, direcciones estructuradas, importes y estados comerciales,
consentimientos y entregas se proyectan explícitamente; no se serializan modelos
Prisma completos, credenciales, costos, autores ni rutas de almacenamiento.

Los contactos adicionales, textos libres, referencias, adjuntos e instantáneas
históricas requieren revisión manual por posibles datos de terceros. La copia
identifica esas exclusiones y no se presenta como una respuesta legal completa.
El responsable conserva la obligación de revisar los registros y responder por
el medio acordado. Se permiten fechas para documentos y pagos; cada sección y
el conjunto de documentos se limitan a 2000 filas, con rechazo explícito si se
excede, sin truncar silenciosamente. Los datos de privacidad conservados se
consultan aun con cliente bloqueado, dentro de la misma empresa y con auditoría.

## 2026-10-27 · Conservación y anonimización operativa (T8.4l2)

BORRADOR: requiere revisión de un abogado. No se fija un plazo legal por código.
El responsable bloquea primero al cliente y declara una fecha, motivo y revisión
del caso. Programación y cancelación usan versión y auditoría. La cola durable
se publica en esa misma transacción, con inicio a medianoche de la fecha en la
zona del negocio. Una reprogramación crea otro trabajo; los anteriores vuelven
a comprobar estado y fecha, y una cancelación impide el procesamiento.

El worker procesa un cliente por transacción, con RLS, bloqueo de empresa y un
máximo de 2000 registros operativos relacionados; un volumen mayor requiere
revisión manual y no produce cambios parciales. Retira identidad y contacto de
la ficha, contactos y direcciones, y limpia notas, tareas, oportunidades y el
resumen de actividad. Conserva importes, folios, partidas, pagos y sus vínculos
técnicos. El cambio del libro de actividad se limita a una función SQL que exige
programación vencida; la API sigue sin permiso general de actualización del libro.

Es anonimización de la operación, no supresión total de toda evidencia. Solicitudes,
consentimientos, bitácora y capturas comerciales se conservan con acceso privado.
Textos libres de documentos, adjuntos, exportaciones, respaldos y el historial de
sync requieren revisión separada antes de programar. El MVP no timbra CFDI; no
se altera la historia monetaria ni se afirma destruir documentos fiscales externos.
Los registros de conservación se consultan con SQL parametrizado bajo RLS; no
necesitan exponer modelos completos ni modificar los contratos de sync.

## 2026-10-27 · Cierre documental de privacidad (T8.4o)

Se agregan docs/PRIVACIDAD.md e docs/INCIDENTES.md como documentos operativos,
ambos marcados `BORRADOR: requiere revisión de un abogado`. Separan el papel
del negocio como responsable de sus clientes y el tratamiento de Núcleo como
encargado dentro del servicio; no declaran cumplimiento ni sustituyen la
definición de finalidades, transferencias o plazos de cada negocio.

La política inicial de respaldos propone aproximadamente noventa días y no
configura eliminación automática. La anonimización operativa conserva evidencia
monetaria y los respaldos pueden conservar un dato retirado hasta su caducidad;
por ello no se presenta como supresión total. La decisión de conservar, podar o
comunicar debe ser humana, documentada y revisada antes de producción.

El registro de incidentes solo conserva una descripción mínima, severidad,
estado, acciones y constancia de comunicación. No envía avisos externos: la
evaluación, la decisión de comunicar y el contenido se coordinan por una persona
responsable con revisión jurídica. Se mantiene como referencia el texto vigente
consultado de la [LFPDPPP](https://www.diputados.gob.mx/LeyesBiblio/pdf/LFPDPPP.pdf),
con última reforma indicada el 14 de noviembre de 2025.

## 2026-11-12 · Terminología de productos y cálculo de IVA en la captura de ventas

Simplificación de la captura de cotizaciones, pedidos y notas de venta
solicitada por el usuario. La palabra "partida" desaparece de la interfaz y se
sustituye por "producto"; la terminología interna del dominio (esquemas, base
de datos, API con `partidas`, `total_partida`) se conserva sin cambios.

La inclusión de IVA deja de ser una elección por captura: el interruptor
"El precio incluye IVA" se retira del formulario y el dato proviene del
catálogo del producto seleccionado; en el precio el campo indica si ya lo
incluye. El impuesto se elige con el porcentaje (16 %, 8 %, 0 % o exento) y el
motor de cálculo de `packages/shared` no cambia. Se elimina también el botón
"Agregar partida libre": todo producto se elige del catálogo, y las filas
libres de la primera captura siguen siendo editables para compatibilidad con
los borradores locales existentes.

## 2026-11-13 · Nuevo diseño del acceso y excepción a la lista negra visual

Integración del diseño v2 de la carpeta de referencia `NuevoLogin/` (sin
versionar, excluida de lint y de git) a las cuatro páginas de acceso: iniciar
sesión, crear cuenta, verificar correo y recuperar/restablecer contraseña. El
marco `AccesoMarcoComponent` se reescribió con el panel lateral decorativo del
diseño y los formularios Ionic reales se conservaron intactos; el tema del
diseño quedó conectado al `TemaService` existente.

**Excepción a la sección 6.5:** el diseño aprobado por el usuario usa
degradados, aurora animada y vidrio esmerilado en el panel azul, y un titular
con degradado de texto, elementos prohibidos por el sistema de diseño. Se
adopta tal cual por decisión explícita del usuario; el resto de la app sigue
los tokens sobrios `--nu-`. El primario de Ionic solo se sobreescribe dentro
del marco de acceso (`--ion-color-primary` con el azul vivo del diseño), sin
afectar las demás pantallas.

**Cambio en la instalación PWA:** la sección fija "Núcleo en tu dispositivo"
del login se sustituye por un botón terciario que abre un diálogo
`ion-alert` (patrón ya usado en cobranza y CRM); el resultado se informa con
un toast. El componente `nu-instalar-pwa` cambia en los dos lugares donde se
usa (acceso y página Más). El presupuesto `anyComponentStyle` sube a 20 kB de
aviso y 32 kB de error porque el CSS del marco pesa alrededor de 16 kB.

## Lectores de sync: copia inválida por fila no aborta la página (2026-11-14)

**Problema (producción):** una fila sembrada con totales de cabecera descuadrados
provocaba un ZodError sin capturar en `CotizacionLecturaSyncService`, y la página
continuada del bootstrap respondía 500 de forma determinista; el motor no enviaba
la outbox por depender del bootstrap. El mismo patrón existía en los lectores de
pedido, nota de venta y pago.

**Alternativas:** (a) recalcular totales en el servidor al leer — oculta el daño;
(b) entregar la copia sin validar — debilita el contrato compartido;
(c) omitir la fila y registrar.

**Decisión:** (c). La validación de `cotizacionCopiaSyncSchema` y equivalentes no
cambia; una fila cuyo contenido viola el esquema se omite con un registro de
error por entidad e identificador (sin datos personales) y el dispositivo
conserva su copia anterior. Un documento omitido queda como incidencia de datos
por corregir; el resto de la página y el ciclo continúan.

**Corrección de datos:** el script `scripts/reparar-totales-documentos.mjs`
recalcula cabeceras desde partidas vivas con las reglas de saldo del API. Los
documentos enviados son históricos por diseño (disparadores
`documento_inmutable`/`documento_protegido`): sin `--forzar` solo corrige
borradores y reporta los congelados; `--forzar`, pensada para datos demo
sembrados a mano, deshabilita temporalmente esos tres disparadores y los
re-habilita al terminar.

## Registro con documentos borrador en producción (2026-11-14)

**Problema:** el flujo de registro (`/auth/documentos`, `registrar`,
`verificarCorreo`) se bloqueaba por diseño cuando `NODE_ENV=production`
(Dokploy/Nixpacks lo fijan), porque los documentos legales son borrador
marcado. El despliegue demo no podía dar de alta cuentas ni cargar los
documentos en la pantalla de registro.

**Decisión:** interruptor explícito `DOCUMENTOS_BORRADOR=1`. Con la variable,
producción sirve los documentos marcados como borrador (la respuesta ya incluye
`borrador: true` y el texto conserva el aviso de revisión legal); sin ella, el
bloqueo original se conserva. Es una decisión de demo para la entrega académica:
antes de operar con clientes reales la variable debe estar en 0 y los documentos
revisados por un abogado (sección 12 de AGENTS.md).

## Conexión de datos: sin parámetros de arranque y sesión UTC por transacción (2026-11-14)

**Problema:** se intentó fijar `timezone=UTC` con el parámetro de arranque
`options` del pool; Supavisor en modo transacción (puerto 6543) rechaza
parámetros de arranque y **todas** las consultas contra la base fallaron con
P2039 (producción, 14/11/26). Además, el adaptador envía fechas como texto UTC
sin zona: sin TimeZone fija, la sesión las interpreta en la zona del sistema
operativo y `auth_token_fechas_check` rechazaba la verificación de correo.

**Decisión:** (1) el pool nunca pasa parámetros de arranque; (2) cada
transacción abre con `SET LOCAL timezone = 'UTC'` (`fijarSesionUtc`, patrón
idéntico al `set_config` de empresa) en tenant-context y en los flujos previos
a sesión (registro, verificación, login, Google, recuperación, aceptar
invitación, rotación de sesión); (3) refuerzo por rol en la preparación de
bases: `ALTER ROLE nucleo_app SET timezone TO 'UTC'` (db-setup y
reiniciar-base-remota). Los tres mecanismos son compatibles con el pooler y
cubren entre todos cualquier ruta olvidada.

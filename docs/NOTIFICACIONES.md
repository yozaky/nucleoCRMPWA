# Notificaciones personales

T8.2 se divide en diez partes a-j registradas en TAREAS.md. El estado y los
commits están en PROGRESO.md; la evidencia del cierre y los comandos agrupados
se encuentran en [REGRESION_NOTIFICACIONES.md](REGRESION_NOTIFICACIONES.md).

## Contrato y privacidad

La bandeja pertenece a la persona autenticada dentro del negocio activo. No
acepta empresa ni destinatario en el cuerpo o en filtros. Sus avisos públicos
usan textos fijos por tipo (cobro, tarea, límite del plan o sistema); no devuelve
el texto libre ni las referencias internas guardadas por los productores.
Los enlaces solo abren módulos permitidos por los derechos vigentes.

El payload push es idéntico para todos los avisos: título Núcleo, cuerpo genérico
y apertura de /notificaciones. No contiene negocio, cliente, importe, folio ni
identificadores. Un push invita a abrir la app; nunca sustituye su autenticación.

La lista usa cursor y hasta 50 filas. Marcar leída exige la versión conocida.
Las suscripciones son propias del dispositivo y no publican endpoint, token o
claves. Los endpoints web se limitan a proveedores push conocidos, con HTTPS,
sin credenciales, fragmentos ni puertos alternativos, para evitar solicitudes
a servidores arbitrarios. FCM corresponde al cliente nativo.

La persistencia reutiliza notificacion y push_suscripcion. notificacion_entrega
registra por empresa, aviso y suscripción el estado y hasta cinco intentos, sin
guardar errores externos ni payloads. RLS forzada y un trigger comprueban que
el dispositivo sea del destinatario. agenda_push solo publica empresas y marcas
de programación al worker, como la agenda de cobranza existente. La fecha de
registro de la suscripción permite omitir avisos anteriores a su activación.

## API de bandeja

GET /api/v1/notificaciones acepta limit, cursor y estado (todas o no_leidas),
en orden de más reciente a más antiguo. PATCH /notificaciones/{id}/leer recibe
version; una copia anterior devuelve VERSION_CONFLICT. Ambos endpoints exigen
sesión vigente y solo acceden al destinatario dentro de la transacción RLS.

Como /me, la bandeja es una función personal de cuenta para todos los roles y
planes, sin un permiso de negocio nuevo. Marcar un aviso como leído es una
preferencia personal y se permite en suscripción vencida. El modo de solo
exportación retira la bandeja. Los avisos no conceden acceso a sus módulos.
Las respuestas llevan Cache-Control privado y no-store.

POST /dispositivos registra un identificador propio y lo vincula a la sesión
vigente. GET y POST /dispositivos/{id}/push consultan el estado o activan una
suscripción de la plataforma correcta. DELETE /dispositivos/{id} retira sus
suscripciones; conserva el dispositivo para no romper referencias históricas.
No acepta propietario en el cuerpo y no reasigna dispositivos de otra cuenta.
Repetir las mismas claves conserva la fecha original y una sola suscripción activa.

## Configuración del transporte

GET /push/configuracion solo devuelve disponibilidad y la clave pública VAPID.
Cada transporte queda desactivado si faltan sus credenciales. Ejecuta
pnpm vapid:generate para crear tmp/vapid.env, ignorado por Git; no sobrescribe
archivos existentes ni imprime claves. Copia sus valores a la configuración
privada de API y worker y sustituye el contacto por el del servicio. Conserva
las claves entre reinicios. El par de claves se valida al iniciar.

FCM requiere FCM_PROJECT_ID, FCM_CLIENT_EMAIL y FCM_PRIVATE_KEY; el SDK se carga
solo cuando corresponde enviar. No se usa una credencial por omisión ni se
busca una cuenta de Google en la máquina. El cliente Android se prepara en T8.3.

## Entrega y reintentos

El worker consume notificaciones_push de pg-boss por empresa. La agenda mínima
publica transaccionalmente y queda dormida hasta otro aviso o un reintento;
los lotes se limitan a 20 candidatos y 50 segundos de trabajo. Cada entrega
comprueba de nuevo sesión, membresía, derechos y suscripción activa. No envía
avisos leídos, de más de 24 horas o anteriores al registro push del dispositivo.
Cobranza exige notificar_push, permiso de cobro, consentimiento, privacidad,
destinatario y deuda vigente; tareas comprueba asignación y cliente accesible.

Un envío confirmado se conserva por aviso y suscripción. Los fallos transitorios
esperan 1, 5, 15 y 60 minutos y terminan tras cinco intentos. Un 404 o 410 de Web
Push, o token FCM caducado, desactiva esa suscripción. La bandeja sigue disponible
aunque el envío falle. No se guardan cuerpos de errores ni tokens en logs.

La entrega externa admite repetición si el proveedor acepta y después falla la
confirmación local. El mensaje genérico usa una etiqueta de agrupación fija;
no se afirma entrega exactamente una vez ni se altera dinero desde el worker.

## Copia del dispositivo

La bandeja conserva hasta diez páginas de 50 avisos en meta de Dexie, por filtro
y cursor. Cada página tiene fecha, huella de derechos y generación, dentro del
contexto de usuario, negocio y membresía. Retirar lecturas elimina esas páginas
y bloquea respuestas anteriores. No se guardan endpoints ni payloads push ahí.

Marcar leída requiere conexión y adopta el acuse oficial antes de actualizar la
copia. Ese acuse actualiza las páginas ya guardadas e invalida consultas en vuelo,
para que no reaparezca el estado no leído. No agrega operaciones al outbox. Sin
red se consulta lo descargado; una página ausente se identifica como no guardada.

La bandeja se abre desde Más y el menú de escritorio. Permite Todas o No leídas,
50 avisos por página y navegación a páginas más antiguas o recientes. Las listas
largas usan CDK; en escritorio hay tabla con fecha ordenable dentro de la página.
Los enlaces Revisar solo aparecen con acceso al módulo. El marcado exige red,
conserva la versión oficial y ante 401/403 retira la copia de esa visita.

## Activar avisos en la PWA

En Ajustes abre Avisos del dispositivo. Comprobar estado no solicita permiso.
Activar avisos solicita la suscripción en esa acción de la persona y después
registra el dispositivo y sus claves privadas con la API. La pantalla solo
muestra el estado; no conserva endpoint o claves en Dexie. El identificador
local del dispositivo se borra junto con la cuenta al cerrar sesión.

Desactivar avisos retira la suscripción en el servidor y en el navegador. Si
el navegador bloquea permisos, cámbialos desde sus ajustes; la bandeja funciona
sin activar push. En iPhone se requiere instalar la PWA en la pantalla de inicio.
Una operación anterior al cambio de cuenta no registra ni retira suscripciones
del contexto nuevo. Los E2E sustituyen PushManager: no contactan proveedores.

## Operación y comprobación

Inicia API y worker con la misma configuración privada. Usa pnpm worker:api
en desarrollo. En producción conserva HTTPS, las claves VAPID y el contacto
del servicio; no copies valores reales a .env.example. No se genera ni solicita
una cuenta FCM por omisión. La firma y configuración del cliente Android siguen
en T8.3. Las claves no se rotan en cada arranque.

Al cerrar la sesión, el worker deja de seleccionar ese dispositivo para el
negocio si ya no conserva otra sesión activa correspondiente. Un aviso ya
aceptado por el proveedor puede aparecer durante su vigencia de una hora y
conserva únicamente el texto genérico. Al tocarlo, la app exige su sesión.

Verifica con pnpm test:notificaciones:api y pnpm e2e:notificaciones, que incluyen
build, o con sus variantes :compilada tras compilar. La selección PostgreSQL
incluye recordatorios y seguridad. La prueba de envío sustituye proveedores y
no valida un servicio externo. La revisión final transversal de accesibilidad
permanece en T9.3.

Fuentes técnicas consultadas: [Web Push](https://github.com/web-push-libs/web-push),
[SwPush](https://angular.dev/api/service-worker/SwPush) y
[Firebase Admin Messaging](https://firebase.google.com/docs/cloud-messaging/send/admin-sdk).

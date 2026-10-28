# Núcleo

CRM, ventas, cobranza e inventario para micro y pequeñas empresas de México.
El proyecto está en construcción. Incluye CRM, ventas, cobranza, inventario,
panel y notificaciones, con borradores, emisión y captura de abonos sin conexión. El estado y lo que
falta están en [docs/PROGRESO.md](docs/PROGRESO.md).

## Requisitos

- Node.js 22.20 o posterior compatible (22 LTS o 24 LTS).
- pnpm 11.25.0, Git e Ionic CLI.
- PostgreSQL 18 local para desarrollo, sin Docker.

## Preparación

Ejecuta `pnpm install`. Consulta `docs/promp.md` y `docs/PROGRESO.md`
para conocer el alcance, el estado real y el punto de retoma.

## App web

Ejecuta `pnpm dev:app` y abre `http://localhost:8100`. En otra terminal puedes iniciar
`pnpm dev:api`: las llamadas `/api/**` usan el proxy al puerto 3000. Ambos servicios
comparten el origen del navegador para las cookies de sesión.

El comando anuncia `http://localhost:8100`, igual que `APP_ORIGIN` por omisión.
Usa esa dirección para iniciar y renovar la sesión. `localhost` y `127.0.0.1`
son orígenes distintos para el navegador; el dominio, protocolo y puerto deben
coincidir exactamente con `APP_ORIGIN`. Un 403 con «No se pudo verificar el
origen de la solicitud» indica que esa coincidencia no se cumple. Tras cambiar
la configuración del servidor, reinicia `dev:api`.

`pnpm e2e:desarrollo` comprueba el origen anunciado, login, renovación al recargar,
Clientes y cierre de sesión con Angular y el proxy reales. Requiere libres los
puertos 3000 y 8100; usa solo cuentas sintéticas en `nucleo_test` y conserva el
rechazo de orígenes ajenos. No sustituye `APP_ORIGIN` durante la prueba.

El servidor de desarrollo compila `shared` y sus dependencias de ejecución con
la app. Así incorpora los exports actuales del monorepo aunque exista una copia
vieja en la caché de optimización de Vite. Si falla la carga de módulos o la
apertura local, el mensaje incluye un código de diagnóstico sin contenido de
clientes ni credenciales. Una conexión cerrada se reabre conservando su contexto;
una apertura fallida puede volver a intentarse. El guardia de pendientes conserva
la confirmación antes de descartar cambios.

Con el API ya compilado, puedes ejecutar
`node scripts/desarrollo-origen.e2e.mjs --aislado` sin detener los servidores de
3000/8100. Usa puertos temporales y una cuenta sintética en `nucleo_test`.
Agrega `--capturas` para generar las seis vistas de error recuperable en
`docs/capturas/T2.1d2/`. La regresión comprueba recuperación, login, renovación,
Clientes, cierre, accesibilidad y que no se cargue `shared` desde la caché de Vite.
En esa variante solo se ajusta el origen del fixture al puerto temporal;
la configuración del usuario se conserva.

Después de `pnpm --filter shared build`, `pnpm --filter app build` genera `apps/app/www`, ignorado por Git y listo como entrada
de Capacitor. La base usa Ionic en modo md, componentes standalone y locale es-MX;
los módulos tienen carga diferida. Las pantallas de negocio se completan en sus
fases; acceso, Ajustes, Clientes, Productos e Importación ya están implementados.
Tailwind aporta únicamente utilidades (sin preflight), CDK está instalado y Public Sans
se sirve localmente con un solo archivo latino de menos de 27 KB.
Los colores y escalas viven en `apps/app/src/theme/tokens.css`; Ionic y Tailwind
consumen esos valores. `pnpm test:scripts` verifica contraste AA en ambos temas.
En `/ajustes`, con sesión activa, puedes consultar tu cuenta, elegir tema, texto
Normal o Grande (15 % más), modo ahorro y datos registrados del mes. Las
preferencias se guardan en el dispositivo y se sincronizan entre sus pestañas.
Tema y tamaño se aplican antes de Angular al recargar. El contador es aproximado:
incluye descargas medibles y los cuerpos enviados al sincronizar. No incluye
cabeceras de envío, otros envíos ni tráfico oculto por el dispositivo; un intento
interrumpido puede contar completo. Solo guarda mes y bytes, sin rutas ni contenido.
Los enlaces de privacidad y términos muestran las versiones del API y permiten
reintentar si no hay conexión. Conservan su indicación de borrador para revisión jurídica.
No se agregó ninguna plataforma nativa ni se generó un APK.

`/inicio` reúne los accesos de trabajo, acciones de captura y el estado real de
sincronización según los permisos y capacidades de la cuenta. Desde **Ver panel
del negocio** se abre `/panel`, con cinco indicadores oficiales, comparación de
ventas y tabla diaria. Requiere el permiso `panel.ver` y la capacidad `panel`; la cuenta
determina los documentos disponibles. Sin conexión conserva la última copia
fechada. La [guía del panel](docs/PANEL.md) explica sus cifras y actualización.

El dueño encuentra en Ajustes dos vistas de administración:

- `/ajustes/plan`: suscripción, vigencia, precios, capacidades y uso confirmado
  de usuarios, clientes, productos y archivos. Los límites vienen de la API.
- `/ajustes/equipo`: lista con búsqueda, filtro de estado, páginas y orden dentro
  de la página; invitaciones por correo; edición de rol, estado y alcance del
  vendedor. Los cambios de acceso piden confirmación. Un conflicto de versión
  conserva la propuesta y exige actualizar antes de volver a guardar.

Equipo requiere conexión para consultar y guardar; un corte de red conserva el
formulario abierto en memoria. Se retiran los datos al cambiar o cerrar la sesión.
El servidor comprueba cupos, capacidad Contador y la permanencia de un dueño activo.
La invitación aparece como miembro cuando se acepta; el envío muestra la respuesta
del servidor. En desarrollo los correos se consultan en `tmp/correos/`.

Con la API y la app compiladas, estas pruebas usan cuentas sintéticas en `nucleo_test`
y generan las seis capturas de cada pantalla, con accesibilidad en ambos temas:

```text
node scripts/inicio-ui.e2e.mjs --capturas
node scripts/plan-ui.e2e.mjs --capturas
node scripts/equipo-ui.e2e.mjs --capturas
```

La capa local incluye Dexie versionado, repositorios reactivos, escrituras
de clientes con cola atómica, descargas transaccionales y confirmación de envíos
que conserva los cambios posteriores y las dependencias. Su contrato y pruebas están en
[Datos locales](docs/DATOS_LOCALES.md). La API ya admite
`POST /api/v1/sync/push` para crear, actualizar y eliminar clientes, con
idempotencia, conflictos por campo y comprobaciones de permisos y cupo.
[Sincronización](docs/SINCRONIZACION.md) describe el contrato y sus pruebas.
`GET /api/v1/sync/bootstrap` y `GET /api/v1/sync/pull` descargan los catálogos
disponibles y clientes autorizados en páginas de hasta 50, con cursores firmados
y ventana de traslape. Incluyen productos, categorías y almacenes autorizados; existencias
solo con el módulo inventario. Omite costos sin permiso también en la copia local.
Las lecturas del catálogo siguen disponibles al reducir un límite de creación.
El motor se activa tras restaurar sesión, volver al primer plano, recuperar conexión
o crear una operación local. Pausa al ocultar o perder
red y conserva los pendientes. `/sincronizacion` muestra estado, conteos, botón
manual y pendientes por revisar. El E2E real comprueba captura sin red y reconexión
con dos pestañas sin duplicados. [Clientes](docs/CLIENTES.md) describe la captura,
ficha, relaciones y pruebas reales de su interfaz.

`/productos` consulta el catálogo local; altas, edición, categorías e imágenes
requieren conexión. [Productos](docs/PRODUCTOS.md) documenta permisos, compresión
y pruebas. `/importar` ofrece el asistente de CSV/xlsx para planes con importar_excel:
archivo/plantilla, mapeo y vista previa, confirmación y resultado. Ejecuta además
`pnpm worker:api` para validar archivos. [Importaciones](docs/IMPORTACIONES.md)
describe límites, reanudación por URL y aplicación sin duplicados. Las pruebas
completas se ejecutan con `pnpm e2e:productos:real` y `pnpm e2e:importaciones:real`;
ambas usan datos sintéticos de nucleo_test, sin modificar datos de desarrollo.

[CRM](docs/CRM.md) documenta la API de etapas, oportunidades, tareas, actividades,
notas, plantillas y línea de tiempo, con permisos, capacidad crm_avanzado y
sincronización. `pnpm test:db` verifica la integración real. La interfaz incluye
notas, tareas, oportunidades y WhatsApp. `pnpm e2e:crm` prueba el recorrido real;
`pnpm e2e:crm:sinred` prueba captura local, reconexión y pérdida de respuesta.
[CRM sin conexión](docs/CRM_SIN_CONEXION.md) describe pendientes, dependencias y
restricciones de sesión. Los eventos documentales y variables de cobro se conectan
desde las respectivas fases de ventas y cobranza.

[Cotizaciones](docs/COTIZACIONES.md) documenta la lista, el detalle y el editor
conectados a la copia local: clientes, productos, cálculos exactos y borradores
persistentes con cola. Al reconectar se conserva el UUID y se asigna el folio
oficial. PDF, conversiones y vencimiento automático están integrados. Las acciones
de estado y conversión requieren conexión y una copia oficial sin pendientes.
`pnpm test:cotizaciones:api`, `pnpm e2e:cotizaciones` y
`pnpm e2e:cotizaciones:sinred` verifican API y navegador. El botón directo de
WhatsApp del detalle sigue en T6.5o; los pedidos y notas conservan su sincronización pendiente.

Las rutas de negocio `/clientes`, `/productos`, `/importar`, `/ventas`, `/cobranza`, `/inventario`, `/inicio`,
`/mas` y `/ajustes` exigen sesión; sin ella redirigen a `/acceso`. Los permisos y
capacidades filtran el menú y bloquean la carga de módulos. El acceso HTTP y las
pantallas de registro, verificación, login y recuperación ya están implementados.
Los módulos de negocio se completarán en sus tareas. `pnpm e2e:app` comprueba rutas,
sus títulos y modo md.
Para repetir la revisión visual usa las vistas de desarrollo descritas abajo.
En Windows usa Edge instalado; en otros entornos prepara Chromium con
`pnpm exec playwright install chromium`. Las capturas se guardan en `docs/capturas/`.
`pnpm e2e:tema` comprueba arranque, preferencias y cambios del sistema/pestañas.
Después de compilar la app, `pnpm e2e:tema --produccion` prueba el build con la CSP
de Caddy en un servidor local efímero; comprueba además la protección de Ajustes
sin sesión y la exclusión de las vistas y datos de ejemplo. El selector se prueba
en desarrollo hasta disponer del acceso real. No requiere Docker ni publica archivos.

La galería de diseño está en `http://localhost:8100/dev/estilos`, solo en desarrollo.
`pnpm e2e:estilos` comprueba componentes, validación, tabla y modal en los tres tamaños
y ambos temas. `pnpm e2e:estilos T2.4a` genera también las capturas de sus estados;
`pnpm capturas:app T2.4a /dev/estilos` genera las seis vistas iniciales.
La galería y sus ejemplos se excluyen al compilar para producción.
`pnpm --filter app test` ejecuta las pruebas Angular de acceso, guardias y red;
también forman parte de `pnpm test`. La sesión HTTP se conecta en T2.5.
La vista `http://localhost:8100/dev/navegacion/ajustes` permite revisar el layout
con una sesión sintética aislada, sin credenciales ni llamadas al API. La variante
`/dev/navegacion-basica/clientes` permite revisar el acceso con solo CRM. Ambas se
excluye de producción. `pnpm e2e:navegacion` comprueba enlaces, teclado, selección
y desconexión en los tres tamaños y ambos temas; agrega `--capturas` para regenerar
las dieciocho imágenes de `docs/capturas/T2.4/`.

## Archivos privados

El módulo de archivos ya prepara almacenamiento privado y procesamiento de imágenes
(T4.1e1). `STORAGE_DIR`, por omisión `./tmp/archivos`, se resuelve contra la raíz
del repositorio, independientemente del directorio de arranque. Producción usa el
volumen `/datos/archivos` de la plantilla. Solo el usuario del proceso debe poder
modificarlo; nunca se sirve como directorio público ni se agrega a Git o al service
worker. Las claves se generan en el servidor y no contienen nombres originales.

El procesador acepta JPEG, PNG y WebP estáticos de hasta 5 MiB y 20 millones de
píxeles; verifica contenido con `file-type` y lo decodifica con `sharp`. Regenera
WebP de hasta 1024 px y 150 KiB, más miniatura de hasta 200 px y 30 KiB, sin ampliar
ni conservar EXIF, XMP o perfiles originales. Aplica orientación y conserva alfa.
El puerto de disco limita cada objeto a 10 MiB y entrega tamaño y SHA-256 de sus
bytes. Los errores no incluyen contenido, nombres ni rutas del sistema.

Con sesión y permisos de inventario, `POST /api/v1/productos/{id}/imagen` recibe
un formulario multipart con `version` textual e `imagen` (JPEG, PNG o WebP estático).
Devuelve el producto con nueva versión e `imagen_archivo_id`, ocultando costos sin
permiso. `GET /api/v1/productos/{id}/imagen?variante=miniatura` devuelve la miniatura;
sin variante devuelve el principal. Ambas consultas requieren sesión y permiso,
usan `no-store` y nunca muestran rutas del servidor. La UI se completa en T4.5.
Reemplazar o limpiar la imagen exige la versión actual. PATCH con
`imagen_archivo_id: null` la limpia; DELETE de producto retira también la imagen.
Las referencias compartidas se conservan y ambas salidas cuentan en la cuota.
La miniatura ya conserva sus propios metadatos privados junto al principal y
ambos tamaños cuentan para el uso de almacenamiento. `pnpm archivos:limpiar`
simula la búsqueda de objetos de más de 24 horas sin referencia confirmada;
`pnpm archivos:limpiar --aplicar` retira esos objetos individualmente. Usa
DATABASE_URL con nucleo_app y STORAGE_DIR configurados, sin servidor HTTP.
Conserva filas activas o todavía referenciadas y se detiene si no puede comprobar
la base. No borra directorios ni sigue enlaces. El operador debe ejecutarlo
periódicamente; su programación en el worker corresponde a T7.2. Mientras tanto,
objetos de cargas fallidas o reemplazos pueden seguir ocupando disco físico.
Para verificar esta base ejecuta `pnpm --filter api test -- --runTestsByPath
src/archivos/disco-storage.service.spec.ts src/archivos/imagen-producto.service.spec.ts`
y, después de `pnpm --filter api build`,
`node --test scripts/imagen-producto.integration.mjs` (sin base de datos).

## Base de datos local

1. Copia `.env.example` a `.env` si todavía no existe.
2. Configura `DATABASE_ADMIN_URL` con el usuario administrador del PostgreSQL local
   en el puerto 5432. La URL administrativa se usa únicamente para preparación.
3. Ejecuta `pnpm db:setup`. Crea `nucleo_dev` y `nucleo_test`, los roles
   `nucleo_migrator` y `nucleo_app`, las extensiones y sus permisos.
   Las contraseñas de los roles se generan y guardan en `.env` sin mostrarse.
4. Ejecuta `pnpm db:check` y `pnpm check:env`.

Puedes repetir la preparación sin borrar datos ni cambiar las contraseñas existentes.
Conserva `.env` mientras existan esos roles. Una configuración incompatible se rechaza;
no se recupera mediante cambios automáticos de contraseña o de dueño de bases existentes.
La API usará `DATABASE_URL` (rol sin privilegios administrativos); las migraciones
usarán `DATABASE_MIGRATION_URL`. Las pruebas usan las mismas credenciales en `nucleo_test`.

## Esquema Prisma

`apps/api/prisma/schema.prisma` contiene identidad, planes, suscripciones, archivos,
clientes y sus contactos, direcciones y etiquetas, sincronización y las siete tablas
de catálogo/inventario. Las catorce migraciones actuales crean 43 tablas; los módulos
restantes agregarán sus tablas en su propia tarea.

- `pnpm db:validate`: valida el esquema sin conectarse a PostgreSQL.
- `pnpm db:generate`: genera el cliente CommonJS en `apps/api/src/generated/prisma`.
- `node scripts/db-prisma.mjs format`: aplica el formato oficial de Prisma al esquema.

El cliente generado no se versiona. Ejecuta `pnpm db:generate` después de instalar o
cambiar el esquema. La herramienta local admite únicamente acciones previstas y destinos
`nucleo_dev`/`nucleo_test`; no ofrece `reset` ni `db push`.

Después de `pnpm db:setup`, aplica las migraciones versionadas:

1. `pnpm db:migrate`: migra `nucleo_dev` como `nucleo_migrator`.
2. `pnpm db:migrate --test`: migra `nucleo_test` con el mismo rol.
3. `pnpm test:db`: verifica restricciones, triggers, privilegios y aislamiento real
   con datos sintéticos, dentro de transacciones que se revierten al terminar.

La migración inicial instala extensiones, `f_unaccent`, el trigger de versión y RLS.
Las relaciones de negocio y los archivos de logo se limitan a la misma empresa.
Contacto, dirección, etiqueta y cliente_etiqueta también fuerzan RLS y conservan
versiones y borrado lógico; la API no tiene permiso de borrado físico en esas tablas.
Cliente_etiqueta usa la llave empresa/cliente/etiqueta y un UUID adicional por empresa
para sincronización. Reactivar una relación conserva su identidad. Los contactos,
direcciones y etiquetas registran versiones internas por campo, igual que cliente;
los endpoints de contactos están disponibles desde T4.2c1, los de direcciones
desde T4.2c2 y los principales de clientes desde T4.2b. El catálogo de etiquetas
se incorpora en T4.2c3a y sus asociaciones en T4.2c3b;
la sincronización de estas relaciones se completa en T4.2d.
Los catálogos de sistema son de consulta para la API y su historia de migraciones no
es accesible desde `nucleo_app`. Repetir `db:migrate` conserva tablas y datos.

Siembra los datos iniciales con `pnpm db:seed` y `pnpm db:seed --test`. Se crean los
cuatro planes, sus límites y capacidades, los cuatro roles, permisos, unidades,
impuestos y métodos de pago. Los datos declarativos están en
`apps/api/prisma/semilla.json`; el producto consulta las tablas. Repetir la siembra
conserva identificadores y los valores que ya se hayan modificado en la base.
Los cambios futuros a datos existentes deben hacerse mediante una migración explícita.

`pnpm test:db` también verifica la siembra y abre el contexto real de NestJS para
consultar con Prisma y `nucleo_app`. Las pruebas usan exclusivamente `nucleo_test`.
`pnpm typecheck`, `pnpm test` y `pnpm build` preparan los recursos generados necesarios,
por lo que no dependen de archivos compilados de una sesión anterior.

## API en desarrollo

- `pnpm dev:api`: compila el paquete compartido y arranca la API con recompilación de TypeScript.
- `GET http://127.0.0.1:3000/api/v1/health`: devuelve el estado del proceso, sin consultar la base.
- `http://127.0.0.1:3000/api/docs`: documentación Swagger, solo con `NODE_ENV=development`.
  La especificación está en `/api/docs-json` y `/api/docs-yaml`.
- `pnpm --filter api test`: ejecuta Jest y las pruebas HTTP con Supertest.
- `pnpm worker:api`: compila e inicializa el contexto de trabajos sin servidor HTTP.

La configuración se valida con Zod. En desarrollo se lee el `.env` de la raíz;
en pruebas y producción solo se usan variables del proceso. `PORT` vale `3000` por
omisión, `HOST` usa `127.0.0.1` en desarrollo y `0.0.0.0` en producción. `APP_ORIGIN`
debe ser un origen HTTP o HTTPS, sin ruta ni credenciales. Los errores de configuración
no incluyen valores recibidos. Para los flujos de acceso configura `JWT_ACCESS_SECRET`
como se indica en la sección de autenticación.

`DATABASE_URL` se valida y solo admite el rol `nucleo_app` y las bases `nucleo_dev`,
`nucleo_test` o `nucleo_prod`, sin parámetros de conexión adicionales. En modo test
únicamente admite `nucleo_test`. Las conexiones de administrador y migraciones no
se exponen en la configuración del servidor. `PrismaService` comparte un cliente por
contexto NestJS, abre el pool al primer acceso a datos y lo cierra al terminar.
El endpoint health sigue verificando únicamente el proceso; puede iniciar sin base.

## Contexto de empresa

Los servicios de negocio deben usar `TenantContext.db`, el cliente transaccional de la
petición, y `TenantContext.sesion` para la empresa, usuario y membresía. El acceso fuera
del contexto se rechaza. No se debe usar el cliente base de Prisma para consultar o
escribir tablas de empresa.

`TenantInterceptor` abre una transacción, fija `app.empresa_id` con `set_config(..., true)`
y confirma después del controlador y de la validación de salida. Cualquier error revierte
los cambios. El contexto es independiente entre peticiones concurrentes; las llamadas
anidadas con la misma sesión comparten la transacción y no pueden cambiar su identidad.
La espera de conexión es de hasta 5 segundos y la transacción tiene un máximo de 15.

Las rutas NestJS requieren sesión por omisión; `@Publico()` declara las excepciones
de health y auth. `@Autenticado()` puede exigirla en un método de una clase pública.
El interceptor solo acepta la propiedad de servidor `SESION_AUTENTICADA`, que asigna
la guardia después de verificar el JWT. Nunca toma empresa del cuerpo,
de la ruta ni de cabeceras. Las peticiones sin identidad no abren transacciones empresariales.
Los trabajos de una sola empresa pueden usar `TenantContext.ejecutar` con una identidad
obtenida por el servidor. Las pruebas HTTP de aislamiento usan sesiones reales y JWT
firmados con una llave sintética; sus controladores solo existen en el módulo de prueba.

El worker aún no tiene consumidores de colas (T7.2); inicializa sus proveedores y termina
al no haber trabajos o conexiones activos. El endpoint health comprueba que el proceso
HTTP responde; las conexiones y permisos de PostgreSQL se comprueban con `pnpm db:check`.

## Seguridad HTTP y errores

Helmet envía CSP con scripts del mismo origen, `nosniff` y `Referrer-Policy: no-referrer`.
HSTS se habilita solo en producción. En desarrollo se permiten estilos en línea para
Swagger; en pruebas y producción no se publica la documentación ni se permite ese estilo.

La PWA usa `/api/v1` desde el mismo origen, con el proxy de Angular en desarrollo.
CORS habilita credenciales únicamente para `https://localhost` y `capacitor://localhost`.
`APP_ORIGIN` no abre un origen adicional en CORS. Una respuesta sin permiso CORS puede
seguir llegando al cliente HTTP: el navegador impide que otro origen la lea.
CORS no sustituye la autenticación ni la autorización.

El límite inicial es de 120 peticiones por minuto, IP y manejador, dentro de cada proceso.
Al rebasarlo se responde 429 con `Retry-After`. No se confía en `X-Forwarded-For` enviado
por el cliente. Las rutas autenticadas tienen además un cupo por usuario, ruta y proceso,
compartido entre IP, dispositivos y empresas de la cuenta, con cabeceras `X-RateLimit-Usuario`.
Las rutas de acceso tienen límites por IP más estrictos. El analizador JSON acepta objetos y arreglos
hasta 256 KiB; cada DTO valida después su estructura con los esquemas de `shared`.

Los errores usan `application/problem+json`, con un `code` estable y un `detail` en
español. El filtro oculta mensajes originales, rutas consultadas, trazas y entradas
del usuario. `ProblemException` permite detalles de negocio escritos por el servidor;
nunca debe recibir mensajes de otras excepciones ni datos capturados. Ejemplo:

```json
{
  "type": "about:blank",
  "status": 403,
  "code": "LIMITE_DEL_PLAN",
  "title": "Límite del plan alcanzado",
  "detail": "Se alcanzó el máximo de clientes.",
  "limite": "clientes",
  "usado": 30,
  "maximo": 30
}
```

Las peticiones que alcanzan el registro HTTP reciben un `X-Request-Id` generado por el
servidor. Los registros JSON conservan identificador, método, estado y duración; omiten
URL, IP, cabeceras, cuerpos, mensajes originales de error y secretos. Usa mensajes fijos
y metadatos técnicos al registrar eventos; no escribas datos personales en el mensaje.

Los DTO creados con `createZodDto` se validan globalmente. Declara las respuestas con
`@ZodResponse`: la serialización valida la salida y descarta campos que el esquema no
incluya; una salida inválida genera un error interno sin mostrar sus datos.

## Estructura

Los fundamentos de autenticación usan Argon2id y JWT de 15 minutos. Para preparar
la llave local, ejecuta `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`
y guarda el resultado en `JWT_ACCESS_SECRET` dentro de `.env`, sin compartirlo.
Sin esa llave, health sigue disponible y las operaciones de JWT se rechazan.
El adaptador de correo local guarda mensajes en `tmp/correos/<id>.json`, ignorado por
Git; consola solo muestra su identificador. No lo uses en producción.

Para probar el registro, ejecuta `pnpm db:migrate`, `pnpm db:seed` y `pnpm dev:api`.
En desarrollo están disponibles estas rutas, con base `/api/v1`:

- `GET /auth/documentos`: textos y versiones que se aceptan al registrar.
- `POST /auth/registro`: `correo`, `password`, `nombre`, `nombre_empresa`,
  `acepta_terminos: true`, `terminos_version`, `acepta_aviso_privacidad: true` y
  `aviso_privacidad_version`. Usa las versiones del endpoint anterior. Devuelve 202.
- `POST /auth/verificar-correo`: `{ "token": "valor-del-fragmento-del-enlace" }`.
  Copia el token del correo local; caduca en 24 horas y solo funciona una vez.
- `POST /auth/login`: `{ "correo": "persona@ejemplo.invalid", "password": "tu contraseña" }`.
  Exige correo verificado; cinco fallos bloquean 15 minutos. Devuelve `access_token`,
  `token_type: "Bearer"` y `expires_in: 900`. Web recibe refresh en cookie HttpOnly;
  con `X-Client: native`, lo recibe en `refresh_token` dentro del cuerpo.
- `POST /auth/refresh`: entrega otros tokens y revoca el refresh anterior. PWA envía
  `{}` con su cookie y `Origin` igual a `APP_ORIGIN`; native envía `{ "refresh_token": "valor" }`
  y `X-Client: native`. La familia vence 30 días después del login. Reutilizar un token
  anterior cierra esa familia: el cliente debe coordinar una sola renovación a la vez.
- `POST /auth/logout` y `POST /auth/logout-todos`: usan el mismo transporte de refresh.
  Cierran ese dispositivo o todos los del usuario y eliminan la cookie web. El cierre
  de todos exige un refresh vigente. Las respuestas no incluyen tokens.
- `POST /auth/empresas`: usa el transporte de refresh para listar tus membresías activas
  sin rotar la sesión. Acepta `limit` (1 a 50) y `cursor`; devuelve `datos` y
  `siguiente_cursor`. Continúa si hay cursor, incluso cuando una página esté vacía.
- `POST /auth/cambiar-empresa`: agrega `membresia_id` al cuerpo del transporte de refresh.
  Solo permite una membresía propia vigente. Devuelve nuevos tokens para ese negocio,
  conserva el vencimiento de la familia e invalida el access anterior. Coordina este
  cambio con la renovación: reutilizar el refresh consumido revoca toda la familia.

Los textos legales son borradores pendientes de completar y revisar en T8.4; las
rutas de registro se rechazan en producción mientras se prepara esa versión y el
correo externo. La autenticación y los permisos del API están implementados;
las capacidades, modos de acceso y cupos transaccionales están preparados.
El registro no entrega una sesión antes de verificar el correo.

`POST /auth/olvide-password` y `POST /auth/reenviar-verificacion` reciben
`{ "correo": "persona@ejemplo.invalid" }` y responden 202 sin revelar si existe la cuenta.
Los enlaces quedan en el correo local; se permite uno por tipo y usuario cada 60 segundos.
`POST /auth/restablecer-password` recibe `{ "token": "valor-del-enlace", "password": "tu nueva contraseña" }`.
El enlace vence en 45 minutos; usarlo cambia la contraseña y cierra todos los dispositivos.
La verificación reenviada vence en 24 horas. Un enlace nuevo reemplaza al anterior del mismo tipo.

`GET /api/v1/me` exige `Authorization: Bearer <access_token>` y entrega el perfil propio,
la empresa de la sesión, la membresía y los permisos efectivos. Verifica también la sesión
y membresía en PostgreSQL: un JWT todavía firmado se rechaza después de revocarlo,
rotarlo o cambiar el rol. La cookie de refresh sola no autoriza este endpoint.

`GET /api/v1/empresa/suscripcion` usa el mismo bearer y devuelve el plan, precios,
capacidades, límites y uso de la empresa de la sesión. Incluye el estado efectivo
por fecha y el modo de acceso: escritura, lectura o exportación. Los ajustes vigentes
y cambios de plan se reflejan en la siguiente consulta; bajar de plan conserva los datos.
`@RequiereCapacidad('inventario')` comprueba las capacidades de la suscripción antes
de ejecutar la operación. Las suscripciones vencidas permiten consulta/exportación;
las canceladas, exportación. La cuenta y el cierre de sesión siguen disponibles.
`@CuentaContra('clientes')` comprueba el cupo antes de crear una fila. Para lotes y
archivos, `LimitesService` recibe el incremento completo (bytes en archivos) y mantiene
el bloqueo, conteo y escritura en la transacción de empresa. Los módulos de catálogo
registrarán sus contadores reales en T4.1/T4.2; un contador ausente impide crear registros.
El servicio también debe usarse en importación y sincronización, junto con sus permisos.

`GET /api/v1/unidades` y `GET /api/v1/impuestos` consultan catálogos con bearer,
permiso `inventario.ver` y algún módulo CRM/ventas/inventario vigente. Aceptan
`limit` (1–50), `cursor` (UUID del último resultado) y `q` (nombre o clave, sin acentos
y con tolerancia a errores pequeños); devuelven `datos` y `siguiente_cursor`.
Los impuestos incluyen las filas del sistema y las propias, conservando `empresa_id`
nulo para distinguir las globales. Las unidades del sistema son de solo consulta.
Ejemplo: `GET /api/v1/unidades?limit=2&q=kilogramo`.

`/api/v1/categorias` permite listar y crear; `/{id}` permite consultar, editar
con `PATCH` y eliminar con `DELETE`. Usa la misma consulta y disponibilidad que
los catálogos; consultar requiere `inventario.ver` y guardar `inventario.mover`.
Crear recibe `{ "nombre": "Herramientas", "padre_id": null }`; editar requiere
`version` y al menos `nombre` o `padre_id`. `padre_id: null` devuelve la categoría
a la raíz. Eliminar recibe `{ "version": 1 }`, devuelve la evidencia del borrado
lógico y exige reasignar antes las hijas y los productos activos. Una versión
obsoleta responde `VERSION_CONFLICT`; un ciclo responde `ESTADO_INVALIDO`.
Las categorías solo se administran con conexión y no consumen cupo de productos.
Su descarga por sincronización se completará en T4.1f.

`POST /api/v1/impuestos` agrega un impuesto propio, con los mismos módulos y
permisos de escritura que categorías. Ejemplo de cuerpo:
`{ "clave": "iva_16", "nombre": "IVA del negocio", "tipo": "IVA", "tasa": "0.16", "codigo_sat": "002" }`.
La tasa viaja como texto y se devuelve con cuatro decimales; `exento` exige `null`.
`codigo_sat` es opcional. Solo se permite un impuesto propio por clave en cada
empresa: repetirla responde `409 ESTADO_INVALIDO`. La fila global con esa clave
permanece disponible y conserva su id. La empresa se toma de la sesión y los
impuestos propios aparecen en GET y en las descargas de sincronización existentes.
`GET /api/v1/impuestos/{id}` devuelve el detalle con `version`, fechas y autoría,
para filas globales o propias vigentes. Lista y alta conservan sus siete campos.
`PATCH /api/v1/impuestos/{id}` edita solo los propios con la versión conocida y
al menos un campo; por ejemplo `{ "version": 1, "nombre": "IVA editado" }`.
El servidor valida juntos la clave, el tipo y la tasa usando los valores vigentes.
`DELETE /api/v1/impuestos/{id}` recibe `{ "version": 2 }` y conserva el registro
retirado. Exige reasignar o eliminar lógicamente los productos que lo usan.
Ambas mutaciones requieren `inventario.mover`; una versión obsoleta responde
`409 VERSION_CONFLICT`. Las filas globales y ajenas no se pueden editar ni retirar.
Las claves propias siguen reservadas después de retirarlas; no se reutilizan con
otra alta ni desde otro impuesto. La sincronización entrega la versión oficial y
la retirada para que deje de aparecer en el dispositivo.

El servicio interno `InventarioService.registrarMovimiento` registra el libro y la
existencia dentro de la transacción de empresa. Repetir una clave con los mismos datos
conserva el resultado original. Los endpoints de movimientos se implementarán en T7.1.
Para verificarlo: `pnpm build` y después
`node --test --test-concurrency=1 scripts/inventario.integration.mjs scripts/catalogos.integration.mjs scripts/categorias.integration.mjs`.
El CRUD de impuestos tiene su suite en `scripts/impuestos.integration.mjs`.

`/api/v1/almacenes` permite listar y crear; `/{id}` permite consultar, editar
con `PATCH` y retirar con `DELETE`. Comparte búsqueda, cursor, módulos y permisos
del catálogo. Crear recibe `{ "nombre": "Bodega", "es_principal": false }` y
usa `activo: true` por omisión. Editar y retirar requieren la versión conocida.
Promover con `{ "version": 1, "es_principal": true }` desmarca al principal anterior
en la misma transacción y actualiza también su versión. El principal debe estar
activo; para desactivarlo o retirarlo hay que seleccionar antes otro principal.
Un saldo de existencias positivo o negativo impide desactivar o retirar el almacén.
La retirada conserva los movimientos históricos. Son operaciones con conexión;
su descarga por sync se completará en T4.1f. Pruebas: `scripts/almacenes.integration.mjs`.

Los endpoints de negocio usan `@Permisos('modulo.accion')`. Sus comprobaciones se
ejecutan después de validar la membresía y dentro de la transacción de empresa.
`AutorizacionService` resuelve los mismos permisos que recibe `/me`, ofrece filtros
por responsable y la proyección de clientes permitida para caja o almacén.
Los filtros deben combinarse con `AND` y el propietario debe obtenerse del registro
consultado con RLS. Declarar un permiso no sustituye esas restricciones de datos.
El vendedor cobra solo cuando su membresía tiene `puede_cobrar`, con alcance propio.
Contador conserva acceso de consulta y exportación.

El dueño administra sus membresías con `GET /api/v1/usuarios` (cursor, estado y búsqueda)
y `PATCH /api/v1/usuarios/{id}`. El identificador corresponde a la membresía y la edición
requiere `version`; permite rol, estado, alcance de clientes y cobro opcional del vendedor.
Suspender o dar de baja cierra sus sesiones solo en ese negocio. Reactivar comprueba el
cupo; activar Contador requiere su capacidad. El negocio siempre conserva un dueño activo.
`POST /api/v1/invitaciones` recibe `correo` y `rol` (vendedor, caja_almacen o contador).
Exige el permiso del dueño, la capacidad de Contador cuando corresponda y cupo disponible.
Responde 202 y envía el enlace al correo local; reenviar reemplaza el enlace anterior.
El token vence en siete días, es de un uso y solo se guarda su hash. Las invitaciones
pendientes no reservan lugares: el cupo se comprueba nuevamente al aceptar.

`POST /api/v1/invitaciones/aceptar` es público y recibe `token`, `password`,
`acepta_terminos: true`, `terminos_version`, `acepta_aviso_privacidad: true` y
`aviso_privacidad_version`, obtenidos de `/auth/documentos`. Si no tienes cuenta,
incluye `nombre`; si ya existe, usa su contraseña. Conserva el perfil de la cuenta
existente. Devuelve un mensaje sin tokens: después debes iniciar sesión.
La empresa se obtiene del enlace comprobado en el servidor. El localizador interno
`acceso_invitacion` conserva solo hash e identificadores y no admite escritura de la API;
la tabla de invitaciones mantiene su aislamiento por empresa.

`GET /api/v1/bitacora` permite al dueño y al contador consultar eventos de su negocio.
Acepta `limit` (1 a 50), `cursor`, `accion`, `entidad_tipo`, `entidad_id`, `usuario_id`,
`desde` y `hasta` (fechas ISO). Devuelve `datos` y `siguiente_cursor`; los identificadores
bigint son texto y el orden es del evento más reciente al anterior.
Registra consultas y cambios relevantes, incluido el cambio de rol con campos permitidos
antes/después, actor, IP truncada y el identificador de la petición. No copia cuerpos,
nombres, correos ni tokens. La API puede insertar y consultar la tabla, pero no modificar,
borrar ni truncar eventos. El cambio y su auditoría se confirman o revierten juntos.
También registra altas, verificación de correo, accesos correctos/fallidos, cambios de
empresa, cierres, aceptación de invitaciones y restablecimiento de contraseña. En un
acceso fallido, `usuario_id` indica la cuenta intentada y `creado_por` queda vacío.
Los errores sin una cuenta o empresa comprobable conservan el registro técnico minimizado.

- `apps/app`: Ionic y Angular, PWA y Android.
- `apps/api`: API NestJS y worker.
- `packages/shared`: esquemas y reglas de negocio compartidas.
- `infra`: plantillas de despliegue, sin despliegue automático.
- `scripts`: herramientas portables escritas en Node.js.
- `e2e`: pruebas de extremo a extremo.
- `docs`: instrucciones, decisiones y progreso por tarea.

## API de clientes

T4.2b incorpora `GET` y `POST /api/v1/clientes`, y `GET`, `PATCH` y `DELETE`
`/api/v1/clientes/{id}`. Exigen sesión y capacidad `crm`; leer requiere
`clientes.ver` y escribir requiere además `clientes.editar`. Las respuestas no
se almacenan en cachés HTTP.

La lista acepta `q`, `responsable_id`, `ciclo` (`prospecto`, `cliente`, `inactivo`),
`limit` de 1 a 50 y `cursor` UUIDv7. Ordena por ID ascendente y devuelve `datos` y
`siguiente_cursor`. Busca sin acentos por nombre, razón social, correo, RFC y
teléfonos, y admite parecido de nombre; los caracteres de consulta son literales.
No muestra clientes retirados, bloqueados ni anonimizados. El vendedor con alcance
propio solo consulta y modifica sus responsables; los filtros se intersectan con
ese alcance. Cambiar el alcance a todos se aplica al siguiente acceso.

Caja o almacén recibe solo `id`, `nombre`, `telefono` y `saldo_cache`, tanto en lista
como en detalle. Su búsqueda usa exclusivamente nombre y teléfono; los filtros
de ciclo y responsable responden 403 para evitar inferir datos privados. Contador
puede consultar datos completos y no escribir.

El alta recibe `tipo`, `nombre` y `ciclo`, más los campos opcionales del contrato
compartido. Por omisión asigna al miembro que captura; con alcance todos se puede
dejar responsable nulo o seleccionar otra membresía vigente del negocio. Correo y teléfonos
se normalizan; WhatsApp se almacena en E.164. `acepta_contacto: false` se conserva.
Saldo, origen, actores, empresa, marcas de privacidad y metadatos de conflicto
no se aceptan desde estos cuerpos. Los importes viajan como cadenas decimales.

`PATCH` exige `version` y al menos un cambio; `DELETE` exige un cuerpo con `version`.
Una versión obsoleta responde 409 `VERSION_CONFLICT` sin aplicar cambios. La baja es
lógica, conserva historia y libera cupo. El contador real de clientes y
`LimitesService` permiten hasta 30 en Gratis, incluso con altas simultáneas; el cupo
no impide editar o retirar existentes y reducir el límite no borra ni oculta datos.
La suscripción vencida conserva consulta; cancelada solo admite exportación.

REST y sync comparten `ClienteReglasService` para autorización, responsables,
conteo y escrituras. Mantienen usuario -> cupos -> cliente como orden de bloqueo,
revalidan la membresía después de esperar y usan una sola transacción con RLS.
Sync conserva el protocolo `op_id`, los conflictos por campo y el predominio del
borrado. REST usa coincidencia estricta de versión. Las mutaciones se auditan sin
capturar datos personales en los eventos; un fallo revierte evento y cambio.

T4.2c1 añade `GET` y `POST /api/v1/clientes/{cliente_id}/contactos`, y `GET`,
`PATCH` y `DELETE /api/v1/clientes/{cliente_id}/contactos/{id}`. Usan los mismos
permisos, capacidad y modo de suscripción que clientes. Contador puede consultar;
caja recibe 403 porque los contactos contienen datos privados. Se comprueban el
alcance y la disponibilidad del cliente antes de leer cualquier contacto: no se
admiten clientes retirados, bloqueados ni anonimizados. Cambiar el padre o usar
un contacto de otro cliente o negocio no permite ampliar el acceso.

La lista de contactos admite `limit` de 1 a 50, `cursor` UUIDv7 y `q` literal sin
acentos sobre nombre, puesto, correo y teléfonos; ordena por ID ascendente y
devuelve `datos` y `siguiente_cursor`. El alta recibe `nombre`, `es_principal` y,
opcionalmente, `puesto`, `correo`, `telefono` y `whatsapp`. Normaliza correo y
teléfonos. Puede haber varios principales. `cliente_id` se toma solo de la ruta
y se rechaza en los cuerpos. `PATCH` exige versión y al menos un cambio; permite
limpiar opcionales con `null`. `DELETE` exige versión y conserva la fila histórica.
Una versión obsoleta responde 409 sin modificar datos. Los contactos no consumen
cupo de clientes. Las respuestas usan `no-store` y no exponen `versiones_campos`.

Las escrituras conservan el orden usuario -> cupos -> cliente para coordinarse
con su baja o reasignación; las lecturas mantienen un bloqueo compartido del padre
hasta terminar. La auditoría de cambios se confirma en la misma transacción.
Prueba focalizada, después de compilar: `node --test scripts/contactos.integration.mjs`.
La sincronización de contactos sigue pendiente en T4.2d.

T4.2c2 añade `GET` y `POST /api/v1/clientes/{cliente_id}/direcciones`, y `GET`,
`PATCH` y `DELETE /api/v1/clientes/{cliente_id}/direcciones/{id}`. Reutiliza la
comprobación del cliente y sus bloqueos de `ClienteRelacionesService`, con los
mismos permisos que contactos: contador consulta y caja recibe 403. La empresa
y la autoría salen de la sesión; el cliente de la ruta no se admite en cuerpos
ni filtros y no se puede trasladar una dirección entre clientes.

El alta exige `tipo` (`fiscal` o `entrega`) y `calle`. Son opcionales `num_exterior`,
`num_interior`, `colonia`, `municipio`, `estado`, `cp` y `referencias`. El código
postal es texto de cinco dígitos, por ejemplo `"01234"`; los números de domicilio
también son texto, por ejemplo `"S/N"` o `"01-A"`. Los opcionales omitidos quedan
en `null` y se pueden limpiar con `null` mediante PATCH. No se limita a una sola
dirección de cada tipo. `PATCH` exige versión y al menos un campo; `DELETE` exige
versión y aplica baja lógica. Una versión obsoleta devuelve 409 `VERSION_CONFLICT`.

La lista admite `limit` de 1 a 50, `cursor` UUIDv7, `tipo` y `q` literal sin
acentos sobre los datos del domicilio. Combina estos filtros con el padre
autorizado, ordena por ID ascendente y devuelve `datos` y `siguiente_cursor`.
Las direcciones no consumen cuota de clientes. Las respuestas usan `no-store`
y omiten `versiones_campos`; la baja del cliente conserva su historia y retira
sus direcciones de las rutas operativas. La auditoría se confirma o revierte
con cada mutación. Prueba focalizada, después de compilar:
`node --test scripts/direcciones.integration.mjs`. Su sincronización sigue en T4.2d.

T4.2c3a incorpora `GET` y `POST /api/v1/etiquetas` y `GET`, `PATCH` y `DELETE`
`/api/v1/etiquetas/{id}`. Requieren `crm` y `clientes.ver`; administrar el catálogo
compartido requiere además `clientes.editar` con alcance `todos`. Vendedor con
alcance propio y contador lo consultan; caja no tiene acceso. La asignación a
clientes se incorpora en T4.2c3b, respetando el alcance de cada cliente.

El alta recibe `nombre` y opcionalmente `color` hexadecimal de seis dígitos o
`null`. El listado admite `limit` hasta 50, `cursor` UUIDv7 y `q` literal sin acentos.
PATCH exige versión y al menos un campo; permite limpiar color con `null`.
DELETE exige versión y conserva la fila histórica y su nombre reservado. Un
nombre exacto duplicado responde 409 `ESTADO_INVALIDO`; una versión obsoleta,
409 `VERSION_CONFLICT`. Las respuestas son `no-store`, sin metadatos internos.
Prueba después de compilar: `node --test scripts/etiquetas.integration.mjs`.

Las etiquetas de cada cliente se consultan con `GET /api/v1/clientes/{cliente_id}/etiquetas`
y `GET /api/v1/clientes/{cliente_id}/etiquetas/{id}`. La lista admite `limit` hasta
50, `cursor` UUIDv7, `q` literal sin acentos por nombre de etiqueta y `estado`:
`activa` por omisión o `retirada` para revisar vínculos retirados. El detalle
también permite consultar estos últimos. Ambos requieren cliente y etiqueta
vigentes y respetan el alcance actual. La respuesta contiene los metadatos de
`cliente_etiqueta`; los nombres y colores se consultan en el catálogo compartido.

`POST /api/v1/clientes/{cliente_id}/etiquetas` asigna o reactiva y responde 200.
El cuerpo es `{ "etiqueta_id": "UUIDv7", "version": null }` para un alta inicial;
repetirla mientras esté activa devuelve la misma asociación sin cambios. Si ya
se retiró, devuelve 409 `VERSION_CONFLICT`. Consulta su versión por el detalle o
la lista de retiradas y envía esa versión entera para reactivarla. Se conservan
su identificador, fecha de creación y autoría. Una versión antigua no cambia datos.

`DELETE /api/v1/clientes/{cliente_id}/etiquetas/{id}` exige `{ "version": 1 }` con
la versión vigente y aplica baja lógica. Permite retirar un vínculo conocido
aunque su etiqueta ya esté retirada. El cliente viene solo de la ruta y no se
pueden trasladar asociaciones a otros clientes o etiquetas. Las escrituras
requieren `clientes.editar`; vendedor con propios puede operar sobre sus clientes,
contador solo consulta y caja no recibe asociaciones. La suscripción controla
el modo de acceso. No hay cuota adicional de asociaciones.
Prueba después de compilar: `node --test scripts/cliente-etiquetas.integration.mjs`.
La sincronización de estas relaciones sigue en T4.2d.

## Control de versiones

Solo se crean commits locales en `main`. El usuario publica el repositorio.
Nunca agregues `.env`, respaldos, llaves de firma ni datos reales a Git.

## Calidad

`pnpm e2e:escritorio --capturas` comprueba el build a 375, 768, 1280 y 1440 px,
con ambos temas y tamaños de texto. Revisa acceso y registro, Ajustes, Más,
teclado y cambio de ancho conservando formulario, sesión y preferencias. Usa el
mismo fixture HTTP sintético de Ajustes; las capturas quedan en `docs/capturas/T2.9`.
Desde 992 px, Acceso separa cabecera/formulario, el registro distribuye los campos
y Ajustes aprovecha dos columnas, con el menú lateral existente.
`pnpm e2e:datos --capturas` compila una galería temporal y comprueba el patrón de
lista/tabla, orden compartido, importes y cabecera fija, además de los componentes.
No necesita dev:app ni modifica el build de producción. Los patrones para los
módulos pendientes se describen en `docs/ESCRITORIO.md`.

Después de compilar, `pnpm e2e:ajustes --capturas` comprueba perfil, preferencias
con teclado, persistencia, pestañas, contador del navegador, lectura/reintento de
documentos y cierre en seis vistas. Usa un API HTTP sintético, CSP y servidores
efímeros propios; genera capturas en `docs/capturas/T2.8c`.
`pnpm e2e:tema --produccion --capturas-texto` comprueba además la escala inicial
sin Angular y genera seis capturas de texto Grande en `docs/capturas/T2.8a`.

`pnpm preview:pwa` compila y sirve la PWA en `http://localhost:8100`, con la CSP de
Caddy y el API de desarrollo en el puerto 3000. Detén `dev:app` antes de ejecutarlo.
Se puede abrir e instalar desde un navegador compatible; termina con Ctrl+C.
El servidor se liga a loopback, por lo que las pruebas desde un teléfono real
necesitan el HTTPS del entorno de pruebas previsto para el despliegue.
`pnpm iconos:app` regenera favicon e iconos desde el monograma y los tokens.
Después de compilar, `pnpm e2e:pwa` verifica instalación con Chromium, apertura
sin red después de la primera visita y exclusión del API de CacheStorage.
La estructura del acceso se precarga; los módulos de negocio se descargan al usarse.
El motor de la fase 3 ya está activo. Después del build,
`node --test --test-concurrency=1 scripts/sync.e2e.mjs` comprueba captura sin red,
reconexión y exclusión de pestañas con el API y nucleo_test. Compila su arnés en
un temporal dentro del repositorio; las vistas de prueba quedan fuera del producto.
Para regenerar las seis capturas ejecuta `node scripts/sync.e2e.mjs --capturas`.
`node scripts/sync.e2e.mjs --caos` pierde una respuesta de push ya confirmado y
comprueba el reenvío sin duplicados. Las pruebas de push, incluidas en `pnpm test:db`,
cubren doble envío, sesiones independientes y relojes desfasados.

Acceso y Más ofrecen instalar cuando el navegador lo permite; iPhone muestra los
pasos para Safari. Una versión descargada ofrece Más tarde o Recargar y recuerda
guardar los cambios. La app comprueba versiones al volver a primer plano o recuperar
la conexión, sin recargar automáticamente.
`pnpm e2e:instalacion --capturas` revisa doce vistas con eventos de instalación
simulados. `pnpm e2e:pwa:actualizacion --capturas` sirve dos versiones en el mismo
origen y verifica el aviso real, posponer y recargar en seis vistas. Ambos comandos
usan el build ya compilado y servidores propios; las capturas quedan en
`docs/capturas/T2.7b` y `docs/capturas/T2.7c`.
La condición de instalación se verifica con Chromium: Lighthouse retiró su categoría
PWA, como se documenta en `docs/DECISIONES.md`.

Las pantallas de acceso están en `/acceso`: registro del negocio con documentos
versionados, inicio de sesión, verificación, reenvío y recuperación de contraseña.
En desarrollo el correo se consulta en `tmp/correos/`; los enlaces usan fragmento,
se retiran de la dirección al abrir y requieren una confirmación explícita.
Cerrar sesión está disponible en Ajustes.

`pnpm e2e:acceso:real` compila los paquetes y prueba el build con la CSP de Caddy,
el API real y PostgreSQL en `nucleo_test`. Usa las conexiones locales ya preparadas
con `db:setup`, `db:migrate --test` y `db:seed --test`; no imprime las credenciales.
Comprueba registro, verificación, login, rotación, recuperación y logout en celular
claro y escritorio oscuro. Captura el correo sintético en memoria, sin enviar correo
externo, y elimina solo las altas sintéticas de esa ejecución. Usa Edge si está
instalado; en otros entornos prepara Chromium con `pnpm exec playwright install chromium`.
No requiere mantener los servidores de desarrollo activos. Detén `dev:app` antes
de compilar shared y reinícialo después si estaba abierto.

Las verificaciones de presentación `e2e:acceso`, `e2e:registro` y `e2e:enlaces`
requieren `dev:app` en el puerto 8100 y usan HTTP simulado. Admiten `--capturas`.
`pnpm e2e:enlaces --capturas-respuesta` captura además el reintento de correo de T2.6d.
El registro en producción sigue pendiente de documentos revisados y correo real (T8.4).

- `pnpm lint`: ESLint y comprobación de formato con Prettier.
- `pnpm typecheck`: tipado estricto de scripts y paquetes.
- `pnpm test`: pruebas de herramientas y paquetes disponibles.
- `pnpm check:emoji`: verifica que el repositorio no contenga emojis.
- `pnpm format`: aplica formato; conserva las copias literales del prompt.
- `pnpm check:env`: versiones y conexión a PostgreSQL, sin imprimir credenciales.
- `pnpm build`: compila los paquetes disponibles (a partir de T1.1).

El pre-commit ejecuta `lint-staged` sobre los archivos preparados para el commit.
`pnpm install` instala ese hook. No sustituye las comprobaciones completas anteriores.

## Ventas: cotizaciones, pedidos y notas de venta

En Ventas puedes preparar cotizaciones y pedidos, editar tus borradores y
confirmar pedidos. Una cotización aceptada se convierte en un pedido confirmado
sin recapturar partidas ni cambiar precios históricos. El surtido permite entregar
cantidades parciales por partida; cancelar exige motivo y ningún surtido registrado.
Los pedidos no mueven inventario. Emitir una nota de venta registra las salidas y el saldo.

Las cotizaciones, los pedidos y los borradores de notas guardan primero en el
dispositivo, incluso al reabrir sin red con derechos locales vigentes. Puedes
dejar pendientes la emisión y el abono; el servidor confirma los saldos y las
existencias al sincronizar. Confirmar, surtir, cancelar y convertir pedidos requieren
conexión y una copia oficial sin cambios pendientes. Una respuesta incierta pide
comprobar el servidor antes de repetir. Los tres detalles
permiten vista previa, compartir y descargar PDF. Los conflictos de sincronización
conservan la propuesta en Pendientes por revisar.

- `pnpm test:pedidos:api`: compila y prueba REST, RLS, conversiones y concurrencia
  con datos sintéticos en `nucleo_test`.
- `pnpm e2e:pedidos`: compila y prueba captura, surtidos, cancelación, conversión,
  roles, pérdida de respuesta y accesibilidad con API real.
- `pnpm e2e:pedidos:sinred`: compila y prueba lista y detalle locales, captura,
  reinicio PWA, edición, PDF, reconexión y revisión de conflictos con API real.
- Después de compilar, `node scripts/pedidos-ui.e2e.mjs --capturas` regenera las
  doce capturas de 375x812, 768x1024 y 1280x800, claro y oscuro, en
  `docs/capturas/T6.3g`.

Las notas de venta pueden prepararse directamente o convertirse desde una cotización
aceptada o un pedido confirmado, parcial o surtido. Conservan las partidas y precios
acordados. Al emitir se copia el costo vigente, se calcula el vencimiento por
condición de pago y se registran inventario y saldo en una sola transacción.
Cancelar requiere permiso, motivo y ningún pago aplicado; devuelve el inventario.
Caja puede emitir sin ver costos. Contador tiene consulta. Los pagos en línea
están disponibles en Cobranza. Los borradores pueden guardarse y editarse sin conexión; su PDF también
está disponible después de preparar sus recursos.

Si la respuesta de emisión se pierde, usa «Reintentar emisión»: conserva la misma
operación y no vuelve a registrar la venta. En cancelación o conversión, actualiza
el documento para consultar el resultado oficial antes de intentar de nuevo.

- `pnpm test:notas-venta:api`: compila y prueba contratos, dinero, RLS, folios,
  concurrencia, saldos, existencias y conversiones en `nucleo_test`.
- `pnpm e2e:notas-venta`: compila y prueba los flujos con API real, roles,
  respuestas perdidas, conflictos y accesibilidad.
- Después de compilar, `node scripts/notas-venta-ui.e2e.mjs --capturas` regenera
  dieciocho capturas en `docs/capturas/T6.4g`.

## PDF de ventas

`GET /api/v1/cotizaciones/{id}/pdf` descarga el documento privado con sesión,
permisos de lectura y capacidades `ventas` y `cotizacion_pdf` vigentes.
Respeta el alcance del vendedor y el bloqueo del cliente. Contador puede consultar;
Caja no recibe cotizaciones. La descarga conserva partidas y precios históricos,
excluye notas internas y costos, y registra un evento mínimo de auditoría.
No cambia la versión del documento ni consume almacenamiento de archivos.

- `pnpm test:cotizaciones:pdf`: compila y verifica la descarga con PostgreSQL
  real en `nucleo_test`, roles, aislamiento, capacidades y cabeceras privadas.
- `pnpm pdf:cotizacion:ejemplo`: regenera el ejemplo sintético de dos páginas
  en `output/pdf/cotizacion-ejemplo.pdf`; total de $2,706.43 MXN.
- Las capturas revisadas están en `docs/capturas/T6.2`.

Los detalles de cotizaciones, pedidos y notas muestran **Ver PDF** si el plan
incluye cotizacion_pdf. Los tres endpoints privados terminan en /{id}/pdf;
pedidos y cotizaciones excluyen Caja. Las notas permiten Caja y Contador;
Caja recibe solo el nombre del cliente. Ningún PDF incluye costos o notas internas.
El visor permite páginas, zoom, texto accesible, compartir archivo y descargar.

En la captura de cotización aparece **Ver PDF de captura**. Con conexión,
prepara los recursos estáticos del dispositivo; después permite generar un
**Borrador local sin guardar** con la captura actual, sin guardar ni enviar al API.
La PWA conserva scripts y fuentes propios; no guarda los PDF ni respuestas de API
en cachés HTTP. Cerrar el visor libera el archivo y el worker.
La captura sin guardar permanece en el formulario. **Guardar borrador** confirma
el documento y su operación en IndexedDB antes de navegar. Desde el detalle puedes
generar el PDF del borrador guardado, también después de reabrir la PWA sin red;
esa copia se identifica como local y omite el folio oficial y las notas internas.
Se comprueban identidad, cliente y derechos vigentes en ambos recorridos.

Después de pnpm build, verificar las vistas y regenerar capturas con:

```text
node scripts/cotizaciones-pdf-ui.e2e.mjs --capturas
node scripts/pedidos-pdf-ui.e2e.mjs --capturas
node scripts/notas-venta-pdf-ui.e2e.mjs --capturas
node scripts/cotizaciones-pdf-local.e2e.mjs --capturas
```

pnpm test:ventas:pdf comprueba las tres descargas contra nucleo_test.
Las capturas están en docs/capturas/T6.2c6, T6.6q3, T6.6r3 y T6.2d3.
Los motores y fuentes se cargan de forma diferida; el arranque no los precarga.

## Integración continua

GitHub Actions comprueba instalación reproducible, PostgreSQL 18, ausencia de emojis,
lint, tipos, pruebas y compilación. Usa datos sintéticos y una base de servicio efímera.
Las migraciones y pruebas de producto se incorporan conforme se implementan sus tareas.
La preparación actual migra ambas bases vacías, comprueba la repetición, siembra
los catálogos y prueba RLS y el cliente Prisma con PostgreSQL real.
Las plantillas de despliegue permanecen deshabilitadas y no publican este repositorio.
Configura los responsables reales en `.github/CODEOWNERS` cuando lo subas a GitHub.

### Vencimiento automático de cotizaciones

Ejecutar `pnpm worker:api` además de la API. El worker no abre un puerto HTTP:
consume pg-boss y revisa la programación al arrancar y cada minuto. Las marcas
persistentes recuperan revisiones pendientes después de una interrupción. Cada
empresa se programa para su próxima medianoche local; el documento conserva
su vigencia durante todo el día indicado. El cambio puede tardar el intervalo
de revisión más el tiempo de cola. No se requiere cron externo ni otra credencial.

Solo las cotizaciones enviadas con vigencia terminada pasan a vencidas. El
cambio, la actividad y la auditoría son atómicos y usan actor automático. Los
borradores, aceptadas, rechazadas, convertidas y documentos sin vigencia se
conservan. Empresas suspendidas o canceladas no generan revisiones de negocio.

Verificar este bloque con `pnpm test:cotizaciones:vencimiento`. Incluye
PostgreSQL real, consumo NestJS/pg-boss, medianoches por zona, días de 23 y 25
horas, rollback, concurrencia y recuperación de trabajos interrumpidos.
`pnpm test:cotizaciones:api` también incluye estas integraciones; CI las descubre
con `pnpm test:db`. Los borradores persistentes se verifican también con
`pnpm e2e:cotizaciones:sinred`.

### Contrato de sincronización de cotizaciones

La API acepta `cotizacion.crear` y `cotizacion.actualizar` mediante `/sync/push`.
Cada operación usa el UUID del borrador y `datos: { captura: ... }`, con la captura
completa del contrato REST: cabecera y partidas. Crear lleva `base_version: null`;
editar, la versión oficial conocida. El servidor verifica autoría y acceso,
recalcula importes y asigna el folio. La respuesta guarda una copia completa y
las repeticiones vuelven a comprobar permisos antes de entregar esa copia.

Bootstrap y pull incluyen cotizaciones completas, con partidas y nombre del
cliente autorizado. Se descargan documentos abiertos y últimos noventa días;
las bajas y bloqueos retiran las copias sin datos personales. Una reasignación
comercial obliga a reiniciar la descarga del vendedor. Enviar, aceptar, rechazar
y convertir conservan sus endpoints en línea. No se sincronizan partidas sueltas.

Verificar con `pnpm test:cotizaciones:sync`. CI incluye la suite en `pnpm test:db`.
La cola de escritura y las vistas locales están conectadas. La captura y su
operación se confirman juntas; una respuesta perdida reenvía el mismo op_id.
Los lotes se acotan a 200 KiB y cada captura a 128 KiB de JSON UTF-8, sin recortar
textos ni importes. Los fallos de almacenamiento conservan el formulario y
revierten la escritura completa para permitir otro intento.

### Comprobar cotizaciones sin conexión

Abre cotizaciones con conexión para descargar datos y preparar sus vistas.
El aviso **PDF disponible sin conexión** confirma que el visor y las fuentes
están listos. Guarda el borrador antes de cerrar o recargar: los campos que aún
no guardaste siguen sujetos al aviso de salida del formulario.

Los derechos locales comprobados permiten consulta y captura de cotizaciones
durante un máximo de treinta días. Al reconectar se comprueba la cuenta y la API
reautoriza cada operación. Enviar, aceptar, rechazar y convertir necesitan conexión.
Los rechazos y conflictos permanecen en **Pendientes por revisar**; no se sobrescribe
la propuesta ni se reintenta automáticamente un conflicto.

Después de `pnpm build`:

```text
node scripts/cotizaciones-offline.e2e.mjs --capturas
node scripts/verificar-sesion-local.mjs
```

El primer comando prueba creación, reinicio sin red, edición restaurada, PDF,
reconexión, conversión y fallo del almacén con recuperación. Genera capturas en
`docs/capturas/T6.5n11a/` y `docs/capturas/T6.5n11b/`, con axe en ambos temas y
tres tamaños. El segundo verifica sesión, cierre y actualización de PWA con cola.

### Comprobar pedidos sin conexión

Abre Pedidos con conexión para descargar los clientes, productos y documentos
autorizados y preparar sus vistas. Guarda antes de cerrar o recargar; los campos
todavía sin guardar solo viven en el formulario. El alta y cada edición se
confirman junto con su operación de envío en IndexedDB. Si falta espacio, no se
guarda ninguna de las dos y se conservan los campos para volver a intentar.

Un pedido nuevo muestra **Borrador local** y **Pendiente de enviar**. Al reconectar,
la API revalida permisos y referencias, recalcula los importes y asigna un folio
`PED-`. Reenviar la misma operación no duplica el documento. Los lotes de envío
admiten hasta 200 KiB; cada captura completa, hasta 128 KiB de JSON UTF-8.

El aviso **PDF disponible sin conexión** indica que sus recursos están preparados.
El PDF usa la copia guardada, identifica su origen local y conserva el folio y el
estado reales; no incluye notas internas ni costos. Los documentos cancelados
mantienen el aviso de no surtir. El visor permite ampliar, descargar y compartir.

Los cambios de estado y surtidos se realizan con conexión y copia oficial limpia.
Tras una respuesta incierta, **Actualizar pedido** comprueba el estado en la API
antes de permitir otro intento. Un conflicto conserva la propuesta en la cola y
muestra la copia oficial en el detalle. **Revisar cambios pendientes** abre su
motivo; los conflictos no se reenvían automáticamente. Un fallo transitorio puede
reintentarse solo tras volver a comprobar acceso, autor, estado, cliente y dirección.

La lista, el detalle y Documentos en la ficha del cliente leen las copias locales
autorizadas. Bootstrap y pull entregan cabecera y partidas juntas: pedidos abiertos
y últimos noventa días. Un cambio de alcance comercial reinicia la descarga del
vendedor; los retiros no incluyen datos del documento. Los pedidos no registran
movimientos de inventario.

Para repetir la comprobación completa usa `pnpm test:pedidos:api`,
`pnpm e2e:pedidos` y `pnpm e2e:pedidos:sinred`. Después de compilar, las capturas
del cierre se regeneran con:

```text
node scripts/pedidos-offline.e2e.mjs --capturas --cierre
node scripts/pedidos-pdf-local.e2e.mjs --capturas
node scripts/pedidos-revision-ui.e2e.mjs --capturas
```

Se guardan en `docs/capturas/T6.3i20a/`, `docs/capturas/T6.3i18/` y
`docs/capturas/T6.3i19b/`, respectivamente, en ambos temas y tres tamaños.
La emisión sin red y los pagos están terminados en T7.6a-o; consulta
[la guía de venta y cobro sin conexión](docs/VENTA_COBRO_SIN_CONEXION.md).

### Enviar una cotización por WhatsApp

Abre una cotización oficial, ya sincronizada y con conexión. **Enviar por WhatsApp**
comprueba el contacto vigente, registra la solicitud en el historial del cliente y
abre el chat con folio e importe. Revisa el mensaje, adjunta el PDF si corresponde
y confirma el envío en WhatsApp. El historial registra la solicitud de apertura;
no confirma que se haya entregado un mensaje. **Marcar enviada** sigue siendo una
acción separada sobre el estado de la cotización.

Si falta el número o no es válido, corrígelo en la ficha del cliente. Si la persona
no acepta contacto, la aplicación muestra el motivo y conserva esa oposición.
La API vuelve a comprobar versión, consentimiento, rol, alcance y plan en cada
solicitud. Contador conserva solo consulta y no ve la acción. Al cambiar de sesión
o abandonar la pantalla se descarta cualquier respuesta pendiente de apertura.

El endpoint privado `POST /api/v1/cotizaciones/{id}/whatsapp` recibe `{ version }` y
devuelve el enlace y texto autorizados o un estado sin enlace que explica qué
falta. Preparar el enlace conserva el documento; la persona confirma el envío en
la aplicación de WhatsApp. Esta función usa el enlace directo `wa.me`.

Verifica el bloque con `pnpm e2e:cotizaciones:whatsapp`. Las pruebas interceptan
las navegaciones externas antes de conectar con WhatsApp y solo usan datos
sintéticos. Después de compilar, las seis capturas de los avisos se regeneran con:

```text
node scripts/cotizaciones-whatsapp-ui.e2e.mjs --capturas --revision
```

Se guardan en `docs/capturas/T6.5o3/`. CI ejecuta la integración por descubrimiento
en `pnpm test:db` y la interfaz en su paso de ventas.

### Sincronización de borradores de nota de venta

La API admite `nota_venta.crear` y `nota_venta.actualizar` en `/api/v1/sync/push`,
con UUID local, captura completa y versión conocida. Asigna un folio oficial,
reautoriza las repeticiones y devuelve la copia autorizada en los conflictos.
Bootstrap y pull entregan cabecera, partidas y saldos juntos, sin costos. Conservan
borradores, notas emitidas con deuda y documentos cerrados de los últimos noventa
días. Una reasignación invalida el cursor del vendedor; los retiros omiten datos
personales. Las conversiones conservan cliente, vendedor y partidas de origen.

El repositorio local de notas ya guarda captura y operación en una transacción de
IndexedDB, con revisión, autor y referencias vigentes de cliente y almacén. Una
confirmación atrasada conserva las ediciones encadenadas; una copia oficial emitida
o cancelada prevalece. Caja usa la referencia mínima del cliente.

La lista, los filtros y el detalle leen la copia local autorizada. **Guardar borrador**
persiste la captura y su operación en una transacción; **Editar borrador** conserva
las revisiones y las partidas históricas de una conversión. Al reiniciar la PWA
sin red puedes retomar esos borradores con los derechos locales vigentes. Los
campos pendientes de guardar tienen protección de salida del formulario.

**Pendiente de enviar** distingue la captura local del folio oficial que llegará
al sincronizar. **Pendiente por revisar** conserva la propuesta en la cola y
permite consultar la copia oficial. El enlace **Revisar cambios pendientes** abre
la bandeja de sincronización. Los conflictos requieren revisión; los reintentos
transitorios vuelven a comprobar autor, estado, derechos, cliente y almacén.

El aviso **PDF disponible sin conexión** confirma la preparación del visor y sus
recursos. La copia local muestra folio, estado, pagos y saldo conocidos, con un
aviso para sincronizar y comprobar cambios posteriores. Excluye costos y notas
internas. Cambiar la revisión o el acceso invalida una vista PDF anterior.

Cancelar y convertir requieren sesión autenticada, conexión y copia oficial sin
pendientes. Emitir y registrar un abono también pueden guardarse sin conexión
según [la guía](docs/VENTA_COBRO_SIN_CONEXION.md). Las respuestas oficiales se
guardan antes de navegar; una respuesta perdida se recupera sin repetir efectos.

Verifica la API con `pnpm test:notas-venta:sync` o `pnpm test:notas-venta:api` y la
persistencia con `pnpm --filter app test`. `pnpm e2e:notas-venta:sinred` compila y
ejecuta 18 E2E con API real: lista, detalle, captura, reinicio, edición, PDF,
reconexión, roles, respuesta perdida y fallos de almacenamiento. CI descubre las
integraciones mediante `pnpm test:db` y usa el mismo lote sobre el build preparado.
T6.6s10a y T6.6s10b concentraron las pruebas antes de este cierre documental.

Después de compilar, regenera las capturas de cierre con:

```text
node scripts/notas-venta-offline.e2e.mjs --capturas --cierre
node scripts/notas-venta-pdf-local.e2e.mjs --capturas
node scripts/notas-venta-revision-ui.e2e.mjs --capturas
```

Se guardan en `docs/capturas/T6.6s10b/`, `docs/capturas/T6.6s8b/` y
`docs/capturas/T6.6s9b/`, respectivamente, en ambos temas y tres tamaños.

## Pagos y cobranza en línea

En `/cobranza` se consultan saldos por cliente y notas vencidas. Desde ahí se
registran pagos, se abren recibos y se consulta el estado de cuenta con visor PDF,
descarga y opciones de compartir del dispositivo. Hay listas en móvil y tablas
ordenables en escritorio, con temas claro y oscuro.

Un pago puede abonar a varias notas y conservar el excedente como saldo a favor.
La sugerencia comienza por las notas cargadas con fecha de emisión más antigua.
El servidor recalcula los importes y saldos dentro de la misma transacción.
Cancelar un pago exige permiso, versión y motivo; conserva el recibo y sus
aplicaciones históricas. Primero se cancelan los pagos aplicados para poder
cancelar una nota. Cobrar o cancelar solicita la actualización de las copias
locales de clientes y notas.

La captura se guarda en IndexedDB antes de enviar el cobro. Si falta espacio,
no se envía. Si se pierde la respuesta, al recargar se recupera el mismo intento.
Una corrección conserva su clave: antes de registrar se consulta si el recibo ya
existe; si existe, se abre el original y no se registra otro cobro. Cerrar sesión
borra la base local y esos intentos, junto con los demás datos del dispositivo.
Ese intento REST requiere internet para comprobarse y no se transforma en otra
operación de la cola. Una captura nueva sin conexión usa el recibo local y el
outbox atómicos descritos en [la guía](docs/VENTA_COBRO_SIN_CONEXION.md).

La capacidad requerida es `ventas`; el PDF requiere además `cotizacion_pdf`.
Dueño y Caja pueden cobrar. Vendedor necesita la opción de cobro habilitada y
opera sobre sus notas; Contador consulta. Caja recibe referencias mínimas del
cliente. El servidor vuelve a comprobar empresa, permisos, alcance y suscripción.
Los importes de alcance propio se identifican como tales y no incluyen documentos
o pagos fuera de ese alcance.

Todos los siguientes endpoints usan el prefijo `/api/v1`, autenticación y
respuestas privadas sin caché:

| Método y ruta                                      | Uso                                                                              |
| -------------------------------------------------- | -------------------------------------------------------------------------------- |
| `GET /pagos` y `GET /pagos/{id}`                   | Lista con cursor, búsqueda, estado, cliente y periodo; detalle con aplicaciones. |
| `GET /pagos/clientes` y `GET /pagos/metodos`       | Opciones autorizadas de captura.                                                 |
| `GET /pagos/comprobar`                             | Consulta el recibo del intento mediante `Idempotency-Key`; no registra dinero.   |
| `POST /pagos`                                      | Registra una captura con `Idempotency-Key` estable, de hasta 200 caracteres.     |
| `POST /pagos/{id}/cancelar`                        | Recibe `version` y `motivo_cancelacion`, de hasta 1000 caracteres.               |
| `GET /clientes/{id}/estado-de-cuenta`              | Saldo vigente y páginas independientes de notas y pagos.                         |
| `GET /clientes/{id}/estado-de-cuenta/pdf`          | Documento completo del periodo, en tema claro y con auditoría.                   |
| `GET /cobranza/resumen` y `GET /cobranza/vencidas` | Agregados y vencimientos según la zona horaria de la empresa.                    |

Las páginas tienen un máximo de 50 registros. El estado de cuenta recibe
`cursor_notas` y `cursor_pagos`; su periodo usa `fecha_desde` y `fecha_hasta`.
Las fechas filtran las filas, mientras los saldos siempre son vigentes. Un saldo
negativo representa saldo a favor. El PDF incluye hasta 2000 notas y 2000 pagos;
si el periodo excede ese tamaño, responde 409 y pide acotarlo, sin truncarlo.
Los agregados conservan centavos aunque superen el importe máximo de una fila.
La API admite un comprobante existente de la misma empresa, categoría
`comprobante` y subido por la membresía actual. El formulario permite adjuntarlo
con conexión y el recibo confirmado ofrece su descarga privada.

Verificación y capturas:

```text
pnpm test:pagos:api
pnpm e2e:pagos
pnpm test:db
node scripts/pagos-ui.e2e.mjs --capturas
node scripts/pagos-formulario.e2e.mjs --capturas
node scripts/pagos-correccion.e2e.mjs --capturas
node scripts/cobranza-ui.e2e.mjs --capturas
node scripts/pagos-integrales.e2e.mjs --capturas
```

Los dos comandos de pagos tienen variante `:compilada` para reutilizar un build.
Las capturas están en `docs/capturas/T7.1j/`, `T7.1k/`, `T7.1l/`, `T7.1l2/` y
`T7.1n/`: 375x812, 768x1024 y 1280x800, en ambos temas. T7.1m/n aprobaron las
pruebas antes de este cierre: 2213 pruebas generales, 1139 integraciones de
PostgreSQL y 45 E2E de notas, cobros y ventas. CI incorpora el lote de cobranza;
su ejecución en GitHub queda a cargo del usuario al subir el repositorio.

El lote T7.1a-o, el refuerzo T7.1l2 y el verificador nocturno (`T7.1p`) están
cerrados. T7.1q1-q5 incorporan descarga y consulta local de recibos. T7.2 y T7.3
completan recordatorios, «Cobros de hoy», configuración y comprobantes. T7.6a-o
completa la emisión y captura de pagos sin conexión. El punto de
retoma está en [docs/PROGRESO.md](docs/PROGRESO.md).

La lista `/cobranza/pagos` y el detalle leen copias reactivas de IndexedDB,
con búsqueda y páginas de 50, y pueden reabrirse sin internet después de la
primera descarga. Se guardan los últimos 90 días locales y los pagos aplicados
con saldo sin aplicar. Las aplicaciones de un pago cancelado conservan su historia;
las claves de idempotencia y hashes internos no se descargan.

Actualizar pagos solicita sincronización. Los cambios del cliente, cancelaciones,
bloqueos y fin de ventana llegan por pull con marcas de microsegundos. La consulta
local vuelve a comprobar identidad, derechos, cliente y bajas antes de mostrar datos.
Las respuestas de registro o cancelación actualizan la copia antes de volver al
recibo. La cancelación requiere conexión; el registro sin red usa la cola de
T7.6 y el push terminado en T7.1q6. El resumen y el estado de cuenta conservan
su consulta en línea.

```text
node --test --test-concurrency=1 scripts/pagos-bootstrap.integration.mjs scripts/pagos-pull.integration.mjs
node scripts/pagos-locales-ui.e2e.mjs --capturas
pnpm e2e:pagos:compilada
```

Las pruebas nuevas usan datos sintéticos en `nucleo_test`. Las seis capturas de la
lista en ambos temas están en `docs/capturas/T7.1q5/`.

### Verificación nocturna de saldos

`pnpm worker:api` consume también la cola `saldos_verificar`. Revisa las marcas
pendientes al arrancar y cada minuto; publica una revisión por empresa y agenda
la siguiente a las 03:00 del día siguiente en su zona horaria. Recupera revisiones
atrasadas. Suspender una empresa omite su trabajo; reactivarla o cambiar su zona
despierta la programación. Se respetan los días de 23 y 25 horas de Tijuana.

Se conserva la conexión limitada `nucleo_app` y el patrón de vencimientos ya
registrado en decisiones. La proyección global `nucleo_jobs.revision_saldo`
contiene solo `empresa_id`, `revisar_desde` y `ultima_publicacion`. Cada lote de
hasta 100 clientes fija empresa dentro de su transacción RLS y comparte el
bloqueo de empresa para obtener una lectura consistente con cobros y emisiones.
Incluye el historial de clientes bloqueados o eliminados y funciona aunque la
suscripción sea de consulta.

Compara el importe aplicado de cada pago y el saldo/total pagado de cada nota con
las aplicaciones vigentes. Calcula el saldo del cliente directamente desde ese
libro, para detectar cada caché incorrecta por separado. Los agregados usan
NUMERIC de PostgreSQL; no convierten dinero a `number`. El cambio natural de
estatus por el paso de los días no se registra como diferencia monetaria.

Las diferencias quedan en `nucleo_jobs.diferencia_saldo`, bajo RLS, con tipo e id
de entidad, importes observados y esperados como texto, huella y fecha. Una misma
combinación observada/esperada conserva una sola evidencia, incluso con reintentos
o consumidores concurrentes. El rol de aplicación solo puede insertar y leer
esa evidencia. Se investiga dentro del contexto de la empresa correspondiente;
el verificador conserva el dinero y las versiones originales para su revisión.

La bitácora registra `saldo_programacion`, `saldo_verificacion` y
`saldo_diferencia` con actor nulo. No atribuye el mantenimiento a una persona.
Publicación, marca y auditoría se confirman juntos; evidencia y auditoría también.
El worker procesa hasta diez lotes o sesenta segundos antes de dejar continuación;
la cola admite cinco reintentos y guarda errores generales sin datos internos.

```text
pnpm test:saldos:api
pnpm test:pagos:api
```

Ambos tienen variante `:compilada`. CI descubre los cuatro archivos nuevos
`saldos-*.integration.mjs` mediante su batería PostgreSQL existente. T7.1p4
aprobó 2222 pruebas generales, 211 integraciones pertinentes (55 de pagos y
saldos, 156 de base y workers existentes), 12 E2E de cobranza y build, lint,
tipos y detector. Las 21 integraciones propias del verificador están incluidas
en las 55; no se repitió la batería PostgreSQL completa en este lote.

### Sincronización de pagos

`POST /sync/push` admite `pago.registrar` con `datos.captura` (el mismo contenido
de `POST /pagos`) y `base_version: null`. `entidad_id` es el UUID local del recibo;
el servidor lo conserva y asigna el folio oficial. `pago.cancelar` requiere la
versión conocida y `datos.motivo_cancelacion`. Solo el dueño puede cancelar.
El recibo final incluye sus aplicaciones históricas y excluye claves privadas.
Registrar recalcula nota y cliente; cancelar conserva la historia y revierte los
saldos en la misma transacción. No envíes claves de pago dentro de la captura.

Conserva `op_id`, `entidad_id` y contenido al reintentar. Una huella privada impide
reutilizar `op_id` con otra captura, incluso después de un rechazo o conflicto.
Repetir el registro bajo otro `op_id` y la misma identidad tampoco crea otro pago;
si cambia la captura se rechaza. Un conflicto de cancelación devuelve la copia
oficial. Las respuestas repetidas vuelven a comprobar permisos y referencias.

Bootstrap/pull descargan recibos completos de los últimos noventa días y pagos
con saldo a favor, bajo empresa, alcance y clientes seleccionados por plan.
Lista y detalle consultan esa copia desde Dexie y pueden reabrirse sin conexión.
T7.6a-o conecta esa API con la captura de cobros sin red y la revisión de rechazos.

```text
pnpm test:pagos:sync
```

La variante `:compilada` reutiliza el build. CI descubre las integraciones por su
patrón existente. Las pruebas usan datos sintéticos exclusivamente en `nucleo_test`.

### Recordatorios de cobro

La API permite configurar días y hora, consultar recordatorios autorizados y
registrar la confirmación manual de envío. `pnpm worker:api` programa y consume
los trabajos diarios con pg-boss y la zona horaria de cada negocio. Respeta la
oposición al contacto y evita notificaciones duplicadas. No envía WhatsApp.

Consulta [la guía de cobranza](docs/COBRANZA.md) para rutas, permisos, calendario,
recuperación y comandos de prueba. `pnpm test:recordatorios:api` verifica este
bloque. «Cobros de hoy» está disponible desde Cobranza; la configuración en la
app está en Ajustes > Recordatorios de cobro. Los cobros sin conexión están en
T7.6a-o; la bandeja y los adaptadores push están en la [guía de notificaciones](docs/NOTIFICACIONES.md).

Registrar pago permite adjuntar un comprobante PDF o imagen de hasta 5 MiB.
El recibo ofrece su descarga privada con conexión, también para contador.
`pnpm test:comprobantes:api` y `pnpm e2e:comprobantes` verifican el flujo;
los E2E nuevos también están incluidos en la regresión de pagos de CI.

### Inventario en la API y la app

La API ofrece existencias y alertas por almacén, kardex con costos según permiso,
entradas, salidas, conteos físicos, mermas y reversos con motivo. Las capturas
manuales conservan una clave estable y nunca repiten su efecto. Las salidas de una
venta se restauran al cancelar su nota. El worker compara cada noche existencias
contra el libro y registra diferencias; no repara cantidades automáticamente.

```text
pnpm test:inventario:api
pnpm e2e:inventario
pnpm worker:api
```

Consulta [la guía de inventario](docs/INVENTARIO.md) y
[los resultados de regresión](docs/REGRESION_INVENTARIO.md). La app incluye existencias
y alertas por almacén, búsqueda, tabla de escritorio, kardex y detalle con costos
según permiso. Permite entradas, salidas, mermas, conteos físicos y reversos con
confirmación; una captura incierta conserva su clave al recargar o corregir.

Las existencias se consultan y buscan sin red. El kardex conserva diez consultas
recientes con fecha y aviso de actividad pendiente de descargar. Los movimientos
manuales requieren conexión; la emisión y el cobro sin conexión están en T7.6a-o. Las
pruebas compiladas se ejecutan con `pnpm e2e:inventario:compilada` y están en CI.
Solo se verificó localmente, sin despliegue ni push.

## Venta y cobro sin conexión

Consulta [la guía de uso y restricciones](docs/VENTA_COBRO_SIN_CONEXION.md) y
[la regresión](docs/REGRESION_DINERO_SIN_CONEXION.md). El borrador conserva su
intención de emisión y el abono conserva un **Recibo local**. Ambos sobreviven
recargas y respuestas perdidas; el servidor confirma los efectos al reconectar.
Los rechazos y conflictos quedan en Pendientes por revisar y bloquean sus abonos
dependientes. Solo los errores transitorios ofrecen reintento con el mismo comando.

```text
pnpm test:dinero:api
pnpm e2e:dinero
```

Las variantes `:compilada` reutilizan el build. T7.6n verificó en verde
2447 pruebas generales, 283 integraciones seleccionadas y 77 E2E de
dinero, cobranza, notas e inventario. Las capturas cubren tres tamaños y ambos
temas, con axe y revisión visual. El informe explica las corridas y su alcance.
CI queda configurada para la suite nueva; solo se ejecutó localmente.

## Panel del negocio

T8.1b-t completa los cinco indicadores, API privada con caché de dos minutos,
comparación de ventas, tabla diaria y consulta de la última copia sin red. La
[guía del panel](docs/PANEL.md) explica las definiciones, alcances y actualización;
el [informe de regresión](docs/REGRESION_PANEL.md) registra resultados y límites.

```text
pnpm test:panel:api
pnpm e2e:panel
```

Las variantes `:compilada` usan el build vigente. La regresión local aprobó
2485 pruebas generales, 69 integraciones seleccionadas y 22 E2E de panel,
Inicio y dinero sin conexión. Las vistas tienen capturas de tres tamaños en
ambos temas, revisión visual, axe y teclado. Las notificaciones se completan en T8.2a-j.

## Notificaciones y avisos del dispositivo

La bandeja está en Más > Notificaciones y en el menú de escritorio. Es personal
por negocio, con filtros, páginas, marcado de lectura y consulta de lo descargado
sin conexión. Ajustes > Avisos del dispositivo permite activar o retirar Web
Push tras una acción explícita. Los avisos son genéricos, sin clientes o importes;
la bandeja funciona aunque no haya transporte configurado.

Consulta [la guía y configuración](docs/NOTIFICACIONES.md) y
[la regresión local](docs/REGRESION_NOTIFICACIONES.md). API y worker comparten las
variables VAPID privadas; `pnpm vapid:generate` crea un archivo nuevo en tmp sin
imprimir claves. FCM queda desactivado sin sus tres credenciales. El cliente
nativo corresponde a T8.3; no se enviaron mensajes a proveedores durante las pruebas.

```text
pnpm test:notificaciones:api
pnpm e2e:notificaciones
```

Las variantes `:compilada` usan un build vigente. Se conservan las suites de
recordatorios, panel, dinero e Inicio. La ampliación autorizada de diecinueve
tareas de Android y el cierre de privacidad están terminados; sigue Plan y uso,
T8.5.

## Android con Capacitor

T8.3a-s prepara el proyecto nativo mx.nucleo.app con la misma app y cuenta:
sesión segura, red, reanudación, preferencias, tema del sistema, arranque,
PDF por caché privada y avisos FCM opcionales desde Ajustes. Se conservan HTTPS,
las exclusiones de respaldo y la PWA. No se agregó iOS.

Desde la raíz define NUCLEO_API_ORIGIN con el origen HTTPS accesible del API.
`pnpm android:sync` compila y sincroniza; `pnpm android:debug` además genera
apps/app/android/app/build/outputs/apk/debug/app-debug.apk, ignorado por Git.
`https://api.ejemplo.invalid` sirve para ensamblado sintético y no para acceso.
La [guía Android](apps/app/ANDROID.md) detalla SDK/JDK, Studio, configuración,
firma posterior y respaldo privado de llaves.

El APK debug compiló y el proyecto abrió en Android Studio. La regresión aprobó
2,586 pruebas generales, 119 integraciones y 42 E2E, más sesión PWA en seis
vistas. Consulta el [alcance de las pruebas](docs/REGRESION_ANDROID.md).
La ejecución en dispositivo y el envío real FCM quedan pendientes; no se
instaló, firmó para publicación ni publicó una app.

```text
pnpm e2e:android
```

Ese comando prueba Android simulado con API real, sin SDK ni instalación.

## Privacidad, solicitudes ARCO e incidentes

En [Ajustes > Aviso del negocio](http://localhost:8100/ajustes/aviso-negocio),
la persona dueña puede preparar el texto simplificado e integral, ver su
borrador y copiarlo. Guardar conserva la propuesta privada; publicar y retirar
requieren confirmación. La página pública abre sin sesión desde el enlace
del aviso y muestra únicamente la última publicación, aunque se edite el borrador.
Los textos están marcados `BORRADOR: requiere revisión de un abogado`.

Desde Clientes > ficha > Privacidad del cliente, la persona dueña consulta la
entrega, las decisiones por finalidad y su historial paginado. Registrar una
entrega no otorga consentimiento. La revocación conserva evidencia y retirar
contacto detiene nuevos recordatorios; reactivarlo requiere una decisión
explícita de comunicaciones. Se necesita conexión y toda escritura pide
confirmación.

En Ajustes > Solicitudes ARCO se registran solicitudes, identidad declarada,
plazo orientativo, historial y resolución. La exportación de acceso entrega una
proyección JSON/PDF limitada de la misma empresa; bloqueo, oposición,
revocación y conservación requieren acciones separadas y confirmadas. La
anonimización programada retira datos operativos, pero conserva importes,
folios, pagos y vínculos técnicos. Ajustes > Bitácora e Incidentes se limita a
los roles autorizados; registrar un incidente no envía avisos externos.

Consulta el [documento de privacidad](docs/PRIVACIDAD.md), el
[procedimiento de incidentes](docs/INCIDENTES.md) y el
[modelo de datos](docs/MODELO_DATOS.md). Todos los textos jurídicos son
`BORRADOR: requiere revisión de un abogado`; describen el producto actual y no
afirman cumplimiento legal.

```text
pnpm test:privacidad:api
pnpm e2e:privacidad
```

Las pruebas usan datos sintéticos y no envían mensajes a negocios, personas o
proveedores. La administración requiere conexión y permiso de privacidad. La
captura se conserva en memoria mientras la vista permanece abierta; no se guarda
en Dexie. Ante conflicto o respuesta perdida, conserva la propuesta y exige
consultar antes de reintentar. El API público no permite acceder al borrador ni
a clientes.

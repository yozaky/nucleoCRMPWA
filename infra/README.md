# Infraestructura de Núcleo

Plantillas para un VPS Linux. No se ha desplegado nada. La app y el API se construyen en las
fases siguientes; este Compose no constituye todavía una entrega ejecutable del producto.

## Preparación del VPS

1. Crea un usuario de operación sin inicio de sesión como root y con sudo para mantenimiento.
   Usa llaves SSH; conserva una sesión abierta al probar el acceso antes de deshabilitar contraseñas.
2. Actualiza el sistema y configura actualizaciones automáticas de seguridad, hora UTC y monitoreo de disco.
3. Habilita firewall: SSH limitado a redes de administración, HTTP 80 y HTTPS 443.
   No abras 5432 ni 3000. Instala y verifica fail2ban para SSH.
4. Instala Docker Engine y el plugin Compose desde su repositorio oficial. La pertenencia al grupo
   docker equivale a privilegios administrativos; limita quién puede usarlo.
5. Configura los registros DNS del dominio hacia el VPS y un correo operativo para certificados.
6. Copia el repositorio, crea una copia privada de `.env.production.example` como `.env.production`
   y reemplaza todos los valores ficticios. Aplica permisos 0600. No compartas su contenido.

## Preparación de servicios

Desde `infra/`, valida sin imprimir secretos:

```sh
docker compose --env-file .env.production config --quiet
```

La base usa `postgres:18` y un volumen en `/var/lib/postgresql`, como requiere esa imagen.
Solo Caddy publica puertos. API y worker reciben exclusivamente `DATABASE_URL` del rol
`nucleo_app`; no reciben la contraseña administrativa ni la URL del migrador.

Antes de habilitar API/worker, el operador debe crear `nucleo_migrator` y `nucleo_app` con
contraseñas independientes, `NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS`,
sin membresías; asignar `nucleo_prod` al migrador; instalar `citext`, `pg_trgm` y `unaccent`;
aplicar concesiones CRUD/secuencias y las migraciones con RLS.
`POSTGRES_USER` se conserva como `postgres`: esa variable crea un superusuario y no debe
usarse para crear el usuario de la API. Nunca uses `scripts/db-setup.mjs` contra producción:
está limitado al entorno local. El procedimiento de migración se completa en T1.3 y T9.6.

La imagen de API se compila en varias etapas y se ejecuta como `node`, sin privilegios.
El worker comparte imagen y ejecuta `dist/worker.js`. `pnpm deploy --legacy --prod` empaqueta
solo dependencias de ejecución. Actualizar y comprobar esta plantilla al crear el API (T1.2).
La PWA compilada debe colocarse en `WEB_DIR` antes de habilitar Caddy (T2.1/T2.7).
Caddy mantiene `/api/*` sin quitar el prefijo; sirve las rutas de Angular con fallback a `index.html`.
La CSP permite scripts propios; T2.3/T9.4 deben incluir el hash del script de tema.

No ejecutar `docker compose down -v`: elimina volúmenes. No automatizar migraciones destructivas.
Fijar digest de imágenes, completar revisión de seguridad y comprobar restauración antes del despliegue.

## Respaldos

`backup/backup.sh` requiere cliente PostgreSQL 18, restic, variables `PGHOST`, `PGPORT`,
`PGDATABASE`, `PGUSER`, `PGPASSFILE`, `BACKUP_DIR`, `RESTIC_REPOSITORY` y `RESTIC_PASSWORD_FILE`.
Ejecutarlo en el VPS o una tarea con acceso a la red interna de Docker, sin publicar la base.
El rol de respaldo debe poder leer todas las empresas pese a RLS: usar un rol exclusivo de
respaldo, limitado a lectura y aprobado por el operador; nunca el rol de API.
Inicializa el repositorio cifrado con `restic init` una sola vez y guarda su contraseña fuera del VPS.
Define `STORAGE_BACKUP_DIR` para incluir los archivos subidos. No basta con respaldar PostgreSQL.

Programa el script con un timer de systemd y alertas ante fallos. Restringe permisos de los
volcados locales y aplica retención después de probar [la restauración](backup/RESTORE.md).
Los secretos de cifrado y las llaves de firma Android se respaldan por separado.

## Verificación pendiente

Docker no está instalado en el equipo de desarrollo. Se revisó la sintaxis YAML y la estructura;
`docker compose config`, construcción de imagen, Caddy y ejecución de contenedores se deben
verificar en un equipo con Docker. Esto no cambia el desarrollo con PostgreSQL local.

Referencias: [imagen PostgreSQL](https://hub.docker.com/_/postgres),
[Caddy](https://caddyserver.com/docs/caddyfile/directives/handle),
[restic](https://restic.readthedocs.io/en/stable/040_backup.html).

## Preparación de roles en Supabase (obligatorio, una vez por proyecto)

La API se conecta como `nucleo_app` y las migraciones como `nucleo_migrator`;
**ambos roles deben existir en Supabase antes de desplegar**. Sin ellos la API
no puede autenticarse y toda petición que toque la base falla. En el SQL editor
de Supabase (usuario postgres):

```sql
CREATE ROLE nucleo_app LOGIN PASSWORD '<la clave que va en DATABASE_URL>'
  NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;
ALTER ROLE nucleo_app SET timezone TO 'UTC';

CREATE ROLE nucleo_migrator LOGIN PASSWORD '<la clave que va en DATABASE_MIGRATION_URL>'
  NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;
ALTER ROLE nucleo_migrator SET timezone TO 'UTC';
GRANT USAGE, CREATE ON SCHEMA public TO nucleo_migrator;
GRANT USAGE ON SCHEMA public TO nucleo_app;
```

Los permisos por tabla (`GRANT SELECT/INSERT/UPDATE/DELETE ... TO nucleo_app`)
los aplica cada migración al ejecutarse. El reinicio de abajo también crea estos
roles si faltan: pasa `--clave-app` y `--clave-migrador` (o copia el SQL que
imprime). Verifica siempre: `SELECT rolname FROM pg_roles
WHERE rolname IN ('nucleo_app','nucleo_migrator');`

## Cargar la demostración desde Dokploy

Despliega la revisión de la API que incluye la actualización de demos y aplica
la migración `202612010001_vinculos_demo_existente` con tu proceso de producción.
Si corres las migraciones por separado, desde el repositorio con las dependencias
instaladas y `DATABASE_MIGRATION_URL` del migrador en el entorno, ejecuta
`pnpm --filter api exec prisma migrate deploy`.
En Dokploy, abre **Docker → Containers → Terminal** en el contenedor de la
API web que ejecuta `node dist/main.js`. Las fotos se guardan en el volumen
`STORAGE_DIR` que usa ese servicio. En la imagen, la ruta por omisión es
`/datos/archivos`.

Comprueba primero el acceso a PostgreSQL y que la cuenta esté activa y
verificada. Usa el correo que recibió la demo.

```sh
node /app/dist/demo/cargar-produccion.js --correo 'cuenta@example.test' --diagnostico
```

El diagnóstico usa una transacción de solo lectura y termina en un máximo de
30 segundos. Si falla, revisa el mensaje. Un error de conexión requiere revisar
`DATABASE_URL` y la conectividad desde la API. Un error de migración requiere
aplicar la migración mencionada con el rol migrador. Con el diagnóstico en verde,
ejecuta la carga.

```sh
node /app/dist/demo/cargar-produccion.js --correo 'cuenta@example.test'
```

El comando verifica que la sesión use `nucleo_app` con RLS activo. La base
debe tener las migraciones y los catálogos instalados. La primera carga puede
tardar más de diez minutos cuando PostgreSQL está en otra región. Cada 15 segundos,
el comando muestra el avance estimado según el trabajo procesado, la etapa,
los pasos de esa etapa y el tiempo transcurrido. Las etapas tienen distinto peso.
El 100 % aparece cuando PostgreSQL confirma la carga. La transacción
tiene hasta 25 minutos y el comando termina en un máximo de 26 minutos.
Si tienes una ejecución anterior
detenida después de `Correo destinatario`, cancélala con `Ctrl+C` antes de
volver a intentar. Si la última etapa es la espera de turno, deja que la otra
carga para ese correo termine y repite el comando.
Si se detiene al guardar fotos, revisa que la API pueda escribir en el volumen
de `STORAGE_DIR` y que pueda llegar a R2 si está configurado.

La carga crea **Suministros Horizonte (demo)**, le asigna el plan Crece de
demostración y conserva los perfiles, sesiones y negocios existentes. PostgreSQL
revierte los cambios que todavía estén en la transacción al perder la conexión.
En una demo existente agrega la ampliación de
datos recientes y las fotos de muestra una sola vez. Conserva las fotos que ya
se cargaron y vincula las cotizaciones originales con sus oportunidades cuando
la relación aún falta. Conserva los documentos ya asociados, sus folios,
partidas e importes.

La salida muestra el identificador del negocio y cuántas fotos y vínculos se
agregaron. Una repetición después de completar la carga reporta cero cambios.
Abre la misma demo y pulsa **Sincronizar ahora** en **Sincronización** para
ver los cambios en **Productos** y **Posibles ventas**. [Guion de demostración](../docs/DEMO.md) ·
[Terminal de contenedores en Dokploy](https://docs.dokploy.com/docs/core/docker-dashboard)

## Versiones y compilaciones en producción

La API y la app tienen versiones independientes en `apps/api/package.json` y
`apps/app/package.json`. Para cada publicación, aumenta el parche si corrige
errores, la versión menor si agrega funciones compatibles o la mayor si rompe
compatibilidad. Para un APK o AAB de publicación, incrementa también
`versionCode` en `apps/app/android/app/build.gradle`. Android toma
`versionName` del paquete de la app.

- **API.** Consulta `/api/v1/health` o el registro de arranque. Los campos
  `version`, `revision` y `construido_en` identifican el proceso desplegado.
- **PWA y Android.** Abre **Ajustes → Ayuda** para ver la versión, la revisión
  corta y la hora de compilación en UTC. Esa información viaja con el código
  que abrió el dispositivo. Compila con `pnpm --filter app build`.

Ambas compilaciones toman la revisión de `NU_REVISION`, `REVISION.txt` o
`git rev-parse HEAD`, en ese orden. En Dokploy puedes generar el archivo con
`git rev-parse HEAD > REVISION.txt` en el comando previo al despliegue o pasar
`NU_REVISION` como argumento de construcción de Docker. Al usar Docker
Compose, define `NU_REVISION` antes de construir la imagen. Si el entorno de
compilación carece de Git y de un valor explícito, la revisión queda sin
identificar.

`MIN_APP_VERSION` es la versión mínima de **la app** que acepta la API.
Súbela cuando quieras exigir que se actualicen los clientes y la versión
requerida ya esté disponible. El prefijo de rutas `/api/v1` sigue su propio
contrato.

## Compatibilidad de PostgreSQL

El rol `nucleo_app` abre sesiones en UTC (`ALTER ROLE ... SET timezone`) porque el
adaptador envía fechas UTC sin zona; nunca pasar `options` en la conexión: Supavisor
en modo transacción rechaza parámetros de arranque y derriba todas las consultas.

**PostgreSQL anterior a 18.** Las migraciones usan `uuidv7()` en los valores
predeterminados de las llaves primarias. En una instancia sin esa función
nativa, la función de compatibilidad en `public` debe existir desde la
preparación de la base, antes de aplicar las migraciones.

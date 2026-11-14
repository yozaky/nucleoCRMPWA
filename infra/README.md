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

## Reinicio y re-migración de la base de producción (Supabase)

Para borrar todos los datos demo y reconstruir el esquema desde cero (con los
catálogos y sin descuedres de seed):

```bash
# 1. Plan sin cambios: lista lo que se destruirá
node scripts/reiniciar-base-remota.mjs --url '<cadena postgres de Supabase>'

# 2. Aplicar: borra public y nucleo_jobs, aplica las 50 migraciones y siembra catálogos
node scripts/reiniciar-base-remota.mjs --url '<cadena>' --aplicar --confirmar REINICIAR

# 3. Registrar la cuenta del dueño desde la app (POST /auth/registro)

# 4. Sembrar los datos demo corregidos (marca al dueño verificado)
DATABASE_MIGRATION_URL='<cadena>' node scripts/sembrar-demo-irving.mjs
```

La cadena debe conectar con un rol que pueda crear extensiones: en Supabase el
usuario `postgres` o `postgres.<ref>` por el pooler de sesión (puerto 5432), no
el pooler de transacción del 6543 que usa la API. El script no imprime la
cadena, no toca los esquemas internos de la plataforma y recrea los roles
`nucleo_migrator`/`nucleo_app` si faltan (con aviso para asignar contraseña).
Después de re-migrar, la API y la app existentes siguen funcionando: solo se
pierden sesiones y dispositivos (la app pide iniciar sesión y re-sincroniza).

La salud de la API (`/api/v1/health`) y el arranque reportan la **revisión del
build**. Para que el contenedor Docker conozca su commit: en Dokploy, comando
pre-despliegue `git rev-parse --short HEAD > REVISION.txt` (el Dockerfile lo lee),
o argumento de construcción `--build-arg NU_REVISION=$(git rev-parse --short HEAD)`.
El rol `nucleo_app` abre sesiones en UTC (`ALTER ROLE ... SET timezone`) porque el
adaptador envía fechas UTC sin zona; nunca pasar `options` en la conexión: Supavisor
en modo transacción rechaza parámetros de arranque y derriba todas las consultas.

Validado el ciclo completo contra `nucleo_dev` (reinicio, migraciones, catálogos,
registro sintético y `sembrar-demo-irving.mjs` con cero descuedres de totales).

**PostgreSQL anterior a 18 (Supabase usa 17):** `uuidv7()` es nativa de PG 18 y
las migraciones la usan en los DEFAULT de las llaves primarias. Si el servidor no
la tiene, el script crea una función de compatibilidad en `public` (misma forma:
48 bits de marca de tiempo más aleatoriedad versión 7) antes de migrar; si la
función ya existía a mano, sobrevive a la limpia solo si está fuera de `public`
— el script la recrea si falta.

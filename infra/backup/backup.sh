#!/bin/sh
# Solo VPS Linux; no se ejecuta durante la preparación local.
set -eu
umask 077

: "${BACKUP_DIR:?Configura un directorio privado para respaldos}"
: "${PGHOST:?Configura PGHOST}"
: "${PGDATABASE:?Configura PGDATABASE}"
: "${PGUSER:?Configura un rol autorizado para respaldo}"
: "${RESTIC_REPOSITORY:?Configura el repositorio cifrado de restic}"
: "${RESTIC_PASSWORD_FILE:?Configura el archivo privado de contraseña de restic}"
export PGHOST PGDATABASE PGUSER RESTIC_REPOSITORY RESTIC_PASSWORD_FILE
export PGPORT="${PGPORT:-5432}"

command -v pg_dump >/dev/null
command -v restic >/dev/null
mkdir -p "$BACKUP_DIR"
directorio=$(mktemp -d "$BACKUP_DIR/respaldo.XXXXXXXX")
volcado="$directorio/nucleo.dump"
# PGPASSFILE o .pgpass con permisos 0600; nunca una contraseña en los argumentos.
pg_dump --no-password --format=custom --no-owner --no-acl --file="$volcado"
pg_restore --list "$volcado" >/dev/null
restic backup --tag nucleo --tag postgres "$volcado"
# Los archivos subidos requieren un respaldo propio, además del volcado SQL.
if [ -n "${STORAGE_BACKUP_DIR:-}" ]; then
  restic backup --tag nucleo --tag archivos "$STORAGE_BACKUP_DIR"
fi
printf '%s\n' 'Respaldo terminado; verifica la restauración según RESTORE.md.'
# La retención se programa aparte, después de verificar los respaldos.
# Se conserva el volcado local si falla restic; nunca se borra una ruta calculada.

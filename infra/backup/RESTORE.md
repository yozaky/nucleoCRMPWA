# Restauración de respaldos

Plantilla operativa. La prueba con datos de demostración y tiempos medidos corresponde a T9.5.
No se ha ejecutado ninguna restauración ni se ha modificado un servidor.

1. Identifica el incidente, detén las escrituras y conserva el respaldo original.
2. Obtén acceso al repositorio restic y a su archivo de contraseña desde el gestor de secretos.
   Ejecuta `restic snapshots --tag nucleo` y selecciona un snapshot por fecha.
3. Restaura ese snapshot en un directorio vacío y privado mediante
   `restic restore ID --target /ruta/privada/recuperacion`.
4. Comprueba el volcado con `pg_restore --list /ruta/privada/recuperacion/nucleo.dump`.
   Restic conserva la jerarquía original: usa la ruta real del archivo restaurado.
5. En un entorno aislado PostgreSQL 18, crea roles y una base vacía. No uses la base `postgres`
   como destino. Las pruebas en la máquina de desarrollo solo pueden usar `nucleo_test`;
   confirma que esté vacía y sin procesos de prueba activos antes de restaurar.
6. Usa `PGHOST`, `PGPORT`, `PGDATABASE=nucleo_test`, `PGUSER=nucleo_migrator`
   y `PGPASSFILE` privado. Restaura con
   `pg_restore --no-password --exit-on-error --single-transaction --no-owner --no-acl --dbname=nucleo_test /ruta/al/nucleo.dump`.
   No uses `--clean`, no sobreescribas una base con datos ni ejecutes el paso automáticamente.
7. Reaplica las concesiones específicas de las migraciones: el volcado no conserva ACL.
   Verifica RLS, aislamiento entre dos empresas y acceso solo de lectura a la bitácora donde corresponda.
8. Restaura también los archivos subidos, con el propietario y permisos del proceso de aplicación.
9. Compara conteos, totales de ventas/pagos, existencias y muestras de documentos. Registra
   duración, fecha del snapshot, errores y punto de recuperación alcanzado.
10. El responsable del despliegue decide cuándo cambiar el tráfico a la instancia validada.
    Conserva la anterior y documenta el regreso antes de reiniciar escrituras.

Retención inicial: aproximadamente 90 días, por definir con la política de privacidad.
Programar `restic forget --keep-daily 7 --keep-weekly 5 --keep-monthly 3` sin `--prune`
solo tras verificar restauraciones; revisar la poda por separado.

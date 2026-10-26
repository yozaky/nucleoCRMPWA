# Regresión de cobranza e inventario

Fecha: 25 oct 2026. Sesión 59, T7.4n.

## Resultados

| Verificación                                         | Resultado                                                  |
| ---------------------------------------------------- | ---------------------------------------------------------- |
| Build de todo el monorepo                            | Aprobado; transferencia inicial estimada de 186.71 kB      |
| Pruebas generales                                    | 2346 aprobadas: 1056 shared, 854 app, 412 API y 24 scripts |
| PostgreSQL completo                                  | 1278 aprobadas, sin omisiones ni fallos                    |
| Mantenimiento tras el refuerzo final                 | 9 aprobadas; incluye 2 casos nuevos de conservación        |
| E2E de cobranza, pagos, comprobantes y configuración | 28 aprobados                                               |

Se verificaron 1280 casos PostgreSQL distintos. La corrida completa precedió al
refuerzo de conservación; después se recompiló la API y se repitió toda la batería
de mantenimiento con sus dos casos nuevos. La revisión también corrigió la
proyección de almacén para devolver UUID canónico al recibir mayúsculas.

## Cobertura

| Área         | Casos comprobados                                                                        |
| ------------ | ---------------------------------------------------------------------------------------- |
| Existencias  | Cero sin fila, milésimas, almacén, búsqueda literal, cursor y UUID canónico              |
| Alertas      | Menor al mínimo, igualdad, mínimo nulo y existencia negativa                             |
| Kardex       | Historia anterior al filtro, acumulado entre páginas y costos según rol                  |
| Comandos     | Entradas, salidas, ajustes, mermas y reversos con motivo y clave estable                 |
| Idempotencia | Concurrencia, normalización, cuerpo distinto y otra membresía del mismo negocio          |
| Conteo       | Cero, extremos NUMERIC y repetición después de entradas posteriores                      |
| Ventas       | Emisión descuenta; el reverso manual exige cancelar la nota para restaurar su inventario |
| Verificación | Suma exacta, fila faltante, caché huérfana, baja lógica y productos archivados           |
| Atomicidad   | Auditoría y evidencia juntas; veinte entradas concurrentes con revisión                  |
| Programación | Zonas horarias, 03:00 locales, jornadas de 23/25 h y consumo pg-boss real                |
| Recuperación | Diez lotes o un minuto, continuación durable y errores generales                         |
| Comprobantes | Tipo real, cuota, autor, descarga privada, recarga y respuesta perdida                   |

El refuerzo final conserva también archivos retirados que sigan ligados a pagos
o al PDF de una cotización. La limpieza conserva sus bytes; no interpreta una
baja lógica como autorización para borrar historia.

## Comandos

```text
pnpm build
pnpm test
node --test --test-concurrency=1 scripts/*.integration.mjs
pnpm e2e:pagos:compilada
pnpm test:inventario:api
pnpm lint
pnpm typecheck
pnpm check:emoji
```

Las integraciones usan solo nucleo_test. Las migraciones 202610250006 a 008 se
aplicaron y repitieron en nucleo_test y nucleo_dev. No hubo push ni despliegue.
Al terminar la sesión 59, las vistas de inventario conservaban T7.5 y la captura
de dinero sin red T7.6.

## Cierre de vistas de inventario: sesión 60, T7.5j

Fecha: 25 oct 2026. Las once entregas T7.5a-j, incluida la división d1-d2,
terminan la consulta y captura manual de inventario en la app.

| Verificación                              | Resultado                                                        |
| ----------------------------------------- | ---------------------------------------------------------------- |
| Build de todo el monorepo                 | Aprobado; transferencia inicial estimada de 186.80 kB            |
| Pruebas generales                         | 2405 aprobadas: 1060 shared, 902 app, 419 API y 24 scripts       |
| Integraciones seleccionadas de PostgreSQL | 140 aprobadas, sin omisiones ni fallos                           |
| E2E de inventario                         | 24 aprobados, sin omisiones ni fallos                            |
| Revisión visual final                     | Seis capturas revisadas, en tres tamaños y ambos temas           |
| Accesibilidad                             | Axe sin violaciones graves ni críticas en las vistas comprobadas |
| Lint, tipos y detector de emojis          | Aprobados                                                        |

Las 140 integraciones cubren inventario, notas de venta, sus orígenes, aislamiento,
permisos y suscripción. Esta selección no sustituye la corrida completa de la
sesión 59, registrada arriba. Las pruebas solo usan datos sintéticos en nucleo_test.

El flujo integral registra una entrada de 5.001 unidades, emite una venta de 1.001
y comprueba 4.000 en la base; después captura un conteo físico de 3.125. El libro
contiene exactamente entrada 5.001, salida de venta -1.001 y ajuste -0.875. La
consulta de la app muestra 3.125 después de actualizar.

La regresión incluye existencias, alertas, kardex, costos por permiso, entradas,
salidas, mermas, conteo cero y reversos confirmados. También comprueba recuperación
de respuestas perdidas, recarga PWA sin conexión, retiro de copias por cambio de
derechos y cierre de sesión. Las capturas de cada entrega viven en
`docs/capturas/T7.5*/`; las seis finales están en `docs/capturas/T7.5j/`.

```text
pnpm build
pnpm test
node --test --test-concurrency=1 scripts/inventario*.integration.mjs scripts/notas-venta.integration.mjs scripts/notas-venta-origenes.integration.mjs scripts/tenant.integration.mjs scripts/permisos.integration.mjs scripts/suscripcion.integration.mjs
pnpm e2e:inventario:compilada
pnpm lint
pnpm typecheck
pnpm check:emoji
```

La CI incorpora `pnpm e2e:inventario:compilada` después del build. La consulta sin
red usa copias autorizadas; los movimientos manuales requieren conexión. T7.6
conserva emisión de notas y cobro sin conexión. El usuario pidió cerrar la sesión
al terminar este bloque; no se inicia T7.6 ni se hace push o despliegue.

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
Las vistas de inventario conservan T7.5 y la captura de dinero sin red T7.6.

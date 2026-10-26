# Regresión del panel del negocio

Fecha: 26 oct 2026. Sesión 62, T8.1s. Verificación local aprobada.

## Alcance

La API reúne cinco indicadores en una transacción con RLS y comprueba derechos
vigentes antes de leer su caché privada de dos minutos. Los importes y porcentajes
se calculan con decimales exactos. Los dominios sin acceso devuelven null.
Las definiciones y el alcance del vendedor están en [PANEL.md](PANEL.md).

La siembra integral crea por REST tres notas de 0.01, 10.02 y 20.02, esta última
del mes anterior. Un pago de 5.05 aplica 3.04 y conserva 2.01 como anticipo.
El panel devuelve ventas de 10.03, variación de -49.90 %, pendiente de 27.01 y
vencida de 20.02. El saldo neto del cliente es 25.00: no se confunde con la deuda
de notas. Cancelar el pago restaura 30.05; cancelar la venta de 0.01 deja ventas
de 10.02 y deuda de 30.04, invalidando la copia ya calculada.

En la misma siembra, tres cotizaciones producen una abierta y cierre de 33.33 %;
dos productos con existencia igual al mínimo no alertan hasta subir uno de los
mínimos; una tarea pendiente de hoy cuenta y una hecha queda fuera.

Las integraciones también cubren empresas y membresías diferentes, vendedor,
Contador, privacidad, reasignación, módulos retirados, suscripción vencida y
cancelada, días sin actividad y cambio de zona con caché poblada. El calendario
compartido prueba año nuevo y febrero bisiesto; PostgreSQL comprueba el día de
25 horas de Tijuana con ambos extremos interiores y exteriores.

La vista se carga desde Inicio con autorización previa. La copia Dexie exige
contexto, derechos y generación vigentes; una respuesta anterior no sobrescribe
otra más reciente ni restaura una copia retirada. Sin conexión muestra la fecha
y el aviso de última copia; los comandos locales no alteran sus cifras oficiales.
Un 403 retira la copia y muestra el cambio de acceso. Los E2E comprueban también
la recarga posterior, la ausencia de descarga del módulo para cuentas sin acceso,
la tabla alternativa, el teclado y los enlaces operativos.

## Resultados

| Verificación                 | Resultado                                                      |
| ---------------------------- | -------------------------------------------------------------- |
| Build de producción          | Aprobado; inicial 679.26 kB y transferencia estimada 186.83 kB |
| Pruebas generales            | 2485 aprobadas: 1095 shared, 944 app, 422 API y 24 scripts     |
| PostgreSQL seleccionado      | 69 aprobadas, incluidas las 23 del panel                       |
| E2E del panel                | 11 aprobados                                                   |
| E2E de Inicio                | 4 aprobados                                                    |
| E2E de venta y cobro sin red | 7 aprobados                                                    |

Los tres lotes E2E suman 22 casos aprobados, sin fallos ni omisiones. Lint,
typecheck y detector de emojis también aprobaron antes del commit.

La medición del escenario integral, el 26 oct 2026 a las 15:14:10 UTC, produjo
1573 bytes de JSON para 26 días: 50.93 ms en la primera lectura y 20.01 ms en
la repetida con caché. Incluye HTTP local, validación del contrato y autorización;
son dos observaciones de una siembra pequeña, sin concurrencia, no percentiles
ni una promesa de latencia. El test escribe su medición en
`tmp/lote-62/panel-medicion.json`, ignorado por Git, y exige menos de 20 kB para
esta respuesta. No impone un umbral de tiempo dependiente de la máquina.

## Comandos

```text
pnpm build
pnpm test
pnpm test:panel:api:compilada
pnpm e2e:panel:compilada
node --test scripts/inicio-ui.e2e.mjs
pnpm e2e:dinero:compilada
pnpm lint
pnpm typecheck
pnpm check:emoji
```

`pnpm test:panel:api` y `pnpm e2e:panel` incluyen la compilación. Los comandos
terminados en `:compilada` requieren un build vigente; no se recompila ni se
ejecuta typecheck mientras las pruebas usan dist o sirven www. La selección
PostgreSQL incluye panel, tenant, permisos, suscripción y capacidades, no toda
la batería del repositorio. Solo usa datos sintéticos en nucleo_test.

CI descubre las integraciones mediante `test:db` y ejecuta `e2e:panel:compilada`
tras el build. Las capturas revisadas están en `docs/capturas/T8.1m/` a
`T8.1q/`, a 375x812, 768x1024 y 1280x800, en claro y oscuro. Las comprobaciones
axe no omiten reglas ni admiten violaciones graves; los controles parcialmente
fuera de la vista se desplazan y vuelven a comprobar con las mismas reglas.

No hay dependencias ni migraciones nuevas, publicación o despliegue. La caché
vive por proceso y la revisión de versiones tiene costo proporcional a las filas
del negocio; esta verificación no constituye una prueba de carga de producción.

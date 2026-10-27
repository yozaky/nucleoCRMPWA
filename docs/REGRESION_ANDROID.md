# Regresión de Android y PWA

Fecha: 27 oct 2026. T8.3q-r.

## Alcance comprobado

La plataforma Android conserva la app Ionic y la cuenta existentes. Network,
actividad, preferencias, barra de estado, arranque, almacenamiento seguro,
PDF y push se verifican con puertos y plugins sustituidos en TypeScript.
Se cubren fallos del puente, respuestas tardías, retiro de listeners, cambio
de tema y sesión, permiso bloqueado y falta de configuración de Firebase.
Los tokens no se escriben en las preferencias normales.

Los E2E Android usan un puente simulado contra el API real y datos sintéticos
en nucleo_test. Ajustes pide permiso tras una acción, conserva la sesión al
recargar, permite desactivar por teclado y explica estados no disponibles.
Tocar un aviso admite solo la bandeja, revalida sesión y retira datos si fue
revocada. Ninguna prueba envía notificaciones a un proveedor real.

Se repiten bandeja y push web, rotación y revocación de sesiones y los visores
PDF de cotización, pedido y nota en móvil, tableta y escritorio, en ambos temas.
Compartir mediante el selector Android se comprueba con Filesystem y Share
sustituidos; no se comparte un archivo con otras aplicaciones.

Se revisaron las seis capturas de [Ajustes](capturas/T8.3m) de 375x812,
768x1024 y 1280x800, en claro y oscuro, sin recortes ni desbordamiento.
Las pruebas de esas vistas y PDF ejecutan axe sin incidencias graves.
Los [recursos de marca](capturas/T8.3p2) son previsualizaciones SVG equivalentes,
no capturas de un teléfono.

## Resultados

- Build de producción aprobado: inicial 694.44 kB, transferencia estimada
  192.40 kB; conserva el presupuesto existente.
- 2,586 pruebas generales: 1,108 shared, 1,010 app, 432 API y 36 scripts.
- 119 integraciones PostgreSQL: 103 del lote de notificaciones y 16 de sesiones.
- 42 E2E aprobados: cuatro Android (incluyen la matriz de seis vistas), ocho
  web de notificaciones, 23 de acceso y PDF y siete de venta/cobro sin red.
- Recarga PWA, cierre y actualización con pendientes aprobados en las seis
  combinaciones de tema y tamaño mediante verificar-sesion-local.mjs.

Los comandos de Android simulado se incorporan a CI; esta sesión verifica su
ejecución local, sin ejecutar trabajos remotos. Los resultados del APK, Gradle,
avisos de lint y límites de la verificación nativa están en
[ANDROID.md](../apps/app/ANDROID.md).

## Repetir

```text
pnpm build
pnpm test
pnpm test:notificaciones:api:compilada
node --test scripts/sesiones.integration.mjs
pnpm e2e:android:compilada
pnpm e2e:notificaciones:compilada
node --test --test-concurrency=1 scripts/acceso.e2e.mjs scripts/cotizaciones-pdf-ui.e2e.mjs scripts/pedidos-pdf-ui.e2e.mjs scripts/notas-venta-pdf-ui.e2e.mjs
node scripts/verificar-sesion-local.mjs
pnpm e2e:dinero:compilada
pnpm lint
pnpm typecheck
pnpm check:emoji
```

Las variantes compilada usan www y dist ya preparados. No ejecutar build o
typecheck durante esos recorridos. `pnpm e2e:android` incluye el build web;
no requiere SDK ni instala un APK. La compilación nativa usa `android:debug`
con NUCLEO_API_ORIGIN explícito, como indica la guía.

## Verificación pendiente en dispositivo

No se ejecutaron el APK, respaldo/restauración, teclado, recorte del launcher,
barras, conectividad del sistema, permiso de Android ni recepción real FCM.
La apertura de apps/app/android en Studio sí se comprobó en T8.3s, con app y
los módulos de plugins visibles; no equivale a ejecutar el APK.
Tampoco se generó una firma de publicación o se publicó una app. El ensamblado
local y los puentes sustituidos no reemplazan esas revisiones.

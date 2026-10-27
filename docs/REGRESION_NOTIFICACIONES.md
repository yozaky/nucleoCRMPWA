# Regresión de notificaciones

Fecha: 26 oct 2026. Sesión 63, T8.2j.

## Alcance

Se reutilizan notificacion, push_suscripcion y los productores de recordatorios.
La API personal pagina por cursor, filtra no leídas y exige versión al marcar;
el servidor fija empresa y destinatario desde la sesión. Las respuestas usan
textos constantes y omiten contenido libre, referencias, contactos e importes.
OpenAPI comprueba autenticación en bandeja, lectura, dispositivos y configuración.
Una página de cincuenta avisos se mantiene por debajo de 20 kB.

La entrega tiene RLS, destinatario compuesto, unicidad por aviso y suscripción,
agenda mínima y trabajo pg-boss durable por empresa. Las integraciones incluyen
concurrencia, reintentos espaciados, cinco fallos, suscripción caducada, cuenta
sin sesión, lectura previa, cambio de rol, consentimiento y privacidad actuales.
Un worker posterior recoge el trabajo guardado con un transporte simulado.

Los adaptadores solo envían con configuración completa. Web Push y FCM se prueban
con proveedores sustituidos; el SDK FCM también se inicia con una credencial
sintética explícita, sin llamar a send ni usar credenciales de la máquina.
Se verifica un par VAPID válido y la negativa a sobrescribir el archivo privado.
Los postinstall innecesarios siguen desactivados en la política de pnpm.

La copia local limita páginas, exige contexto y generación, invalida respuestas
anteriores al acuse y se retira al perder acceso. Los E2E comprueban teclado,
lista virtual de cincuenta avisos, paginación con 53, estado oficial, filtros sin
red, recarga PWA y retiro tras 403. Ajustes no pide permiso al consultar; una
activación explícita registra el dispositivo y puede retirarlo tras recargar.
Permiso bloqueado, falta de configuración y service worker no disponible tienen
un estado recuperable. PushManager se sustituye y no contacta proveedores.

## Resultados

Corrida local del 26 oct 2026: 2,523 pruebas generales (1,108 shared, 957 app,
432 API y 26 scripts), 103 integraciones PostgreSQL seleccionadas (15 de
notificaciones) y 30 E2E: ocho de notificaciones, once de panel, cuatro de
Inicio y siete de dinero. Todos pasaron sin omisiones. Los guiones de Ajustes
y navegación también pasaron en sus seis vistas.

La navegación se volvió a ejecutar contra una instancia de desarrollo nueva:
la instancia anterior conservaba dependencias desactualizadas. Se actualizaron
las expectativas del menú actual y se comprobó el acceso a Notificaciones.
APP_ORIGIN permite seleccionar el servidor de esta comprobación.
Build inicial: 680.19 kB, con transferencia estimada de 187.32 kB.

## Comandos

```text
pnpm build
pnpm test
pnpm test:notificaciones:api:compilada
pnpm e2e:notificaciones:compilada
pnpm e2e:panel:compilada
node --test scripts/inicio-ui.e2e.mjs
pnpm e2e:dinero:compilada
pnpm e2e:ajustes
pnpm e2e:navegacion
pnpm lint
pnpm typecheck
pnpm check:emoji
```

test:notificaciones:api y e2e:notificaciones incluyen build. Las variantes
compiladas requieren un build vigente; no se recompila ni se ejecutan tipos
mientras las suites sirven www o usan dist. La selección PostgreSQL incluye
notificaciones, recordatorios, configuración, tenant, permisos, suscripción y
capacidades. No equivale a una corrida completa de test:db. Solo datos
sintéticos en nucleo_test y servicios de envío simulados.

Las capturas revisadas están en docs/capturas/T8.2h y T8.2i, a 375x812,
768x1024 y 1280x800, en claro y oscuro. Axe no omite reglas ni permite
violaciones graves. El filtro usa colores de tokens y evita una transición
de texto que producía contraste insuficiente durante el cambio de tema.

CI descubre las integraciones y agrega los ocho E2E de notificaciones al build
existente. Solo se verificó localmente, sin ejecutar CI remoto, push o despliegue.
La entrega externa puede repetirse si la confirmación local se pierde; el mensaje
genérico usa una etiqueta fija. No se afirma entrega exactamente una vez ni
validación contra servicios externos. Android conserva la preparación de T8.3.

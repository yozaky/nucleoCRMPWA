# Núcleo

CRM, ventas, cobranza e inventario para micro y pequeñas empresas de México.
El proyecto está en construcción; todavía no hay una aplicación ejecutable.

## Requisitos

- Node.js 22.20 o posterior compatible (22 LTS o 24 LTS).
- pnpm 11.25.0, Git e Ionic CLI.
- PostgreSQL 18 local para desarrollo, sin Docker.

## Preparación

Ejecuta `pnpm install`. Consulta `docs/promp.md` y `docs/PROGRESO.md`
para conocer el alcance, el estado real y el punto de retoma.

## Estructura

- `apps/app`: Ionic y Angular, PWA y Android.
- `apps/api`: API NestJS y worker.
- `packages/shared`: esquemas y reglas de negocio compartidas.
- `infra`: plantillas de despliegue, sin despliegue automático.
- `scripts`: herramientas portables escritas en Node.js.
- `e2e`: pruebas de extremo a extremo.
- `docs`: instrucciones, decisiones y progreso por tarea.

## Control de versiones

Solo se crean commits locales en `main`. El usuario publica el repositorio.
Nunca agregues `.env`, respaldos, llaves de firma ni datos reales a Git.

Los comandos `pnpm lint`, `pnpm typecheck`, `pnpm test` y `pnpm build`
ejecutan las comprobaciones disponibles en los paquetes. La configuración
de calidad se incorpora en T0.4 y los paquetes comienzan en T1.1.

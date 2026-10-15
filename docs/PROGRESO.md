# Progreso de Núcleo

Última actualización: 2026-10-15 · Sesión n.º 1

## Estado actual

- Tarea en curso: ninguna.
- Siguiente tarea: T1.1b.
- Bloqueos: ninguno.

## Punto de retoma

T1.1a: 48 pruebas compartidas y 10 de scripts aprobadas; cálculos exactos, utilidades y compilación dual verificados.
Sigue T1.1b. Verificar: pnpm lint, pnpm typecheck, pnpm test, pnpm check:emoji.
Los cambios se guardan en commits locales; .env está ignorado. No hay decisiones pendientes.

## Tareas

| ID    | Tarea                                 | Estado    | Commit           | Notas                                                                                                                      |
| ----- | ------------------------------------- | --------- | ---------------- | -------------------------------------------------------------------------------------------------------------------------- |
| T0.1  | Crear el repositorio                  | HECHA     | d14c8c4          |                                                                                                                            |
| T0.2  | Persistir este prompt                 | HECHA     | dc93125          | 60 tareas e instrucciones literales.                                                                                       |
| T0.3  | Verificar el entorno                  | HECHA     | 52dca12          | PostgreSQL 18.6 conectado; herramientas disponibles.                                                                       |
| T0.4  | Calidad de código                     | HECHA     | 04bcb95          | ESLint, Prettier, tipado estricto y 5 pruebas del detector aprobados. Hook instalado.                                      |
| T0.5  | Base de datos local                   | HECHA     | 3e1313e          | Bases y roles preparados; idempotencia, conexiones y privilegios verificados. Diez pruebas aprobadas.                      |
| T0.6  | CI y plantillas de GitHub             | HECHA     | 9d7d0ff          | CI y plantillas validados con Prettier; acciones fijadas a SHA oficiales; despliegues deshabilitados.                      |
| T0.7  | Plantillas de infraestructura         | HECHA     | 4902417          | Plantillas de infraestructura y respaldo listas; YAML y shell válidos; ejecución Docker pendiente por herramienta ausente. |
| T1.1  | Paquete compartido                    | PENDIENTE |                  |                                                                                                                            |
| T1.1a | Reglas puras y utilidades compartidas | HECHA     | etiqueta [T1.1a] | 48 pruebas compartidas y 10 de scripts aprobadas; cálculos exactos, utilidades y compilación dual verificados.             |
| T1.1b | Esquemas de dominio y entradas de API | PENDIENTE |                  | Zod de las entidades del modelo y contratos de entrada; cierre de T1.1.                                                    |
| T1.2  | Base del API                          | PENDIENTE |                  |                                                                                                                            |
| T1.3  | Esquema y migración inicial           | PENDIENTE |                  |                                                                                                                            |
| T1.4  | RLS y contexto de empresa             | PENDIENTE |                  |                                                                                                                            |
| T1.5  | Autenticación                         | PENDIENTE |                  |                                                                                                                            |
| T1.6  | Autorización, capacidades y límites   | PENDIENTE |                  |                                                                                                                            |
| T1.7  | Usuarios e invitaciones               | PENDIENTE |                  |                                                                                                                            |
| T1.8  | Bitácora de auditoría                 | PENDIENTE |                  |                                                                                                                            |
| T2.1  | Crear la app                          | PENDIENTE |                  |                                                                                                                            |
| T2.2  | Tokens y paletas                      | PENDIENTE |                  |                                                                                                                            |
| T2.3  | Tema claro, oscuro y sistema          | PENDIENTE |                  |                                                                                                                            |
| T2.4  | Navegación, layout e iconos           | PENDIENTE |                  |                                                                                                                            |
| T2.5  | Cliente HTTP y sesión                 | PENDIENTE |                  |                                                                                                                            |
| T2.6  | Pantallas de acceso                   | PENDIENTE |                  |                                                                                                                            |
| T2.7  | PWA                                   | PENDIENTE |                  |                                                                                                                            |
| T2.8  | Ajustes                               | PENDIENTE |                  |                                                                                                                            |
| T3.1  | Dexie y repositorios                  | PENDIENTE |                  |                                                                                                                            |
| T3.2  | API de sincronización                 | PENDIENTE |                  |                                                                                                                            |
| T3.3  | Motor de sincronización               | PENDIENTE |                  |                                                                                                                            |
| T3.4  | Pruebas de caos de sincronización     | PENDIENTE |                  |                                                                                                                            |
| T4.1  | API de catálogo e inventario base     | PENDIENTE |                  |                                                                                                                            |
| T4.2  | API de clientes                       | PENDIENTE |                  |                                                                                                                            |
| T4.3  | Importación de CSV y Excel            | PENDIENTE |                  |                                                                                                                            |
| T4.4  | UI de clientes                        | PENDIENTE |                  |                                                                                                                            |
| T4.5  | UI de productos                       | PENDIENTE |                  |                                                                                                                            |
| T4.6  | UI de importación                     | PENDIENTE |                  |                                                                                                                            |
| T5.1  | API del CRM                           | PENDIENTE |                  |                                                                                                                            |
| T5.2  | UI del CRM                            | PENDIENTE |                  |                                                                                                                            |
| T5.3  | CRM sin conexión                      | PENDIENTE |                  |                                                                                                                            |
| T6.1  | API de cotizaciones y folios          | PENDIENTE |                  |                                                                                                                            |
| T6.2  | PDF de cotización                     | PENDIENTE |                  |                                                                                                                            |
| T6.3  | API de pedidos                        | PENDIENTE |                  |                                                                                                                            |
| T6.4  | API de notas de venta                 | PENDIENTE |                  |                                                                                                                            |
| T6.5  | UI de cotizaciones                    | PENDIENTE |                  |                                                                                                                            |
| T6.6  | UI de pedidos y notas de venta        | PENDIENTE |                  |                                                                                                                            |
| T7.1  | API de pagos y saldos                 | PENDIENTE |                  |                                                                                                                            |
| T7.2  | Recordatorios de cobro                | PENDIENTE |                  |                                                                                                                            |
| T7.3  | UI de cobranza                        | PENDIENTE |                  |                                                                                                                            |
| T7.4  | API de inventario                     | PENDIENTE |                  |                                                                                                                            |
| T7.5  | UI de inventario                      | PENDIENTE |                  |                                                                                                                            |
| T7.6  | Notas de venta y pagos sin conexión   | PENDIENTE |                  |                                                                                                                            |
| T8.1  | Panel                                 | PENDIENTE |                  |                                                                                                                            |
| T8.2  | Notificaciones                        | PENDIENTE |                  |                                                                                                                            |
| T8.3  | Android con Capacitor                 | PENDIENTE |                  |                                                                                                                            |
| T8.4  | Privacidad                            | PENDIENTE |                  |                                                                                                                            |
| T8.5  | Plan, uso y administración            | PENDIENTE |                  |                                                                                                                            |
| T9.1  | Pruebas transversales                 | PENDIENTE |                  |                                                                                                                            |
| T9.2  | Rendimiento y datos                   | PENDIENTE |                  |                                                                                                                            |
| T9.3  | Accesibilidad y revisión visual       | PENDIENTE |                  |                                                                                                                            |
| T9.4  | Seguridad                             | PENDIENTE |                  |                                                                                                                            |
| T9.5  | Respaldos y restauración              | PENDIENTE |                  |                                                                                                                            |
| T9.6  | Documentación final                   | PENDIENTE |                  |                                                                                                                            |
| T9.7  | Datos de demostración                 | PENDIENTE |                  |                                                                                                                            |

## Decisiones del agente

- Se conserva main y el historial del usuario.
- Los hashes se registran en la siguiente actualización; cada cierre tiene etiqueta única.
- Detalle y excepciones de preparación en docs/DECISIONES.md.

## Comandos útiles

- pnpm install, pnpm lint, pnpm typecheck, pnpm test, pnpm build.

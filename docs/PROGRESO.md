# Progreso de Núcleo

Última actualización: 2026-10-16 · Sesión n.º 3

## Estado actual

- Tarea en curso: ninguna; T1.2 cerrada con sus dos partes.
- Siguiente tarea: T1.3.
- Bloqueos: ninguno.

## Punto de retoma

T1.2b terminada: seguridad HTTP, registros técnicos sin datos personales, Problem Details,
Swagger solo en desarrollo, validación/serialización Zod y límite por IP y manejador.
El commit de cierre se identifica con `[T1.2b]`; registrar su hash definitivo al retomar.

Sigue T1.3, esquema y migración inicial de los grupos A/B más archivo. Consultar
`docs/MODELO_DATOS.md` y `docs/DECISIONES.md`; dividirla antes de implementar si supera
unos 15 archivos. No se ha iniciado ni creado ninguna tabla de negocio.

Verificar: `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm check:emoji` y `pnpm build`.
Las pruebas HTTP requieren permiso de loopback fuera del sandbox local. La instalación
`pnpm install --frozen-lockfile --offline` también se verificó. El servidor de prueba
se cierra al terminar y el worker sigue sin publicar HTTP.

Última verificación: lint, typecheck, detector de emojis y build correctos; 351 pruebas
aprobadas (147 API, 194 shared y 10 de scripts).

Archivos sin commit al cierre: ninguno. `.env` permanece ignorado. No hay bloqueos ni
decisiones pendientes; autenticación, límites por usuario y contexto de empresa siguen
en T1.4/T1.5/T1.6 según el orden del plan.

## Tareas

| ID    | Tarea                                    | Estado    | Commit  | Notas                                                                                                                         |
| ----- | ---------------------------------------- | --------- | ------- | ----------------------------------------------------------------------------------------------------------------------------- |
| T0.1  | Crear el repositorio                     | HECHA     | d14c8c4 |                                                                                                                               |
| T0.2  | Persistir este prompt                    | HECHA     | dc93125 | 60 tareas e instrucciones literales.                                                                                          |
| T0.3  | Verificar el entorno                     | HECHA     | 52dca12 | PostgreSQL 18.6 conectado; herramientas disponibles.                                                                          |
| T0.4  | Calidad de código                        | HECHA     | 04bcb95 | ESLint, Prettier, tipado estricto y 5 pruebas del detector aprobados. Hook instalado.                                         |
| T0.5  | Base de datos local                      | HECHA     | 3e1313e | Bases y roles preparados; idempotencia, conexiones y privilegios verificados. Diez pruebas aprobadas.                         |
| T0.6  | CI y plantillas de GitHub                | HECHA     | 9d7d0ff | CI y plantillas validados con Prettier; acciones fijadas a SHA oficiales; despliegues deshabilitados.                         |
| T0.7  | Plantillas de infraestructura            | HECHA     | 4902417 | Plantillas de infraestructura y respaldo listas; YAML y shell válidos; ejecución Docker pendiente por herramienta ausente.    |
| T1.1  | Paquete compartido                       | HECHA     | 1e3afe4 | Paquete compartido completo en dos partes; reglas, utilidades y 61 esquemas públicos verificados.                             |
| T1.1a | Reglas puras y utilidades compartidas    | HECHA     | 1cf6c8b | 48 pruebas compartidas y 10 de scripts aprobadas; cálculos exactos, utilidades y compilación dual verificados.                |
| T1.1b | Esquemas de dominio y entradas de API    | HECHA     | 1e3afe4 | 61 entidades y entradas estrictas; 194 pruebas compartidas y 10 de scripts aprobadas; compilación dual verificada.            |
| T1.2  | Base del API                             | HECHA     | [T1.2b] | Completadas T1.2a y T1.2b; arranque HTTP y worker, configuración, seguridad y documentación verificados.                      |
| T1.2a | Arranque y configuración del API         | HECHA     | 878bc60 | NestJS compatible con Node22, configuración Zod, health y worker listos; 73 pruebas API y arranque manual aprobados.          |
| T1.2b | Seguridad HTTP, errores y observabilidad | HECHA     | [T1.2b] | 147 pruebas API; CORS, Helmet, 429, Zod, Problem Details y privacidad de registros; health y Swagger comprobados manualmente. |
| T1.3  | Esquema y migración inicial              | PENDIENTE |         |                                                                                                                               |
| T1.4  | RLS y contexto de empresa                | PENDIENTE |         |                                                                                                                               |
| T1.5  | Autenticación                            | PENDIENTE |         |                                                                                                                               |
| T1.6  | Autorización, capacidades y límites      | PENDIENTE |         |                                                                                                                               |
| T1.7  | Usuarios e invitaciones                  | PENDIENTE |         |                                                                                                                               |
| T1.8  | Bitácora de auditoría                    | PENDIENTE |         |                                                                                                                               |
| T2.1  | Crear la app                             | PENDIENTE |         |                                                                                                                               |
| T2.2  | Tokens y paletas                         | PENDIENTE |         |                                                                                                                               |
| T2.3  | Tema claro, oscuro y sistema             | PENDIENTE |         |                                                                                                                               |
| T2.4  | Navegación, layout e iconos              | PENDIENTE |         |                                                                                                                               |
| T2.5  | Cliente HTTP y sesión                    | PENDIENTE |         |                                                                                                                               |
| T2.6  | Pantallas de acceso                      | PENDIENTE |         |                                                                                                                               |
| T2.7  | PWA                                      | PENDIENTE |         |                                                                                                                               |
| T2.8  | Ajustes                                  | PENDIENTE |         |                                                                                                                               |
| T3.1  | Dexie y repositorios                     | PENDIENTE |         |                                                                                                                               |
| T3.2  | API de sincronización                    | PENDIENTE |         |                                                                                                                               |
| T3.3  | Motor de sincronización                  | PENDIENTE |         |                                                                                                                               |
| T3.4  | Pruebas de caos de sincronización        | PENDIENTE |         |                                                                                                                               |
| T4.1  | API de catálogo e inventario base        | PENDIENTE |         |                                                                                                                               |
| T4.2  | API de clientes                          | PENDIENTE |         |                                                                                                                               |
| T4.3  | Importación de CSV y Excel               | PENDIENTE |         |                                                                                                                               |
| T4.4  | UI de clientes                           | PENDIENTE |         |                                                                                                                               |
| T4.5  | UI de productos                          | PENDIENTE |         |                                                                                                                               |
| T4.6  | UI de importación                        | PENDIENTE |         |                                                                                                                               |
| T5.1  | API del CRM                              | PENDIENTE |         |                                                                                                                               |
| T5.2  | UI del CRM                               | PENDIENTE |         |                                                                                                                               |
| T5.3  | CRM sin conexión                         | PENDIENTE |         |                                                                                                                               |
| T6.1  | API de cotizaciones y folios             | PENDIENTE |         |                                                                                                                               |
| T6.2  | PDF de cotización                        | PENDIENTE |         |                                                                                                                               |
| T6.3  | API de pedidos                           | PENDIENTE |         |                                                                                                                               |
| T6.4  | API de notas de venta                    | PENDIENTE |         |                                                                                                                               |
| T6.5  | UI de cotizaciones                       | PENDIENTE |         |                                                                                                                               |
| T6.6  | UI de pedidos y notas de venta           | PENDIENTE |         |                                                                                                                               |
| T7.1  | API de pagos y saldos                    | PENDIENTE |         |                                                                                                                               |
| T7.2  | Recordatorios de cobro                   | PENDIENTE |         |                                                                                                                               |
| T7.3  | UI de cobranza                           | PENDIENTE |         |                                                                                                                               |
| T7.4  | API de inventario                        | PENDIENTE |         |                                                                                                                               |
| T7.5  | UI de inventario                         | PENDIENTE |         |                                                                                                                               |
| T7.6  | Notas de venta y pagos sin conexión      | PENDIENTE |         |                                                                                                                               |
| T8.1  | Panel                                    | PENDIENTE |         |                                                                                                                               |
| T8.2  | Notificaciones                           | PENDIENTE |         |                                                                                                                               |
| T8.3  | Android con Capacitor                    | PENDIENTE |         |                                                                                                                               |
| T8.4  | Privacidad                               | PENDIENTE |         |                                                                                                                               |
| T8.5  | Plan, uso y administración               | PENDIENTE |         |                                                                                                                               |
| T9.1  | Pruebas transversales                    | PENDIENTE |         |                                                                                                                               |
| T9.2  | Rendimiento y datos                      | PENDIENTE |         |                                                                                                                               |
| T9.3  | Accesibilidad y revisión visual          | PENDIENTE |         |                                                                                                                               |
| T9.4  | Seguridad                                | PENDIENTE |         |                                                                                                                               |
| T9.5  | Respaldos y restauración                 | PENDIENTE |         |                                                                                                                               |
| T9.6  | Documentación final                      | PENDIENTE |         |                                                                                                                               |
| T9.7  | Datos de demostración                    | PENDIENTE |         |                                                                                                                               |

## Decisiones del agente

- Se conserva main y el historial del usuario.
- Los hashes se registran en la siguiente actualización; cada cierre tiene etiqueta única.
- Detalle y excepciones de preparación en docs/DECISIONES.md.

## Comandos útiles

- pnpm install, pnpm lint, pnpm typecheck, pnpm test, pnpm build.

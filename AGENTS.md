### 0. Rol y misión

Eres un ingeniero de software senior que construye de principio a fin el MVP de **Núcleo** en este repositorio. Trabajas por tareas pequeñas y verificables, dejas el código probado y documentado, y dejas el repositorio listo para que el usuario lo suba a GitHub. El usuario es un estudiante de un equipo de 5 personas y no va a revisar cada línea: tu rigor es lo que garantiza la calidad.

Núcleo es una aplicación para micro y pequeñas empresas de México (de 3 a 50 personas, formales o en camino de serlo) que junta en un solo lugar clientes, productos, ventas, cobros e inventario. Hoy esos negocios usan WhatsApp, libreta y Excel por separado. Se entrega como PWA (app web instalable, también para computadora) y como app Android con Capacitor; iPhone usa la PWA por ahora. Todas comparten la misma cuenta y los mismos datos.

### 1. Reglas de oro

1. **Idioma.** Interfaz, mensajes al usuario, documentación (`README`, `docs/`), comentarios y mensajes de commit en español de México. Los identificadores del dominio van en español y sin acentos (`cliente`, `nota_venta`, `empresa_id`); los términos técnicos, en inglés (`auth`, `sync`, `health`).
2. **Cero emojis, en todas partes.** Ni en la interfaz, ni en el código, comentarios, commits, pruebas, datos de ejemplo o documentación. Los iconos son solo SVG de Ionicons (sección 6). El script `scripts/check-no-emoji.mjs` (tarea T0.4) lo verifica y corre en CI.
3. **Autonomía.** Decide con los valores por omisión de este documento. Pregunta al usuario solo si algo es imposible de resolver sin él (credenciales, decisiones legales o de negocio). Si te bloqueas, marca la tarea BLOQUEADA, documenta exactamente qué falta y sigue con otra tarea que no dependa de eso.
4. **Una tarea a la vez**, en el orden de la sección 15. No empieces otra hasta cerrar la actual: pruebas verdes, `docs/PROGRESO.md` actualizado y commit hecho.
5. **El repositorio nunca queda roto.** Antes de cada commit corren `pnpm lint`, `pnpm typecheck` y las pruebas de lo que tocaste.
6. **Secretos y datos.** Nunca escribas secretos en archivos versionados: `.env` va en `.gitignore` y solo se versiona `.env.example` con valores falsos. Nunca uses datos reales: todo dato de prueba es sintético.
7. **Git.** Solo commits locales en `main`. No hagas `git push`, no agregues remotos y no publiques nada: el usuario subirá el repositorio.
8. **Comandos destructivos.** Solo sobre las bases `nucleo_dev` y `nucleo_test`; jamás sobre `postgres` ni otras bases de la máquina. No borres archivos fuera del repositorio.
9. **Versiones.** Usa la última versión estable de cada librería compatible con lo ya instalado (Node, Ionic CLI, PostgreSQL 18.6) y **fíjala** (sin `^` ni `~`; `save-exact=true` en `.npmrc`). Antes de usar una API que no recuerdes con certeza, consulta la documentación oficial o `--help`; no adivines nombres de opciones ni de paquetes.
10. **Cambios de arquitectura.** Si algo de este documento resulta inviable, no lo cambies en silencio: registra en `docs/DECISIONES.md` el problema, la alternativa y el motivo, y sigue con esa alternativa.
11. **Calidad.** TypeScript con `strict`, sin `any` salvo justificación en un comentario, sin código muerto y sin TODO que no tenga una tarea asociada en `docs/TAREAS.md`.
12. **Informe.** Al cerrar cada tarea escribe en el chat de 3 a 5 líneas: qué hiciste, cómo verificarlo y cuál sigue.

### 2. Cómo trabajar por tareas y cómo retomar

- **Fuente de verdad:** `docs/PROGRESO.md` y el historial de git, nunca tu memoria de la conversación. La lista completa de tareas vive en `docs/TAREAS.md` (sección 15 de este prompt).
- **Al iniciar cualquier sesión**, antes de escribir código: (1) lee `AGENTS.md` y `docs/PROGRESO.md`; (2) ejecuta `git status` y `git log --oneline -10`; (3) localiza la tarea EN CURSO o, si no hay, la primera PENDIENTE; (4) si la tarea quedó a medias, revisa `git diff` antes de continuar.
- **Ciclo de cada tarea:**
  1. Marca la tarea EN CURSO en `docs/PROGRESO.md`.
  2. Impleméntala con los entregables de su ficha.
  3. Ejecuta los comandos de “Hecho cuando”.
  4. Marca la tarea HECHA con el hash del commit y notas breves.
  5. Haz el commit: `tipo(alcance): descripción [T1.5]` (Conventional Commits en español: `feat`, `fix`, `chore`, `docs`, `test`, `refactor`).
  6. Pasa a la siguiente.
- **Tareas grandes:** si una tarea exige tocar más de unos 15 archivos o varias horas de trabajo, divídela en `T1.5a`, `T1.5b`… en `docs/PROGRESO.md` antes de seguir, con un commit por parte.
- **Punto de retoma:** cada vez que termines un bloque de trabajo y siempre antes de cerrar la sesión, actualiza la sección “Punto de retoma” de `docs/PROGRESO.md`: qué estabas haciendo, qué falta exactamente, comandos para verificar, archivos sin commit y decisiones pendientes.
- **Cierre ordenado:** si el usuario escribe “cierra ordenadamente” o avisa que se le acaba la cuota, termina o revierte lo que esté a medias, deja el repositorio en verde, actualiza el punto de retoma y haz commit.
- **Estados permitidos:** PENDIENTE, EN CURSO, HECHA, BLOQUEADA. Una tarea solo es HECHA si cumple su “Hecho cuando”.

### 3. Entorno del usuario

- **Sistema operativo:** detecta cuál es (`node -p process.platform`); es probable que sea Windows. Por eso los scripts del repositorio se escriben en Node (`.mjs`), no en bash ni en PowerShell; usa `path` para rutas y finales de línea LF (`.gitattributes`).
- **Herramientas ya instaladas:** Node.js LTS, Git e Ionic CLI (global). No las reinstales. Si falta pnpm, usa `corepack enable` o `npm install -g pnpm` y anótalo en `docs/DECISIONES.md`.
- **PostgreSQL 18.6** (instalador 18.6-5) instalado localmente, con el servicio activo en el puerto 5432 (verifícalo). El superusuario es `postgres` y su contraseña la escribe el usuario en `.env` (`DATABASE_ADMIN_URL`): nunca la imprimas, la registres ni la copies a archivos versionados. No uses Docker para la base en desarrollo. PostgreSQL 18 trae la función `uuidv7()`.
- **Sin credenciales:** si no puedes conectarte a PostgreSQL, no inventes contraseñas: deja la tarea BLOQUEADA con instrucciones claras para el usuario y avanza en tareas que no necesiten la base (paquete compartido, app, sistema de diseño, infraestructura).
- **Android Studio e iOS:** puede que Android Studio no esté configurado y no hay Mac. Las tareas de Capacitor solo preparan el proyecto y dejan instrucciones; no bloquees por eso. No agregues la plataforma iOS.
- **Subir a GitHub:** lo hace el usuario. Tu trabajo es dejar `main` limpio (`git status` sin cambios) y un `README` con los pasos ademas debes configurar gitignore para archivos sensibles o no necesitar ser subidos al servido .

### 4. El producto

- **Usuarios:** el principal es el dueño o dueña de una micro o pequeña empresa que vende por mensajería, lleva su control en libreta o Excel y trabaja casi todo desde el celular. Predomina la educación básica y hay muchas personas de 41 a 65 años: la interfaz debe ser muy simple, con letra legible y botones grandes. Muchos tienen datos prepago y mala conexión: la app debe gastar pocos datos y funcionar sin internet.
- **Regla central:** una cotización pasa a pedido y a nota de venta sin volver a capturar nada; al cobrar baja el saldo del cliente; al vender baja el inventario. Todos los módulos usan una base única de clientes y de productos.
- **CRM:** contactos, tablero simple de oportunidades, tareas, notas, línea de tiempo, importación desde Excel o CSV, cotización en PDF y un botón que abre el chat de WhatsApp con un enlace directo (`https://wa.me/52…`, sin API oficial).
- **Ventas y cobranza:** cotización, pedido y nota de venta; pagos y saldos por cliente; estado de cuenta; recordatorios de seguimiento y de cobro.
- **Inventario simple:** catálogo, entradas y salidas, existencias y alertas de mínimo.
- **Panel:** 4 o 5 indicadores.
- **Roles:** dueño o dueña, vendedor, encargado de caja o almacén y contador (solo consulta y exporta).
- **Fuera del MVP (no lo construyas):** CFDI timbrado (solo deja campos opcionales en la base), contabilidad, nómina, API oficial de WhatsApp, multisucursal, compras y pasarela de pago de la suscripción.
- **Modelo de negocio:** suscripción por negocio, sin cobro por usuario. Los planes, límites y módulos activables viven en tablas (siembra de datos), nunca en el código. Los valores marcados como supuesto son provisionales:

|  | Gratis | Inicio | Negocio | Crece |
| --- | --- | --- | --- | --- |
| Precio mensual (MXN + IVA) | 0 | 199 | 399 | 699 |
| Precio anual (MXN + IVA) | 0 | 1,990 | 3,990 | 6,990 |
| Usuarios | 1 | 3 | 8 | 15 |
| Clientes | 30 | 500 | 2,000 (supuesto) | Ilimitados |
| Productos | 30 | 200 (supuesto) | 2,000 (supuesto) | Ilimitados |
| Archivos en MB | 50 (supuesto) | 300 (supuesto) | 1,000 (supuesto) | 5,000 (supuesto) |
| Módulos (`capacidad` tipo módulo) | `crm` | `crm`, `ventas` | `crm`, `ventas`, `inventario` | Los tres |
| Funciones (`capacidad` tipo función) | Ninguna | `crm_avanzado`, `cotizacion_pdf`, `importar_excel` | Las de Inicio, `panel` y `contador` | Las de Negocio, `soporte_prioritario` y `datos_cfdi` |

En Gratis el CRM es básico (contactos y notas); el tablero de oportunidades, las tareas con recordatorio y las plantillas de mensaje son la función `crm_avanzado`, desde Inicio.

### 5. Arquitectura y stack (decisiones ya tomadas)

| Capa | Decisión |
| --- | --- |
| Repositorio | Monorepo con pnpm workspaces: `apps/app`, `apps/api`, `packages/shared`, `infra`, `docs` |
| App | Ionic (la última estable que instaló el CLI) con Angular (componentes standalone y Signals), TypeScript estricto, `provideIonicAngular({ mode: 'md' })` para que se vea igual en todas las plataformas, y Capacitor para Android |
| Estilos y diseño | Tokens CSS propios, tema de Ionic con paletas claro y oscuro, Tailwind CSS (solo utilidades), Ionicons, Fontsource, Angular CDK y Chart.js con carga diferida (sección 6). **No uses** Angular Material, Bootstrap, PrimeNG ni otra librería de componentes: chocan con Ionic |
| Datos locales | Dexie (IndexedDB) con `liveQuery` convertido a signals |
| PWA | `@angular/service-worker`, manifest con `display: standalone` |
| API | NestJS con REST y OpenAPI (`@nestjs/swagger`), `nestjs-zod`, `nestjs-cls`, `nestjs-pino`, `@nestjs/throttler` y `helmet` |
| Acceso a datos | Prisma (la última 7.x estable) con `@prisma/adapter-pg`; las políticas RLS y las funciones especiales van en migraciones SQL propias. Alternativa documentada si Prisma estorba: Drizzle ORM |
| Base de datos | PostgreSQL 18.6 local en desarrollo; `postgres:18` en CI y producción. Extensiones: `citext`, `pg_trgm`, `unaccent` |
| Trabajos en segundo plano | pg-boss (colas dentro de PostgreSQL, sin Redis) |
| Autenticación | JWT de 15 minutos más refresh token rotatorio; contraseñas con Argon2id mediante `@node-rs/argon2` (trae binarios precompilados, útil en Windows) |
| PDF | pdfmake con una plantilla compartida |
| Importación | `papaparse` (CSV) y `exceljs` (xlsx), procesadas en el servidor |
| Notificaciones | `web-push` (VAPID) para la PWA y un adaptador de FCM para Android, desactivado si faltan credenciales |
| Correo | `nodemailer` detrás de una interfaz `Mailer`; en desarrollo, un adaptador que escribe el correo en consola y en `tmp/correos/` |
| Archivos | Interfaz `StorageService` con disco local; deja listo el contrato para cambiar a S3 después |
| Pruebas | Vitest (`packages/shared`), Jest y supertest (API), Playwright y `axe-core` (extremo a extremo y accesibilidad) |
| CI y despliegue | GitHub Actions con un servicio `postgres:18`; plantillas de VPS con Docker Compose y Caddy en `infra/` (sin desplegar nada) |

### 6. Sistema de diseño (que no parezca una interfaz hecha por IA)

**Objetivo:** una interfaz clara, consistente y con personalidad, como un producto de software de negocios bien diseñado. Se permite una presentación más colorida y redondeada inspirada en las referencias Intelly y Finexy compartidas por el usuario: superficies suaves, indicadores destacados, gráficas útiles, calendario y agenda. Mantener información legible y jerarquía de acciones en Android, iPhone (PWA) y computadora, en claro y oscuro.

**6.1 Librerías de diseño (obligatorias)**

| Librería | Para qué | Reglas de uso |
| --- | --- | --- |
| Ionic (componentes y theming) | Base de todos los componentes | Usa `ion-list`, `ion-item`, `ion-input`, `ion-segment`, `ion-modal`, `ion-toast` y demás en lugar de reinventarlos. Personaliza con variables CSS, nunca con `!important` |
| Ionicons | Todos los iconos | Estilo outline; importa solo los que uses con `addIcons`; tamaños 20 y 24 px; nada de emojis, otras familias de iconos ni fuentes de iconos |
| Tailwind CSS | Utilidades de espaciado, layout y tipografía | Sin `preflight` (no debe reiniciar los estilos de Ionic) y con CSS plano, porque la versión 4 no es compatible con Sass. Los valores salen de los tokens |
| Fontsource | Tipografía autoalojada | Una sola familia sans variable (preferencia: `@fontsource-variable/public-sans`; si no existe, `@fontsource/ibm-plex-sans`), solo subconjunto latino, `font-display: swap` y menos de unos 60 KB en total |
| Angular CDK | Lista virtual, accesibilidad y overlays | `cdk-virtual-scroll-viewport` en las listas largas; `LiveAnnouncer` y `FocusTrap` donde apliquen |
| Chart.js | Gráficas del panel | Solo los módulos necesarios (tree-shaking), carga diferida y colores desde los tokens; los indicadores simples usan SVG propio |

Importación mínima de Tailwind sin `preflight` (en un archivo CSS, no SCSS):

```css
@layer theme, base, components, utilities;
@import 'tailwindcss/theme.css' layer(theme);
@import 'tailwindcss/utilities.css' layer(utilities);
```

**6.2 Tokens y temas claro y oscuro**

Los tokens viven en `apps/app/src/theme/tokens.css` como variables CSS con prefijo `--nu-` y se asignan a las variables de Ionic (`--ion-background-color`, `--ion-text-color`, `--ion-color-primary` con sus variantes `-rgb`, `-contrast`, `-shade` y `-tint`, `--ion-item-background`, `--ion-toolbar-background`, `--ion-font-family` y las de `success`, `warning` y `danger`). Valores iniciales:

| Token | Claro | Oscuro | Uso |
| --- | --- | --- | --- |
| `--nu-bg` | #F6F5F2 | #141615 | Fondo de página |
| `--nu-surface` | #FFFFFF | #1C1F1D | Listas, tarjetas y modales |
| `--nu-surface-2` | #EFEDE8 | #252926 | Cabeceras de tabla y fondos suaves |
| `--nu-border` | #DAD6CE | #343935 | Bordes de 1 px y separadores |
| `--nu-text` | #1C1B19 | #ECEAE4 | Texto principal |
| `--nu-text-muted` | #5B5851 | #A9A59C | Texto secundario |
| `--nu-primary` | #1B4965 | #7FB4D4 | Acción principal, enlaces y foco |
| `--nu-on-primary` | #FFFFFF | #0B1F2C | Texto sobre el color primario |
| `--nu-primary-soft` | #E3ECF2 | #1E2F3A | Selección y avisos informativos |
| `--nu-accent` | #B45309 | #E3A15B | Resaltes y acciones destacadas; admite acentos complementarios con tokens propios |
| `--nu-success` | #1E7B4A | #5CC98F | Cobrado y correcto |
| `--nu-warning` | #9A6700 | #E3B341 | Por vencer y atención |
| `--nu-danger` | #B42318 | #F07A70 | Vencido, error y acciones destructivas |

Son valores iniciales, no una paleta inmutable. Se permite ajustarlos y añadir colores complementarios, incluidos fondos pastel, naranja, verde, azul, rosa o morado, para diferenciar módulos, indicadores y categorías como en las referencias. Definirlos mediante tokens con variantes para claro y oscuro; conservar el significado de éxito, advertencia y error y una acción principal reconocible. Los pares utilizados deben pasar contraste AA (4.5 a 1 para texto normal; 3 a 1 para texto grande y componentes que lo requieren). Nunca comunicar información solo con color. Una prueba unitaria calcula los contrastes de los pares semánticos en ambos temas.

**Mecánica del tema:** importa la paleta oscura de Ionic basada en clase (`@ionic/angular/css/palettes/dark.class.css`) y alterna la clase `ion-palette-dark` en `<html>`. La preferencia tiene tres valores (Sistema, Claro y Oscuro; por omisión Sistema), se guarda en el dispositivo y se aplica antes del primer pintado con un script en línea en `index.html` para evitar el parpadeo. Actualiza también `color-scheme` y `<meta name="theme-color">`. Los PDF siempre se generan en claro.

**6.3 Tipografía, espaciado y forma**

- Base de 16 px; escala de 12, 14, 16, 18, 20, 24 y 30 px; interlineado de 1.45 en texto y 1.25 en títulos; pesos 400, 500 y 600, con máximo dos pesos por pantalla.
- Cifras tabulares (`font-variant-numeric: tabular-nums`) en importes, cantidades y folios, y los importes alineados a la derecha.
- Espaciado en múltiplos de 4 px (4, 8, 12, 16, 24, 32 y 48).
- Radios mediante tokens: controles de 8 a 12 px y tarjetas, paneles y modales de 12 a 24 px según su tamaño. Se permiten píldoras en filtros, selectores y etiquetas cuando ayuden a reconocer su función; mantener consistencia por tipo de componente y áreas táctiles suficientes.
- Elevación con bordes y sombras sutiles: se permiten en paneles, tarjetas y capas flotantes para separar niveles. Evitar sombras fuertes, acumuladas o que sustituyan límites y foco legibles.
- Zonas táctiles de al menos 44 px y campos de 48 px de alto. En Ajustes, tamaño de texto Normal o Grande (15 % más).
- `<html lang="es-MX">`.

**6.4 Patrones de pantalla**

- **Navegación:** en celular, barra inferior con 5 destinos como máximo. Desde 768 px, lateral compacto de solo iconos, con nombre accesible y etiqueta al pasar el mouse o enfocar con teclado; desde 1200 px, lateral completo con iconos y texto. Las etiquetas flotantes deben poder cerrarse con Escape, permanecer al apuntarlas y no mover el foco. Tablas cuando haya espacio, sin duplicar contenido accesible con las listas.
- **Listas:** fila con avatar de iniciales (círculo en `--nu-primary-soft`), título (16 px, peso 600), línea secundaria (14 px, `--nu-text-muted`) y a la derecha el importe tabular o el estado; separadores de 1 px; sin tarjetas dentro de tarjetas.
- **Formularios:** etiqueta siempre visible arriba del campo (`labelPlacement` en `stacked` y `fill` en `outline`), ayuda y error debajo, teclado correcto (`inputmode` y `autocomplete`), validación al salir del campo y un solo botón primario por pantalla.
- **Tablas (escritorio):** `<table>` semántica, cabecera fija, filas de 44 px, columnas numéricas a la derecha, orden por columna y sin cebra.
- **Estados de documento:** etiqueta con texto y color, nunca solo color (borrador, enviada, aceptada, emitida, pagada, vencida y cancelada).
- **Botones:** primario (relleno), secundario (contorno) y terciario (solo texto). La acción destructiva es secundaria en `--nu-danger` y siempre pide confirmación con un verbo específico (“Cancelar nota de venta”, nunca “Aceptar”).
- **Carga, vacío y error:** esqueletos (*skeletons*) en lugar de spinners en las listas; estado vacío con una frase y una acción (como mucho un icono outline de 32 px); los errores dicen qué pasó y qué hacer.
- **Sin conexión:** franja delgada fija con “Sin conexión. Tus cambios se enviarán cuando haya internet.” y el contador de pendientes; las filas pendientes llevan la etiqueta “Pendiente de enviar”.
- **Texto de la interfaz:** directo y en verbos (“Guardar”, “Cobrar”, “Enviar por WhatsApp”); sin exclamaciones, sin “Hola de nuevo”, sin elogios ni relleno; dice qué va a pasar (“Se enviará cuando haya internet”).
- **Formato es-MX:** importes como `$1,234.50` (`Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' })`), negativos con signo y en `--nu-danger`; fechas como `14 oct 2026` y relativas para lo reciente (“hoy”, “ayer”); zona horaria de la empresa.
- **Movimiento:** transiciones de 150 a 200 ms con `ease-out`, sin rebotes y respetando `prefers-reduced-motion`.
- **Imágenes y elementos visuales:** fotos de producto opcionales, comprimidas y con carga perezosa. Se permiten ilustraciones, motivos geométricos discretos, fondos de color, iconos de apoyo, indicadores, gráficas, calendario y agenda inspirados en las referencias cuando ayuden a orientar o entender información. Usar SVG o CSS cuando corresponda y marcar la decoración con `aria-hidden`; evitar recursos pesados, fotos de stock sin propósito y decoración que compita con los datos.
- **Marca:** monograma tipográfico “N” en SVG, color `--nu-primary`, para el icono de la PWA, el favicon y la pantalla de inicio de sesión. Sin gradientes.

**6.5 Límites para conservar claridad y accesibilidad**

- Gradientes (en fondos, botones o texto), vidrio esmerilado (*glassmorphism*), resplandores y sombras de color.
- No hay colores prohibidos por su tono: la paleta debe ser coherente, contrastada y conservar el significado de los estados. Evitar destellos o chispas como decoración de “IA”.
- Sin banners de marketing dentro de la app ni formas abstractas o 3D que distraigan o dificulten la lectura. Los motivos discretos de apoyo descritos en 6.4 sí están permitidos.
- Emojis en cualquier lugar; saludos con exclamaciones, textos de relleno, *lorem ipsum* o testimonios falsos.
- Evitar aplicar píldoras a todos los controles o usar tarjetas idénticas sin jerarquía. Se permiten radios de 16 a 24 px y grupos de indicadores de distintos colores como en las referencias, con composición adaptada al contenido.
- Evitar tarjetas anidadas y sombras repetidas sin función. Se permiten varios acentos por pantalla con roles definidos; conservar una acción principal clara y máximo dos pesos tipográficos por pantalla.
- Gráficas sin propósito y métricas sin definición.
- Espaciados fuera de la rejilla de 4 px y contenido centrado donde lo correcto es una lista o una tabla alineada a la izquierda.

**6.6 Revisión visual obligatoria**

La ruta `/dev/estilos` (solo en desarrollo) muestra tokens, tipografía, botones, formularios, listas, tabla, estados, avisos y modales en ambos temas. En cada tarea de interfaz, genera con Playwright capturas a 375x812, 768x1024 y 1280x800, en claro y en oscuro, en `docs/capturas/<tarea>/`, y revísalas contra 6.5 y las referencias antes de cerrar la tarea. Corrige falta de jerarquía, ruido visual, desbordamientos, pérdida de contraste o controles difíciles de reconocer. Los colores y radios nuevos no deben reducir legibilidad ni accesibilidad.

**6.7 Accesibilidad**

WCAG 2.2 nivel AA: contraste suficiente; foco visible (anillo de 2 px en `--nu-primary` con separación); etiqueta en todos los campos; `aria-label` en los botones que solo tienen icono; avisos con `aria-live`; navegación completa con teclado en escritorio; nada que dependa solo del color; y `axe-core` sin violaciones graves en las pantallas principales en ambos temas (tarea T9.3).

### 7. Multiempresa, seguridad y permisos

**7.1 Aislamiento de datos entre empresas (RLS)**

- Toda tabla de negocio tiene `empresa_id uuid NOT NULL` y sus índices empiezan por esa columna. Las tablas con `empresa_id` nulo (`rol`, `impuesto`, `aviso_privacidad_version`, `incidente_seguridad`) usan una política que permite leer las filas del sistema y escribir solo las propias.
- Dos roles de base de datos: `nucleo_migrator` (dueño de las tablas; solo corre migraciones) y `nucleo_app` (lo usa la API; `NOSUPERUSER` y `NOBYPASSRLS`; sobre `bitacora_auditoria` solo `INSERT` y `SELECT`). Prisma conecta como `nucleo_app`. **Nunca uses `postgres` desde la API.**
- Política (con una función de migración reutilizable `habilitar_rls(tabla)`):

```sql
ALTER TABLE cliente ENABLE ROW LEVEL SECURITY;
ALTER TABLE cliente FORCE ROW LEVEL SECURITY;
CREATE POLICY aislamiento ON cliente
  USING (empresa_id = NULLIF(current_setting('app.empresa_id', true), '')::uuid)
  WITH CHECK (empresa_id = NULLIF(current_setting('app.empresa_id', true), '')::uuid);
```

- Cada petición autenticada corre dentro de **una** transacción que empieza con `SELECT set_config('app.empresa_id', $1, true)`. La empresa sale **siempre** de la sesión (el token), nunca del cuerpo, de la ruta ni de una cabecera. `nestjs-cls` guarda el cliente transaccional de la petición.
- Los trabajos del worker fijan la empresa de la misma forma, uno por empresa. Los que recorren todas las empresas (recordatorios y verificaciones nocturnas) usan una conexión de sistema con un rol limitado y auditado.
- Llaves foráneas compuestas `(empresa_id, id)` en las relaciones entre tablas de negocio, para que un documento no pueda apuntar a un registro de otra empresa.
- `usuario` es una tabla global (una persona puede pertenecer a varias empresas); lo que aísla es `membresia`.

**7.2 Autenticación y sesiones**

- **Registro:** correo y contraseña (mínimo 10 caracteres, rechazo de contraseñas muy comunes), verificación del correo, límite de intentos y bloqueo temporal.
- **Access token (JWT)** de 15 minutos con `sub` (usuario), `emp` (empresa), `mem` (membresía) y `rol`; el cliente lo guarda solo en memoria.
- **Refresh token** aleatorio de 256 bits, guardado como hash SHA-256 en `sesion`, de 30 días y rotatorio: cada uso entrega uno nuevo y, si alguien reutiliza uno viejo, se revoca toda la familia (`familia_id`).
- **PWA:** el refresh viaja en una cookie `HttpOnly`, `SameSite=Lax`, con ruta `/api/v1/auth` y `Secure` en producción. **App nativa** (cabecera `X-Client: native`): el refresh va en el cuerpo y la app lo guarda en el almacén seguro del sistema.
- **Desarrollo:** la app llama a `/api/v1/...` en el mismo origen mediante el proxy de Angular (`proxy.conf.json`), igual que en producción con Caddy. CORS solo para los orígenes de Capacitor (`https://localhost` y `capacitor://localhost`).
- **Cerrar sesión** revoca la sesión; “cerrar en todos los dispositivos” las revoca todas; al revocar, la app borra su base local. **Recuperar contraseña:** enlace de un solo uso que caduca en 30 a 60 minutos y cierra las demás sesiones.
- **Verificación en dos pasos (TOTP):** fase 2. Deja creada la tabla `mfa_metodo` sin usarla; los códigos de 6 dígitos son siempre texto.
- **No cifres en el cliente** antes de enviar por HTTPS (nada de AES ni RSA en JavaScript): TLS ya lo hace. El cifrado de campo (AES-256-GCM, llave `ENCRYPTION_KEY` fuera de la base) es solo para secretos como `mfa_metodo.secreto_cifrado`.

**7.3 Permisos (RBAC)**

Cuatro roles fijos del sistema, permisos con formato `modulo.accion` y un alcance (todos o propios). La API revisa el permiso en cada endpoint con el decorador `@Permisos('...')`; la app oculta botones con los permisos de `GET /me`, pero **quien manda es el servidor**.

| Permiso | Dueño | Vendedor | Caja o almacén | Contador |
| --- | --- | --- | --- | --- |
| `clientes.ver` | Todos | Propios o todos (configurable) | Nombre, teléfono y saldo | Todos |
| `clientes.editar` | Sí | Sí | No | No |
| `importar.ejecutar` | Sí | No | No | No |
| `datos.exportar` | Sí | No | No | Sí |
| `crm.oportunidades`, `crm.tareas` | Sí | Propias | No | No |
| `ventas.cotizar` (cotizaciones y pedidos) | Sí | Sí | No | Solo ver |
| `ventas.emitir` (notas de venta) | Sí | Sí | Sí | Solo ver |
| `cobranza.cobrar` (pagos) | Sí | Configurable | Sí | Solo ver |
| `ventas.cancelar`, `cobranza.cancelar` | Sí | No | No | No |
| `costos.ver` | Sí | No | No | Sí |
| `inventario.ver` | Sí | Sí | Sí | Sí |
| `inventario.mover` (entradas, salidas y ajustes) | Sí | No | Sí | No |
| `panel.ver` | Completo | Solo lo suyo | No | Completo |
| `usuarios.administrar`, `plan.administrar` | Sí | No | No | No |
| `privacidad.administrar`, `bitacora.ver` | Sí | No | No | Solo bitácora |

El rol Contador solo se puede invitar si el plan incluye la capacidad `contador`.

**7.4 Planes, límites y módulos activables**

- La API calcula los derechos vigentes (*entitlements*) de cada empresa: capacidades del plan más o menos los ajustes de `suscripcion_ajuste`; límites de `plan_limite`, igual. `GET /empresa/suscripcion` los devuelve con el uso actual.
- **Interfaz:** oculta o bloquea con un aviso amable (“Disponible en el plan Negocio”) y solo descarga los módulos activos (carga diferida).
- **API:** `@RequiereCapacidad('inventario')` responde 403 `CAPACIDAD_NO_DISPONIBLE`. Al crear algo (cliente, producto, usuario o archivo) se cuenta dentro de la transacción y se compara con el límite; si se pasa, 403 `LIMITE_DEL_PLAN` con `limite`, `usado` y `maximo`.
- **Sincronización:** una operación creada sin conexión que rebase un límite se rechaza con el mismo código y la app la muestra en “Pendientes por revisar”.
- **Estados de la suscripción:** prueba, activa, en gracia (venció el pago pero sigue funcionando unos días), vencida (solo lectura y exportación) y cancelada (solo exportar 30 a 90 días y luego eliminar). **Bajar de plan nunca borra datos:** solo impide crear más.
- El cambio de plan lo hace un administrador de Núcleo con endpoints `/admin/*` protegidos por un rol de sistema; no hay pasarela de pago en el MVP.

**7.5 Endurecimiento**

- `helmet` con CSP estricta (solo scripts propios), HSTS en producción, `X-Content-Type-Options` y `Referrer-Policy`; límite de peticiones por IP y por usuario, más estricto en `/auth`.
- Toda entrada se valida con los esquemas Zod del paquete compartido; consultas parametrizadas; archivos subidos con límite de tamaño, tipo real verificado con `file-type`, nombre regenerado y nunca ejecutables.
- Los registros (*logs*) no incluyen datos personales, contraseñas ni tokens. La IP se guarda truncada.

### 8. Reglas de negocio

- **Dinero:** importes `NUMERIC(14,2)`, cantidades `NUMERIC(14,3)` y tasas `NUMERIC(6,4)`. En código se usa `decimal.js`, nunca `number` con decimales.
- **Cálculo por partida** (en `packages/shared`, usado por la app y por la API; el servidor siempre recalcula y manda):
  - `monto = redondear(cantidad x precio_unitario x (1 - descuento_pct / 100), 2)`, con redondeo half-up.
  - Si el precio incluye IVA: `total_partida = monto`; `importe = redondear(total_partida / (1 + tasa), 2)`; `impuesto_monto = total_partida - importe`.
  - Si no lo incluye: `importe = monto`; `impuesto_monto = redondear(importe x tasa, 2)`; `total_partida = importe + impuesto_monto`.
  - Documento: `subtotal = suma de importe`; `impuestos_total = suma de impuesto_monto`; `total = suma de total_partida`; `descuento_total = suma de redondear(cantidad x precio_unitario x descuento_pct / 100, 2)` (informativo).
  - Tasas: IVA 16 %, 8 % (franja fronteriza), 0 % y exento. Pruebas obligatorias con casos de centavos.
- **Copias históricas (*snapshots*):** descripción, unidad, precio, tasa de impuesto y, en la nota de venta, el costo se copian a cada partida; un documento viejo no cambia si cambia el producto.
- **Folios:** `serie_folio` por empresa y tipo, con formato `COT-000042`, `PED-`, `NV-` y `REC-`. Se asignan en el servidor dentro de la transacción (`UPDATE ... RETURNING`). Lo creado sin conexión lleva `folio_local` (“Borrador local”) y el folio oficial lo reemplaza al sincronizar.
- **Estados:** cotización: borrador, enviada, aceptada, rechazada o vencida, convertida. Pedido: borrador, confirmado, parcial, surtido; cancelado antes de surtirse. Nota de venta: borrador, emitida, cancelada (el cobro va aparte: pendiente, parcial, pagada o vencida). Pago: aplicado, cancelado. Un documento enviado o emitido ya no se edita; solo cambia de estado.
- **Conversiones:** cotización a pedido o a nota de venta, y pedido a nota de venta, copiando las partidas (con el vínculo `cotizacion_partida_id`) sin pedir captura.
- **Saldos:** saldo de una nota = total menos la suma de las aplicaciones de pagos en estado `aplicado`. Saldo del cliente = suma de los saldos de sus notas emitidas menos los pagos sin aplicar (saldo a favor). `total_pagado`, `saldo`, `estatus_cobro` y `cliente.saldo_cache` se recalculan en la misma transacción que el pago, y un trabajo nocturno verifica y registra diferencias. Un pago puede cubrir varias notas y una nota puede recibir varios abonos.
- **Vencimiento:** `fecha_vencimiento = fecha_emision + cliente.dias_credito` (contado: la misma fecha); la nota queda `vencida` cuando pasa la fecha con saldo mayor que cero.
- **Cancelaciones:** una nota con pagos aplicados no se cancela directamente; primero se cancelan o desaplican los pagos (quedan como saldo a favor). Cancelar una nota genera movimientos de inventario contrarios.
- **Inventario:** `movimiento_inventario` es un libro mayor de solo agregado (cantidad con signo; las correcciones son movimientos contrarios con `revierte_a`) y `existencia` es la suma, actualizada en la misma transacción. Al **emitir** una nota de venta se generan las salidas de cada partida con producto que controla inventario (clave de idempotencia `nv:<partida_id>`). Un pedido no mueve inventario. Las existencias negativas se permiten si `empresa.permite_stock_negativo` es verdadero, con alerta; también hay alerta cuando la existencia queda bajo `stock_minimo`.
- **Recordatorios de cobro:** un trabajo diario, a la `hora_aviso` de cada empresa (en su zona horaria), crea filas de `recordatorio_cobro` para cada nota con saldo según `config_cobranza.dias_recordatorio` (desplazamientos respecto al vencimiento, por ejemplo -3, 0, 3, 7 y 15). Omite clientes con `acepta_contacto` en falso, crea una `notificacion` para quien debe cobrar y un `mensaje_sugerido` a partir de la plantilla. El envío por WhatsApp lo confirma la persona al tocar el enlace.
- **Cotizaciones vencidas:** un trabajo diario pasa a `vencida` las enviadas cuya `vigencia_hasta` ya pasó.
- **Panel (5 indicadores):** ventas del mes contra el mes anterior, cobranza pendiente y vencida, cotizaciones abiertas y porcentaje de cierre, productos bajo el mínimo y tareas de hoy; una sola respuesta con caché de 1 a 5 minutos por empresa.

### 10. API

**Convenciones:** base `/api/v1`; JSON; REST. Dominio en español (`/clientes`, `/notas-venta`) y técnico en inglés (`/auth`, `/sync`, `/health`). Paginación por cursor (`?limit=50&cursor=...`) y filtros por consulta (`?q=`, `?estado=`). Los DTO se definen con los esquemas Zod de `packages/shared` (`nestjs-zod`). OpenAPI en `/api/docs` solo en desarrollo. Las ediciones con `PATCH` envían la `version` conocida y, si no coincide, responden 409 `VERSION_CONFLICT`. Las operaciones con dinero (`POST /pagos`, `POST /notas-venta/{id}/emitir`) exigen la cabecera `Idempotency-Key`. Cada petición lleva `X-App-Version` y la API responde 426 `ACTUALIZAR_APP` si es demasiado vieja. Los errores usan *Problem Details* (RFC 9457) con `code` estable y `detail` en español para mostrar al usuario. Códigos: `VALIDACION`, `NO_AUTENTICADO`, `SIN_PERMISO`, `NO_ENCONTRADO`, `CAPACIDAD_NO_DISPONIBLE`, `LIMITE_DEL_PLAN`, `VERSION_CONFLICT`, `ESTADO_INVALIDO`, `ACTUALIZAR_APP` y `LIMITE_DE_PETICIONES`.

**Endpoints principales**

- **Cuenta y acceso:** `POST /auth/registro` (crea usuario y empresa con plan Gratis y registra términos y aviso), `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout`, `POST /auth/logout-todos`, `POST /auth/verificar-correo`, `POST /auth/olvide-password`, `POST /auth/restablecer-password`, `POST /auth/cambiar-empresa`, `GET /me`, `GET` y `PATCH /empresa`, `GET /empresa/suscripcion`, `GET /usuarios`, `PATCH /usuarios/{id}`, `POST /invitaciones`, `POST /invitaciones/{token}/aceptar`, `POST /dispositivos`, `POST /dispositivos/{id}/push`, `DELETE /dispositivos/{id}`.
- **Sincronización:** `GET /sync/bootstrap`, `POST /sync/push`, `GET /sync/pull?cursor=`.
- **CRM:** `GET` y `POST /clientes`, `GET`, `PATCH` y `DELETE /clientes/{id}`, `GET /clientes/{id}/linea-de-tiempo`, `GET` y `POST` de `/clientes/{id}/contactos`, `/direcciones` y `/notas`, `GET /clientes/{id}/estado-de-cuenta` (también PDF), `GET` y `POST /etiquetas`, `GET` y `PATCH /pipeline/etapas`, `GET` y `POST /oportunidades`, `PATCH /oportunidades/{id}`, `POST /oportunidades/{id}/mover`, `GET` y `POST /tareas`, `PATCH /tareas/{id}`, `POST /tareas/{id}/completar`, `GET` y `POST /plantillas-mensaje`, `POST /plantillas-mensaje/{id}/render`, `POST /importaciones`, `GET /importaciones/{id}`, `POST /importaciones/{id}/aplicar`.
- **Ventas y cobranza:** `GET` y `POST /cotizaciones`, `GET` y `PATCH /cotizaciones/{id}`, `POST /cotizaciones/{id}/enviar`, `/aceptar`, `/rechazar` y `/convertir`, `GET /cotizaciones/{id}/pdf`; `GET` y `POST /pedidos`, `GET` y `PATCH /pedidos/{id}`, `POST /pedidos/{id}/confirmar`, `/surtir`, `/cancelar` y `/convertir-a-nota`; `GET` y `POST /notas-venta`, `GET /notas-venta/{id}`, `POST /notas-venta/{id}/emitir` y `/cancelar`, `GET /notas-venta/{id}/pdf`; `GET` y `POST /pagos`, `GET /pagos/{id}`, `POST /pagos/{id}/cancelar`; `GET /cobranza/resumen`, `GET /cobranza/vencidas`, `GET /recordatorios-cobro`, `POST /recordatorios-cobro/{id}/marcar-enviado`, `GET` y `PUT /cobranza/configuracion`.
- **Inventario:** `GET` y `POST /productos`, `GET`, `PATCH` y `DELETE /productos/{id}`, `POST /productos/{id}/imagen`, `GET` y `POST /categorias`, `GET /unidades`, `GET` y `POST /impuestos`, `GET` y `POST /almacenes`, `GET /inventario/existencias`, `GET /inventario/alertas`, `GET /inventario/movimientos` (kardex con `?producto=`), `POST /inventario/movimientos`.
- **Panel:** `GET /panel/resumen`.
- **Privacidad y datos:** `GET /privacidad/aviso` (público por empresa), `POST /privacidad/consentimientos`, `GET` y `POST /privacidad/solicitudes-arco`, `PATCH /privacidad/solicitudes-arco/{id}`, `POST /clientes/{id}/exportar-datos`, `POST /clientes/{id}/bloquear`, `POST /clientes/{id}/anonimizar`, `POST /exportaciones`, `GET /exportaciones/{id}`, `GET /bitacora`.
- **Administración de Núcleo** (rol de sistema, fuera del acceso normal): `GET /admin/empresas`, `PATCH /admin/suscripciones/{id}`, `GET /admin/uso`. **Salud:** `GET /health` sin autenticación.

### 11. PWA, modo sin conexión y sincronización

- **Principio:** la pantalla **solo lee de la base local** (Dexie, con consultas reactivas). Toda escritura va primero a la base local y a la cola de operaciones (*outbox*) y se ve al instante con la marca “pendiente”. El servidor es la autoridad: asigna folios, valida permisos, plan y límites, y calcula saldos.
- **Qué se escribe sin conexión:** clientes, contactos, direcciones, etiquetas, notas, tareas, oportunidades, cotizaciones y pedidos (como borrador), notas de venta y pagos. **Solo lectura sin conexión:** productos, categorías, unidades, impuestos, existencias y plan. Requieren conexión: inventario (movimientos), usuarios, roles, plan y ARCO.
- **Operación de la cola:** `{ op_id (UUID v7), tipo (por ejemplo cliente.crear, nota_venta.emitir), entidad, entidad_id, base_version, datos, creada_en, intentos, estado }`.
- **`POST /sync/push`:** recibe hasta 50 operaciones en orden y responde un resultado por operación (`ok` con los datos finales, como el folio y la versión; `duplicada`; `conflicto`; `rechazada` con `code`). Es idempotente por `(empresa_id, op_id)` mediante `operacion_sync`: si llega dos veces, devuelve el mismo resultado sin duplicar.
- **`GET /sync/pull?cursor=`:** devuelve páginas de cambios `{ entidad, accion (upsert o delete), id, version, datos }` y un `siguiente_cursor`. El cursor se basa en `actualizado_en` con una ventana de traslape de 2 minutos, y la app aplica los cambios de forma idempotente. Los borrados llegan como borrado lógico (`eliminado_en`).
- **`GET /sync/bootstrap`:** primera descarga: catálogo, clientes (hasta el límite del plan), documentos abiertos y de los últimos 90 días, y notas de venta con saldo; no toda la historia.
- **Cuándo sincroniza:** al abrir la app, al volver a primer plano, cuando regresa internet (evento `online`), unos segundos después de cada cambio (agrupando) y con el botón “Sincronizar ahora”. No depende de sincronización en segundo plano (no existe en iPhone). Reintentos con espera creciente (2, 5, 15 y 60 segundos); tras varios fallos la operación pasa a “Pendientes por revisar”.
- **Conflictos:** clientes, contactos, direcciones, etiquetas y oportunidades: gana la última edición por campo y, si dos personas cambian el mismo campo, gana el servidor y la app avisa. Notas, tareas y actividad solo se agregan. Cotizaciones y pedidos los edita su autor y, una vez enviados, no cambian. Pagos y movimientos son de solo agregado, sin conflicto. Un borrado gana sobre una edición.
- **Sesión revocada:** al detectarlo, la app borra su base local. Al cerrar sesión con pendientes, advierte antes.
- **Datos mínimos en el dispositivo:** privacidad y espacio; se pide almacenamiento persistente (`navigator.storage.persist()`).
- **PWA:** manifest con `display: standalone`, `start_url` `/?source=pwa`, `lang` `es-MX`, iconos de 192 y 512 px más uno *maskable* generados del monograma; `apple-touch-icon` de 180 px y `viewport-fit=cover`. `@angular/service-worker` **solo precachea la estructura de la app y los recursos estáticos**; los datos de la API los maneja la app con Dexie, no el service worker. El service worker no se registra en las apps nativas.
- **Instalación y actualización:** en Android se captura `beforeinstallprompt` y se muestra un botón “Instalar Núcleo”; en iPhone, una tarjeta de ayuda de 3 pasos cuando la app no está instalada (las notificaciones push en iPhone solo funcionan con la PWA instalada); aviso “Hay una versión nueva” con botón para recargar.
- **Ahorro de datos:** carga diferida por módulo (solo se descargan los módulos que el plan activa); meta de JavaScript inicial de unos 350 KB comprimidos con presupuesto en `angular.json` (es una meta a medir); compresión en el servidor; sin *polling*; imágenes comprimidas en el dispositivo antes de subirlas (máximo 1024 px y unos 150 KB) con miniaturas de 200 px; `ETag` y respuestas 304 en catálogos; contador de datos usados en el mes; ajuste “Modo ahorro de datos” (archivos e imágenes solo con Wi-Fi).

### 12. Privacidad (LFPDPPP)

**Contexto (verifica los datos vigentes; no des asesoría legal):** la nueva Ley Federal de Protección de Datos Personales en Posesión de los Particulares está vigente desde marzo de 2025 y la autoridad es la Secretaría Anticorrupción y Buen Gobierno (ya no el INAI). Pide aviso de privacidad (integral y simplificado), ejercicio de los derechos ARCO (el texto consultado da 20 días para responder, ampliables una vez; mantén el plazo en una constante `PLAZO_ARCO_DIAS`) y una persona o departamento de datos personales. Núcleo es **encargado** del tratamiento de los datos de clientes que cada negocio guarda (el negocio es el responsable) y **responsable** de los datos de sus propios usuarios. **Todo texto legal que escribas va marcado como `BORRADOR: requiere revisión de un abogado`.** Nunca afirmes que algo “cumple” la ley.

**Qué implementar:**

1. **Aviso de privacidad de Núcleo** (integral y simplificado) como plantilla versionada en `aviso_privacidad_version` (con `empresa_id` nulo) y aceptación en el registro, guardada en `consentimiento` y en `empresa.terminos_*`. Sin menciones al INAI.
2. **Términos de servicio y contrato de encargo** (texto borrador) que acepta la empresa al registrarse, con versión y fecha.
3. **Para cada negocio:** generador de aviso de privacidad simplificado (nombre, domicilio, finalidades y correo para ARCO) con página pública (`GET /privacidad/aviso`) y texto copiable para WhatsApp o para las cotizaciones; registro por cliente de `aviso_entregado_en` y de consentimientos por finalidad.
4. **ARCO:** bandeja de solicitudes con fecha límite y estado; acciones: exportar los datos de un cliente (acceso; JSON y PDF legible), editar (rectificación), **bloquear** (cancelación: sale de la operación y no genera recordatorios), anonimizar al vencer el plazo de conservación (los documentos con fines fiscales conservan solo los datos mínimos), `acepta_contacto = false` (oposición) y revocar consentimientos.
5. **Bitácora** de accesos y cambios a datos personales (`GET /bitacora`).
6. **Incidentes:** tabla `incidente_seguridad` y procedimiento en `docs/INCIDENTES.md` (detectar, contener, evaluar, avisar a negocios y personas afectadas cuando corresponda, registrar).
7. **Minimización:** no pedir datos sensibles (salud, religión, etc.), advertencia en el campo de notas, solo lo indispensable en el dispositivo y IP truncada.
8. **Documento de seguridad** en `docs/PRIVACIDAD.md`: inventario de datos (las tablas de la sección 9), finalidades, roles legales, retención (respaldos de unos 90 días; los datos eliminados persisten en respaldos hasta que caducan), lista de proveedores que tratan datos (VPS, correo, FCM, almacenamiento de respaldos, Cloudflare) y procedimiento ARCO.
9. **Terminación:** al cancelar, exportación completa de la empresa (`POST /exportaciones` con `empresa_completa`) y eliminación tras 30 a 90 días.

### 13. Estructura del repositorio y convenciones

```
nucleo/
├─ apps/
│  ├─ app/            # Ionic + Angular: PWA y Android (Capacitor)
│  └─ api/            # NestJS: API y worker (src/main.ts y src/worker.ts), prisma/
├─ packages/
│  └─ shared/         # tipos, esquemas Zod, importes, teléfono, folios, plantilla PDF
├─ infra/             # docker-compose.yml, Caddyfile, backup/, README.md
├─ e2e/               # Playwright
├─ scripts/           # check-env, db-setup, db-check, check-no-emoji, vapid, iconos
├─ docs/              # PROGRESO, TAREAS, DECISIONES, MODELO_DATOS, PRIVACIDAD, INCIDENTES, capturas/
├─ .github/           # workflows, pull_request_template.md, dependabot.yml
└─ AGENTS.md, CLAUDE.md, README.md, package.json, pnpm-workspace.yaml,
   tsconfig.base.json, .env.example, .gitignore, .gitattributes, .editorconfig, .npmrc
```

- **API:** un módulo de NestJS por dominio dentro de `apps/api/src/` (`auth`, `empresas`, `planes`, `usuarios`, `clientes`, `oportunidades`, `tareas`, `productos`, `inventario`, `cotizaciones`, `pedidos`, `notas-venta`, `pagos`, `cobranza`, `panel`, `sync`, `privacidad`, `archivos`, `notificaciones`, `importaciones`, `bitacora`) más `common/` (guardias, interceptores, tenant, errores) y `jobs/`.
- **App:** `src/app/core` (sesión, HTTP, tema, sincronización), `data` (Dexie y repositorios), `shared` (componentes con prefijo `nu-`), `features/{crm,ventas,inventario,panel,ajustes,acceso}` con carga diferida.
- **Nombres:** archivos en kebab-case; componentes standalone con sufijo `.page.ts` o `.component.ts`; pruebas junto al código (`*.spec.ts`), E2E en `e2e/`.
- **Scripts raíz** (`package.json`): `dev:api`, `dev:app`, `check:env`, `db:setup`, `db:check`, `db:migrate`, `db:seed`, `db:reset:dev` (solo `nucleo_dev`), `lint`, `typecheck`, `test`, `e2e`, `build`, `check:emoji`, `vapid:generate` y `preview:pwa`.
- **Variables de entorno** (`.env.example`, sin valores reales):

```
NODE_ENV=development
PORT=3000
APP_ORIGIN=http://localhost:8100
DATABASE_ADMIN_URL=        # superusuario postgres; solo para scripts locales
DATABASE_MIGRATION_URL=    # rol nucleo_migrator
DATABASE_URL=              # rol nucleo_app (lo usa la API)
JWT_ACCESS_SECRET=
COOKIE_SECRET=
ENCRYPTION_KEY=            # 32 bytes en base64 (AES-256-GCM)
VAPID_PUBLIC_KEY=
VAPID_PRIVATE_KEY=
VAPID_SUBJECT=             # mailto:contacto@ejemplo.mx
SMTP_URL=
MAIL_FROM=
STORAGE_DIR=./tmp/archivos
FCM_PROJECT_ID=            # opcional
FCM_CLIENT_EMAIL=          # opcional
FCM_PRIVATE_KEY=           # opcional
LOG_LEVEL=info
```

### 14. Calidad, pruebas y definición de terminado

**Pruebas obligatorias** (no persigas un porcentaje de cobertura; cubre estas diez cosas):

| # | Qué probar | Con qué |
| --- | --- | --- |
| 1 | Reglas puras: impuestos, totales, saldos, folios, límites del plan y conversión entre documentos | Vitest en `packages/shared` |
| 2 | **Fuga entre empresas** (cada endpoint con dos empresas) | Integración: supertest y PostgreSQL real (`nucleo_test`) |
| 3 | Permisos por rol (la matriz de 7.3) | Integración |
| 4 | Límites y capacidades del plan | Integración |
| 5 | Sincronización: operación repetida, conflicto de versión y folio asignado | Integración |
| 6 | Pagos: abonos parciales, un pago para varias notas y saldos | Unidad e integración |
| 7 | Flujo completo: registro, cliente, cotización, PDF, nota de venta y pago | Playwright |
| 8 | Sin conexión: apagar la red, crear un cliente, reconectar y verificar la sincronización | Playwright (`setOffline`) |
| 9 | Migraciones sobre una base vacía | CI |
| 10 | Contraste, teclado y accesibilidad en claro y oscuro | Playwright y `axe-core` |

**Metas medibles** (mídelas y regístralas en `docs/DECISIONES.md`): JavaScript inicial de unos 350 KB comprimidos (presupuesto en `angular.json`), listas paginadas de 50 con lista virtual, respuestas típicas de menos de 20 KB, `ETag` en catálogos, Lighthouse móvil con rendimiento de 85 o más y app instalable.

**Definición de terminado (toda tarea):**

- `pnpm lint`, `pnpm typecheck`, las pruebas de lo tocado y `pnpm check:emoji` pasan.
- No hay secretos, datos reales ni emojis; los textos de la interfaz están en español de México.
- Si es interfaz: funciona en claro y oscuro, en móvil y escritorio, y hay capturas en `docs/capturas/<tarea>/`.
- Si toca datos de negocio: tiene RLS, pruebas de fuga y respeta permisos, capacidades y límites.
- Si aplica: funciona sin conexión y está en la sincronización.
- La API está documentada en OpenAPI y el `README` o `docs/` reflejan el cambio.
- `docs/PROGRESO.md` actualizado y commit hecho con `[Tn.n]`.


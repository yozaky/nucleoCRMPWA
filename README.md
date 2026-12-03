# Núcleo

Sistema integral de CRM, ventas, cobranza e inventario para micro y pequeñas empresas en México.

Núcleo resuelve la dispersión operativa de negocios de 3 a 50 personas que administran su operación diaria entre chats de WhatsApp, libretas de papel y hojas de cálculo. Proporciona una plataforma única multiempresa donde clientes y productos alimentan de forma directa el ciclo comercial: las cotizaciones se convierten en pedidos y notas de venta sin recapturar información; cada venta rebaja automáticamente las existencias de almacén; y cada pago registrado liquida saldos en tiempo real.

Diseñado con arquitectura _offline-first_ para trabajar en condiciones de conectividad intermitente o planes de datos móviles limitados: permite consultar catálogos, generar borradores, registrar abonos y emitir comprobantes en PDF sin conexión a internet, reconciliando los datos de forma atómica y resolviendo conflictos por campo al recuperar la red.

Se entrega como Progressive Web App (PWA) instalable en escritorio y dispositivos móviles, y como aplicación Android mediante Capacitor.

---

## Interfaz y experiencia visual

La interfaz está construida con componentes Ionic en modo estandarizado (`md`), estilo visual **One UI 9**, tipografía autoalojada Public Sans, cifras tabulares en importes y soporte nativo para temas **Claro**, **Oscuro** y **AMOLED** con contraste validado bajo la norma WCAG 2.2 AA. Desde `/ajustes/tema` el usuario puede alternar el fondo de los módulos (**Punteado** o **Glass**), ajustar matiz, radio de esquinas, escala de texto y blur con vista previa en vivo para móvil y escritorio.

### Inicio y panel de control

Combina la jornada diaria y la analítica mensual en un mismo módulo (**Mi jornada | Resumen del mes**, recordando la vista preferida):

- **Mi día en 10 segundos y Corte del día:** métricas en vivo desde IndexedDB de **Vendido hoy** (con barra de comparación contra ayer) y **Cobrado hoy**, más un modal imprimible de **Corte del día** con desglose por método de pago listo para copiar a WhatsApp.
- **Buscador rápido (`/`), Venta rápida (`Alt+V`) y atajos:** localización instantánea de clientes, productos, notas y cotizaciones sin salir de Inicio, más captura rápida de mostrador en segundos.
- **Tareas de hoy y Productos más vendidos:** reloj y contador regresivo en vivo de pendientes en la columna lateral, **Productos más vendidos (Top 5)**, gráfica interactiva de ventas del mes (curva suavizada o barras con tooltip por día) y calendario mensual.

| Modo claro (Escritorio 1280x800)                                          | Modo oscuro (Escritorio 1280x800)                                           |
| ------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| ![Panel de negocio en modo claro](docs/capturas/T8.1m/claro-1280x800.png) | ![Panel de negocio en modo oscuro](docs/capturas/T8.1m/oscuro-1280x800.png) |

| Vista móvil (Celular 375x812)                                         | Desglose diario (Escritorio 1280x800)                                    |
| --------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| ![Inicio en dispositivo móvil](docs/capturas/T8.1a/claro-375x812.png) | ![Desglose diario en escritorio](docs/capturas/T8.1n/claro-1280x800.png) |

---

### CRM y gestión de clientes

Directorio unificado de prospectos y clientes con historial de actividades, múltiples direcciones y contactos, asignación por vendedor y tablero Kanban para el seguimiento de oportunidades comerciales. Incluye formulario de captura en dos pestañas, alertas de **Clientes por reactivar**, lista de **Clientes frecuentes (Top 5)**, botón directo de **Venta rápida** en la ficha del cliente, chips rápidos de WhatsApp y exportación CSV compatible con Excel.

| Directorio de clientes                                               | Ficha y saldo del cliente                                             |
| -------------------------------------------------------------------- | --------------------------------------------------------------------- |
| ![Catálogo de clientes](docs/capturas/T4.4a/clientes-1280-light.png) | ![Ficha técnica del cliente](docs/capturas/T4.4/ficha-1280-light.png) |

| Seguimiento de oportunidades (CRM)                              | Directorio en móvil                                                          |
| --------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| ![Tablero de oportunidades](docs/capturas/T5.3g/1280-light.png) | ![Clientes en dispositivo móvil](docs/capturas/T4.4a/clientes-375-light.png) |

---

### Ciclo de ventas, catálogo y precios

Flujo continuo sin recaptura de partidas (cotización a pedido o nota de venta directa). Generación y descarga de documentos en PDF con motor vectorial local, comprobantes visuales en PNG para WhatsApp, copia de resumen en texto estructurado, **Calculadora rápida de margen e IVA (16 %, 8 %, Exento)** en el catálogo de productos y exportación CSV de notas y productos.

| Captura de pedido comercial                                      | Visor de cotización en PDF                                      |
| ---------------------------------------------------------------- | --------------------------------------------------------------- |
| ![Captura de pedido](docs/capturas/T6.3g/captura-1280-light.png) | ![Visor PDF integrado](docs/capturas/T6.2c6/pdf-1280-light.png) |

---

### Cobranza y control de saldos

Monitoreo de cartera vencida, semáforo de **antigüedad de saldos** (`Al corriente`, `Con vencido`, `Saldo a favor` y tramos de 1 a 15, 16 a 30 y más de 30 días de atraso), registro de abonos con clave de idempotencia, distribución a notas pendientes, generación de recibos oficiales y estados de cuenta, y exportación CSV de cartera.

| Tablero de cobranza y cartera                                | Historial de pagos y recibos                                   |
| ------------------------------------------------------------ | -------------------------------------------------------------- |
| ![Cobranza y saldos](docs/capturas/T7.1j/claro-1280x800.png) | ![Historial de pagos](docs/capturas/T7.1q5/claro-1280x800.png) |

---

### Inventario, existencias y resurtido

Control multialmacén, existencias en tiempo real, alertas de stock mínimo, **Lista de resurtido rápido** con ajuste de cantidades para copiar al WhatsApp del proveedor o exportar a CSV, registro de mermas, conteos físicos y kardex detallado de movimientos.

| Existencias y alertas de almacén                                   | Kardex detallado de movimientos                                 |
| ------------------------------------------------------------------ | --------------------------------------------------------------- |
| ![Existencias por almacén](docs/capturas/T7.5b/claro-1280x800.png) | ![Kardex de inventario](docs/capturas/T7.5c/claro-1280x800.png) |

---

### Autenticación y administración de la empresa

Acceso mediante correo electrónico y contraseña o autenticación rápida con Google Identity Services (OAuth2). Control de roles, miembros del equipo y límites de plan. La configuración, el flujo y las pruebas de esta alternativa están en [la guía de inicio de sesión con Google](docs/AUTENTICACION_GOOGLE.md).

| Inicio de sesión con correo y Google                                   | Configuración de plan y capacidades                                         |
| ---------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| ![Pantalla de acceso](docs/capturas/T8.6d/login-google-1280-light.png) | ![Gestión de suscripción y límites](docs/capturas/T8.5a/claro-1280x800.png) |

---

## Arquitectura y tecnologías

El proyecto está organizado como un monorepo administrado mediante `pnpm workspaces`:

| Capa / Módulo          | Directorio        | Tecnologías principales                                                                                                                                          | Propósito                                                                                                                                         |
| ---------------------- | ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| App (PWA y Android)    | `apps/app`        | Angular 21 (Signals, Standalone), Ionic Framework 9 (modo `md`), Tailwind CSS (utilitario sin preflight), Dexie (IndexedDB), Angular Service Worker, Capacitor 8 | Aplicación web instalable y base para compilación Android nativa, con consultas y capturas sin conexión.                                          |
| API Backend            | `apps/api`        | NestJS, Prisma 7 (`@prisma/adapter-pg`), Zod (`nestjs-zod`), NestJS CLS, pg-boss, Argon2id (`@node-rs/argon2`), Google Auth Library                              | API REST con especificación OpenAPI/Swagger, interceptor transaccional RLS, autenticación JWT rotatoria y colas de trabajo en segundo plano.      |
| Dominio compartido     | `packages/shared` | TypeScript estricto, Zod, Vitest                                                                                                                                 | Esquemas de validación comunes, tipos de dominio, contratos DTO y reglas de cálculo de importes e impuestos compartidos entre cliente y servidor. |
| Infraestructura        | `infra`           | Docker Compose, Caddy, PostgreSQL 18                                                                                                                             | Plantillas para despliegue en servidor VPS con proxy inverso HTTPS automático, CSP estricta y respaldos periódicos.                               |
| Herramientas y pruebas | `scripts`         | Node.js nativo (`.mjs`), Playwright, axe-core                                                                                                                    | Automatización portable para migraciones, siembra, pruebas E2E, verificación de contraste y capturas visuales.                                    |

---

## Datos del negocio activo

En **Ajustes → Datos y logo del negocio**, el dueño puede editar el nombre
comercial, la razón social, el correo y el teléfono del negocio activo. El logo
acepta JPEG, PNG o WebP de hasta 5 MiB. La API lo optimiza y lo almacena como
archivo privado del negocio. Los demás roles pueden consultar su propio negocio.

El dueño también puede elegir MXN, USD o EUR como moneda predeterminada. Las
ventas nuevas usan la moneda elegida y cada documento anterior conserva la suya.
En Cobros y Estado de cuenta puedes consultar cada moneda por separado, incluso
sin conexión después de sincronizar. Revisa los precios del catálogo al cambiar
la moneda. Sus importes numéricos se conservan y no se aplica un tipo de cambio.

Al iniciar sesión con Google, Núcleo muestra la foto de perfil en **Ajustes** y
en el menú lateral si Google proporciona una URL de su servicio de imágenes.

## Qué puedes hacer sin conexión

Inicia sesión y sincroniza antes de quedarte sin internet. Las acciones dependen
de tu plan, permisos y de los datos guardados en ese dispositivo. En la PWA,
abre con internet los módulos y recursos de PDF que usarás. Cobros prepara sus
vistas al conectarte con acceso al módulo.

| Área                   | Disponible sin internet                                                                                                                                                                                            |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Clientes y CRM         | Consultar clientes guardados, crear y editar clientes, gestionar contactos, direcciones y etiquetas, agregar notas y tareas y registrar avances de oportunidades. Completar tareas requiere conexión.              |
| Ventas                 | Consultar, crear y editar borradores de cotizaciones, pedidos y notas de venta. Generar sus PDF si los recursos están guardados. Solicitar la emisión de una nota para que el servidor la confirme al sincronizar. |
| Cobros                 | Consultar el resumen, las notas vencidas, los estados de cuenta y el historial sincronizados. Registrar un abono y abrir su recibo local. Al reconectar se actualizan las consultas y se confirman los cobros.     |
| Productos e inventario | Buscar en el catálogo y las existencias descargadas. Consultar páginas recientes del historial de movimientos que ya estén guardadas.                                                                              |
| Panel y notificaciones | Consultar el último resumen guardado y las páginas de avisos descargadas.                                                                                                                                          |

Necesitas internet para iniciar sesión por primera vez, importar Excel o CSV,
generar el PDF del estado de cuenta, atender recordatorios,
adjuntar comprobantes, cancelar notas o cobros, enviar o convertir cotizaciones,
editar el catálogo de productos y registrar movimientos manuales de inventario.
Consulta [Venta y cobro sin conexión](docs/VENTA_COBRO_SIN_CONEXION.md).

## Principios de diseño y reglas operativas

> Versiones exactas, invariante de operación y lecciones de producción por capa:
> [docs/STACK.md](docs/STACK.md).

1. **Flujo documental continuo sin recaptura:**
   - Una cotización aceptada se convierte en pedido confirmado manteniendo precios históricos y partidas acordadas.
   - Un pedido se surte (total o parcialmente) y se emite como nota de venta.
   - La emisión de la nota de venta descuenta inventario en el almacén seleccionado e incrementa el saldo deudor del cliente en una sola transacción atómica.
   - Cancelar una nota revierte las salidas de inventario y anula la deuda pendiente.

2. **Operación fuera de línea (Offline-First):**
   - La app utiliza Dexie para replicar catálogos en el navegador y capturar borradores de cotizaciones, pedidos, notas de venta y abonos de cobranza en una cola local (_outbox_).
   - Al restablecer la conexión, el motor de sincronización (`/api/v1/sync/push` y `/api/v1/sync/pull`) muestra un indicador visual en 3 etapas con barra de progreso porcentual y contadores en vivo por entidad descargada.
   - Los conflictos se detectan a nivel de campo; si el documento fue modificado en el servidor por otro usuario, los cambios no se sobrescriben a ciegas sino que se retienen para revisión en la bandeja de pendientes.

3. **Multiempresa con aislamiento criptográfico y RLS:**
   - Toda tabla de negocio contiene la columna `empresa_id uuid NOT NULL` y las relaciones foráneas son compuestas `(empresa_id, id)`.
   - Se utiliza Row Level Security (RLS) mandatorio en PostgreSQL. Cada petición autenticada se envuelve en una transacción gestionada por `TenantInterceptor` que ejecuta:
     ```sql
     SELECT set_config('app.empresa_id', $1, true);
     ```
   - La API se conecta a PostgreSQL mediante el rol sin privilegios administrativos `nucleo_app` (`NOSUPERUSER` y `NOBYPASSRLS`).
   - Las migraciones DDL se aplican exclusivamente mediante el rol dedicado `nucleo_migrator`.

4. **Seguridad y privacidad (LFPDPPP México):**
   - Autenticación mediante Access Token JWT (15 minutos de vigencia) y Refresh Token rotatorio de 256 bits (SHA-256) con revocación familiar inmediata en caso de detección de reutilización.
   - Soporte para inicio de sesión unificado con Google OAuth2.
   - Registro de consentimientos de privacidad por cliente, con finalidades específicas de contacto.
   - Módulo de atención y resolución para solicitudes de derechos ARCO (Acceso, Rectificación, Cancelación y Oposición), con programación de anonimización operativa que preserva la integridad contable y fiscal.
   - Bitácora inmutable de auditoría para eventos sensibles del sistema.

5. **Sistema de diseño y accesibilidad:**
   - Sin librerías genéricas de componentes (Angular Material, Bootstrap o PrimeNG); diseño fundado sobre los tokens de Ionic y Tailwind en CSS plano.
   - Tipografía Public Sans servida localmente (subconjunto latino, menos de 27 KB).
   - Cumplimiento estricto del estándar WCAG 2.2 AA (contraste mínimo de 4.5:1 en texto y 3:1 en componentes interactivos, navegación completa por teclado, etiquetas semánticas y compatibilidad con lectores de pantalla).
   - Cero emojis en la totalidad de la plataforma; la iconografía utiliza exclusivamente SVG vectoriales de Ionicons.

---

## Requisitos del entorno

- **Node.js:** Versión 22 LTS (22.20+) o 24 LTS.
- **Gestor de paquetes:** `pnpm` 11.25.0 o posterior (`corepack enable` o `npm install -g pnpm`).
- **Control de versiones:** Git.
- **Base de datos:** PostgreSQL 18.6 instalado localmente (puerto 5432).
- **Navegador para pruebas:** Microsoft Edge o Chromium (`pnpm exec playwright install chromium`).

---

## Preparación y puesta en marcha local

### 1. Clonar el repositorio e instalar dependencias

```bash
git clone <url-del-repositorio>
cd nucleoCRMPWA
pnpm install
```

### 2. Configurar variables de entorno

Copia la plantilla de variables de entorno y ajusta los valores necesarios:

```bash
cp .env.example .env
```

Configura en `.env` la variable `DATABASE_ADMIN_URL` con las credenciales de tu superusuario local de PostgreSQL:

```ini
DATABASE_ADMIN_URL="postgresql://postgres:TU_PASSWORD@127.0.0.1:5432/postgres"
```

_(Esta URL solo se usa durante la inicialización de roles y bases de datos; la API nunca se conecta con el superusuario)._

Genera una clave secreta segura para los tokens JWT:

```bash
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Copia el valor generado en `JWT_ACCESS_SECRET` dentro de `.env`.

#### Almacenamiento de archivos (opcional: disco local o Cloudflare R2)

Por omisión la API guarda los archivos (imágenes de producto, comprobantes, PDF y
exportaciones) en el directorio `STORAGE_DIR`. En despliegues donde el disco es
efímero (por ejemplo Render), configura Cloudflare R2 con las cuatro variables
juntas en `.env` o en las variables del servicio; sin ellas la API sigue usando disco:

```ini
R2_ACCOUNT_ID=            # Id de la cuenta de Cloudflare (32 caracteres hexadecimales)
R2_ACCESS_KEY_ID=         # Token de API de R2 con permiso de edicion de objetos
R2_SECRET_ACCESS_KEY=
R2_BUCKET=                # Bucket privado; los archivos solo salen por la API autenticada
```

Pasos en el panel de Cloudflare: crea un cubo en R2 (sin acceso publico), genera
un token de API de R2 con permiso de edicion de objetos y copia las cuatro
valores. Verifica la conexión sin exponer credenciales:

```bash
pnpm r2:check
```

El script sube, lee y elimina un objeto de prueba con datos sintéticos. Si las
variables no están completas, la API arranca con disco local; si están a medias,
el esquema de entorno rechaza el arranque.

#### Envío de correo (SMTP)

La verificación de correo, las invitaciones a la empresa y la recuperación de
contraseña se envían por correo. En desarrollo, sin configurar, los mensajes se
guardan en `tmp/correos/` como JSON y nunca salen por Internet. Para el envío
real configura las dos variables juntas:

```ini
SMTP_URL="smtp://usuario:contrasena@smtp.tuproveedor.com:587"
MAIL_FROM="noreply@tudominio.mx"
```

_(Si el usuario o la contraseña tienen caracteres especiales, codifícalos como
URL, por ejemplo `%40` en lugar de `@`. La API rechaza el arranque en producción
sin estas variables, porque el registro y las invitaciones dependen del correo.)_

### 3. Inicializar bases de datos y roles

El script automatizado crea las bases `nucleo_dev` y `nucleo_test`, genera los roles `nucleo_migrator` y `nucleo_app`, asigna las contraseñas criptográficas en `.env` e instala las extensiones de PostgreSQL (`citext`, `pg_trgm`, `unaccent`):

```bash
pnpm db:setup
pnpm db:check
pnpm check:env
```

### 4. Ejecutar migraciones y sembrar datos iniciales

Aplica el esquema Prisma y las políticas RLS en ambas bases de datos, y siembra los catálogos base (planes, capacidades, roles, unidades, impuestos y métodos de pago):

```bash
pnpm db:migrate
pnpm db:migrate --test
pnpm db:seed
pnpm db:seed --test
```

Para cargar datos de práctica, selecciona el correo de una cuenta verificada en
`nucleo_dev`. El comando muestra el correo y agrega un negocio de demostración
independiente.

```powershell
pnpm db:seed:demo --correo tu.cuenta@example.test
```

Cambia el valor de `--correo` para otra cuenta. Consulta el [guion de demostración](docs/DEMO.md) para crear una cuenta de práctica y recorrer la app.

### 5. Iniciar los servicios en desarrollo

Abre tres terminales para ejecutar los procesos del sistema:

**Terminal 1 — API REST:**

```bash
pnpm dev:api
```

- API disponible en `http://127.0.0.1:3000`
- Documentación Swagger interactiva en `http://127.0.0.1:3000/api/docs`
- Estado del servicio en `http://127.0.0.1:3000/api/v1/health`

**Terminal 2 — Worker de tareas en segundo plano:**

```bash
pnpm worker:api
```

- Procesa colas de pg-boss (vencimiento automático de cotizaciones, verificación nocturna de saldos, recordatorios de cobro y anonimización de clientes).

**Terminal 3 — Aplicación web (PWA):**

```bash
pnpm dev:app
```

- Aplicación disponible en `http://localhost:8100` (las llamadas `/api/**` se redirigen a la API en el puerto 3000 mediante proxy inverso).

---

## Calidad, pruebas y verificación

El repositorio cuenta con una suite integral de pruebas que cubren lógica compartida, contratos de base de datos con PostgreSQL real y recorridos visuales de extremo a extremo con Playwright.

### Verificaciones estáticas y de estilo

```bash
pnpm lint          # ESLint y verificación de formato con Prettier
pnpm typecheck     # Validación de tipos en TypeScript estricto
pnpm check:emoji   # Verifica la ausencia absoluta de emojis en el repositorio
pnpm check:env     # Comprueba versiones y conectividad con PostgreSQL
```

### Pruebas unitarias y de integración de datos

```bash
pnpm test                   # Pruebas unitarias de paquetes y utilidades
pnpm test:db                # Pruebas integrales de PostgreSQL: RLS, transacciones, triggers y siembra
pnpm test:pedidos:api       # Integración de pedidos y conversiones
pnpm test:notas-venta:api   # Integración de notas de venta e inventario
pnpm test:pagos:api         # Integración de pagos y saldos
pnpm test:inventario:api    # Integración de kardex y movimientos
```

### Pruebas de extremo a extremo (E2E) con Playwright

```bash
pnpm e2e:acceso:real     # Registro, verificación por correo, login, rotación y logout
pnpm e2e:crm             # Flujo de clientes, contactos, tareas y WhatsApp
pnpm e2e:pedidos         # Captura, conversión a nota y surtido de pedidos
pnpm e2e:notas-venta     # Emisión de notas de venta y afectación de inventario
pnpm e2e:pagos           # Registro de abonos, liquidación de saldos y recibos
pnpm e2e:inventario      # Existencias multialmacén, alertas y kardex
pnpm e2e:panel           # Visualización de métricas, indicadores y tabla diaria
pnpm e2e:dinero          # Pruebas integradas de ventas y cobros sin red
```

### Galería de diseño y revisión visual

En entorno de desarrollo se encuentra disponible la galería de componentes y estados del sistema de diseño en:

```text
http://localhost:8100/dev/estilos
```

Las capturas de regresión visual y pruebas de accesibilidad (`axe-core`) se generan en `docs/capturas/` mediante las variantes `--capturas` de los scripts E2E.

---

## Estructura del repositorio

```text
nucleoCRMPWA/
├── apps/
│   ├── api/                 # Backend NestJS, Prisma, pg-boss, autenticación y workers
│   │   ├── prisma/          # Esquema schema.prisma, migraciones SQL y semilla.json
│   │   └── src/             # Módulos de negocio (auth, clientes, ventas, inventario, etc.)
│   └── app/                 # Frontend Ionic + Angular (Signals, PWA y Capacitor)
│       └── src/
│           ├── app/         # Componentes standalone, servicios de sincronización y vistas
│           └── theme/       # Tokens CSS (--nu-*), paleta clara y oscura, e iconografía
├── packages/
│   └── shared/              # Esquemas Zod, DTOs y reglas de dominio compartidas
├── infra/                   # Configuraciones para despliegue en VPS (Docker Compose, Caddy)
├── scripts/                 # Herramientas de soporte y suites de pruebas en Node.js
└── docs/                    # Documentación técnica de referencia y capturas visuales
    ├── capturas/            # Evidencia visual de pantallas en resoluciones móvil y escritorio
    ├── PROGRESO.md          # Registro del avance y fichas de tareas
    ├── DECISIONES.md        # Registro de decisiones de arquitectura (ADR)
    ├── MODELO_DATOS.md      # Diccionario de datos y diseño relacional
    └── TAREAS.md            # Catálogo detallado de especificaciones del proyecto
```

---

## Documentación complementaria

| Documento                                                            | Contenido                                                                               |
| -------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| [docs/PROGRESO.md](docs/PROGRESO.md)                                 | Bitácora de trabajo, estado de cada tarea y punto de retoma actual.                     |
| [docs/MODELO_DATOS.md](docs/MODELO_DATOS.md)                         | Estructura de tablas, índices, llaves compuestas y políticas RLS.                       |
| [docs/SINCRONIZACION.md](docs/SINCRONIZACION.md)                     | Protocolo de sincronización fuera de línea, contratos push/pull y manejo de conflictos. |
| [docs/VENTA_COBRO_SIN_CONEXION.md](docs/VENTA_COBRO_SIN_CONEXION.md) | Funcionamiento de la cola de ventas y recibos locales sin conexión.                     |
| [docs/COTIZACIONES.md](docs/COTIZACIONES.md)                         | Reglas de cotización, conversión a pedidos y notas, y exportación a PDF.                |
| [docs/COBRANZA.md](docs/COBRANZA.md)                                 | Gestión de cobranza, saldos, estados de cuenta y recordatorios.                         |
| [docs/INVENTARIO.md](docs/INVENTARIO.md)                             | Control de almacenes, mermas, existencias y kardex.                                     |
| [docs/PANEL.md](docs/PANEL.md)                                       | Fórmulas y especificación de indicadores de negocio.                                    |
| [docs/PRIVACIDAD.md](docs/PRIVACIDAD.md)                             | Marco de protección de datos personales y gestión de derechos ARCO.                     |
| [docs/INCIDENTES.md](docs/INCIDENTES.md)                             | Procedimiento técnico para registro y atención de incidentes de seguridad.              |
| [apps/app/ANDROID.md](apps/app/ANDROID.md)                           | Guía de compilación y empaquetado para Android con Capacitor.                           |

---

## Publicación en GitHub

El repositorio está configurado para mantener un historial limpio en la rama `main` sin archivos sensibles ni dependencias compiladas.

1. Verifica que el árbol de trabajo se encuentre limpio:
   ```bash
   git status
   ```
2. Asegúrate de que `.env` y credenciales privadas permanezcan ignorados por Git.
3. Asigna tu repositorio remoto y envía los cambios:
   ```bash
   git remote add origin https://github.com/<tu-usuario-o-organizacion>/<nombre-del-repositorio>.git
   git branch -M main
   git push -u origin main
   ```

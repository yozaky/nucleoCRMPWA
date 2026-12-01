# Plan de suscripciones de Núcleo

Revisión del 30 de noviembre de 2026. Núcleo ofrece seis precios de prueba
en Stripe y permite programar un cambio para la renovación desde Plan y uso.
El sandbox verificó el Checkout de Inicio mensual con tarjeta y la programación
del cambio. Las pruebas de navegador verificaron la activación y el historial.

## 0. Autorización y decisiones vigentes

- **Autorización corregida.** `POST /api/v1/admin/cambiar-plan` exige sesión vigente y un operador autorizado por `OPERADORES_PLANES_IDS`. El servicio comprueba este permiso antes de cambiar el contexto RLS y registra al operador en la bitácora. Un Dueño sin esa autorización recibe 403 para su negocio y para cualquier otro. [Guarda](../apps/api/src/admin/admin.guard.ts) · [Servicio](../apps/api/src/admin/admin.service.ts) · [Pruebas](../scripts/admin-plan.integration.mjs)
- **Regreso a Gratis aprobado.** Al terminar el periodo pagado y, si existe, su gracia, se conservan el negocio, el CRM básico, los registros históricos y la exportación del Dueño. El cupo de Gratis se toma del catálogo. El asiento se reserva al titular si sigue siendo un Dueño activo y verificado. Si falta un titular elegible, se conserva al Dueño que cumple esos requisitos y tiene la membresía más antigua.
- La suscripción se cobra por negocio. El plan limita las acciones que ya permite el rol y el alcance de la membresía.
- La PWA ofrece Inicio, Negocio y Crece en modalidad mensual y anual con tarjeta en MXN en el sandbox. El titular abre **Ajustes > Plan y uso** y confirma con su contraseña o con un código enviado a su correo verificado si su cuenta de Google carece de contraseña.
- `[SUPUESTO]` Gracia de siete días por renovación fallida, configurable con `STRIPE_GRACIA_DIAS` en el piloto. La captura sin conexión se limita a 72 horas desde la última verificación o al fin de escritura ya conocido.
- El usuario aprobó conservar la cobertura vigente ante un reembolso total o un contracargo perdido hasta que un operador lo revise. En el sandbox, Núcleo comprueba la reversión con Stripe, la vincula al cobro original y avisa al titular. [Pagos de factura](https://docs.stripe.com/api/invoice-payment/list) · [Reembolsos](https://docs.stripe.com/api/refunds/list) · [Disputas](https://docs.stripe.com/api/disputes/object)
- La distribución de Android sigue por definirse. Durante el piloto Android permite consultar y usar el plan adquirido.
- La baja comercial y el cierre de la cuenta tienen políticas independientes. El cierre y la eliminación siguen el proceso de privacidad aplicable. [Decisión de conservación](DECISIONES.md) · [Área de privacidad](../apps/api/src/privacidad/)

### Implementación verificada

| Entrega                                | Commit               | Comportamiento comprobado                                                                                                                                                                                                                             |
| -------------------------------------- | -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Separar operador y Dueño               | `f9e2544`            | El Dueño no puede cambiar el plan propio ni el de otro negocio. El cambio de un operador queda auditado.                                                                                                                                              |
| Regreso a Gratis por fecha e historial | `01abbc2`, `651524b` | La API calcula los derechos al verificar el acceso. Durante la gracia siguen vigentes los derechos pagados. En Gratis el Dueño puede consultar el historial por tipo y descargar JSON en **Ajustes > Plan y uso**.                                    |
| Cupo, suspensión y reactivación        | `cc555fa`, `5e8e5b8` | Se conservan las membresías excedentes en estado Suspendida y se revocan sus sesiones de esa empresa. API y consola local aplican la misma regla. El Dueño reactiva a cada persona desde **Equipo e invitaciones**, dentro del cupo del plan vigente. |
| Fin del periodo y gracia manuales      | `7693ecc`            | El operador puede registrar o renovar la cobertura con `periodo_actual_fin` y `gracia_hasta`. La consola local acepta `--fin` y `--gracia`. Se conservan los periodos anteriores y repetir la misma cobertura mantiene su identificador.              |
| Recorrido completo en la PWA           | `c44a29c`            | La baja manual da acceso al historial con **Consultar historial y exportar**. Las pruebas de navegador verificaron el regreso por fecha, el JSON descargado, la suspensión y la reactivación después de subir de plan.                                |

El checkout activa o renueva Inicio cuando Stripe confirma la factura.
Al cancelar la renovación, Inicio se conserva hasta el fin del periodo
pagado. La implementación usa un identificador de factura único y un intento
ligado al negocio, al titular y a la oferta. [API](../apps/api/src/facturacion/) · [Prueba de navegador](../scripts/suscripciones-stripe.e2e.mjs)

La migración de cupo se aplicó en desarrollo y prueba. El procedimiento de
operación y las verificaciones están registrados en [Decisiones](DECISIONES.md)
y [Progreso](PROGRESO.md). [Migración](../apps/api/prisma/migrations/202611230001_cupo_gratis_manual/migration.sql) · [Pruebas de Plan y uso](../scripts/plan-ui.e2e.mjs) · [Pruebas de Equipo](../scripts/equipo-ui.e2e.mjs)

## 1. Base del repositorio para la integración

| Hallazgo                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Consecuencia                                                                                                                                                                                                                                                                                 |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| El control anterior usaba `plan.administrar` y la marca `es_sistema`, que incluía al Dueño. La guarda actual exige autorización explícita de operador. [Guarda](../apps/api/src/admin/admin.guard.ts) · [Prueba administrativa](../scripts/admin-plan.integration.mjs)                                                                                                                                                                                                                                                                        | Fase 0 cerrada. Usar autorización propia para los cobros del titular.                                                                                                                                                                                                                        |
| **Plan y uso** requiere `plan.administrar`. La API devuelve la suscripción a miembros vigentes. La API administrativa y el CLI local registran cobertura, gracia y cambios de plan. [Vista](../apps/app/src/app/features/ajustes/plan.page.ts) · [Consulta](../apps/api/src/planes/suscripcion.controller.ts) · [CLI](../scripts/admin-cambiar-plan.mjs)                                                                                                                                                                                      | El autoservicio de cobro y una vista básica del plan para otros roles siguen pendientes.                                                                                                                                                                                                     |
| `DerechosService` compone suscripción, capacidades y ajustes. Los límites cuentan usuarios, clientes, productos y archivos. La semilla incluye `crm_avanzado` desde Inicio, los límites que faltan en el borrador y precios anuales. Actualiza límites por clave, inserta capacidades y deja los precios previamente insertados. [Derechos](../apps/api/src/planes/derechos.service.ts) · [Límites](../apps/api/src/planes/limites.service.ts) · [Semilla](../apps/api/prisma/semilla.json) · [Script de siembra](../scripts/db-seed.mjs#L78) | Versionar ofertas y conservar condiciones de contratos vigentes. Establecer cuándo cambian límites y capacidades de un negocio antiguo.                                                                                                                                                      |
| La sesión está ligada a la membresía y puede cambiar de empresa mediante el flujo de autenticación. Los permisos se consultan en la base. El acceso admite contraseña y Google. [Auth](../apps/api/src/auth/auth.controller.ts) · [JWT](../apps/api/src/auth/seguridad.ts) · [Autorización](../apps/api/src/auth/autorizacion.service.ts)                                                                                                                                                                                                     | Vincular titular, reautenticación y operación de pago a la misma sesión y empresa.                                                                                                                                                                                                           |
| Sync valida por manejador, persiste el resultado por `op_id` y conserva las propuestas rechazadas. Un rechazo guardado se repite con el mismo identificador. La lectura local persistida caduca a los 30 días y carece de la fecha de fin del periodo pagado. [API de sync](../apps/api/src/sync/sync.controller.ts) · [Resultados](../apps/api/src/sync/sync.service.ts) · [Cola](../apps/app/src/app/data/cola-sync.ts) · [Lectura local](../apps/app/src/app/data/lectura-sesion.ts)                                                       | Reusar la revisión de pendientes y fijar una vigencia de captura propia. Tras recuperar el acceso, preparar un nuevo comando vinculado al rechazo original.                                                                                                                                  |
| `docs/STACK.md` documenta UTC como primera instrucción de cada transacción, pero `TenantContext` ejecuta primero `set_config('app.empresa_id', ...)`. El arranque desactiva el parser por omisión y registra uno explícito. [Stack](STACK.md#invariantes-de-operación-no-negociables) · [TenantContext](../apps/api/src/common/tenant-context.ts#L80) · [Bootstrap](../apps/api/src/bootstrap.ts#L9) · [HTTP](../apps/api/src/common/configurar-http.ts#L68)                                                                                  | En las transacciones nuevas de facturación aplicar UTC primero. Antes de compartir ese arranque con facturación, alinear el orden de `TenantContext` con su invariante y cubrirlo en la prueba de integración. Preservar el cuerpo crudo del webhook dentro de la configuración HTTP actual. |

Infraestructura de referencia. Angular 21, Ionic 9, Capacitor 8, NestJS 11, Prisma 7, Node 22 en Docker y PostgreSQL 17 en producción con Supavisor. Se toma la documentación actual de operación y se conserva PostgreSQL 18 en desarrollo. [Stack](STACK.md) · [Decisiones](DECISIONES.md) · [Sincronización](SINCRONIZACION.md)

## 2. Arquitectura y flujos para la pasarela

### Autorización prioritaria

La autorización del operador está separada del rol de la membresía comercial.
El Dueño titular del piloto confirma su contraseña o, si su cuenta vinculada a
Google carece de contraseña, usa un código temporal enviado al correo verificado.
La confirmación se liga a la sesión, el negocio y la acción. La API y la consola de
cambios manuales protegen los intentos abiertos y los periodos cobrados por
Stripe. Con un único Dueño vigente, esa persona puede cobrar. Si hay más de
uno y todavía no existe un titular ni un intento heredado, el Dueño vigente
más antiguo debe designar. El titular confirma la propuesta y el receptor
debe aceptarla en 24 horas, con su propia sesión y confirmación. Si hay un
Checkout pendiente, la aceptación espera a que se concilie el intento. Una
transferencia efectiva cambia quién gestiona el cobro y conserva los periodos
y el historial del contrato. La bitácora guarda ambos cambios con sus actores.
Las cortesías y las correcciones comerciales forman parte de la preparación
para producción.
[Autorización](../apps/api/src/facturacion/facturacion.service.ts) · [Operador](../apps/api/src/admin/admin.service.ts)

En la PWA, las personas con rol de Dueño ven **Titular de facturación** en
**Ajustes > Plan y uso**. Desde ahí pueden proponer el traspaso, aceptarlo o
cancelar su propuesta. Cuando el servidor confirma el cambio, la pantalla
actualiza quién puede pagar y gestionar la renovación.

Si la membresía titular dejó de ser elegible, un operador autorizado de
Núcleo puede recuperar la gestión con
`POST /api/v1/admin/recuperar-titular-facturacion`. La solicitud requiere
`empresa_id`, `titular_id` y `motivo`. El operador verifica el caso y
concilia cualquier Checkout pendiente antes de la recuperación. El servidor
exige un Dueño activo y verificado de esa empresa y registra el motivo,
las membresías y el operador en la bitácora. El nuevo titular confirma su
identidad al gestionar un cobro.

### Alta y confirmación

```mermaid
sequenceDiagram
    actor T as Titular
    participant A as API de Núcleo
    participant B as PostgreSQL
    participant P as Proveedor
    participant W as Worker

    T->>A: Solicita checkout web para Inicio mensual
    A->>B: Valida titular y registra un intento único
    A-->>T: Devuelve referencia del intento
    W->>P: Crea checkout con clave de idempotencia
    W->>B: Guarda la referencia y el enlace de checkout
    T->>A: Consulta el intento
    A-->>T: Comparte el enlace temporal
    T->>P: Paga en la página alojada
    P-->>T: Vuelve a Plan y uso con estado procesando
    P->>A: Envía el evento firmado
    A->>B: Registra el evento verificado
    A-->>P: Confirma recepción
    W->>P: Consulta el estado vigente
    W->>B: Aplica el cobro y actualiza los derechos
    T->>A: Consulta la suscripción de su empresa
    A-->>T: Devuelve el plan y acceso vigentes
```

- Registrar una intención comercial con `op_id`, huella de la solicitud y vínculo a empresa, titular, oferta y entorno. Ante pestañas o dispositivos concurrentes, un bloqueo transaccional por empresa impide intentos de checkout paralelos para la misma alta. Persistir una clave de idempotencia del proveedor y reutilizarla ante respuestas perdidas. Pasado el plazo de idempotencia del proveedor, conciliar el intento incierto antes de abrir otro. Mantener las llamadas de red fuera de la transacción de RLS. La sesión del portal es temporal y se crea después de revalidar autorización y reautenticación. [Idempotencia de Stripe](https://docs.stripe.com/api/idempotent_requests) · [Portal de Stripe](https://docs.stripe.com/customer-management)
- El guard verifica la firma antes de la validación Zod. Para Stripe conserva los bytes originales y aplica tolerancia temporal. Cada proveedor sigue su esquema de firma documentado. La ruta queda fuera de JWT y de versión de la app, con el control de firma obligatorio, límite de tamaño y protección de tráfico ajustada para permitir reintentos legítimos. Responder 2xx después de persistir, incluidos duplicados válidos. Usar 4xx para solicitudes inválidas y 5xx si falla el almacenamiento. Usar una bandeja persistente que el worker pueda barrer aunque falle el encolado. [Webhooks de Stripe](https://docs.stripe.com/webhooks) · [Firma de Mercado Pago](https://www.mercadopago.com.mx/developers/es/docs/subscriptions/additional-content/your-integrations/notifications/webhooks) · [Firma de Conekta](https://developers.conekta.com/docs/autenticaci%C3%B3n-webhooks) · [Guards e interceptores](../apps/api/src/app.module.ts#L113)
- Procesar de forma idempotente con unicidad por proveedor, cuenta, entorno e ID del evento. Resolver el intento y el cliente de proveedor con un mapeo interno. Comprobar suscripción, oferta, moneda, importes esperados y estado del pago con datos autorizados del proveedor. La conciliación serializa la aplicación por empresa, descarta resultados anteriores a una reconciliación posterior y consulta de nuevo si el estado observado es ambiguo. La redirección solo inicia la consulta de estado. [Eventos de Stripe Billing](https://docs.stripe.com/billing/subscriptions/webhooks)
- La conciliación programada y el procesador comparten las mismas reglas. Una reclamación con vencimiento permite recuperar trabajos abandonados y un bloqueo evita barridos simultáneos entre réplicas. La tarea revisa eventos pendientes, intentos inciertos y diferencias entre proveedor y Núcleo. Ante fallas propias, congelar altas y conservar temporalmente el último acceso pagado confirmado, con alerta y revisión. Límite operativo propuesto de 48 horas después de la fecha de decisión, sin nuevos derechos ni mutaciones de cobro durante la incertidumbre. [Colas del repositorio](STACK.md)

### Estado comercial

```mermaid
stateDiagram-v2
    [*] --> Gratis
    Gratis --> AltaPendiente: Solicitud de pago
    AltaPendiente --> Activa: Pago confirmado
    AltaPendiente --> Gratis: Intento vencido o cancelado
    Activa --> Activa: Renovación confirmada
    Activa --> EnGracia: Falla la renovación
    EnGracia --> Activa: Se recupera el pago
    EnGracia --> Gratis: Termina la gracia
    Activa --> FinProgramado: Se desactiva la renovación
    FinProgramado --> Activa: Se reanuda antes del corte
    FinProgramado --> Gratis: Termina el periodo cubierto
    Activa --> EnRevision: Reembolso o disputa
    EnRevision --> Activa: Se confirma la cobertura
    EnRevision --> Gratis: Se confirma la pérdida de cobertura
```

El cobro, la suscripción del proveedor y el acceso de Núcleo tienen transiciones propias. Una renovación prepaga extiende el periodo una sola vez. El prorrateo queda para después y depende del soporte nativo del proveedor. Por omisión, programar los cambios de plan para el siguiente periodo. OXXO y SPEI, si se incorporan, usan intentos pendientes con fecha de vencimiento, recordatorio y conciliación de pagos tardíos. Un reembolso parcial se revisa con la política comercial y el periodo cubierto. Un reembolso total confirmado o un contracargo perdido abre una revisión manual y conserva la cobertura vigente hasta la decisión de un operador. La revisión suspende nuevas acciones de pago si existe riesgo justificado y conserva la exportación autorizada. [Métodos en México](https://support.stripe.com/questions/supported-payment-methods-in-mexico?locale=es-419) · [OXXO](https://docs.stripe.com/payments/oxxo) · [Transferencias bancarias](https://docs.stripe.com/payments/bank-transfers)

## 3. Datos, aislamiento y migraciones pendientes para la pasarela

| Dato                                               | Evolución propuesta                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| -------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `plan`, `plan_capacidad`, `plan_limite`            | Conservar las claves y publicar ofertas versionadas con precio, periodicidad, moneda, vigencia, reglas fiscales y referencia del precio del proveedor por entorno. La suscripción referencia la oferta contratada. Un precio nuevo se publica como oferta nueva.                                                                                                                                                                                                     |
| `suscripcion` y `cobro_suscripcion`                | Reutilizar el acceso de la empresa y el historial de cobros donde el modelo actual lo permita. Hoy los cobros admiten pendiente, pagado y fallido. Registrar reembolsos y disputas como hechos vinculados a cada cobro para preservar su historia. Distinguir periodo cubierto, renovación, gracia, plan programado y fuente manual o proveedor. Usar un marcador explícito de suscripción vigente con índice único parcial por empresa y bloqueo para actualizarlo. |
| `suscripcion_ajuste`                               | Reutilizar tipo, clave y vigencia. Exigir motivo, actor, inicio y vencimiento en ajustes nuevos. Cambiar plan manualmente y otorgar un ajuste son operaciones auditadas. Un ajuste vencido deja de aplicar al recalcular.                                                                                                                                                                                                                                            |
| `titular_facturacion`, `intento_checkout` y mapeos | Designar al titular mediante membresía activa de Dueño y relación compuesta con la empresa. Confirmación reciente y auditoría para transferir la titularidad. Si hay varios Dueños y nadie está designado, exigir designación verificable antes de cobrar. Inhabilitar la creación de enlaces por el titular anterior al confirmar el cambio. Los enlaces previos tienen caducidad corta y se invalidan donde el proveedor lo permita.                               |
| `evento_facturacion`                               | Bandeja con identificador de evento, entorno, referencia de cuenta, tipo, recepción, reintentos y estado de procesamiento. Guardar campos mínimos y consultar el objeto autorizado cuando haga falta. Si el mapeo aún no existe, retener el evento para conciliación sin cambiar ningún negocio.                                                                                                                                                                     |

[Esquema actual](../apps/api/prisma/schema.prisma#L385) · [Restricciones SQL actuales](../apps/api/prisma/migrations/202610160001_inicial/migration.sql#L601)

Las tablas nuevas usan `ENABLE ROW LEVEL SECURITY` y `FORCE ROW LEVEL SECURITY`. Las tablas de empresa exigen `empresa_id` y llaves compuestas. Los mapeos y la bandeja global solo conceden operaciones específicas al rol de ingreso o al procesador, con políticas por rol y sin exposición a `anon` ni `authenticated`. El webhook deriva la empresa de la correspondencia persistida después de verificar autenticidad y entorno. Para aplicar cambios, el procesador abre una transacción de empresa con UTC y RLS. Evitar `BYPASSRLS` y privilegios globales de negocio para `nucleo_app`. Mantener auditoría de solo agregado. [Migración inicial](../apps/api/prisma/migrations/202610160001_inicial/migration.sql) · [Roles y pooler](STACK.md)

Primero expandir con estructuras aditivas y compatibilidad para clientes anteriores. Después registrar el origen manual y la oferta de cada suscripción existente sin alterar su acceso. Validar unicidad y referencias antes de exigirlas. Contraer únicamente después de comprobar consumo por versiones soportadas. Revisar que `uuidv7()` funcione en PostgreSQL 18 y que la función de compatibilidad esté disponible y permitida en PostgreSQL 17 antes de usarla en DDL. [Stack](STACK.md#base-de-datos) · [Pruebas de base](../scripts/db.integration.mjs)

## 4. Cambios previstos por módulo

- **Compartido.** En `packages/shared/src/esquemas/planes.ts`, definir contratos Zod estrictos para oferta, checkout y estado. La solicitud comercial solo acepta la clave del plan, periodicidad y `op_id`. Los IDs de proveedor, importe, moneda, estado y capacidades los resuelve el servidor. Reutilizar `ResultadoSync` y aprobar la compatibilidad antes de incorporar un código de suscripción específico. [Planes](../packages/shared/src/esquemas/planes.ts) · [Sync](../packages/shared/src/esquemas/sync.ts)
- **API.** Incorporar un módulo de facturación con rutas propuestas `POST /empresa/suscripcion/checkout`, `GET /empresa/suscripcion/intentos/:id`, `POST /empresa/suscripcion/portal` y `POST /facturacion/webhooks/stripe`. Las acciones de facturación del titular tienen permiso y política explícita de recuperación en todos los modos. El webhook declara su autenticación del proveedor obligatoria. La prueba de rutas distingue acciones comerciales, operaciones del sistema y recepción de eventos. La empresa de las rutas de negocio sale de la sesión. El ID del intento se busca dentro de esa empresa. El cambio de titular y la reautenticación reciente reutilizan el proveedor de identidad vigente, incluido Google, mediante comprobante breve ligado a sesión, empresa y propósito. Un refresh por sí mismo no acredita reautenticación. [Permisos](../apps/api/src/auth/permisos.guard.ts) · [Auth](../apps/api/src/auth/auth.controller.ts) · [Guarda de capacidades](../apps/api/src/planes/capacidad.guard.ts)
- **App.** Ampliar `Plan y uso` con oferta, estado, renovación, error y aviso de desconexión, usando Ionic y tokens `--nu-*`. Los miembros vigentes ven estado básico y el titular ve precios, periodos y acciones autorizadas. Estado de pago confirmado solo después de leer la API. Dexie conserva una copia del plan y su vigencia para orientar el uso local. Al cambiar capacidades, renovar el contexto de lectura y el cursor según el protocolo existente. Preservar las propuestas que requieren revisión en el contexto autorizado. [Vista](../apps/app/src/app/features/ajustes/plan.page.ts) · [Lectura local](../apps/app/src/app/data/lectura-sesion.ts) · [Protocolo](SINCRONIZACION.md)
- **Dependencia pendiente.** Elegir y fijar la versión exacta del SDK en `apps/api` una vez aprobado el proveedor. Comprobar compatibilidad con Node 22 y TypeScript estricto mediante build y pruebas de arranque. Registrar la versión del SDK y de la API en la documentación de arquitectura. [Runtime de Núcleo](STACK.md)

### Proveedor de pagos

Comparación preliminar. Confirmar comisiones, compatibilidad y condiciones
vigentes antes de elegir proveedor.

| Proveedor    | A favor                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Qué falta confirmar para Núcleo                                                                                                                                                                     |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Stripe       | Checkout y portal alojados, suscripción recurrente, modo de prueba, firmas e idempotencia. Precios publicados en México con comisión de procesamiento y Billing según consumo. Tarjeta, OXXO y transferencias disponibles en México según producto. [Precios](https://stripe.com/mx/billing/pricing) · [Checkout](https://stripe.com/mx/payments/checkout) · [Métodos en México](https://support.stripe.com/questions/supported-payment-methods-in-mexico?locale=es-419) | Costos completos para un pago de $149 más IVA, disputas y reembolsos. Compatibilidad exacta de OXXO y SPEI con el producto y periodicidad elegidos.                                                 |
| Mercado Pago | Suscripciones con tarjeta, enlace de alta, SDK de Node con TypeScript y notificaciones firmadas. La documentación mexicana describe pagos diferidos por separado. [Suscripciones](https://www.mercadopago.com.mx/herramientas-para-vender/suscripciones) · [SDK](https://github.com/mercadopago/sdk-nodejs) · [Pagos diferidos](https://www.mercadopago.com.mx/developers/es/docs/checkout-api-orders/payment-integration/websites/other-payment-methods)                | `[SUPUESTO]` La tarifa del producto de suscripciones, el portal alojado equivalente, las credenciales de prueba por flujo y la idempotencia de la creación de suscripciones requieren confirmación. |
| Conekta      | Suscripciones con tarjeta, checkout, precios y métodos locales publicados, firma de webhooks y SDK oficial de Node. [Suscripciones](https://developers.conekta.com/v2.1.0/docs/suscripciones-tarjetas) · [Checkout](https://www.conekta.com/checkout) · [Precios](https://www.conekta.com/pricing) · [SDK](https://github.com/conekta/conekta-node)                                                                                                                      | `[SUPUESTO]` Confirmar costo de la combinación exacta, portal de autoservicio, idempotencia en la ruta elegida, separación de entornos y compatibilidad del SDK con Node 22 y TypeScript estricto.  |

**Elección propuesta.** Stripe en pruebas con Inicio mensual y tarjeta MXN. La decisión de producción requiere comparar el costo efectivo del producto recurrente, cuotas fijas, tiempos de liquidación y métodos en MXN. La salida del proveedor mantiene catálogo, cobros y derechos en Núcleo. Mientras se cambia de proveedor se concilian contratos existentes y se solicita autorización de pago nueva cuando haga falta. Evitar renovaciones simultáneas durante el traspaso.

**Android.** La compra y el portal se exponen en web/PWA. En Android, `X-Client: native` identifica el comportamiento de UI, mientras la autorización sigue dependiendo de sesión, titularidad y contexto del flujo. Para Play, la app permite usar el plan adquirido fuera y se mantiene sin botones ni enlaces que conduzcan a comprar. Google distingue la distribución directa del APK de la publicación en Play. Validar ruta de distribución antes de publicar. El alcance actual de iPhone es PWA. [Política de pagos](https://support.google.com/googleplay/android-developer/answer/9858738) · [Preguntas de Google Play](https://support.google.com/googleplay/android-developer/answer/10281818) · [Stack](STACK.md)

## 5. Matrices y acceso al terminar el pago

### Oferta inicial

| Plan    | Mensual / anual MXN más IVA | Usuarios |   Clientes |  Productos | Archivos MB | Capacidades acumuladas                                       |
| ------- | --------------------------- | -------: | ---------: | ---------: | ----------: | ------------------------------------------------------------ |
| Gratis  | $0 / $0                     |        1 |         30 |         30 |          50 | `crm` básico                                                 |
| Inicio  | $149 / $1,490               |        3 |        500 |        200 |         300 | `ventas`, `crm_avanzado`, `cotizacion_pdf`, `importar_excel` |
| Negocio | $299 / $2,990               |        8 |      2,000 |      2,000 |       1,000 | `inventario`, `panel`, `contador`                            |
| Crece   | $499 / $4,990               |       15 | Ilimitados | Ilimitados |       5,000 | `soporte_prioritario`, `datos_cfdi`                          |

Valores iniciales sujetos a aprobación comercial. [Semilla](../apps/api/prisma/semilla.json)

### Rol en la empresa y acciones de facturación propuestas

El rol corresponde a la membresía del negocio activo. En **Ajustes > Tu cuenta**
se muestran el rol y el **Negocio activo**. La sección **Permisos del negocio**
muestra a cada persona sus permisos asignados y el alcance de cada uno.
En **Equipo e invitaciones**, un Dueño puede consultar el rol y estado de
cada integrante. **Administrar acceso**
explica lo que permite cada rol y muestra el alcance de datos y la opción de
cobrar cuando la persona es Vendedor. Invitar a alguien deja vigente el rol
del Dueño y asigna el rol elegido a la membresía de la persona invitada al
aceptar. El resto de la app muestra acciones según el rol y las capacidades
del plan. [Tu cuenta](../apps/app/src/app/features/ajustes/ajustes.page.ts) · [Equipo](../apps/app/src/app/features/ajustes/equipo.page.ts) · [Invitaciones](../apps/api/src/usuarios/invitaciones.service.ts)

La titularidad de facturación y las acciones de pago de esta tabla
corresponden a la integración propuesta.

| Identidad                                  | Ver estado básico        | Checkout, portal y cambios de cobro de su empresa | Cambiar titular                                    | Cortesías o intervención de sistema |
| ------------------------------------------ | ------------------------ | ------------------------------------------------- | -------------------------------------------------- | ----------------------------------- |
| Dueño titular, con membresía vigente       | Sí                       | Sí, con reautenticación                           | Sí, con confirmación del Dueño receptor            | Acceso reservado a operador         |
| Otro Dueño vigente                         | Sí                       | Acceso reservado al titular                       | Participa como receptor o en recuperación auditada | Acceso reservado a operador         |
| Vendedor, Caja o almacén, Contador vigente | Sí                       | Acceso reservado al titular                       | Acceso reservado a Dueño                           | Acceso reservado a operador         |
| Operador autorizado de Núcleo              | Según función de soporte | Gestión de cliente reservada al titular           | Recuperación auditada                              | Sí, según permiso explícito         |

Los permisos de negocio y alcances vigentes provienen de la membresía. El servidor exige **membresía y sesión válidas, permiso y alcance, modo de acceso, capacidad aplicable, cupo cuando corresponda y RLS**. La verificación de cupo y la escritura deben compartir el bloqueo transaccional. Para garantizar que un cambio confirmado se vea en la siguiente petición, comenzar con lecturas transaccionales y reutilización dentro de la petición. Una caché entre peticiones, si se justifica después, requiere validar una versión autoritativa que cambie al modificar los derechos, el rol o la vigencia. [Guardas](../apps/api/src/planes/capacidad.guard.ts) · [Límites](../apps/api/src/planes/limites.service.ts) · [Permisos vigentes](../apps/api/src/auth/autorizacion.service.ts)

### Estado y acceso

| Estado efectivo                                      | Operación del negocio                                                                              | Historial y exportación                                                                                                                                 | Facturación web propuesta                                                                |
| ---------------------------------------------------- | -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Gratis o alta pendiente desde Gratis                 | CRM básico con límites de Gratis                                                                   | Historial autorizado, si existe. Exportación del Dueño                                                                                                  | El titular puede pagar o consultar el intento                                            |
| Activa o cancelación programada con periodo cubierto | Acceso del plan hasta la fecha pagada                                                              | Lectura y exportación según rol                                                                                                                         | El titular gestiona la renovación                                                        |
| Renovación en gracia                                 | La cobertura manual conserva los derechos pagados hasta la fecha de gracia registrada.             | Lectura y exportación según rol                                                                                                                         | El titular podrá resolver el pago. La duración automática de la gracia está por aprobar. |
| Fin del periodo o de la gracia                       | CRM básico de Gratis. Bloqueo de altas sobre el cupo. Los módulos de pago quedan en modo histórico | El Dueño conserva consulta del historial y exportación por rutas de lectura explícitas. Una membresía vigente conserva únicamente su alcance autorizado | El titular puede reactivar                                                               |
| Revisión por disputa o reversión                     | Acceso de acuerdo con coberturas confirmadas y resolución auditada                                 | Exportación autorizada disponible                                                                                                                       | Acciones de cobro según la resolución del caso                                           |
| Cuenta en cierre solicitado                          | Acceso operativo suspendido según el proceso aplicable                                             | Exportación autorizada durante la ventana de cierre                                                                                                     | Cancelación del cobro futuro y conciliación final                                        |

Al volver a Gratis se conservan clientes, productos, archivos, ventas, cobros e
inventario históricos. El CRM básico sigue disponible dentro del rol. El cupo
vigente se aplica a las altas y reactivaciones. El Dueño consulta y descarga los
registros históricos desde **Plan y uso**. Los módulos pagados dejan de admitir
operaciones que requieren sus capacidades. La suspensión conserva las
membresías y revoca las sesiones de ese negocio. Si falta un Dueño activo y
verificado que pueda conservar el asiento, la conciliación conserva el equipo
para recuperación.

La API aplica los derechos de Gratis a un plan pagado al terminar su cobertura
registrada. Las restricciones administrativas sin fecha de cobertura conservan
los modos de solo lectura o solo exportación que correspondan. La eliminación
pertenece al cierre de cuenta y al proceso de privacidad. El aviso previo y
la recuperación auditada forman parte de la preparación para producción.
[Derechos vigentes](../apps/api/src/planes/derechos.service.ts) · [Cupo de Gratis](../apps/api/src/planes/cupo-usuarios-gratis.service.ts) · [Conservación](../apps/api/src/privacidad/conservacion.controller.ts)

### Captura y reconciliación sin conexión

La captura local dura hasta 72 horas desde la última verificación o hasta el fin de escritura conocido, lo que ocurra primero. Después se conservan la cola y las lecturas autorizadas. Las copias de versiones anteriores recuperan la captura cuando se comprueba el acceso con el servidor. El servidor evalúa la autorización vigente al recibir la cola. Mantener `CAPACIDAD_NO_DISPONIBLE` y `LIMITE_DEL_PLAN`. Si se adopta `SUSCRIPCION_SIN_ESCRITURA`, documentarlo en Problem Details y en el resultado por operación dentro de la respuesta de sync. Guardar la propuesta, explicar la causa y pedir revisión antes de reintentar. Después de renovar, verificar el estado del documento o pago y emitir un nuevo comando vinculado al rechazo definitivo. Un resultado incierto exige consultar o repetir la misma clave hasta aclararlo. La fecha del cliente no concede acceso y el reloj local solo orienta la UI. [Contrato de sync](../packages/shared/src/esquemas/sync.ts) · [Persistencia de resultados](../apps/api/src/sync/sync.service.ts) · [Vista de revisión](../apps/app/src/app/features/sync/revision.component.ts)

La API de sincronización acepta `reemplaza_op_id` cuando el original tuvo un
rechazo definitivo de capacidad o límite y pertenece a la misma empresa y
membresía. El reintento conserva el tipo y el registro. Para cobros y emisiones
también se compara la huella de la captura. PostgreSQL conserva ambos resultados
y admite un solo sucesor por rechazo. La API vuelve a evaluar los derechos al
recibir el reintento.

En **Pendientes por revisar**, **Reenviar** comprueba los derechos y las
referencias vigentes antes de crear el reemplazo. Un envío sin respuesta usa
**Volver a intentar** y conserva su identificador, porque el servidor pudo
haber recibido la primera solicitud.

## 6. Modelo de amenazas de la integración propuesta

Referencias de verificación. [OWASP Top 10:2025](https://top10.owasp.org/2025/) · [OWASP API Security Top 10:2023](https://api-security.owasp.org/editions/2023/en/0x11-t10/) · [ASVS 5.0, nivel 2](https://github.com/OWASP/ASVS/blob/master/5.0/docs_en/OWASP_Application_Security_Verification_Standard_5.0.0_en.csv)

| STRIDE o caso de abuso                                | Mitigación y prueba                                                                                                                                                                               | Categoría y requisito ASVS                                                    | Riesgo residual                                               |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- | ------------------------------------------------------------- |
| Elevación de privilegios y acceso entre empresas      | Verificar autorización específica de operador, origen del tenant y propiedad del recurso. Probar propio y ajeno con los cuatro roles comerciales.                                                 | A01, API1 y API5. V8.2 y V8.3, controles de autorización.                     | Compromiso de un operador legítimo.                           |
| Suplantación del titular o cambio de empresa en curso | Reautenticación reciente asociada a sesión, usuario y empresa. Auditar transferencia y revocar acceso a enlaces nuevos del titular anterior.                                                      | A07 y API2. V6.3 y V8.3, autenticación y autorización de operaciones.         | Cuenta del titular comprometida con su credencial disponible. |
| Manipulación de precio, estado o plan                 | Esquemas estrictos, oferta autorizada por servidor y comparación con importe, moneda y referencia confirmados.                                                                                    | A06 y API3. V2.2 y V2.3, validación y lógica de negocio.                      | Oferta mal configurada por operación.                         |
| Evento falso, repetido o fuera de orden               | Firma conforme al proveedor, límite temporal cuando la firma lo permita, deduplicación y consulta del estado real. Prueba de reintento después de persistir.                                      | A08 y API10. V2.2 y V4.1, validación y seguridad de API.                      | Eventos atrasados o proveedor indisponible.                   |
| Doble cobro, card testing o altas masivas Gratis      | Idempotencia por intento, bloqueo por empresa, límites por negocio y por IP de confianza, controles de fraude del checkout y alertas por volumen anómalo.                                         | A06 y API4/API6. V2.3, lógica de negocio y resistencia al abuso.              | Abuso distribuido entre empresas y redes.                     |
| Repudio o exposición de datos                         | Auditoría de solo agregado con actor, causa, empresa y transición. Redactar cabeceras, cuerpos, secretos y tokens. Alertar por firmas inválidas, eventos acumulados y conciliaciones divergentes. | A09 y API8. V16.2 y V16.3, protección de datos en logs y registro de eventos. | Acceso indebido al sistema de observabilidad.                 |

## 7. Fases y criterios de cierre

La fase 0 está cerrada. Las fases 1 y 2 tienen un piloto implementado para
desarrollo, con confirmación de cobro y cancelación de la renovación probadas
con Stripe simulado. El flujo manual y el piloto comparten el regreso a
Gratis y el cupo de la fase 3. Las fases 3 y 4 incluyen el trabajo restante
de preparación comercial y expansión de la oferta.
Estimaciones en días de trabajo para una persona, sujetas a revisión del equipo.

| Fase                               | Alcance previsto                                                                                             | Aceptación                                                                                                                                                                                  | Esfuerzo y riesgo                                                                         | Reversión                                                                                       |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| 0. Separar operador y Dueño        | Autorización, auditoría y pruebas HTTP del cambio de plan                                                    | Verificado con Dueño denegado para empresa propia y ajena y operador autorizado con auditoría.                                                                                              | Cerrada en `f9e2544`.                                                                     | Deshabilitar el acceso HTTP de operadores por configuración mientras se corrige una incidencia. |
| 1. Acordar reglas y preparar datos | Contratos compartidos, ofertas, mapeos, RLS, hora UTC y suscripciones existentes                             | Los negocios existentes conservan acceso y cuotas. PostgreSQL 17 y 18 admiten el esquema aditivo. Los roles de ingreso y worker solo ejercen sus permisos previstos.                        | 2 a 4 días. Riesgo en vigencia, permisos o datos históricos.                              | Revertir la aplicación y mantener estructuras aditivas sin tráfico de pagos.                    |
| 2. Demo web en pruebas             | Checkout de Inicio mensual, webhook, worker, conciliación, reautenticación y `Plan y uso`                    | Checkout alojado, pago confirmado sin depender de la redirección, duplicados sin doble efecto, renovación simulada y acceso actualizado. Casos de cuenta vencida y aislamiento verificados. | 3 a 6 días. Riesgo de estados incongruentes o bloqueo del webhook.                        | Apagar inicio de pagos y conservar recepción, evidencias y conciliación pendientes.             |
| 3. Preparar producción             | Excedentes, caída a Gratis, recuperación, offline, disputas, cambios de titular, avisos y revisión de tienda | Las pruebas cubren cada transición acordada. Correos, cancelación, reversión y soporte verificados. Aprobaciones comercial, fiscal, privacidad y operación.                                 | 3 a 6 días, más revisiones externas. Riesgo de bloquear negocios o renovar indebidamente. | Detener nuevas ventas, conservar periodos confirmados y conciliar cobros ya iniciados.          |
| 4. Extender oferta                 | Anuales, otros planes, cambios de plan, prorrateo nativo si aplica y cobro diferido                          | Cada modalidad prueba vencimiento, pagos tardíos, transición y conciliación sin duplicidad.                                                                                                 | Separar por modalidad. Riesgo de ampliar combinaciones que soporte deba operar.           | Retirar la oferta para altas nuevas y conservar las obligaciones previas.                       |

## 8. Verificación prevista para la pasarela

- **Jest y supertest.** Firma válida e inválida, cuerpo transformado, repetición, duplicado concurrente, eventos fuera de orden, referencia o monto incorrecto y fallo entre persistencia y encolado. Probar autenticación de rutas y comportamiento de checkout web, incluyendo negocios vencidos, titular anterior y sesión cambiada de empresa.
- **PostgreSQL real.** Usar `pnpm test:db` y ampliar la cobertura existente de roles, políticas, privilegios y aislamiento. Comprobar `ENABLE/FORCE RLS` en tablas nuevas de ambos tipos, ausencia de grants a roles de Supabase y que el rol de ingreso no lea datos de negocio. Verificar el índice de suscripción vigente, carreras entre alta, cambio manual y webhook e intentos simultáneos. [Prueba de base](../scripts/db.integration.mjs) · [Prueba administrativa](../scripts/admin-plan.integration.mjs) · [Script de prueba](../package.json#L33)
- **Vitest y sincronización.** Cobertura de contratos estrictos, catálogo versionado, proyecciones por rol y compatibilidad de códigos con clientes activos. Plan vencido entre captura y envío, cola retenida, reintento seguro tras recuperar acceso y datos que quedan fuera de alcance. [Esquemas compartidos](../packages/shared/src/esquemas/planes.spec.ts) · [Integración sync](../scripts/sync-push.integration.mjs)
- **Playwright y axe.** Dueño titular, otros roles, Android en modo informativo, desconexión, recuperación y exportación. Generar capturas de 375x812, 768x1024 y 1280x800 en ambos temas. [Prueba de Plan y uso](../scripts/plan-ui.e2e.mjs) · [Sistema de diseño](../AGENTS.md)
- **Verificación antes de publicar.** Ejecutar `pnpm lint`, `pnpm typecheck`, `pnpm check:emoji` y las pruebas aplicables. Para la demo usar datos sintéticos, credenciales de prueba y eventos simulados o herramientas oficiales en entorno separado. [Comandos](../package.json)

## Demostración en Dokploy con el sandbox

La PWA y la API funcionan con su configuración de producción y usan Stripe de
prueba. **Ajustes → Plan y uso** muestra un aviso de demostración. Un pago
confirmado por el sandbox activa el plan del negocio de demostración.

1. Aplica las migraciones con el rol `nucleo_migrator`, incluida
   `202612010002_stripe_produccion` y `202612010003_precios_suscripcion`.
   Si la base está vacía, carga primero los catálogos con el procedimiento del
   servidor. [Infraestructura](../infra/README.md)
2. En la API y el worker de Dokploy, usa las variables privadas de la tabla.
   Configura el mismo sandbox en los dos procesos y conserva el sitio en HTTPS.

   | Variable                  | Valor                                            |
   | ------------------------- | ------------------------------------------------ |
   | `NODE_ENV`                | `production`                                     |
   | `APP_ORIGIN`              | Origen HTTPS de la PWA                           |
   | `STRIPE_MODO`             | `prueba`                                         |
   | `STRIPE_API_KEY`          | Clave restringida `rk_test_` del sandbox         |
   | `STRIPE_WEBHOOK_SECRET`   | Secreto `whsec_` del destino de ese sandbox      |
   | `STRIPE_PORTAL_CONFIG_ID` | Configuración `bpc_` del mismo sandbox, opcional |
   | `STRIPE_NUEVAS_ALTAS`     | `false` durante la preparación                   |

3. Desde el repositorio con dependencias instaladas, ejecuta
   `pnpm stripe:publicar-ofertas --desplegado` con `STRIPE_MODO=prueba`,
   `STRIPE_CATALOGO_API_KEY` y `DATABASE_MIGRATION_URL` del migrador en modo
   sesión. La clave de catálogo necesita consultar y escribir Productos y
   Precios. Mantén la conexión del migrador solo en esta operación. El comando
   usa el catálogo de la base desplegada, crea o reutiliza los precios del
   sandbox y publica las seis ofertas versionadas para esa base.
4. Arranca la API y el worker. Comprueba que `/api/v1/health` devuelve 200 y que
   el webhook de Stripe, en formato Snapshot, apunta a
   `https://TU_API/api/v1/facturacion/webhooks/stripe` y recibe las entregas.
   Activa el destino de prueba y después cambia `STRIPE_NUEVAS_ALTAS=true`.
   Usar el destino público requiere un secreto de ese destino. [Webhooks de Stripe](https://docs.stripe.com/webhooks)
5. Con un Dueño verificado y un negocio sintético en Gratis, abre **Plan y uso**.
   Elige un plan, confirma la compra y usa la Visa de prueba
   `4242 4242 4242 4242`, fecha futura y CVC de tres dígitos. Stripe debe
   entregar `invoice.payment_succeeded`. Al volver, verifica el plan y su
   periodicidad. [Tarjetas de prueba](https://docs.stripe.com/testing#cards)

Para pasar a cobros reales, utiliza las credenciales y el webhook de la
cuenta verificada y publica el catálogo con `STRIPE_MODO=produccion`. Usa una
base separada para la demostración si vas a conservarla junto a la operación
comercial. Si reutilizas la base de demostración, concilia y cierra primero
los contratos de prueba. Conserva sus referencias e historial.

## 9. Preparación para producción

1. Inventariar suscripciones manuales, planes de cortesía y negocios sin una suscripción vigente. Mantener plan, cupo y fechas actuales durante el despliegue. Asociar un cliente del proveedor al primer checkout verificado de la empresa. Conciliar cualquier asociación previa antes de crear otra. La activación de pagos requiere una acción explícita del titular.
2. En Dokploy, preparar credenciales separadas por entorno y servicio, redacción en pino y rotación con periodo de transición. Crear roles antes del despliegue. Migrar por Supavisor en modo sesión, puerto 5432. Mantener la API en modo transacción, puerto 6543, sin parámetros de arranque. Las nuevas transacciones empiezan con `fijarSesionUtc`. Comprobar revisión de `health` y registro de `causa.codigoBase` en fallos 500. [Infraestructura](STACK.md) · [Roles y despliegue](../infra/README.md)
3. En Cloudflare, verificar que la ruta de webhook reciba la firma y el cuerpo intactos. Acotar cualquier excepción de Access, WAF o controles de bots a host, método y ruta de ingreso. Verificar que el origen solo acepte tráfico de confianza y que la IP para límites se derive de la cadena de proxies configurada. Aplicar límites específicos para checkout y portal, y verificar que los reintentos legítimos del webhook pasan. [Worker](../cloudflare-worker.ts) · [Proxy de confianza](DECISIONES.md)
4. Para pausar nuevas altas, configura `STRIPE_NUEVAS_ALTAS=false` y reinicia la API. Conserva las claves del proveedor para confirmar pagos en curso y permitir la cancelación de la renovación. Un enlace ya abierto en Stripe conserva su caducidad original. Antes de quitar la pausa, concilia operaciones dudosas y confirma que cada intento anterior quedó cerrado o se puede reutilizar.
5. Compartir con el proveedor solo identificador interno, correo del titular y los datos que su proceso de pago requiera. Definir retención de referencias, eventos, logs y cobros según propósito, disputas, obligaciones y proceso de eliminación. Completar el aviso de privacidad y validar el rol del proveedor. La facturación fiscal de la suscripción necesita resolver quién emite y qué datos pide al negocio, incluido RFC, nombre o razón social, código postal fiscal, régimen y uso del CFDI según corresponda. Confirmar con asesoría antes de vender. El timbrado automatizado queda fuera de esta propuesta. [Documentos actuales](../apps/api/src/auth/registro-defaults.json) · [LFPDPPP](https://www.diputados.gob.mx/LeyesBiblio/pdf/LFPDPPP.pdf)
6. Validar con asesoría la aplicabilidad del artículo 76 Bis de la Ley Federal de Protección al Consumidor y los requisitos vigentes de consentimiento, avisos de renovación y cancelación. Documentar cómo informar monto, frecuencia y fecha de cargos, precio total con impuestos y vigencia del acceso ya pagado. [Decreto del DOF](https://dof.gob.mx/nota_detalle.php?codigo=5775999&fecha=12/12/2025)

## 10. Prueba del checkout con Stripe

En T-SUS.5c, Checkout cobró $230.84 MXN de prueba. Stripe CLI entregó
`invoice.payment_succeeded` y Núcleo respondió HTTP 204. PostgreSQL registró
una sola factura. Se confirmó Inicio y, después de cancelar la renovación
desde la PWA, Stripe y Núcleo conservaron el mismo fin del periodo pagado.
La prueba detectó que la versión de API usada por el SDK rechaza combinar
`status` y `subscription` al listar sesiones. La consulta usa `subscription`
y verifica que la única sesión recibida esté completa.

1. En un sandbox de Stripe, crea un precio recurrente mensual de Inicio en
   MXN, en unidades, con el importe final que quieras probar. El precio de
   la prueba automatizada es $230.84 MXN al mes.
2. En `.env`, configura `STRIPE_API_KEY` con una clave `sk_test_`,
   `STRIPE_INICIO_PRECIO_ID` con el identificador `price_` y
   `STRIPE_INICIO_MONTO_CENTAVOS` con el importe completo en centavos.
   La API compara estos datos con el precio de Stripe antes de abrir Checkout.
3. Conecta Stripe CLI al mismo sandbox que la clave y el precio. Ejecuta el
   siguiente comando, guarda el secreto `whsec_` que muestra en
   `STRIPE_WEBHOOK_SECRET` y conserva abierto el proceso. La firma debe
   corresponder a Stripe CLI para este recorrido local. [Stripe CLI listen](https://docs.stripe.com/cli/listen)

   ```text
   stripe listen --latest --events-from "@self" --events invoice.payment_succeeded,invoice.payment_failed,checkout.session.expired,customer.subscription.updated,customer.subscription.deleted,customer.updated,charge.refunded,refund.created,refund.updated,charge.dispute.closed --forward-to http://127.0.0.1:3000/api/v1/facturacion/webhooks/stripe
   ```

4. Ejecuta `pnpm db:migrate --dev`. Inicia `pnpm dev:api`, `pnpm worker:api`
   y `pnpm dev:app` en terminales separadas y abre `http://localhost:8100`. Con un Dueño
   verificado de un negocio sintético en Gratis, entra a **Plan y uso** desde
   Ajustes, elige **Probar pago de Inicio** y confirma la contraseña.
   Completa Checkout con una tarjeta de prueba de Stripe. [Tarjetas de prueba de Stripe](https://docs.stripe.com/testing)
5. Comprueba que `invoice.payment_succeeded` recibió HTTP 204 en Stripe
   CLI. Al volver a Núcleo, usa **Consultar pago** si la confirmación
   sigue pendiente. Verifica que aparezcan Inicio y el fin del periodo
   pagado en **Plan y uso**.
6. Confirma **Cancelar renovación** en Núcleo. En Stripe, verifica que la
   suscripción esté programada para terminar al final del periodo. En
   Núcleo, comprueba que Inicio y su fecha de vigencia se conservan.

La URL de retorno inicia la consulta. El alta y la renovación se aplican
después de comprobar la firma, la factura, la moneda, el precio y la referencia
del intento. Cada factura se registra una vez en PostgreSQL. Una renovación
sin pago confirmado conserva la fecha del último periodo pagado. Si Stripe
confirma que falló el cobro del siguiente ciclo, Núcleo fija la gracia a partir
del fin pagado y avisa al titular. Las entregas repetidas conservan esa fecha.
Al vencer la gracia se aplican los derechos de Gratis. Un pago tardío confirmado
restaura la cobertura del periodo cobrado. El piloto conserva los intentos con
resultado incierto para conciliarlos antes de abrir otro.
[Eventos de Stripe Billing](https://docs.stripe.com/billing/subscriptions/webhooks#payment-failures)

Para pruebas locales sin una cuenta de Stripe, ejecuta `pnpm build`,
`pnpm db:migrate --test` y
`node --test --test-concurrency=1 scripts/suscripciones-stripe.integration.mjs scripts/suscripciones-stripe.e2e.mjs`.

La bandeja `nucleo_jobs.evento_facturacion_stripe` conserva el identificador,
tipo, referencia y marcas de recepción y procesamiento. La API confirma la
recepción después de persistir el evento. El worker usa un trabajo periódico
de pg-boss para consultar la bandeja y verificar cada objeto con Stripe. Un
reclamo dura 90 segundos y la bandeja reintenta hasta 12 veces con esperas
crecientes de hasta cinco minutos. Se conserva el evento para revisión al
agotar los intentos. El rol de aplicación accede mediante funciones específicas.

### Operar la bandeja en pruebas

- `pnpm stripe:operar estado` devuelve pendientes, reclamos activos,
  intentos agotados y la fecha del pendiente más antiguo. Comprueba la salud
  de la API y que `pnpm worker:api` esté activo si la espera crece.
- `pnpm stripe:operar intento <empresa_id>` indica el identificador, el estado,
  si se registró un Checkout y si lleva más de dos horas pendiente.
  Compara la referencia del intento en Stripe antes de reanudar las altas.
- Para un intento de prueba abandonado, un operador puede llamar a
  `POST /api/v1/admin/conciliar-checkout-sin-cobro` con `empresa_id`,
  `intento_id` y `motivo`. Stripe debe confirmar que la sesión expiró
  sin pago. Si se perdió la referencia, el servidor comprueba el precio
  del sandbox y consulta las sesiones de la ventana del intento una vez que
  pasan dos horas y cinco minutos. Una búsqueda incompleta o una sesión
  abierta o completada mantiene el caso pendiente. [Sesiones de Checkout](https://docs.stripe.com/api/checkout/sessions/list)
- Después de resolver la causa, usa `pnpm stripe:operar reintentar <evt_id>`
  para programar un evento que ya se intentó procesar. La consola respeta
  los reclamos en curso y conserva las entradas completadas.
- Si falta una entrega, usa `pnpm stripe:operar recuperar <evt_id>` para
  recuperar el evento desde el API del sandbox y guardarlo en la misma bandeja.
  El worker verifica el objeto y aplica de nuevo sus reglas de conciliación.
  [Recuperación de entregas de Stripe](https://docs.stripe.com/events/manage-webhook-endpoints#process-undelivered-events)

La consola usa el migrador de PostgreSQL local. Agrega `--test` al final
para usar `nucleo_test`. Para detener altas mientras se investiga una
incidencia, aplica la pausa del paso 4 de la sección 9 y conserva el webhook
y el worker activos. Cuando el problema se deba al secreto de firma, valida
el secreto del destino correcto y prueba una entrega firmada con ese destino.

### Revisar un reembolso o contracargo

1. Un operador de `OPERADORES_PLANES_IDS` consulta
   `GET /api/v1/admin/reversiones-facturacion?empresa_id=<id>`. La lista
   pendiente muestra el cobro, la referencia de Stripe y el fin del periodo.
   Usa `cursor` para la siguiente página o `estado=revisada` para el historial.
2. Verifica la factura y el ajuste en el sandbox. El cierre guarda la
   resolución de conservar la cobertura confirmada, con su fecha original.
   Envía `empresa_id`, `reversion_id` y `motivo` a
   `POST /api/v1/admin/resolver-reversion-facturacion`.
3. Comprueba el caso en el historial y la bitácora. La vigencia sigue su
   calendario normal, incluido el vencimiento si la empresa no renueva.

### Versionar las ofertas

Cada oferta de Stripe guarda el plan, la periodicidad, la moneda, el entorno,
el precio del proveedor y los importes base, de impuesto y total en centavos.
Se cierra la vigencia de una versión antes de publicar otra para la misma
combinación. Los intervalos incluyen el inicio y excluyen el fin, de modo que
dos versiones pueden cambiar a la misma hora sin traslaparse. Los intentos,
contratos y cobros existentes conservan su historial y admiten el vínculo a
la oferta para las compras que la tengan.

El titular de la PWA consulta las versiones vigentes con
`GET /api/v1/empresa/suscripcion/pago/ofertas` y envía el `oferta_id` al
autorizar el pago. Núcleo recupera el importe y la periodicidad de la versión
publicada y los verifica con el precio de Stripe. La confirmación por correo
también queda ligada a esa versión. El intento, el contrato y los cobros de
esa contratación conservan el mismo vínculo. El piloto Inicio mensual sigue
admitiendo la autorización anterior, con su precio de prueba por entorno.
[Consulta de precios de Stripe](https://docs.stripe.com/api/prices/retrieve)

En `nucleo_dev`, con las migraciones aplicadas y la clave local del sandbox,
`pnpm stripe:publicar-ofertas` publica Inicio, Negocio y Crece, mensual y
anual, con los montos del catálogo y la tasa de prueba de IVA. Si los importes
ya coinciden, conserva las versiones y verifica sus precios en Stripe.
Agrega `--verificar` para abrir un Checkout por oferta, comprobar el total
en MXN y expirar de inmediato cada sesión de verificación sin cobrar.
[Precios recurrentes de Stripe](https://docs.stripe.com/api/prices/create)

En la PWA, el titular compara **Mensual** y **Anual** desde **Ajustes >
Plan y uso**. Al elegir una oferta, Núcleo muestra su total con IVA antes de
solicitar la confirmación. Si ya existe un Checkout pendiente, la pantalla
permite continuar esa compra con el importe que se autorizó.

### Cambio de oferta al renovar

El titular con cobertura pagada y renovación activa confirma su identidad y
elige una oferta vigente. Núcleo guarda una solicitud por contrato, ligada a
la sesión, a la versión elegida y al fin de la cobertura pagada. Volver a
confirmar la misma oferta retoma esa solicitud. La preparación conserva el
plan, la vigencia y los cobros registrados.

Núcleo verifica la suscripción y programa dos fases en Stripe. La primera
mantiene el precio hasta el fin pagado. La segunda empieza en esa fecha,
con el precio y la frecuencia elegidos y sin prorrateo. Si se pierde la
respuesta, la misma solicitud recupera el programa confirmado. Cancelar
la renovación retira la fase futura y conserva el fin pagado. Se verificó
con tarjeta de prueba y un reloj de Stripe.
[Programación de suscripciones en Stripe](https://docs.stripe.com/billing/subscriptions/subscription-schedules)

La factura pagada activa la nueva oferta. Stripe puede identificar el primer
cobro del cambio como `subscription_update`. Núcleo lo acepta al confirmar
la versión, el precio completo, el identificador del cambio y la fecha
programada. Si falla ese cobro, la gracia conserva el plan anterior hasta
que se confirme el pago. Las facturas previas mantienen sus precios y
vigencias aunque lleguen después del cambio.

En **Ajustes > Plan y uso**, el titular elige **Elegir otro plan** para
consultar el total con IVA y la fecha en que se aplicará el precio nuevo.
La pantalla permite retomar la solicitud si Stripe tarda en responder y
muestra **Cambio programado** cuando se confirma. **Sincronizar** carga la
oferta vigente cuando ya se acreditó el cobro. La prueba de navegador
incluye seis capturas en claro y oscuro.
[Prueba del cambio de plan](../scripts/suscripciones-cambio.e2e.mjs)

### Actualizar la tarjeta en el sandbox

Para habilitar el portal, crea en el sandbox una configuración con actualización
del método de pago y guarda su identificador en `STRIPE_PORTAL_CONFIG_ID` del
`.env` local. Desactiva el enlace público, los cambios de los datos del cliente
y las opciones de cambiar, pausar o cancelar la suscripción en esa configuración.
Núcleo verifica esas opciones antes de abrir una sesión temporal después de
confirmar al titular. Stripe aloja el formulario de tarjeta.
[Configuración del portal](https://docs.stripe.com/api/customer_portal/configurations/create) · [Flujo de actualización](https://docs.stripe.com/customer-management/portal-deep-links)

Activa la recepción de `customer.updated` en el webhook de prueba. Cuando
cambia el método de pago predeterminado, la bandeja verifica la tarjeta y
el cliente en Stripe y la aplica a la suscripción correcta. El plan, la
vigencia y la cancelación siguen bajo el control de Núcleo. La consola
`stripe:operar recuperar` admite estos eventos para conciliar una entrega
pendiente en pruebas.
[Prioridad de los métodos en una renovación](https://docs.stripe.com/billing/revenue-recovery/smart-retries)

El titular abre **Ajustes > Plan y uso > Actualizar tarjeta**, confirma
su identidad y continúa a Stripe. Al regresar puede consultar la misma
cobertura. El recorrido de navegador se ejecuta con la API y la app
compiladas mediante `node scripts/suscripciones-portal.e2e.mjs --capturas`.
[Prueba del portal](../scripts/suscripciones-portal.e2e.mjs)

### Modalidades que requieren aprobación

Para incorporar prorrateo, el equipo decide cuándo entra el cambio, cómo
aplicar créditos e impuestos y qué cobertura otorgar si falla un cobro
adicional. Para incorporar OXXO o SPEI, define qué planes e intervalos los
aceptan, cuánto dura la orden y cómo resolver un pago recibido después del
vencimiento. El piloto de tarjeta cobra el precio nuevo al renovar.

### Antes de publicar cobros reales

1. El equipo de Núcleo confirma el emisor fiscal, los precios e impuestos
   comerciales y el proceso para emitir CFDI. La revisión fiscal determina
   la información que se solicitará al negocio. [Requisitos fiscales del SAT](https://wwwmat.sat.gob.mx/articulo/99662/articulo-29-a)
2. El equipo aprueba y versiona los términos del cobro recurrente, el
   consentimiento, el aviso de privacidad y la atención de reembolsos y
   disputas. La revisión jurídica confirma la aplicación de los requisitos
   de aviso y cancelación a los clientes de Núcleo. [Decreto del DOF](https://dof.gob.mx/nota_detalle.php?codigo=5775999&fecha=12/12/2025)
3. El equipo confirma cómo distribuirá Android. Mientras decide, la compra
   del sandbox se presenta en la PWA. [Política de pagos de Google Play](https://support.google.com/googleplay/android-developer/answer/9858738)
4. La persona responsable de operar valida las alertas, la conciliación,
   la rotación de secretos y la pausa de nuevas altas en el entorno final.
   Registra responsables y evidencia de los recorridos aprobados.

T-SUS.6hc depende de esas aprobaciones. El catálogo y las ofertas de prueba
pueden operar en el sitio de demostración. La API y el worker seleccionan un
solo modo de Stripe y mantienen las altas pausadas al arrancar en un servidor
de producción, hasta que el operador las active.

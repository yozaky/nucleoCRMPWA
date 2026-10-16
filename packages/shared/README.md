# Paquete compartido

Reglas de negocio reutilizadas por API y app. Se compila en ESM y CommonJS con declaraciones
TypeScript. Importar desde `shared` después de `pnpm --filter shared build`.

## Dinero

`calcularPartida` recibe cantidad, precio, descuento y tasa como texto decimal, junto con
`precio_incluye_iva`. Devuelve importes de dos decimales, cantidad de tres y tasa de cuatro.
`calcularTotales` recalcula cada partida y suma sus valores redondeados; no confía en totales
enviados por un cliente. Usa half-up y rechaza valores que no caben en los campos SQL.

Las tasas son `0.16`, `0.08` y `0`; para exento se usa tasa `0` y `exento: true`.
El descuento es porcentaje de 0 a 100 con hasta cuatro decimales. Su campo SQL necesita
`NUMERIC(7,4)`; `NUMERIC(6,4)` se reserva para tasas fraccionales.
El descuento informativo se redondea por separado, como indica el prompt.

## Identificadores y contacto

- UUID v7 con `crearId`; folios mediante `formatearFolio`, incluidos números grandes.
- `normalizarTelefono` usa México por defecto; también acepta prefijos internacionales explícitos.
- `enlaceWhatsApp` devuelve un enlace codificado; no envía mensajes.
- La validación RFC comprueba estructura y fecha; no consulta inscripción o situación fiscal.
- `formatearImporte` usa BigInt y partes de Intl para conservar exactamente los centavos.
- Los nombres de permisos, capacidades y límites son constantes; los precios y valores de
  planes se obtienen de las tablas de la base.

Verificación: `pnpm --filter shared test`, `pnpm --filter shared typecheck` y
`pnpm --filter shared build`.

## Esquemas y tipos

`ESQUEMAS_ENTIDAD` registra los 61 contratos públicos del modelo. `DatosEntidad<'cliente'>`
infiere el tipo de una entidad. Una prueba compara la cobertura con `docs/MODELO_DATOS.md`.
Las respuestas excluyen hashes de contraseñas y tokens, claves push, secretos MFA y rutas
internas de almacenamiento; los servicios deben seleccionar los campos públicos antes de validarlas.

Las entradas de escritura son objetos estrictos: rechazan campos desconocidos y los
campos que controla el servidor, como empresa, autoría, saldos y totales. Las ediciones de
entidades de negocio exigen `version`. Un PATCH debe combinarse con el registro actual
y validar el resultado antes de persistirlo. El perfil global de usuario no tiene versión
en el modelo; su contrato solo admite nombre, teléfono e idioma.

Los importes y enteros SQL `bigint` viajan como texto para conservar precisión. Los
teléfonos se normalizan a E.164 y los mensajes de validación se configuran en español.
Registro y recuperación rechazan contraseñas comunes sin modificar la contraseña recibida.
Los precios y límites de cada plan continúan siendo datos de la base.

Los contratos transversales incluyen paginación, Problem Details, privacidad y sobres de
sincronización de hasta 50 operaciones. El sobre de sync valida la estructura, la entidad
y el identificador; T3.2 debe validar `datos` con el manejador estricto de cada operación y
comprobar permisos, empresa de sesión y versión. No se debe persistir directamente `datos`.
El JSON se limita a 32 niveles y 10,000 valores por contenido para evitar desbordar la pila.
Las referencias circulares o compartidas en objetos JavaScript se rechazan; JSON recibido
por HTTP no contiene esas referencias.

La validación compartida no sustituye RLS, las llaves foráneas ni las comprobaciones de
permisos, estado, capacidad y saldo dentro de una transacción de la API.

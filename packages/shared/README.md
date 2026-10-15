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

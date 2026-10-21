# Cotizaciones

T6.1 conserva `serie_folio`, creada y sembrada en el registro. Se divide en
persistencia, asignación transaccional de folios, borradores REST, estados/trabajo
de vencimiento y sincronización. El cierre principal requiere todas las partes.

Cotización y partidas tienen RLS forzado, índices por empresa y relaciones
compuestas. La API no elimina físicamente sus filas. Las partidas conservan
descripción, unidad, precio, tasa y condición exenta como copias históricas.
El impuesto admite filas globales o de la misma empresa mediante un trigger.

Importes usan numeric(14,2), cantidades numeric(14,3), tasas numeric(6,4).
El porcentaje de descuento usa numeric(7,4) para admitir 100.0000; es porcentaje
y no la tasa fraccional de IVA. Las restricciones rechazan valores no finitos,
cantidades no positivas y totales inconsistentes. El documento enviado protege
sus datos históricos y sus partidas también desde PostgreSQL.

Verificar persistencia: migrar ambas bases con `pnpm db:migrate` y
`pnpm db:migrate --test`, compilar y ejecutar
`node scripts/cotizaciones-persistencia.integration.mjs`.

`FoliosService.siguiente(tipo)` usa únicamente la empresa del contexto y su serie
canónica ya registrada (COT, PED, NV o REC). Actualiza con `UPDATE ... RETURNING`
en la transacción del documento; un error posterior revierte también el contador.
No crea series ausentes ni reinicia series retiradas o agotadas. Las pruebas de
`node scripts/folios.integration.mjs` cubren veinte transacciones simultáneas,
aislamiento por empresa/tipo, rollback y agotamiento sin pérdida de precisión.

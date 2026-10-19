# Clientes en el dispositivo

T4.4 se entrega por partes: a lista, b alta/edición, c detalle/relaciones y d regresión
completa. La lista está disponible en /clientes, con los permisos y capacidad crm
de la navegación existente. Alta, edición y detalle siguen pendientes.

La pantalla lee IndexedDB mediante DatosDispositivoService y el contexto vigente de
DatosSesion. La sincronización existente descarga los datos; buscar, ordenar, filtrar
y cambiar de página no llama al API. El nombre o teléfono se busca sin acentos y por
palabras, también fuera de la primera página. Se puede combinar con la etapa.

El orden es por nombre o saldo, ascendente o descendente; los empates usan el ID.
Los saldos conservan texto decimal y se comparan con las utilidades compartidas.
Cada consulta recorre el índice de la empresa y retiene hasta 51 resúmenes, entrega
50 y usa la última fila como cursor. No descarga todos los clientes al componente.
El conteo incluye todas las coincidencias de la colección local.

En celular/tableta se muestra una lista virtual CDK de filas de 96 px; desde 992 px,
una tabla semántica con cabecera fija y columnas ordenables. Comparte datos, orden y
paginación. Se muestran iniciales, teléfono, etapa, saldo y el aviso Pendiente de
enviar cuando corresponde. Caja consulta su proyección reducida sin etapa; no se
fabrican datos ausentes. Los saldos son los de la última sincronización.

Cada lectura comprueba contexto y vigencia; al cambiar de sesión se retira la consulta
y se limpia su resultado. Se excluyen bajas, clientes bloqueados y anonimizados.
Hay esqueleto de carga, error recuperable al volver a abrir, vacío y búsqueda sin
resultados. La región virtual recibe foco para recorrerla con teclado; el tamaño de
la lista deja la paginación visible por encima de la navegación inferior.

Verificación:

```text
pnpm build
pnpm e2e:clientes
node scripts/verificar-clientes.mjs --capturas
```

El E2E usa HTTP sintético validado por los contratos y sincronización real del
navegador hacia IndexedDB; no reemplaza el E2E con PostgreSQL de T4.4d. Comprueba 125
clientes, búsqueda por nombre/teléfono, filtros, páginas, orden, teclado, vacío, caja
y consulta con setOffline. Corre axe con reglas WCAG 2.2 AA en seis combinaciones,
sin violaciones graves/críticas. Las capturas están en docs/capturas/T4.4a.

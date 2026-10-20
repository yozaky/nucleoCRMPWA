# Clientes en el dispositivo

T4.4 está completa: a lista, b alta/edición, c detalle/relaciones y d regresión
integral con API/PostgreSQL reales. La lista está disponible en /clientes, con los permisos y capacidad crm
de la navegación existente. Alta, edición, resumen y contactos están disponibles;
direcciones y etiquetas están disponibles debajo de Resumen. Notas, Documentos y
Saldo permiten consulta local según los datos descargados y permisos vigentes.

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

## Alta y edición

/clientes/nuevo y /clientes/:id/editar usan los esquemas compartidos y el repositorio
local. Capturan tipo, nombre, razón social, correo, teléfono/WhatsApp, etapa, crédito
y consentimiento de contacto. Los datos fiscales existentes se conservan al editar.
Teléfonos se normalizan a E.164; importes permanecen como texto con centavos.

Los errores se muestran al salir del campo o intentar guardar. El permiso
clientes.editar, crm y el modo de escritura controlan rutas, botones y comando local;
un vendedor con alcance propio solo edita los clientes a su cargo. El API vuelve a
validar esos derechos y límites al sincronizar. Una sesión activa puede capturar al
perder la red; una sesión restaurada como consulta local conserva su acceso de lectura.

Cada edición conserva versión oficial y revisión local de apertura. Si cambian antes
de guardar, se pide volver a abrir el cliente. Cliente y operación de cola se confirman
en una transacción; un fallo revierte ambos. No se muestra confirmación de envío por
un guardado local: el resultado indica que se enviará cuando haya conexión.

La reapertura de páginas conservadas por Ionic limpia el formulario; una renovación
de sesión con los mismos derechos conserva la captura actual. Cancelar con cambios
pide Descartar cambios explícitamente. La alerta se prepara al entrar al formulario
para poder abrirla sin red; mientras se guarda no se permite salir o editar campos.

```text
node scripts/verificar-formulario-clientes.mjs
node scripts/verificar-formulario-clientes.mjs --capturas
```

Se comprueban alta/edición/búsqueda sin red, errores, teléfono canónico, pendientes,
reapertura, descarte y permisos, con axe en seis combinaciones. Las capturas están en
docs/capturas/T4.4b; T4.4d agrega la regresión con API/PostgreSQL reales.

## Resumen y acciones rápidas

La lista abre /clientes/:id para todos los roles con permiso de consulta. La ficha
observa el cliente local, muestra sus datos y saldo y permite editar solo cuando el
alcance actual lo permite. Caja conserva únicamente nombre, teléfono y saldo,
incluso si hubiese una copia completa en caché. Se revalidan identidad, ámbito,
capacidad y alcance propio; clientes eliminados/bloqueados no se publican.

Llamar usa tel: con el teléfono canónico. Enviar por WhatsApp usa la utilidad
compartida enlaceWhatsApp y abre wa.me; no envía automáticamente mensajes. Se oculta
si no hay número o el cliente no acepta contacto. Los enlaces se comprueban en el
E2E sin abrir aplicaciones ni contactar a nadie.

Al abrir la lista en línea se preparan las vistas del CRM autorizado: ficha y,
solo con permiso de escritura, formulario. Esto permite abrir por primera vez una
ficha tras perder red; los demás módulos siguen diferidos. Si la preparación falla
por conexión, se intenta otra vez al recuperarla. No se descargan datos personales
adicionales ni se consulta el API por abrir la ficha.

```text
node scripts/verificar-ficha-clientes.mjs --capturas
```

El E2E apaga la red antes de la primera navegación al detalle, comprueba resumen,
caja, inexistente, enlaces y axe en seis vistas. Capturas en docs/capturas/T4.4c1.

## Contactos

La pestaña Contactos lista hasta 50 personas por página, con puesto, correo,
teléfono, WhatsApp, contacto principal y estado de envío. Permite alta/edición con
los contratos compartidos y baja lógica con confirmación. Guardar no requiere red:
cliente y contacto conservan sus dependencias de sincronización existentes.
En escritorio usa una tabla semántica con cabecera fija y región enfocada para
recorrerla con teclado; móvil/tableta conservan filas de Ionic.

Cada comando comprueba derechos vigentes, ámbito, padre, propietario y revisión
del contacto. No se puede prestar una ficha de otro cliente para editarla o borrarla.
Caja no accede a estas relaciones; quien tiene consulta sin escritura no ve acciones.

Cambiar de pestaña, salir o cancelar una captura sucia pide Descartar cambios. Los
diálogos se preparan al abrir Contactos para funcionar sin red. Mientras guarda no
se permite salir. Solo hay una acción primaria por pantalla: Nuevo contacto o Guardar
contacto; Editar cliente usa contorno dentro de esta pestaña.

```text
node scripts/verificar-contactos-clientes.mjs --capturas
```

El E2E crea, edita y elimina contactos sin red, confirma/cancela la baja y descarta al
cambiar de pestaña en seis vistas. Axe comprueba el detalle completo sin violaciones
graves/críticas. Capturas en docs/capturas/T4.4c2a. Direcciones/etiquetas están bajo
Resumen; la regresión con API real está en T4.4d.

## Direcciones y etiquetas

Debajo de Resumen se consultan direcciones de entrega/fiscales y etiquetas. Las
direcciones admiten alta, edición y baja lógica con confirmación, código postal de
cinco dígitos como texto y números alfanuméricos. Móvil/tableta usan filas Ionic y
escritorio una tabla semántica. Las capturas sin guardar piden confirmación al salir,
cambiar de pestaña o cancelar; durante el guardado se bloquea la edición.

Las etiquetas se buscan sin acentos, se elige una existente para asignar o se quita
con confirmación. Crear y asignar una nueva exige alcance de edición todos; ambas
operaciones son una transacción local. Repetir un nombre local conocido reutiliza
su etiqueta. Retirar una etiqueta del cliente conserva el catálogo del negocio.
Una asociación oficial retirada se reactiva con su misma identidad y versión. Si
se retiró antes de recibir su versión oficial, debe sincronizarse antes de reasignar,
como establecen los repositorios existentes de T4.2.

Direcciones, etiquetas asignadas y catálogo disponible tienen páginas independientes
de hasta 50 registros. Caja no consulta estas relaciones y quien solo tiene lectura
no ve comandos. Cada operación comprueba padre, ámbito, derechos y revisión actual.
Los campos y las operaciones se envían mediante la sincronización existente.

La preparación de recursos técnicos se comparte entre lista y ficha: también funciona
al abrir una ficha por enlace directo. Renovar una sesión con los mismos derechos no
borra una dirección sin guardar; buscar etiquetas conserva el foco al actualizarse
la consulta local.

```text
node scripts/verificar-direcciones-etiquetas.mjs --capturas
```

El E2E comprueba CRUD sin red, ceros del CP, selección/creación/quita de etiquetas,
descarte, consulta y axe en seis vistas. Incluye renovación tras 15 minutos simulados
con una captura sucia y escritura pausada en búsqueda. Hay doce capturas de direcciones
y etiquetas en docs/capturas/T4.4c2b. API real y cierre global están en T4.4d.

## Notas, documentos y saldo

La ficha completa incorpora Notas, Documentos y Saldo; las cinco pestañas se
desplazan horizontalmente en pantallas pequeñas. Se conserva la confirmación al
cambiar de pestaña con una captura de contacto/dirección/etiqueta sin guardar.
Caja mantiene solo su resumen reducido, que ya incluye saldo.

Notas consulta contenido como texto, marca fijada, fecha en la zona de la empresa
y pendiente de envío. Documentos permite elegir cotizaciones, pedidos o notas de
venta, con folio, fecha civil, estado y total exacto. Móvil/tableta usa filas Ionic;
escritorio, tabla semántica. No muestra costos, notas internas ni partidas. Exige
ventas.ver y el módulo ventas, con alcance propio por vendedor si corresponde;
Contador consulta con su permiso de lectura. Ambas consultas paginan 50 y reinician
el cursor al cambiar pestaña/tipo.

La lista de entidades de la última descarga distingue vacío de datos aún no
disponibles en el dispositivo. En esta fase los endpoints/manejadores de notas y
ventas siguen pendientes en T5.1/T6; la UI no simula una lista vacía ni crea esos
documentos. Los estados de información no descargada ofrecen revisar sincronización.
La consulta local de una sesión restaurada conserva la zona de la empresa, sin
guardar tokens ni datos de contacto adicionales.

Saldo muestra el importe informado por el servidor, crédito y plazo, con deuda,
cero o saldo a favor y aviso de que los pendientes pueden modificarlo. No recalcula
desde documentos locales que podrían estar incompletos. El estado de cuenta y pagos
permanecen en T7.1; aquí no hay acciones de cobro ni exportaciones simuladas.

```text
node scripts/verificar-consulta-cliente.mjs
node scripts/verificar-consulta-cliente.mjs --capturas
```

El E2E consulta sin red, verifica tres tipos de documento, texto seguro, cambio de
segunda página de notas a documentos, restricciones y saldo a favor de un centavo.
Comprueba axe en las tres pestañas para los seis tamaños/temas. Hay dieciocho capturas
en docs/capturas/T4.4c3. Las descargas son sintéticas sobre IndexedDB real del navegador;
la regresión global con API/PostgreSQL reales y capturas finales está en T4.4d.

## Regresión integral con servidor real

```text
pnpm e2e:clientes:real
pnpm e2e:clientes:real --capturas
```

El comando compila y usa el build de producción con NestJS y PostgreSQL en
nucleo_test. Crea cuentas y empresas sintéticas, inicia sesión desde la interfaz y
realiza alta, edición y búsqueda tanto sin red como en línea. Reconectar envía las
operaciones; la prueba verifica registros únicos, versión, autoría, teléfono E.164
y crédito con centavos en SQL. Además captura contacto, dirección con CP 00123 y
número 12B, etiqueta y asociación sin red, y comprueba su persistencia real.

Hay seis recorridos (375x812, 768x1024 y 1280x800 en ambos temas), con axe en lista,
formulario y ficha, acceso por teclado y revisión de desbordamiento. Dieciocho
capturas finales están en docs/capturas/T4.4. Otros tres casos comprueban alcance
propio del vendedor, la proyección reducida de Caja y la consulta sin escritura
de Contador. La fixture elimina exclusivamente las cuentas/empresas de esta prueba.

La espera de IndexedDB usa expect.poll sobre una lectura asíncrona que devuelve un
booleano y exige explícitamente true; después confirma cola vacía y registros SQL.
No se interpreta una promesa como condición verdadera antes de completar el envío.
Las regresiones sintéticas de cada parte siguen cubriendo sus casos de detalle;
las vistas de notas/documentos conservan sus estados de disponibilidad mientras las
API de esas fases aún están pendientes. No se abre WhatsApp ni se envían mensajes.

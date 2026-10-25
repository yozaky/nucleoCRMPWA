# Inventario

T7.4 se entrega por partes a-o; las vistas conservan T7.5. El libro existente
de movimientos y la emisión/cancelación de ventas se conservan.

Los contratos REST usan UUIDv7, cantidades como texto decimal de tres posiciones,
importes de dos y paginación de 50. Existencias y kardex requieren almacén;
el cursor es por producto o movimiento respectivamente. Las entradas, salidas y
mermas reciben cantidad positiva; el servidor asigna el signo. Ajuste recibe el
conteo físico `cantidad_final`, incluido cero, y calcula la diferencia bajo bloqueo.
Cada comando exige motivo. El reverso solo recibe original y motivo, nunca una
cantidad arbitraria. Empresa, actor, fecha, referencias de venta y claves internas
no se aceptan del cuerpo. La respuesta pública omite claves de idempotencia y
permite retirar costos cuando falta `costos.ver`.

La identidad manual usa una clave `manual:` derivada de la cabecera y una huella
privada de comando, actor y captura normalizada. Conserva el conteo solicitado en
ajustes, aunque el delta dependa de la existencia vigente. El libro guarda la huella
en una columna privada opcional e inmutable; los movimientos de ventas existentes
conservan su identidad. Ninguna respuesta pública incorpora la huella.

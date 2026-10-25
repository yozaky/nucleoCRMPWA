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

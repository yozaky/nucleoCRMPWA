import { clienteEtiquetaSchema, type ClienteEtiqueta } from 'shared';
import { BaseLocal } from './base-local.js';
import { ErrorColaSync } from './adaptadores-cola.js';
import type { ContextoLocal, OperacionLocal, RemotoLocal } from './modelos-locales.js';

/** Se invoca dentro de la transacción de confirmación, después de validar todos los resultados. */
export async function adoptarAsociacion(
  base: BaseLocal,
  contexto: ContextoLocal,
  op: OperacionLocal,
  oficial: ClienteEtiqueta,
): Promise<OperacionLocal> {
  if (oficial.id === op.entidad_id) return op;
  if (op.entidad !== 'cliente_etiqueta' || op.tipo !== 'cliente_etiqueta.asignar')
    throw new ErrorColaSync();
  const empresa = contexto.empresa_id;
  const tabla = base.entidad('cliente_etiqueta');
  const destino = await tabla.get([empresa, oficial.id]);
  if (
    destino &&
    (destino.datos.cliente_id !== oficial.cliente_id ||
      destino.datos.etiqueta_id !== oficial.etiqueta_id)
  )
    throw new ErrorColaSync();
  const filas = await base.outbox
    .where('empresa_id')
    .equals(empresa)
    .filter(
      (f) =>
        f.entidad === op.entidad &&
        [op.entidad_id, oficial.id].includes(f.registro_id ?? f.entidad_id),
    )
    .sortBy('orden');
  const otras = filas.filter((f) => f.op_id !== op.op_id);
  for (const fila of otras) {
    if (
      fila.intentos !== 0 ||
      fila.estado === 'sincronizando' ||
      !fila.referencias?.some((r) => r.entidad === 'cliente' && r.id === oficial.cliente_id) ||
      !fila.referencias.some((r) => r.entidad === 'etiqueta' && r.id === oficial.etiqueta_id)
    )
      throw new ErrorColaSync();
  }
  const claves = [op.entidad_id, oficial.id];
  const copias: RemotoLocal[] = [];
  for (const id of claves) {
    const copia = await base.remotos.get([empresa, 'cliente_etiqueta', id]);
    if (copia) copias.push(copia);
  }
  copias.sort(
    (a, b) =>
      b.version - a.version ||
      (b.marca ?? '').localeCompare(a.marca ?? '') ||
      Number(b.accion === 'delete') - Number(a.accion === 'delete'),
  );
  const previa = copias[0];
  if (previa) {
    const referencia =
      previa.asociacion ??
      (previa.accion === 'upsert' ? clienteEtiquetaSchema.parse(previa.datos) : oficial);
    if (
      referencia.cliente_id !== oficial.cliente_id ||
      referencia.etiqueta_id !== oficial.etiqueta_id
    )
      throw new ErrorColaSync();
    await base.remotos.put({
      ...previa,
      id: oficial.id,
      asociacion: { ...referencia, id: oficial.id },
      ...(previa.accion === 'upsert'
        ? { datos: { ...clienteEtiquetaSchema.parse(previa.datos), id: oficial.id } }
        : {}),
    });
  }
  // La operación enviada conserva su sobre original, también cuando quede en conflicto.
  const actual = { ...op, registro_id: oficial.id };
  await base.outbox.put(actual);
  let dependencia = op.op_id;
  for (const fila of otras) {
    await base.outbox.put({
      ...fila,
      entidad_id: oficial.id,
      registro_id: oficial.id,
      depende_de: dependencia,
    });
    dependencia = fila.op_id;
  }
  await tabla.delete([empresa, op.entidad_id]);
  await base.remotos.delete([empresa, 'cliente_etiqueta', op.entidad_id]);
  return actual;
}

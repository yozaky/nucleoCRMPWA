import { crearId } from '../packages/shared/dist/index.js';
import { cliente } from './auth-fixture.mjs';
import { enEmpresa } from './crm-fixture.mjs';
/** @param {Pick<Awaited<ReturnType<import('./crm-fixture.mjs').iniciar>>,'cuenta'>} p @param {import('../packages/shared/dist/index.js').AvisoBandeja['tipo']} tipo @param {string} usuario */
export async function crearAviso(p, tipo = 'sistema', usuario = p.cuenta.usuario_id) {
  const id = crearId();
  await enEmpresa(p.cuenta.id, () =>
    cliente.query(
      "INSERT INTO notificacion(empresa_id,id,usuario_id,tipo,titulo,cuerpo,ref_tipo,ref_id) VALUES($1,$2,$3,$4,'Nombre sintético privado','Importe sintético 123.45','interno',uuidv7())",
      [p.cuenta.id, id, usuario, tipo],
    ),
  );
  return id;
}

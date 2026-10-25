import assert from 'node:assert/strict';
import { test } from 'node:test';
import { comprobanteRespuestaSchema } from '../packages/shared/dist/index.js';
import { cliente } from './auth-fixture.mjs';
import { iniciar, padre, enEmpresa, error } from './crm-fixture.mjs';
import { subirComprobante, pdfSintetico } from './comprobantes-fixture.mjs';
test('subida privada ignora nombre y MIME declarado, registra autor y no filtra rutas', async () => {
  const p = await iniciar(),
    c = await padre(p),
    r = await subirComprobante(
      p.token,
      c,
      pdfSintetico,
      'nombre-sintetico.exe',
      'application/octet-stream',
    );
  assert.equal(r.status, 201, await r.clone().text());
  const f = comprobanteRespuestaSchema.parse(await r.json());
  assert.equal(f.nombre_original, 'comprobante.pdf');
  assert.equal(f.mime, 'application/pdf');
  assert.equal(f.subido_por, p.cuenta.membresia_id);
  assert.equal(f.tamano_bytes, String(pdfSintetico.length));
  assert.equal('ruta_storage' in f, false);
  const filas = await enEmpresa(p.cuenta.id, () =>
    cliente.query(
      "SELECT accion FROM bitacora_auditoria WHERE entidad_tipo='archivo' AND entidad_id=$1",
      [f.id],
    ),
  );
  assert.equal(filas.rows.length, 1);
});
test('contenido falso y tamaño excesivo no crean metadatos', async () => {
  const p = await iniciar(),
    c = await padre(p);
  await error(
    await subirComprobante(
      p.token,
      c,
      Buffer.from('<script>archivo sintético</script>'),
      'falso.pdf',
    ),
    415,
    'VALIDACION',
  );
  await error(
    await subirComprobante(p.token, c, Buffer.alloc(5 * 1024 * 1024 + 1)),
    413,
    'VALIDACION',
  );
  const f = await enEmpresa(p.cuenta.id, () =>
    cliente.query(
      "SELECT count(*)::int n FROM archivo WHERE empresa_id=$1 AND categoria='comprobante'",
      [p.cuenta.id],
    ),
  );
  assert.equal(f.rows[0].n, 0);
});
test('alcance, otra empresa, plan y contador no permiten subir', async () => {
  const a = await iniciar(),
    b = await iniciar(),
    c = await padre(b);
  await error(await subirComprobante(a.token, c), 404, 'NO_ENCONTRADO');
  const v = await iniciar('vendedor'),
    ajeno = await padre(v, false);
  await enEmpresa(v.cuenta.id, () =>
    cliente.query('UPDATE membresia SET puede_cobrar=true WHERE empresa_id=$1', [v.cuenta.id]),
  );
  await error(await subirComprobante(v.token, ajeno), 404, 'NO_ENCONTRADO');
  const contador = await iniciar('contador', 'negocio'),
    cc = await padre(contador);
  await error(await subirComprobante(contador.token, cc), 403, 'SIN_PERMISO');
  await enEmpresa(a.cuenta.id, () =>
    cliente.query("UPDATE suscripcion SET estado='vencida' WHERE empresa_id=$1", [a.cuenta.id]),
  );
  await error(await subirComprobante(a.token, await padre(a)), 403, 'SIN_PERMISO');
});
test('cuota de archivos se comprueba con bytes verificados', async () => {
  const p = await iniciar(),
    c = await padre(p);
  await enEmpresa(p.cuenta.id, () =>
    cliente.query(
      "INSERT INTO suscripcion_ajuste(empresa_id,suscripcion_id,tipo,clave,valor) SELECT $1,id,'limite','archivos_mb',0 FROM suscripcion WHERE empresa_id=$1",
      [p.cuenta.id],
    ),
  );
  await error(await subirComprobante(p.token, c), 403, 'LIMITE_DEL_PLAN');
});

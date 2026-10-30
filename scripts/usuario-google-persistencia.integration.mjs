import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cliente } from './auth-fixture.mjs';

test('usuario permite google_id unico y password_hash opcional', async () => {
  const googleId = `google_test_${Date.now()}`;
  const correo1 = `google1_${Date.now()}@ejemplo.invalid`;
  const correo2 = `google2_${Date.now()}@ejemplo.invalid`;

  // 1. Insertar usuario con google_id y password_hash nulo
  const insercion1 = await cliente.query(
    `INSERT INTO usuario (correo, nombre, google_id, password_hash, correo_verificado_en)
     VALUES ($1, $2, $3, NULL, CURRENT_TIMESTAMP)
     RETURNING id, correo, google_id, password_hash, correo_verificado_en`,
    [correo1, 'Usuario Google 1', googleId],
  );
  assert.equal(insercion1.rowCount, 1);
  const u1 = insercion1.rows[0];
  assert.equal(u1.google_id, googleId);
  assert.equal(u1.password_hash, null);
  assert.ok(u1.correo_verificado_en);

  // 2. Intentar duplicar google_id debe fallar por unicidad (error 23505)
  await assert.rejects(
    async () => {
      await cliente.query(
        `INSERT INTO usuario (correo, nombre, google_id, password_hash)
         VALUES ($1, $2, $3, NULL)`,
        [correo2, 'Usuario Google Duplicado', googleId],
      );
    },
    (/** @type {any} */ err) => {
      assert.equal(err.code, '23505');
      return true;
    },
  );

  // 3. Varios usuarios con google_id nulo son permitidos
  const correo3 = `singoogle1_${Date.now()}@ejemplo.invalid`;
  const correo4 = `singoogle2_${Date.now()}@ejemplo.invalid`;
  const insercion3 = await cliente.query(
    `INSERT INTO usuario (correo, nombre, google_id, password_hash)
     VALUES ($1, $2, NULL, 'hash_sintetico_1')
     RETURNING id, google_id`,
    [correo3, 'Sin Google 1'],
  );
  const insercion4 = await cliente.query(
    `INSERT INTO usuario (correo, nombre, google_id, password_hash)
     VALUES ($1, $2, NULL, 'hash_sintetico_2')
     RETURNING id, google_id`,
    [correo4, 'Sin Google 2'],
  );
  assert.equal(insercion3.rowCount, 1);
  assert.equal(insercion4.rowCount, 1);

  // 4. Limpieza de usuarios sintéticos creados
  await cliente.query('DELETE FROM usuario WHERE id = ANY($1::uuid[])', [
    [u1.id, insercion3.rows[0].id, insercion4.rows[0].id],
  ]);
});

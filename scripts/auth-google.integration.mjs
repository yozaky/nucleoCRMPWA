import assert from 'node:assert/strict';
import { test } from 'node:test';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { RAIZ_REPOSITORIO } from './db-local.mjs';
import { cliente, origen, post, proveedoresPrueba, cuentaVerificada } from './auth-fixture.mjs';

const nativa = { 'X-Client': 'native' };

// Cargar la clase GoogleTokenVerifier compilada para sobreescribirla en las pruebas
/** @type {typeof import('../apps/api/src/auth/google-auth.service.js')} */
const authGoogleModulo = await import(
  pathToFileURL(path.join(RAIZ_REPOSITORIO, 'apps/api/dist/auth/google-auth.service.js')).href
);
/** @type {typeof import('../apps/api/src/common/problem-details.filter.js')} */
const problemModulo = await import(
  pathToFileURL(path.join(RAIZ_REPOSITORIO, 'apps/api/dist/common/problem-details.filter.js')).href
);

/** @type {import('../apps/api/src/auth/google-auth.service.js').GoogleTokenInfo} */
let infoRetornada = {
  sub: 'sub_dummy',
  email: 'dummy@ejemplo.invalid',
  email_verified: true,
  name: 'Dummy',
};

const verifierSimulado = {
  async verificar(/** @type {string} */ token) {
    if (token.startsWith('token_rechazado_')) {
      throw new problemModulo.ProblemException(
        401,
        'NO_AUTENTICADO',
        'El token de Google no es válido o ha expirado.',
      );
    }
    return infoRetornada;
  },
  async intercambiarCodigo() {
    return infoRetornada;
  },
};

proveedoresPrueba.set(authGoogleModulo.GoogleTokenVerifier, verifierSimulado);

test('flujo integral de autenticacion con Google OAuth2', async () => {
  const googleUid = `google_sub_${Date.now()}`;
  const correoGoogle = `google_${Date.now()}@ejemplo.invalid`;
  const nombreGoogle = 'Usuario Google Integral';

  infoRetornada = {
    sub: googleUid,
    email: correoGoogle,
    email_verified: true,
    name: nombreGoogle,
  };

  const tokenValido1 = 'token_valido_1_'.padEnd(120, 'x');
  const tokenVinculacion = 'token_vinculacion_'.padEnd(120, 'y');
  const tokenRechazado = 'token_rechazado_'.padEnd(120, 'z');

  try {
    // 1. Registro e inicio de sesión de usuario nuevo con Google
    const resLogin1 = await post('google', { id_token: tokenValido1 }, nativa);
    assert.equal(resLogin1.status, 200);
    const tokens1 = await resLogin1.json();
    assert.ok(tokens1.access_token);
    assert.ok(tokens1.refresh_token);
    assert.equal(tokens1.token_type, 'Bearer');

    // Comprobar datos en PostgreSQL: usuario creado sin contraseña y con correo verificado
    const filasUsuario = await cliente.query(
      'SELECT id, correo, google_id, password_hash, correo_verificado_en FROM usuario WHERE google_id = $1',
      [googleUid],
    );
    assert.equal(filasUsuario.rowCount, 1);
    const u1 = filasUsuario.rows[0];
    assert.equal(u1.correo, correoGoogle);
    assert.equal(u1.google_id, googleUid);
    assert.equal(u1.password_hash, null);
    assert.ok(u1.correo_verificado_en);

    // Comprobar /me con el token obtenido
    const resMe = await fetch(`${origen.replace('/auth', '/me')}`, {
      headers: { Authorization: `Bearer ${tokens1.access_token}` },
    });
    assert.equal(resMe.status, 200);
    const me = await resMe.json();
    assert.equal(me.usuario.correo, correoGoogle);
    assert.equal(me.membresia.rol, 'dueno');
    assert.equal(me.empresa.nombre_comercial, 'Mi Negocio');

    // 2. Segundo inicio de sesión con la misma identidad: reutiliza el mismo usuario
    const resLogin2 = await post('google', { id_token: tokenValido1 }, nativa);
    assert.equal(resLogin2.status, 200);
    const tokens2 = await resLogin2.json();
    assert.ok(tokens2.access_token);
    assert.notEqual(tokens2.access_token, tokens1.access_token);

    const filasReconteo = await cliente.query(
      'SELECT count(*)::int as total FROM usuario WHERE google_id = $1',
      [googleUid],
    );
    assert.equal(filasReconteo.rows[0].total, 1);

    // 3. Vinculación de cuenta existente por correo:
    // Creamos usuario previo con contraseña y correo_verificado
    const datosPrevios = await cuentaVerificada();
    const googleUidVinculado = `google_vinculado_${Date.now()}`;
    infoRetornada = {
      sub: googleUidVinculado,
      email: datosPrevios.correo,
      email_verified: true,
      name: datosPrevios.nombre,
    };

    const resVinculacion = await post('google', { id_token: tokenVinculacion }, nativa);
    assert.equal(resVinculacion.status, 200);
    const tokensVinculados = await resVinculacion.json();
    assert.ok(tokensVinculados.access_token);

    const filaVinculada = await cliente.query(
      'SELECT id, google_id, password_hash FROM usuario WHERE correo = $1',
      [datosPrevios.correo],
    );
    assert.equal(filaVinculada.rows[0].google_id, googleUidVinculado);
    assert.ok(filaVinculada.rows[0].password_hash); // Conserva su contraseña previa

    // 4. Token rechazado responde 401
    const resRechazado = await post('google', { id_token: tokenRechazado }, nativa);
    assert.equal(resRechazado.status, 401);
  } finally {
    proveedoresPrueba.delete(authGoogleModulo.GoogleTokenVerifier);
  }
});

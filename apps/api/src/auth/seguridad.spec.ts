import { describe, expect, it } from '@jest/globals';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { parseOptions } from '@node-rs/argon2';
import type { EntornoApi } from '../config/entorno.js';
import { validarEntorno } from '../config/entorno.js';
import { AccessTokenService, crearTokenOpaco, PasswordService, resumirToken } from './seguridad.js';

const secreto = 'ab'.repeat(32);
const identidad = {
  usuario_id: '0199ab00-0000-7000-8000-000000000001',
  empresa_id: '0199ab00-0000-7000-8000-000000000002',
  membresia_id: '0199ab00-0000-7000-8000-000000000003',
  rol: 'dueno' as const,
};
const sesionId = '0199ab00-0000-7000-8000-000000000004';
const servicio = new AccessTokenService(
  new ConfigService<EntornoApi, true>(validarEntorno({ JWT_ACCESS_SECRET: secreto })),
);

describe('seguridad de contraseñas y tokens', () => {
  it('usa Argon2id con sal independiente, 64 MiB, tres pasadas y salida de 256 bits', async () => {
    const passwords = new PasswordService();
    const password = 'Clave sintética de prueba 42';
    const uno = await passwords.crear(password);
    const dos = await passwords.crear(password);
    expect(uno).not.toBe(dos);
    expect(parseOptions(uno)).toMatchObject({
      algorithm: 2,
      memoryCost: 65_536,
      timeCost: 3,
      parallelism: 1,
      outputLen: 32,
    });
    expect(await passwords.comprobar(uno, password)).toBe(true);
    expect(await passwords.comprobar(uno, password + 'otra')).toBe(false);
    expect(await passwords.comprobar(uno, 'corta')).toBe(false);
    expect(await passwords.comprobar('hash inválido', password)).toBe(false);
    await expect(passwords.crear('password123')).rejects.toThrow();
  });

  it('crea tokens distintos de 256 bits y resúmenes SHA-256 sin guardar el original', () => {
    const tokens = Array.from({ length: 100 }, crearTokenOpaco);
    expect(new Set(tokens.map(({ token }) => token)).size).toBe(100);
    for (const { token, hash } of tokens) {
      expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(Buffer.from(token, 'base64url')).toHaveLength(32);
      expect(hash).toMatch(/^[a-f0-9]{64}$/);
      expect(resumirToken(token)).toBe(hash);
    }
  });

  it('firma quince minutos, verifica el emisor/destinatario y devuelve solo la identidad', async () => {
    const token = await servicio.crear(identidad, sesionId);
    const resultado = await servicio.verificar(token);
    expect(resultado).toEqual({ identidad, sesion_id: sesionId });
    expect(Object.isFrozen(resultado.identidad)).toBe(true);
    const claims = new JwtService().decode<{ iat: number; exp: number }>(token);
    expect(claims.exp - claims.iat).toBe(900);
  });

  it.each([
    { exp: 1 },
    { iat: Math.floor(Date.now() / 1000) + 600 },
    { emp: 'empresa-invalida' },
    { rol: 'administrador' },
    { aud: 'otra-app' },
    { iss: 'otro-emisor' },
    { exp: Math.floor(Date.now() / 1000) + 3600 },
    { correo: 'sintetico@example.invalid' },
  ])('rechaza claims inválidos aun con firma correcta: %j', async (cambios) => {
    const token = await new JwtService().signAsync(
      {
        sub: identidad.usuario_id,
        emp: identidad.empresa_id,
        mem: identidad.membresia_id,
        rol: identidad.rol,
        sid: sesionId,
        iat: Math.floor(Date.now() / 1000),
        exp: Math.floor(Date.now() / 1000) + 900,
        iss: 'nucleo-api',
        aud: 'nucleo-app',
        ...cambios,
      },
      { secret: Buffer.from(secreto, 'hex'), algorithm: 'HS256' },
    );
    await expect(servicio.verificar(token)).rejects.toThrow('La sesión venció o no es válida.');
  });

  it('rechaza firma ajena, algoritmo distinto, token sin firma y datos malformados', async () => {
    const token = await servicio.crear(identidad, sesionId);
    const [cabecera, contenido] = token.split('.');
    for (const entrada of ['invalido', `${cabecera}.${contenido}.`, `${token}modificado`]) {
      await expect(servicio.verificar(entrada)).rejects.toThrow('La sesión venció o no es válida.');
    }
    for (const algorithm of ['HS256', 'HS512'] as const) {
      const falso = await new JwtService().signAsync(
        { sub: identidad.usuario_id },
        {
          secret: algorithm === 'HS256' ? 'otra llave sintética' : Buffer.from(secreto, 'hex'),
          algorithm,
        },
      );
      await expect(servicio.verificar(falso)).rejects.toThrow('La sesión venció o no es válida.');
    }
  });

  it('no usa una llave predeterminada cuando falta configuración', async () => {
    const sinLlave = new AccessTokenService(
      new ConfigService<EntornoApi, true>(validarEntorno({})),
    );
    await expect(sinLlave.crear(identidad, sesionId)).rejects.toThrow(
      'Configura JWT_ACCESS_SECRET',
    );
    await expect(sinLlave.verificar('invalido')).rejects.toThrow('Configura JWT_ACCESS_SECRET');
  });
});

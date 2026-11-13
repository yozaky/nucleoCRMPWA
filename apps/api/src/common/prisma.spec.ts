import { describe, expect, it, jest } from '@jest/globals';
import { ConfigService } from '@nestjs/config';
import { validarEntorno } from '../config/entorno.js';
import { crearClientePrisma, PrismaService } from './prisma.js';

const conexion = 'postgresql://nucleo_app:password-sintetico@localhost:5432/nucleo_test';

describe('conexión de Prisma', () => {
  it.each([
    conexion.replace('nucleo_app', 'postgres'),
    conexion.replace('nucleo_app', 'nucleo_migrator'),
    conexion.replace('password-sintetico', ''),
    `${conexion}?user=postgres`,
    'secreto-sintetico-invalido',
  ])('rechaza conexiones incompatibles sin imprimirlas', (valor) => {
    expect(() => crearClientePrisma(valor)).toThrow(
      'Configura DATABASE_URL con el rol nucleo_app y una base de Núcleo.',
    );
    expect(() => validarEntorno({ DATABASE_URL: valor })).toThrow(
      'Configuración de entorno inválida en: DATABASE_URL.',
    );
  });

  it('acepta la conexión del pooler de Supabase (puerto 6543, base /postgres)', () => {
    const pooler =
      'postgresql://nucleo_app.abcdefghij:password-sintetico@aws-0-region.pooler.supabase.com:6543/postgres';
    expect(() => crearClientePrisma(pooler)).not.toThrow();
    expect(validarEntorno({ DATABASE_URL: pooler }).DATABASE_URL).toBe(pooler);
  });

  it('prohíbe que el entorno de pruebas use la base de desarrollo', () => {
    expect(() =>
      validarEntorno({
        NODE_ENV: 'test',
        DATABASE_URL: conexion.replace('/nucleo_test', '/nucleo_dev'),
      }),
    ).toThrow('Configuración de entorno inválida en: DATABASE_URL.');
  });

  it('crea un solo cliente por contexto y cierra el pool al destruirlo', async () => {
    const servicio = new PrismaService(
      new ConfigService(validarEntorno({ NODE_ENV: 'test', DATABASE_URL: conexion })),
    );
    const cliente = servicio.cliente;
    expect(servicio.cliente).toBe(cliente);
    const cerrar = jest.spyOn(cliente, '$disconnect').mockResolvedValue(undefined);
    await servicio.onModuleDestroy();
    expect(cerrar).toHaveBeenCalledTimes(1);
  });

  it('permite iniciar health sin conexión y falla de forma explícita al pedir datos', async () => {
    const servicio = new PrismaService(new ConfigService(validarEntorno({ NODE_ENV: 'test' })));
    expect(() => servicio.cliente).toThrow('Falta DATABASE_URL para acceder a los datos.');
    await expect(servicio.onModuleDestroy()).resolves.toBeUndefined();
  });
});

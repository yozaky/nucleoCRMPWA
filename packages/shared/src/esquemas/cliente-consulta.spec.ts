import { describe, expect, it } from 'vitest';
import { crearId } from '../formatos.js';
import { clienteConsultaSchema, clienteCrearSchema, clienteSchema } from './crm-catalogo.js';

describe('proyección de consulta de clientes', () => {
  const datos = {
    id: crearId(),
    nombre: 'Cliente sintético',
    telefono: null,
    saldo_cache: '-0.01',
  };
  it('conserva únicamente nombre, teléfono y saldo con id', () => {
    expect(clienteConsultaSchema.parse(datos)).toEqual(datos);
    expect(clienteConsultaSchema.parse({ ...datos, telefono: '55 1234 5678' }).telefono).toBe(
      '+525512345678',
    );
  });
  it('no admite campos privados ni sirve para crear o editar un cliente completo', () => {
    expect(
      clienteConsultaSchema.safeParse({ ...datos, correo: 'sintetico@example.test' }).success,
    ).toBe(false);
    expect(clienteSchema.safeParse(datos).success).toBe(false);
    expect(clienteCrearSchema.safeParse(datos).success).toBe(false);
  });
  it('rechaza números con decimales y exige todos sus campos', () => {
    expect(clienteConsultaSchema.safeParse({ ...datos, saldo_cache: -0.01 }).success).toBe(false);
    expect(clienteConsultaSchema.safeParse({ ...datos, telefono: undefined }).success).toBe(false);
  });
});

import { describe, expect, it } from 'vitest';
import {
  usuarioMembresiaActualizarEntradaSchema,
  usuariosConsultaSchema,
  usuarioMembresiaRespuestaSchema,
} from './usuarios.js';

const id = '0199ab00-0000-7000-8000-000000000001';
describe('contratos de administración de membresías', () => {
  it('exige versión y un cambio definido de membresía', () => {
    for (const valor of [
      { version: 1 },
      { version: 1, rol: undefined },
      { rol: 'vendedor' },
      { version: 0, estado: 'activa' },
    ])
      expect(usuarioMembresiaActualizarEntradaSchema.safeParse(valor).success).toBe(false);
    expect(
      usuarioMembresiaActualizarEntradaSchema.parse({
        version: 1,
        rol: 'vendedor',
        puede_cobrar: true,
      }),
    ).toEqual({ version: 1, rol: 'vendedor', puede_cobrar: true });
  });
  it('rechaza empresa, perfil global y estados que requieren invitación', () => {
    for (const extra of [
      { empresa_id: id },
      { usuario_id: id },
      { correo: 'persona@ejemplo.invalid' },
      { password: 'secreto-sintetico' },
      { estado: 'invitada' },
    ])
      expect(
        usuarioMembresiaActualizarEntradaSchema.safeParse({ version: 1, rol: 'vendedor', ...extra })
          .success,
      ).toBe(false);
  });
  it('valida cursor por identidad y el filtro de estado', () => {
    expect(usuariosConsultaSchema.parse({ limit: '1', cursor: id, estado: 'activa' }).limit).toBe(
      1,
    );
    for (const valor of [{ cursor: 'ajeno' }, { empresa_id: id }, { estado: 'no-valido' }])
      expect(usuariosConsultaSchema.safeParse(valor).success).toBe(false);
  });
  it('la respuesta no admite hashes ni campos globales de control', () => {
    const respuesta = {
      id,
      estado: 'activa',
      alcance_datos: 'todos',
      puede_cobrar: false,
      version: 1,
      desde: '2026-10-16T18:00:00Z',
      hasta: null,
      rol: 'dueno',
      usuario: { id, nombre: 'Persona sintética', correo: 'persona@ejemplo.invalid' },
    };
    expect(usuarioMembresiaRespuestaSchema.safeParse(respuesta).success).toBe(true);
    expect(
      usuarioMembresiaRespuestaSchema.safeParse({
        ...respuesta,
        usuario: { ...respuesta.usuario, password_hash: 'no-publicable' },
      }).success,
    ).toBe(false);
  });
});

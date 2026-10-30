import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import * as identidad from './identidad.js';

const id = '0192e6f0-7c00-7000-8000-000000000001';
const fecha = '2026-10-15T12:00:00.000Z';
const comunes = {
  id,
  empresa_id: id,
  creado_en: fecha,
  actualizado_en: fecha,
  creado_por: null,
  actualizado_por: null,
  version: 1,
  eliminado_en: null,
};
const token = 'token-sintetico-de-prueba-sin-valor-real-1234';
const password = 'Frase sintética de pruebas 42';

describe('respuestas de registro sin secretos', () => {
  it('el perfil de sesión admite solo datos públicos propios, empresa y permisos', () => {
    const datos = {
      usuario: {
        id,
        nombre: 'Persona sintética',
        correo: 'persona@ejemplo.invalid',
        telefono: null,
        idioma: 'es-MX',
      },
      empresa: {
        id,
        nombre_comercial: 'Empresa sintética',
        zona_horaria: 'America/Mexico_City',
        moneda: 'MXN',
        permite_stock_negativo: true,
      },
      membresia: { id, rol: 'dueno', alcance_datos: 'todos' },
      permisos: [{ clave: 'clientes.ver', alcance: 'todos' }],
    };
    expect(identidad.authMeRespuestaSchema.safeParse(datos).success).toBe(true);
    expect(
      identidad.authMeRespuestaSchema.safeParse({
        ...datos,
        usuario: { ...datos.usuario, telefono: '+525555550123' },
      }).success,
    ).toBe(true);
    expect(
      identidad.authMeRespuestaSchema.safeParse({
        ...datos,
        usuario: { ...datos.usuario, telefono: '55 5555 0123' },
      }).success,
    ).toBe(false);
    expect(
      identidad.authMeRespuestaSchema.safeParse({
        ...datos,
        usuario: { ...datos.usuario, password_hash: 'hash-sintetico' },
      }).success,
    ).toBe(false);
    expect(
      identidad.authMeRespuestaSchema.safeParse({ ...datos, refresh_token: token }).success,
    ).toBe(false);
  });
  it('acepta el mensaje público y rechaza campos de credenciales', () => {
    expect(identidad.authMensajeRespuestaSchema.parse({ mensaje: 'Revisa tu correo.' })).toEqual({
      mensaje: 'Revisa tu correo.',
    });
    expect(
      identidad.authMensajeRespuestaSchema.safeParse({
        mensaje: 'Revisa tu correo.',
        refresh_token: token,
      }).success,
    ).toBe(false);
  });

  it('exige versiones, textos y la identificación explícita del borrador', () => {
    const documento = {
      version: '2026-10-borrador',
      contenido: 'BORRADOR: requiere revisión de un abogado',
    };
    const datos = {
      borrador: true,
      terminos: documento,
      encargo: documento,
      aviso_privacidad: {
        version: documento.version,
        integral: documento.contenido,
        simplificado: documento.contenido,
      },
    };
    expect(identidad.documentosRegistroRespuestaSchema.safeParse(datos).success).toBe(true);
    expect(
      identidad.documentosRegistroRespuestaSchema.safeParse({ ...datos, borrador: false }).success,
    ).toBe(false);
    expect(
      identidad.documentosRegistroRespuestaSchema.safeParse({
        ...datos,
        aviso_privacidad: { ...datos.aviso_privacidad, integral: '' },
      }).success,
    ).toBe(false);
  });
});
const registro = {
  correo: 'PERSONA@ejemplo.invalid',
  password,
  nombre: 'Persona de prueba',
  nombre_empresa: 'Negocio sintético',
  acepta_terminos: true,
  terminos_version: '2026-10-borrador',
  acepta_aviso_privacidad: true,
  aviso_privacidad_version: '2026-10-borrador',
};

const entidades: Array<{
  nombre: string;
  esquema: z.ZodType;
  datos: Record<string, unknown>;
  secretos?: string[];
}> = [
  {
    nombre: 'usuario',
    esquema: identidad.usuarioSchema,
    datos: {
      id,
      correo: 'persona@ejemplo.invalid',
      correo_verificado_en: null,
      nombre: 'Persona sintética',
      telefono: null,
      idioma: 'es-MX',
      estado: 'activo',
      intentos_fallidos: 0,
      bloqueado_hasta: null,
      ultimo_acceso_en: null,
      creado_en: fecha,
      actualizado_en: fecha,
    },
    secretos: ['password_hash'],
  },
  {
    nombre: 'empresa',
    esquema: identidad.empresaSchema,
    datos: {
      id,
      slug: 'negocio-de-prueba',
      nombre_comercial: 'Negocio sintético',
      razon_social: null,
      rfc: null,
      regimen_fiscal: null,
      cp_fiscal: null,
      telefono: null,
      correo: null,
      logo_archivo_id: null,
      zona_horaria: 'America/Mexico_City',
      moneda: 'MXN',
      permite_stock_negativo: true,
      estado: 'activa',
      terminos_version: null,
      terminos_aceptados_en: null,
      creado_en: fecha,
      actualizado_en: fecha,
    },
  },
  {
    nombre: 'rol',
    esquema: identidad.rolSchema,
    datos: { id, empresa_id: null, clave: 'dueno', nombre: 'Dueño', es_sistema: true },
  },
  {
    nombre: 'permiso',
    esquema: identidad.permisoSchema,
    datos: { clave: 'clientes.ver', modulo: 'clientes', descripcion: 'Consultar clientes' },
  },
  {
    nombre: 'rol_permiso',
    esquema: identidad.rolPermisoSchema,
    datos: { rol_id: id, permiso_clave: 'clientes.ver', alcance: 'todos' },
  },
  {
    nombre: 'membresia',
    esquema: identidad.membresiaSchema,
    datos: {
      ...comunes,
      usuario_id: id,
      rol_id: id,
      estado: 'activa',
      alcance_datos: 'todos',
      desde: fecha,
      puede_cobrar: false,
      hasta: null,
    },
  },
  {
    nombre: 'invitacion',
    esquema: identidad.invitacionSchema,
    datos: {
      ...comunes,
      correo: 'persona@ejemplo.invalid',
      rol_id: id,
      expira_en: fecha,
      aceptada_en: null,
      invitada_por: id,
    },
    secretos: ['token_hash'],
  },
  {
    nombre: 'sesion',
    esquema: identidad.sesionSchema,
    datos: {
      id,
      usuario_id: id,
      empresa_id: id,
      dispositivo_id: null,
      familia_id: id,
      expira_en: fecha,
      revocada_en: null,
      ip_truncada: null,
      user_agent: null,
      creado_en: fecha,
    },
    secretos: ['refresh_hash', 'refresh_token'],
  },
  {
    nombre: 'dispositivo',
    esquema: identidad.dispositivoSchema,
    datos: {
      id,
      usuario_id: id,
      plataforma: 'web',
      nombre: null,
      version_app: null,
      ultimo_sync_en: null,
    },
  },
  {
    nombre: 'push_suscripcion',
    esquema: identidad.pushSuscripcionSchema,
    datos: { id, dispositivo_id: id, tipo: 'webpush', activa: true },
    secretos: ['endpoint_o_token', 'claves'],
  },
  {
    nombre: 'mfa_metodo',
    esquema: identidad.mfaMetodoSchema,
    datos: { id, usuario_id: id, tipo: 'totp', confirmado_en: null },
    secretos: ['secreto_cifrado'],
  },
  {
    nombre: 'plan',
    esquema: identidad.planSchema,
    datos: {
      id,
      clave: 'inicio',
      nombre: 'Inicio',
      precio_mensual_mxn: '199.00',
      precio_anual_mxn: '1990.00',
      dias_prueba: 0,
      visible: true,
      orden: 1,
    },
  },
  {
    nombre: 'capacidad',
    esquema: identidad.capacidadSchema,
    datos: { clave: 'crm', tipo: 'modulo', nombre: 'CRM', descripcion: null },
  },
  {
    nombre: 'plan_capacidad',
    esquema: identidad.planCapacidadSchema,
    datos: { plan_id: id, capacidad_clave: 'crm' },
  },
  {
    nombre: 'plan_limite',
    esquema: identidad.planLimiteSchema,
    datos: { plan_id: id, limite_clave: 'clientes', valor: null },
  },
  {
    nombre: 'suscripcion',
    esquema: identidad.suscripcionSchema,
    datos: {
      ...comunes,
      plan_id: id,
      estado: 'activa',
      periodicidad: 'mensual',
      inicio_en: fecha,
      periodo_actual_fin: null,
      gracia_hasta: null,
      cancelar_al_final: false,
      proveedor_pago: 'manual',
      referencia_externa: null,
    },
  },
  {
    nombre: 'suscripcion_ajuste',
    esquema: identidad.suscripcionAjusteSchema,
    datos: {
      ...comunes,
      suscripcion_id: id,
      tipo: 'limite',
      clave: 'clientes',
      valor: 100,
      activo: true,
      vigente_hasta: null,
      motivo: null,
    },
  },
  {
    nombre: 'cobro_suscripcion',
    esquema: identidad.cobroSuscripcionSchema,
    datos: {
      ...comunes,
      suscripcion_id: id,
      monto: '199.00',
      moneda: 'MXN',
      estado: 'pendiente',
      proveedor: null,
      referencia_externa: null,
      periodo_inicio: null,
      periodo_fin: null,
      pagado_en: null,
    },
  },
  {
    nombre: 'uso_empresa',
    esquema: identidad.usoEmpresaSchema,
    datos: { ...comunes, limite_clave: 'archivos_mb', periodo: '2026-10', valor: '12.50' },
  },
];

describe('entidades públicas de identidad y suscripción', () => {
  it.each(entidades)(
    '$nombre exige una fila completa y rechaza campos extra',
    ({ esquema, datos }) => {
      expect(esquema.safeParse(datos).success).toBe(true);
      expect(esquema.safeParse({ ...datos, campo_inventado: true }).success).toBe(false);
      for (const campo of Object.keys(datos)) {
        const incompleta = { ...datos };
        delete incompleta[campo];
        expect(esquema.safeParse(incompleta).success, `No debe omitir ${campo}`).toBe(false);
      }
    },
  );

  it('ninguna respuesta pública permite secretos internos', () => {
    for (const { esquema, datos, secretos = [] } of entidades) {
      for (const campo of secretos) {
        expect(esquema.safeParse({ ...datos, [campo]: 'contenido-sintetico' }).success).toBe(false);
      }
    }
  });

  it('acepta nulos explícitos y exige UUID v7 para identificadores', () => {
    expect(
      identidad.planLimiteSchema.parse({ plan_id: id, limite_clave: 'clientes', valor: null })
        .valor,
    ).toBeNull();
    expect(
      identidad.planLimiteSchema.safeParse({
        plan_id: '550e8400-e29b-41d4-a716-446655440000',
        limite_clave: 'clientes',
        valor: null,
      }).success,
    ).toBe(false);
    expect(
      identidad.rolSchema.safeParse({
        id,
        empresa_id: id,
        clave: 'vendedor',
        nombre: 'Vendedor',
        es_sistema: false,
      }).success,
    ).toBe(true);
  });

  it('rechaza incoherencias entre capacidad, límite y su tipo', () => {
    expect(
      identidad.capacidadSchema.safeParse({
        clave: 'crm',
        tipo: 'funcion',
        nombre: 'CRM',
        descripcion: null,
      }).success,
    ).toBe(false);
    expect(
      identidad.capacidadSchema.safeParse({
        clave: 'panel',
        tipo: 'funcion',
        nombre: 'Panel',
        descripcion: null,
      }).success,
    ).toBe(true);
    expect(
      identidad.suscripcionAjusteSchema.safeParse({
        ...comunes,
        suscripcion_id: id,
        tipo: 'capacidad',
        clave: 'clientes',
        valor: 1,
        activo: true,
        vigente_hasta: null,
        motivo: null,
      }).success,
    ).toBe(false);
    expect(
      identidad.suscripcionAjusteSchema.safeParse({
        ...comunes,
        suscripcion_id: id,
        tipo: 'limite',
        clave: 'clientes',
        valor: -10,
        activo: true,
        vigente_hasta: null,
        motivo: null,
      }).success,
    ).toBe(true);
  });

  it('protege formatos de dinero, fecha y periodo de uso', () => {
    const uso = { ...comunes, limite_clave: 'archivos_mb', periodo: 'total', valor: '12.50' };
    expect(identidad.usoEmpresaSchema.safeParse(uso).success).toBe(true);
    for (const periodo of ['2026-00', '2026-13', '26-10', '2026-10-01']) {
      expect(identidad.usoEmpresaSchema.safeParse({ ...uso, periodo }).success).toBe(false);
    }
    for (const valor of [12.5, '1e5', '1000000000000.00', '-1.00']) {
      expect(identidad.usoEmpresaSchema.safeParse({ ...uso, valor }).success).toBe(false);
    }
    expect(
      identidad.usoEmpresaSchema.safeParse({ ...uso, actualizado_en: '2026-02-30T12:00:00Z' })
        .success,
    ).toBe(false);
  });
});

describe('entradas de cuenta, invitaciones y perfil', () => {
  it('selecciona membresías con transporte de refresh y pagina solo entradas acotadas', () => {
    expect(identidad.cambiarEmpresaEntradaSchema.parse({ membresia_id: id })).toEqual({
      membresia_id: id,
    });
    expect(
      identidad.cambiarEmpresaEntradaSchema.parse({ membresia_id: id, refresh_token: token }),
    ).toEqual({ membresia_id: id, refresh_token: token });
    expect(identidad.authEmpresasEntradaSchema.parse({})).toEqual({ limit: 50 });
    for (const entrada of [
      { limit: 0 },
      { limit: 51 },
      { limit: 1.5 },
      { limit: '1' },
      { cursor: 'otra-empresa' },
      { empresa_id: id },
      { usuario_id: id },
    ])
      expect(identidad.authEmpresasEntradaSchema.safeParse(entrada).success).toBe(false);
    expect(
      identidad.cambiarEmpresaEntradaSchema.safeParse({ membresia_id: id, empresa_id: id }).success,
    ).toBe(false);
  });

  it('la selección de empresas no expone el perfil global ni secretos de sesión', () => {
    const opcion = {
      membresia_id: id,
      empresa: { id, nombre_comercial: 'Negocio sintético' },
      rol: 'vendedor',
      actual: false,
    };
    const respuesta = { datos: [opcion], siguiente_cursor: null };
    expect(identidad.authEmpresasRespuestaSchema.safeParse(respuesta).success).toBe(true);
    for (const clave of ['correo', 'password_hash', 'refresh_token', 'usuario_id'])
      expect(
        identidad.authEmpresasRespuestaSchema.safeParse({
          ...respuesta,
          datos: [{ ...opcion, [clave]: token }],
        }).success,
      ).toBe(false);
    expect(
      identidad.authEmpresasRespuestaSchema.safeParse({
        datos: Array(51).fill(opcion),
        siguiente_cursor: null,
      }).success,
    ).toBe(false);
  });

  const aceptacion = {
    token,
    password,
    acepta_terminos: true,
    terminos_version: registro.terminos_version,
    acepta_aviso_privacidad: true,
    aviso_privacidad_version: registro.aviso_privacidad_version,
  };
  it('registra datos mínimos y aceptación expresa de ambas versiones', () => {
    expect(identidad.registroEntradaSchema.parse(registro).correo).toBe('persona@ejemplo.invalid');
    for (const campo of ['acepta_terminos', 'acepta_aviso_privacidad']) {
      expect(
        identidad.registroEntradaSchema.safeParse({ ...registro, [campo]: false }).success,
      ).toBe(false);
      expect(
        identidad.registroEntradaSchema.safeParse({ ...registro, [campo]: 'true' }).success,
      ).toBe(false);
    }
    for (const campo of ['terminos_version', 'aviso_privacidad_version']) {
      expect(identidad.registroEntradaSchema.safeParse({ ...registro, [campo]: ' ' }).success).toBe(
        false,
      );
    }
  });

  it('rechaza contraseñas comunes, cortas o extensas sin modificar las válidas', () => {
    for (const invalida of [
      'corta',
      '1234567890',
      'PASSWORD123',
      'contraseña123',
      'aaaaaaaaaa',
      'a'.repeat(129),
    ]) {
      expect(
        identidad.registroEntradaSchema.safeParse({ ...registro, password: invalida }).success,
      ).toBe(false);
      expect(
        identidad.restablecerPasswordEntradaSchema.safeParse({ token, password: invalida }).success,
      ).toBe(false);
    }
    expect(identidad.passwordEntradaSchema.parse(` ${password} `)).toBe(` ${password} `);
  });

  it('valida tokens sintéticos y admite cookie PWA o cuerpo nativo al renovar', () => {
    expect(identidad.refreshEntradaSchema.safeParse({}).success).toBe(true);
    expect(identidad.refreshEntradaSchema.safeParse({ refresh_token: token }).success).toBe(true);
    expect(
      identidad.loginEntradaSchema.safeParse({ correo: registro.correo, password }).success,
    ).toBe(true);
    expect(
      identidad.olvidePasswordEntradaSchema.safeParse({ correo: registro.correo }).success,
    ).toBe(true);
    expect(identidad.verificarCorreoEntradaSchema.safeParse({ token }).success).toBe(true);
    expect(identidad.verificarCorreoEntradaSchema.safeParse({ token: 'corto' }).success).toBe(
      false,
    );
    expect(identidad.invitacionAceptarEntradaSchema.safeParse(aceptacion).success).toBe(true);
    for (const datos of [
      { ...aceptacion, token: 'corto' },
      { token },
      { ...aceptacion, acepta_terminos: false },
      { ...aceptacion, acepta_aviso_privacidad: false },
    ])
      expect(identidad.invitacionAceptarEntradaSchema.safeParse(datos).success).toBe(false);
    expect(identidad.restablecerPasswordEntradaSchema.safeParse({ token, password }).success).toBe(
      true,
    );
  });

  it('rechaza selección arbitraria de empresa y elevación de permisos en entradas', () => {
    const entradas: Array<[z.ZodType, Record<string, unknown>]> = [
      [identidad.registroEntradaSchema, registro],
      [identidad.loginEntradaSchema, { correo: registro.correo, password }],
      [identidad.refreshEntradaSchema, {}],
      [identidad.olvidePasswordEntradaSchema, { correo: registro.correo }],
      [identidad.restablecerPasswordEntradaSchema, { token, password }],
      [identidad.verificarCorreoEntradaSchema, { token }],
      [identidad.cambiarEmpresaEntradaSchema, { membresia_id: id }],
      [identidad.invitacionCrearEntradaSchema, { correo: registro.correo, rol: 'vendedor' }],
      [identidad.invitacionAceptarEntradaSchema, aceptacion],
      [identidad.usuarioPerfilActualizarEntradaSchema, { nombre: 'Nombre sintético' }],
    ];
    for (const [esquema, entrada] of entradas) {
      expect(esquema.safeParse(entrada).success).toBe(true);
      for (const campo of ['empresa_id', 'usuario_id', 'es_admin', 'password_hash']) {
        expect(esquema.safeParse({ ...entrada, [campo]: id }).success).toBe(false);
      }
    }
    for (const rol of ['dueno', 'admin', 'sistema']) {
      expect(
        identidad.invitacionCrearEntradaSchema.safeParse({ correo: registro.correo, rol }).success,
      ).toBe(false);
    }
  });

  it('actualiza el perfil sin correo, permisos ni campos inexistentes de concurrencia', () => {
    expect(identidad.usuarioPerfilActualizarEntradaSchema.parse({ telefono: null })).toEqual({
      telefono: null,
    });
    expect(
      identidad.usuarioPerfilActualizarEntradaSchema.parse({ telefono: '5512345678' }).telefono,
    ).toBe('+525512345678');
    for (const entrada of [
      {},
      { nombre: undefined },
      { nombre: 'Persona', version: 1 },
      { correo: 'otro@ejemplo.invalid' },
      { rol: 'dueno' },
      { estado: 'activo' },
    ]) {
      expect(identidad.usuarioPerfilActualizarEntradaSchema.safeParse(entrada).success).toBe(false);
    }
  });

  describe('autenticación con Google OAuth2', () => {
    it('acepta id_token, code o ambos y rechaza ninguno', () => {
      expect(
        identidad.googleAuthEntradaSchema.safeParse({ id_token: 'a'.repeat(100) }).success,
      ).toBe(true);
      expect(
        identidad.googleAuthEntradaSchema.safeParse({ code: 'code_de_prueba_123' }).success,
      ).toBe(true);
      expect(identidad.googleAuthEntradaSchema.safeParse({}).success).toBe(false);
      expect(
        identidad.googleAuthEntradaSchema.safeParse({
          id_token: 'a'.repeat(100),
          code: 'code_de_prueba_123',
        }).success,
      ).toBe(true);
    });

    it('valida longitudes límites de id_token y code', () => {
      expect(
        identidad.googleAuthEntradaSchema.safeParse({ id_token: 'a'.repeat(99) }).success,
      ).toBe(false);
      expect(
        identidad.googleAuthEntradaSchema.safeParse({ id_token: 'a'.repeat(4097) }).success,
      ).toBe(false);
      expect(identidad.googleAuthEntradaSchema.safeParse({ code: 'a'.repeat(9) }).success).toBe(
        false,
      );
      expect(identidad.googleAuthEntradaSchema.safeParse({ code: 'a'.repeat(1025) }).success).toBe(
        false,
      );
    });

    it('rechaza campos desconocidos o no autorizados', () => {
      const resultado = identidad.googleAuthEntradaSchema.safeParse({
        id_token: 'a'.repeat(100),
        client_secret: 'secreto_no_permitido',
      });
      expect(resultado.success).toBe(false);
    });
  });
});

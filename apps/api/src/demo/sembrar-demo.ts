import { randomBytes } from 'node:crypto';
import type { INestApplicationContext } from '@nestjs/common';
import { correoSchema, crearId, fechaCalendarioEmpresa } from 'shared';
import { PasswordService } from '../auth/seguridad.js';
import registro from '../auth/registro-defaults.json';
import { BitacoraService } from '../common/bitacora.service.js';
import { fijarSesionUtc, PrismaService } from '../common/prisma.js';
import { TenantContext } from '../common/tenant-context.js';
import type { Prisma, PrismaClient } from '../generated/prisma/client.js';
import { PanelService } from '../panel/panel.service.js';
import { sembrarCatalogoDemo, sembrarCrmDemo } from './demo-catalogo-crm.js';
import {
  auditoriaDemo,
  ErrorDemo,
  ETAPA_TURNO_DEMO,
  iniciarEtapaDemo,
  TIEMPO_CARGA_PRODUCCION_MS,
  type InformarDemo,
} from './demo-contexto.js';
import { AMPLIACION_RECIENTE, ampliarDemoReciente } from './demo-reciente.js';
import { AMPLIACION_FOTOS, sembrarFotosDemo } from './demo-fotos.js';
import { sembrarVentasDemo } from './demo-ventas.js';
import { vincularCotizacionesDemo } from './demo-vinculos.js';

const NOMBRE_DEMO = 'Suministros Horizonte (demo)';
const ZONA_DEMO = 'America/Mexico_City';
const seleccionCuenta = { id: true, correo: true, estado: true, correo_verificado_en: true };

type CuentaDemo = Prisma.UsuarioGetPayload<{ select: typeof seleccionCuenta }>;

function validarCuentaDemo(usuario: CuentaDemo | null): asserts usuario is CuentaDemo {
  if (!usuario) throw new ErrorDemo('El correo indicado no está registrado en esta base.');
  if (usuario.estado !== 'activo' || !usuario.correo_verificado_en) {
    throw new ErrorDemo('La cuenta debe estar activa y tener el correo verificado.');
  }
}

async function buscarDemo(db: Prisma.TransactionClient, usuario_id: string, slug: string) {
  const accesos = await db.accesoMembresia.findMany({
    where: { usuario_id },
    select: { empresa_id: true },
  });
  for (const acceso of accesos) {
    await db.$queryRaw`SELECT set_config('app.empresa_id', ${acceso.empresa_id}, true)`;
    const empresa = await db.empresa.findFirst({
      where: { id: acceso.empresa_id, slug },
      select: { id: true, nombre_comercial: true },
    });
    if (empresa) return empresa;
  }
  return null;
}

async function prepararEmpresa(
  db: Prisma.TransactionClient,
  usuario_id: string,
  slug: string,
  ahora: Date,
) {
  const empresa_id = crearId();
  const membresia_id = crearId();
  await db.$queryRaw`SELECT set_config('app.empresa_id', ${empresa_id}, true)`;
  const roles = await db.rol.findMany({
    where: { empresa_id: null, es_sistema: true },
    select: { id: true, clave: true },
  });
  const plan = await db.plan.findUnique({ where: { clave: 'crece' }, select: { id: true } });
  const rolDueno = roles.find((rol) => rol.clave === 'dueno');
  if (!rolDueno || !plan) throw new ErrorDemo('Faltan catálogos. Ejecuta pnpm db:seed.');

  await db.empresa.create({
    data: {
      id: empresa_id,
      slug,
      nombre_comercial: NOMBRE_DEMO,
      zona_horaria: ZONA_DEMO,
      permite_stock_negativo: false,
    },
  });
  const autor = { empresa_id, creado_por: membresia_id };
  await db.membresia.create({
    data: { ...autor, id: membresia_id, usuario_id, rol_id: rolDueno.id, desde: ahora },
  });
  await db.suscripcion.create({
    data: {
      ...autor,
      plan_id: plan.id,
      estado: 'activa',
      periodicidad: 'mensual',
      inicio_en: ahora,
    },
  });
  for (const [clave, nombre] of [
    ['vendedor', 'Ventas de demostración'],
    ['caja_almacen', 'Caja y almacén de demostración'],
    ['contador', 'Contabilidad de demostración'],
  ] as const) {
    const rol = roles.find((r) => r.clave === clave);
    if (!rol) throw new ErrorDemo('Faltan roles del sistema. Ejecuta pnpm db:seed.');
    const integrante = await db.usuario.create({
      data: { nombre, correo: `${clave}.${empresa_id}@example.test` },
      select: { id: true },
    });
    await db.membresia.create({
      data: { ...autor, usuario_id: integrante.id, rol_id: rol.id, desde: ahora },
    });
  }
  await db.almacen.create({ data: { ...autor, ...registro.almacen } });
  await db.serieFolio.createMany({
    data: registro.series.map((serie) => ({ ...autor, ...serie })),
  });
  await db.pipelineEtapa.createMany({
    data: registro.etapas.map((etapa) => ({ ...autor, ...etapa })),
  });
  await db.plantillaMensaje.createMany({
    data: registro.plantillas.map((plantilla) => ({ ...autor, ...plantilla })),
  });
  await db.usoEmpresa.createMany({
    data: ['usuarios', 'clientes', 'productos', 'archivos_mb'].map((limite_clave) => ({
      ...autor,
      limite_clave,
      periodo: 'total',
      valor: limite_clave === 'usuarios' ? '4' : '0',
    })),
  });
  return { empresa_id, membresia_id, usuario_id, rol: 'dueno' as const };
}

export async function sembrarDemoEnTransaccion(
  app: INestApplicationContext,
  db: Prisma.TransactionClient,
  correoEntrada: string,
  crearCuenta: boolean,
  informar?: InformarDemo,
) {
  const correo = correoSchema.parse(correoEntrada);
  if (crearCuenta && !correo.endsWith('@example.test')) {
    throw new ErrorDemo('La opción --crear-cuenta requiere un correo @example.test.');
  }
  const tenant = app.get(TenantContext);
  await fijarSesionUtc(db);
  // Comparte el bloqueo del registro para resolver el correo antes de crear una cuenta.
  informar?.(ETAPA_TURNO_DEMO, 2);
  const [reloj] = await db.$queryRaw<{ ahora: Date }[]>`
    SELECT now() AS ahora FROM pg_advisory_xact_lock(185318, hashtext(${correo}))`;
  if (!reloj) throw new ErrorDemo('No se pudo obtener la fecha de la base.');
  const { ahora } = reloj;
  informar?.('Buscando la cuenta y su negocio de demostración', 3);
  let usuario = await db.usuario.findUnique({ where: { correo }, select: seleccionCuenta });
  let clave: string | undefined;
  if (!usuario && crearCuenta) {
    clave = randomBytes(18).toString('base64url');
    usuario = await db.usuario.create({
      data: {
        correo,
        nombre: 'Cuenta de demostración',
        correo_verificado_en: ahora,
        password_hash: await app.get(PasswordService).crear(clave),
      },
      select: seleccionCuenta,
    });
  }
  validarCuentaDemo(usuario);
  const slug = `demo-${usuario.id}`;
  const existente = await buscarDemo(db, usuario.id, slug);
  const hoy = fechaCalendarioEmpresa(ahora, ZONA_DEMO);
  if (existente) {
    const cargas = await db.bitacoraAuditoria.findMany({
      where: {
        empresa_id: existente.id,
        entidad_id: existente.id,
        entidad_tipo: { in: [AMPLIACION_RECIENTE, AMPLIACION_FOTOS] },
        accion: 'crear',
      },
      select: { entidad_tipo: true },
    });
    const ampliar = !cargas.some((carga) => carga.entidad_tipo === AMPLIACION_RECIENTE);
    const agregarFotos = !cargas.some((carga) => carga.entidad_tipo === AMPLIACION_FOTOS);
    const membresia = await db.membresia.findFirst({
      where: {
        empresa_id: existente.id,
        usuario_id: usuario.id,
        estado: 'activa',
        eliminado_en: null,
        rol: { is: { empresa_id: null, es_sistema: true, clave: 'dueno' } },
      },
      select: { id: true },
    });
    if (!membresia) throw new ErrorDemo('La cuenta debe ser dueña activa de la demo existente.');
    const { fotos, vinculos } = await tenant.ejecutarEnTransaccion(
      {
        empresa_id: existente.id,
        usuario_id: usuario.id,
        membresia_id: membresia.id,
        rol: 'dueno',
      },
      db,
      async () => {
        let porcentaje = 5;
        if (ampliar) {
          const hasta = agregarFotos ? 70 : 93;
          await ampliarDemoReciente(
            app,
            tenant,
            hoy,
            iniciarEtapaDemo(
              informar,
              'Agregando ventas y movimientos recientes',
              porcentaje,
              hasta,
            ),
          );
          porcentaje = hasta;
        }
        informar?.('Vinculando cotizaciones con oportunidades', porcentaje);
        const vinculos = await vincularCotizacionesDemo(app, tenant);
        const fotos = agregarFotos
          ? await sembrarFotosDemo(
              app,
              tenant,
              iniciarEtapaDemo(
                informar,
                'Guardando las fotos de los productos',
                porcentaje + 5,
                98,
              ),
            )
          : 0;
        return { fotos, vinculos };
      },
    );
    return {
      ...existente,
      correo: usuario.correo,
      nueva: false as const,
      ampliada: ampliar,
      fotos,
      vinculos,
    };
  }
  informar?.('Preparando el negocio de demostración', 5);
  const identidad = await prepararEmpresa(db, usuario.id, slug, ahora);
  const { panel, fotos, vinculos } = await tenant.ejecutarEnTransaccion(identidad, db, async () => {
    await app
      .get(BitacoraService)
      .registrar(
        { accion: 'crear', entidad_tipo: 'empresa', entidad_id: identidad.empresa_id },
        auditoriaDemo,
      );
    const clientes = await sembrarCrmDemo(
      app,
      tenant,
      hoy,
      iniciarEtapaDemo(informar, 'Cargando clientes y seguimiento', 7, 23),
    );
    const catalogo = await sembrarCatalogoDemo(
      app,
      tenant,
      hoy,
      iniciarEtapaDemo(informar, 'Cargando productos e inventario inicial', 23, 50),
    );
    await sembrarVentasDemo(
      app,
      tenant,
      hoy,
      clientes,
      catalogo,
      iniciarEtapaDemo(informar, 'Cargando cotizaciones, ventas y cobros', 50, 77),
    );
    await ampliarDemoReciente(
      app,
      tenant,
      hoy,
      iniciarEtapaDemo(informar, 'Agregando ventas y movimientos recientes', 77, 92),
    );
    const fotos = await sembrarFotosDemo(
      app,
      tenant,
      iniciarEtapaDemo(informar, 'Guardando las fotos de los productos', 92, 98),
    );
    informar?.('Calculando el resumen del negocio', 98);
    const vinculos = await db.cotizacion.count({
      where: { empresa_id: identidad.empresa_id, oportunidad_id: { not: null } },
    });
    return { panel: await app.get(PanelService).resumen(), fotos, vinculos };
  });
  return {
    id: identidad.empresa_id,
    nombre_comercial: NOMBRE_DEMO,
    correo: usuario.correo,
    nueva: true as const,
    clave,
    panel,
    fotos,
    vinculos,
  };
}

export async function sembrarDemo(
  app: INestApplicationContext,
  correo: string,
  crearCuenta: boolean,
) {
  return app.get(PrismaService).cliente.$transaction(
    async (db) => {
      const [conexion] = await db.$queryRaw<{ base: string; rol: string }[]>`
        SELECT current_database() AS base, current_user AS rol`;
      if (conexion?.base !== 'nucleo_dev' || conexion.rol !== 'nucleo_app') {
        throw new ErrorDemo('La carga requiere la base nucleo_dev con el rol nucleo_app.');
      }
      return sembrarDemoEnTransaccion(app, db, correo, crearCuenta);
    },
    { maxWait: 5000, timeout: 120_000, isolationLevel: 'ReadCommitted' },
  );
}

async function verificarConexionDemoProduccion(db: Prisma.TransactionClient): Promise<void> {
  await db.$executeRaw`SET LOCAL statement_timeout = '15s'`;
  const [conexion] = await db.$queryRaw<
    { base: string; rol: string; aislamiento: boolean | null; migracion_demo: boolean }[]
  >`
    SELECT current_database() AS base, current_user AS rol,
      row_security_active(to_regclass('public.empresa'))
        AND row_security_active(to_regclass('public.cliente')) AS aislamiento,
      to_regprocedure('public.es_vinculo_demo_inicial(uuid,uuid,uuid)') IS NOT NULL AS migracion_demo`;
  // Supavisor recibe nucleo_app.<ref> en la URL y abre la sesión como nucleo_app.
  if (conexion?.rol !== 'nucleo_app' || !['nucleo_prod', 'postgres'].includes(conexion.base)) {
    throw new ErrorDemo(
      'La carga de producción requiere nucleo_prod o la base postgres de Supabase con el rol nucleo_app y RLS activo.',
    );
  }
  if (!conexion.migracion_demo || conexion.aislamiento === null) {
    throw new ErrorDemo(
      'Aplica las migraciones de la API, incluida 202612010001_vinculos_demo_existente.',
    );
  }
  if (!conexion.aislamiento)
    throw new ErrorDemo('La carga requiere RLS activo en empresa y cliente.');
}

export async function verificarDemoProduccion(cliente: PrismaClient, correo: string) {
  await cliente.$transaction(
    async (db) => {
      await db.$executeRaw`SET TRANSACTION READ ONLY`;
      await verificarConexionDemoProduccion(db);
      const usuario = await db.usuario.findUnique({ where: { correo }, select: seleccionCuenta });
      validarCuentaDemo(usuario);
    },
    { maxWait: 10_000, timeout: 25_000 },
  );
}

export async function sembrarDemoProduccion(
  app: INestApplicationContext,
  cliente: PrismaClient,
  correo: string,
  informar?: InformarDemo,
) {
  const demo = await cliente.$transaction(
    async (db) => {
      await verificarConexionDemoProduccion(db);
      const demo = await sembrarDemoEnTransaccion(app, db, correo, false, informar);
      informar?.('Confirmando la transacción en PostgreSQL', 99);
      return demo;
    },
    { maxWait: 10_000, timeout: TIEMPO_CARGA_PRODUCCION_MS, isolationLevel: 'ReadCommitted' },
  );
  informar?.('Carga confirmada en PostgreSQL', 100);
  return demo;
}

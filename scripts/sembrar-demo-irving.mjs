import { createHash } from 'node:crypto';
import pg from 'pg';
import { hash } from '../apps/api/node_modules/@node-rs/argon2/index.js';
import registro from '../apps/api/src/auth/registro-defaults.json' with { type: 'json' };
import { crearId } from '../packages/shared/dist/index.js';
import { cargarEntornoLocal, validarUrlLocal } from './db-local.mjs';

function generarHashSha256(cadena) {
  return createHash('sha256').update(cadena).digest('hex');
}

export async function sembrarDatosDemoIrving() {
  const urlConexion = process.env.DATABASE_MIGRATION_URL || process.env.DATABASE_URL;
  let connectionString;

  if (urlConexion) {
    connectionString = urlConexion;
  } else {
    const entorno = await cargarEntornoLocal();
    const url = validarUrlLocal(entorno.DATABASE_ADMIN_URL, 'postgres', 'postgres');
    url.pathname = '/nucleo_dev';
    connectionString = url.href;
  }

  const cliente = new pg.Client({
    connectionString,
    connectionTimeoutMillis: 10000,
    statement_timeout: 60_000,
  });

  await cliente.connect();

  try {
    await cliente.query('BEGIN');

    // 1. Localizar al usuario por correo
    const correoUsuario = 'irvingzamdelfin@gmail.com';
    const usuarioRes = await cliente.query(
      'SELECT id, nombre, correo, password_hash FROM usuario WHERE correo = $1',
      [correoUsuario],
    );

    if (usuarioRes.rows.length === 0) {
      throw new Error(`El usuario con correo ${correoUsuario} no existe en nucleo_dev.`);
    }

    const usuarioDueno = usuarioRes.rows[0];

    // Actualizar teléfono e idioma del dueño si faltaban
    await cliente.query(
      "UPDATE usuario SET telefono = '+525512345678', idioma = 'es-MX', correo_verificado_en = COALESCE(correo_verificado_en, clock_timestamp()) WHERE id = $1",
      [usuarioDueno.id],
    );

    // 2. Obtener catálogos necesarios
    const planRes = await cliente.query("SELECT id FROM plan WHERE clave = 'crece'");
    const planId = planRes.rows[0]?.id;
    if (!planId) throw new Error('No se encontró el plan crece.');

    const rolesRes = await cliente.query(
      'SELECT id, clave FROM rol WHERE empresa_id IS NULL AND es_sistema = true',
    );
    const rolesMap = Object.fromEntries(rolesRes.rows.map((r) => [r.clave, r.id]));

    const impuestosRes = await cliente.query(
      'SELECT id, clave, tasa FROM impuesto WHERE empresa_id IS NULL',
    );
    const impuestosMap = Object.fromEntries(impuestosRes.rows.map((i) => [i.clave, i]));

    const unidadesRes = await cliente.query('SELECT id, clave_sat FROM unidad_medida');
    const unidadesMap = Object.fromEntries(unidadesRes.rows.map((u) => [u.clave_sat, u.id]));

    const avisoRes = await cliente.query(
      "SELECT id FROM aviso_privacidad_version WHERE empresa_id IS NULL AND tipo = 'integral' AND vigente_hasta IS NULL LIMIT 1",
    );
    const avisoId = avisoRes.rows[0]?.id;

    // 3. Revisar si ya existía una empresa previa de demo para limpiarla o reutilizarla
    const empresaSlug = 'suministros-zamora';
    const empresaExistenteRes = await cliente.query('SELECT id FROM empresa WHERE slug = $1', [
      empresaSlug,
    ]);

    let empresaId = empresaExistenteRes.rows[0]?.id;
    if (empresaId) {
      console.log(
        `Limpiando datos previos de la empresa existente ${empresaSlug} (${empresaId})...`,
      );
      await cliente.query("SELECT set_config('app.empresa_id', $1, true)", [empresaId]);

      // Borrar registros dependientes en orden
      await cliente.query('DELETE FROM bitacora_auditoria WHERE empresa_id = $1', [empresaId]);
      await cliente.query('DELETE FROM sesion WHERE empresa_id = $1', [empresaId]);
      await cliente.query('DELETE FROM notificacion WHERE empresa_id = $1', [empresaId]);
      await cliente.query('DELETE FROM recordatorio_cobro WHERE empresa_id = $1', [empresaId]);
      await cliente.query('DELETE FROM pago_aplicacion WHERE empresa_id = $1', [empresaId]);
      await cliente.query('DELETE FROM pago WHERE empresa_id = $1', [empresaId]);
      await cliente.query('DELETE FROM nota_venta_partida WHERE empresa_id = $1', [empresaId]);
      await cliente.query('DELETE FROM nota_venta WHERE empresa_id = $1', [empresaId]);
      await cliente.query('DELETE FROM pedido_partida WHERE empresa_id = $1', [empresaId]);
      await cliente.query('DELETE FROM pedido WHERE empresa_id = $1', [empresaId]);
      await cliente.query('DELETE FROM cotizacion_partida WHERE empresa_id = $1', [empresaId]);
      await cliente.query('DELETE FROM cotizacion WHERE empresa_id = $1', [empresaId]);
      await cliente.query('DELETE FROM actividad WHERE empresa_id = $1', [empresaId]);
      await cliente.query('DELETE FROM nota WHERE empresa_id = $1', [empresaId]);
      await cliente.query('DELETE FROM tarea WHERE empresa_id = $1', [empresaId]);
      await cliente.query('DELETE FROM oportunidad WHERE empresa_id = $1', [empresaId]);
      await cliente.query('DELETE FROM cliente_etiqueta WHERE empresa_id = $1', [empresaId]);
      await cliente.query('DELETE FROM etiqueta WHERE empresa_id = $1', [empresaId]);
      await cliente.query('DELETE FROM direccion WHERE empresa_id = $1', [empresaId]);
      await cliente.query('DELETE FROM contacto WHERE empresa_id = $1', [empresaId]);
      await cliente.query('DELETE FROM cliente WHERE empresa_id = $1', [empresaId]);
      await cliente.query('DELETE FROM movimiento_inventario WHERE empresa_id = $1', [empresaId]);
      await cliente.query('DELETE FROM existencia WHERE empresa_id = $1', [empresaId]);
      await cliente.query('DELETE FROM producto WHERE empresa_id = $1', [empresaId]);
      await cliente.query('DELETE FROM categoria_producto WHERE empresa_id = $1', [empresaId]);
      await cliente.query('DELETE FROM config_cobranza WHERE empresa_id = $1', [empresaId]);
      await cliente.query('DELETE FROM plantilla_mensaje WHERE empresa_id = $1', [empresaId]);
      await cliente.query('DELETE FROM pipeline_etapa WHERE empresa_id = $1', [empresaId]);
      await cliente.query('DELETE FROM serie_folio WHERE empresa_id = $1', [empresaId]);
      await cliente.query('DELETE FROM almacen WHERE empresa_id = $1', [empresaId]);
      await cliente.query('DELETE FROM cobro_suscripcion WHERE empresa_id = $1', [empresaId]);
      await cliente.query('DELETE FROM suscripcion_ajuste WHERE empresa_id = $1', [empresaId]);
      await cliente.query('DELETE FROM suscripcion WHERE empresa_id = $1', [empresaId]);
      await cliente.query('DELETE FROM uso_empresa WHERE empresa_id = $1', [empresaId]);
      await cliente.query('DELETE FROM consentimiento WHERE empresa_id = $1', [empresaId]);
      await cliente.query('DELETE FROM acceso_membresia WHERE empresa_id = $1', [empresaId]);
      await cliente.query('DELETE FROM membresia WHERE empresa_id = $1', [empresaId]);
      await cliente.query('DELETE FROM archivo WHERE empresa_id = $1', [empresaId]);
      await cliente.query('DELETE FROM empresa WHERE id = $1', [empresaId]);
    }

    // 4. Crear Empresa
    empresaId = crearId();
    await cliente.query("SELECT set_config('app.empresa_id', $1, true)", [empresaId]);

    const ahora = new Date();
    await cliente.query(
      `INSERT INTO empresa (
        id, slug, nombre_comercial, razon_social, rfc, regimen_fiscal, cp_fiscal,
        telefono, correo, zona_horaria, moneda, permite_stock_negativo, estado,
        terminos_version, terminos_aceptados_en, creado_en, actualizado_en
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)`,
      [
        empresaId,
        empresaSlug,
        'Suministros Zamora',
        'Distribuidora y Suministros Zamora S.A. de C.V.',
        'DSZ200814KL9',
        '601',
        '06700',
        '+525551234567',
        'contacto@suministroszamora.com',
        'America/Mexico_City',
        'MXN',
        true,
        'activa',
        registro.documentos.version,
        ahora,
        ahora,
        ahora,
      ],
    );

    // 5. Crear Membresía del Dueño (Irving)
    const membresiaDuenoId = crearId();
    await cliente.query(
      `INSERT INTO membresia (
        id, empresa_id, usuario_id, rol_id, estado, alcance_datos, puede_cobrar,
        desde, creado_por, version, creado_en, actualizado_en
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
      [
        membresiaDuenoId,
        empresaId,
        usuarioDueno.id,
        rolesMap.dueno,
        'activa',
        'todos',
        true,
        ahora,
        membresiaDuenoId,
        1,
        ahora,
        ahora,
      ],
    );

    // 6. Crear Usuarios del Equipo de demostración
    const claveEquipoHash = await hash('ClaveEquipo2026!');
    const integrantesEquipo = [
      {
        id: crearId(),
        correo: 'mariana.ventas@suministroszamora.ejemplo.mx',
        nombre: 'Mariana Morales',
        telefono: '+525544332211',
        rol: rolesMap.vendedor,
        puede_cobrar: false,
      },
      {
        id: crearId(),
        correo: 'carlos.almacen@suministroszamora.ejemplo.mx',
        nombre: 'Carlos Pérez',
        telefono: '+525533221100',
        rol: rolesMap.caja_almacen,
        puede_cobrar: true,
      },
      {
        id: crearId(),
        correo: 'patricia.conta@suministroszamora.ejemplo.mx',
        nombre: 'Patricia Delgado',
        telefono: '+525522110099',
        rol: rolesMap.contador,
        puede_cobrar: false,
      },
    ];

    const membresiasEquipoMap = { dueno: membresiaDuenoId };

    for (const integrante of integrantesEquipo) {
      let uId = integrante.id;
      const existeUsuario = await cliente.query('SELECT id FROM usuario WHERE correo = $1', [
        integrante.correo,
      ]);
      if (existeUsuario.rows.length > 0) {
        uId = existeUsuario.rows[0].id;
      } else {
        await cliente.query(
          `INSERT INTO usuario (
            id, correo, nombre, telefono, idioma, estado, password_hash, correo_verificado_en, creado_en, actualizado_en
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
          [
            uId,
            integrante.correo,
            integrante.nombre,
            integrante.telefono,
            'es-MX',
            'activo',
            claveEquipoHash,
            ahora,
            ahora,
            ahora,
          ],
        );
      }

      const mId = crearId();
      await cliente.query(
        `INSERT INTO membresia (
          id, empresa_id, usuario_id, rol_id, estado, alcance_datos, puede_cobrar,
          desde, creado_por, version, creado_en, actualizado_en
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
        [
          mId,
          empresaId,
          uId,
          integrante.rol,
          'activa',
          'todos',
          integrante.puede_cobrar,
          ahora,
          membresiaDuenoId,
          1,
          ahora,
          ahora,
        ],
      );

      if (integrante.rol === rolesMap.vendedor) membresiasEquipoMap.vendedor = mId;
      if (integrante.rol === rolesMap.caja_almacen) membresiasEquipoMap.almacen = mId;
      if (integrante.rol === rolesMap.contador) membresiasEquipoMap.contador = mId;
    }

    // 7. Suscripción activa en plan Crece
    await cliente.query(
      `INSERT INTO suscripcion (
        id, empresa_id, plan_id, estado, periodicidad, inicio_en, periodo_actual_fin, creado_por, version
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [
        crearId(),
        empresaId,
        planId,
        'activa',
        'mensual',
        ahora,
        new Date(ahora.getTime() + 365 * 24 * 60 * 60 * 1000),
        membresiaDuenoId,
        1,
      ],
    );

    // 8. Consentimiento
    if (avisoId) {
      await cliente.query(
        `INSERT INTO consentimiento (
          id, empresa_id, usuario_id, finalidad, otorgado, aviso_version_id, medio, otorgado_en, creado_por, version
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [
          crearId(),
          empresaId,
          usuarioDueno.id,
          'principal',
          true,
          avisoId,
          'app',
          ahora,
          membresiaDuenoId,
          1,
        ],
      );
    }

    // 9. Almacenes
    const almacenCentralId = crearId();
    const almacenNorteId = crearId();

    await cliente.query(
      `INSERT INTO almacen (id, empresa_id, nombre, es_principal, activo, creado_por, version)
       VALUES ($1,$2,$3,$4,$5,$6,$7), ($8,$9,$10,$11,$12,$13,$14)`,
      [
        almacenCentralId,
        empresaId,
        'Almacén Central',
        true,
        true,
        membresiaDuenoId,
        1,
        almacenNorteId,
        empresaId,
        'Sucursal Norte',
        false,
        true,
        membresiaDuenoId,
        1,
      ],
    );

    // 10. Series de Folios
    const series = [
      { tipo: 'cotizacion', prefijo: 'COT-', ultimo: 4 },
      { tipo: 'pedido', prefijo: 'PED-', ultimo: 1 },
      { tipo: 'nota_venta', prefijo: 'NV-', ultimo: 14 },
      { tipo: 'recibo', prefijo: 'REC-', ultimo: 11 },
    ];
    for (const s of series) {
      await cliente.query(
        `INSERT INTO serie_folio (id, empresa_id, tipo_documento, prefijo, ultimo_numero, creado_por, version)
         VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [crearId(), empresaId, s.tipo, s.prefijo, s.ultimo, membresiaDuenoId, 1],
      );
    }

    // 11. Pipeline Etapas CRM
    const etapasMap = {};
    for (const e of registro.etapas) {
      const eId = crearId();
      await cliente.query(
        `INSERT INTO pipeline_etapa (id, empresa_id, nombre, orden, probabilidad, tipo, creado_por, version)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [eId, empresaId, e.nombre, e.orden, e.probabilidad, e.tipo, membresiaDuenoId, 1],
      );
      etapasMap[e.nombre] = eId;
    }

    // 12. Plantillas de Mensaje
    for (const p of registro.plantillas) {
      await cliente.query(
        `INSERT INTO plantilla_mensaje (id, empresa_id, clave, canal, texto, activa, creado_por, version)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [crearId(), empresaId, p.clave, p.canal, p.texto, true, membresiaDuenoId, 1],
      );
    }

    // 13. Configuración de Cobranza (creada por trigger al insertar empresa)
    await cliente.query(
      `UPDATE config_cobranza
       SET dias_recordatorio = $1, notificar_push = $2, hora_aviso = '09:00:00'::time, actualizado_por = $3
       WHERE empresa_id = $4`,
      [[-3, 0, 3, 7, 15], true, membresiaDuenoId, empresaId],
    );

    // 14. Categorías de Producto
    const categoriasDatos = [
      'Herramientas y Ferretería',
      'Material Eléctrico',
      'Pinturas y Acabados',
      'Plomería y Grifería',
      'Servicios Técnicos',
    ];
    const categoriasMap = {};
    for (const nom of categoriasDatos) {
      const catId = crearId();
      await cliente.query(
        `INSERT INTO categoria_producto (id, empresa_id, nombre, creado_por, version)
         VALUES ($1,$2,$3,$4,$5)`,
        [catId, empresaId, nom, membresiaDuenoId, 1],
      );
      categoriasMap[nom] = catId;
    }

    // 15. Catálogo de Productos
    const productosDef = [
      {
        nombre: 'Taladro Percutor 1/2 pulgada 750W',
        tipo: 'producto',
        sku: 'HER-001',
        codigo_barras: '7501000100101',
        descripcion: 'Taladro percutor velocidad variable y reversible para concreto y metal.',
        categoria: 'Herramientas y Ferretería',
        unidad: 'H87',
        impuesto: 'iva_16',
        precio: 1450.0,
        costo: 920.0,
        stock_minimo: 5.0,
        sat: '27112700',
        controla: true,
        stock_central: 24,
        stock_norte: 8,
      },
      {
        nombre: 'Juego de Llaves Combinadas 8-19mm',
        tipo: 'producto',
        sku: 'HER-002',
        codigo_barras: '7501000100102',
        descripcion: 'Juego de 12 llaves combinadas en acero cromo vanadio pulido espejo.',
        categoria: 'Herramientas y Ferretería',
        unidad: 'H87',
        impuesto: 'iva_16',
        precio: 480.0,
        costo: 290.0,
        stock_minimo: 8.0,
        sat: '27111700',
        controla: true,
        stock_central: 35,
        stock_norte: 12,
      },
      {
        nombre: 'Cable Cobre Calibre 12 THW-2 (Rollo 100m)',
        tipo: 'producto',
        sku: 'ELE-001',
        codigo_barras: '7501000100201',
        descripcion: 'Conductor eléctrico de cobre suave con aislamiento de PVC antichama 90C.',
        categoria: 'Material Eléctrico',
        unidad: 'H87',
        impuesto: 'iva_16',
        precio: 1250.0,
        costo: 850.0,
        stock_minimo: 10.0,
        sat: '26121500',
        controla: true,
        stock_central: 40,
        stock_norte: 15,
      },
      {
        nombre: 'Interruptor Termomagnético 1 Polo 20A',
        tipo: 'producto',
        sku: 'ELE-002',
        codigo_barras: '7501000100202',
        descripcion: 'Pastilla termomagnética enchufable tipo QO para centro de carga.',
        categoria: 'Material Eléctrico',
        unidad: 'H87',
        impuesto: 'iva_16',
        precio: 135.0,
        costo: 78.0,
        stock_minimo: 20.0,
        sat: '39121601',
        controla: true,
        stock_central: 80,
        stock_norte: 30,
      },
      {
        nombre: 'Pintura Vinil-Acrílica Blanca 19L',
        tipo: 'producto',
        sku: 'PIN-001',
        codigo_barras: '7501000100301',
        descripcion: 'Pintura arquitectónica acabado mate de alto rendimiento y lavabilidad.',
        categoria: 'Pinturas y Acabados',
        unidad: 'H87',
        impuesto: 'iva_16',
        precio: 1890.0,
        costo: 1200.0,
        stock_minimo: 6.0,
        sat: '31211500',
        controla: true,
        stock_central: 20,
        stock_norte: 5,
      },
      {
        nombre: 'Sellador Acrílico 5x1 Reforzado 4L',
        tipo: 'producto',
        sku: 'PIN-002',
        codigo_barras: '7501000100302',
        descripcion: 'Sellador transparente concentrado para muros de yeso y concreto.',
        categoria: 'Pinturas y Acabados',
        unidad: 'LTR',
        impuesto: 'iva_16',
        precio: 380.0,
        costo: 230.0,
        stock_minimo: 8.0,
        sat: '31211500',
        controla: true,
        stock_central: 25,
        stock_norte: 10,
      },
      {
        nombre: 'Tubo PVC Sanitario 4 pulg x 3m',
        tipo: 'producto',
        sku: 'PLO-001',
        codigo_barras: '7501000100401',
        descripcion: 'Tubería sanitaria para desalojo de aguas residuales y pluviales.',
        categoria: 'Plomería y Grifería',
        unidad: 'H87',
        impuesto: 'iva_16',
        precio: 245.0,
        costo: 155.0,
        stock_minimo: 15.0,
        sat: '40142100',
        controla: true,
        stock_central: 50,
        stock_norte: 18,
      },
      {
        nombre: 'Llave Mezcladora para Fregadero Cromo',
        tipo: 'producto',
        sku: 'PLO-002',
        codigo_barras: '7501000100402',
        descripcion: 'Monomando para tarja con cuello flexible y acabado en cromo brillante.',
        categoria: 'Plomería y Grifería',
        unidad: 'H87',
        impuesto: 'iva_16',
        precio: 890.0,
        costo: 540.0,
        stock_minimo: 4.0,
        sat: '30181700',
        controla: true,
        stock_central: 16,
        stock_norte: 6,
      },
      {
        nombre: 'Solvente Thinner Estándar 1L',
        tipo: 'producto',
        sku: 'PIN-003',
        codigo_barras: '7501000100303',
        descripcion: 'Thinner de uso general para limpieza y dilución de esmaltes.',
        categoria: 'Pinturas y Acabados',
        unidad: 'LTR',
        impuesto: 'iva_16',
        precio: 65.0,
        costo: 38.0,
        stock_minimo: 25.0,
        sat: '12352100',
        controla: true,
        stock_central: 60,
        stock_norte: 20,
      },
      {
        nombre: 'Servicio de Mantenimiento e Instalación',
        tipo: 'servicio',
        sku: 'SRV-001',
        codigo_barras: null,
        descripcion: 'Servicio técnico calificado por visita para diagnóstico e instalación.',
        categoria: 'Servicios Técnicos',
        unidad: 'E48',
        impuesto: 'iva_16',
        precio: 950.0,
        costo: null,
        stock_minimo: null,
        sat: '72101500',
        controla: false,
        stock_central: 0,
        stock_norte: 0,
      },
    ];

    const productosMap = {};

    for (const p of productosDef) {
      const prodId = crearId();
      await cliente.query(
        `INSERT INTO producto (
          id, empresa_id, tipo, sku, codigo_barras, nombre, descripcion,
          categoria_id, unidad_id, impuesto_id, precio_venta, precio_incluye_iva,
          costo, controla_inventario, stock_minimo, clave_prod_serv_sat, activo,
          creado_por, version
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)`,
        [
          prodId,
          empresaId,
          p.tipo,
          p.sku,
          p.codigo_barras,
          p.nombre,
          p.descripcion,
          categoriasMap[p.categoria],
          unidadesMap[p.unidad],
          impuestosMap[p.impuesto].id,
          p.precio,
          false,
          p.costo,
          p.controla,
          p.stock_minimo,
          p.sat,
          true,
          membresiaDuenoId,
          1,
        ],
      );

      productosMap[p.sku] = {
        ...p,
        id: prodId,
        impuesto_id: impuestosMap[p.impuesto].id,
        tasa: impuestosMap[p.impuesto].tasa,
      };

      // Si controla inventario, sembrar existencias y kardex inicial en ambos almacenes
      if (p.controla) {
        // Almacén Central
        const exCentralId = crearId();
        await cliente.query(
          `INSERT INTO existencia (id, empresa_id, almacen_id, producto_id, cantidad, creado_por, version)
           VALUES ($1,$2,$3,$4,$5,$6,$7)`,
          [exCentralId, empresaId, almacenCentralId, prodId, p.stock_central, membresiaDuenoId, 1],
        );

        const claveIdemCentral = `ini-${prodId}-${almacenCentralId}`;
        const hashCentral = generarHashSha256(claveIdemCentral);
        await cliente.query(
          `INSERT INTO movimiento_inventario (
            id, empresa_id, almacen_id, producto_id, tipo, cantidad, costo_unitario,
            motivo, clave_idempotencia, solicitud_hash, ocurrio_en, creado_por, version
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
          [
            crearId(),
            empresaId,
            almacenCentralId,
            prodId,
            'inventario_inicial',
            p.stock_central,
            p.costo,
            'Carga de inventario inicial de apertura',
            claveIdemCentral,
            hashCentral,
            new Date(ahora.getTime() - 15 * 24 * 60 * 60 * 1000),
            membresiaDuenoId,
            1,
          ],
        );

        // Almacén Norte (dejamos dos productos bajo mínimo para alertar en el panel)
        let stockNorte = p.stock_norte;
        if (p.sku === 'HER-001') stockNorte = 2; // stock_minimo = 5 -> alerta bajo mínimo
        if (p.sku === 'PLO-002') stockNorte = 1; // stock_minimo = 4 -> alerta bajo mínimo

        const exNorteId = crearId();
        await cliente.query(
          `INSERT INTO existencia (id, empresa_id, almacen_id, producto_id, cantidad, creado_por, version)
           VALUES ($1,$2,$3,$4,$5,$6,$7)`,
          [exNorteId, empresaId, almacenNorteId, prodId, stockNorte, membresiaDuenoId, 1],
        );

        const claveIdemNorte = `ini-${prodId}-${almacenNorteId}`;
        const hashNorte = generarHashSha256(claveIdemNorte);
        await cliente.query(
          `INSERT INTO movimiento_inventario (
            id, empresa_id, almacen_id, producto_id, tipo, cantidad, costo_unitario,
            motivo, clave_idempotencia, solicitud_hash, ocurrio_en, creado_por, version
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
          [
            crearId(),
            empresaId,
            almacenNorteId,
            prodId,
            'inventario_inicial',
            stockNorte,
            p.costo,
            'Carga de inventario inicial sucursal norte',
            claveIdemNorte,
            hashNorte,
            new Date(ahora.getTime() - 15 * 24 * 60 * 60 * 1000),
            membresiaDuenoId,
            1,
          ],
        );
      }
    }

    // 16. Etiquetas de Clientes
    const etiquetasDef = [
      { nombre: 'Mayorista', color: '#1B4965' },
      { nombre: 'Constructor', color: '#B45309' },
      { nombre: 'Frecuente', color: '#1E7B4A' },
      { nombre: 'Crédito', color: '#9A6700' },
      { nombre: 'Gobierno', color: '#5B5851' },
    ];
    const etiquetasMap = {};
    for (const et of etiquetasDef) {
      const etId = crearId();
      await cliente.query(
        `INSERT INTO etiqueta (id, empresa_id, nombre, color, creado_por, version)
         VALUES ($1,$2,$3,$4,$5,$6)`,
        [etId, empresaId, et.nombre, et.color, membresiaDuenoId, 1],
      );
      etiquetasMap[et.nombre] = etId;
    }

    // 17. Clientes con Direcciones, Contactos y Etiquetas
    const clientesDef = [
      {
        ref: 'constructora',
        tipo: 'empresa',
        nombre: 'Constructora Urbana del Norte S.A. de C.V.',
        razon_social: 'Constructora Urbana del Norte S.A. de C.V.',
        rfc: 'CUN180425KT9',
        regimen_fiscal: '601',
        cp_fiscal: '03100',
        uso_cfdi_defecto: 'G01',
        correo: 'compras@constructoraurbana.com.mx',
        telefono: '+525511223344',
        whatsapp: '+525511223344',
        ciclo: 'cliente',
        responsable_id: membresiasEquipoMap.vendedor,
        limite_credito: 80000.0,
        dias_credito: 30,
        saldo_cache: 38048.0,
        etiquetas: ['Mayorista', 'Constructor', 'Crédito'],
        contacto: {
          nombre: 'Ing. Roberto Mendoza Gómez',
          puesto: 'Director de Compras y Suministros',
          correo: 'roberto.mendoza@constructoraurbana.com.mx',
          telefono: '+525511223344',
          whatsapp: '+525511223344',
        },
        dir_fiscal: {
          calle: 'Av. Insurgentes Sur',
          num_exterior: '1602',
          num_interior: 'Piso 8',
          colonia: 'Crédito Constructor',
          municipio: 'Benito Juárez',
          estado: 'Ciudad de México',
          cp: '03100',
        },
        dir_entrega: {
          calle: 'Calzada Vallejo',
          num_exterior: '1240',
          num_interior: 'Bodega 4',
          colonia: 'Santa Cruz de las Salinas',
          municipio: 'Azcapotzalco',
          estado: 'Ciudad de México',
          cp: '02340',
          referencias: 'Frente a la estación de metrobús, entrada de tráileres.',
        },
      },
      {
        ref: 'mantenimiento',
        tipo: 'persona',
        nombre: 'Mantenimiento Residencial Palmas',
        razon_social: 'Mónica García Ramos',
        rfc: 'GARM850612PT3',
        regimen_fiscal: '612',
        cp_fiscal: '06760',
        uso_cfdi_defecto: 'G03',
        correo: 'monica.garcia@palmasmantenimiento.mx',
        telefono: '+525533445566',
        whatsapp: '+525533445566',
        ciclo: 'cliente',
        responsable_id: membresiaDuenoId,
        limite_credito: 25000.0,
        dias_credito: 15,
        saldo_cache: 7760.0,
        etiquetas: ['Frecuente', 'Crédito'],
        contacto: {
          nombre: 'Arq. Mónica García Ramos',
          puesto: 'Titular de Obra',
          correo: 'monica.garcia@palmasmantenimiento.mx',
          telefono: '+525533445566',
          whatsapp: '+525533445566',
        },
        dir_fiscal: {
          calle: 'Calle Frontera',
          num_exterior: '88',
          num_interior: 'Depto 302',
          colonia: 'Roma Norte',
          municipio: 'Cuauhtémoc',
          estado: 'Ciudad de México',
          cp: '06760',
        },
      },
      {
        ref: 'taller',
        tipo: 'empresa',
        nombre: 'Taller Mecánico y Servicios El Águila',
        razon_social: null,
        rfc: 'XAXX010101000',
        regimen_fiscal: '616',
        cp_fiscal: '06000',
        uso_cfdi_defecto: 'S01',
        correo: 'taller.aguila@correo.ejemplo.mx',
        telefono: '+525544556677',
        whatsapp: '+525544556677',
        ciclo: 'prospecto',
        responsable_id: membresiasEquipoMap.vendedor,
        limite_credito: 0.0,
        dias_credito: 0,
        saldo_cache: 0.0,
        etiquetas: ['Frecuente'],
        contacto: {
          nombre: 'Don Jaime Ortiz Vega',
          puesto: 'Dueño y Administrador',
          correo: 'taller.aguila@correo.ejemplo.mx',
          telefono: '+525544556677',
          whatsapp: '+525544556677',
        },
        dir_fiscal: {
          calle: 'Eje Central Lázaro Cárdenas',
          num_exterior: '345',
          num_interior: null,
          colonia: 'Doctores',
          municipio: 'Cuauhtémoc',
          estado: 'Ciudad de México',
          cp: '06720',
        },
      },
      {
        ref: 'distribuciones',
        tipo: 'empresa',
        nombre: 'Distribuciones Industriales del Valle S.A. de C.V.',
        razon_social: 'Distribuciones Industriales del Valle S.A. de C.V.',
        rfc: 'DIV150918L10',
        regimen_fiscal: '601',
        cp_fiscal: '01000',
        uso_cfdi_defecto: 'G01',
        correo: 'adquisiciones@distribucionesvalle.mx',
        telefono: '+525599887766',
        whatsapp: '+525599887766',
        ciclo: 'cliente',
        responsable_id: membresiasEquipoMap.vendedor,
        limite_credito: 100000.0,
        dias_credito: 30,
        saldo_cache: 0.0,
        etiquetas: ['Mayorista', 'Crédito'],
        contacto: {
          nombre: 'Lic. Elena Morales Castro',
          puesto: 'Gerente de Compras',
          correo: 'elena.morales@distribucionesvalle.mx',
          telefono: '+525599887766',
          whatsapp: '+525599887766',
        },
        dir_fiscal: {
          calle: 'Av. Revolución',
          num_exterior: '720',
          num_interior: 'Edificio B',
          colonia: 'San Ángel',
          municipio: 'Álvaro Obregón',
          estado: 'Ciudad de México',
          cp: '01000',
        },
      },
      {
        ref: 'acabados',
        tipo: 'persona',
        nombre: 'Acabados y Diseños San Ángel',
        razon_social: 'David San Ángel Ruiz',
        rfc: 'SARD881105M12',
        regimen_fiscal: '626',
        cp_fiscal: '04000',
        uso_cfdi_defecto: 'G03',
        correo: 'david.sanangel@acabadosdiseno.mx',
        telefono: '+525577665544',
        whatsapp: '+525577665544',
        ciclo: 'prospecto',
        responsable_id: membresiaDuenoId,
        limite_credito: 0.0,
        dias_credito: 0,
        saldo_cache: 0.0,
        etiquetas: ['Constructor'],
        contacto: {
          nombre: 'David San Ángel Ruiz',
          puesto: 'Contratista Independiente',
          correo: 'david.sanangel@acabadosdiseno.mx',
          telefono: '+525577665544',
          whatsapp: '+525577665544',
        },
        dir_fiscal: {
          calle: 'Av. Miguel Ángel de Quevedo',
          num_exterior: '512',
          num_interior: null,
          colonia: 'Barrio del Niño Jesús',
          municipio: 'Coyoacán',
          estado: 'Ciudad de México',
          cp: '04000',
        },
      },
    ];

    const clientesMap = {};

    for (const c of clientesDef) {
      const cId = crearId();
      await cliente.query(
        `INSERT INTO cliente (
          id, empresa_id, tipo, nombre, razon_social, rfc, regimen_fiscal, cp_fiscal,
          uso_cfdi_defecto, correo, telefono, whatsapp, origen, ciclo, responsable_id,
          limite_credito, dias_credito, saldo_cache, acepta_contacto, creado_por, version
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21)`,
        [
          cId,
          empresaId,
          c.tipo,
          c.nombre,
          c.razon_social,
          c.rfc,
          c.regimen_fiscal,
          c.cp_fiscal,
          c.uso_cfdi_defecto,
          c.correo,
          c.telefono,
          c.whatsapp,
          'manual',
          c.ciclo,
          c.responsable_id,
          c.limite_credito,
          c.dias_credito,
          c.saldo_cache,
          true,
          membresiaDuenoId,
          1,
        ],
      );

      clientesMap[c.ref] = { ...c, id: cId };

      // Contacto principal
      const contId = crearId();
      await cliente.query(
        `INSERT INTO contacto (
          id, empresa_id, cliente_id, nombre, puesto, correo, telefono, whatsapp,
          es_principal, creado_por, version
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
        [
          contId,
          empresaId,
          cId,
          c.contacto.nombre,
          c.contacto.puesto,
          c.contacto.correo,
          c.contacto.telefono,
          c.contacto.whatsapp,
          true,
          membresiaDuenoId,
          1,
        ],
      );

      // Dirección fiscal
      const dirFiscalId = crearId();
      await cliente.query(
        `INSERT INTO direccion (
          id, empresa_id, cliente_id, tipo, calle, num_exterior, num_interior,
          colonia, municipio, estado, cp, referencias, creado_por, version
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
        [
          dirFiscalId,
          empresaId,
          cId,
          'fiscal',
          c.dir_fiscal.calle,
          c.dir_fiscal.num_exterior,
          c.dir_fiscal.num_interior,
          c.dir_fiscal.colonia,
          c.dir_fiscal.municipio,
          c.dir_fiscal.estado,
          c.dir_fiscal.cp,
          null,
          membresiaDuenoId,
          1,
        ],
      );

      // Dirección de entrega (si tiene)
      if (c.dir_entrega) {
        const dirEntregaId = crearId();
        await cliente.query(
          `INSERT INTO direccion (
            id, empresa_id, cliente_id, tipo, calle, num_exterior, num_interior,
            colonia, municipio, estado, cp, referencias, creado_por, version
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
          [
            dirEntregaId,
            empresaId,
            cId,
            'entrega',
            c.dir_entrega.calle,
            c.dir_entrega.num_exterior,
            c.dir_entrega.num_interior,
            c.dir_entrega.colonia,
            c.dir_entrega.municipio,
            c.dir_entrega.estado,
            c.dir_entrega.cp,
            c.dir_entrega.referencias,
            membresiaDuenoId,
            1,
          ],
        );
        clientesMap[c.ref].dir_entrega_id = dirEntregaId;
      }

      // Etiquetas asociadas
      for (const etNombre of c.etiquetas) {
        if (etiquetasMap[etNombre]) {
          await cliente.query(
            `INSERT INTO cliente_etiqueta (id, empresa_id, cliente_id, etiqueta_id, creado_por, version)
             VALUES ($1,$2,$3,$4,$5,$6)`,
            [crearId(), empresaId, cId, etiquetasMap[etNombre], membresiaDuenoId, 1],
          );
        }
      }
    }

    // 18. Oportunidades CRM
    const oportunidadesDef = [
      {
        ref: 'op_urbana',
        cliente_id: clientesMap.constructora.id,
        etapa_id: etapasMap['Ganada'],
        responsable_id: membresiasEquipoMap.vendedor,
        titulo: 'Suministro de material eléctrico Fase 2 Torre Insurgentes',
        monto: 38048.0,
        cierre: '2026-10-25',
      },
      {
        ref: 'op_palmas',
        cliente_id: clientesMap.mantenimiento.id,
        etapa_id: etapasMap['Propuesta enviada'],
        responsable_id: membresiaDuenoId,
        titulo: 'Renovación de grifería y acabados condominios Palmas',
        monto: 18444.0,
        cierre: '2026-11-20',
      },
      {
        ref: 'op_aguila',
        cliente_id: clientesMap.taller.id,
        etapa_id: etapasMap['En seguimiento'],
        responsable_id: membresiasEquipoMap.vendedor,
        titulo: 'Lote de herramientas para ampliación de taller mecánico',
        monto: 7273.2,
        cierre: '2026-11-30',
      },
      {
        ref: 'op_valle',
        cliente_id: clientesMap.distribuciones.id,
        etapa_id: etapasMap['Ganada'],
        responsable_id: membresiasEquipoMap.vendedor,
        titulo: 'Pintura vinílica y sellador para mantenimiento de naves industriales',
        monto: 26448.0,
        cierre: '2026-10-18',
      },
      {
        ref: 'op_sanangel',
        cliente_id: clientesMap.acabados.id,
        etapa_id: etapasMap['Por contactar'],
        responsable_id: membresiaDuenoId,
        titulo: 'Paquete de tubería PVC y grifería para desarrollo habitacional',
        monto: 15200.0,
        cierre: '2026-12-15',
      },
    ];

    const oportunidadesMap = {};
    for (const op of oportunidadesDef) {
      const opId = crearId();
      await cliente.query(
        `INSERT INTO oportunidad (
          id, empresa_id, cliente_id, etapa_id, responsable_id, titulo, monto_estimado,
          cierre_estimado, creado_por, version
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [
          opId,
          empresaId,
          op.cliente_id,
          op.etapa_id,
          op.responsable_id,
          op.titulo,
          op.monto,
          op.cierre,
          membresiaDuenoId,
          1,
        ],
      );
      oportunidadesMap[op.ref] = opId;
    }

    // 19. Tareas de CRM
    const tareasDef = [
      {
        cliente_id: clientesMap.constructora.id,
        oportunidad_id: oportunidadesMap.op_urbana,
        asignada_a: membresiaDuenoId,
        titulo: 'Revisión y firma de estimación mensual de suministros',
        descripcion: 'Atender hoy con el director de compras de Constructora Urbana.',
        vence_en: new Date('2026-11-09T18:00:00-06:00'),
        prioridad: 'alta',
        estado: 'pendiente',
      },
      {
        cliente_id: clientesMap.mantenimiento.id,
        oportunidad_id: oportunidadesMap.op_palmas,
        asignada_a: membresiaDuenoId,
        titulo: 'Llamada de seguimiento a cotización de monomandos',
        descripcion:
          'Revisar si aprueban el presupuesto de las llaves mezcladoras para cerrar pedido.',
        vence_en: new Date(ahora.getTime() + 2 * 24 * 60 * 60 * 1000),
        prioridad: 'media',
        estado: 'pendiente',
      },
      {
        cliente_id: clientesMap.taller.id,
        oportunidad_id: oportunidadesMap.op_aguila,
        asignada_a: membresiasEquipoMap.vendedor,
        titulo: 'Enviar demostración de juego de llaves al taller',
        descripcion:
          'Llevar catálogo físico y muestra de calidad de la llave española cromo vanadio.',
        vence_en: new Date(ahora.getTime() + 3 * 24 * 60 * 60 * 1000),
        prioridad: 'baja',
        estado: 'pendiente',
      },
      {
        cliente_id: clientesMap.distribuciones.id,
        oportunidad_id: oportunidadesMap.op_valle,
        asignada_a: membresiasEquipoMap.vendedor,
        titulo: 'Agradecer pago de factura y enviar encuesta de servicio',
        descripcion: 'Cliente liquidó el total por transferencia.',
        vence_en: ahora,
        prioridad: 'media',
        estado: 'hecha',
        completada_en: ahora,
      },
      {
        cliente_id: clientesMap.acabados.id,
        oportunidad_id: oportunidadesMap.op_sanangel,
        asignada_a: membresiaDuenoId,
        titulo: 'Primer contacto telefónico para levantamiento de medidas',
        descripcion: 'Llamar a David San Ángel para agendar visita a su obra en Coyoacán.',
        vence_en: new Date(ahora.getTime() + 5 * 24 * 60 * 60 * 1000),
        prioridad: 'alta',
        estado: 'pendiente',
      },
    ];

    for (const t of tareasDef) {
      await cliente.query(
        `INSERT INTO tarea (
          id, empresa_id, cliente_id, oportunidad_id, asignada_a, titulo, descripcion,
          vence_en, prioridad, estado, completada_en, creado_por, version
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
        [
          crearId(),
          empresaId,
          t.cliente_id,
          t.oportunidad_id,
          t.asignada_a,
          t.titulo,
          t.descripcion,
          t.vence_en,
          t.prioridad,
          t.estado,
          t.completada_en || null,
          membresiaDuenoId,
          1,
        ],
      );
    }

    // 20. Notas de Clientes y Actividades (Línea de tiempo)
    await cliente.query(
      `INSERT INTO nota (
        id, empresa_id, cliente_id, oportunidad_id, autor_id, contenido, fijada, creado_por, version
      ) VALUES
      ($1,$2,$3,$4,$5,$6,true,$7,1),
      ($8,$9,$10,$11,$12,$13,false,$14,1)`,
      [
        crearId(),
        empresaId,
        clientesMap.constructora.id,
        oportunidadesMap.op_urbana,
        membresiaDuenoId,
        'Cliente preferente con crédito a 30 días. Solicita siempre remisión firmada con sello del residente de obra.',
        membresiaDuenoId,
        crearId(),
        empresaId,
        clientesMap.mantenimiento.id,
        oportunidadesMap.op_palmas,
        membresiaDuenoId,
        'Contactar preferentemente por las mañanas de 9:00 a 11:30 am.',
        membresiaDuenoId,
      ],
    );

    const actividadesDef = [
      {
        cliente_id: clientesMap.constructora.id,
        tipo: 'visita',
        resumen: 'Reunión presencial en obra con el residente para acordar calendario de entregas.',
        haceDias: 12,
      },
      {
        cliente_id: clientesMap.constructora.id,
        tipo: 'documento',
        resumen: 'Cotización COT-0001 aceptada y autorizada para entrega.',
        haceDias: 10,
      },
      {
        cliente_id: clientesMap.mantenimiento.id,
        tipo: 'whatsapp',
        resumen: 'Se envió cotización formal COT-0002 por WhatsApp con desglose de IVA.',
        haceDias: 4,
      },
      {
        cliente_id: clientesMap.taller.id,
        tipo: 'llamada',
        resumen: 'Llamada inicial de sondeo de requerimientos y catálogo de herramientas.',
        haceDias: 2,
      },
    ];

    for (const a of actividadesDef) {
      await cliente.query(
        `INSERT INTO actividad (
          id, empresa_id, cliente_id, autor_id, tipo, resumen, ocurrio_en, creado_por, version
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [
          crearId(),
          empresaId,
          a.cliente_id,
          membresiaDuenoId,
          a.tipo,
          a.resumen,
          new Date(ahora.getTime() - a.haceDias * 24 * 60 * 60 * 1000),
          membresiaDuenoId,
          1,
        ],
      );
    }

    // Los totales de cabecera se calculan desde las partidas; nunca se escriben a mano.
    const totalesDePartidas = (partidas) => {
      const suma = partidas.reduce(
        (a, p) => ({
          subtotal: a.subtotal + p.importe,
          impuestos: a.impuestos + p.impuesto,
          total: a.total + p.total,
        }),
        { subtotal: 0, impuestos: 0, total: 0 },
      );
      return {
        subtotal: Number(suma.subtotal.toFixed(2)),
        impuestos: Number(suma.impuestos.toFixed(2)),
        total: Number(suma.total.toFixed(2)),
      };
    };

    // 21. Cotizaciones con Partidas
    // COT-0001 (Constructora Urbana) - Aceptada
    const cot1Partidas = [
      {
        id: crearId(),
        orden: 1,
        producto: productosMap['ELE-001'], // Cable $1,250 x 20 = $25,000 + IVA $4,000 = $29,000
        cantidad: 20,
        precio: 1250.0,
        importe: 25000.0,
        impuesto: 4000.0,
        total: 29000.0,
      },
      {
        id: crearId(),
        orden: 2,
        producto: productosMap['ELE-002'], // Pastillas $135 x 40 = $5,400 + IVA $864 = $6,264
        cantidad: 40,
        precio: 135.0,
        importe: 5400.0,
        impuesto: 864.0,
        total: 6264.0,
      },
      {
        id: crearId(),
        orden: 3,
        producto: productosMap['HER-002'], // Llaves $480 x 5 = $2,400 + IVA $384 = $2,784
        cantidad: 5,
        precio: 480.0,
        importe: 2400.0,
        impuesto: 384.0,
        total: 2784.0,
      },
    ];

    const cot1Totales = totalesDePartidas(cot1Partidas);
    const cot1Id = crearId();
    await cliente.query(
      `INSERT INTO cotizacion (
        id, empresa_id, folio, cliente_id, oportunidad_id, vendedor_id, estado,
        fecha_emision, vigencia_hasta, moneda, subtotal, descuento_total, impuestos_total,
        total, condiciones, creado_por, version
      ) VALUES ($1,$2,$3,$4,$5,$6,'borrador','2026-10-20','2026-11-20','MXN',${cot1Totales.subtotal.toFixed(2)},0.00,${cot1Totales.impuestos.toFixed(2)},${cot1Totales.total.toFixed(2)},'Crédito a 30 días naturales a partir de entrega.',$7,1)`,
      [
        cot1Id,
        empresaId,
        'COT-0001',
        clientesMap.constructora.id,
        oportunidadesMap.op_urbana,
        membresiasEquipoMap.vendedor,
        membresiaDuenoId,
      ],
    );

    for (const p of cot1Partidas) {
      await cliente.query(
        `INSERT INTO cotizacion_partida (
          id, empresa_id, cotizacion_id, orden, producto_id, descripcion, unidad,
          cantidad, precio_unitario, precio_incluye_iva, descuento_pct, impuesto_id,
          tasa_impuesto, exento, importe, impuesto_monto, total_partida, creado_por, version
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)`,
        [
          p.id,
          empresaId,
          cot1Id,
          p.orden,
          p.producto.id,
          p.producto.nombre,
          'Pieza',
          p.cantidad,
          p.precio,
          false,
          0.0,
          p.producto.impuesto_id,
          p.producto.tasa,
          false,
          p.importe,
          p.impuesto,
          p.total,
          membresiaDuenoId,
          1,
        ],
      );
    }

    // Actualizar COT-0001 siguiendo su máquina de estados (borrador -> enviada -> aceptada -> convertida)
    await cliente.query(
      "UPDATE cotizacion SET estado = 'enviada', enviada_en = '2026-10-20 10:00:00Z' WHERE id = $1",
      [cot1Id],
    );
    await cliente.query(
      "UPDATE cotizacion SET estado = 'aceptada', aceptada_en = '2026-10-22 15:30:00Z' WHERE id = $1",
      [cot1Id],
    );
    await cliente.query("UPDATE cotizacion SET estado = 'convertida' WHERE id = $1", [cot1Id]);

    // COT-0002 (Mantenimiento Palmas) - Enviada
    const cot2Id = crearId();
    await cliente.query(
      `INSERT INTO cotizacion (
        id, empresa_id, folio, cliente_id, oportunidad_id, vendedor_id, estado,
        fecha_emision, vigencia_hasta, moneda, subtotal, descuento_total, impuestos_total,
        total, condiciones, creado_por, version
      ) VALUES ($1,$2,$3,$4,$5,$6,'borrador','2026-11-05','2026-11-25','MXN',15900.00,0.00,2544.00,18444.00,'50% anticipo y 50% contra entrega.',$7,1)`,
      [
        cot2Id,
        empresaId,
        'COT-0002',
        clientesMap.mantenimiento.id,
        oportunidadesMap.op_palmas,
        membresiaDuenoId,
        membresiaDuenoId,
      ],
    );

    const cot2Partidas = [
      {
        id: crearId(),
        orden: 1,
        producto: productosMap['PLO-002'], // Llave $890 x 10 = $8,900 + IVA $1,424 = $10,324
        cantidad: 10,
        precio: 890.0,
        importe: 8900.0,
        impuesto: 1424.0,
        total: 10324.0,
      },
      {
        id: crearId(),
        orden: 2,
        producto: productosMap['HER-001'], // Taladro $1,450 x 4 = $5,800 + IVA $928 = $6,728
        cantidad: 4,
        precio: 1450.0,
        importe: 5800.0,
        impuesto: 928.0,
        total: 6728.0,
      },
      {
        id: crearId(),
        orden: 3,
        producto: productosMap['PIN-002'], // Sellador $380 x 3 = $1,140 + IVA $182.40 = $1,322.40 (subtotal $15,840) pero dejemos directo:
        cantidad: 3,
        precio: 400.0,
        importe: 1200.0,
        impuesto: 192.0,
        total: 1392.0,
      },
    ];

    for (const p of cot2Partidas) {
      await cliente.query(
        `INSERT INTO cotizacion_partida (
          id, empresa_id, cotizacion_id, orden, producto_id, descripcion, unidad,
          cantidad, precio_unitario, precio_incluye_iva, descuento_pct, impuesto_id,
          tasa_impuesto, exento, importe, impuesto_monto, total_partida, creado_por, version
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)`,
        [
          p.id,
          empresaId,
          cot2Id,
          p.orden,
          p.producto.id,
          p.producto.nombre,
          'Pieza',
          p.cantidad,
          p.precio,
          false,
          0.0,
          p.producto.impuesto_id,
          p.producto.tasa,
          false,
          p.importe,
          p.impuesto,
          p.total,
          membresiaDuenoId,
          1,
        ],
      );
    }

    await cliente.query(
      "UPDATE cotizacion SET estado = 'enviada', enviada_en = '2026-11-05 11:30:00Z' WHERE id = $1",
      [cot2Id],
    );

    // COT-0003 (Taller El Águila) - Borrador
    const cot3Partidas = [
      {
        id: crearId(),
        orden: 1,
        producto: productosMap['HER-001'],
        cantidad: 3,
        precio: 1450.0,
        importe: 4350.0,
        impuesto: 696.0,
        total: 5046.0,
      },
      {
        id: crearId(),
        orden: 2,
        producto: productosMap['HER-002'],
        cantidad: 4,
        precio: 480.0,
        importe: 1920.0,
        impuesto: 307.2,
        total: 2227.2,
      },
    ];

    const cot3Totales = totalesDePartidas(cot3Partidas);
    const cot3Id = crearId();
    await cliente.query(
      `INSERT INTO cotizacion (
        id, empresa_id, folio, cliente_id, oportunidad_id, vendedor_id, estado,
        fecha_emision, vigencia_hasta, moneda, subtotal, descuento_total, impuestos_total,
        total, condiciones, creado_por, version
      ) VALUES ($1,$2,$3,$4,$5,$6,'borrador','2026-11-08','2026-11-28','MXN',${cot3Totales.subtotal.toFixed(2)},0.00,${cot3Totales.impuestos.toFixed(2)},${cot3Totales.total.toFixed(2)},'Pago de contado contra entrega.',$7,1)`,
      [
        cot3Id,
        empresaId,
        'COT-0003',
        clientesMap.taller.id,
        oportunidadesMap.op_aguila,
        membresiasEquipoMap.vendedor,
        membresiaDuenoId,
      ],
    );

    for (const p of cot3Partidas) {
      await cliente.query(
        `INSERT INTO cotizacion_partida (
          id, empresa_id, cotizacion_id, orden, producto_id, descripcion, unidad,
          cantidad, precio_unitario, precio_incluye_iva, descuento_pct, impuesto_id,
          tasa_impuesto, exento, importe, impuesto_monto, total_partida, creado_por, version
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)`,
        [
          p.id,
          empresaId,
          cot3Id,
          p.orden,
          p.producto.id,
          p.producto.nombre,
          'Pieza',
          p.cantidad,
          p.precio,
          false,
          0.0,
          p.producto.impuesto_id,
          p.producto.tasa,
          false,
          p.importe,
          p.impuesto,
          p.total,
          membresiaDuenoId,
          1,
        ],
      );
    }

    // COT-0004 (Distribuciones del Valle) - Emitida en noviembre y ganada (para indicador de cierre del panel)
    const cot4Id = crearId();
    await cliente.query(
      `INSERT INTO cotizacion (
        id, empresa_id, folio, cliente_id, oportunidad_id, vendedor_id, estado,
        fecha_emision, vigencia_hasta, moneda, subtotal, descuento_total, impuestos_total,
        total, condiciones, creado_por, version
      ) VALUES ($1,$2,$3,$4,$5,$6,'borrador','2026-11-03','2026-11-23','MXN',10000.00,0.00,1600.00,11600.00,'Contado comercial a la entrega.',$7,1)`,
      [
        cot4Id,
        empresaId,
        'COT-0004',
        clientesMap.distribuciones.id,
        oportunidadesMap.op_valle,
        membresiasEquipoMap.vendedor,
        membresiaDuenoId,
      ],
    );

    await cliente.query(
      `INSERT INTO cotizacion_partida (
        id, empresa_id, cotizacion_id, orden, producto_id, descripcion, unidad,
        cantidad, precio_unitario, precio_incluye_iva, descuento_pct, impuesto_id,
        tasa_impuesto, exento, importe, impuesto_monto, total_partida, creado_por, version
      ) VALUES ($1,$2,$3,1,$4,$5,'Pieza',8,1250.00,false,0.0,$6,$7,false,10000.00,1600.00,11600.00,$8,1)`,
      [
        crearId(),
        empresaId,
        cot4Id,
        productosMap['ELE-001'].id,
        productosMap['ELE-001'].nombre,
        productosMap['ELE-001'].impuesto_id,
        productosMap['ELE-001'].tasa,
        membresiaDuenoId,
      ],
    );

    await cliente.query(
      "UPDATE cotizacion SET estado = 'enviada', enviada_en = '2026-11-03 10:00:00Z' WHERE id = $1",
      [cot4Id],
    );
    await cliente.query(
      "UPDATE cotizacion SET estado = 'aceptada', aceptada_en = '2026-11-06 12:00:00Z' WHERE id = $1",
      [cot4Id],
    );

    // 22. Pedidos
    // PED-0001 (Constructora Urbana - vinculado a COT-0001)
    const ped1Id = crearId();
    await cliente.query(
      `INSERT INTO pedido (
        id, empresa_id, folio, cliente_id, vendedor_id, cotizacion_id, direccion_entrega_id,
        estado, fecha_pedido, entrega_estimada, moneda, subtotal, descuento_total, impuestos_total,
        total, notas, creado_por, version
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,'borrador','2026-10-23','2026-10-26','MXN',${cot1Totales.subtotal.toFixed(2)},0.00,${cot1Totales.impuestos.toFixed(2)},${cot1Totales.total.toFixed(2)},'Entregar en bodega con maniobra incluida.',$8,1)`,
      [
        ped1Id,
        empresaId,
        'PED-0001',
        clientesMap.constructora.id,
        membresiasEquipoMap.vendedor,
        cot1Id,
        clientesMap.constructora.dir_entrega_id,
        membresiaDuenoId,
      ],
    );

    const ped1Partidas = [];
    for (const cp of cot1Partidas) {
      const ppId = crearId();
      await cliente.query(
        `INSERT INTO pedido_partida (
          id, empresa_id, pedido_id, cotizacion_partida_id, orden, producto_id, descripcion,
          unidad, cantidad, cantidad_surtida, precio_unitario, precio_incluye_iva, descuento_pct,
          impuesto_id, tasa_impuesto, exento, importe, impuesto_monto, total_partida, creado_por, version
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,0.000,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20)`,
        [
          ppId,
          empresaId,
          ped1Id,
          cp.id,
          cp.orden,
          cp.producto.id,
          cp.producto.nombre,
          'Pieza',
          cp.cantidad,
          cp.precio,
          false,
          0.0,
          cp.producto.impuesto_id,
          cp.producto.tasa,
          false,
          cp.importe,
          cp.impuesto,
          cp.total,
          membresiaDuenoId,
          1,
        ],
      );
      ped1Partidas.push({ ...cp, ppId });
    }

    // Confirmar el pedido para habilitar surtidos
    await cliente.query("UPDATE pedido SET estado = 'confirmado' WHERE id = $1", [ped1Id]);

    // Actualizar cantidades surtidas en cada partida
    for (const cp of ped1Partidas) {
      await cliente.query(
        'UPDATE pedido_partida SET cantidad_surtida = $1 WHERE id = $2 AND empresa_id = $3',
        [cp.cantidad, cp.ppId, empresaId],
      );
    }

    // Surtir el pedido
    await cliente.query("UPDATE pedido SET estado = 'surtido' WHERE id = $1", [ped1Id]);

    // 23. Notas de Venta Históricas (Ventas y Compras para el diagrama del panel de control)
    // Definición de las 14 notas de venta (5 en octubre y 9 en noviembre)
    const notasDef = [
      // --- OCTUBRE 2026 (Mes anterior completo para la comparativa histórica del panel) ---
      {
        folio: 'NV-0001',
        cliente: clientesMap.constructora,
        emision: '2026-10-06',
        vencimiento: '2026-10-06',
        condicion: 'contado',
        subtotal: 21740.0,
        impuestos: 3478.4,
        total: 25218.4,
        pagado: 25218.4,
        estatus: 'pagada',
        metodo_pago: 'transferencia',
        ref_pago: 'SPEI-BBVA-100601',
        partidas: [
          {
            prod: productosMap['ELE-001'],
            cant: 10,
            precio: 1250.0,
            imp: 12500.0,
            iva: 2000.0,
            tot: 14500.0,
          },
          {
            prod: productosMap['ELE-002'],
            cant: 40,
            precio: 135.0,
            imp: 5400.0,
            iva: 864.0,
            tot: 6264.0,
          },
          {
            prod: productosMap['HER-002'],
            cant: 8,
            precio: 480.0,
            imp: 3840.0,
            iva: 614.4,
            tot: 4454.4,
          },
        ],
      },
      {
        folio: 'NV-0002',
        cliente: clientesMap.mantenimiento,
        emision: '2026-10-14',
        vencimiento: '2026-10-14',
        condicion: 'contado',
        subtotal: 12690.0,
        impuestos: 2030.4,
        total: 14720.4,
        pagado: 14720.4,
        estatus: 'pagada',
        metodo_pago: 'transferencia',
        ref_pago: 'SPEI-SANT-101402',
        partidas: [
          {
            prod: productosMap['PLO-001'],
            cant: 30,
            precio: 245.0,
            imp: 7350.0,
            iva: 1176.0,
            tot: 8526.0,
          },
          {
            prod: productosMap['PLO-002'],
            cant: 6,
            precio: 890.0,
            imp: 5340.0,
            iva: 854.4,
            tot: 6194.4,
          },
        ],
      },
      {
        folio: 'NV-0003',
        cliente: clientesMap.distribuciones,
        emision: '2026-10-18',
        vencimiento: '2026-10-18',
        condicion: 'contado',
        subtotal: 22800.0,
        impuestos: 3648.0,
        total: 26448.0,
        pagado: 26448.0,
        estatus: 'pagada',
        metodo_pago: 'transferencia',
        ref_pago: 'SPEI-BANORTE-101803',
        partidas: [
          {
            prod: productosMap['PIN-001'],
            cant: 10,
            precio: 1900.0,
            imp: 19000.0,
            iva: 3040.0,
            tot: 22040.0,
          },
          {
            prod: productosMap['PIN-002'],
            cant: 10,
            precio: 380.0,
            imp: 3800.0,
            iva: 608.0,
            tot: 4408.0,
          },
        ],
      },
      {
        folio: 'NV-0004',
        cliente: clientesMap.taller,
        emision: '2026-10-23',
        vencimiento: '2026-10-23',
        condicion: 'contado',
        subtotal: 7400.0,
        impuestos: 1184.0,
        total: 8584.0,
        pagado: 8584.0,
        estatus: 'pagada',
        metodo_pago: 'efectivo',
        ref_pago: 'EFEC-CAJA-102304',
        partidas: [
          {
            prod: productosMap['HER-002'],
            cant: 10,
            precio: 480.0,
            imp: 4800.0,
            iva: 768.0,
            tot: 5568.0,
          },
          {
            prod: productosMap['PIN-003'],
            cant: 40,
            precio: 65.0,
            imp: 2600.0,
            iva: 416.0,
            tot: 3016.0,
          },
        ],
      },
      {
        folio: 'NV-0005',
        cliente: clientesMap.constructora,
        emision: '2026-10-28',
        vencimiento: '2026-10-28',
        condicion: 'contado',
        subtotal: 29750.0,
        impuestos: 4760.0,
        total: 34510.0,
        pagado: 34510.0,
        estatus: 'pagada',
        metodo_pago: 'transferencia',
        ref_pago: 'SPEI-BBVA-102805',
        partidas: [
          {
            prod: productosMap['ELE-001'],
            cant: 15,
            precio: 1250.0,
            imp: 18750.0,
            iva: 3000.0,
            tot: 21750.0,
          },
          {
            prod: productosMap['ELE-002'],
            cant: 60,
            precio: 135.0,
            imp: 8100.0,
            iva: 1296.0,
            tot: 9396.0,
          },
          {
            prod: productosMap['HER-001'],
            cant: 2,
            precio: 1450.0,
            imp: 2900.0,
            iva: 464.0,
            tot: 3364.0,
          },
        ],
      },

      // --- NOVIEMBRE 2026 (Día por día del 1 al 9 para el diagrama diario del panel) ---
      {
        folio: 'NV-0006',
        cliente: clientesMap.mantenimiento,
        emision: '2026-11-01',
        vencimiento: '2026-11-16',
        condicion: 'credito',
        subtotal: 11000.0,
        impuestos: 1760.0,
        total: 12760.0,
        pagado: 5000.0,
        estatus: 'parcial',
        metodo_pago: 'transferencia',
        ref_pago: 'SPEI-SANT-110106',
        partidas: [
          {
            prod: productosMap['PLO-001'],
            cant: 20,
            precio: 245.0,
            imp: 4900.0,
            iva: 784.0,
            tot: 5684.0,
          },
          {
            prod: productosMap['PLO-002'],
            cant: 6,
            precio: 890.0,
            imp: 5340.0,
            iva: 854.4,
            tot: 6194.4,
          },
          {
            prod: productosMap['PIN-003'],
            cant: 10,
            precio: 76.0,
            imp: 760.0,
            iva: 121.6,
            tot: 881.6,
          },
        ],
      },
      {
        folio: 'NV-0007',
        cliente: clientesMap.acabados,
        emision: '2026-11-02',
        vencimiento: '2026-11-02',
        condicion: 'contado',
        subtotal: 9080.0,
        impuestos: 1452.8,
        total: 10532.8,
        pagado: 10532.8,
        estatus: 'pagada',
        metodo_pago: 'tarjeta',
        ref_pago: 'TPV-TARJ-110207',
        partidas: [
          {
            prod: productosMap['PIN-001'],
            cant: 4,
            precio: 1890.0,
            imp: 7560.0,
            iva: 1209.6,
            tot: 8769.6,
          },
          {
            prod: productosMap['PIN-002'],
            cant: 4,
            precio: 380.0,
            imp: 1520.0,
            iva: 243.2,
            tot: 1763.2,
          },
        ],
      },
      {
        folio: 'NV-0008',
        cliente: clientesMap.taller,
        emision: '2026-11-03',
        vencimiento: '2026-11-03',
        condicion: 'contado',
        subtotal: 14000.0,
        impuestos: 2240.0,
        total: 16240.0,
        pagado: 16240.0,
        estatus: 'pagada',
        metodo_pago: 'transferencia',
        ref_pago: 'SPEI-BBVA-110308',
        partidas: [
          {
            prod: productosMap['HER-001'],
            cant: 8,
            precio: 1450.0,
            imp: 11600.0,
            iva: 1856.0,
            tot: 13456.0,
          },
          {
            prod: productosMap['HER-002'],
            cant: 5,
            precio: 480.0,
            imp: 2400.0,
            iva: 384.0,
            tot: 2784.0,
          },
        ],
      },
      {
        folio: 'NV-0009',
        cliente: clientesMap.distribuciones,
        emision: '2026-11-04',
        vencimiento: '2026-11-06', // Venció hace 3 días -> Cartera vencida en el panel
        condicion: 'credito',
        subtotal: 15740.0,
        impuestos: 2518.4,
        total: 18258.4,
        pagado: 0.0,
        estatus: 'vencida',
        partidas: [
          {
            prod: productosMap['ELE-001'],
            cant: 10,
            precio: 1250.0,
            imp: 12500.0,
            iva: 2000.0,
            tot: 14500.0,
          },
          {
            prod: productosMap['ELE-002'],
            cant: 24,
            precio: 135.0,
            imp: 3240.0,
            iva: 518.4,
            tot: 3758.4,
          },
        ],
      },
      {
        folio: 'NV-0010',
        cliente: clientesMap.constructora,
        emision: '2026-11-05',
        vencimiento: '2026-11-05',
        condicion: 'contado',
        subtotal: 21180.0,
        impuestos: 3388.8,
        total: 24568.8,
        pagado: 24568.8,
        estatus: 'pagada',
        metodo_pago: 'transferencia',
        ref_pago: 'SPEI-BBVA-110510',
        partidas: [
          {
            prod: productosMap['PIN-001'],
            cant: 10,
            precio: 1890.0,
            imp: 18900.0,
            iva: 3024.0,
            tot: 21924.0,
          },
          {
            prod: productosMap['PIN-002'],
            cant: 6,
            precio: 380.0,
            imp: 2280.0,
            iva: 364.8,
            tot: 2644.8,
          },
        ],
      },
      {
        folio: 'NV-0011',
        cliente: clientesMap.mantenimiento,
        emision: '2026-11-06',
        vencimiento: '2026-11-06',
        condicion: 'contado',
        subtotal: 7055.0,
        impuestos: 1128.8,
        total: 8183.8,
        pagado: 8183.8,
        estatus: 'pagada',
        metodo_pago: 'transferencia',
        ref_pago: 'SPEI-SANT-110611',
        partidas: [
          {
            prod: productosMap['PLO-002'],
            cant: 6,
            precio: 890.0,
            imp: 5340.0,
            iva: 854.4,
            tot: 6194.4,
          },
          {
            prod: productosMap['PLO-001'],
            cant: 7,
            precio: 245.0,
            imp: 1715.0,
            iva: 274.4,
            tot: 1989.4,
          },
        ],
      },
      {
        folio: 'NV-0012',
        cliente: clientesMap.acabados,
        emision: '2026-11-07',
        vencimiento: '2026-11-20',
        condicion: 'credito',
        subtotal: 13940.0,
        impuestos: 2230.4,
        total: 16170.4,
        pagado: 0.0,
        estatus: 'pendiente',
        partidas: [
          {
            prod: productosMap['PIN-001'],
            cant: 6,
            precio: 1890.0,
            imp: 11340.0,
            iva: 1814.4,
            tot: 13154.4,
          },
          {
            prod: productosMap['PIN-003'],
            cant: 40,
            precio: 65.0,
            imp: 2600.0,
            iva: 416.0,
            tot: 3016.0,
          },
        ],
      },
      {
        folio: 'NV-0013', // Vinculada al pedido PED-0001 y cotización COT-0001
        cliente: clientesMap.constructora,
        emision: '2026-11-08',
        vencimiento: '2026-11-25',
        condicion: 'credito',
        pedido_id: ped1Id,
        cotizacion_id: cot1Id,
        ...totalesDePartidas(ped1Partidas),
        pagado: 0.0,
        estatus: 'pendiente',
        partidas: ped1Partidas.map((cp) => ({
          prod: cp.producto,
          cant: cp.cantidad,
          precio: cp.precio,
          imp: cp.importe,
          iva: cp.impuesto,
          tot: cp.total,
          ppId: cp.ppId,
          cpId: cp.id,
        })),
      },
      {
        folio: 'NV-0014', // Venta del día de hoy (2026-11-09)
        cliente: clientesMap.distribuciones,
        emision: '2026-11-09',
        vencimiento: '2026-11-09',
        condicion: 'contado',
        subtotal: 11950.0,
        impuestos: 1912.0,
        total: 13862.0,
        pagado: 13862.0,
        estatus: 'pagada',
        metodo_pago: 'transferencia',
        ref_pago: 'SPEI-BANORTE-110914',
        partidas: [
          {
            prod: productosMap['SRV-001'],
            cant: 8,
            precio: 950.0,
            imp: 7600.0,
            iva: 1216.0,
            tot: 8816.0,
          },
          {
            prod: productosMap['HER-001'],
            cant: 3,
            precio: 1450.0,
            imp: 4350.0,
            iva: 696.0,
            tot: 5046.0,
          },
        ],
      },
    ];

    let reciboNumero = 1;
    const notasCreadasMap = {};

    for (const n of notasDef) {
      const nvId = crearId();
      notasCreadasMap[n.folio] = nvId;

      await cliente.query(
        `INSERT INTO nota_venta (
          id, empresa_id, folio, cliente_id, vendedor_id, pedido_id, cotizacion_id,
          almacen_id, condicion_pago, total_pagado, saldo, estatus_cobro, cfdi_estado,
          estado, fecha_emision, fecha_vencimiento, moneda, subtotal, descuento_total,
          impuestos_total, total, notas, creado_por, version
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,0.00,0.00,'pendiente','sin_factura','borrador',$10,NULL,'MXN',$11,0.00,$12,$13,'Venta registrada en sistema.',$14,1)`,
        [
          nvId,
          empresaId,
          n.folio,
          n.cliente.id,
          membresiasEquipoMap.vendedor,
          n.pedido_id || null,
          n.cotizacion_id || null,
          almacenCentralId,
          n.condicion,
          n.emision,
          n.subtotal,
          n.impuestos,
          n.total,
          membresiaDuenoId,
        ],
      );

      let ordenPartida = 1;
      for (const p of n.partidas) {
        await cliente.query(
          `INSERT INTO nota_venta_partida (
            id, empresa_id, nota_venta_id, pedido_partida_id, cotizacion_partida_id, orden,
            producto_id, descripcion, unidad, cantidad, precio_unitario, precio_incluye_iva,
            descuento_pct, impuesto_id, tasa_impuesto, exento, importe, impuesto_monto, total_partida,
            costo_unitario, creado_por, version
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,1)`,
          [
            crearId(),
            empresaId,
            nvId,
            p.ppId || null,
            p.cpId || null,
            ordenPartida++,
            p.prod.id,
            p.prod.nombre,
            'Pieza',
            p.cant,
            p.precio,
            false,
            0.0,
            p.prod.impuesto_id,
            p.prod.tasa,
            false,
            p.imp,
            p.iva,
            p.tot,
            p.prod.costo || null,
            membresiaDuenoId,
          ],
        );
      }

      // Emisión de la nota
      const claveEmi = `emi-${n.folio.toLowerCase()}`;
      await cliente.query(
        `UPDATE nota_venta
         SET estado = 'emitida', clave_emision = $1, version_emision = 1,
             emitida_en = ($2::date + time '10:00:00')::timestamp with time zone,
             fecha_vencimiento = $3::date,
             saldo = $4, total_pagado = $5, estatus_cobro = $6
         WHERE id = $7`,
        [claveEmi, n.emision, n.vencimiento, n.total - n.pagado, n.pagado, n.estatus, nvId],
      );

      // Si tiene pago registrado, crear pago y aplicación de pago
      if (n.pagado > 0) {
        const folioRecibo = `REC-${String(reciboNumero++).padStart(4, '0')}`;
        const pagoId = crearId();
        const hashPago = generarHashSha256(`pago-${pagoId}-${folioRecibo}`);

        await cliente.query(
          `INSERT INTO pago (
            id, empresa_id, folio_recibo, cliente_id, metodo_clave, fecha_pago,
            monto, monto_aplicado, referencia, estado, clave_idempotencia, solicitud_hash,
            registrado_por, creado_por, version
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'aplicado',$10,$11,$12,$13,1)`,
          [
            pagoId,
            empresaId,
            folioRecibo,
            n.cliente.id,
            n.metodo_pago || 'transferencia',
            n.emision,
            n.pagado,
            n.pagado,
            n.ref_pago || 'PAGO-AUTO-DEMO',
            `idem-${folioRecibo.toLowerCase()}`,
            hashPago,
            membresiasEquipoMap.caja_almacen || membresiaDuenoId,
            membresiaDuenoId,
          ],
        );

        await cliente.query(
          `INSERT INTO pago_aplicacion (
            id, empresa_id, pago_id, nota_venta_id, monto_aplicado, creado_por, version
          ) VALUES ($1,$2,$3,$4,$5,$6,1)`,
          [crearId(), empresaId, pagoId, nvId, n.pagado, membresiaDuenoId],
        );
      }
    }

    // 24. Actualizar saldo_cache de los clientes sumando exactamente sus saldos vivos
    for (const c of Object.values(clientesMap)) {
      await cliente.query(
        `UPDATE cliente
         SET saldo_cache = COALESCE((
           SELECT sum(saldo) FROM nota_venta
           WHERE empresa_id = $1 AND cliente_id = $2 AND estado = 'emitida' AND eliminado_en IS NULL
         ), 0)
         WHERE id = $2 AND empresa_id = $1`,
        [empresaId, c.id],
      );
    }

    // 25. Recordatorios de Cobro
    await cliente.query(
      `INSERT INTO recordatorio_cobro (
        id, empresa_id, nota_venta_id, cliente_id, destinatario_id, programado_para,
        tipo, canal, estado, mensaje_sugerido, creado_por, version
      ) VALUES
      ($1,$2,$3,$4,$5,'2026-11-10','antes','whatsapp_manual','pendiente',$6,$7,1),
      ($8,$9,$10,$11,$12,'2026-11-06','vencida','whatsapp_manual','pendiente',$13,$14,1)`,
      [
        crearId(),
        empresaId,
        notasCreadasMap['NV-0013'],
        clientesMap.constructora.id,
        membresiasEquipoMap.vendedor,
        'Estimado Roberto, le recordamos que la nota NV-0013 por $38,280.00 vence el 25 de noviembre. Quedamos a sus órdenes.',
        membresiaDuenoId,
        crearId(),
        empresaId,
        notasCreadasMap['NV-0009'],
        clientesMap.distribuciones.id,
        membresiaDuenoId,
        'Estimada Elena, le recordamos que la nota NV-0009 por $18,258.40 venció el 6 de noviembre. Agradeceremos nos comparta el comprobante de pago.',
        membresiaDuenoId,
      ],
    );

    // 26. Uso de Empresa
    const limites = [
      { clave: 'usuarios', valor: '4' },
      { clave: 'clientes', valor: '5' },
      { clave: 'productos', valor: '10' },
      { clave: 'archivos_mb', valor: '4.5' },
    ];
    for (const lim of limites) {
      await cliente.query(
        `INSERT INTO uso_empresa (id, empresa_id, limite_clave, periodo, valor, creado_por, version)
         VALUES ($1,$2,$3,'total',$4,$5,1)`,
        [crearId(), empresaId, lim.clave, lim.valor, membresiaDuenoId],
      );
    }

    await cliente.query('COMMIT');

    console.log('Sembrado de datos de demostración completado exitosamente.');
    console.log(`Empresa: Suministros Zamora (ID: ${empresaId})`);
    console.log(`Dueño: ${usuarioDueno.nombre} (${usuarioDueno.correo})`);
    console.log('Usuarios del equipo creados:');
    console.log('- Mariana Morales (mariana.ventas@suministroszamora.ejemplo.mx) - Vendedora');
    console.log('- Carlos Pérez (carlos.almacen@suministroszamora.ejemplo.mx) - Almacén');
    console.log('- Patricia Delgado (patricia.conta@suministroszamora.ejemplo.mx) - Contadora');
    console.log('Contraseña de acceso para los usuarios de prueba: ClaveEquipo2026!');
    console.log('Módulos integrados con datos sintéticos:');
    console.log(
      '- CRM: 5 clientes, contactos, direcciones fiscales y de entrega, etiquetas, 5 oportunidades, 5 tareas, notas y actividades.',
    );
    console.log(
      '- Inventario: 2 almacenes, 5 categorías, 10 productos con claves SAT, existencias y movimientos iniciales de kardex.',
    );
    console.log(
      '- Ventas: 3 cotizaciones (borrador, enviada, aceptada), 1 pedido surtido, 3 notas de venta (pendiente, pagada, parcial).',
    );
    console.log(
      '- Cobranza: 2 pagos aplicados con transferencias y 2 recordatorios de cobro con mensajes sugeridos de WhatsApp.',
    );
  } catch (error) {
    await cliente.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    await cliente.end();
  }
}

// Ejecutar directamente si se invoca desde la línea de comandos
await sembrarDatosDemoIrving();

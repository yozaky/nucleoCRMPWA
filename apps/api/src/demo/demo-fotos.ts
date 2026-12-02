import type { INestApplicationContext } from '@nestjs/common';
import { join } from 'node:path';
import sharp from 'sharp';
import type { TenantContext } from '../common/tenant-context.js';
import { BitacoraService } from '../common/bitacora.service.js';
import { ProductosService } from '../productos/productos.service.js';
import { familias } from './demo-catalogo-crm.js';
import { entregas } from './demo-reciente.js';
import { auditoriaDemo, ErrorDemo, type AvanzarDemo } from './demo-contexto.js';

export const AMPLIACION_FOTOS = 'demo_fotos_catalogo_v1';

const ruta = join(__dirname, '../../assets/demo');
const hojas = [
  { archivo: 'catalogo.jpg', filas: 2 },
  { archivo: 'reparto.jpg', filas: 3 },
] as const;

function claveFoto(sku: string | null, nombre: string) {
  const catalogo = /^DEMO-([1-8])-0([1-9])$/.exec(sku ?? '');
  if (catalogo) {
    const indice = Number(catalogo[1]) - 1;
    if (nombre === `${familias[indice]?.producto} · modelo ${Number(catalogo[2])}`)
      return { hoja: 0 as const, indice };
  }
  const reparto = /^DEMO-REPARTO-(\d{1,2})$/.exec(sku ?? '');
  if (reparto) {
    const indice = Number(reparto[1]) - 1;
    if (indice !== 11 && nombre === entregas[indice]?.[1]) return { hoja: 1 as const, indice };
  }
  return null;
}

async function recortarFoto(hoja: (typeof hojas)[number], indice: number) {
  const imagen = sharp(join(ruta, hoja.archivo));
  const { width, height } = await imagen.metadata();
  if (!width || !height) throw new ErrorDemo('No se puede leer una hoja de fotos de la demo.');
  const ancho = Math.floor(width / 4);
  const alto = Math.floor(height / hoja.filas);
  return imagen
    .extract({
      left: (indice % 4) * ancho + 2,
      top: Math.floor(indice / 4) * alto + 2,
      width: ancho - 4,
      height: alto - 4,
    })
    .jpeg({ quality: 88 })
    .toBuffer();
}

export async function sembrarFotosDemo(
  app: INestApplicationContext,
  tenant: TenantContext,
  avanzar?: AvanzarDemo,
) {
  const { empresa_id, membresia_id } = tenant.sesion;
  const db = tenant.db;
  const candidatos = await db.producto.findMany({
    where: {
      empresa_id,
      eliminado_en: null,
      imagen_archivo_id: null,
      sku: { startsWith: 'DEMO-' },
    },
    select: { id: true, nombre: true, sku: true, version: true },
    orderBy: { id: 'asc' },
  });
  const pendientes = candidatos.flatMap((producto) => {
    const foto = claveFoto(producto.sku, producto.nombre);
    return foto ? [{ producto, foto }] : [];
  });
  // Una foto por artículo base, compartida por sus variantes en esta empresa.
  const archivos = new Map<string, string>();
  let fotografiados = 0;
  if (pendientes.length) avanzar?.(0, pendientes.length);
  for (const [i, { producto, foto }] of pendientes.entries()) {
    const clave = `${foto.hoja}/${foto.indice}`;
    const archivo = archivos.get(clave);
    if (archivo) {
      const resultado = await db.producto.updateMany({
        where: {
          empresa_id,
          id: producto.id,
          version: producto.version,
          imagen_archivo_id: null,
          eliminado_en: null,
        },
        data: { imagen_archivo_id: archivo, actualizado_por: membresia_id },
      });
      fotografiados += resultado.count;
    } else {
      const contenido = await recortarFoto(hojas[foto.hoja], foto.indice);
      const guardado = await app
        .get(ProductosService)
        .cargarImagen(producto.id, producto.version, contenido);
      if (!guardado.imagen_archivo_id) throw new ErrorDemo('No se guardó una foto de la demo.');
      archivos.set(clave, guardado.imagen_archivo_id);
      fotografiados++;
    }
    avanzar?.(i + 1, pendientes.length);
  }
  await app
    .get(BitacoraService)
    .registrar(
      { accion: 'crear', entidad_tipo: AMPLIACION_FOTOS, entidad_id: empresa_id },
      auditoriaDemo,
    );
  return fotografiados;
}

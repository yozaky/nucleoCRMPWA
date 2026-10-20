import { CAMPOS_IMPORTACION_CLIENTES, CAMPOS_IMPORTACION_PRODUCTOS } from 'shared';
import type { AccesoService } from '../../core/acceso.service.js';
import type { TipoImportacion } from './cliente-importaciones.js';
export const ETIQUETAS_IMPORTACION: Readonly<Record<string, string>> = {
  tipo: 'Tipo',
  nombre: 'Nombre',
  razon_social: 'Razón social',
  rfc: 'RFC',
  regimen_fiscal: 'Régimen fiscal',
  cp_fiscal: 'Código postal fiscal',
  uso_cfdi_defecto: 'Uso de CFDI',
  correo: 'Correo',
  telefono: 'Teléfono',
  whatsapp: 'WhatsApp',
  ciclo: 'Ciclo del cliente',
  responsable_id: 'Identificador de responsable',
  limite_credito: 'Límite de crédito',
  dias_credito: 'Días de crédito',
  acepta_contacto: 'Acepta contacto',
  sku: 'SKU',
  codigo_barras: 'Código de barras',
  descripcion: 'Descripción',
  categoria_id: 'Identificador de categoría',
  unidad_clave: 'Clave de unidad',
  impuesto_clave: 'Clave de impuesto',
  precio_venta: 'Precio de venta',
  precio_incluye_iva: 'El precio incluye IVA',
  costo: 'Costo',
  controla_inventario: 'Controla inventario',
  stock_minimo: 'Stock mínimo',
  clave_prod_serv_sat: 'Clave SAT de producto o servicio',
  activo: 'Activo',
};
export function camposImportacion(tipo: TipoImportacion, acceso: AccesoService) {
  return (tipo === 'clientes' ? CAMPOS_IMPORTACION_CLIENTES : CAMPOS_IMPORTACION_PRODUCTOS).filter(
    (c) =>
      (c !== 'costo' || acceso.permite({ permiso: 'costos.ver' })) &&
      (!['rfc', 'regimen_fiscal', 'cp_fiscal', 'uso_cfdi_defecto', 'clave_prod_serv_sat'].includes(
        c,
      ) ||
        acceso.permite({ capacidad: 'datos_cfdi' })),
  );
}
export function sugerirMapeo(columnas: readonly string[], campos: readonly string[]) {
  const normalizar = (t: string) =>
    t
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .toLocaleLowerCase('es-MX')
      .replace(/[^a-z0-9]/gu, '');
  const usados = new Set<string>();
  return Object.fromEntries(
    columnas.map((c) => {
      const destino =
        campos.find(
          (f) =>
            !usados.has(f) &&
            [f, ETIQUETAS_IMPORTACION[f] ?? f].some(
              (etiqueta) => normalizar(etiqueta) === normalizar(c),
            ),
        ) ?? '';
      if (destino) usados.add(destino);
      return [c, destino];
    }),
  );
}

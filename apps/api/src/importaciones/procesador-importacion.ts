import { BadRequestException, Injectable } from '@nestjs/common';
import {
  clienteCrearSchema,
  productoCrearSchema,
  importacionValidarEntradaSchema,
  MAXIMO_MUESTRA_IMPORTACION,
  type ClienteCrearEntrada,
  type ProductoCrearEntrada,
} from 'shared';
import {
  LectorImportacion,
  type ArchivoImportable,
  type CeldaImportacion,
} from './lector-importacion.js';

export interface CatalogosImportacion {
  unidades: readonly { id: string; clave_sat: string | null }[];
  impuestos: readonly { id: string; clave: string }[];
}
export interface ErrorFilaImportacion {
  fila: number;
  campo: string | null;
  mensaje: string;
}
export interface FilaValidadaImportacion {
  fila: number;
  datos: ClienteCrearEntrada | ProductoCrearEntrada | null;
  errores: ErrorFilaImportacion[];
}
export interface ResultadoValidacionImportacion {
  tipo: 'clientes' | 'productos';
  formato: 'csv' | 'xlsx';
  columnas: string[];
  total_filas: number;
  filas_ok: number;
  filas_error: number;
  filas: FilaValidadaImportacion[];
  muestra: FilaValidadaImportacion[];
}
const BOOLEANOS = new Set([
  'acepta_contacto',
  'precio_incluye_iva',
  'controla_inventario',
  'activo',
]);
const NUMERICOS = new Set([
  'limite_credito',
  'dias_credito',
  'precio_venta',
  'costo',
  'stock_minimo',
]);
const INVALIDO = Symbol('celda-invalida');

function convertir(
  celda: CeldaImportacion,
  campo: string,
): string | boolean | number | typeof INVALIDO {
  const valor = celda.valor.trim();
  if (
    celda.tipo === 'invalida' ||
    (celda.tipo === 'numero' && !NUMERICOS.has(campo) && !BOOLEANOS.has(campo)) ||
    (celda.tipo === 'booleano' && !BOOLEANOS.has(campo))
  )
    return INVALIDO;
  if (BOOLEANOS.has(campo)) {
    if (['si', 'sí', 'true', '1'].includes(valor.toLowerCase())) return true;
    if (['no', 'false', '0'].includes(valor.toLowerCase())) return false;
    return INVALIDO;
  }
  if (campo === 'dias_credito') {
    if (!/^(?:0|[1-9]\d*)$/.test(valor)) return INVALIDO;
    const dias = Number(valor);
    return Number.isSafeInteger(dias) ? dias : INVALIDO;
  }
  // Las cantidades e importes pasan como texto al esquema decimal; aquí no se calcula ni redondea.
  return valor;
}

function indice(
  catalogo: readonly { id: string; clave: string | null }[],
): Map<string, string | null> {
  const mapa = new Map<string, string | null>();
  for (const dato of catalogo)
    if (dato.clave !== null) mapa.set(dato.clave, mapa.has(dato.clave) ? null : dato.id);
  return mapa;
}

@Injectable()
export class ProcesadorImportacion {
  constructor(private readonly lector: LectorImportacion) {}

  async validar(
    contenido: Buffer,
    entrada: unknown,
    catalogos: CatalogosImportacion = { unidades: [], impuestos: [] },
  ): Promise<ResultadoValidacionImportacion> {
    const validacion = importacionValidarEntradaSchema.safeParse(entrada);
    if (!validacion.success)
      throw new BadRequestException('Revisa el tipo y el mapeo de columnas.');
    const opciones = validacion.data;
    const archivo = await this.lector.leer(contenido);
    const posiciones = new Map(archivo.columnas.map((nombre, posicion) => [nombre, posicion]));
    const mapeo = Object.entries(opciones.mapeo_columnas);
    if (mapeo.some(([columna]) => !posiciones.has(columna)))
      throw new BadRequestException('El mapeo contiene columnas que no existen en el archivo.');
    const unidades = indice(catalogos.unidades.map((u) => ({ id: u.id, clave: u.clave_sat })));
    const impuestos = indice(catalogos.impuestos);
    const filas = archivo.filas.map((fila) => {
      const errores: ErrorFilaImportacion[] = [];
      const agregar = (campo: string | null, mensaje: string) => {
        if (!errores.some((e) => e.campo === campo))
          errores.push({ fila: fila.fila, campo, mensaje });
      };
      if (fila.celdas.length !== archivo.columnas.length)
        agregar(null, 'La fila tiene un número distinto de columnas.');
      for (let i = 0; i < fila.celdas.length; i++)
        if (fila.celdas[i]?.tipo === 'invalida') {
          const columna = archivo.columnas[i];
          const campo = mapeo.find(([origen]) => origen === columna)?.[1] ?? null;
          agregar(
            campo,
            'Usa texto, números o booleanos; no fórmulas, fechas, vínculos ni celdas ocultas o combinadas.',
          );
        }
      const campos: Record<string, unknown> =
        opciones.tipo === 'clientes'
          ? { tipo: 'persona', ciclo: 'cliente', dias_credito: 0, acepta_contacto: true }
          : {
              tipo: 'producto',
              precio_incluye_iva: false,
              controla_inventario: false,
              activo: true,
            };
      for (const [origen, campo] of mapeo) {
        const posicion = posiciones.get(origen);
        const celda = posicion === undefined ? undefined : fila.celdas[posicion];
        if (!celda || (celda.tipo === 'texto' && !celda.valor.trim())) continue;
        const valor = convertir(celda, campo);
        if (valor === INVALIDO)
          agregar(
            campo,
            'Revisa el formato de la celda. Conserva los códigos y teléfonos como texto.',
          );
        else campos[campo] = valor;
      }
      if (opciones.tipo === 'productos') {
        const unidad = unidades.get(String(campos['unidad_clave'] ?? 'H87'));
        const impuesto = impuestos.get(String(campos['impuesto_clave'] ?? 'iva_16'));
        if (!unidad)
          agregar('unidad_clave', 'Elige una clave SAT de unidad disponible y sin ambigüedades.');
        if (!impuesto)
          agregar('impuesto_clave', 'Elige una clave de impuesto disponible y sin ambigüedades.');
        delete campos['unidad_clave'];
        delete campos['impuesto_clave'];
        campos['unidad_id'] = unidad;
        campos['impuesto_id'] = impuesto;
      }
      const resultado =
        opciones.tipo === 'clientes'
          ? clienteCrearSchema.safeParse(campos)
          : productoCrearSchema.safeParse(campos);
      if (!resultado.success)
        for (const problema of resultado.error.issues) {
          const campo = typeof problema.path[0] === 'string' ? problema.path[0] : null;
          agregar(campo, 'Revisa este dato según el formato de la plantilla.');
        }
      return {
        fila: fila.fila,
        datos: resultado.success && errores.length === 0 ? resultado.data : null,
        errores,
      };
    });
    return this.resumen(opciones.tipo, archivo, filas);
  }

  private resumen(
    tipo: 'clientes' | 'productos',
    archivo: ArchivoImportable,
    filas: FilaValidadaImportacion[],
  ): ResultadoValidacionImportacion {
    const errores = filas.filter((f) => f.datos === null).length;
    return {
      tipo,
      formato: archivo.formato,
      columnas: archivo.columnas,
      total_filas: filas.length,
      filas_ok: filas.length - errores,
      filas_error: errores,
      filas,
      muestra: filas.slice(0, MAXIMO_MUESTRA_IMPORTACION),
    };
  }
}

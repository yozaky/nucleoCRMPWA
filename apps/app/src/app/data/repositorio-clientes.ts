import {
  clienteActualizarSchema,
  clienteCrearSchema,
  clienteSchema,
  jsonObjetoSchema,
  type Cliente,
} from 'shared';
import { BaseLocal } from './base-local.js';
import type { ContextoLocal } from './modelos-locales.js';
import {
  ErrorEscrituraLocal,
  RepositorioLocal,
  type OpcionesRepositorio,
} from './repositorio-local.js';

function datosJson(datos: Record<string, unknown>) {
  return jsonObjetoSchema.parse(
    Object.fromEntries(Object.entries(datos).filter(([, valor]) => valor !== undefined)),
  );
}

/** Primer adaptador de escritura; no sustituye permisos, cupos ni validación del API. */
export class RepositorioClientes extends RepositorioLocal<'cliente'> {
  constructor(base: BaseLocal, contexto: ContextoLocal, opciones: OpcionesRepositorio = {}) {
    super(base, contexto, 'cliente', opciones);
  }

  crear(entrada: unknown) {
    const datos = clienteCrearSchema.parse(entrada);
    const responsable =
      datos.responsable_id === undefined ? this.contexto.membresia_id : datos.responsable_id;
    const id = this.generarId();
    return this.escribir('crear', id, null, (_anterior, fecha) => ({
      entrada: datosJson({ ...datos, responsable_id: responsable }),
      datos: {
        ...datos,
        id,
        empresa_id: this.contexto.empresa_id,
        creado_en: fecha,
        actualizado_en: fecha,
        eliminado_en: null,
        creado_por: this.contexto.membresia_id,
        actualizado_por: this.contexto.membresia_id,
        version: 1,
        origen: 'manual',
        saldo_cache: '0.00',
        aviso_entregado_en: null,
        bloqueado_en: null,
        anonimizado_en: null,
        razon_social: datos.razon_social ?? null,
        rfc: datos.rfc ?? null,
        regimen_fiscal: datos.regimen_fiscal ?? null,
        cp_fiscal: datos.cp_fiscal ?? null,
        uso_cfdi_defecto: datos.uso_cfdi_defecto ?? null,
        correo: datos.correo ?? null,
        telefono: datos.telefono ?? null,
        whatsapp: datos.whatsapp ?? null,
        responsable_id: responsable,
        limite_credito: datos.limite_credito ?? null,
        dias_credito: datos.dias_credito ?? 0,
        acepta_contacto: datos.acepta_contacto ?? true,
      },
    }));
  }

  editar(id: string, entrada: unknown, revisionLocal: number) {
    const { version, ...campos } = clienteActualizarSchema.parse(entrada);
    const cambios = datosJson(campos);
    if (Object.keys(cambios).length === 0) throw new ErrorEscrituraLocal();
    return this.escribir('actualizar', id, revisionLocal, (anterior, fecha) => {
      if (!anterior || anterior.version !== version) throw new ErrorEscrituraLocal();
      return {
        entrada: cambios,
        datos: clienteSchema.parse({
          ...anterior,
          ...cambios,
          actualizado_en: fecha,
          actualizado_por: this.contexto.membresia_id,
        }),
      };
    });
  }

  borrar(id: string, revisionLocal: number) {
    return this.escribir('eliminar', id, revisionLocal, (anterior, fecha) => {
      if (!anterior) throw new ErrorEscrituraLocal();
      const datos: Cliente = {
        ...anterior,
        eliminado_en: fecha,
        actualizado_en: fecha,
        actualizado_por: this.contexto.membresia_id,
      };
      return { entrada: {}, datos };
    });
  }
}

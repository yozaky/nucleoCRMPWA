import { crearId, idSchema, pagoRegistrarEntradaSchema, type PagoRegistrarEntrada } from 'shared';
import { BaseLocal } from './base-local.js';
import type { ContextoLocal } from './modelos-locales.js';
export interface IntentoPago {
  readonly clave: string;
  readonly entrada: PagoRegistrarEntrada;
}
const CLAVE = 'pago:intencion';
/** Conserva un intento REST incierto; nunca lo agrega a la cola de sync. */
export class IntencionPago {
  constructor(
    private readonly base: BaseLocal,
    private readonly contexto: ContextoLocal,
  ) {}
  private async recuperar(): Promise<IntentoPago | null> {
    const fila = await this.base.meta.get(CLAVE);
    if (!fila) return null;
    if (fila.valor === null)
      throw new Error(
        'El intento de pago guardado no es válido. Revisa tus recibos antes de registrar otro pago.',
      );
    const d: unknown = JSON.parse(fila.valor);
    if (
      !d ||
      typeof d !== 'object' ||
      !('clave' in d) ||
      !('entrada' in d) ||
      Object.keys(d).length !== 2
    )
      throw new Error(
        'El intento de pago guardado no es válido. Revisa tus recibos antes de registrar otro pago.',
      );
    return { clave: idSchema.parse(d.clave), entrada: pagoRegistrarEntradaSchema.parse(d.entrada) };
  }
  leer() {
    return this.base.transaction('r', this.base.meta, async () => {
      await this.base.comprobarContexto(this.contexto);
      return this.recuperar();
    });
  }
  preparar(entrada: PagoRegistrarEntrada) {
    const e = pagoRegistrarEntradaSchema.parse(entrada);
    return this.base.transaction('rw', this.base.meta, async () => {
      await this.base.comprobarContexto(this.contexto);
      const anterior = await this.recuperar();
      if (anterior) {
        if (JSON.stringify(anterior.entrada) !== JSON.stringify(e))
          throw new Error(
            'Hay otro intento de pago por comprobar. Abre de nuevo el formulario para recuperarlo.',
          );
        return anterior;
      }
      const intento = { clave: crearId(), entrada: e };
      await this.base.meta.add({ clave: CLAVE, valor: JSON.stringify(intento) });
      return intento;
    });
  }
  terminar(clave: string) {
    return this.base.transaction('rw', this.base.meta, async () => {
      await this.base.comprobarContexto(this.contexto);
      const actual = await this.recuperar();
      if (!actual) return;
      if (actual.clave !== clave)
        throw new Error('El intento de pago cambió. Revisa los recibos antes de continuar.');
      await this.base.meta.delete(CLAVE);
    });
  }
  corregir(clave: string, entrada: PagoRegistrarEntrada) {
    const e = pagoRegistrarEntradaSchema.parse(entrada);
    return this.base.transaction('rw', this.base.meta, async () => {
      await this.base.comprobarContexto(this.contexto);
      const actual = await this.recuperar();
      if (!actual || actual.clave !== clave)
        throw new Error('El intento de pago cambió. Abre de nuevo el formulario.');
      const intento = { clave: actual.clave, entrada: e };
      await this.base.meta.put({ clave: CLAVE, valor: JSON.stringify(intento) });
      return intento;
    });
  }
}

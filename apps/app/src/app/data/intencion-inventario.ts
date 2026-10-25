import { crearId, idSchema, inventarioComandoSchema, type InventarioComando } from 'shared';
import { BaseLocal } from './base-local.js';
import type { ContextoLocal } from './modelos-locales.js';
export interface IntentoInventario {
  readonly clave: string;
  readonly comando: InventarioComando;
}
const CLAVE = 'inventario:intencion';
/** Captura REST estable; no altera existencias ni agrega operaciones de sincronización. */
export class IntencionInventario {
  constructor(
    private readonly base: BaseLocal,
    private readonly contexto: ContextoLocal,
  ) {}
  private async recuperar(): Promise<IntentoInventario | null> {
    const f = await this.base.meta.get(CLAVE);
    if (!f) return null;
    const d: unknown = JSON.parse(f.valor ?? 'null');
    if (
      !d ||
      typeof d !== 'object' ||
      !('clave' in d) ||
      !('comando' in d) ||
      Object.keys(d).length !== 2
    )
      throw new Error(
        'El intento de inventario guardado no es válido. Revisa el kardex antes de continuar.',
      );
    return { clave: idSchema.parse(d.clave), comando: inventarioComandoSchema.parse(d.comando) };
  }
  leer() {
    return this.base.transaction('r', this.base.meta, async () => {
      await this.base.comprobarContexto(this.contexto);
      return this.recuperar();
    });
  }
  preparar(comando: InventarioComando) {
    const c = inventarioComandoSchema.parse(comando);
    return this.base.transaction('rw', this.base.meta, async () => {
      await this.base.comprobarContexto(this.contexto);
      const anterior = await this.recuperar();
      if (anterior) {
        if (JSON.stringify(anterior.comando) !== JSON.stringify(c))
          throw new Error(
            'Hay otra captura de inventario por comprobar. Recupérala antes de continuar.',
          );
        return anterior;
      }
      const intento = { clave: crearId(), comando: c };
      await this.base.meta.add({ clave: CLAVE, valor: JSON.stringify(intento) });
      return intento;
    });
  }
  corregir(clave: string, comando: InventarioComando) {
    const c = inventarioComandoSchema.parse(comando);
    return this.base.transaction('rw', this.base.meta, async () => {
      await this.base.comprobarContexto(this.contexto);
      const actual = await this.recuperar();
      if (!actual || actual.clave !== clave)
        throw new Error('El intento de inventario cambió. Abre de nuevo el formulario.');
      const intento = { clave: actual.clave, comando: c };
      await this.base.meta.put({ clave: CLAVE, valor: JSON.stringify(intento) });
      return intento;
    });
  }
  terminar(clave: string) {
    return this.base.transaction('rw', this.base.meta, async () => {
      await this.base.comprobarContexto(this.contexto);
      const actual = await this.recuperar();
      if (!actual) return;
      if (actual.clave !== clave)
        throw new Error(
          'El intento de inventario cambió. Comprueba el movimiento antes de continuar.',
        );
      await this.base.meta.delete(CLAVE);
    });
  }
  retirarCosto() {
    return this.base.transaction('rw', this.base.meta, async () => {
      await this.base.comprobarContexto(this.contexto);
      let i: IntentoInventario | null;
      try {
        i = await this.recuperar();
      } catch {
        // La captura inválida conserva su clave para revisión y no habilita un envío nuevo.
        return;
      }
      if (i?.comando.tipo === 'entrada' && i.comando.entrada.costo_unitario !== null)
        await this.base.meta.put({
          clave: CLAVE,
          valor: JSON.stringify({
            ...i,
            comando: { tipo: 'entrada', entrada: { ...i.comando.entrada, costo_unitario: null } },
          }),
        });
    });
  }
}

import { FormArray, FormControl, FormGroup, Validators } from '@angular/forms';
import { cotizacionPartidaCrearSchema, type CotizacionCrearEntrada } from 'shared';
import { validarCampo } from '../acceso/formulario-acceso.js';
export type PartidaEntradaCotizacion = CotizacionCrearEntrada['partidas'][number];
export function crearPartidaBorrador(e: Partial<PartidaEntradaCotizacion> = {}) {
  const c = cotizacionPartidaCrearSchema.shape;
  const texto = (valor: string, esquema: { safeParse(v: unknown): { success: boolean } }) =>
    new FormControl(valor, { nonNullable: true, validators: validarCampo(esquema) });
  return new FormGroup({
    producto_id: new FormControl<string | null>(e.producto_id ?? null),
    impuesto_id: new FormControl<string | null>(e.impuesto_id ?? null),
    descripcion: texto(e.descripcion ?? '', c.descripcion),
    unidad: texto(e.unidad ?? 'pieza', c.unidad),
    cantidad: texto(e.cantidad ?? '1', c.cantidad),
    precio_unitario: texto(e.precio_unitario ?? '0.00', c.precio_unitario),
    descuento_pct: texto(e.descuento_pct ?? '0', c.descuento_pct),
    tasa_impuesto: texto(e.tasa_impuesto ?? '0.1600', c.tasa_impuesto),
    exento: new FormControl(e.exento ?? false, { nonNullable: true }),
    precio_incluye_iva: new FormControl(e.precio_incluye_iva ?? false, { nonNullable: true }),
  });
}
export type FormularioPartida = ReturnType<typeof crearPartidaBorrador>;
export function crearPartidasBorrador(
  entradas: readonly Partial<PartidaEntradaCotizacion>[] = [{}],
) {
  return new FormArray(entradas.map(crearPartidaBorrador), {
    validators: [Validators.minLength(1), Validators.maxLength(100), Validators.required],
  });
}
export type FormularioPartidas = ReturnType<typeof crearPartidasBorrador>;
export function entradaPartidas(formulario: FormularioPartidas): PartidaEntradaCotizacion[] {
  return formulario.getRawValue().map((p, orden) => ({ ...p, orden }));
}

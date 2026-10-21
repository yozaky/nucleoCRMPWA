import { TestBed } from '@angular/core/testing';
import { afterEach, expect, it } from 'vitest';
import { crearId } from 'shared';
import { CotizacionPartidasComponent } from './cotizacion-partidas.component.js';
import { crearPartidaBorrador, crearPartidasBorrador } from './partidas-borrador.js';
import { NotasVentaListaComponent } from './notas-venta-lista.component.js';
import type { NotaVentaFila } from './presentacion-ventas.js';
afterEach(() => TestBed.resetTestingModule());
it('una partida de origen conserva su importe visible cuando se bloquea la edición', () => {
  const partidas = crearPartidasBorrador();
  partidas.clear();
  partidas.push(
    crearPartidaBorrador({
      descripcion: 'Servicio sintético',
      unidad: 'Servicio',
      cantidad: '1.500',
      precio_unitario: '0.03',
      precio_incluye_iva: false,
      descuento_pct: '0',
      tasa_impuesto: '0.16',
    }),
  );
  partidas.disable();
  const f = TestBed.createComponent(CotizacionPartidasComponent);
  f.componentRef.setInput('formulario', partidas);
  expect(f.componentInstance.total(partidas.at(0))).toBe('0.06');
  expect(f.componentInstance.totales()?.total).toBe('0.06');
});
it('ordena por saldo exacto aunque el orden de totales sea distinto', () => {
  const base = {
    id: crearId(),
    folio: 'NV-000001',
    cliente_nombre: 'Cliente sintético',
    estado: 'emitida',
    fecha_emision: '2026-10-21',
    fecha_vencimiento: '2026-10-21',
    estatus_cobro: 'parcial',
  } as const;
  const filas: NotaVentaFila[] = [
    { ...base, total: '20.00', saldo: '2.00' },
    { ...base, id: crearId(), folio: 'NV-000002', total: '10.00', saldo: '9.00' },
  ];
  const f = TestBed.createComponent(NotasVentaListaComponent);
  f.componentRef.setInput('filas', filas);
  f.componentInstance.orden.set('saldo');
  expect(f.componentInstance.ordenadas().map((f) => f.saldo)).toEqual(['2.00', '9.00']);
  f.componentInstance.ordenar('saldo');
  expect(f.componentInstance.ordenadas().map((f) => f.saldo)).toEqual(['9.00', '2.00']);
});

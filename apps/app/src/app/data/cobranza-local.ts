import { Decimal } from 'decimal.js';
import { liveQuery } from 'dexie';
import { from, switchMap } from 'rxjs';
import {
  zonaHorariaSchema,
  type CobranzaConsulta,
  type CobranzaResumen,
  type CobranzaVencidas,
  type EstadoCuentaConsulta,
  type EstadoCuentaRespuesta,
  type MonedaNegocio,
} from 'shared';
import type { DatosDispositivoService } from '../core/datos-dispositivo.service.js';
import { CORTE_COBRANZA_LOCAL, type FilaCobranzaGuardada } from './cobranza-descargada.js';
import { diaEnZona } from './crm-fechas.js';
import type { DatosSesion } from './datos-sesion.js';
import { leerSesionGuardada } from './lectura-sesion.js';

const Importe = Decimal.clone({ precision: 40 });
type NotaCuenta = EstadoCuentaRespuesta['notas'][number];
type Pago = EstadoCuentaRespuesta['pagos'][number];
type Cliente = Pick<EstadoCuentaRespuesta['cliente'], 'id' | 'nombre' | 'telefono'>;

function paginar<T extends { id: string }>(filas: T[], limite: number, cursor?: string) {
  const ordenadas = filas
    .filter((f) => !cursor || f.id > cursor)
    .sort((a, b) => a.id.localeCompare(b.id));
  return {
    datos: ordenadas.slice(0, limite),
    siguiente: ordenadas.length > limite ? (ordenadas[limite - 1]?.id ?? null) : null,
  };
}

const suma = (importes: string[]) => importes.reduce((total, v) => total.plus(v), new Importe(0));
function acumular(notas: NotaCuenta[], pagos: Pago[]) {
  const pendientes = notas.filter((n) => !new Importe(n.saldo).isZero());
  const vencidas = pendientes.filter((n) => n.estatus_cobro === 'vencida');
  const saldoNotas = suma(pendientes.map((n) => n.saldo));
  const favor = suma(pagos.map((p) => p.sin_aplicar));
  return {
    saldoNotas,
    favor,
    saldo: saldoNotas.minus(favor),
    saldoVencido: suma(vencidas.map((n) => n.saldo)),
    pendientes: pendientes.length,
    vencidas,
  };
}

export class CobranzaLocal {
  constructor(private readonly datos: DatosSesion) {}

  private async leer(id?: string, elegida?: MonedaNegocio) {
    const ambito = this.datos.actual();
    if (!ambito) return null;
    const { base } = this.datos;
    const contexto = ambito.contexto;
    const empresa = contexto.empresa_id;
    const corte = await base.transaction('r', base.meta, base.cobranza, async () => {
      await base.comprobarContexto(contexto);
      const [sesion, huella, corte, zona] = await base.meta.bulkGet([
        'sesion:lectura',
        'sync:acceso',
        CORTE_COBRANZA_LOCAL,
        'empresa:zona_horaria',
      ]);
      const guardada = leerSesionGuardada(sesion?.valor);
      const lectura = guardada?.lectura;
      const alcance = lectura?.permisos.find((p) => p.clave === 'cobranza.ver')?.alcance;
      const clientes = lectura?.permisos.find((p) => p.clave === 'clientes.ver')?.alcance;
      if (
        !lectura ||
        guardada.epoca !== contexto.epoca ||
        guardada.huella !== huella?.valor ||
        lectura.usuario.id !== contexto.usuario_id ||
        lectura.empresa.id !== empresa ||
        lectura.membresia.id !== contexto.membresia_id ||
        lectura.modo === 'exportacion' ||
        !lectura.capacidades.includes('ventas') ||
        !alcance ||
        !clientes ||
        !corte?.valor
      )
        return null;

      const zona_horaria = zonaHorariaSchema.parse(zona?.valor);
      const filas = id
        ? await base.cobranza
            .where('[empresa_id+fase+cliente_id]')
            .equals([empresa, 'corte', id])
            .toArray()
        : await base.cobranza.where('[empresa_id+fase]').equals([empresa, 'corte']).toArray();
      return {
        filas,
        alcance,
        propios: alcance === 'propios',
        clientesPropios: clientes === 'propios',
        membresia: contexto.membresia_id,
        moneda: elegida ?? lectura.empresa.moneda ?? 'MXN',
        fecha_corte: diaEnZona(corte.valor, zona_horaria),
        zona_horaria,
      };
    });
    if (!corte || !this.datos.vigente(ambito)) return null;

    const datos = new Map<string, { cliente: Cliente; notas: NotaCuenta[]; pagos: Pago[] }>();
    for (const f of corte.filas) {
      if (f.entidad !== 'cliente' || !f.datos) continue;
      const { responsable_id, ...cliente } = f.datos;
      // La proyección de caja no incluye responsable. El servidor filtra antes de descargarla.
      if (
        corte.clientesPropios &&
        responsable_id !== undefined &&
        responsable_id !== corte.membresia
      )
        continue;
      datos.set(f.id, { cliente, notas: [], pagos: [] });
    }
    for (const f of corte.filas) {
      const cuenta = datos.get(f.cliente_id);
      if (!cuenta || !f.datos) continue;
      if (
        f.entidad === 'nota_venta' &&
        (f.datos.moneda ?? 'MXN') === corte.moneda &&
        (!corte.propios || f.datos.vendedor_id === corte.membresia)
      ) {
        const nota = this.nota(f, corte.fecha_corte);
        if (nota) cuenta.notas.push(nota);
      }
      if (
        f.entidad === 'pago' &&
        (f.datos.moneda ?? 'MXN') === corte.moneda &&
        (!corte.propios || f.datos.creado_por === corte.membresia)
      ) {
        cuenta.pagos.push(f.datos);
      }
    }
    return {
      datos,
      alcance: corte.alcance,
      fecha_corte: corte.fecha_corte,
      zona_horaria: corte.zona_horaria,
      moneda: corte.moneda,
    };
  }

  private nota(
    fila: Extract<FilaCobranzaGuardada, { entidad: 'nota_venta' }>,
    hoy: string,
  ): NotaCuenta | null {
    const { fecha_emision, fecha_vencimiento, folio, total, total_pagado, saldo } = fila.datos;
    if (!fecha_vencimiento) return null;
    const estatus_cobro = new Importe(saldo).isZero()
      ? 'pagada'
      : fecha_vencimiento < hoy
        ? 'vencida'
        : new Importe(total_pagado).isZero()
          ? 'pendiente'
          : 'parcial';
    return {
      id: fila.id,
      fecha_emision,
      fecha_vencimiento,
      folio,
      total,
      total_pagado,
      saldo,
      estatus_cobro,
    };
  }

  async resumen(q: CobranzaConsulta, vista: 'clientes' | 'vencidas') {
    const corte = await this.leer(undefined, q.moneda);
    if (!corte) return null;
    const { datos, ...meta } = corte;
    const clientes: CobranzaResumen['datos'] = [];
    const vencidas: CobranzaVencidas['datos'] = [];
    let notasTotal = new Importe(0),
      vencidoTotal = new Importe(0),
      favorTotal = new Importe(0);
    const buscar = q.q?.trim().toLocaleLowerCase('es-MX');
    for (const { cliente, notas, pagos } of datos.values()) {
      if (
        buscar &&
        !cliente.nombre.toLocaleLowerCase('es-MX').includes(buscar) &&
        !cliente.telefono?.includes(buscar)
      )
        continue;
      const a = acumular(notas, pagos);
      notasTotal = notasTotal.plus(a.saldoNotas);
      vencidoTotal = vencidoTotal.plus(a.saldoVencido);
      favorTotal = favorTotal.plus(a.favor);
      clientes.push({
        ...cliente,
        saldo: a.saldo.toFixed(2),
        saldo_vencido: a.saldoVencido.toFixed(2),
        notas_pendientes: a.pendientes,
        notas_vencidas: a.vencidas.length,
      });
      if (vista === 'vencidas') {
        for (const nota of a.vencidas) {
          vencidas.push({
            ...nota,
            cliente_id: cliente.id,
            cliente_nombre: cliente.nombre,
            dias_vencidos:
              (Date.parse(meta.fecha_corte) - Date.parse(nota.fecha_vencimiento)) / 86_400_000,
          });
        }
      }
    }
    const pagina = paginar(clientes, q.limit, vista === 'clientes' ? q.cursor : undefined);
    const facturas = paginar(vencidas, q.limit, q.cursor);
    const resumen: CobranzaResumen = {
      ...meta,
      datos: pagina.datos,
      siguiente_cursor: pagina.siguiente,
      total_notas_pendientes: notasTotal.toFixed(2),
      total_vencido: vencidoTotal.toFixed(2),
      saldo_a_favor: favorTotal.toFixed(2),
      saldo_clientes: notasTotal.minus(favorTotal).toFixed(2),
    };
    return {
      resumen,
      vencidas: facturas.datos,
      siguiente: vista === 'clientes' ? pagina.siguiente : facturas.siguiente,
    };
  }

  async estadoCuenta(id: string, q: EstadoCuentaConsulta): Promise<EstadoCuentaRespuesta | null> {
    const corte = await this.leer(id, q.moneda);
    if (!corte) return null;
    const { datos, ...meta } = corte;
    const d = datos.get(id);
    if (!d) return null;
    const a = acumular(d.notas, d.pagos);
    const enPeriodo = (fecha: string) =>
      (!q.fecha_desde || fecha >= q.fecha_desde) && (!q.fecha_hasta || fecha <= q.fecha_hasta);
    const notas = paginar(
      d.notas.filter((n) => enPeriodo(n.fecha_emision)),
      q.limit,
      q.cursor_notas,
    );
    const pagos = paginar(
      d.pagos.filter((p) => enPeriodo(p.fecha_pago)),
      q.limit,
      q.cursor_pagos,
    );
    const saldo = a.saldo.toFixed(2);
    return {
      ...meta,
      cliente: { ...d.cliente, saldo },
      saldo_actual: saldo,
      saldo_notas: a.saldoNotas.toFixed(2),
      saldo_a_favor: a.favor.toFixed(2),
      periodo: { fecha_desde: q.fecha_desde ?? null, fecha_hasta: q.fecha_hasta ?? null },
      notas: notas.datos,
      pagos: pagos.datos,
      siguiente_notas: notas.siguiente,
      siguiente_pagos: pagos.siguiente,
    };
  }
}

export function observarCobranzaLocal<T>(
  dispositivo: DatosDispositivoService,
  leer: (local: CobranzaLocal) => Promise<T>,
) {
  return from(dispositivo.abrir()).pipe(
    switchMap((datos) => from(liveQuery(() => leer(new CobranzaLocal(datos))))),
  );
}

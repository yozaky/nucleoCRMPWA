import type { NotaVentaDetalle } from 'shared';
import type { AccesoService } from '../../core/acceso.service.js';
import type { DatosDispositivoService } from '../../core/datos-dispositivo.service.js';
import { DescargasLocales } from '../../data/descargas-locales.js';

/** Solo incorpora una respuesta autorizada mientras conserva su sesión y ámbito local. */
export async function adoptarNotaVentaAutorizada(
  dispositivo: DatosDispositivoService,
  acceso: AccesoService,
  final: NotaVentaDetalle,
  referencia: ReturnType<AccesoService['sesion']>,
  vigente: () => boolean,
) {
  const datos = await dispositivo.abrir(),
    ambito = datos.actual();
  const comprobar = () => {
    if (
      !referencia ||
      referencia !== acceso.sesion() ||
      !ambito ||
      !datos.vigente(ambito) ||
      ambito.contexto.usuario_id !== referencia.perfil.usuario.id ||
      ambito.contexto.empresa_id !== referencia.perfil.empresa.id ||
      ambito.contexto.membresia_id !== referencia.perfil.membresia.id ||
      final.nota_venta.empresa_id !== referencia.perfil.empresa.id ||
      !vigente()
    )
      throw new Error('El acceso cambió. Vuelve a abrir el documento.');
  };
  comprobar();
  await datos.base.transaction('rw', datos.base.tables, async () => {
    comprobar();
    await new DescargasLocales(datos.base, ambito!.contexto).adoptarNotaVenta({
      ...final.nota_venta,
      cliente_nombre: final.cliente_nombre,
      partidas: final.partidas.map((p) => {
        const copia = { ...p };
        delete copia.costo_unitario;
        return copia;
      }),
    });
    comprobar();
  });
}

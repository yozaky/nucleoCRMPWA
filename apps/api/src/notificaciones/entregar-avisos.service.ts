import { Injectable } from '@nestjs/common';
import { idSchema, pushRegistrarSchema, type Rol } from 'shared';
import { PrismaService } from '../common/prisma.js';
import { TenantContext } from '../common/tenant-context.js';
import { TenantGuard } from '../auth/tenant.guard.js';
import { AutorizacionService } from '../auth/autorizacion.service.js';
import { DerechosService } from '../planes/derechos.service.js';
import { TransportePush } from './transporte-push.js';
type Candidato = {
  id: string;
  push_id: string;
  usuario_id: string;
  membresia_id: string;
  rol: Rol;
};
@Injectable()
export class EntregarAvisosService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenant: TenantContext,
    private readonly membresias: TenantGuard,
    private readonly autorizacion: AutorizacionService,
    private readonly derechos: DerechosService,
    private readonly transporte: TransportePush,
  ) {}
  async procesar(empresaId: string) {
    const empresa_id = idSchema.parse(empresaId),
      tipos = ['webpush', 'fcm'].filter((t) => this.transporte.disponible(t as 'webpush' | 'fcm'));
    if (!tipos.length) return 0;
    const filas = await this.prisma.cliente.$transaction(async (db) => {
      await db.$queryRaw`SELECT set_config('app.empresa_id',${empresa_id},true)`;
      return db.$queryRaw<Candidato[]>`
    SELECT n.id,p.id push_id,n.usuario_id,m.id membresia_id,r.clave rol
    FROM notificacion n JOIN membresia m ON m.empresa_id=n.empresa_id AND m.usuario_id=n.usuario_id
    JOIN rol r ON r.id=m.rol_id JOIN dispositivo d ON d.usuario_id=n.usuario_id
    JOIN push_suscripcion p ON p.dispositivo_id=d.id
    LEFT JOIN notificacion_entrega e ON e.empresa_id=n.empresa_id AND e.notificacion_id=n.id AND e.push_suscripcion_id=p.id
    WHERE n.empresa_id=${empresa_id}::uuid AND n.eliminado_en IS NULL AND n.leida_en IS NULL
      AND n.creado_en>=clock_timestamp()-interval '24 hours' AND n.creado_en>=p.registrada_en
      AND p.activa AND p.tipo=ANY(${tipos}::text[]) AND m.estado='activa' AND m.eliminado_en IS NULL
      AND EXISTS(SELECT 1 FROM sesion s WHERE s.usuario_id=n.usuario_id AND s.empresa_id=n.empresa_id
        AND s.dispositivo_id=d.id AND s.revocada_en IS NULL AND s.usada_en IS NULL AND s.expira_en>clock_timestamp())
      AND (e.notificacion_id IS NULL OR (e.estado='pendiente' AND e.proximo_intento<=clock_timestamp()))
    ORDER BY n.id,p.id LIMIT 20`;
    });
    let enviadas = 0;
    const fin = Date.now() + 50000;
    for (const f of filas) {
      if (Date.now() > fin) break;
      enviadas += await this.tenant.ejecutar(
        { empresa_id, usuario_id: f.usuario_id, membresia_id: f.membresia_id, rol: f.rol },
        () => this.entregar(f),
      );
    }
    if (filas.length === 20)
      await this.prisma.cliente
        .$executeRaw`UPDATE nucleo_jobs.agenda_push SET revisar_desde=LEAST(revisar_desde,clock_timestamp()+interval '60 seconds') WHERE empresa_id=${empresa_id}::uuid`;
    return enviadas;
  }
  private async entregar(f: Candidato) {
    const db = this.tenant.db,
      { empresa_id, usuario_id } = this.tenant.sesion;
    await db.$queryRaw`SELECT id FROM empresa WHERE id=${empresa_id}::uuid FOR SHARE`;
    await db.$queryRaw`SELECT id FROM notificacion WHERE empresa_id=${empresa_id}::uuid AND id=${f.id}::uuid FOR UPDATE`;
    const n = await db.notificacion.findFirst({
      where: {
        empresa_id,
        id: f.id,
        usuario_id,
        leida_en: null,
        eliminado_en: null,
        creado_en: { gte: new Date(Date.now() - 86400000) },
      },
    });
    const p = await db.pushSuscripcion.findFirst({
      where: { id: f.push_id, activa: true, dispositivo: { is: { usuario_id } } },
    });
    if (!n || !p || n.creado_en < p.registrada_en) return 0;
    const sesion = await db.sesion.findFirst({
      where: {
        empresa_id,
        usuario_id,
        dispositivo_id: p.dispositivo_id,
        revocada_en: null,
        usada_en: null,
        expira_en: { gt: new Date() },
      },
    });
    if (!sesion) return 0;
    await db.$executeRaw`INSERT INTO notificacion_entrega(empresa_id,notificacion_id,push_suscripcion_id) VALUES(${empresa_id}::uuid,${n.id}::uuid,${p.id}::uuid) ON CONFLICT DO NOTHING`;
    const [e] = await db.$queryRaw<
      Array<{ estado: string; intentos: number; proximo_intento: Date }>
    >`SELECT estado,intentos,proximo_intento FROM notificacion_entrega WHERE empresa_id=${empresa_id}::uuid AND notificacion_id=${n.id}::uuid AND push_suscripcion_id=${p.id}::uuid`;
    if (!e || e.estado !== 'pendiente' || e.proximo_intento > new Date()) return 0;
    let permitido: boolean;
    try {
      await this.membresias.canActivate();
      const d = await this.derechos.vigentes(),
        perfil = await this.autorizacion.perfil();
      permitido = d.modo === 'escritura';
      if (n.tipo === 'cobro') {
        const config = await db.configCobranza.findUnique({ where: { empresa_id } });
        permitido &&=
          !!config?.notificar_push &&
          d.capacidades.includes('ventas') &&
          perfil.permisos.some((x) => x.clave === 'cobranza.cobrar');
        const clientesPropios =
          perfil.permisos.find((x) => x.clave === 'clientes.ver')?.alcance === 'propios';
        const notasPropias =
          perfil.permisos.find((x) => x.clave === 'cobranza.ver')?.alcance === 'propios';
        permitido &&=
          perfil.permisos.some((x) => x.clave === 'clientes.ver') &&
          perfil.permisos.some((x) => x.clave === 'cobranza.ver') &&
          n.ref_tipo === 'recordatorio_cobro' &&
          !!n.ref_id;
        if (permitido) {
          const r = await db.recordatorioCobro.findFirst({
            where: {
              empresa_id,
              id: n.ref_id!,
              destinatario_id: f.membresia_id,
              estado: { in: ['pendiente', 'notificado'] },
              eliminado_en: null,
              cliente: {
                is: {
                  eliminado_en: null,
                  bloqueado_en: null,
                  anonimizado_en: null,
                  acepta_contacto: true,
                  ...(clientesPropios ? { responsable_id: f.membresia_id } : {}),
                },
              },
              nota_venta: {
                is: {
                  estado: 'emitida',
                  eliminado_en: null,
                  saldo: { gt: 0 },
                  ...(notasPropias ? { vendedor_id: f.membresia_id } : {}),
                },
              },
            },
          });
          permitido = !!r;
        }
      } else if (n.tipo === 'tarea') {
        permitido &&=
          d.capacidades.includes('crm_avanzado') &&
          d.capacidades.includes('crm') &&
          perfil.permisos.some((x) => x.clave === 'crm.tareas');
        const propia = perfil.permisos.find((x) => x.clave === 'crm.tareas')?.alcance === 'propios';
        const tarea =
          n.ref_tipo === 'tarea' && n.ref_id
            ? await db.tarea.findFirst({
                where: {
                  empresa_id,
                  id: n.ref_id,
                  eliminado_en: null,
                  estado: 'pendiente',
                  ...(propia ? { asignada_a: f.membresia_id } : {}),
                },
              })
            : null;
        permitido &&= !!tarea;
        if (tarea?.cliente_id) {
          const propiaCliente =
            perfil.permisos.find((x) => x.clave === 'clientes.ver')?.alcance === 'propios';
          const cl = await db.cliente.findFirst({
            where: {
              empresa_id,
              id: tarea.cliente_id,
              eliminado_en: null,
              bloqueado_en: null,
              anonimizado_en: null,
              ...(propiaCliente ? { responsable_id: f.membresia_id } : {}),
            },
          });
          permitido &&= !!cl && perfil.permisos.some((x) => x.clave === 'clientes.ver');
        }
      } else if (n.tipo === 'limite_plan')
        permitido &&= perfil.permisos.some((x) => x.clave === 'plan.administrar');
    } catch {
      permitido = false;
    }
    const entrada = pushRegistrarSchema.safeParse(
      p.tipo === 'webpush'
        ? { tipo: 'webpush', endpoint: p.endpoint_o_token, claves: p.claves }
        : { tipo: 'fcm', token: p.endpoint_o_token },
    );
    const r = permitido && entrada.success ? await this.transporte.enviar(entrada.data) : 'omitida';
    if (r === 'desactivada') return 0;
    const intentos = e.intentos + 1;
    const estado =
      r === 'enviada'
        ? 'enviada'
        : r === 'reintentar' && intentos < 5
          ? 'pendiente'
          : r === 'omitida' || r === 'caducada'
            ? 'omitida'
            : 'agotada';
    const demora = [60, 300, 900, 3600][Math.min(intentos - 1, 3)]!;
    await db.$executeRaw`UPDATE notificacion_entrega SET estado=${estado},intentos=${intentos},enviada_en=${r === 'enviada' ? new Date() : null},proximo_intento=clock_timestamp()+${demora}::int*interval '1 second' WHERE empresa_id=${empresa_id}::uuid AND notificacion_id=${n.id}::uuid AND push_suscripcion_id=${p.id}::uuid`;
    if (estado === 'pendiente')
      await db.$executeRaw`UPDATE nucleo_jobs.agenda_push SET revisar_desde=LEAST(revisar_desde,clock_timestamp()+${demora}::int*interval '1 second') WHERE empresa_id=${empresa_id}::uuid`;
    if (r === 'caducada')
      await db.pushSuscripcion.updateMany({ where: { id: p.id }, data: { activa: false } });
    if (r === 'enviada')
      await db.notificacion.updateMany({
        where: { empresa_id, id: n.id, push_enviada_en: null },
        data: { push_enviada_en: new Date() },
      });
    return r === 'enviada' ? 1 : 0;
  }
}

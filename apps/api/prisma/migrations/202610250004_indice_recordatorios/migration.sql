BEGIN;
CREATE INDEX nota_venta_recordatorio_idx ON public.nota_venta(empresa_id,fecha_vencimiento,id)
 WHERE estado='emitida' AND eliminado_en IS NULL AND saldo>0;
COMMIT;

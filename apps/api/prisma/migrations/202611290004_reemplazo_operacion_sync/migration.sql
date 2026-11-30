BEGIN;
ALTER TABLE public.operacion_sync
  ADD COLUMN reemplaza_op_id uuid,
  ADD CONSTRAINT operacion_sync_reemplazo_distinto_check CHECK (op_id <> reemplaza_op_id),
  ADD CONSTRAINT operacion_sync_reemplazo_fk FOREIGN KEY (empresa_id, reemplaza_op_id)
    REFERENCES public.operacion_sync(empresa_id, op_id) ON DELETE NO ACTION ON UPDATE NO ACTION;
CREATE UNIQUE INDEX operacion_sync_reemplazo_uq
  ON public.operacion_sync(empresa_id, reemplaza_op_id);
COMMIT;

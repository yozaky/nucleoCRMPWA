BEGIN;

-- Índice global de identidad: no contiene datos comerciales, nombres ni permisos.
CREATE TABLE acceso_membresia (
  membresia_id uuid PRIMARY KEY,
  usuario_id uuid NOT NULL,
  empresa_id uuid NOT NULL,
  CONSTRAINT acceso_membresia_empresa_id_membresia_id_fkey FOREIGN KEY (empresa_id,membresia_id)
    REFERENCES membresia (empresa_id,id) ON DELETE CASCADE ON UPDATE NO ACTION,
  CONSTRAINT acceso_membresia_usuario_id_fkey FOREIGN KEY (usuario_id)
    REFERENCES usuario (id) ON DELETE RESTRICT ON UPDATE NO ACTION,
  CONSTRAINT acceso_membresia_empresa_id_fkey FOREIGN KEY (empresa_id)
    REFERENCES empresa (id) ON DELETE RESTRICT ON UPDATE NO ACTION
);
CREATE INDEX acceso_membresia_usuario_id_membresia_id_idx ON acceso_membresia (usuario_id,membresia_id);
CREATE INDEX acceso_membresia_empresa_id_membresia_id_idx ON acceso_membresia (empresa_id,membresia_id);
REVOKE INSERT, UPDATE, DELETE ON acceso_membresia FROM nucleo_app;

-- La proyección solo la escribe el trigger y usa NEW, sin consultar otras empresas.
CREATE FUNCTION public.indexar_acceso_membresia() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public
AS $$
BEGIN
  INSERT INTO public.acceso_membresia (membresia_id,usuario_id,empresa_id)
    VALUES (NEW.id,NEW.usuario_id,NEW.empresa_id)
    ON CONFLICT (membresia_id) DO UPDATE
      SET usuario_id=EXCLUDED.usuario_id,empresa_id=EXCLUDED.empresa_id;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.indexar_acceso_membresia() FROM PUBLIC, nucleo_app;
CREATE TRIGGER acceso_indexado AFTER INSERT OR UPDATE ON membresia
  FOR EACH ROW EXECUTE FUNCTION public.indexar_acceso_membresia();

-- Solo el dueño durante esta migración puede copiar los identificadores preexistentes.
-- La política no es visible fuera de esta transacción y no concede nada a nucleo_app.
CREATE POLICY traslado_acceso ON membresia FOR SELECT TO nucleo_migrator USING (true);
INSERT INTO acceso_membresia (membresia_id,usuario_id,empresa_id)
  SELECT id,usuario_id,empresa_id FROM membresia ON CONFLICT DO NOTHING;
DROP POLICY traslado_acceso ON membresia;
COMMIT;

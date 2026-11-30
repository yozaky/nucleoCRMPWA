CREATE TABLE titular_facturacion (
  empresa_id uuid PRIMARY KEY REFERENCES empresa(id) ON DELETE RESTRICT,
  titular_id uuid,
  propuesta_id uuid,
  propuesto_id uuid,
  propuesto_por uuid,
  propuesta_hasta timestamptz,
  FOREIGN KEY (empresa_id, titular_id) REFERENCES membresia(empresa_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (empresa_id, propuesto_id) REFERENCES membresia(empresa_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (empresa_id, propuesto_por) REFERENCES membresia(empresa_id, id) ON DELETE RESTRICT,
  CONSTRAINT titular_facturacion_propuesta_completa
    CHECK (num_nonnulls(propuesta_id, propuesto_id, propuesto_por, propuesta_hasta) IN (0, 4)),
  CONSTRAINT titular_facturacion_propuesta_distinta CHECK (propuesto_id <> propuesto_por)
);

ALTER TABLE titular_facturacion OWNER TO nucleo_migrator;
SELECT public.habilitar_rls('public.titular_facturacion'::regclass);
REVOKE ALL ON TABLE titular_facturacion FROM PUBLIC, nucleo_app;
GRANT SELECT, INSERT, UPDATE ON TABLE titular_facturacion TO nucleo_app;

CREATE TABLE intento_pago_stripe (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  empresa_id uuid NOT NULL REFERENCES empresa(id) ON DELETE RESTRICT,
  titular_id uuid NOT NULL,
  plan_id uuid NOT NULL REFERENCES plan(id) ON DELETE RESTRICT,
  precio_externo text NOT NULL,
  monto_centavos integer NOT NULL CHECK (monto_centavos > 0),
  estado text NOT NULL DEFAULT 'pendiente' CHECK (estado IN ('pendiente', 'pagado', 'cerrado')),
  sesion_id uuid NOT NULL,
  autorizado_hasta timestamptz NOT NULL,
  creado_en timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  checkout_externo text,
  suscripcion_externa text,
  cliente_externo text,
  FOREIGN KEY (empresa_id, titular_id) REFERENCES membresia(empresa_id, id) ON DELETE RESTRICT
);

CREATE INDEX intento_pago_stripe_empresa_id_estado_idx ON intento_pago_stripe (empresa_id, estado);
CREATE UNIQUE INDEX intento_pago_stripe_abierto_uq ON intento_pago_stripe (empresa_id)
  WHERE estado <> 'cerrado';
CREATE UNIQUE INDEX suscripcion_referencia_proveedor_uq
  ON suscripcion (empresa_id, proveedor_pago, referencia_externa);
CREATE UNIQUE INDEX cobro_suscripcion_referencia_proveedor_uq
  ON cobro_suscripcion (empresa_id, proveedor, referencia_externa);

ALTER TABLE intento_pago_stripe OWNER TO nucleo_migrator;
ALTER TABLE intento_pago_stripe ENABLE ROW LEVEL SECURITY;
ALTER TABLE intento_pago_stripe FORCE ROW LEVEL SECURITY;
CREATE POLICY aislamiento ON intento_pago_stripe
  USING (empresa_id = NULLIF(current_setting('app.empresa_id', true), '')::uuid)
  WITH CHECK (empresa_id = NULLIF(current_setting('app.empresa_id', true), '')::uuid);
REVOKE ALL ON TABLE intento_pago_stripe FROM PUBLIC, nucleo_app;
GRANT SELECT, INSERT, UPDATE ON TABLE intento_pago_stripe TO nucleo_app;

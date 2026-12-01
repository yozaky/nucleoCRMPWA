ALTER TABLE auth_token DROP CONSTRAINT auth_token_tipo_check;
ALTER TABLE auth_token ADD CONSTRAINT auth_token_tipo_check
  CHECK (tipo IN ('verificar_correo', 'restablecer_password', 'confirmar_facturacion'));

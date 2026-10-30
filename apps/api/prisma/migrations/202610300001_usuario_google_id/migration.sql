BEGIN;

-- Permitir google_id único en la tabla global usuario para autenticación OAuth2.
-- También se permite que password_hash sea nulo cuando el usuario solo utiliza Google.
ALTER TABLE "usuario"
  ADD COLUMN "google_id" TEXT,
  ALTER COLUMN "password_hash" DROP NOT NULL;

CREATE UNIQUE INDEX "usuario_google_id_key" ON "usuario"("google_id");

COMMIT;


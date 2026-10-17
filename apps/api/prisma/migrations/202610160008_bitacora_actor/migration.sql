BEGIN;
-- La FK compuesta a membresía ya demuestra la existencia y pertenencia del usuario.
-- Evita adquirir un bloqueo global de usuario al insertar después de bloquear la empresa.
ALTER TABLE public.bitacora_auditoria DROP CONSTRAINT bitacora_auditoria_usuario_id_fkey;
COMMIT;

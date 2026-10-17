-- El cobro opcional del vendedor pertenece a la membresía de una sola empresa.
ALTER TABLE public.membresia ADD COLUMN puede_cobrar boolean NOT NULL DEFAULT false;

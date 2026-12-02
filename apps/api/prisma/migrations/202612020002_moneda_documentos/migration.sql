BEGIN;

ALTER TABLE public.empresa DROP CONSTRAINT empresa_moneda_check;
ALTER TABLE public.empresa ADD CONSTRAINT empresa_moneda_check CHECK (moneda IN ('MXN', 'USD', 'EUR'));

ALTER TABLE public.cotizacion DROP CONSTRAINT cotizacion_moneda_check;
ALTER TABLE public.cotizacion ADD CONSTRAINT cotizacion_moneda_check CHECK (moneda IN ('MXN', 'USD', 'EUR'));

ALTER TABLE public.pedido DROP CONSTRAINT pedido_moneda_check;
ALTER TABLE public.pedido ADD CONSTRAINT pedido_moneda_check CHECK (moneda IN ('MXN', 'USD', 'EUR'));

ALTER TABLE public.nota_venta DROP CONSTRAINT nota_venta_moneda_check;
ALTER TABLE public.nota_venta ADD CONSTRAINT nota_venta_moneda_check CHECK (moneda IN ('MXN', 'USD', 'EUR'));

COMMIT;

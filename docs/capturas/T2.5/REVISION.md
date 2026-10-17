# Revisión visual de T2.5

Fecha: 2026-10-17.

Se revisaron las doce capturas de conflicto y actualización: 375x812, 768x1024 y
1280x800, cada una en claro y oscuro. Se regeneran con `pnpm e2e:sesion --capturas`
con `pnpm dev:app` activo. La ruta `/dev/http` solo existe en desarrollo.

- Contenido alineado a la izquierda, sin gradientes, ilustraciones, tarjetas anidadas,
  sombras ni colores fuera de los tokens. Los avisos usan bordes y radio de 8 px.
- Una acción primaria y controles secundarios; tipografía legible, sin recortes ni
  desbordamiento horizontal. El texto del aviso se adapta a dos líneas en celular.
- La primera revisión detectó que el botón con rol cancel de Ionic usa otro color
  interno. Se corrigió con `::part(button)`, sin `!important`. El navegador comprueba
  que Cerrar usa el primario, conserva al menos 44 px y dispone de foco visible.
- La región del aviso anuncia el texto con `aria-live="polite"`; existe un solo main.
  El aviso permanece hasta cerrarlo para dar tiempo de lectura. Una transición antigua
  no cierra el mensaje nuevo: se identifica cada aviso por su ID.

La prueba usa HTTP simulado con datos sintéticos y comprueba el cliente Angular real:
arranque autenticado, dos pestañas sin rotación duplicada, un 401 con renovación única,
redirección de rutas privadas sin sesión y ausencia de tokens en almacenamiento web.
El acceso contra el API real y PostgreSQL corresponde a T2.6. La prueba de producción
con CSP confirma que esta vista y su texto de desarrollo no se incluyen en el build.

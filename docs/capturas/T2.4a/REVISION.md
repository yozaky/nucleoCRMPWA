# Revisión visual T2.4a

Se revisaron las 24 capturas finales: claro/oscuro a 375x812, 768x1024 y 1280x800,
con vistas inicial, componentes, finales y modal. No hay gradientes, adornos, sombras
fuera del modal, tarjetas anidadas ni emojis. La alineación es izquierda y los importes derecha.

La primera revisión detectó capturas durante la animación del modal y estilos predeterminados
que sobreponían borde, radio y sombra. Se corrigieron las variables/especificidad y se repitieron
las capturas esperando didPresent. Los modales finales son opacos, con superficie del tema,
botón rectangular de cierre, foco visible y una sola sombra. Esqueletos sin animación.

Playwright comprueba centavos y signo, iniciales, siete estados, carga, validación al salir,
acción del vacío, orden de tabla, borde real de campos, una sola región main y foco del modal.
El build de producción excluye esta galería y sus ejemplos. La navegación general sigue en T2.4b.

# Revisión visual de T2.6c

Se revisaron 24 capturas de recuperar contraseña, reenviar verificación, verificar
correo y restablecer contraseña. Cada pantalla se comprobó en 375x812, 768x1024
y 1280x800, en claro y oscuro. Se conserva la disposición a la izquierda, el
monograma y los tokens del acceso. El título largo se ajusta a dos líneas en celular.

Las etiquetas son visibles y los botones tienen al menos 44 px. La advertencia
sobre el cierre de sesiones se muestra antes de guardar la contraseña nueva.
Los enlaces secundarios son legibles y tienen zona táctil suficiente. No hay
gradientes, ilustraciones, tarjetas decorativas ni elementos que dependan solo del color.

`pnpm e2e:enlaces --capturas` comprueba teclado, validación, ausencia de consumo
automático, retiro del token de la dirección y respuesta uniforme. También abre
enlaces inválidos y comprueba que no se envíen. El HTTP de esta revisión es simulado;
el correo y PostgreSQL reales corresponden al cierre de T2.6d.

# Revisión visual de T2.6b

Se revisaron 18 capturas: inicio del registro, aceptaciones y modal de documentos,
en 375x812, 768x1024 y 1280x800, con ambos temas. El formulario conserva etiquetas
visibles y disposición a la izquierda; en vistas de poca altura se desplaza dentro
de ion-content para llegar a las aceptaciones y a Crear cuenta.

Las casillas muestran marca y texto, con colores explícitos de los tokens.
Las capturas desactivan animaciones para mostrar su estado final. El modal mantiene
el foco, tiene nombre accesible y cierra con Escape; su botón Cerrar cabe en celular.
Se muestran versión, términos, encargo y avisos como texto, sin interpretar HTML.
Los textos sintéticos se identifican como borradores que requieren revisión jurídica.

No hay gradientes, tarjetas decorativas ni más de una acción primaria.
`pnpm e2e:registro --capturas` reproduce las vistas con HTTP simulado y comprueba
el rechazo sin aceptaciones, las versiones enviadas y la respuesta uniforme del API.
La prueba real de alta se completa en T2.6d.

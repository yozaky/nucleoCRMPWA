# Android de Núcleo

La aplicación empaqueta la misma app Ionic/Angular y usa la misma cuenta y API.
Identidad: mx.nucleo.app. Nombre visible: Núcleo. Los recursos web se copian
desde www; la WebView usa https://localhost. No se configura un servidor de
desarrollo remoto como contenido de la app.

## Entorno y avance

El 26 oct 2026 se verificaron Windows, Node 22.20.0, Capacitor 8.5.3,
JDK 25 y SDK Android local con plataforma 36, entre otras. adb no reportó
dispositivos conectados. Android Studio está instalado por usuario en
LOCALAPPDATA/Programs/Android Studio; su apertura y la ejecución en emulador
o teléfono se verifican por separado del ensamblado.
No se reinstalaron herramientas ni se agregó iOS.

El proyecto se prepara en diecinueve partes T8.3a-s. Los comandos y resultados
de compilación se completan al verificar la plataforma. El refresh nativo ya
usa el almacén seguro de T1.7; las preferencias y IndexedDB conservan funciones
separadas.

La plataforma @capacitor/android 8.5.3 se agregó con cap add android y cap sync
android terminó correctamente, incluido el plugin de almacén seguro. El proyecto
nativo se versiona; los recursos copiados, configuración generada, cachés, APK,
credenciales de Firebase y llaves de firma se ignoran. Los wrappers y archivos
generados por Capacitor conservan los avisos técnicos y licencias de origen.
Se retiraron las pruebas aritméticas de ejemplo de la plantilla.

## Referencias de la plataforma

- [Entorno de Capacitor 8](https://capacitorjs.com/docs/getting-started/environment-setup).
- [Proyecto Android](https://capacitorjs.com/docs/android).
- [Configuración](https://capacitorjs.com/docs/config).

Capacitor 8 documenta Android Studio 2025.2.1 o posterior. Se verificará la
compatibilidad efectiva de JDK y Gradle con el proyecto generado; la presencia
del SDK por sí sola no confirma que el APK compile.

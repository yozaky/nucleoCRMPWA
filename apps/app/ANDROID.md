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

## Comandos locales

Desde la raíz: pnpm android:sync compila shared y app, prepara la PWA y ejecuta
cap sync android. pnpm android:debug hace lo mismo y ensambla assembleDebug con
el wrapper del repositorio. Ninguno instala ni ejecuta la app en un dispositivo.
El APK queda en android/app/build/outputs/apk/debug/app-debug.apk, ignorado en Git.

### Ensamblado verificado (T8.3q)

El 27 oct 2026 se repitió `pnpm android:debug` con el origen sintético
`https://api.ejemplo.invalid`, sin Firebase. El APK debug se compila localmente;
ese origen no ofrece un API ni permite probar una sesión en el teléfono.
Se fijan Gradle 8.14.6 (distribución binaria con SHA-256), Android Gradle Plugin
8.13.2 y AppCompat 1.8.0. La compilación usa el JDK 25 de Studio y SDK 36
instalados, sin cambiar variables globales ni reinstalar herramientas.

El icono de launcher usa mipmap, con recurso adaptable desde API 26 y capa
monocromática desde API 33. El generador y sus pruebas conservan estos destinos.
El manifiesto combinado del APK mantiene HTTPS, respaldo desactivado, FCM sin
inicio automático y FileProvider privado; las reglas compiladas excluyen los
datos privados de nube y transferencia. No se instala el APK.

`lintDebug` y `testDebugUnitTest` de Gradle se ejecutan por separado del build.
La app no tiene casos JUnit propios: `testDebugUnitTest` indica `NO-SOURCE`;
las pruebas de lógica y plugins sustituidos están en las suites TypeScript.
Lint conserva avisos de recursos de la plantilla Capacitor y APIs de terceros;
no se silencian verificaciones ni se confunden esos avisos con errores.
La apertura del proyecto en Studio, el arranque, teclado, barras y permisos
en emulador o teléfono siguen pendientes de revisión manual.

En Windows se usa primero NUCLEO_JAVA_HOME si se define; después el JDK incluido
en Android Studio instalado por usuario y después JAVA_HOME o java del PATH.
El SDK usa ANDROID_HOME o ANDROID_SDK_ROOT; en Windows también se reconoce
LOCALAPPDATA/Android/Sdk. En otros sistemas configura esas variables. Esta
selección solo cambia el entorno del proceso hijo, sin modificar la máquina.

Android requiere NUCLEO_API_ORIGIN antes de sync o debug, por ejemplo
https://api.ejemplo.invalid para una compilación sintética sin conexión a servidor.
Para usar la app debe ser el origen HTTPS real del API, con certificado confiable,
sin ruta, credenciales ni barra final. No es un secreto. No se usa server.url.
La PWA siempre usa el mismo origen y su proxy de desarrollo. El build Android
sobrescribe solamente www/nu-config.js, agrega CSP con hash de primer pintado
y retira los workers PWA del paquete. Un build web normal restaura esos archivos.

## Apariencia del sistema

StatusBar usa texto claro sobre el tema oscuro y texto oscuro sobre el claro,
incluidos los cambios de Sistema. Los cambios se serializan y una carga tardía
conserva el último tema. En Android 15 y posteriores el sistema impone barras
transparentes y no admite cambiar su fondo con este plugin; el fondo y los
espacios seguros corresponden a la app. No se fuerza una exclusión de ese diseño.
[Referencia de StatusBar](https://capacitorjs.com/docs/apis/status-bar).

## PDF compartido

El botón existente usa el selector de Android con Share y un PDF validado de
hasta 8 MB en Cache/nucleo-pdf. No solicita acceso al almacenamiento público.
Se descarta una operación si se cierra la vista o sesión antes de abrir el
selector. Cancelación y fallo retiran el archivo; una selección correcta lo
conserva para que el receptor termine de leerlo. La app limpia ese directorio
al arrancar y al retirar datos de sesión, nunca otros archivos del dispositivo.
Esta limpieza no retira las copias que la persona haya compartido con otra app.
[Share](https://capacitorjs.com/docs/apis/share) y
[Filesystem](https://capacitorjs.com/docs/apis/filesystem).

## FCM opcional

Coloca el archivo propio de Firebase Android en android/app/google-services.json
para mx.nucleo.app; Git lo ignora. El empaquetado valida su estructura y destino,
y copia a www/nu-config.js solo la bandera fcm. Sin archivo se compila con FCM
desactivado. Un archivo inválido detiene el empaquetado sin imprimir su contenido.
Esta revisión no comprueba las credenciales contra Firebase.

La inicialización automática de mensajería y la recopilación de Analytics quedan
desactivadas en el manifiesto. Registrar push requiere la acción de la persona.
El API debe tener su propia configuración FCM completa del mismo proyecto;
sus credenciales de servicio nunca van en Android ni en google-services.json.

## Datos del dispositivo

El manifiesto desactiva Auto Backup y declara exclusiones de todos los dominios
privados para respaldo y transferencia entre dispositivos, tanto en Android 11
como en el formato de Android 12 o posterior. Incluye SharedPreferences del
almacén seguro, preferencias normales, bases y archivos de WebView/IndexedDB.
Los PDF viven en caché privada y FileProvider solo expone nucleo-pdf al selector
con permiso temporal. No se solicita cámara, contactos, ubicación o acceso a
almacenamiento público; el tráfico HTTP queda desactivado.

Al cambiar de teléfono hay que iniciar sesión y descargar los datos otra vez.
Los cambios pendientes deben sincronizarse antes de desinstalar o borrar datos.
Las reglas se revisan con scripts/android-politica.spec.mjs; la restauración y
transferencia real entre teléfonos conserva una verificación manual pendiente.
[Respaldo y exclusiones Android](https://developer.android.com/identity/data/autobackup).

## Recursos de marca

node scripts/android-marca.mjs genera paletas claras/oscuras y recursos
vectoriales desde tokens.css y el mismo trazo N de la PWA. Incluye icono adaptable
desde API 26, vector para API 24/25, arranque y aviso blanco de notificación.
Manifiesto y tema usan los recursos nu_*. No se agregan imágenes de stock.

node scripts/android-marca-ui.mjs genera seis vistas de revisión en
docs/capturas/T8.3p2. La geometría SVG equivale a los recursos generados y las
pruebas comparan XML y tokens. Son previsualizaciones, no capturas de Android
ejecutándose. El recorte real del launcher, arranque y barras del sistema se
debe verificar en un dispositivo o emulador antes de publicar.

## Referencias de la plataforma

- [Entorno de Capacitor 8](https://capacitorjs.com/docs/getting-started/environment-setup).
- [Proyecto Android](https://capacitorjs.com/docs/android).
- [Configuración](https://capacitorjs.com/docs/config).

Capacitor 8 documenta Android Studio 2025.2.1 o posterior. Se verificará la
compatibilidad efectiva de JDK y Gradle con el proyecto generado; la presencia
del SDK por sí sola no confirma que el APK compile.

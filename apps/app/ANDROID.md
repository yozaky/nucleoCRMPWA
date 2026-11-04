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

Las diecinueve entregas T8.3a-s están terminadas, con marca dividida en p1/p2.
El 27 oct 2026 se abrió apps/app/android en Android Studio y se comprobó la
vista de módulos app y plugins. Abrir la raíz del monorepo no sustituye abrir
esa carpeta Gradle. La ejecución del APK en teléfono o emulador sigue pendiente.
El refresh nativo ya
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

Para probar contra la API local desde un emulador, inicia primero `pnpm dev:api`
en otra terminal e instala `cloudflared` una sola vez con
`winget install --id Cloudflare.cloudflared`. Después ejecuta
`pnpm android:debug:tunel`. El comando crea un Quick Tunnel HTTPS temporal hacia
127.0.0.1:3000, detecta la URL, compila el APK con ella y mantiene el túnel activo
hasta Ctrl+C. No guarda la URL en archivos versionados. El túnel es solo para
desarrollo; no compartas su URL ni lo uses en producción.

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
La apertura del proyecto en Studio se verificó en T8.3s; el arranque, teclado,
barras y permisos en emulador o teléfono siguen pendientes de revisión manual.

En Windows se usa primero NUCLEO_JAVA_HOME si se define; después el JDK incluido
en Android Studio instalado por usuario y después JAVA_HOME o java del PATH.
El SDK usa ANDROID_HOME o ANDROID_SDK_ROOT; en Windows también se reconoce
LOCALAPPDATA/Android/Sdk. En otros sistemas configura esas variables. Esta
selección solo cambia el entorno del proceso hijo, sin modificar la máquina.

Los plugins de Capacitor 8 requieren Java 21. Si `NUCLEO_JAVA_HOME` apunta a un
JDK distinto, `pnpm android:debug` puede fallar aunque exista otro JDK en el
sistema. En esta máquina el JBR 21 incluido con Android Studio permite el
ensamblado; deja `NUCLEO_JAVA_HOME` vacío o apúntalo a un JDK 21 compatible.

Android requiere NUCLEO_API_ORIGIN antes de sync o debug, por ejemplo
https://api.ejemplo.invalid para una compilación sintética sin conexión a servidor.
Para usar la app debe ser el origen HTTPS real del API, con certificado confiable,
sin ruta, credenciales ni barra final. No es un secreto. No se usa server.url.
La PWA siempre usa el mismo origen y su proxy de desarrollo. El build Android
sobrescribe solamente www/nu-config.js, agrega CSP con hash de primer pintado
y retira los workers PWA del paquete. Un build web normal restaura esos archivos.

## Inicio de sesión con Google

La opción es opcional: define `GOOGLE_CLIENT_ID` con el client ID de tipo web del
mismo proyecto de Google que usa el API. Es un identificador público; no copies
`GOOGLE_CLIENT_SECRET`, un archivo de configuración ni otro secreto al APK. El
empaquetado valida el formato y escribe solo ese identificador en `nu-config.js`.
Sin el identificador, el botón de Google no aparece y el acceso por contraseña
sigue disponible.

Android usa Credential Manager mediante un plugin local de Capacitor y solicita
un ID Token para el client ID web. El selector de cuentas se muestra fuera de la
WebView; no usa Custom Tabs, una URI de redirección ni guarda tokens de Google.
El ID Token viaja una vez al API y el refresh propio de Núcleo queda únicamente
en SecureStorage. Para probar el selector hace falta registrar el paquete
`mx.nucleo.app` y su huella de firma en Google Cloud; esa configuración y las
cuentas reales no se incluyen ni se probaron en este repositorio.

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

## Preparar una prueba de dispositivo

1. Configura NUCLEO_API_ORIGIN con el origen HTTPS del API accesible desde el
   dispositivo y certificado confiable. localhost del teléfono es el teléfono;
   los puertos de desarrollo de la computadora no se convierten en ese servidor.
2. Ejecuta pnpm android:sync o pnpm android:debug desde la raíz. Después de un
   build web, repite sync para copiar de nuevo la configuración nativa.
3. En Studio abre apps/app/android, deja terminar la importación Gradle y
   selecciona el módulo app. Si cambias Gradle, usa la sincronización del proyecto.
4. Cuando el usuario decida probarlo, selecciona un emulador o dispositivo propio.
   Revisa acceso, reanudación, red, tema, teclado, PDF, salida de sesión y retiro
   de datos. Activa avisos únicamente si Firebase está configurado y se desea
   recibirlos. Esta sesión no instaló ni ejecutó la app.

El origen de ejemplo .invalid permite compilar, pero no iniciar sesión contra
un servidor. No se desactiva HTTPS, CSP ni la comprobación de origen para probar.

## Firma y publicación posteriores

Estos pasos quedan para el usuario, después de probar el APK con su servidor:

1. Revisa applicationId mx.nucleo.app y aumenta versionCode/versionName en
   android/app/build.gradle para cada versión que vaya a distribuirse.
2. Prepara el build nativo con su origen real y abre el proyecto Gradle en Studio.
3. Usa Build > Generate Signed Bundle / APK. Para Play elige Android App Bundle
   y el módulo app. Selecciona la llave de carga propia o créala en el asistente,
   en una ruta privada fuera del repositorio; captura la contraseña en Studio.
4. Respalda el keystore cifrado en un lugar separado del código y del equipo.
   Conserva alias y contraseñas en un gestor seguro. No los pongas en Gradle,
   capturas, documentación, argumentos de comandos o archivos versionados.
5. Genera la variante release y revisa el artefacto. Antes de subirlo, revisa
   fichas de privacidad, textos jurídicos, servidor, permisos y pruebas reales.
   La publicación en Play Console y Play App Signing la realiza el usuario.

Git ignora keystores, propiedades privadas, google-services.json, APK y AAB;
esa exclusión no reemplaza el respaldo privado de la llave. No se creó ninguna
llave de publicación ni se subió un archivo a Play Console.
[Firma en Android Studio](https://developer.android.com/studio/publish/app-signing) y
[distribución con Capacitor](https://capacitorjs.com/docs/android/deploying-to-google-play).

## Pruebas repetibles

pnpm e2e:android incluye build web y pruebas Android simuladas con API real.
pnpm e2e:android:compilada reutiliza el build existente, igual que las suites de
notificaciones. No requieren Android Studio ni contactan FCM. Las suites app
cubren también Network, App, Preferences, StatusBar, SplashScreen, Share,
Filesystem y almacén seguro con plugins sustituidos.
Los números, comandos y límites están en
[REGRESION_ANDROID.md](../../docs/REGRESION_ANDROID.md).

## Referencias de la plataforma

- [Entorno de Capacitor 8](https://capacitorjs.com/docs/getting-started/environment-setup).
- [Proyecto Android](https://capacitorjs.com/docs/android).
- [Configuración](https://capacitorjs.com/docs/config).

Capacitor 8 documenta Android Studio 2025.2.1 o posterior. El ensamblado debug
con JDK 25, SDK 36, Gradle 8.14.6 y AGP 8.13.2 se verificó localmente; no implica
haber ejecutado el APK o una compilación de publicación.

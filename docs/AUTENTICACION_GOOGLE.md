# Inicio de sesión con Google

Núcleo ofrece el acceso con Google como alternativa opcional al correo y la
contraseña. Si no se configura, la aplicación conserva el acceso habitual y
no muestra el botón de Google.

## Configuración

1. En Google Cloud, crea un cliente OAuth 2.0 de tipo web para el mismo
   proyecto que usará la PWA y Android.
2. Define `GOOGLE_CLIENT_ID` en el entorno del API. Es un identificador
   público y también es el único valor que el empaquetado Android incluye en
   `nu-config.js`.
3. Define `GOOGLE_CLIENT_SECRET` únicamente en el entorno del API si se usa
   el intercambio de código. Nunca lo copies a la PWA, al APK ni a archivos
   versionados.

La plantilla [`.env.example`](../.env.example) deja ambas variables vacías.
El archivo `.env` permanece fuera de Git.

Para Android, registra el paquete `mx.nucleo.app` y su huella de firma en el
proyecto de Google. Consulta las instrucciones de empaquetado en
[`apps/app/ANDROID.md`](../apps/app/ANDROID.md#inicio-de-sesión-con-google).

## Flujo y seguridad

- La PWA obtiene el ID Token mediante Google Identity Services. Android lo
  obtiene mediante Credential Manager fuera del WebView.
- Ambas plataformas envían únicamente el ID Token a `POST /api/v1/auth/google`.
  El API consulta el servicio de información de tokens de Google, comprueba
  emisor, audiencia y correo verificado, y no conserva tokens de Google.
- Una identidad nueva crea un usuario global sin contraseña, una empresa
  inicial y su membresía de dueño. Un correo existente se vincula solo cuando
  Google confirma ese correo como verificado; su contraseña previa se conserva.
- La respuesta usa las mismas sesiones de Núcleo que el acceso por contraseña:
  access token de corta duración y refresh token rotatorio. En web el refresh
  se entrega como cookie HttpOnly; en Android se conserva exclusivamente en
  SecureStorage.
- El endpoint limita intentos, responde con `Cache-Control: no-store` y no
  habilita el acceso cuando falta `GOOGLE_CLIENT_ID`.

No se incluyen credenciales ni cuentas reales para pruebas. La integración con
Google Cloud se debe comprobar en un entorno configurado antes de publicar la
aplicación.

## Pruebas

La prueba integral usa PostgreSQL local de `nucleo_test` y un verificador de
Google simulado. Cubre el alta de usuario y empresa, el reinicio con la misma
identidad, la vinculación por correo verificado, la rotación del refresh y los
rechazos por token inválido, expirado o correo no verificado.

```text
pnpm test:auth:google
```

Después de compilar, CI ejecuta la variante `pnpm test:auth:google:compilada`
para no compilar dos veces. La suite no hace llamadas a Google ni usa datos
personales reales.

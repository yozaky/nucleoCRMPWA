package mx.nucleo.app;

import android.os.CancellationSignal;

import androidx.credentials.Credential;
import androidx.credentials.CredentialManager;
import androidx.credentials.CredentialManagerCallback;
import androidx.credentials.CustomCredential;
import androidx.credentials.GetCredentialException;
import androidx.credentials.GetCredentialRequest;
import androidx.credentials.GetCredentialResponse;
import androidx.credentials.exceptions.GetCredentialCancellationException;
import androidx.credentials.exceptions.GetCredentialInterruptedException;
import androidx.credentials.exceptions.GetCredentialNoCredentialException;
import androidx.credentials.exceptions.GetCredentialUnauthorizedException;
import androidx.credentials.exceptions.GetCredentialUnsupportedException;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption;
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential;

import java.util.concurrent.atomic.AtomicBoolean;

@CapacitorPlugin(name = "GoogleAuthNativo")
public class GoogleAuthNativoPlugin extends Plugin {
  @PluginMethod
  public void iniciar(PluginCall call) {
    String clientId = call.getString("clientId", "");
    if (clientId.trim().isEmpty()) {
      call.reject("El inicio de sesión con Google no está configurado.", "SIN_PERMISO");
      return;
    }

    try {
      GetSignInWithGoogleOption opcion = new GetSignInWithGoogleOption.Builder(clientId).build();
      GetCredentialRequest solicitud = new GetCredentialRequest.Builder()
          .addCredentialOption(opcion)
          .build();
      CredentialManager gestor = CredentialManager.create(getActivity());
      // Una sola respuesta por llamada: el callback y la señal de cancelación compiten.
      final AtomicBoolean atendido = new AtomicBoolean(false);
      CancellationSignal senal = new CancellationSignal();
      // Si el usuario cierra la hoja y el framework solo cancela la señal sin llamar
      // al callback, la llamada de Capacitor queda colgada y el botón nunca se libera.
      senal.setOnCancelListener(
          () -> {
            if (atendido.compareAndSet(false, true)) {
              call.reject("Inicio de sesión con Google cancelado.", "CANCELADO");
            }
          });

      gestor.getCredentialAsync(
          getActivity(),
          solicitud,
          senal,
          getActivity().getMainExecutor(),
          new CredentialManagerCallback<GetCredentialResponse, GetCredentialException>() {
            @Override
            public void onResult(GetCredentialResponse respuesta) {
              if (!atendido.compareAndSet(false, true)) {
                return;
              }
              Credential credencial = respuesta.getCredential();
              if (!(credencial instanceof CustomCredential)
                  || !GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL.equals(credencial.getType())) {
                call.reject("No se recibió una credencial válida de Google.", "NO_AUTENTICADO");
                return;
              }
              try {
                GoogleIdTokenCredential token = GoogleIdTokenCredential.createFrom(credencial.getData());
                String idToken = token.getIdToken();
                if (idToken == null || idToken.trim().isEmpty()) {
                  call.reject("No se recibió una credencial válida de Google.", "NO_AUTENTICADO");
                  return;
                }
                JSObject salida = new JSObject();
                salida.put("idToken", idToken);
                call.resolve(salida);
              } catch (Exception error) {
                call.reject("No se pudo comprobar la respuesta de Google.", "NO_AUTENTICADO", error);
              }
            }

            @Override
            public void onError(GetCredentialException error) {
              if (!atendido.compareAndSet(false, true)) {
                return;
              }
              rechazarExcepcion(call, error);
            }
          });
    } catch (Exception error) {
      call.reject("No se pudo abrir el inicio de sesión con Google.", "NO_AUTENTICADO", error);
    }
  }

  /** Mensaje específico por causa: cancelar no es lo mismo que fallar la conexión. */
  private static void rechazarExcepcion(PluginCall call, GetCredentialException error) {
    if (error instanceof GetCredentialCancellationException) {
      call.reject("Inicio de sesión con Google cancelado.", "CANCELADO", error);
    } else if (error instanceof GetCredentialNoCredentialException) {
      call.reject(
          "No hay una cuenta de Google disponible en el dispositivo.", "NO_CREDENCIAL", error);
    } else if (error instanceof GetCredentialInterruptedException) {
      call.reject(
          "Se interrumpió el inicio de sesión con Google. Vuelve a intentar.",
          "INTERRUMPIDO",
          error);
    } else if (error instanceof GetCredentialUnsupportedException) {
      call.reject(
          "Este dispositivo no admite el inicio de sesión con Google.", "NO_SOPORTADO", error);
    } else if (error instanceof GetCredentialUnauthorizedException) {
      // Google bloquea temporalmente tras varias cancelaciones seguidas.
      call.reject(
          "Google bloqueó temporalmente el intento por cancelaciones recientes. Espera unos segundos y vuelve a intentar.",
          "NO_AUTORIZADO",
          error);
    } else {
      call.reject("No se pudo iniciar con Google. Vuelve a intentar.", "NO_AUTENTICADO", error);
    }
  }
}

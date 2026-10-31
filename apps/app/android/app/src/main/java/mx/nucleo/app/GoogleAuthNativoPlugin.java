package mx.nucleo.app;

import android.os.CancellationSignal;

import androidx.credentials.Credential;
import androidx.credentials.CredentialManager;
import androidx.credentials.CredentialManagerCallback;
import androidx.credentials.CustomCredential;
import androidx.credentials.GetCredentialRequest;
import androidx.credentials.GetCredentialResponse;
import androidx.credentials.exceptions.GetCredentialException;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption;
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential;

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

      gestor.getCredentialAsync(
          getActivity(),
          solicitud,
          new CancellationSignal(),
          getActivity().getMainExecutor(),
          new CredentialManagerCallback<GetCredentialResponse, GetCredentialException>() {
            @Override
            public void onResult(GetCredentialResponse respuesta) {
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
              call.reject("No se pudo iniciar con Google. Vuelve a intentar.", "NO_AUTENTICADO", error);
            }
          }
      );
    } catch (Exception error) {
      call.reject("No se pudo abrir el inicio de sesión con Google.", "NO_AUTENTICADO", error);
    }
  }
}

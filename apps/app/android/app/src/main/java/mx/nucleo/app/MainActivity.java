package mx.nucleo.app;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
  @Override
  public void onCreate(android.os.Bundle savedInstanceState) {
    registerPlugin(GoogleAuthNativoPlugin.class);
    super.onCreate(savedInstanceState);
  }
}

package dev.mdismail.quietfocus;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;
import dev.mdismail.quietfocus.deepfocus.DeepFocusPlugin;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(FocusNativePlugin.class);
        registerPlugin(DeepFocusPlugin.class);
        super.onCreate(savedInstanceState);
    }
}

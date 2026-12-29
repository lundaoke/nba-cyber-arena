package com.lundaoke.cyberarena;

import android.os.Bundle;
import android.graphics.Color;
import android.view.WindowManager;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import androidx.activity.OnBackPressedCallback;
import androidx.activity.SystemBarStyle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    public void onResume() {
        super.onResume();
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    }

    @Override
    public void onPause() {
        getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        super.onPause();
    }

    private boolean backPending = false;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        SystemBarStyle bars = SystemBarStyle.dark(Color.TRANSPARENT);
        EdgeToEdge.enable(this, bars, bars);
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override public void handleOnBackPressed() {
                if (backPending || getBridge() == null) return;
                WebView view = getBridge().getWebView();
                if (view == null) return;
                // The page owns its logical navigation, including screens
                // that share one URL. Never exit during loading or a dialog.
                backPending = true;
                view.evaluateJavascript(
                    "typeof window.arenaAndroidBack === 'function' ? window.arenaAndroidBack() : 'handled'",
                    handled -> {
                        backPending = false;
                        if ("\"home\"".equals(handled)) moveTaskToBack(true);
                    });
            }
        });
    }
}

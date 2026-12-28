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

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        SystemBarStyle bars = SystemBarStyle.dark(Color.TRANSPARENT);
        EdgeToEdge.enable(this, bars, bars);
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override public void handleOnBackPressed() {
                WebView view = getBridge().getWebView();
                // Close a sheet before leaving a game. At the lobby, background
                // the task instead of destroying an in-memory match.
                view.evaluateJavascript(
                    "(() => { const dialog = document.querySelector('dialog[open]');" +
                    " if (dialog) { dialog.close(); return true; }" +
                    " const home = document.querySelector('#exp-run:not([hidden]) #exp-home-btn');" +
                    " if (home) { home.click(); return true; }" +
                    " return false; })()", handled -> {
                        if ("true".equals(handled)) return;
                        String url = view.getUrl();
                        if (url != null && url.endsWith("/expedition.html")) {
                            if (view.canGoBack()) view.goBack();
                            else view.loadUrl(getBridge().getLocalUrl());
                        } else {
                            moveTaskToBack(true);
                        }
                    });
            }
        });
    }
}

package dev.mdismail.quietfocus;

import android.content.res.Configuration;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.WebSettings;
import android.webkit.WebView;
import androidx.core.content.ContextCompat;
import androidx.core.view.WindowCompat;
import com.getcapacitor.BridgeActivity;
import dev.mdismail.quietfocus.deepfocus.DeepFocusPlugin;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(FocusNativePlugin.class);
        registerPlugin(DeepFocusPlugin.class);
        super.onCreate(savedInstanceState);
        configureEdgeToEdgeWindow();
        configureFullWidthWebView();
    }

    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        applyWindowAndWebViewBackground();
    }

    private void configureEdgeToEdgeWindow() {
        Window window = getWindow();
        if (window == null) return;

        WindowCompat.setDecorFitsSystemWindows(window, false);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            WindowManager.LayoutParams params = window.getAttributes();
            params.layoutInDisplayCutoutMode =
                Build.VERSION.SDK_INT >= Build.VERSION_CODES.R
                    ? WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS
                    : WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            window.setAttributes(params);
        }

        applyWindowAndWebViewBackground();
    }

    private void configureFullWidthWebView() {
        if (bridge == null) return;
        WebView webView = bridge.getWebView();
        if (webView == null) return;

        WebSettings settings = webView.getSettings();
        settings.setUseWideViewPort(true);
        settings.setLoadWithOverviewMode(true);
        webView.setScrollBarStyle(View.SCROLLBARS_INSIDE_OVERLAY);

        ViewGroup.LayoutParams lp = webView.getLayoutParams();
        if (lp != null) {
            lp.width = ViewGroup.LayoutParams.MATCH_PARENT;
            lp.height = ViewGroup.LayoutParams.MATCH_PARENT;
            webView.setLayoutParams(lp);
        }

        if (webView.getParent() instanceof View parentView) {
            parentView.setFitsSystemWindows(false);
            parentView.setPadding(0, 0, 0, 0);
        }

        applyWindowAndWebViewBackground();
    }

    private void applyWindowAndWebViewBackground() {
        int bgColor = ContextCompat.getColor(this, R.color.app_window_background);
        Window window = getWindow();
        if (window != null) {
            window.getDecorView().setBackgroundColor(bgColor);
        }
        if (bridge != null && bridge.getWebView() != null) {
            WebView webView = bridge.getWebView();
            webView.setBackgroundColor(bgColor);
            if (webView.getParent() instanceof View parentView) {
                parentView.setBackgroundColor(bgColor);
            }
        }
    }
}

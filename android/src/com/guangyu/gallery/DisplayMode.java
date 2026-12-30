package com.guangyu.gallery;

import android.app.Activity;
import android.os.Build;
import android.view.View;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;

/** Window flags are scoped to this Activity and restored on leaving the player. */
public final class DisplayMode {
    private final Activity host;
    private int oldUi;
    private boolean active, destroyed;
    DisplayMode(Activity host) {
        this.host = host;
    }

    void destroy() {
        if (active) setShowcase(false, false, false);
        destroyed = true;
    }

    @JavascriptInterface
    public void setShowcase(boolean enabled, boolean keepAwake, boolean secure) {
        host.runOnUiThread(() -> {
            if (destroyed || host.isDestroyed() || host.isFinishing()) return;
            Window window = host.getWindow();
            int awake = WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON;
            int privacy = WindowManager.LayoutParams.FLAG_SECURE;
            window.setFlags((enabled && keepAwake ? awake : 0) | (enabled && secure ? privacy : 0),
                    awake | privacy);
            if (active == enabled) return;
            active = enabled;
            if (Build.VERSION.SDK_INT >= 30) {
                WindowInsetsController bars = window.getInsetsController();
                if (bars == null) return;
                if (enabled) {
                    oldUi = bars.getSystemBarsBehavior();
                    bars.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
                    bars.hide(WindowInsets.Type.systemBars());
                } else {
                    bars.setSystemBarsBehavior(oldUi);
                    bars.show(WindowInsets.Type.systemBars());
                }
            } else {
                View view = window.getDecorView();
                if (enabled) oldUi = view.getSystemUiVisibility();
                view.setSystemUiVisibility(enabled ? oldUi | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                        | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_FULLSCREEN : oldUi);
            }
        });
    }
}

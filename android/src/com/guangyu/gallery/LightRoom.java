package com.guangyu.gallery;

import android.content.pm.ActivityInfo;
import android.os.BatteryManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.os.SystemClock;
import android.view.View;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.IOException;
import java.net.InetAddress;
import java.security.SecureRandom;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Foreground-only window controls and a separate, opt-in light channel. */
public final class LightRoom {
    private final MainActivity host;
    private final WebView web;
    private final Handler ui = new Handler(Looper.getMainLooper());
    private final ExecutorService io = Executors.newSingleThreadExecutor();
    private final SecureRandom random = new SecureRandom();
    private final BatteryManager battery;
    private final PowerManager power;
    private volatile boolean visible, destroyed;
    private volatile int epoch;
    private volatile LightLink link;
    private final Runnable expirePairing = () -> {
        LightLink active = link;
        if (active != null && active.status().equals("waiting")) {
            active.close();
            webAwake();
        }
    };
    private LightLink.Device sample;
    private long sampledAt;

    // UI thread only. Restore the window as found, including any pre-existing flags.
    private int oldBars, oldOrientation;
    private float oldBrightness, brightness;
    private boolean oldAwake, lit, locked;
    private final Runnable heatCheck = new Runnable() {
        @Override public void run() {
            if (!lit) return;
            applyBrightness(host.getWindow());
            ui.postDelayed(this, 5000);
        }
    };

    LightRoom(MainActivity host, WebView web) {
        this.host = host;
        this.web = web;
        battery = host.getSystemService(BatteryManager.class);
        power = host.getSystemService(PowerManager.class);
    }

    void foreground(boolean enabled) {
        visible = enabled;
        if (!enabled) {
            stop();
            setScreen(false, 0, false);
        }
    }

    synchronized void destroy() {
        destroyed = true;
        foreground(false);
        io.shutdownNow();
        ui.removeCallbacksAndMessages(null);
    }

    private synchronized LightLink.Device sample() {
        long now = SystemClock.elapsedRealtime();
        if (sample == null || now - sampledAt >= 2000) {
            int level = -1, heat = -1;
            boolean charging = false;
            try {
                level = battery.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY);
                charging = battery.isCharging();
            } catch (RuntimeException ignored) {}
            if (Build.VERSION.SDK_INT >= 29) {
                try { heat = power.getCurrentThermalStatus(); }
                catch (RuntimeException ignored) {}
            }
            sample = new LightLink.Device(level, heat, charging);
            sampledAt = now;
        }
        return sample;
    }

    private static JSONObject info(LightLink.Device sample) {
        JSONObject data = new JSONObject();
        try {
            data.put("battery", sample.battery).put("charging", sample.charging).put("thermal", sample.thermal);
        } catch (org.json.JSONException ignored) {}
        return data;
    }

    @JavascriptInterface public void finishScan() {
        ui.post(() -> { if (!destroyed) host.clearScan(); });
    }

    @JavascriptInterface public String device() { return info(sample()).toString(); }

    @JavascriptInterface public void screen(boolean enabled, double percent, boolean lock) {
        if (destroyed || !visible || !Double.isFinite(percent)) return;
        ui.post(() -> {
            if (visible && !destroyed && !host.isFinishing())
                setScreen(enabled, (float) (Math.max(0, Math.min(100, percent)) / 100), lock);
        });
    }

    private void applyBrightness(Window window) {
        WindowManager.LayoutParams attrs = window.getAttributes();
        float target = lit ? (sample().thermal >= 4 ? Math.min(brightness, .25f) : brightness) : oldBrightness;
        if (attrs.screenBrightness != target) {
            attrs.screenBrightness = target;
            window.setAttributes(attrs);
        }
    }

    private void setScreen(boolean enabled, float value, boolean lock) {
        if (!enabled && !lit) return;
        Window window = host.getWindow();
        brightness = value;
        if (lit != enabled) {
            int awake = WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON;
            lit = enabled;
            if (enabled) {
                oldBrightness = window.getAttributes().screenBrightness;
                oldOrientation = host.getRequestedOrientation();
                oldAwake = (window.getAttributes().flags & awake) != 0;
                ui.postDelayed(heatCheck, 5000);
            } else {
                ui.removeCallbacks(heatCheck);
            }
            window.setFlags(enabled || oldAwake ? awake : 0, awake);
            if (Build.VERSION.SDK_INT >= 30) {
                WindowInsetsController bars = window.getInsetsController();
                if (bars != null) {
                    if (enabled) {
                        oldBars = bars.getSystemBarsBehavior();
                        bars.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
                        bars.hide(WindowInsets.Type.systemBars());
                    } else {
                        bars.setSystemBarsBehavior(oldBars);
                        bars.show(WindowInsets.Type.systemBars());
                    }
                }
            } else {
                View decor = window.getDecorView();
                if (enabled) oldBars = decor.getSystemUiVisibility();
                decor.setSystemUiVisibility(enabled ? oldBars | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                        | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_FULLSCREEN : oldBars);
            }
        }
        applyBrightness(window);
        if (locked != (enabled && lock)) {
            locked = enabled && lock;
            try {
                host.setRequestedOrientation(locked ? ActivityInfo.SCREEN_ORIENTATION_LOCKED : oldOrientation);
            } catch (IllegalStateException ignored) {
                // Some multi-window modes do not allow an activity to lock the display.
            }
        }
    }

    @JavascriptInterface public synchronized void stop() {
        ++epoch;
        if (link != null) link.close();
        link = null;
        ui.removeCallbacks(expirePairing);
        webAwake();
    }

    // Keep QR, approval and controller screens visible independently of the
    // output window flags. This does not hold a wake lock after leaving the app.
    private void webAwake() {
        host.runOnUiThread(() -> {
            LightLink active = link;
            if (!destroyed)
                web.setKeepScreenOn(visible && active != null && !active.status().equals("closed"));
        });
    }

    @JavascriptInterface public boolean send(String config) {
        LightLink active = link;
        return visible && active != null && active.send(config);
    }

    @JavascriptInterface public synchronized void request(int id, String op, String data) {
        if (destroyed) return;
        int token = epoch;
        io.execute(() -> {
            JSONObject reply = new JSONObject();
            try {
                check(token);
                if (data == null || data.length() > 1024) throw new IOException("配对参数无效");
                Object value = run(token, op, new JSONObject(data));
                check(token);
                reply.put("value", value);
            } catch (Exception e) {
                String message = e.getMessage();
                if (!(e instanceof IOException) || message == null || !message.matches(".*[一-鿿].*"))
                    message = "灯光连接失败，请检查同一热点、设备地址与配对码";
                try { reply.put("error", message); } catch (org.json.JSONException ignored) {}
            }
            String quoted = JSONObject.quote(reply.toString()).replace("\u2028", "\\u2028").replace("\u2029", "\\u2029");
            String script = "window.lumenLink && window.lumenLink.reply(" + id + "," + quoted + ")";
            ui.post(() -> {
                if (!destroyed && LocalAssets.HOME.equals(web.getUrl())) web.evaluateJavascript(script, null);
            });
        });
    }

    private void check(int token) throws IOException {
        if (destroyed || !visible || token != epoch) throw new IOException("请在前台重新开启灯光连接");
    }

    private Object run(int token, String op, JSONObject args) throws Exception {
        switch (op) {
            case "addresses": {
                JSONArray list = new JSONArray();
                for (LanAddress item : LanAddress.list()) {
                    list.put(new JSONObject().put("ip", item.ip.getHostAddress()).put("name", item.name));
                }
                return list;
            }
            case "start": case "connect": {
                LightLink session = new LightLink(this::sample);
                synchronized (this) {
                    check(token);
                    if (link != null && !link.status().equals("closed")) throw new IOException("请先断开当前灯光连接");
                    ui.removeCallbacks(expirePairing);
                    link = session;
                    webAwake();
                }
                try {
                    String ip = args.getString("ip");
                    if ("start".equals(op)) {
                        LanAddress local = LanAddress.findLocal(ip);
                        String pin = String.format(Locale.ROOT, "%06d", random.nextInt(1000000));
                        String fingerprint = PeerIdentity.fingerprint();
                        session.listen(local.ip, LightLink.PORT, PeerIdentity.context(), pin, local::contains);
                        synchronized (this) {
                            check(token);
                            ui.postDelayed(expirePairing, 5 * 60_000L);
                        }
                        return new JSONObject().put("ip", ip).put("port", LightLink.PORT)
                                .put("pin", pin).put("fingerprint", fingerprint);
                    }
                    InetAddress remote = LanAddress.peer(ip);
                    session.connect(remote, LightLink.PORT, args.getString("fingerprint"),
                            args.getString("pin"), LanAddress.route(remote));
                    return true;
                } catch (Exception error) {
                    session.close();
                    webAwake();
                    throw error;
                }
            }
            case "approve": {
                LightLink session = link;
                check(token);
                if (session == null) throw new IOException("配对已取消");
                session.approve(args.getBoolean("allow"));
                return true;
            }
            case "state":
                return snapshot(link, args.optInt("seq", -1));
            default: throw new IOException("不支持该灯光操作");
        }
    }

    private static JSONObject snapshot(LightLink session, int lastSeq) throws Exception {
        JSONObject data = new JSONObject().put("status", "idle").put("seq", 0)
                .put("config", JSONObject.NULL).put("device", JSONObject.NULL)
                .put("peer", "").put("message", "");
        if (session == null) return data;
        synchronized (session) {
            data.put("status", session.status()).put("peer", session.peer())
                    .put("message", session.message()).put("seq", session.seq());
            if (session.device() != null) data.put("device", info(session.device()));
            // Opaque data only. JS parses the string and normalizes renderer fields.
            if (lastSeq != session.seq() && session.config() != null) data.put("config", session.config());
        }
        return data;
    }
}

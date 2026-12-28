package com.guangyu.gallery;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import android.widget.Toast;

import java.io.IOException;
import java.io.OutputStream;
import java.text.SimpleDateFormat;
import java.util.Base64;
import java.util.Date;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Stream to the user's chosen document. Acknowledge each chunk before requesting the next. */
public final class BackupExport {
    static final int REQUEST = 4;
    private final Activity host;
    private final WebView view;
    private final ExecutorService io = Executors.newSingleThreadExecutor();
    private boolean picking;
    private boolean busy;
    // The stream and counter are touched only by the single I/O worker.
    private OutputStream out;
    private long remaining;

    BackupExport(Activity host, WebView view) {
        this.host = host;
        this.view = view;
    }

    private boolean trusted() {
        return !host.isDestroyed() && !host.isFinishing() && LocalAssets.HOME.equals(view.getUrl());
    }

    @JavascriptInterface
    public void begin(long bytes) {
        host.runOnUiThread(() -> {
            if (!trusted() || picking || busy) return;
            if (bytes <= 16 || bytes > 9007199254740991L) {
                reply("error");
                return;
            }
            picking = true;
            io.execute(() -> remaining = bytes);
            String stamp = new SimpleDateFormat("yyyyMMdd-HHmmss", Locale.ROOT).format(new Date());
            Intent create = new Intent(Intent.ACTION_CREATE_DOCUMENT)
                    .addCategory(Intent.CATEGORY_OPENABLE).setType("application/octet-stream")
                    .putExtra(Intent.EXTRA_LOCAL_ONLY, true)
                    .putExtra(Intent.EXTRA_TITLE, "光屿-" + stamp + ".gybk");
            try {
                host.startActivityForResult(create, REQUEST);
            } catch (RuntimeException unavailable) {
                picking = false;
                reply("error");
            }
        });
    }

    void onResult(int code, Intent result) {
        if (!picking) {
            if (code == Activity.RESULT_OK) {
                Toast.makeText(host, "应用已重新打开，请重新导出备份", Toast.LENGTH_LONG).show();
            }
            return;
        }
        picking = false;
        if (code == Activity.RESULT_CANCELED) { reply("cancelled"); return; }
        Uri target = result == null ? null : result.getData();
        if (code != Activity.RESULT_OK || target == null || !"content".equals(target.getScheme())
                || target.getAuthority() == null || target.getAuthority().isEmpty()) {
            reply("error");
            return;
        }
        busy = true;
        io.execute(() -> {
            try {
                out = host.getContentResolver().openOutputStream(target, "wt");
                if (out == null) throw new IOException();
                reply("ready");
            } catch (IOException | RuntimeException error) {
                reply("error");
            }
        });
    }

    @JavascriptInterface
    public void write(String chunk) {
        host.runOnUiThread(() -> {
            if (!trusted() || !busy || picking) return;
            io.execute(() -> {
                try {
                    if (out == null || chunk == null || chunk.length() > 262144) throw new IOException();
                    byte[] bytes = Base64.getDecoder().decode(chunk);
                    if (bytes.length == 0 || bytes.length > remaining) throw new IOException();
                    out.write(bytes);
                    remaining -= bytes.length;
                    if (remaining == 0) {
                        out.close();
                        out = null;
                        reply("saved");
                    } else reply("next");
                } catch (IOException | RuntimeException error) {
                    closeStream();
                    reply("error");
                }
            });
        });
    }

    private void reply(String status) {
        host.runOnUiThread(() -> {
            busy = "ready".equals(status) || "next".equals(status);
            if (trusted()) view.evaluateJavascript("window.backup.nativeResult('" + status + "')", null);
        });
    }

    private void closeStream() {
        if (out == null) return;
        try { out.close(); } catch (IOException | RuntimeException ignored) { }
        out = null;
    }

    @JavascriptInterface
    public void abort() {
        host.runOnUiThread(() -> {
            if (!trusted() || !busy) return;
            busy = false;
            io.execute(this::closeStream);
        });
    }

    void destroy() {
        io.execute(this::closeStream);
        io.shutdown();
    }
}

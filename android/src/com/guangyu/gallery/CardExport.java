package com.guangyu.gallery;

import android.app.Activity;
import android.content.ContentResolver;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import android.widget.Toast;

import java.io.File;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.file.Files;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** The only method exposed to the bundled page opens a user-controlled system save dialog. */
public final class CardExport {
    static final int REQUEST = 3;
    private static final String KEY = "pendingCard";
    private static final ExecutorService IO = Executors.newSingleThreadExecutor();
    private final Activity activity;
    private WebView gallery;
    private final File directory;
    private boolean restored;
    private boolean busy;
    private File pending;

    CardExport(Activity activity, WebView gallery, Bundle state) {
        this.activity = activity;
        this.gallery = gallery;
        directory = new File(activity.getCacheDir(), "cards");
        String name = state == null ? null : state.getString(KEY);
        restored = name != null && name.matches("[a-f0-9-]{36}\\.png");
        if (restored) {
            pending = new File(directory, name);
            busy = true;
        }
        IO.execute(() -> {
            File[] files = directory.listFiles();
            if (files == null) return;
            for (File file : files) {
                if (!file.getName().equals(name) && System.currentTimeMillis() - file.lastModified() > 86400000L) {
                    file.delete();
                }
            }
        });
    }

    private boolean trustedPage() {
        return gallery != null && !activity.isFinishing() && !activity.isDestroyed()
                && LocalAssets.HOME.equals(gallery.getUrl());
    }

    void destroy() {
        // A pending Android picker can still finish the previously staged PNG.
        gallery = null;
    }

    @JavascriptInterface
    public void savePng(String source) {
        // WebView invokes this method off the UI thread. Keep all lifecycle and picker state on the UI thread.
        activity.runOnUiThread(() -> {
            if (busy || !trustedPage()) return;
            busy = true;
            IO.execute(() -> {
                File file = new File(directory, UUID.randomUUID() + ".png");
                try {
                    byte[] png = CardPng.decode(source);
                    BitmapFactory.Options opts = new BitmapFactory.Options();
                    opts.inSampleSize = 8;
                    Bitmap check = BitmapFactory.decodeByteArray(png, 0, png.length, opts);
                    if (check == null) throw new IOException();
                    check.recycle();
                    if (!directory.isDirectory() && !directory.mkdirs()) throw new IOException();
                    Files.write(file.toPath(), png);
                    activity.runOnUiThread(() -> chooseLocation(file));
                } catch (IOException | RuntimeException failure) {
                    file.delete();
                    activity.runOnUiThread(() -> finish("error"));
                }
            });
        });
    }

    private void chooseLocation(File file) {
        if (trustedPage()) {
            pending = file;
            Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT)
                    .setType("image/png")
                    .addCategory(Intent.CATEGORY_OPENABLE)
                    .putExtra(Intent.EXTRA_LOCAL_ONLY, true)
                    .putExtra(Intent.EXTRA_TITLE, "光屿-摄影师名片.png");
            try {
                activity.startActivityForResult(intent, REQUEST);
                return;
            } catch (RuntimeException unavailable) {
                pending = null;
            }
        }
        IO.execute(file::delete);
        finish("error");
    }

    void saveState(Bundle state) {
        // Binder state contains only a private cache filename, never the full PNG.
        if (pending != null) state.putString(KEY, pending.getName());
    }

    void onResult(int result, Intent data) {
        File file = pending;
        pending = null;
        if (file == null) return;
        Uri uri = data == null ? null : data.getData();
        if (result != Activity.RESULT_OK || uri == null || !"content".equals(uri.getScheme())) {
            IO.execute(file::delete);
            finish(result == Activity.RESULT_CANCELED ? "cancelled" : "error");
            return;
        }
        ContentResolver resolver = activity.getApplicationContext().getContentResolver();
        IO.execute(() -> {
            boolean saved = false;
            try (OutputStream out = resolver.openOutputStream(uri, "wt")) {
                if (out != null) saved = Files.copy(file.toPath(), out) > 0;
            } catch (IOException | RuntimeException failure) {
                saved = false;
            } finally {
                file.delete();
            }
            String status = saved ? "saved" : "error";
            activity.runOnUiThread(() -> finish(status));
        });
    }

    private void finish(String status) {
        busy = false;
        boolean hasCallback = !restored && trustedPage();
        restored = false;
        if (hasCallback) {
            gallery.evaluateJavascript("if (typeof window.onCardSaved === 'function') window.onCardSaved('"
                    + status + "')", null);
        } else if (!"cancelled".equals(status)) {
            Toast.makeText(activity.getApplicationContext(),
                    "saved".equals(status) ? "名片已保存" : "名片保存失败，请重试", Toast.LENGTH_SHORT).show();
        }
    }
}

package com.guangyu.gallery;

import android.app.Activity;
import android.content.Intent;
import android.graphics.BitmapFactory;
import android.net.Uri;
import android.os.Build;
import android.webkit.JavascriptInterface;
import android.webkit.MimeTypeMap;
import android.webkit.WebView;
import android.widget.Toast;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.FileDescriptor;
import java.io.IOException;
import java.io.OutputStream;
import java.util.Base64;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Byte-for-byte exports of local originals. Only the bundled page can initiate a write. */
public final class PhotoExport {
    static final int REQUEST = 7;
    private static final String FAILED = "照片保存失败，请检查剩余空间和保存位置";
    private final Activity host;
    private final WebView view;
    private final ExecutorService io = Executors.newSingleThreadExecutor();
    private volatile int generation;
    // The UI thread owns the picker and in-flight callback.
    private boolean busy, picking, destroyed;
    private int pickerId;
    // Only the serial worker opens, writes or closes a draft.
    private PhotoDraft draft;
    private String sourceName;

    PhotoExport(Activity host, WebView view) {
        this.host = host;
        this.view = view;
    }

    @JavascriptInterface public boolean album() {
        return Build.VERSION.SDK_INT >= 29;
    }

    private boolean trusted() {
        return !destroyed && !host.isDestroyed() && !host.isFinishing() && LocalAssets.HOME.equals(view.getUrl());
    }

    @JavascriptInterface public void request(int id, String op, String args) {
        host.runOnUiThread(() -> {
            if (!trusted()) return;
            if (busy) {
                send(id, null, "请等待当前照片保存完成");
                return;
            }
            busy = true;
            int token = generation;
            io.execute(() -> process(token, id, op, args));
        });
    }

    private void process(int token, int id, String op, String args) {
        if (token != generation) return;
        try {
            if ("begin".equals(op)) {
                if (draft != null) throw new IOException();
                JSONObject info = new JSONObject(args);
                draft = new PhotoDraft(host.getCacheDir(), info.getLong("size"));
                sourceName = info.optString("name", "");
            } else if ("append".equals(op) && draft != null) {
                String data = new JSONObject(args).getString("data");
                if (data.length() > 262144) throw new IOException();
                draft.write(Base64.getDecoder().decode(data));
            } else if ("finish".equals(op) && draft != null) {
                FileDescriptor image = draft.check();
                String rawMime = draft.rawMime(sourceName);
                if (rawMime != null) {
                    // Some MediaStore versions replace unknown image suffixes. A document
                    // preserves the original camera extension, even on older Android versions.
                    String name = fileName(sourceName, sourceName.substring(sourceName.lastIndexOf('.') + 1));
                    host.runOnUiThread(() -> choose(token, id, name, rawMime));
                    return;
                }
                // Ignore the supplied MIME type. Validate the received file before publishing any row.
                BitmapFactory.Options bounds = new BitmapFactory.Options();
                bounds.inJustDecodeBounds = true;
                BitmapFactory.decodeFileDescriptor(image, null, bounds);
                String mime = bounds.outMimeType;
                String name = displayName(sourceName, mime);
                if (name == null || bounds.outWidth <= 0 || bounds.outHeight <= 0) {
                    finish(token, id, null, "系统无法识别这张原图的格式，请检查文件是否完整");
                    return;
                }
                if (!album()) {
                    host.runOnUiThread(() -> choose(token, id, name, mime));
                    return;
                }
                if (token != generation) return;
                Uri saved = CameraStore.publish(host.getContentResolver(), name, mime, false, out -> {
                    draft.copyTo(out);
                    if (token != generation) throw new IOException();
                });
                if (saved == null) throw new IOException();
                finish(token, id, "saved", null);
                return;
            } else throw new IOException();
            reply(token, id, true, null);
        } catch (IOException | JSONException | RuntimeException failure) {
            finish(token, id, null, FAILED);
        }
    }

    private static String displayName(String suggested, String mime) {
        if (mime == null || !mime.startsWith("image/")) return null;
        String ext = MimeTypeMap.getSingleton().getExtensionFromMimeType(mime);
        if ("image/jpeg".equals(mime)) ext = "jpg";
        if ("image/heif".equals(mime) || "image/heic".equals(mime)) ext = "heic";
        if ("image/avif".equals(mime)) ext = "avif";
        if (ext == null || !ext.matches("[a-zA-Z0-9]+")) return null;
        return fileName(suggested, ext);
    }

    private static String fileName(String suggested, String ext) {
        String base = suggested.substring(Math.max(suggested.lastIndexOf('/'), suggested.lastIndexOf('\\')) + 1);
        int dot = base.lastIndexOf('.');
        if (dot > 0) base = base.substring(0, dot);
        base = base.replaceAll("[\\p{C}<>:\"|?*]", "_").replaceAll("^[. ]+|[. ]+$", "");
        if (base.isEmpty()) base = "光屿";
        if (base.codePointCount(0, base.length()) > 55) base = base.substring(0, base.offsetByCodePoints(0, 55));
        return base + "." + ext;
    }

    // Use a system-granted document for RAW and for all originals on Android 8/9.
    private void choose(int token, int id, String name, String mime) {
        if (token != generation || destroyed) return;
        if (!trusted()) {
            cancel();
            return;
        }
        Intent create = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                .setType(mime).putExtra(Intent.EXTRA_LOCAL_ONLY, true).putExtra(Intent.EXTRA_TITLE, name);
        pickerId = id;
        picking = true;
        try {
            host.startActivityForResult(create, REQUEST);
        } catch (RuntimeException failure) {
            picking = false;
            io.execute(() -> finish(token, id, null, "无法打开系统文件选择器"));
        }
    }

    void onResult(int code, Intent result) {
        if (!picking) {
            if (code == Activity.RESULT_OK) {
                Toast.makeText(host, "保存已中断，请重新选择照片并保存", Toast.LENGTH_LONG).show();
            }
            return;
        }
        picking = false;
        int token = generation, id = pickerId;
        Uri uri = result == null ? null : result.getData();
        if (!trusted()) { cancel(); return; }
        io.execute(() -> {
            if (token != generation) return;
            if (code == Activity.RESULT_CANCELED) {
                finish(token, id, "cancelled", null);
                return;
            }
            try {
                if (code != Activity.RESULT_OK || uri == null || !"content".equals(uri.getScheme())
                        || uri.getAuthority() == null || uri.getAuthority().isEmpty()) throw new IOException();
                try (OutputStream out = host.getContentResolver().openOutputStream(uri, "wt")) {
                    if (out == null) throw new IOException();
                    draft.copyTo(out);
                }
                finish(token, id, "saved", null);
            } catch (IOException | RuntimeException failure) {
                finish(token, id, null, FAILED);
            }
        });
    }

    private void release() {
        if (draft != null) try { draft.close(); } catch (IOException ignored) {}
        draft = null;
        sourceName = null;
    }

    private void finish(int token, int id, Object value, String error) {
        release();
        reply(token, id, value, error);
    }

    private void reply(int token, int id, Object value, String error) {
        host.runOnUiThread(() -> {
            if (token != generation) return;
            busy = false;
            if (trusted()) send(id, value, error);
            else cancel();
        });
    }

    private void send(int id, Object value, String error) {
        JSONObject response = new JSONObject();
        try {
            if (error == null) response.put("value", value);
            else response.put("error", error);
        } catch (JSONException impossible) { throw new AssertionError(impossible); }
        view.evaluateJavascript("window.photoExport && window.photoExport.reply(" + id + ","
                + JSONObject.quote(response.toString()) + ")", null);
    }

    private void cancel() {
        generation++;
        busy = picking = false;
        io.execute(this::release);
    }

    @JavascriptInterface public void abort() {
        host.runOnUiThread(() -> { if (trusted()) cancel(); });
    }

    void destroy() {
        destroyed = true;
        cancel();
        io.shutdown();
    }
}

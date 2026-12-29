package com.guangyu.gallery;

import android.app.Activity;
import android.content.Intent;
import android.graphics.BitmapFactory;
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

/** One picker and one serial output stream per bridge, with a fixed type and callback. */
public final class BackupExport {
    enum Kind {
        BACKUP(4, "application/octet-stream", ".gybk", "备份", "backup", 9007199254740991L),
        JPEG(6, "image/jpeg", ".jpg", "照片", "develop", JpegDraft.LIMIT);

        final int request;
        final String mime, extension, label, callback;
        final long limit;

        Kind(int request, String mime, String extension, String label, String callback, long limit) {
            this.request = request;
            this.mime = mime;
            this.extension = extension;
            this.label = label;
            this.callback = callback;
            this.limit = limit;
        }
    }

    private enum State { IDLE, PICKING, WRITING, READY, DESTROYED }

    private final Activity host;
    private final WebView view;
    private final Kind kind;
    private final ExecutorService io = Executors.newSingleThreadExecutor();
    private State state = State.IDLE;
    private int generation;
    // Only the serial I/O worker touches the destination, streams and byte count.
    private Uri destination;
    private OutputStream out;
    private JpegDraft jpeg;
    private long remaining;

    BackupExport(Activity host, WebView view, Kind kind) {
        this.host = host;
        this.view = view;
        this.kind = kind;
    }

    private boolean trusted() {
        return state != State.DESTROYED && !host.isDestroyed() && !host.isFinishing()
                && LocalAssets.HOME.equals(view.getUrl());
    }

    @JavascriptInterface
    public void begin(long bytes) {
        host.runOnUiThread(() -> {
            if (!trusted() || state != State.IDLE) return;
            generation++;
            if (bytes <= 16 || bytes > kind.limit) {
                reply(generation, "error");
                return;
            }
            state = State.PICKING;
            io.execute(() -> remaining = bytes);
            String stamp = new SimpleDateFormat("yyyyMMdd-HHmmss", Locale.ROOT).format(new Date());
            String prefix = kind == Kind.JPEG ? "光屿-调色-" : "光屿-";
            Intent create = new Intent(Intent.ACTION_CREATE_DOCUMENT)
                    .addCategory(Intent.CATEGORY_OPENABLE).setType(kind.mime)
                    .putExtra(Intent.EXTRA_LOCAL_ONLY, true)
                    .putExtra(Intent.EXTRA_TITLE, prefix + stamp + kind.extension);
            try {
                host.startActivityForResult(create, kind.request);
            } catch (RuntimeException unavailable) {
                reply(generation, "error");
            }
        });
    }

    void onResult(int code, Intent result) {
        if (state != State.PICKING) {
            if (code == Activity.RESULT_OK) {
                Toast.makeText(host, "应用已重新打开，请重新导出" + kind.label, Toast.LENGTH_LONG).show();
            }
            return;
        }
        int session = generation;
        if (code == Activity.RESULT_CANCELED) { reply(session, "cancelled"); return; }
        Uri target = result == null ? null : result.getData();
        if (!trusted() || code != Activity.RESULT_OK || target == null || !"content".equals(target.getScheme())
                || target.getAuthority() == null || target.getAuthority().isEmpty()) {
            reply(session, "error");
            return;
        }
        state = State.WRITING;
        io.execute(() -> {
            try {
                destination = target;
                if (kind == Kind.JPEG) jpeg = new JpegDraft(host.getCacheDir(), remaining);
                else openOutput();
                reply(session, "ready");
            } catch (IOException | RuntimeException error) {
                closeStreams();
                reply(session, "error");
            }
        });
    }

    private void openOutput() throws IOException {
        out = host.getContentResolver().openOutputStream(destination, "wt");
        if (out == null) throw new IOException();
    }

    private void publishJpeg() throws IOException {
        BitmapFactory.Options bounds = new BitmapFactory.Options();
        bounds.inJustDecodeBounds = true;
        BitmapFactory.decodeFileDescriptor(jpeg.check(), null, bounds);
        if (!kind.mime.equals(bounds.outMimeType) || bounds.outWidth <= 0 || bounds.outHeight <= 0) {
            throw new IOException();
        }
        openOutput();
        jpeg.copyTo(out);
    }

    @JavascriptInterface
    public void write(String chunk) {
        host.runOnUiThread(() -> {
            if (!trusted() || state != State.READY) return;
            state = State.WRITING;
            int session = generation;
            io.execute(() -> {
                try {
                    if (chunk == null || chunk.length() > 262144) throw new IOException();
                    byte[] bytes = Base64.getDecoder().decode(chunk);
                    if (bytes.length == 0 || bytes.length > remaining) throw new IOException();
                    if (kind == Kind.JPEG) jpeg.write(bytes);
                    else out.write(bytes);
                    remaining -= bytes.length;
                    if (remaining == 0) {
                        if (kind == Kind.JPEG) publishJpeg();
                        out.close();
                        out = null;
                        closeStreams();
                        reply(session, "saved");
                    } else reply(session, "next");
                } catch (IOException | RuntimeException error) {
                    closeStreams();
                    reply(session, "error");
                }
            });
        });
    }

    private void reply(int session, String status) {
        host.runOnUiThread(() -> {
            if (session != generation) return;
            boolean more = "ready".equals(status) || "next".equals(status);
            state = more ? State.READY : State.IDLE;
            if (trusted()) {
                view.evaluateJavascript("window." + kind.callback + ".nativeResult('" + status + "')", null);
            } else if (more) cancel();
        });
    }

    private void closeStreams() {
        if (out != null) try { out.close(); } catch (IOException | RuntimeException ignored) { }
        if (jpeg != null) try { jpeg.close(); } catch (IOException ignored) { }
        jpeg = null;
        out = null;
        destination = null;
    }

    private void cancel() {
        generation++;
        state = State.IDLE;
        io.execute(this::closeStreams);
    }

    @JavascriptInterface
    public void abort() {
        host.runOnUiThread(() -> {
            if (trusted() && (state == State.READY || state == State.WRITING)) cancel();
        });
    }

    void destroy() {
        cancel();
        state = State.DESTROYED;
        io.shutdown();
    }
}

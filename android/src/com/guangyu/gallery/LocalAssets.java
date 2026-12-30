package com.guangyu.gallery;

import android.content.res.AssetManager;
import android.net.Uri;
import android.webkit.MimeTypeMap;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.io.IOException;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.function.Consumer;

/** A stable, private web origin so IndexedDB works offline and survives app upgrades. */
final class LocalAssets extends WebViewClient {
    private static final String HOST = "appassets.androidplatform.net";
    static final String HOME = "https://" + HOST + "/index.html";
    private final AssetManager assets;
    private final Consumer<WebView> rendererGone;

    LocalAssets(AssetManager assets, Consumer<WebView> rendererGone) {
        this.assets = assets;
        this.rendererGone = rendererGone;
    }

    @Override
    public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
        // A renderer can be evicted under memory pressure even without a Java exception.
        rendererGone.accept(view);
        return true;
    }

    private static boolean isLocal(Uri url) {
        return "https".equals(url.getScheme()) && HOST.equals(url.getEncodedAuthority());
    }

    @Override
    public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
        // The save bridge must never be reachable from another page or an embedded frame.
        return !request.isForMainFrame() || !HOME.equals(request.getUrl().toString());
    }

    @Override
    public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
        Uri url = request.getUrl();
        String path = url.getPath();
        if (isLocal(url) && (!request.isForMainFrame() || HOME.equals(url.toString()))
                && "GET".equals(request.getMethod()) && path != null
                && path.startsWith("/") && !path.contains("..") && !path.contains("\\")
                && !path.contains("//") && path.indexOf(0) < 0) {
            String name = path.length() == 1 ? "index.html" : path.substring(1);
            try {
                Map<String, String> headers = new HashMap<>();
                headers.put("Cache-Control", "no-store");
                headers.put("Content-Security-Policy", "frame-src 'none'; frame-ancestors 'none'; object-src 'none'");
                return new WebResourceResponse(mimeType(name), null, 200, "OK", headers, assets.open(name));
            } catch (IOException ignored) {
                // A missing packaged resource must never fall back to a network request.
            }
        }
        return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found", null, null);
    }

    private static String mimeType(String path) {
        String extension = path.substring(path.lastIndexOf('.') + 1).toLowerCase(Locale.ROOT);
        switch (extension) {
            case "js":
            case "mjs": return "application/javascript";
            case "wasm": return "application/wasm";
            case "html": return "text/html";
            case "css": return "text/css";
            case "svg": return "image/svg+xml";
            case "json": return "application/json";
            case "webmanifest": return "application/manifest+json";
            case "woff2": return "font/woff2";
            case "webp": return "image/webp";
            default:
                String mime = MimeTypeMap.getSingleton().getMimeTypeFromExtension(extension);
                return mime == null ? "application/octet-stream" : mime;
        }
    }
}

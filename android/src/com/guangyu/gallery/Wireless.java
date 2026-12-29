package com.guangyu.gallery;

import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.InetAddress;
import java.net.Socket;
import java.security.SecureRandom;
import java.util.Base64;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicReference;

/** LocalAssets only. Nothing listens until the user explicitly opens a receiver. */
public final class Wireless {
    private static final int FTP = 2121, PEER = 43453;
    private static final long LEASE = 30 * 60_000L;
    private final MainActivity host;
    private final WebView web;
    private final Handler ui = new Handler(Looper.getMainLooper());
    private final ExecutorService io = Executors.newSingleThreadExecutor();
    private final SecureRandom random = new SecureRandom();
    private final TransferInbox inbox;
    private final File cache;
    private final Runnable expire = this::stop;
    private volatile int epoch;
    private volatile boolean destroyed, foreground;
    private volatile String status = "";
    private volatile long expires;
    private volatile String bound;
    private AutoCloseable receiver;
    private volatile RemoteCamera remote;
    private AtomicReference<Socket> sender;
    private File outgoing;
    private FileOutputStream output;
    private long expected, written;
    private boolean awake;
    private final java.util.Set<String> known = java.util.Collections.synchronizedSet(new java.util.HashSet<>());
    private final java.util.concurrent.atomic.AtomicInteger skipped = new java.util.concurrent.atomic.AtomicInteger();

    Wireless(MainActivity host, WebView web, TransferInbox inbox) {
        this.host = host;
        this.web = web;
        this.inbox = inbox;
        cache = new File(host.getCacheDir(), "outgoing");
        io.execute(() -> {
            File[] files = cache.listFiles();
            if (files != null) for (File file : files) if (file.getName().endsWith(".part")) file.delete();
        });
    }

    void foreground(boolean visible) {
        foreground = visible;
        if (!visible) stop();
    }

    @JavascriptInterface public void finishScan() {
        ui.post(() -> { if (!destroyed) host.clearScan(); });
    }

    private void wake(int token, boolean enabled) {
        ui.post(() -> {
            if (token != epoch || destroyed || awake == enabled) return;
            awake = enabled;
            if (enabled) host.getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            else host.getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        });
    }

    // Every asynchronous result is data. Never evaluate a filename or peer response as script.
    @JavascriptInterface public synchronized void request(int id, String operation, String data) {
        if (destroyed) return;
        int token = epoch;
        long requested = SystemClock.elapsedRealtime();
        Runnable work = () -> {
            JSONObject reply = new JSONObject();
            try {
                if (token != epoch) throw new IOException("传输已停止");
                if ("shoot".equals(operation) && SystemClock.elapsedRealtime()-requested > 2000)
                    throw new IOException("连接响应过慢，已取消本次快门");
                reply.put("value", run(token, operation, new JSONObject(data)));
            } catch (Exception e) {
                String msg = e.getMessage();
                if (!(e instanceof IOException) || msg == null || !msg.matches(".*[一-鿿].*")) {
                    msg = "无法传输，请检查网络、端口和存储空间后重试";
                }
                try { reply.put("error", msg); } catch (Exception ignored) {}
            }
            String script = "window.wireless.reply(" + id + "," + JSONObject.quote(reply.toString()) + ")";
            ui.post(() -> {
                if (!destroyed && LocalAssets.HOME.equals(web.getUrl())) web.evaluateJavascript(script, null);
            });
        };
        if ("launch".equals(operation)) ui.post(work);
        else io.execute(work);
    }

    byte[] frame(String path) {
        RemoteCamera current = remote;
        return current != null && foreground ? current.frame(path) : null;
    }

    private RemoteCamera camera(int token) throws IOException {
        RemoteCamera current = remote;
        if (current == null || token != epoch || !foreground) throw new IOException("遥控已断开，请重新连接");
        return current;
    }

    private Object run(int token, String operation, JSONObject data) throws Exception {
        switch (operation) {
            case "launch":
                check(token);
                CameraNetwork.launch(host, data.getString("destination"));
                return true;
            case "gateway": return CameraNetwork.gateway(host);
            case "connect": {
                check(token);
                CameraNetwork network = CameraNetwork.route(host,data.getString("ip"));
                RemoteCamera current = new RemoteCamera(network,inbox);
                synchronized (this) {
                    check(token);
                    remote = current;
                    wake(token,true);
                    ui.postDelayed(expire,LEASE);
                }
                try {
                    return current.connect(host,data.optBoolean("pair",true));
                } catch (Exception e) {
                    synchronized (this) { if (token == epoch) stop(); }
                    throw e;
                }
            }
            case "confirm": return camera(token).confirm();
            case "frame": return camera(token).nextFrame();
            case "shoot": return camera(token).shoot(data.optBoolean("autofocus"),data.optBoolean("download"));
            case "addresses": {
                JSONArray addresses = new JSONArray();
                for (LanAddress item : LanAddress.list()) {
                    addresses.put(new JSONObject().put("ip", item.ip.getHostAddress()).put("name", item.name));
                }
                return addresses;
            }
            case "start": return start(token, data);
            case "state": {
                String address = bound;
                if (address != null) {
                    try { LanAddress.findLocal(address); }
                    catch (Exception e) { stop(); }
                }
                JSONArray items = new JSONArray();
                for (TransferInbox.Entry entry : inbox.list()) {
                    items.put(new JSONObject().put("id", entry.id).put("name", entry.name)
                            .put("type", entry.type).put("size", entry.file.length()).put("source", entry.source));
                }
                return new JSONObject().put("items", items).put("message", status).put("skipped", skipped.get())
                        .put("seconds", Math.max(0, (expires - SystemClock.elapsedRealtime() + 999) / 1000));
            }
            case "remove":
                if (data.optBoolean("imported")) known.add(data.getString("id"));
                inbox.remove(data.getString("id"));
                return true;
            case "begin":
                begin(token, data.getLong("size"));
                return true;
            case "send": return send(token, data);
            default: throw new IOException("未知传图请求");
        }
    }

    private synchronized void check(int token) throws IOException {
        if (destroyed || !foreground || token != epoch) throw new IOException("请保持光屿在前台并重试");
        if (receiver != null || sender != null || remote != null) throw new IOException("请先结束当前连接");
    }

    private JSONObject start(int token, JSONObject data) throws Exception {
        check(token);
        String address = data.getString("ip");
        InetAddress local = LanAddress.findLocal(address).ip;
        boolean camera = "camera".equals(data.getString("mode"));
        known.clear();
        skipped.set(0);
        if (camera && !data.optBoolean("privateNetwork")) throw new IOException("请确认正在使用可信的私人网络");
        JSONObject result = new JSONObject().put("ip", address);
        AutoCloseable opened;
        if (camera) {
            String password = String.format(Locale.ROOT, "%05d%05d", random.nextInt(100000), random.nextInt(100000));
            result.put("port", FTP).put("user", "gy").put("password", password);
            opened = new CameraFtp(local, FTP, "gy", password, new CameraFtp.Sink() {
                public void receive(String name, InputStream stream) throws IOException {
                    accept(token, name, -1, null, stream);
                }
                public void status(String message) { if (token == epoch) status = message; }
            });
        } else {
            JSONArray hashes = data.getJSONArray("known");
            for (int i = 0; i < hashes.length(); i++) known.add(hashes.getString(i));
            String pin = String.format(Locale.ROOT, "%06d", random.nextInt(1000000));
            result.put("port", PEER).put("pin", pin).put("fingerprint", PeerIdentity.fingerprint());
            opened = new PeerLink(local, PEER, PeerIdentity.context(), pin, new PeerLink.Sink() {
                public boolean contains(String id) {
                    if (epoch != token || !known.contains(id)) return false;
                    skipped.incrementAndGet();
                    status = "已跳过相同原图";
                    return true;
                }
                public boolean receive(String name, long length, String digest, InputStream stream) throws IOException {
                    return accept(token, name, length, digest, stream);
                }
                public void status(String message) { if (token == epoch) status = message; }
            });
        }
        synchronized (this) {
            if (epoch != token || !foreground) {
                opened.close();
                throw new IOException("接收已停止");
            }
            receiver = opened;
            status = camera ? "等待相机连接" : "等待另一台光屿发送";
            bound = address;
            expires = SystemClock.elapsedRealtime() + LEASE;
            ui.postDelayed(expire, LEASE);
            wake(token, true);
        }
        return result;
    }

    private boolean accept(int token, String name, long length, String digest, InputStream stream) throws IOException {
        if (!foreground || token != epoch) throw new IOException("接收已停止");
        status = "正在接收照片";
        boolean added = inbox.receive(name, length, digest, stream);
        if (epoch == token && !added) skipped.incrementAndGet();
        if (epoch == token) status = added ? "照片已到达接收箱" : "相同照片已在接收箱";
        return added;
    }

    private synchronized void begin(int token, long size) throws IOException {
        check(token);
        clearOutput();
        if (size <= 0 || size > 64L * 1024 * 1024) throw new IOException("照片为空或超过 64 MiB");
        if (!cache.isDirectory() && !cache.mkdirs() || cache.getUsableSpace() < size + 32L * 1024 * 1024)
            throw new IOException("手机或平板的暂存空间不足");
        outgoing = File.createTempFile("image", ".part", cache);
        output = new FileOutputStream(outgoing);
        expected = size;
        written = 0;
        wake(token, true);
    }

    // A bounded chunk at a time, with back pressure on WebView's bridge thread.
    @JavascriptInterface public synchronized boolean append(String encoded) {
        if (output == null || !foreground || encoded == null || encoded.length() > 262144) return false;
        try {
            byte[] part = Base64.getDecoder().decode(encoded);
            if (written + part.length > expected) return false;
            output.write(part);
            written += part.length;
            return true;
        } catch (IOException | IllegalArgumentException e) {
            clearOutput();
            return false;
        }
    }

    private Object send(int token, JSONObject data) throws Exception {
        AtomicReference<Socket> active = new AtomicReference<>();
        File file;
        synchronized (this) {
            check(token);
            if (output == null || written != expected) throw new IOException("照片读取不完整，请重试");
            output.close();
            output = null;
            file = outgoing;
            outgoing = null;
            sender = active;
        }
        try {
            InetAddress peer = LanAddress.peer(data.getString("ip"));
            return PeerLink.send(peer, PEER, data.getString("fingerprint"), data.getString("pin"),
                    data.getString("name"), file, active, LanAddress.route(peer), data.optString("receivedHash", null));
        } catch (PeerLink.OriginalChanged changed) {
            // Only a local per-photo failure is recoverable within this batch.
            return "changed";
        } finally {
            file.delete();
            synchronized (this) { if (sender == active) sender = null; }
            wake(token, false);
        }
    }

    private void clearOutput() {
        if (output != null) try { output.close(); } catch (IOException ignored) {}
        output = null;
        if (outgoing != null) outgoing.delete();
        outgoing = null;
    }

    @JavascriptInterface public synchronized void stop() {
        if (destroyed) return;
        int token = ++epoch;
        expires = 0;
        bound = null;
        status = "";
        known.clear();
        ui.removeCallbacks(expire);
        wake(token, false);
        clearOutput();
        RemoteCamera current = remote;
        remote = null;
        if (current != null) {
            current.cancel();
            // Give the serial worker a chance to send EndLiveView and CloseSession.
            // A stalled data exchange cannot hold the camera indefinitely.
            Runnable timeout = current::forceClose;
            ui.postDelayed(timeout,1000);
            io.execute(() -> {
                try { current.end(); } finally { ui.removeCallbacks(timeout); }
            });
        }
        AutoCloseable server = receiver;
        receiver = null;
        if (server != null) io.execute(() -> {
            try { server.close(); } catch (Exception ignored) {}
        });
        if (sender != null) {
            Socket cancel = new Socket();
            Socket socket = sender.getAndSet(cancel);
            sender = null;
            try { cancel.close(); } catch (IOException ignored) {}
            if (socket != null) try { socket.close(); } catch (IOException ignored) {}
        }
    }

    synchronized void destroy() {
        stop();
        destroyed = true;
        io.shutdown();
    }
}

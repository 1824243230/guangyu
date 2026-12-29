package com.guangyu.gallery;

import java.io.ByteArrayOutputStream;
import java.io.Closeable;
import java.io.DataInputStream;
import java.io.DataOutputStream;
import java.io.IOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.net.SocketTimeoutException;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.util.concurrent.TimeUnit;
import java.util.function.Predicate;
import java.util.function.Supplier;
import javax.net.ssl.KeyManager;
import javax.net.ssl.SSLContext;
import javax.net.ssl.SSLServerSocket;
import javax.net.ssl.SSLSocket;
import javax.net.ssl.TrustManager;

/**
 * One foreground controller and one lamp. Uses the same pinned certificate as
 * photo transfer, but a separate port, protocol, PIN and explicit lamp approval.
 * Frames only contain device readings and a bounded rendering configuration.
 */
final class LightLink implements Closeable {
    static final int PORT = 43454, MAX_BYTES = 32768;
    private static final int MAGIC = 0x47594c31; // GYL1
    private static final int SETUP_MS = 6000, APPROVE_MS = 45000, IDLE_MS = 5000;
    private static final byte[] EMPTY = new byte[0];

    static final class Device {
        final int battery, thermal;
        final boolean charging;
        Device(int charge, int heat, boolean plug) {
            battery = charge < 0 || charge > 100 ? -1 : charge;
            thermal = heat < 0 || heat > 6 ? -1 : heat;
            charging = plug;
        }
    }

    private final Supplier<Device> readings;
    private SSLServerSocket listener;
    private Socket current;
    private Boolean approved;
    private byte[] queued;
    // Read together under this link's monitor.
    private volatile String status = "idle";
    private String message = "", peer = "", config;
    private int seq;
    private Device device;

    LightLink(Supplier<Device> readings) { this.readings = readings; }

    String status() { return status; }
    String message() { return message; }
    String peer() { return peer; }
    int seq() { return seq; }
    String config() { return config; }
    Device device() { return device; }

    private static void worker(String name, Runnable action) {
        Thread t = new Thread(action, name);
        t.setDaemon(true);
        t.start();
    }

    private static void release(Closeable resource) {
        if (resource != null) try { resource.close(); } catch (IOException ignored) {}
    }

    private synchronized void finish(String reason) {
        if (status.equals("closed")) return;
        message = reason;
        queued = null;
        config = null;
        device = null;
        status = "closed";
        notifyAll();
        Socket socket = current;
        SSLServerSocket server = listener;
        // Never run TLS shutdown on Android's UI thread or wait for a blocking read.
        if (socket != null || server != null) worker("LightClose", () -> {
            release(server);
            release(socket);
        });
    }

    @Override public void close() { finish("灯光连接已结束"); }

    private synchronized void expect(String required) throws IOException {
        if (!status.equals(required)) throw new IOException("当前灯光连接已变更，请重新配对");
    }

    private static void checkNetwork(InetAddress address) throws IOException {
        if (address == null || !(address.isSiteLocalAddress() || address.isLoopbackAddress()))
            throw new IOException("仅支持同一私人局域网");
    }

    int listen(InetAddress local, int port, SSLContext tls, String pin,
               Predicate<InetAddress> inSubnet) throws IOException {
        checkNetwork(local);
        byte[] pass = PeerLink.pinBytes(pin);
        SSLServerSocket server = (SSLServerSocket) tls.getServerSocketFactory().createServerSocket();
        try {
            server.setEnabledProtocols(PeerLink.protocols(server.getSupportedProtocols()));
            server.setReuseAddress(true);
            server.bind(new InetSocketAddress(local, port), 1);
            synchronized (this) {
                expect("idle");
                listener = server;
                status = "waiting";
            }
            worker("LightLamp", () -> listenLoop(server, pass, inSubnet));
            return server.getLocalPort();
        } catch (IOException | RuntimeException e) {
            release(server);
            throw e;
        }
    }

    private void listenLoop(SSLServerSocket server, byte[] pin, Predicate<InetAddress> inSubnet) {
        int failures = 0;
        while (status.equals("waiting")) {
            SSLSocket socket;
            try { socket = (SSLSocket) server.accept(); }
            catch (IOException error) {
                finish("网络已中断，请重新开启补光端");
                return;
            }
            try {
                synchronized (this) {
                    if (!status.equals("waiting")) return;
                    current = socket;
                }
                if (!inSubnet.test(socket.getInetAddress())) continue;
                socket.setSoTimeout(SETUP_MS);
                socket.setTcpNoDelay(true);
                socket.startHandshake();
                DataInputStream in = new DataInputStream(socket.getInputStream());
                DataOutputStream out = new DataOutputStream(socket.getOutputStream());
                if (in.readInt() != MAGIC) continue;
                byte[] code = new byte[6];
                in.readFully(code);
                if (!MessageDigest.isEqual(pin, code)) {
                    failures++;
                    synchronized (this) { message = "遥控端配对码有误"; }
                    out.writeByte(failures < 5 ? 'X' : 'L');
                    out.flush();
                    continue;
                }
                // A correct PIN is good for one approval attempt, including a refusal.
                release(server);
                if (!awaitApproval(socket.getInetAddress(), in, out)) {
                    out.writeByte('N');
                    out.flush();
                    finish("配对已拒绝或确认超时，请重新开启");
                    return;
                }
                connected("pending", socket.getInetAddress());
                out.writeByte('A');
                out.flush();
                exchange(socket, false);
                return;
            } catch (IOException | RuntimeException error) {
                if (server.isClosed()) finish("灯光连接已断开，请重新配对");
            } finally {
                release(socket);
                synchronized (this) { current = null; }
                if (failures >= 5) finish("配对码连续出错，请重新开启并使用新码");
            }
        }
    }

    private boolean awaitApproval(InetAddress address, DataInputStream in, DataOutputStream out)
            throws IOException {
        synchronized (this) {
            expect("waiting");
            peer = address.getHostAddress();
            message = "";
            status = "pending";
        }
        final long end = System.nanoTime() + TimeUnit.MILLISECONDS.toNanos(APPROVE_MS);
        while (status.equals("pending") && System.nanoTime() < end) {
            // Detect a controller backing out while the approval prompt is still open.
            out.writeByte('P');
            out.flush();
            if (in.readUnsignedByte() != 'P') return false;
            synchronized (this) {
                if (status.equals("pending") && approved == null) {
                    try { wait(500); }
                    catch (InterruptedException e) { Thread.currentThread().interrupt(); return false; }
                }
                if (approved != null) return approved;
            }
        }
        return false;
    }

    synchronized void approve(boolean allow) throws IOException {
        expect("pending");
        if (approved != null) throw new IOException("本次配对已处理");
        approved = allow;
        notifyAll();
    }

    private synchronized void connected(String from, InetAddress address) throws IOException {
        expect(from);
        peer = address.getHostAddress();
        message = "";
        status = "connected";
    }

    /** Called on a worker thread. Returns only after the lamp has accepted this connection. */
    void connect(InetAddress target, int port, String fingerprint, String pin,
                 InetAddress local) throws IOException {
        checkNetwork(target);
        checkNetwork(local);
        byte[] pass = PeerLink.pinBytes(pin);
        PeerLink.PinnedServer trust = new PeerLink.PinnedServer(fingerprint);
        Socket raw = new Socket();
        synchronized (this) {
            expect("idle");
            current = raw;
            status = "waiting";
        }
        try {
            SSLContext context = SSLContext.getInstance("TLS");
            context.init(new KeyManager[0], new TrustManager[]{trust}, null);
            raw.bind(new InetSocketAddress(local, 0));
            raw.connect(new InetSocketAddress(target, port), SETUP_MS);
            raw.setTcpNoDelay(true);
            raw.setSoTimeout(SETUP_MS);
            SSLSocket socket = (SSLSocket) context.getSocketFactory()
                    .createSocket(raw, target.getHostAddress(), port, true);
            socket.setEnabledProtocols(PeerLink.protocols(socket.getSupportedProtocols()));
            socket.startHandshake();
            DataOutputStream out = new DataOutputStream(socket.getOutputStream());
            out.writeInt(MAGIC);
            out.write(pass);
            out.flush();
            DataInputStream in = new DataInputStream(socket.getInputStream());
            long end = System.nanoTime() + TimeUnit.MILLISECONDS.toNanos(APPROVE_MS + SETUP_MS);
            int reply;
            while ((reply = in.readUnsignedByte()) == 'P') {
                if (System.nanoTime() > end) throw new SocketTimeoutException();
                out.writeByte('P');
                out.flush();
            }
            switch (reply) {
                case 'X': throw new IOException("配对码错误，请核对补光端的 6 位数字");
                case 'L': throw new IOException("配对码错误次数过多，请重新开启补光端");
                case 'N': throw new IOException("补光端已拒绝或确认超时");
                case 'A': break;
                default: throw new IOException("请确认对方已开启灯光配对");
            }
            connected("waiting", target);
            worker("LightController", () -> exchange(socket, true));
        } catch (IOException | GeneralSecurityException e) {
            release(raw);
            close();
            if (trust.rejected()) throw new IOException("设备指纹不符，请重新核对补光端", e);
            if (e instanceof SocketTimeoutException) throw new IOException("连接超时，请在补光端确认配对", e);
            if (e.getClass() == IOException.class) throw (IOException) e;
            throw new IOException("连接失败，请检查两台设备是否位于同一私人网络", e);
        }
    }

    /** A complete snapshot supersedes unsent slider positions. Never build an unbounded queue. */
    synchronized boolean send(String text) {
        if (!status.equals("connected") || text == null || text.isEmpty() || text.length() > MAX_BYTES)
            return false;
        byte[] frame = text.getBytes(StandardCharsets.UTF_8);
        if (frame.length > MAX_BYTES) return false;
        queued = frame;
        notifyAll();
        return true;
    }

    private void exchange(SSLSocket socket, boolean controller) {
        try {
            socket.setSoTimeout(IDLE_MS);
            DataInputStream in = new DataInputStream(socket.getInputStream());
            DataOutputStream out = new DataOutputStream(socket.getOutputStream());
            ByteArrayOutputStream packet = new ByteArrayOutputStream();
            DataOutputStream frame = new DataOutputStream(packet);
            while (status.equals("connected")) {
                // One outstanding request. Controller wakes immediately on a slider change,
                // otherwise a heartbeat updates battery and detects a disappearing peer.
                if (!controller) read(in);
                byte[] data;
                synchronized (this) {
                    if (!status.equals("connected")) return;
                    data = queued == null ? EMPTY : queued;
                    queued = null;
                }
                Device local = readings.get();
                packet.reset();
                frame.writeByte(local.battery);
                frame.writeByte(local.thermal);
                frame.writeBoolean(local.charging);
                frame.writeShort(data.length);
                frame.write(data);
                packet.writeTo(out);
                out.flush();
                if (controller) {
                    read(in);
                    synchronized (this) {
                        if (status.equals("connected") && queued == null) wait(450);
                    }
                }
            }
        } catch (InterruptedException error) {
            Thread.currentThread().interrupt();
        } catch (IOException | RuntimeException ignored) {
            // Never forward a network error or a peer's input as a WebView message.
        } finally {
            finish("灯光连接已断开，请重新配对");
            release(socket);
        }
    }

    private void read(DataInputStream in) throws IOException {
        Device remote = new Device(in.readByte(), in.readByte(), in.readBoolean());
        int length = in.readUnsignedShort();
        if (length > MAX_BYTES) throw new IOException("灯光参数过大");
        byte[] bytes = new byte[length];
        in.readFully(bytes);
        synchronized (this) {
            expect("connected");
            device = remote;
            if (length > 0) {
                config = new String(bytes, StandardCharsets.UTF_8);
                seq++;
            }
        }
    }
}

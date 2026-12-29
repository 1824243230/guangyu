package com.guangyu.gallery;

import java.io.Closeable;
import java.io.DataInputStream;
import java.io.DataOutputStream;
import java.io.EOFException;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.net.SocketException;
import java.net.SocketTimeoutException;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.cert.CertificateException;
import java.security.cert.X509Certificate;
import java.util.Arrays;
import java.util.Locale;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.ScheduledThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import javax.net.ssl.KeyManager;
import javax.net.ssl.SSLContext;
import javax.net.ssl.SSLException;
import javax.net.ssl.SSLServerSocket;
import javax.net.ssl.SSLSocket;
import javax.net.ssl.TrustManager;
import javax.net.ssl.X509TrustManager;

/** One push per TLS connection. No commands for listing or retrieving files. */
final class PeerLink implements AutoCloseable {
    interface Sink {
        // An authenticated sender can skip the body for an already stored original.
        default boolean contains(String sha256) { return false; }
        // Consume exactly length bytes, validate the digest and persist before acknowledging.
        boolean receive(String name, long length, String sha256, InputStream stream) throws IOException;
        void status(String message);
    }

    private static final int MAGIC = 0x47595031; // GYP1
    private static final int SETUP_MS = 10000, IDLE_MS = 45000;
    private static final long MAX = 64L * 1024 * 1024;
    private static final ScheduledThreadPoolExecutor TIMER = new ScheduledThreadPoolExecutor(1, task -> {
        Thread worker = new Thread(task, "GuangyuPeerTimeout");
        worker.setDaemon(true);
        return worker;
    });
    static { TIMER.setRemoveOnCancelPolicy(true); }

    private final SSLServerSocket server;
    private final AtomicReference<Socket> current = new AtomicReference<>();
    private final Sink sink;
    private final byte[] secret;
    private int failures;
    private long lockedAt;

    PeerLink(InetAddress address, int port, SSLContext context, String pin, Sink sink) throws IOException {
        if (!local(address)) throw new IOException("请选择本机局域网地址");
        secret = pinBytes(pin);
        this.sink = sink;
        server = (SSLServerSocket) context.getServerSocketFactory().createServerSocket();
        try {
            server.setEnabledProtocols(protocols(server.getSupportedProtocols()));
            server.setReuseAddress(true);
            server.bind(new InetSocketAddress(address, port), 2);
            Thread listener = new Thread(this::listen, "GuangyuPeer");
            listener.setDaemon(true);
            listener.start();
        } catch (IOException | RuntimeException e) {
            close();
            throw e;
        }
    }

    int port() { return server.getLocalPort(); }

    @Override public void close() {
        stop(server);
        stop(current.getAndSet(null));
    }

    private static void stop(Closeable socket) {
        if (socket != null) {
            try { socket.close(); } catch (IOException ignored) {}
        }
    }

    private static boolean local(InetAddress address) {
        return address != null && (address.isSiteLocalAddress() || address.isLoopbackAddress());
    }

    static String[] protocols(String[] supported) {
        return Arrays.asList(supported).contains("TLSv1.3")
                ? new String[]{"TLSv1.3", "TLSv1.2"} : new String[]{"TLSv1.2"};
    }

    // A single receiver bounds disk/memory use. An absolute deadline also covers stalled writes.
    private void listen() {
        while (!server.isClosed()) {
            SSLSocket socket;
            try {
                socket = (SSLSocket) server.accept();
            } catch (IOException e) {
                if (!server.isClosed()) sink.status("接收已中断，请检查网络后重新开启");
                close();
                return;
            }
            current.set(socket);
            ScheduledFuture<?> deadline = TIMER.schedule(() -> stop(socket), 3, TimeUnit.MINUTES);
            try {
                if (server.isClosed()) return;
                if (!local(socket.getInetAddress())) continue;
                socket.setSoTimeout(SETUP_MS);
                socket.startHandshake();
                receive(socket);
            } catch (IOException | RuntimeException e) {
                if (!server.isClosed()) sink.status("连接已中断，请在发送端重试");
            } finally {
                deadline.cancel(false);
                stop(socket);
                current.compareAndSet(socket, null);
            }
        }
    }

    private void receive(SSLSocket socket) throws IOException {
        DataInputStream in = new DataInputStream(socket.getInputStream());
        DataOutputStream out = new DataOutputStream(socket.getOutputStream());
        if (in.readInt() != MAGIC) return;
        byte[] pin = new byte[6];
        in.readFully(pin);
        if (failures >= 5) {
            if (System.nanoTime() - lockedAt < TimeUnit.MINUTES.toNanos(1)) {
                reply(out, 'L');
                return;
            }
            failures = 0;
        }
        if (!MessageDigest.isEqual(secret, pin)) {
            if (++failures >= 5) lockedAt = System.nanoTime();
            reply(out, failures >= 5 ? 'L' : 'X');
            sink.status(failures >= 5 ? "配对码错误次数过多，暂停配对 1 分钟" : "发送端配对码有误");
            return;
        }
        failures = 0;
        reply(out, 'A');
        String name = in.readUTF();
        long length = in.readLong();
        byte[] digest = new byte[32];
        in.readFully(digest);
        try {
            checkPhoto(name, length);
            String sha256 = hex(digest).toLowerCase(Locale.ROOT);
            if (sink.contains(sha256)) {
                sink.status("已跳过相同照片");
                reply(out, 'D');
                return;
            }
            socket.setSoTimeout(IDLE_MS);
            sink.status("正在接收照片");
            reply(out, 'S');
            boolean added = sink.receive(name, length, sha256, in);
            reply(out, added ? 'N' : 'D');
        } catch (IOException e) {
            reply(out, 'E');
            sink.status("未能保存照片，请检查格式和剩余空间后重试");
        }
    }

    private static void reply(DataOutputStream out, int code) throws IOException {
        out.writeByte(code);
        out.flush();
    }

    static boolean send(InetAddress address, int port, String fingerprint, String pin, String name,
                        File file, AtomicReference<Socket> active) throws IOException {
        return send(address, port, fingerprint, pin, name, file, active, null, null);
    }

    static final class OriginalChanged extends IOException {
        OriginalChanged() { super("本机原图校验失败"); }
    }

    static boolean send(InetAddress address, int port, String fingerprint, String pin, String name,
                        File file, AtomicReference<Socket> active, InetAddress localAddress,
                        String receivedHash) throws IOException {
        if (!local(address) || (localAddress != null && !local(localAddress))) {
            throw new IOException("只支持局域网私有地址");
        }
        long length = file.length();
        checkPhoto(name, length);
        byte[] pass = pinBytes(pin);
        PinnedServer trust = new PinnedServer(fingerprint);
        Socket raw = new Socket();
        if (!active.compareAndSet(null, raw)) {
            stop(raw);
            throw new IOException("已有照片正在发送");
        }
        ScheduledFuture<?> deadline = TIMER.schedule(() -> stop(raw), 3, TimeUnit.MINUTES);
        try {
            MessageDigest hash = MessageDigest.getInstance("SHA-256");
            transfer(file, length, raw, hash, null);
            // Reuse the preflight digest. A changed local copy must never be
            // advertised as a new original to the next device.
            byte[] digest = hash.digest();
            if (receivedHash != null && !receivedHash.equalsIgnoreCase(hex(digest))) throw new OriginalChanged();
            SSLContext context = SSLContext.getInstance("TLS");
            context.init(new KeyManager[0], new TrustManager[]{trust}, null);
            if (localAddress != null) raw.bind(new InetSocketAddress(localAddress, 0));
            raw.connect(new InetSocketAddress(address, port), SETUP_MS);
            raw.setSoTimeout(SETUP_MS);
            try (SSLSocket socket = (SSLSocket) context.getSocketFactory()
                    .createSocket(raw, address.getHostAddress(), port, true)) {
                socket.setEnabledProtocols(protocols(socket.getSupportedProtocols()));
                socket.startHandshake(); // Pin the receiver before disclosing even the PIN.
                DataOutputStream out = new DataOutputStream(socket.getOutputStream());
                DataInputStream in = new DataInputStream(socket.getInputStream());
                out.writeInt(MAGIC);
                out.write(pass);
                out.flush();
                switch (in.readUnsignedByte()) {
                    case 'L': throw new IOException("配对暂停，请 1 分钟后重试");
                    case 'X': throw new IOException("配对码错误，请核对接收端显示的 6 位数字");
                    case 'A': break;
                    default: throw new IOException("请确认接收端已开启光屿互传");
                }
                socket.setSoTimeout(IDLE_MS);
                out.writeUTF(name);
                out.writeLong(length);
                out.write(digest);
                out.flush();
                switch (in.readUnsignedByte()) {
                    case 'D': return false;
                    case 'S': break;
                    default: throw new IOException("接收端未接受照片，请检查文件名和大小");
                }
                transfer(file, length, raw, null, out);
                out.flush();
                switch (in.readUnsignedByte()) {
                    case 'N': return true;
                    case 'D': return false;
                    default: throw new IOException("接收端未能保存照片，请检查格式和剩余空间");
                }
            }
        } catch (SocketTimeoutException e) {
            throw new IOException("连接超时，请确认两台设备连接了同一局域网", e);
        } catch (SSLException | GeneralSecurityException e) {
            throw new IOException(trust.rejected ? "设备指纹不符，请重新核对接收端指纹" : "无法建立加密连接，请核对接收端", e);
        } catch (SocketException | EOFException e) {
            throw new IOException("连接中断，请检查接收端地址和网络后重试", e);
        } finally {
            deadline.cancel(false);
            stop(raw);
            active.compareAndSet(raw, null);
        }
    }

    private static void transfer(File file, long length, Socket socket, MessageDigest hash,
                                 DataOutputStream out) throws IOException {
        byte[] block = new byte[64 * 1024];
        try (FileInputStream in = new FileInputStream(file)) {
            while (length > 0) {
                if (socket.isClosed() || Thread.currentThread().isInterrupted()) throw new IOException("已停止发送");
                int read = in.read(block, 0, (int) Math.min(block.length, length));
                if (read < 0) throw new IOException("照片已变更，请重新选择");
                if (hash != null) hash.update(block, 0, read);
                else out.write(block, 0, read);
                length -= read;
            }
            if (in.read() != -1) throw new IOException("照片已变更，请重新选择");
        }
    }

    private static void checkPhoto(String name, long length) throws IOException {
        if (length < 1 || length > MAX) throw new IOException("照片为空或超过 64 MiB");
        if (name == null || name.isEmpty() || name.length() > 255 || name.trim().isEmpty()
                || name.equals(".") || name.equals("..") || name.indexOf('/') >= 0 || name.indexOf('\\') >= 0
                || name.matches("(?s).*[\\p{Cc}\\p{Cf}].*")) throw new IOException("照片文件名无效");
    }

    static byte[] pinBytes(String pin) throws IOException {
        if (pin == null || !pin.matches("[0-9]{6}")) throw new IOException("请输入 6 位数字配对码");
        return pin.getBytes(StandardCharsets.US_ASCII);
    }

    static String fingerprint(X509Certificate certificate) throws GeneralSecurityException {
        return hex(MessageDigest.getInstance("SHA-256").digest(certificate.getEncoded()));
    }

    private static String hex(byte[] bytes) {
        String chars = "0123456789ABCDEF";
        StringBuilder text = new StringBuilder(bytes.length * 2);
        for (byte value : bytes) text.append(chars.charAt((value & 255) >>> 4)).append(chars.charAt(value & 15));
        return text.toString();
    }

    static final class PinnedServer implements X509TrustManager {
        private final String expected;
        private boolean rejected;

        PinnedServer(String text) throws IOException {
            expected = text == null ? "" : text.replaceAll("[ :\\-]", "").toUpperCase(Locale.ROOT);
            if (!expected.matches("[A-F0-9]{16}([A-F0-9]{48})?")) {
                throw new IOException("请输入接收端的 16 位或完整 64 位设备指纹");
            }
        }

        boolean rejected() { return rejected; }

        @Override public void checkServerTrusted(X509Certificate[] chain, String authType) throws CertificateException {
            try {
                if (chain == null || chain.length == 0 || !fingerprint(chain[0]).startsWith(expected)) {
                    rejected = true;
                    throw new CertificateException("设备指纹不符");
                }
                chain[0].checkValidity();
            } catch (GeneralSecurityException e) {
                throw new CertificateException(e);
            }
        }

        @Override public void checkClientTrusted(X509Certificate[] chain, String authType) throws CertificateException {
            throw new CertificateException();
        }

        @Override public X509Certificate[] getAcceptedIssuers() { return new X509Certificate[0]; }
    }
}

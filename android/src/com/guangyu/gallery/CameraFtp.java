package com.guangyu.gallery;

import java.io.BufferedInputStream;
import java.io.Closeable;
import java.io.IOException;
import java.io.InputStream;
import java.net.BindException;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.SocketTimeoutException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;

/** Foreground-only, passive FTP for cameras on a trusted private hotspot. No filesystem access. */
final class CameraFtp implements AutoCloseable {
    // Z50II's documented FTP firewall range. Keep the same passive ports for all camera profiles.
    private static final int DATA_MIN = 32768;
    private static final int DATA_MAX = 61000;

    interface Sink {
        // Commit the verified JPEG before returning. An exception fails the transfer on the camera.
        void receive(String name, InputStream stream) throws IOException;
        void status(String message);
    }

    private final ServerSocket listener;
    private final Thread acceptor;
    private final String username;
    private final byte[] password;
    private final Sink sink;
    private final SecureRandom random = new SecureRandom();
    private final Set<Session> sessions = new HashSet<>();
    private int failures;
    private long firstFailure;

    CameraFtp(InetAddress address, int port, String username, String password, Sink sink) throws IOException {
        if (!(address instanceof Inet4Address) || !local(address)
                || username.isEmpty() || password.isEmpty()) {
            throw new IOException("需要局域网 IPv4 地址和临时账号密码");
        }
        this.username = username;
        this.password = password.getBytes(StandardCharsets.UTF_8);
        this.sink = sink;
        listener = bind(address, port);
        acceptor = worker(this::listen);
        acceptor.start();
    }

    int port() {
        return listener.getLocalPort();
    }

    private static boolean local(InetAddress address) {
        return address.isSiteLocalAddress() || address.isLoopbackAddress();
    }

    private static ServerSocket bind(InetAddress address, int port) throws IOException {
        ServerSocket server = new ServerSocket();
        try {
            server.setReuseAddress(true);
            server.bind(new InetSocketAddress(address, port), 4);
            return server;
        } catch (IOException | RuntimeException e) {
            discard(server);
            throw e;
        }
    }

    private ServerSocket bindPassive(InetAddress address) throws IOException {
        // Android's ephemeral port range can extend past 61000. Reserve one in-range port
        // directly, without a separate availability probe or falling back to an arbitrary port.
        for (int attempt = 0; attempt < 16; attempt++) {
            int port = DATA_MIN + random.nextInt(DATA_MAX - DATA_MIN + 1);
            if (port == listener.getLocalPort()) continue;
            try {
                return bind(address, port);
            } catch (BindException busy) {
                // Another app or concurrent transfer may already own this port.
            }
        }
        throw new BindException("No passive port available");
    }

    private static Thread worker(Runnable task) {
        Thread worker = new Thread(task, "GuangyuCameraFtp");
        worker.setDaemon(true);
        return worker;
    }

    private static void discard(Closeable socket) {
        if (socket != null) {
            try { socket.close(); } catch (IOException ignored) {}
        }
    }

    private void listen() {
        try {
            while (!listener.isClosed()) {
                Socket control = listener.accept();
                synchronized (this) {
                    if (listener.isClosed() || sessions.size() >= 4 || !local(control.getInetAddress())) {
                        discard(control);
                        continue;
                    }
                    Session session = new Session(control);
                    sessions.add(session);
                    worker(session).start();
                }
            }
        } catch (IOException e) {
            if (!listener.isClosed()) {
                close();
                sink.status("相机接收已中断，请检查网络后重新开启");
            }
        }
    }

    @Override
    public void close() {
        synchronized (this) {
            discard(listener);
            for (Session session : sessions) session.disconnect();
        }
        // Let the blocked native accept release the port before the next receiver starts.
        if (Thread.currentThread() != acceptor) {
            try { acceptor.join(500); }
            catch (InterruptedException e) { Thread.currentThread().interrupt(); }
        }
    }

    // Cap failed logins across reconnects as well as within a single control connection.
    private synchronized int authenticate(boolean correctUser, String pass) {
        long now = System.nanoTime();
        if (failures == 0 || now - firstFailure >= 30_000_000_000L) {
            firstFailure = now;
            failures = 0;
        }
        if (failures >= 8) return 421;
        if (MessageDigest.isEqual(password, pass.getBytes(StandardCharsets.UTF_8)) && correctUser) return 230;
        failures++;
        return 530;
    }

    private final class Session implements Runnable {
        private final Socket control;
        private ServerSocket passive;
        private Socket data;
        private String directory = "/";
        private boolean userGiven, correctUser, loggedIn;
        private int attempts;

        Session(Socket control) {
            this.control = control;
        }

        private void disconnect() {
            discard(control);
            discard(passive);
            discard(data);
        }

        @Override
        public void run() {
            try {
                control.setSoTimeout(20_000);
                control.setTcpNoDelay(true);
                reply("220 Guangyu camera inbox ready");
                InputStream input = new BufferedInputStream(control.getInputStream());
                byte[] line = new byte[1024];
                int length = 0;
                int value;
                while ((value = input.read()) != -1) {
                    if (value == '\n') {
                        if (length > 0 && line[length - 1] == '\r') length--;
                        String command = new String(line, 0, length, StandardCharsets.UTF_8);
                        if (command.indexOf('\r') >= 0 || !handle(command)) break;
                        length = 0;
                    } else if (length == line.length || value == 0) {
                        reply("500 Invalid command");
                        break;
                    } else {
                        line[length++] = (byte) value;
                    }
                }
            } catch (IOException ignored) {
                // Control channel closed, timed out, or the app ended the session.
            } finally {
                synchronized (CameraFtp.this) {
                    disconnect();
                    sessions.remove(this);
                }
            }
        }

        private void reply(String message) throws IOException {
            control.getOutputStream().write((message + "\r\n").getBytes(StandardCharsets.UTF_8));
        }

        private boolean handle(String line) throws IOException {
            int end = line.indexOf(' ');
            String verb = (end < 0 ? line : line.substring(0, end)).toUpperCase(Locale.ROOT);
            String arg = end < 0 ? "" : line.substring(end + 1);
            switch (verb) {
                case "QUIT": reply("221 Goodbye"); return false;
                case "FEAT": reply("211-Features\r\n EPSV\r\n UTF8\r\n211 End"); break;
                case "SYST": reply("215 UNIX Type: L8"); break;
                case "AUTH": reply("502 Security protocol unavailable"); break;
                case "OPTS": reply("UTF8 ON".equalsIgnoreCase(arg) ? "200 UTF8" : "501 Unsupported option"); break;
                case "USER":
                    releaseData();
                    control.setSoTimeout(20_000);
                    loggedIn = false;
                    userGiven = true;
                    correctUser = username.equals(arg);
                    reply("331 Password required");
                    break;
                case "PASS":
                    if (!userGiven) {
                        reply("503 Send USER first");
                        break;
                    }
                    userGiven = false;
                    int result = authenticate(correctUser, arg);
                    if (result == 421) {
                        sink.status("登录尝试过多，请等待 30 秒再连接");
                        reply("421 Try again later");
                        return false;
                    }
                    if (result == 530) {
                        sink.status("相机登录失败，请核对 FTP 用户和临时密码");
                        reply("530 Login incorrect");
                        return ++attempts < 3;
                    }
                    loggedIn = true;
                    control.setSoTimeout(300_000);
                    sink.status("相机登录成功，等待 JPEG 照片");
                    reply("230 Camera connected");
                    break;
                default:
                    if (!loggedIn) reply("530 Login required");
                    else command(verb, arg);
            }
            return true;
        }

        private void command(String verb, String arg) throws IOException {
            switch (verb) {
                case "NOOP": case "ALLO": reply("200 OK"); break;
                case "TYPE": reply(arg.matches("(?i)I|A( N)?|L 8") ? "200 OK" : "504 Unsupported type"); break;
                case "MODE": reply(arg.equalsIgnoreCase("S") ? "200 OK" : "504 Stream mode only"); break;
                case "STRU": reply(arg.equalsIgnoreCase("F") ? "200 OK" : "504 File structure only"); break;
                case "PWD": case "XPWD": reply("257 \"" + directory + "\""); break;
                case "CDUP": case "XCUP": case "CWD": case "XCWD": case "MKD": case "XMKD":
                    String path = directory(verb.endsWith("UP") ? ".." : arg);
                    if (path == null) reply("550 Invalid path");
                    else if (verb.endsWith("MKD")) reply("257 \"" + path + "\" created");
                    else {
                        directory = path;
                        reply("250 Directory changed");
                    }
                    break;
                case "PASV": case "EPSV": openPassive(verb.equals("EPSV")); break;
                case "PORT": case "EPRT":
                    releaseData();
                    sink.status("请在相机的 FTP 设置中开启 PASV 被动模式");
                    reply("502 Use PASV or EPSV");
                    break;
                case "STOR": transfer(arg); break;
                // Cameras may probe for collisions. The virtual directory is always empty.
                case "NLST": case "LIST": case "MLSD": transfer(null); break;
                case "SIZE": case "MDTM": case "MLST": reply("550 File unavailable"); break;
                case "ABOR": releaseData(); reply("226 Aborted"); break;
                default: reply("502 Command not supported");
            }
        }

        private String directory(String path) {
            path = path.replace('\\', '/');
            String result = path.startsWith("/") ? "/" : directory;
            for (String part : path.split("/")) {
                if (part.isEmpty() || part.equals(".")) continue;
                if (part.equals("..")) {
                    result = result.substring(0, Math.max(1, result.lastIndexOf('/')));
                } else {
                    if (part.matches(".*[\\p{Cntrl}\"].*")) return null;
                    result = (result.equals("/") ? "/" : result + "/") + part;
                }
            }
            return result.length() <= 256 ? result : null;
        }

        private void openPassive(boolean extended) throws IOException {
            releaseData();
            InetAddress address = listener.getInetAddress();
            try {
                synchronized (CameraFtp.this) {
                    if (listener.isClosed()) throw new IOException();
                    passive = bindPassive(address);
                }
            } catch (IOException unavailable) {
                if (listener.isClosed()) throw unavailable;
                sink.status("无法开启被动模式数据端口，请检查网络后重试");
                reply("425 Cannot open passive data connection");
                return;
            }
            int port = passive.getLocalPort();
            if (extended) reply("229 Entering Extended Passive Mode (|||" + port + "|)");
            else reply("227 Entering Passive Mode (" + address.getHostAddress().replace('.', ',')
                    + "," + port / 256 + "," + port % 256 + ")");
        }

        private void releaseData() {
            synchronized (CameraFtp.this) {
                discard(passive);
                discard(data);
                passive = null;
                data = null;
            }
        }

        private void acceptData() throws IOException {
            long start = System.nanoTime();
            while (true) {
                int remaining = 15_000 - (int) ((System.nanoTime() - start) / 1_000_000);
                if (remaining <= 0) throw new SocketTimeoutException();
                passive.setSoTimeout(remaining);
                Socket incoming = passive.accept();
                // A second device on the hotspot cannot supply a photo for this control connection.
                if (!incoming.getInetAddress().equals(control.getInetAddress())) {
                    discard(incoming);
                    continue;
                }
                synchronized (CameraFtp.this) {
                    if (listener.isClosed()) {
                        discard(incoming);
                        throw new IOException();
                    }
                    data = incoming;
                    discard(passive);
                }
                data.setSoTimeout(30_000);
                return;
            }
        }

        private void transfer(String path) throws IOException {
            if (passive == null) {
                reply("425 Use PASV or EPSV first");
                return;
            }
            if (path != null) path = path.replace('\\', '/');
            String name = path == null ? null : path.substring(path.lastIndexOf('/') + 1);
            if (name != null && (("/" + path).contains("/../")
                    || !name.matches("(?i)[a-z0-9_-][a-z0-9_ .-]{0,126}\\.jpe?g"))) {
                releaseData();
                sink.status("仅接收 JPEG，请检查相机的传输文件格式和文件名");
                reply("550 JPEG photo required");
                return;
            }
            reply("150 Opening data connection");
            String result;
            try {
                acceptData();
                if (name != null) sink.receive(name, data.getInputStream());
                result = "226 Transfer complete";
            } catch (SocketTimeoutException e) {
                if (!listener.isClosed()) sink.status("相机传输超时，请检查被动模式和热点连接后重传");
                result = "426 Transfer timed out";
            } catch (IOException e) {
                // Forward the inbox's actionable errors but never raw socket or filesystem details.
                String detail = e.getMessage();
                if (!listener.isClosed()) {
                    sink.status(detail != null && detail.matches("(JPEG )?[\\u4e00-\\u9fff][\\u4e00-\\u9fff0-9A-Za-z ，]{0,79}")
                            ? detail : "传输失败，请检查网络、JPEG 格式和存储空间后重传");
                }
                result = "451 Transfer failed";
            } finally {
                releaseData();
            }
            reply(result);
        }
    }
}

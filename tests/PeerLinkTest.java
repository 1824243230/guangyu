package com.guangyu.gallery;

import java.io.DataInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.RandomAccessFile;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.KeyStore;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.Locale;
import java.util.Random;
import java.util.UUID;
import java.util.concurrent.FutureTask;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;
import javax.net.ssl.KeyManagerFactory;
import javax.net.ssl.SSLContext;

/** JVM loopback integration test. Never accesses Android or APK-signing keys. */
public class PeerLinkTest {
    private static final InetAddress LOCAL = InetAddress.getLoopbackAddress();
    private static final String PIN = "001246";
    private static final String NAME = "测试照片 01.JPG";
    private static final AtomicReference<Socket> active = new AtomicReference<>();

    interface Action { void run() throws Exception; }
    static void rejected(String reason, Action action) throws Exception {
        try {
            action.run();
            throw new AssertionError("Expected rejection: " + reason);
        } catch (IOException expected) {
            assert expected.getMessage().contains(reason) : expected;
            assert active.get() == null;
        }
    }

    static String digest(byte[] payload) throws Exception {
        StringBuilder result = new StringBuilder();
        for (byte b : MessageDigest.getInstance("SHA-256").digest(payload)) {
            result.append(String.format(Locale.ROOT, "%02x", b));
        }
        return result.toString();
    }

    static void exercise(KeyStore keys, char[] password, File file) throws Exception {
        KeyManagerFactory factory = KeyManagerFactory.getInstance(KeyManagerFactory.getDefaultAlgorithm());
        factory.init(keys, password);
        SSLContext tls = SSLContext.getInstance("TLS");
        tls.init(factory.getKeyManagers(), null, null);
        String full = digest(keys.getCertificate("receiver").getEncoded());
        String shortCode = full.substring(0, 8) + "-" + full.substring(8, 16);
        String wrong = full.substring(0, 63) + (full.endsWith("a") ? "b" : "a");
        byte[] bytes = new byte[1024 * 1024 + 13];
        new Random(1).nextBytes(bytes);
        String checksum = digest(bytes);
        AtomicInteger count = new AtomicInteger();
        AtomicInteger lookups = new AtomicInteger();
        PeerLink.Sink sink = new PeerLink.Sink() {
            public void status(String message) {
                assert !message.contains(PIN);
            }
            public boolean contains(String sha256) {
                assert checksum.equals(sha256);
                if (lookups.incrementAndGet() != 2) return false;
                // A known digest must succeed even without a second read of the temp source.
                assert file.delete();
                return true;
            }
            public boolean receive(String name, long length, String sha256, InputStream stream) throws IOException {
                assert NAME.equals(name);
                assert length == bytes.length;
                assert sha256.equals(checksum);
                byte[] data = new byte[bytes.length];
                new DataInputStream(stream).readFully(data);
                assert Arrays.equals(bytes, data);
                int attempt = count.incrementAndGet();
                if (attempt == 3) throw new IOException("Simulate storage failure");
                return attempt == 1;
            }
        };

        int port;
        try (PeerLink receiver = new PeerLink(LOCAL, 0, tls, PIN, sink)) {
            port = receiver.port();
            rejected("私有地址", () -> PeerLink.send(InetAddress.getByName("192.0.2.1"), port,
                    full, PIN, NAME, file, active));
            rejected("照片", () -> PeerLink.send(LOCAL, port, full, PIN, NAME, file, active));
            try (RandomAccessFile sparse = new RandomAccessFile(file, "rw")) {
                sparse.setLength(64L * 1024 * 1024 + 1);
                rejected("64 MiB", () -> PeerLink.send(LOCAL, port, full, PIN, NAME, file, active));
            }
            Files.write(file.toPath(), bytes);
            for (String bad : Arrays.asList("../a.jpg", "a\\b", "\n", "abc\u0000def", "..", "a\u202Ejpg")) {
                rejected("文件名", () -> PeerLink.send(LOCAL, port, full, PIN, bad, file, active));
            }
            rejected("指纹", () -> PeerLink.send(LOCAL, port, full.substring(0, 15), PIN, NAME, file, active));
            rejected("指纹不符", () -> PeerLink.send(LOCAL, port, wrong, PIN, NAME, file, active));
            rejected("配对码错误", () -> PeerLink.send(LOCAL, port, full, "111111", NAME, file, active));
            byte[] damaged = bytes.clone();
            damaged[40] ^= 1;
            Files.write(file.toPath(), damaged);
            rejected("原图校验", () -> PeerLink.send(LOCAL, port, full, PIN, NAME, file, active, LOCAL, checksum));
            assert count.get() == 0 && lookups.get() == 0;
            Files.write(file.toPath(), bytes);
            assert PeerLink.send(LOCAL, port, shortCode, PIN, NAME, file, active, LOCAL, checksum);
            assert active.get() == null;
            assert !PeerLink.send(LOCAL, port, full, PIN, NAME, file, active);
            assert lookups.get() == 2 && count.get() == 1 && !file.exists();
            Files.write(file.toPath(), bytes);
            assert !PeerLink.send(LOCAL, port, full, PIN, NAME, file, active);
            rejected("保存", () -> PeerLink.send(LOCAL, port, full, PIN, NAME, file, active));
            assert !PeerLink.send(LOCAL, port, full, PIN, NAME, file, active);
            for (int n = 0; n < 5; n++) {
                rejected(n < 4 ? "配对码错误" : "暂停", () ->
                    PeerLink.send(LOCAL, port, shortCode, "222222", NAME, file, active));
            }
            rejected("暂停", () -> PeerLink.send(LOCAL, port, full, PIN, NAME, file, active));
            assert count.get() == 4 && lookups.get() == 5;
        }
        rejected("连接", () -> PeerLink.send(LOCAL, port, full, PIN, NAME, file, active));

        // An interrupted sender must be able to close a socket that is still handshaking.
        try (ServerSocket stalled = new ServerSocket(0, 1, LOCAL)) {
            stalled.setSoTimeout(5000);
            FutureTask<Boolean> task = new FutureTask<>(() -> {
                try {
                    PeerLink.send(LOCAL, stalled.getLocalPort(), full, PIN, NAME, file, active);
                    return false;
                } catch (IOException expected) { return true; }
            });
            new Thread(task).start();
            try (Socket pending = stalled.accept()) {
                assert pending.isConnected();
                active.get().close();
                assert task.get(4, TimeUnit.SECONDS);
                assert active.get() == null;
            }
        }
    }

    static KeyStore temporaryIdentity(String password) throws Exception {
        Path dir = Files.createTempDirectory("guangyu-test-key-");
        Path testKey = dir.resolve("receiver.p12");
        try {
            File keytool = new File(System.getProperty("java.home"), "bin/keytool");
            Process process = new ProcessBuilder(keytool.getPath(), "-genkeypair", "-keystore",
                    testKey.toString(), "-storetype", "PKCS12", "-storepass", password,
                    "-alias", "receiver", "-keyalg", "EC", "-keysize", "256", "-validity", "2",
                    "-dname", "CN=Guangyu Test").redirectErrorStream(true).start();
            if (process.waitFor() != 0) throw new IOException("Could not create the temporary test key");
            KeyStore keys = KeyStore.getInstance("PKCS12");
            try (InputStream in = new FileInputStream(testKey.toFile())) {
                keys.load(in, password.toCharArray());
            }
            return keys;
        } finally {
            Files.deleteIfExists(testKey);
            Files.delete(dir);
        }
    }

    public static void main(String[] args) throws Exception {
        if (!PeerLinkTest.class.desiredAssertionStatus()) throw new AssertionError("Run with -ea");
        String password = UUID.randomUUID().toString();
        KeyStore keys = temporaryIdentity(password);
        Path dir = Files.createTempDirectory("guangyu-peer-"), photo = dir.resolve("photo.jpg");
        try {
            exercise(keys, password.toCharArray(), photo.toFile());
            System.out.println("Peer TLS loopback, pinning, pairing, rate limit, digest preflight, retry and cancellation passed");
        } finally {
            Files.deleteIfExists(photo);
            Files.delete(dir);
        }
    }
}

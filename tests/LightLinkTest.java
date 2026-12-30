package com.guangyu.gallery;

import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.net.InetAddress;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.KeyStore;
import java.util.UUID;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.FutureTask;
import java.util.concurrent.TimeUnit;
import java.util.function.BooleanSupplier;
import javax.net.ssl.KeyManagerFactory;
import javax.net.ssl.SSLContext;

/** JVM integration test of the two endpoints. All traffic stays on loopback. */
public final class LightLinkTest {
    private static final InetAddress LOCAL = InetAddress.getLoopbackAddress();
    private static final String PIN = "001863";
    private static SSLContext context;
    private static String fingerprint;

    private static void await(BooleanSupplier predicate) throws Exception {
        long end = System.nanoTime() + TimeUnit.SECONDS.toNanos(4);
        while (!predicate.getAsBoolean()) {
            if (System.nanoTime() > end) throw new AssertionError("Light link state timed out");
            Thread.sleep(10);
        }
    }

    private static LightLink endpoint() {
        return new LightLink(() -> new LightLink.Device(78, 2, true));
    }

    private static void fails(int port, String fingerprint, String pin, String reason) throws Exception {
        try (LightLink link = endpoint()) {
            link.connect(LOCAL, port, fingerprint, pin, LOCAL);
            throw new AssertionError("Expected rejection");
        } catch (IOException e) { assert e.getMessage().contains(reason) : e; }
    }

    private static FutureTask<Boolean> pair(LightLink lamp, LightLink phone) throws Exception {
        int port = lamp.listen(LOCAL, 0, context, PIN, LOCAL::equals);
        FutureTask<Boolean> pending = new FutureTask<>(() -> {
            phone.connect(LOCAL, port, fingerprint.substring(0,16), PIN, LOCAL);
            return true;
        });
        new Thread(pending).start();
        await(() -> lamp.status().equals("pending"));
        assert !pending.isDone();
        assert !phone.send("test");
        assert !lamp.send("test");
        return pending;
    }

    private static KeyStore temporaryIdentity(String password) throws Exception {
        Path dir = Files.createTempDirectory("guangyu-test-key-");
        Path testKey = dir.resolve("lamp.p12");
        try {
            File keytool = new File(System.getProperty("java.home"), "bin/keytool");
            Process process = new ProcessBuilder(keytool.getPath(), "-genkeypair", "-keystore",
                    testKey.toString(), "-storetype", "PKCS12", "-storepass", password,
                    "-alias", "lamp", "-keyalg", "EC", "-keysize", "256", "-validity", "2",
                    "-dname", "CN=Guangyu Test").redirectErrorStream(true).start();
            if (process.waitFor() != 0) throw new IOException("Could not create the temporary test key");
            KeyStore keys = KeyStore.getInstance("PKCS12");
            try (InputStream in = Files.newInputStream(testKey)) {
                keys.load(in, password.toCharArray());
            }
            return keys;
        } finally {
            Files.deleteIfExists(testKey);
            Files.delete(dir);
        }
    }

    public static void main(String[] args) throws Exception {
        if (!LightLinkTest.class.desiredAssertionStatus()) throw new AssertionError("Run with -ea");
        String pass = UUID.randomUUID().toString();
        KeyStore key = temporaryIdentity(pass);
        KeyManagerFactory factory = KeyManagerFactory.getInstance(KeyManagerFactory.getDefaultAlgorithm());
        factory.init(key, pass.toCharArray());
        context = SSLContext.getInstance("TLS");
        context.init(factory.getKeyManagers(), null, null);
        fingerprint = LightTls.fingerprint((java.security.cert.X509Certificate) key.getCertificate("lamp"));
        try (LightLink lamp = endpoint()) {
            int port = lamp.listen(LOCAL, 0, context, PIN, LOCAL::equals);
            String wrong = (fingerprint.startsWith("A") ? "B" : "A") + fingerprint.substring(1);
            fails(port, wrong, PIN, "指纹");
            for (int n = 0; n < 5; ++n) fails(port, fingerprint, "111111", n < 4 ? "错误" : "过多");
            await(() -> lamp.status().equals("closed"));
        }
        try (LightLink lamp = endpoint(); LightLink phone = endpoint()) {
            FutureTask<Boolean> future = pair(lamp, phone);
            lamp.approve(false);
            try { future.get(4, TimeUnit.SECONDS); throw new AssertionError("Must reject"); }
            catch (ExecutionException e) { assert e.getCause().getMessage().contains("拒绝"); }
            await(() -> lamp.status().equals("closed"));
        }
        try (LightLink lamp = endpoint(); LightLink phone = endpoint()) {
            FutureTask<Boolean> future = pair(lamp, phone);
            phone.close();
            try { future.get(4, TimeUnit.SECONDS); throw new AssertionError("Must cancel"); }
            catch (ExecutionException e) { assert e.getCause() instanceof IOException; }
            await(() -> lamp.status().equals("closed"));
        }
        try (LightLink lamp = new LightLink(() -> new LightLink.Device(41, 3, false));
             LightLink phone = endpoint()) {
            FutureTask<Boolean> future = pair(lamp, phone);
            lamp.approve(true);
            assert future.get(4, TimeUnit.SECONDS);
            assert lamp.status().equals("connected") && phone.status().equals("connected");
            for (int n = 0; n < 1000; n++) assert phone.send("{\"brightness\":" + n%100 + "}");
            String config = "{\"action\":\"freeze\",\"payload\":{\"label\":\"花火 ✨\"}}";
            assert phone.send(config);
            assert !phone.send(new String(new char[LightLink.MAX_BYTES+1]));
            assert !phone.send(String.join("", java.util.Collections.nCopies(11000, "字")));
            await(() -> { synchronized (lamp) { return config.equals(lamp.config()); } });
            assert lamp.seq() >= 1;
            assert lamp.device().battery == 78 && lamp.device().charging;
            assert lamp.send("{\"action\":\"off\"}");
            await(() -> { synchronized (phone) { return phone.seq() > 0; } });
            assert phone.config().equals("{\"action\":\"off\"}");
            assert phone.device().battery == 41 && phone.device().thermal == 3 && !phone.device().charging;
            lamp.close();
            await(() -> phone.status().equals("closed"));
            assert !phone.send(config) && phone.config() == null;
        }
        System.out.println("Light TLS pinning, PIN lockout, confirmation, cancellation, live updates and disconnect passed");
    }
}

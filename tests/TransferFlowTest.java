package com.guangyu.gallery;

import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.Socket;
import java.net.URL;
import java.net.URLConnection;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.KeyStore;
import java.util.Arrays;
import java.util.Comparator;
import java.util.Random;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import java.util.stream.Stream;
import javax.imageio.ImageIO;
import javax.net.ssl.KeyManagerFactory;
import javax.net.ssl.SSLContext;

/** A camera sends a JPEG to a phone, which forwards the original to a tablet. */
public class TransferFlowTest {
    private static final String PIN = "039672";
    private static final String NAME = "DSC00572.JPG";

    private static byte[] photograph() throws IOException {
        BufferedImage pixels = new BufferedImage(800, 600, BufferedImage.TYPE_INT_RGB);
        Random random = new Random(17);
        for (int y = 0; y < pixels.getHeight(); y++) {
            for (int x = 0; x < pixels.getWidth(); x++) pixels.setRGB(x, y, random.nextInt());
        }
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        ImageIO.write(pixels, "jpeg", bytes);
        assert bytes.size() > 65536;
        return bytes.toByteArray();
    }

    private static boolean upload(InetAddress local, TransferInbox inbox, byte[] jpeg) throws Exception {
        CompletableFuture<Boolean> result = new CompletableFuture<>();
        CameraFtp.Sink sink = new CameraFtp.Sink() {
            public void status(String message) {}
            public void receive(String name, InputStream stream) throws IOException {
                try {
                    result.complete(inbox.receive(name, -1, null, stream));
                } catch (IOException e) {
                    result.completeExceptionally(e);
                    throw e;
                }
            }
        };
        try (CameraFtp receiver = new CameraFtp(local, 0, "camera", "386172", sink)) {
            URLConnection client = new URL("ftp://camera:386172@127.0.0.1:" + receiver.port()
                    + "/A/DCIM/100MSDCF/" + NAME + ";type=i").openConnection();
            client.setConnectTimeout(5000);
            client.setReadTimeout(5000);
            client.setDoOutput(true);
            try (OutputStream out = client.getOutputStream()) { out.write(jpeg); }
            return result.get(5, TimeUnit.SECONDS);
        }
    }

    private static TransferInbox.Entry verify(File folder, byte[] jpeg, String source) throws Exception {
        // Reopen the inbox for every check. Nothing should depend on in-memory metadata.
        TransferInbox restarted = new TransferInbox(folder);
        assert restarted.list().size() == 1;
        assert folder.list().length == 1;
        TransferInbox.Entry photo = restarted.get(PeerLinkTest.digest(jpeg));
        assert photo.name.equals(NAME) && photo.type.equals("image/jpeg") && photo.source.equals(source);
        assert Arrays.equals(jpeg, Files.readAllBytes(photo.file.toPath()));
        return photo;
    }

    private static void exercise(Path root) throws Exception {
        InetAddress local = InetAddress.getByName("127.0.0.1");
        File phone = root.resolve("phone").toFile(), tablet = root.resolve("tablet").toFile();
        byte[] jpeg = photograph();
        assert upload(local, new TransferInbox(phone), jpeg);
        TransferInbox.Entry original = verify(phone, jpeg, "camera");

        // Use a disposable TLS identity, independent of AndroidKeyStore and release keys.
        String password = UUID.randomUUID().toString();
        Path key = root.resolve("local.p12");
        File tool = new File(System.getProperty("java.home"), "bin/keytool");
        Process keytool = new ProcessBuilder(tool.getPath(), "-genkeypair", "-keystore", key.toString(),
                "-storetype", "PKCS12", "-storepass", password, "-alias", "tablet", "-keyalg", "EC",
                "-keysize", "256", "-validity", "2", "-dname", "CN=Loopback").redirectErrorStream(true).start();
        if (keytool.waitFor() != 0) throw new IOException("Cannot generate loopback identity");
        KeyStore keys = KeyStore.getInstance("PKCS12");
        try (InputStream input = Files.newInputStream(key)) { keys.load(input, password.toCharArray()); }
        KeyManagerFactory factory = KeyManagerFactory.getInstance(KeyManagerFactory.getDefaultAlgorithm());
        factory.init(keys, password.toCharArray());
        SSLContext tls = SSLContext.getInstance("TLS");
        tls.init(factory.getKeyManagers(), null, null);
        String fingerprint = PeerLinkTest.digest(keys.getCertificate("tablet").getEncoded()).substring(0, 16);

        TransferInbox inbox = new TransferInbox(tablet);
        PeerLink.Sink sink = new PeerLink.Sink() {
            public void status(String message) {}
            public boolean receive(String name, long length, String hash, InputStream stream) throws IOException {
                return inbox.receive(name, length, hash, stream);
            }
        };
        AtomicReference<Socket> active = new AtomicReference<>();
        try (PeerLink receiver = new PeerLink(local, 0, tls, PIN, sink)) {
            int port = receiver.port();
            // A truncated JPEG can have a correct transfer hash. It must never be acknowledged.
            File broken = Files.write(root.resolve("broken.jpg"), Arrays.copyOf(jpeg, jpeg.length - 2)).toFile();
            PeerLinkTest.rejected("保存", () -> PeerLink.send(local, port, fingerprint, PIN, NAME, broken, active));
            assert active.get() == null && inbox.list().isEmpty() && tablet.list().length == 0;
            verify(phone, jpeg, "camera");
            assert PeerLink.send(local, port, fingerprint, PIN, original.name, original.file, active);
            assert !PeerLink.send(local, port, fingerprint, PIN, "renamed.jpg", original.file, active);
            assert active.get() == null;
        }
        verify(tablet, jpeg, "peer");
        // Switching the camera to the tablet should not create a second inbox item.
        assert !upload(local, new TransferInbox(tablet), jpeg);
        TransferInbox.Entry copy = verify(tablet, jpeg, "peer");
        new TransferInbox(tablet).remove(copy.id);
        assert new TransferInbox(tablet).list().isEmpty();
        verify(phone, jpeg, "camera");
    }

    public static void main(String[] args) throws Exception {
        if (!TransferFlowTest.class.desiredAssertionStatus()) throw new AssertionError("Run with -ea");
        Path root = Files.createTempDirectory("guangyu-flow-");
        try {
            exercise(root);
            System.out.println("Camera FTP to phone to TLS tablet, recovery and cross-protocol deduplication passed");
        } finally {
            try (Stream<Path> files = Files.walk(root)) {
                for (Path path : files.sorted(Comparator.reverseOrder()).toArray(Path[]::new)) Files.delete(path);
            }
        }
    }
}

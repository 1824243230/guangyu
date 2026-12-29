package com.guangyu.gallery;

import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.IOException;
import java.io.RandomAccessFile;
import java.nio.file.Files;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.Base64;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.FutureTask;
import java.util.concurrent.TimeUnit;
import javax.imageio.ImageIO;

public class TransferInboxTest {
    private interface Action { void run() throws IOException; }

    private static void rejected(Action action) {
        try {
            action.run();
            throw new AssertionError("Unexpected inbox acceptance");
        } catch (IOException expected) {
            assert expected.getMessage() != null;
        }
    }

    private static byte[] image(String format, int width) throws IOException {
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        ImageIO.write(new BufferedImage(width, 8, BufferedImage.TYPE_INT_RGB), format, bytes);
        return bytes.toByteArray();
    }

    private static String hash(byte[] bytes) {
        try {
            StringBuilder id = new StringBuilder();
            for (byte b : MessageDigest.getInstance("SHA-256").digest(bytes)) id.append(String.format("%02x", b));
            return id.toString();
        } catch (Exception e) {
            throw new AssertionError(e);
        }
    }

    private static boolean peer(TransferInbox box, String name, byte[] bytes) throws IOException {
        return box.receive(name, bytes.length, hash(bytes), new ByteArrayInputStream(bytes));
    }

    private static void concurrent(File directory, byte[] jpeg) throws Exception {
        // Hold a live transfer open across Activity recreation and a second upload.
        CountDownLatch started = new CountDownLatch(1), release = new CountDownLatch(1);
        ByteArrayInputStream stream = new ByteArrayInputStream(jpeg) {
            public int read(byte[] data, int offset, int count) {
                started.countDown();
                try {
                    if (!release.await(10, TimeUnit.SECONDS)) throw new AssertionError("Queue lock held during read");
                } catch (InterruptedException e) {
                    throw new AssertionError(e);
                }
                return super.read(data, offset, Math.min(count, 7));
            }
        };
        TransferInbox original = new TransferInbox(directory);
        FutureTask<Boolean> result = new FutureTask<>(() -> original.receive("A.jpg", -1, null, stream));
        new Thread(result).start();
        try {
            assert started.await(5, TimeUnit.SECONDS);
            TransferInbox recreated = new TransferInbox(directory);
            assert recreated.list().isEmpty();
            assert directory.list().length == 1;
            assert peer(recreated, "B.jpg", jpeg);
        } finally {
            release.countDown();
        }
        assert !result.get(5, TimeUnit.SECONDS);
        assert original.list().size() == 1;
        assert original.get(hash(jpeg)).name.equals("B.jpg");
        assert directory.list().length == 1;
        original.remove(hash(jpeg));
    }

    public static void main(String[] args) throws Exception {
        File root = Files.createTempDirectory("guangyu-inbox").toFile();
        File directory = new File(root, "received");
        TransferInbox box = new TransferInbox(directory);
        byte[] jpeg = image("jpg", 20), next = image("jpg", 21), png = image("png", 22);
        byte[] webp = Base64.getDecoder().decode("UklGRh4AAABXRUJQVlA4TBEAAAAvAUAAAAdQmkrUqv+BiOh/AAA=");
        assert !directory.exists();
        assert box.receive("DCIM/100MSDCF\\DSC01234.JPG", -1, null, new ByteArrayInputStream(jpeg));
        TransferInbox.Entry first = box.get(hash(jpeg));
        assert first.source.equals("camera") && first.name.equals("DSC01234.JPG") && first.type.equals("image/jpeg");
        assert Arrays.equals(Files.readAllBytes(first.file.toPath()), jpeg);
        assert first.file.setLastModified(2000);
        assert peer(box, "DSC01234.JPG", next);
        assert peer(box, "../../照片\r\n<script>\u202e.png", png);
        assert peer(box, String.join("", java.util.Collections.nCopies(255, "🎞")) + ".html", webp);
        assert box.get(hash(png)).name.equals("照片script.png");
        assert box.get(hash(png)).type.equals("image/png");
        assert box.get(hash(webp)).type.equals("image/webp");
        assert box.get(hash(webp)).name.endsWith(".webp");
        assert box.get(hash(next)).source.equals("peer");
        assert box.get(hash(next)).name.equals(first.name);
        File stale = new File(directory, "recv-aborted.part");
        assert stale.createNewFile();
        List<TransferInbox.Entry> saved = new TransferInbox(directory).list();
        assert !stale.exists() && saved.size() == 4 && saved.get(0).id.equals(first.id);

        ByteArrayInputStream frame = new ByteArrayInputStream(Arrays.copyOf(jpeg, jpeg.length + 1));
        assert !box.receive("another.jpeg", jpeg.length, first.id, frame);
        assert frame.available() == 1;
        assert !box.receive("again.jpg", -1, null, new ByteArrayInputStream(next));
        byte[] bad = jpeg.clone();
        bad[40] ^= 1;
        rejected(() -> box.receive("wrong.jpg", bad.length, first.id, new ByteArrayInputStream(bad)));
        rejected(() -> box.receive("too-big.jpg", 64L * 1024 * 1024 + 1, first.id, frame));
        rejected(() -> box.receive("short.jpg", jpeg.length + 3, first.id, new ByteArrayInputStream(jpeg)));
        rejected(() -> box.receive("a.jpg", -1, null, new ByteArrayInputStream(png)));
        rejected(() -> box.receive("b.jpg", -1, null, new ByteArrayInputStream(webp)));
        rejected(() -> box.receive("c.jpg", -1, null, new ByteArrayInputStream(Arrays.copyOf(jpeg, jpeg.length - 1))));
        rejected(() -> peer(box, "d.png", Arrays.copyOf(png, png.length - 1)));
        rejected(() -> peer(box, "e.webp", Arrays.copyOf(webp, webp.length - 1)));
        rejected(() -> peer(box, "f.png", "<svg></svg>".getBytes()));
        rejected(() -> box.remove("../" + first.id));
        rejected(() -> box.get(""));
        assert directory.list().length == 4;
        for (TransferInbox.Entry item : saved) box.remove(item.id);
        box.remove(first.id);
        rejected(() -> box.get(first.id));
        assert directory.list().length == 0;
        concurrent(directory, jpeg);

        // Check byte and count ceilings without allocating a gigabyte of samples.
        assert peer(box, "a.jpg", jpeg);
        try (RandomAccessFile sparse = new RandomAccessFile(box.get(first.id).file, "rw")) {
            sparse.setLength(1024L * 1024 * 1024);
            rejected(() -> peer(box, "b.jpg", next));
        }
        box.remove(first.id);
        for (int i = 0; i < 200; ++i) {
            assert new File(directory, String.format("%064x.peer.YS5qcGc.jpg", i)).createNewFile();
        }
        rejected(() -> peer(box, "b.jpg", next));
        for (File file : directory.listFiles()) assert file.delete();
        assert directory.delete() && root.delete();
        System.out.println("Transfer inbox persistence, format, deduplication, concurrency and quota checks passed");
    }
}

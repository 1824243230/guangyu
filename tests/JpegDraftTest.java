package com.guangyu.gallery;

import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.IOException;
import java.nio.file.Files;
import java.util.Arrays;
import java.util.Random;
import javax.imageio.ImageIO;

public final class JpegDraftTest {
    private interface Attempt { void run() throws IOException; }

    private static void rejected(Attempt call) {
        try {
            call.run();
            throw new AssertionError("Unexpected image acceptance");
        } catch (IOException expected) { }
    }

    private static void invalid(File dir, byte[] data) {
        rejected(() -> {
            try (JpegDraft draft = new JpegDraft(dir, data.length)) {
                draft.write(data);
                draft.check();
            }
        });
    }

    public static void main(String[] args) throws Exception {
        File dir = Files.createTempDirectory("guangyu-editor-").toFile();
        try {
            BufferedImage image = new BufferedImage(960, 640, BufferedImage.TYPE_INT_RGB);
            Random colors = new Random(23);
            for (int y = 0; y < image.getHeight(); y++) {
                for (int x = 0; x < image.getWidth(); x++) image.setRGB(x, y, colors.nextInt());
            }
            ByteArrayOutputStream encoded = new ByteArrayOutputStream();
            ImageIO.write(image, "jpeg", encoded);
            byte[] bytes = encoded.toByteArray();
            int part = 192 * 1024;
            assert bytes.length > part;
            try (JpegDraft draft = new JpegDraft(dir, bytes.length)) {
                assert dir.list().length == 0;
                rejected(() -> draft.write(new byte[0]));
                // SOI and EOI markers can both straddle JavaScript chunks.
                draft.write(new byte[]{bytes[0]});
                for (int i = 1; i < bytes.length - 1; i += part) {
                    draft.write(Arrays.copyOfRange(bytes, i, Math.min(i + part, bytes.length - 1)));
                }
                rejected(draft::check);
                rejected(() -> draft.copyTo(new ByteArrayOutputStream()));
                rejected(() -> draft.write(new byte[2]));
                draft.write(new byte[]{bytes[bytes.length - 1]});
                assert draft.check().valid();
                rejected(() -> draft.write(new byte[1]));
                ByteArrayOutputStream saved = new ByteArrayOutputStream();
                draft.copyTo(saved);
                assert Arrays.equals(bytes, saved.toByteArray());
            }
            rejected(() -> new JpegDraft(dir, 0));
            rejected(() -> new JpegDraft(dir, JpegDraft.LIMIT + 1));
            invalid(dir, Arrays.copyOf(bytes, bytes.length - 1));
            invalid(dir, Arrays.copyOf(bytes, bytes.length + 1));
            bytes[0] = 0;
            invalid(dir, bytes);
            // Abandon a partial write, as when the document callback is interrupted.
            try (JpegDraft draft = new JpegDraft(dir, JpegDraft.LIMIT)) {
                draft.write(Arrays.copyOf(bytes, part));
            }
            assert dir.list().length == 0;
        } finally {
            Files.delete(dir.toPath());
        }
        System.out.println("Editor JPEG chunk round trip, size, boundaries and cancellation cleanup passed");
    }
}

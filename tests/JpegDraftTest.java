package com.guangyu.gallery;

import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.Arrays;
import java.util.Random;
import java.util.zip.CRC32;
import java.util.zip.CheckedOutputStream;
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

    private static void largeJpeg(File dir, byte[] bytes) throws IOException {
        // Pad a real JPEG with legal APP15 blocks, without allocating a second large bitmap.
        byte[] block = new byte[65536];
        block[0] = block[2] = (byte) 0xff;
        block[1] = (byte) 0xef;
        block[3] = (byte) 0xfe;
        CRC32 source = new CRC32(), result = new CRC32();
        try (JpegDraft draft = new JpegDraft(dir, bytes.length + 512L * block.length)) {
            draft.write(Arrays.copyOf(bytes, 2));
            source.update(bytes, 0, 2);
            for (int i = 0; i < 512; i++) {
                draft.write(block);
                source.update(block);
            }
            draft.write(Arrays.copyOfRange(bytes, 2, bytes.length));
            source.update(bytes, 2, bytes.length - 2);
            assert draft.check().valid();
            draft.copyTo(new CheckedOutputStream(new OutputStream() {
                @Override public void write(int b) {}
                @Override public void write(byte[] b, int off, int len) {}
            }, result));
            assert source.getValue() == result.getValue();
        }
    }

    private static void raw(File dir, String ext, String header, String mime) throws IOException {
        byte[] bytes = Arrays.copyOf(header.getBytes(StandardCharsets.ISO_8859_1), 1024);
        String name = "DSC.测试." + ext;
        try (PhotoDraft draft = new PhotoDraft(dir, bytes.length)) {
            draft.write(Arrays.copyOfRange(bytes, 0, 8));
            rejected(() -> draft.rawMime(name));
            draft.write(Arrays.copyOfRange(bytes, 8, bytes.length));
            assert draft.check().valid();
            assert mime.equals(draft.rawMime(name));
            assert draft.rawMime("DSC.jpg") == null;
            ByteArrayOutputStream saved = new ByteArrayOutputStream();
            draft.copyTo(saved);
            assert Arrays.equals(bytes, saved.toByteArray());
        }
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
                rejected(() -> draft.rawMime("renamed.ARW"));
                rejected(() -> draft.rawMime("renamed.CR3"));
                assert draft.rawMime("portrait.JPG") == null;
                rejected(() -> draft.write(new byte[1]));
                ByteArrayOutputStream saved = new ByteArrayOutputStream();
                draft.copyTo(saved);
                assert Arrays.equals(bytes, saved.toByteArray());
            }
            rejected(() -> new JpegDraft(dir, 0));
            largeJpeg(dir, bytes);
            rejected(() -> new JpegDraft(dir, PhotoDraft.MAX_SAFE_INTEGER + 1));
            rejected(() -> new JpegDraft(dir, dir.getTotalSpace() + 1));
            raw(dir, "ArW", "II*\0", "image/x-sony-arw");
            raw(dir, "nEf", "MM\0*", "image/x-nikon-nef");
            raw(dir, "DNG", "II*\0", "image/x-adobe-dng");
            raw(dir, "CR2", "II*\0\20\0\0\0CR\2\0", "image/x-canon-cr2");
            raw(dir, "CR3", "\0\0\0\30ftypcrx ", "image/x-canon-cr3");
            raw(dir, "raf", "FUJIFILMCCD-RAW ", "image/x-fuji-raf");
            raw(dir, "rw2", "IIU\0", "image/x-panasonic-rw2");
            raw(dir, "ORF", "IIRO", "image/x-olympus-orf");
            raw(dir, "PEF", "MM\0*", "image/x-pentax-pef");
            raw(dir, "srw", "II*\0", "image/x-samsung-srw");
            raw(dir, "NRW", "MM\0*", "image/x-nikon-nrw");
            raw(dir, "Sr2", "II*\0", "image/x-sony-sr2");
            invalid(dir, Arrays.copyOf(bytes, bytes.length - 1));
            invalid(dir, Arrays.copyOf(bytes, bytes.length + 1));
            bytes[0] = 0;
            invalid(dir, bytes);
            // Abandon a partial write, as when the document callback is interrupted.
            try (JpegDraft draft = new JpegDraft(dir, 64L * 1024 * 1024)) {
                draft.write(Arrays.copyOf(bytes, part));
            }
            assert dir.list().length == 0;
        } finally {
            Files.delete(dir.toPath());
        }
        System.out.println("Editor JPEG over 32 MiB, RAW container checks, chunk integrity and cancellation cleanup passed");
    }
}

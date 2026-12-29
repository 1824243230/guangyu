package com.guangyu.gallery;

import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.ArrayDeque;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Queue;
import javax.imageio.ImageIO;

public class NikonPhotoTest {
    private static final int OLD = 7, RAW = 9, NEW = 0x80000012;

    private static byte[] photo() throws IOException {
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        ImageIO.write(new BufferedImage(4, 4, BufferedImage.TYPE_INT_RGB), "jpg", bytes);
        byte[] small = bytes.toByteArray();
        // Add APP15 segments to cross a 1 MiB boundary without allocating a large bitmap.
        bytes.reset();
        bytes.write(small, 0, 2);
        for (int i = 0; i < 16; i++) {
            bytes.write(new byte[]{-1, -17, -1, -1});
            bytes.write(new byte[65533]);
        }
        bytes.write(small, 2, small.length - 2);
        return bytes.toByteArray();
    }

    private static byte[] info(String name, int format, int size) {
        ByteBuffer b = ByteBuffer.allocate(55 + name.length() * 2).order(ByteOrder.LITTLE_ENDIAN);
        b.putShort(4, (short) format);
        b.putInt(8, size);
        b.position(52);
        b.put((byte) (name.length() + 1)).put(name.getBytes(StandardCharsets.UTF_16LE));
        return b.array();
    }

    private static byte[] events(boolean ex, int... ids) {
        ByteBuffer data = ByteBuffer.allocate(256).order(ByteOrder.LITTLE_ENDIAN);
        data.putShort((short) ids.length);
        if (ex) data.putShort((short) 0);
        for (int id : ids) {
            data.putShort((short) (id == 0 ? 0x400d : 0x4002));
            if (ex) data.putShort((short) (id == 0 ? 0 : 1));
            if (id != 0 || !ex) data.putInt(id);
        }
        return Arrays.copyOf(data.array(), data.position());
    }

    private static class Camera implements NikonPhoto.Wire {
        final Queue<byte[]> reports = new ArrayDeque<>();
        final byte[] image;
        byte[] metadata;
        int offset;
        boolean shortChunk;

        Camera(byte[] image) {
            this.image = image;
            metadata = info("_DSC0123.JPG", 0x3801, image.length);
        }

        @Override public PtpLink.Result command(int opcode, boolean dataIn, int... params) {
            assert dataIn;
            byte[] response;
            int[] out = new int[0];
            switch (opcode) {
                case 0x941c: case 0x90c7:
                    assert Arrays.equals(params, opcode == 0x941c ? new int[]{0} : new int[0]);
                    response = reports.remove();
                    break;
                case 0x1008:
                    assert params.length == 1 && (params[0] == NEW || params[0] == RAW);
                    response = params[0] == RAW ? info("_DSC0123.NEF", 0x3000, 33000000) : metadata;
                    break;
                case 0x101b:
                    assert params.length == 3 && params[0] == NEW && params[1] == offset;
                    assert params[2] > 0 && params[2] <= 1024 * 1024;
                    int end = offset + params[2] - (shortChunk ? 1 : 0);
                    assert end <= image.length;
                    response = Arrays.copyOfRange(image, offset, end);
                    out = new int[]{response.length};
                    offset = end;
                    break;
                case 0x1009:
                    assert params.length == 1 && params[0] == NEW;
                    response = image;
                    offset = image.length;
                    break;
                default: throw new AssertionError("Unexpected PTP opcode " + opcode);
            }
            return new PtpLink.Result(0x2001, response, out);
        }
    }

    private interface Action { void run() throws IOException; }

    private static void rejected(Action task) {
        try {
            task.run();
            throw new AssertionError("Unexpected permission or incomplete photo accepted");
        } catch (IOException expected) {
            assert expected.getMessage().matches(".*[一-鿿].*");
        }
    }

    private static void check(byte[] original, TransferInbox inbox, boolean ex) throws IOException {
        Camera camera = new Camera(original);
        NikonPhoto photo = new NikonPhoto(camera, new HashSet<>(Arrays.asList(
                ex ? 0x941c : 0x90c7, 0x1008, ex ? 0x101b : 0x1009)), inbox);
        assert photo.supported();
        rejected(photo::download);
        camera.reports.add(events(ex, OLD));
        photo.prepare();
        camera.reports.add(events(ex));
        camera.reports.add(events(ex, OLD, RAW, NEW, 0));
        String id = photo.download();
        assert id.matches("[0-9a-f]{64}");
        assert camera.offset == original.length;
        assert inbox.list().size() == 1;
        TransferInbox.Entry saved = inbox.get(id);
        assert saved.name.equals("_DSC0123.JPG") && saved.source.equals("camera");
        assert Arrays.equals(original, Files.readAllBytes(saved.file.toPath()));
        assert ImageIO.read(saved.file).getWidth() == 4;
        rejected(photo::download);
        inbox.remove(id);

        camera.reports.add(events(ex));
        photo.prepare();
        camera.reports.add(events(ex, RAW, 0));
        rejected(photo::download);
        camera.reports.add(new byte[]{1, 0, 0, 0, 2, 64, 1});
        rejected(photo::prepare);
        for (byte[] bad : new byte[][]{new byte[51], info("../fake.JPG", 0x3801, original.length),
                info("huge.JPG", 0x3801, (ex ? 64 : 8) * 1024 * 1024 + 1)}) {
            camera.reports.add(events(ex));
            photo.prepare();
            camera.metadata = bad;
            camera.reports.add(events(ex, NEW));
            rejected(photo::download);
        }
        camera.offset = 0;
        camera.shortChunk = true;
        camera.metadata = info("broken.JPG", 0x3801, original.length + 1);
        camera.reports.add(events(ex));
        photo.prepare();
        camera.reports.add(events(ex, NEW));
        rejected(photo::download);
        assert inbox.list().isEmpty() && camera.reports.isEmpty();
    }

    public static void main(String[] args) throws IOException {
        File directory = Files.createTempDirectory("guangyu-nikon").toFile();
        TransferInbox inbox = new TransferInbox(directory);
        byte[] jpeg = photo();
        NikonPhoto missingEvents = new NikonPhoto(new Camera(jpeg),
                new HashSet<>(Arrays.asList(0x1008, 0x101b)), inbox);
        assert !missingEvents.supported();
        rejected(missingEvents::prepare);
        check(jpeg, inbox, true);
        check(jpeg, inbox, false);
        assert directory.delete();
        System.out.println("Nikon capture-only event, RAW+JPEG, chunked reads and inbox integrity passed");
    }
}

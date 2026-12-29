package com.guangyu.gallery;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.math.BigInteger;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.security.DigestInputStream;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.Locale;
import java.util.Set;

/** A single opt-in capture on the existing, serialized PTP command channel. */
final class NikonPhoto {
    interface Wire {
        PtpLink.Result command(int opcode, boolean dataIn, int... params) throws IOException;
    }

    private static final int EVENT_EX = 0x941c, EVENT = 0x90c7, INFO = 0x1008;
    private static final int PARTIAL = 0x101b, OBJECT = 0x1009, MIB = 1024 * 1024;
    private static final long WAIT_NS = 8_000_000_000L;
    private final Wire wire;
    private final Set<Integer> ops;
    private final TransferInbox inbox;
    private final Set<Integer> seen = new HashSet<>();
    private boolean armed;

    NikonPhoto(Wire wire, Set<Integer> ops, TransferInbox inbox) {
        this.wire = wire;
        this.ops = ops;
        this.inbox = inbox;
    }

    boolean supported() {
        return (ops.contains(EVENT_EX) || ops.contains(EVENT)) && ops.contains(INFO)
                && (ops.contains(PARTIAL) || ops.contains(OBJECT));
    }

    void prepare() throws IOException {
        armed = false;
        if (!supported()) throw new IOException("相机未提供新照片事件或原图读取功能");
        seen.clear();
        // GetEventEx(0) and the legacy GetEvent return and clear the current queue.
        seen.addAll(events().handles);
        armed = true;
    }

    String download() throws IOException {
        if (!armed) throw new IOException("请先选择拍摄并传图");
        armed = false;
        long start = System.nanoTime();
        int candidates = 0;
        while (System.nanoTime() - start < WAIT_NS) {
            Batch batch = events();
            for (int id : batch.handles) {
                if (!seen.add(id)) continue;
                // A single release may include RAW and JPEG on two cards. Avoid boundless reads
                // when a device reports unrelated events, including a delayed response.
                if (++candidates > 4 || System.nanoTime() - start >= WAIT_NS) {
                    throw new IOException("未能确认本次拍摄的照片，请检查相机");
                }
                String digest = fetch(id);
                if (digest != null) return digest;
            }
            if (batch.complete) break;
            pause();
        }
        throw new IOException("未收到本次拍摄的 JPEG，请检查存储卡与照片格式");
    }

    private static void pause() throws IOException {
        try { Thread.sleep(120); }
        catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new IOException("传图已停止", e);
        }
    }

    private byte[] read(int opcode, int... args) throws IOException {
        for (int retry = 0; retry < 5; retry++) {
            if (Thread.currentThread().isInterrupted()) throw new IOException("传图已停止");
            PtpLink.Result result = wire.command(opcode, true, args);
            if (result.code == 0x2019) {
                pause();
                continue;
            }
            if (result.code != 0x2001 || result.data == null) throw new IOException("相机无法返回照片数据");
            if (opcode == PARTIAL && result.params.length > 0 && result.params[0] != result.data.length) {
                throw new IOException("照片分段长度不符");
            }
            return result.data;
        }
        throw new IOException("相机忙碌，请稍后重试");
    }

    private static class Batch {
        final Set<Integer> handles = new LinkedHashSet<>();
        boolean complete;
    }

    // Nikon EC / EC_EX layouts (libgphoto2 ptp-pack.c). Only ObjectAdded exposes a new handle.
    private Batch events() throws IOException {
        boolean ex = ops.contains(EVENT_EX);
        ByteBuffer data = ByteBuffer.wrap(ex ? read(EVENT_EX, 0) : read(EVENT)).order(ByteOrder.LITTLE_ENDIAN);
        if (data.remaining() < 2) throw malformed();
        int count = data.getShort() & 0xffff;
        if (count > 1024) throw malformed();
        if (ex && data.remaining() >= 2) data.getShort();
        Batch batch = new Batch();
        for (int i = 0; i < count; i++) {
            if (data.remaining() < (ex ? 4 : 6)) throw malformed();
            int code = data.getShort() & 0xffff;
            int params = ex ? data.getShort() & 0xffff : 1;
            if (params > 5 || data.remaining() < params * 4) throw malformed();
            if (code == 0x4002 && params > 0) {
                int id = data.getInt(data.position());
                if (id != 0 && id != -1) batch.handles.add(id);
            }
            if (code == 0x400d) batch.complete = true;
            data.position(data.position() + params * 4);
        }
        if (data.hasRemaining()) throw malformed();
        return batch;
    }

    private static IOException malformed() {
        return new IOException("相机返回的照片信息不完整");
    }

    private String fetch(int id) throws IOException {
        byte[] info = read(INFO, id);
        // Standard PTP ObjectInfo fields: format at byte 4, compressed size at 8 and the
        // length-prefixed UTF-16LE filename (including its terminator) at 52.
        if (info.length < 53) throw malformed();
        ByteBuffer fields = ByteBuffer.wrap(info).order(ByteOrder.LITTLE_ENDIAN);
        int format = fields.getShort(4) & 0xffff;
        if (format != 0x3801 && format != 0x3808) return null;
        int size = fields.getInt(8);
        int chars = info[52] & 0xff;
        if (chars < 2 || 53 + chars * 2 > info.length || fields.getShort(53 + (chars - 1) * 2) != 0) {
            throw malformed();
        }
        String name = new String(info, 53, (chars - 1) * 2, StandardCharsets.UTF_16LE);
        if (!name.matches("(?i)[a-z0-9_-][a-z0-9_ .-]{0,100}\\.jpe?g")) throw malformed();
        boolean partial = ops.contains(PARTIAL);
        if (size < 16 || size > (partial ? 64 : 8) * MIB) {
            throw new IOException("照片大小异常或超出相机传图限制");
        }
        MessageDigest digest;
        try { digest = MessageDigest.getInstance("SHA-256"); }
        catch (NoSuchAlgorithmException e) { throw new IOException("无法校验照片", e); }
        try (DigestInputStream input = new DigestInputStream(new PhotoStream(id, size, partial), digest)) {
            inbox.receive(name, -1, null, input);
        }
        return String.format(Locale.ROOT, "%064x", new BigInteger(1, digest.digest()));
    }

    private final class PhotoStream extends InputStream {
        private final int id, size;
        private final boolean partial;
        private final long start = System.nanoTime();
        private ByteArrayInputStream chunk;
        private int offset;

        PhotoStream(int id, int size, boolean partial) {
            this.id = id;
            this.size = size;
            this.partial = partial;
        }

        private boolean availableChunk() throws IOException {
            if (chunk != null && chunk.available() > 0) return true;
            if (offset == size) return false;
            if (System.nanoTime() - start >= 90_000_000_000L) throw new IOException("照片下载超时");
            int length = partial ? Math.min(MIB, size - offset) : size;
            byte[] data = partial ? NikonPhoto.this.read(PARTIAL, id, offset, length)
                    : NikonPhoto.this.read(OBJECT, id);
            if (data.length != length) throw new IOException("相机传回的照片长度不符");
            chunk = new ByteArrayInputStream(data);
            offset += length;
            return true;
        }

        @Override public int read() throws IOException {
            return availableChunk() ? chunk.read() : -1;
        }

        @Override public int read(byte[] b, int off, int len) throws IOException {
            if (len == 0) return 0;
            return availableChunk() ? chunk.read(b, off, len) : -1;
        }
    }
}

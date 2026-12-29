package com.guangyu.gallery;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.RandomAccessFile;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.StandardCopyOption;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.Base64;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** App-private queue shared by the FTP and device receivers until library import commits. */
final class TransferInbox {
    private static final long MIB = 1024L * 1024;
    private static final long MAX_PHOTO = 64 * MIB;
    private static final long MAX_TOTAL = 1024 * MIB;
    private static final long KEEP_FREE = 128 * MIB;
    private static final int MAX_COUNT = 200;
    private static final Pattern HASH = Pattern.compile("[0-9a-f]{64}");
    private static final Pattern SAVED = Pattern.compile(
            "([0-9a-f]{64})\\.(peer|camera)\\.([A-Za-z0-9_-]+)\\.(jpg|png|webp)");

    // An Activity may be recreated while a previous worker is still unwinding. Only
    // hold this process-wide lock for directory operations, never for network reads.
    private static final Map<File, Long> WRITING = new HashMap<>();
    // Serialize final duplicate checks and publication without blocking list/remove on hashing.
    private static final Object PUBLISH = new Object();
    private final File directory;

    TransferInbox(File directory) {
        this.directory = directory.toPath().toAbsolutePath().normalize().toFile();
    }

    static final class Entry {
        final String id, name, type, source;
        final File file;
        final long received;

        private Entry(File file, Matcher match) {
            this.file = file;
            received = file.lastModified();
            id = match.group(1);
            source = match.group(2);
            name = new String(Base64.getUrlDecoder().decode(match.group(3)), StandardCharsets.UTF_8);
            String suffix = match.group(4);
            type = "image/" + (suffix.equals("jpg") ? "jpeg" : suffix);
        }
    }

    // A single rename publishes the bytes and metadata together. The supplied
    // display name is never interpreted as a path, even on a later app launch.
    boolean receive(String name, long length, String sha256, InputStream stream) throws IOException {
        boolean camera = length == -1 && sha256 == null;
        if (length > MAX_PHOTO) throw new IOException("单张照片不能超过 64 MiB");
        if (!camera && (length <= 0 || sha256 == null || !HASH.matcher(sha256).matches())) {
            throw new IOException("照片大小或校验码无效");
        }
        MessageDigest digest;
        try {
            digest = MessageDigest.getInstance("SHA-256");
        } catch (NoSuchAlgorithmException e) {
            throw new IOException("无法校验照片", e);
        }
        File part;
        long limit;
        boolean duplicate = !camera && intact(sha256, length, digest);
        synchronized (WRITING) {
            part = reserve(length, sha256, duplicate);
            limit = part == null ? length : WRITING.get(part);
        }
        try {
            // Even a known duplicate must drain exactly one peer frame before the
            // sender waits for our acknowledgement. Camera transfers end at EOF.
            try (FileOutputStream output = part == null ? null : new FileOutputStream(part)) {
                long size = 0;
                byte[] bytes = new byte[64 * 1024];
                while (camera || size < length) {
                    int want = camera ? bytes.length : (int) Math.min(bytes.length, length - size);
                    int n = stream.read(bytes, 0, want);
                    if (n == -1 && camera) break;
                    if (n <= 0) throw new IOException("照片传输中断，请重新发送");
                    size += n;
                    if (size > MAX_PHOTO) throw new IOException("单张照片不能超过 64 MiB");
                    if (size > limit) throw new IOException("暂存空间不足，请先导入已接收的照片");
                    digest.update(bytes, 0, n);
                    if (output != null) output.write(bytes, 0, n);
                }
                if (output != null) output.getFD().sync();
            }
            String id = hex(digest.digest());
            if (!camera && !id.equals(sha256)) throw new IOException("照片校验失败，请重新发送");
            if (part == null) return false;
            String ext = extension(part, camera);
            String encoded = Base64.getUrlEncoder().withoutPadding().encodeToString(
                    displayName(name, ext).getBytes(StandardCharsets.UTF_8));
            File photo = new File(directory, id + (camera ? ".camera." : ".peer.") + encoded + "." + ext);
            synchronized (PUBLISH) {
                // Another receiver may have finished the same photo during the transfer.
                boolean saved = intact(id, part.length(), digest);
                synchronized (WRITING) {
                    Entry current = find(id);
                    if (current != null) {
                        if (saved) return false;
                        // Keep the original metadata. Never delete the only copy before replacing it.
                        Files.move(part.toPath(), current.file.toPath(), StandardCopyOption.ATOMIC_MOVE,
                                StandardCopyOption.REPLACE_EXISTING);
                    } else if (!part.renameTo(photo)) {
                        throw new IOException("无法保存照片，请检查设备空间");
                    }
                    return true;
                }
            }
        } finally {
            if (part != null) {
                synchronized (WRITING) {
                    WRITING.remove(part);
                    part.delete();
                }
            }
        }
    }

    // The filename records the digest at receipt, not necessarily the bytes still on disk.
    private boolean intact(String id, long length, MessageDigest digest) throws IOException {
        InputStream source;
        synchronized (WRITING) {
            Entry item = find(id);
            if (item == null || item.file.length() != length) return false;
            source = Files.newInputStream(item.file.toPath());
        }
        try (InputStream input = source) {
            byte[] buffer = new byte[64 * 1024];
            int n;
            while ((n = input.read(buffer)) != -1) digest.update(buffer, 0, n);
            return id.equals(hex(digest.digest()));
        }
    }

    private File reserve(long length, String expected, boolean duplicate) throws IOException {
        long remaining = MAX_TOTAL;
        int count = 0;
        for (File file : files()) {
            Long reserved = WRITING.get(file);
            if (reserved != null) {
                remaining -= reserved;
            } else if (SAVED.matcher(file.getName()).matches()
                    && Files.isRegularFile(file.toPath(), LinkOption.NOFOLLOW_LINKS)) {
                if (expected != null && file.getName().startsWith(expected + ".")) {
                    if (duplicate) return null;
                    // The replacement reuses this slot. Usable space still accounts for both files.
                    continue;
                }
                remaining -= file.length();
            } else continue;
            count++;
        }
        long available = directory.getUsableSpace() - KEEP_FREE;
        for (Map.Entry<File, Long> item : WRITING.entrySet()) {
            available -= Math.max(0, item.getValue() - item.getKey().length());
        }
        long required = length < 0 ? 1 : length;
        if (available < required) throw new IOException("请释放设备空间，接收后需保留 128 MiB 可用空间");
        if (count >= MAX_COUNT || remaining < required) {
            throw new IOException("接收箱已满，请先导入照片或清理暂存");
        }
        File part = File.createTempFile("recv-", ".part", directory);
        WRITING.put(part, length < 0 ? Math.min(MAX_PHOTO, Math.min(remaining, available)) : length);
        return part;
    }

    private File[] files() throws IOException {
        if (!directory.isDirectory() && !directory.mkdirs()) throw new IOException("无法创建照片接收箱");
        File[] result = directory.listFiles();
        if (result == null) throw new IOException("无法打开照片接收箱");
        for (File file : result) {
            String name = file.getName();
            if (name.startsWith("recv-") && name.endsWith(".part") && !WRITING.containsKey(file)) {
                file.delete();
            }
        }
        return result;
    }

    private static Entry entry(File file) throws IOException {
        Matcher match = SAVED.matcher(file.getName());
        if (!match.matches() || !Files.isRegularFile(file.toPath(), LinkOption.NOFOLLOW_LINKS)) return null;
        try {
            return new Entry(file, match);
        } catch (IllegalArgumentException e) {
            throw new IOException("无法读取接收的照片名称", e);
        }
    }

    List<Entry> list() throws IOException {
        List<Entry> entries = new ArrayList<>();
        synchronized (WRITING) {
            for (File file : files()) {
                Entry item = entry(file);
                if (item != null) entries.add(item);
            }
        }
        entries.sort(Comparator.comparingLong((Entry item) -> item.received).thenComparing(item -> item.id));
        return entries;
    }

    private Entry find(String id) throws IOException {
        if (id == null || !HASH.matcher(id).matches()) throw new IOException("无效的照片编号");
        for (File file : files()) {
            if (file.getName().startsWith(id + ".")) {
                Entry item = entry(file);
                if (item != null) return item;
            }
        }
        return null;
    }

    Entry get(String id) throws IOException {
        synchronized (WRITING) {
            Entry item = find(id);
            if (item == null) throw new IOException("照片已移出接收箱");
            return item;
        }
    }

    void remove(String id) throws IOException {
        synchronized (WRITING) {
            Entry item = find(id);
            if (item != null && !item.file.delete()) throw new IOException("无法移除暂存照片");
        }
    }

    private static String hex(byte[] hash) {
        String digits = "0123456789abcdef";
        StringBuilder result = new StringBuilder(64);
        for (byte b : hash) result.append(digits.charAt((b & 255) >>> 4)).append(digits.charAt(b & 15));
        return result.toString();
    }

    private static String displayName(String name, String ext) {
        String base = name == null ? "" : name.replace('\\', '/');
        base = base.substring(base.lastIndexOf('/') + 1)
                .replaceAll("[\\p{C}\\p{Zl}\\p{Zp}<>:\"|?*]", "").trim();
        int dot = base.lastIndexOf('.');
        String suffix = dot < 0 ? "" : base.substring(dot + 1);
        if (dot >= 0) base = base.substring(0, dot);
        base = base.replaceFirst("^[. ]+", "");
        if (base.isEmpty()) base = "照片";
        if (!ext.equals(suffix.toLowerCase(Locale.ROOT)) &&
                !(ext.equals("jpg") && suffix.equalsIgnoreCase("jpeg"))) suffix = ext;
        // Leave room for the digest and base64 encoding within a 255-byte filesystem name.
        int end = 0, bytes = 0;
        while (end < base.length()) {
            int cp = base.codePointAt(end);
            bytes += cp < 128 ? 1 : cp < 2048 ? 2 : cp < 65536 ? 3 : 4;
            if (bytes > 115) break;
            end += Character.charCount(cp);
        }
        return base.substring(0, end) + "." + suffix;
    }

    // Check container boundaries here. The library also decodes a full image
    // before committing, so an unreadable image never appears in an album.
    private static String extension(File file, boolean camera) throws IOException {
        try (RandomAccessFile image = new RandomAccessFile(file, "r")) {
            long size = image.length();
            if (size >= 16) {
                long header = image.readLong();
                if ((header >>> 40) == 0xffd8ffL) {
                    image.seek(size - 2);
                    if (image.readUnsignedShort() == 0xffd9) return "jpg";
                    throw new IOException("JPEG 照片不完整，请重新发送");
                }
                if (!camera && size >= 57 && header == 0x89504e470d0a1a0aL &&
                        image.readLong() == 0x0000000d49484452L) {
                    image.seek(size - 12);
                    if (image.readInt() == 0 && image.readLong() == 0x49454e44ae426082L) return "png";
                }
                if (!camera && size > 20 && (header >>> 32) == 0x52494646
                        && Integer.reverseBytes((int) header) == size - 8 && image.readInt() == 0x57454250) {
                    int codec = image.readInt();
                    int chunk = Integer.reverseBytes(image.readInt());
                    if (chunk > 0 && chunk <= size - 20
                            && (codec == 0x56503820 || codec == 0x5650384c || codec == 0x56503858)) return "webp";
                }
            }
        }
        throw new IOException(camera ? "相机仅接收完整 JPEG，请检查 FTP 传输格式"
                : "仅支持完整的 JPEG、PNG 和 WebP 照片");
    }
}

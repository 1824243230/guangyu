package com.guangyu.gallery;

import java.io.Closeable;
import java.io.File;
import java.io.FileDescriptor;
import java.io.IOException;
import java.io.OutputStream;
import java.io.RandomAccessFile;
import java.nio.charset.StandardCharsets;
import java.util.Locale;

/** Stage a single image without holding the original in the Android heap. */
class PhotoDraft implements Closeable {
    // Sizes cross the JavaScript bridge as Numbers. No pixel or encoded-size policy.
    static final long MAX_SAFE_INTEGER = 9007199254740991L;
    private final RandomAccessFile data;
    private final long expected;
    private boolean complete;

    PhotoDraft(File directory, long length) throws IOException {
        if (length <= 16 || length > MAX_SAFE_INTEGER) throw new IOException();
        long available = directory.getUsableSpace();
        if (available > 0 && length > available) throw new IOException();
        expected = length;
        File file = File.createTempFile("photo-", ".part", directory);
        data = new RandomAccessFile(file, "rw");
        // Android keeps the descriptor usable after unlink. Even process death
        // during a write cannot leave a private photo in cache.
        if (!file.delete()) {
            data.close();
            throw new IOException();
        }
    }

    void write(byte[] bytes) throws IOException {
        if (complete || bytes.length == 0 || bytes.length > expected - data.getFilePointer()) {
            throw new IOException();
        }
        data.write(bytes);
    }

    void validate(RandomAccessFile data) throws IOException {
        // Source photos are inspected by the platform decoder after the byte count is checked.
    }

    FileDescriptor check() throws IOException {
        if (data.length() != expected) throw new IOException();
        data.seek(0);
        validate(data);
        data.seek(0);
        complete = true;
        return data.getFD();
    }

    // RAWs were decoded during import. Android BitmapFactory may reject them or
    // report an embedded preview as JPEG. Check the container before offering a
    // byte-for-byte document export, without decoding or trusting a JS MIME type.
    String rawMime(String name) throws IOException {
        if (!complete) throw new IOException();
        int dot = name.lastIndexOf('.');
        if (dot < 0 || name.length() - dot != 4) return null;
        String ext = name.substring(dot + 1).toLowerCase(Locale.ROOT);
        byte[] bytes = new byte[16];
        data.seek(0);
        data.readFully(bytes);
        data.seek(0);
        String header = new String(bytes, StandardCharsets.ISO_8859_1);
        boolean tiff = header.startsWith("II*\0") || header.startsWith("MM\0*");
        switch (ext) {
            case "arw": if (tiff) return "image/x-sony-arw"; break;
            case "sr2": if (tiff) return "image/x-sony-sr2"; break;
            case "nef": if (tiff) return "image/x-nikon-nef"; break;
            case "nrw": if (tiff) return "image/x-nikon-nrw"; break;
            case "dng": if (tiff) return "image/x-adobe-dng"; break;
            case "pef": if (tiff) return "image/x-pentax-pef"; break;
            case "srw": if (tiff) return "image/x-samsung-srw"; break;
            case "cr2":
                if (tiff && header.startsWith("CR\2\0", 8)) return "image/x-canon-cr2";
                break;
            case "cr3":
                if (header.startsWith("ftypcrx ", 4)) return "image/x-canon-cr3";
                break;
            case "raf":
                if (header.equals("FUJIFILMCCD-RAW ")) return "image/x-fuji-raf";
                break;
            case "rw2": if (tiff || header.startsWith("IIU\0")) return "image/x-panasonic-rw2"; break;
            case "orf":
                if (tiff || header.startsWith("IIRO") || header.startsWith("IIRS")
                        || header.startsWith("MMOR") || header.startsWith("MMSR"))
                    return "image/x-olympus-orf";
                break;
            default: return null;
        }
        throw new IOException("RAW header does not match the original filename");
    }

    void copyTo(OutputStream target) throws IOException {
        if (!complete) throw new IOException();
        data.seek(0);
        byte[] buffer = new byte[65536];
        for (long remaining = expected; remaining > 0;) {
            int count = (int) Math.min(remaining, buffer.length);
            data.readFully(buffer, 0, count);
            target.write(buffer, 0, count);
            remaining -= count;
        }
    }

    @Override public void close() throws IOException {
        data.close();
    }
}

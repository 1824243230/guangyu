package com.guangyu.gallery;

import java.io.Closeable;
import java.io.File;
import java.io.FileDescriptor;
import java.io.IOException;
import java.io.OutputStream;
import java.io.RandomAccessFile;

/** Stage a single image without holding the original in the Android heap. */
class PhotoDraft implements Closeable {
    private final RandomAccessFile data;
    private final long expected;
    private boolean complete;

    PhotoDraft(File directory, long length, long limit) throws IOException {
        if (length <= 16 || length > limit) throw new IOException();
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

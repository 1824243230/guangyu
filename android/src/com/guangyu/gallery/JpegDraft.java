package com.guangyu.gallery;

import java.io.File;
import java.io.IOException;
import java.io.RandomAccessFile;

/** The editor emits a plain canvas JPEG. Camera originals may have other formats or trailers. */
final class JpegDraft extends PhotoDraft {
    JpegDraft(File directory, long length) throws IOException {
        super(directory, length);
    }

    @Override void validate(RandomAccessFile data) throws IOException {
        if (data.readUnsignedShort() != 0xffd8 || data.readUnsignedByte() != 0xff) throw new IOException();
        data.seek(data.length() - 2);
        if (data.readUnsignedShort() != 0xffd9) throw new IOException();
    }
}

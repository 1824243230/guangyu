package com.guangyu.gallery;

import java.nio.ByteBuffer;
import java.util.Base64;
import java.util.zip.CRC32;

/** Bound the offline canvas image before asking Android to decode or save it. */
final class CardPng {
    private static final String PREFIX = "data:image/png;base64,";
    private static final int MAX_BYTES = 8 * 1024 * 1024;
    private static final int IHDR = 0x49484452;
    private static final int IDAT = 0x49444154;
    private static final int IEND = 0x49454e44;

    static byte[] decode(String source) {
        if (source == null || !source.startsWith(PREFIX)) throw new IllegalArgumentException();
        int length = source.length() - PREFIX.length();
        if (length % 4 != 0 || length > ((MAX_BYTES + 2) / 3) * 4) throw new IllegalArgumentException();
        byte[] png = Base64.getDecoder().decode(source.substring(PREFIX.length()));
        ByteBuffer input = ByteBuffer.wrap(png);
        if (png.length < 57 || png.length > MAX_BYTES || input.getLong() != 0x89504e470d0a1a0aL
                || input.getInt(8) != 13 || input.getInt(12) != IHDR) throw new IllegalArgumentException();
        int w = input.getInt(16), h = input.getInt(20);
        if (w < 1 || w > 4096 || h < 1 || h > 4096 || w * h > 6400000) throw new IllegalArgumentException();

        // Check every chunk, including the final IEND. Some image decoders accept truncated files.
        CRC32 crc = new CRC32();
        boolean imageData = false;
        while (input.remaining() >= 12) {
            int count = input.getInt();
            int type = input.getInt();
            if (count < 0 || count > input.remaining() - 4 || type == IHDR && input.position() != 16) {
                throw new IllegalArgumentException();
            }
            crc.reset();
            crc.update(png, input.position() - 4, count + 4);
            input.position(input.position() + count);
            if ((int) crc.getValue() != input.getInt()) throw new IllegalArgumentException();
            if (type == IDAT && count > 0) imageData = true;
            if (type == IEND) {
                if (count == 0 && imageData && !input.hasRemaining()) return png;
                break;
            }
        }
        throw new IllegalArgumentException();
    }
}

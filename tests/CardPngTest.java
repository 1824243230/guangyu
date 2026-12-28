package com.guangyu.gallery;

import java.io.ByteArrayOutputStream;
import java.awt.image.BufferedImage;
import java.nio.file.Files;
import java.nio.file.Paths;
import java.util.Arrays;
import java.util.Base64;
import javax.imageio.ImageIO;

public class CardPngTest {
    private static final String PREFIX = "data:image/png;base64,";

    static String url(byte[] png) {
        return PREFIX + Base64.getEncoder().encodeToString(png);
    }

    static byte[] image(int width, int height) throws Exception {
        BufferedImage canvas = new BufferedImage(width, height, BufferedImage.TYPE_INT_ARGB);
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        ImageIO.write(canvas, "png", out);
        return out.toByteArray();
    }

    static void rejected(String source) {
        try {
            CardPng.decode(source);
            throw new AssertionError("Unexpected PNG acceptance");
        } catch (IllegalArgumentException expected) {
            // Only well-formed, bounded PNGs may reach the native picker.
        }
    }

    public static void main(String[] args) throws Exception {
        byte[] image = image(1080, 1620);
        assert Arrays.equals(image, CardPng.decode(url(image)));
        for (String path : args) {
            byte[] sample = Files.readAllBytes(Paths.get(path));
            assert Arrays.equals(sample, CardPng.decode(url(sample)));
        }
        rejected(null);
        rejected("data:image/svg+xml;base64," + Base64.getEncoder().encodeToString(image));
        rejected(PREFIX + "%bad");
        rejected(url(Arrays.copyOf(image, image.length - 1)));
        rejected(url(Arrays.copyOf(image, image.length + 1)));
        image[image.length - 15] ^= 0x01;
        rejected(url(image));
        rejected(url(image(4097, 1)));
        rejected(url(image(2700, 2400)));
        rejected(PREFIX + new String(new char[11200000]));
        System.out.println("Card PNG round trip, dimensions, size, format and integrity validation passed");
    }
}

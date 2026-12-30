package com.guangyu.gallery;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.cert.CertificateException;
import java.security.cert.X509Certificate;
import java.util.Arrays;
import java.util.Locale;
import javax.net.ssl.X509TrustManager;

/** TLS settings and certificate pinning for a controller paired with a lamp. */
final class LightTls {
    private LightTls() {}

    static String[] protocols(String[] supported) {
        return Arrays.asList(supported).contains("TLSv1.3")
                ? new String[]{"TLSv1.3", "TLSv1.2"} : new String[]{"TLSv1.2"};
    }

    static byte[] pinBytes(String pin) throws IOException {
        if (pin == null || !pin.matches("[0-9]{6}")) throw new IOException("请输入 6 位数字配对码");
        return pin.getBytes(StandardCharsets.US_ASCII);
    }

    static String fingerprint(X509Certificate certificate) throws GeneralSecurityException {
        return hex(MessageDigest.getInstance("SHA-256").digest(certificate.getEncoded()));
    }

    private static String hex(byte[] bytes) {
        String chars = "0123456789ABCDEF";
        StringBuilder text = new StringBuilder(bytes.length * 2);
        for (byte value : bytes) text.append(chars.charAt((value & 255) >>> 4)).append(chars.charAt(value & 15));
        return text.toString();
    }

    static final class PinnedServer implements X509TrustManager {
        private final String expected;
        private boolean rejected;

        PinnedServer(String text) throws IOException {
            expected = text == null ? "" : text.replaceAll("[ :\\-]", "").toUpperCase(Locale.ROOT);
            if (!expected.matches("[A-F0-9]{16}([A-F0-9]{48})?")) {
                throw new IOException("请输入补光端的 16 位或完整 64 位设备指纹");
            }
        }

        boolean rejected() { return rejected; }

        @Override public void checkServerTrusted(X509Certificate[] chain, String authType) throws CertificateException {
            try {
                if (chain == null || chain.length == 0 || !fingerprint(chain[0]).startsWith(expected)) {
                    rejected = true;
                    throw new CertificateException("设备指纹不符");
                }
                chain[0].checkValidity();
            } catch (GeneralSecurityException e) {
                throw new CertificateException(e);
            }
        }

        @Override public void checkClientTrusted(X509Certificate[] chain, String authType) throws CertificateException {
            throw new CertificateException();
        }

        @Override public X509Certificate[] getAcceptedIssuers() { return new X509Certificate[0]; }
    }
}

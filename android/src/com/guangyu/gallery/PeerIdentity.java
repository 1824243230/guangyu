package com.guangyu.gallery;

import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;

import java.net.Socket;
import java.security.KeyPairGenerator;
import java.security.KeyStore;
import java.security.Principal;
import java.security.PrivateKey;
import java.security.cert.X509Certificate;
import java.security.spec.ECGenParameterSpec;
import java.util.Date;
import javax.net.ssl.KeyManager;
import javax.net.ssl.SSLContext;
import javax.net.ssl.SSLEngine;
import javax.net.ssl.X509ExtendedKeyManager;
import javax.security.auth.x500.X500Principal;

/** Per-installation TLS identity. The signing key stays inside AndroidKeyStore. */
final class PeerIdentity extends X509ExtendedKeyManager {
    private static final String STORE = "AndroidKeyStore";
    private static final String ALIAS = "guangyu.peer.v1";
    private final PrivateKey key;
    private final X509Certificate certificate;

    private PeerIdentity(KeyStore store) throws Exception {
        key = (PrivateKey) store.getKey(ALIAS, null);
        certificate = (X509Certificate) store.getCertificate(ALIAS);
        if (key == null || certificate == null) throw new java.security.KeyStoreException();
    }

    private static synchronized PeerIdentity load() throws Exception {
        KeyStore store = KeyStore.getInstance(STORE);
        store.load(null);
        if (!store.containsAlias(ALIAS)) {
            KeyPairGenerator generator = KeyPairGenerator.getInstance(KeyProperties.KEY_ALGORITHM_EC, STORE);
            generator.initialize(new KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_SIGN)
                    .setAlgorithmParameterSpec(new ECGenParameterSpec("secp256r1"))
                    // Conscrypt may supply pre-hashed input for TLS signatures.
                    .setDigests(KeyProperties.DIGEST_NONE, KeyProperties.DIGEST_SHA256,
                            KeyProperties.DIGEST_SHA384, KeyProperties.DIGEST_SHA512)
                    .setCertificateSubject(new X500Principal("CN=Guangyu Local Transfer"))
                    .setCertificateNotBefore(new Date(0))
                    .setCertificateNotAfter(new Date(System.currentTimeMillis() + 20L * 366 * 86400000))
                    .build());
            generator.generateKeyPair();
        }
        return new PeerIdentity(store);
    }

    static SSLContext context() throws Exception {
        SSLContext tls = SSLContext.getInstance("TLS");
        tls.init(new KeyManager[]{load()}, null, null);
        return tls;
    }

    static String fingerprint() throws Exception {
        return PeerLink.fingerprint(load().certificate);
    }

    @Override public String chooseServerAlias(String type, Principal[] issuers, Socket socket) {
        return "EC".equals(type) || "EC_EC".equals(type) ? ALIAS : null;
    }

    @Override public String chooseEngineServerAlias(String type, Principal[] issuers, SSLEngine engine) {
        return chooseServerAlias(type, issuers, null);
    }

    @Override public String[] getServerAliases(String type, Principal[] issuers) {
        return chooseServerAlias(type, issuers, null) == null ? null : new String[]{ALIAS};
    }

    @Override public X509Certificate[] getCertificateChain(String alias) {
        return ALIAS.equals(alias) ? new X509Certificate[]{certificate} : null;
    }

    @Override public PrivateKey getPrivateKey(String alias) {
        return ALIAS.equals(alias) ? key : null;
    }

    @Override public String chooseClientAlias(String[] types, Principal[] issuers, Socket socket) {
        return null;
    }

    @Override public String[] getClientAliases(String type, Principal[] issuers) {
        return null;
    }
}

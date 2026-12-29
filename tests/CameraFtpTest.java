package com.guangyu.gallery;

import java.io.BufferedReader;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.Socket;
import java.net.SocketException;
import java.net.URL;
import java.net.URLConnection;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;

/** Exercise both channels over real loopback TCP, without Android or a physical camera. */
public class CameraFtpTest {
    private static final String HOST = "127.0.0.1";
    private static final byte[] PHOTO = {(byte) 0xff, (byte) 0xd8, 0, 10, 13, 42, (byte) 0xff, (byte) 0xd9};

    private static class Inbox implements CameraFtp.Sink {
        final CountDownLatch reading = new CountDownLatch(1);
        volatile String name;
        volatile int count;
        volatile String status;

        @Override
        public void receive(String name, InputStream stream) throws IOException {
            reading.countDown();
            ByteArrayOutputStream data = new ByteArrayOutputStream();
            int b;
            while ((b = stream.read()) != -1) data.write(b);
            if (!Arrays.equals(data.toByteArray(), PHOTO)) throw new IOException("JPEG 照片不完整，请重新发送");
            this.name = name;
            count++;
        }

        @Override
        public void status(String message) { status = message; }
    }

    private static class Camera implements AutoCloseable {
        final Socket control;
        final BufferedReader reader;

        Camera(CameraFtp server) throws IOException {
            control = new Socket(HOST, server.port());
            control.setSoTimeout(3000);
            reader = new BufferedReader(new InputStreamReader(control.getInputStream(), StandardCharsets.UTF_8));
            expect(220);
        }

        String expect(int code) throws IOException {
            String result = reader.readLine();
            if (result == null || !result.startsWith(code + " ")) {
                throw new AssertionError("Expected " + code + ", received " + result);
            }
            return result;
        }

        String send(String command, int code) throws IOException {
            control.getOutputStream().write((command + "\r\n").getBytes(StandardCharsets.UTF_8));
            return expect(code);
        }

        void login() throws IOException {
            send("USER camera", 331);
            send("PASS 857123", 230);
            send("TYPE I", 200);
        }

        int pasv() throws IOException {
            String result = send("PASV", 227);
            String[] parts = result.substring(result.indexOf('(') + 1, result.indexOf(')')).split(",");
            assert parts.length == 6;
            assert String.join(".", Arrays.copyOf(parts, 4)).equals(HOST);
            return checkPort(Integer.parseInt(parts[4]) * 256 + Integer.parseInt(parts[5]));
        }

        int epsv() throws IOException {
            String result = send("EPSV", 229);
            return checkPort(Integer.parseInt(result.substring(result.indexOf("|||") + 3, result.lastIndexOf('|'))));
        }

        private int checkPort(int port) {
            assert port >= 32768 && port <= 61000 : "Passive port out of Z50II range: " + port;
            assert port != control.getPort();
            return port;
        }

        @Override
        public void close() throws IOException { control.close(); }
    }

    private static void expectClosed(Socket socket) throws IOException {
        socket.setSoTimeout(2000);
        try {
            if (socket.getInputStream().read() != -1) throw new AssertionError("Still connected");
        } catch (SocketException expected) {
            // Closing with unread bytes can reset the connection.
        }
    }

    private static void logins() throws IOException {
        Inbox inbox = new Inbox();
        try (CameraFtp server = new CameraFtp(InetAddress.getByName(HOST), 0, "camera", "857123", inbox)) {
            for (int i = 0; i < 3; i++) {
                try (Camera camera = new Camera(server)) {
                    camera.send("PASV", 530);
                    camera.send("STOR photo.jpg", 530);
                    camera.send("PASS 857123", 503);
                    camera.send("USER stranger", 331);
                    camera.send("PASS 857123", 530);
                    camera.send("USER camera", 331);
                    camera.send("PASS wrong", 530);
                    camera.send("USER camera", 331);
                    camera.send("PASS wrong", i == 2 ? 421 : 530);
                    expectClosed(camera.control);
                }
            }
            assert inbox.count == 0 && inbox.status.contains("30");
        }
    }

    private static void transfers() throws IOException {
        Inbox inbox = new Inbox();
        try (CameraFtp server = new CameraFtp(InetAddress.getByName(HOST), 0, "camera", "857123", inbox);
             Camera camera = new Camera(server)) {
            camera.login();
            camera.send("OPTS UTF8 ON", 200);
            camera.send("SYST", 215);
            camera.send("MKD A/DCIM", 257);
            camera.send("CWD /A/DCIM/100MSDCF", 250);
            assert camera.send("PWD", 257).contains("\"/A/DCIM/100MSDCF\"");
            camera.send("CDUP", 250);
            assert camera.send("PWD", 257).contains("\"/A/DCIM\"");
            camera.send("CWD /", 250);
            camera.send("SIZE DSC00001.JPG", 550);
            for (String verb : new String[]{"PORT", "EPRT", "DELE", "APPE", "RETR", "RNFR", "RMD"}) {
                camera.send(verb + " DSC00001.JPG", 502);
            }
            camera.send("STOR DSC00001.JPG", 425);
            for (String name : new String[]{"../one.jpg", "one\\..\\two.jpg", "A/../../two.jpg", "three.ARW"}) {
                camera.pasv();
                camera.send("STOR " + name, 550);
                camera.send("STOR DSC00001.JPG", 425);
            }
            try (Socket data = new Socket(HOST, camera.pasv())) {
                camera.send("STOR A/DCIM/100MSDCF/DSC00001.JPG", 150);
                data.getOutputStream().write(PHOTO);
            }
            camera.expect(226);
            assert inbox.count == 1 && "DSC00001.JPG".equals(inbox.name);
            try (Socket data = new Socket(HOST, camera.pasv())) {
                camera.send("LIST", 150);
                expectClosed(data);
            }
            camera.expect(226);
            try (Socket data = new Socket(HOST, camera.pasv())) {
                camera.send("STOR partial.jpg", 150);
                data.getOutputStream().write(PHOTO, 0, 3);
            }
            camera.expect(451);
            assert inbox.count == 1 && inbox.status.equals("JPEG 照片不完整，请重新发送");
            int port = camera.epsv();
            camera.send("STOR B\\DCIM\\_DSC00002.jpeg", 150);
            try (Socket data = new Socket(HOST, port)) { data.getOutputStream().write(PHOTO); }
            camera.expect(226);
            assert inbox.count == 2 && "_DSC00002.jpeg".equals(inbox.name);
            camera.pasv();
            camera.login();
            camera.send("STOR DSC00001.JPG", 425);
            camera.send("QUIT", 221);

            // Exercise an independent FTP client, including directory traversal and binary mode.
            URLConnection client = new URL("ftp://camera:857123@127.0.0.1:" + server.port()
                    + "/B/DCIM/DSC00003.JPG;type=i").openConnection();
            client.setConnectTimeout(3000);
            client.setReadTimeout(3000);
            client.setDoOutput(true);
            try (OutputStream out = client.getOutputStream()) { out.write(PHOTO); }
            assert inbox.count == 3 && "DSC00003.JPG".equals(inbox.name);
        }
    }

    // Model the Z50II's named account, home directory and JPEG-only burst using standard FTP.
    private static void nikonZ50II() throws IOException {
        Inbox inbox = new Inbox();
        try (CameraFtp server = new CameraFtp(InetAddress.getByName(HOST), 0, "gy", "0012345678", inbox);
             Camera camera = new Camera(server)) {
            camera.send("USER gy", 331);
            camera.send("PASS 0012345678", 230);
            assert camera.send("PWD", 257).equals("257 \"/\"");
            camera.send("CWD /", 250);
            camera.send("TYPE I", 200);
            camera.send("PORT 127,0,0,1,8,73", 502);
            assert inbox.status.contains("PASV");
            camera.pasv();
            camera.send("STOR DSC_0001.NEF", 550);
            assert inbox.count == 0;
            int expected = 0;
            for (String path : new String[]{"_DSC0001.JPG", "DSC_0002.JPG", "/DCIM/100NIKON/_DSC0003.JPG",
                    "DCIM/100NIKON/DSC_0004_1.JPG"}) {
                camera.send("SIZE " + path, 550);
                try (Socket data = new Socket(HOST, camera.pasv())) {
                    camera.send("STOR " + path, 150);
                    data.getOutputStream().write(PHOTO);
                }
                camera.expect(226);
                expected++;
                assert inbox.count == expected;
                assert inbox.name.equals(path.substring(path.lastIndexOf('/') + 1));
                camera.send("NOOP", 200);
            }
            camera.send("QUIT", 221);
        }
    }

    private static void peerBinding() throws IOException {
        Inbox inbox = new Inbox();
        try (CameraFtp server = new CameraFtp(InetAddress.getByName(HOST), 0, "camera", "857123", inbox);
             Camera camera = new Camera(server)) {
            camera.login();
            int port = camera.pasv();
            // A different loopback source address simulates a second device on the same hotspot.
            try (Socket other = new Socket(HOST, port, InetAddress.getByName("127.0.0.2"), 0)) {
                other.getOutputStream().write(123);
                camera.send("STOR DSC00004.JPG", 150);
                expectClosed(other);
                assert inbox.reading.getCount() == 1;
                try (Socket data = new Socket(HOST, port)) { data.getOutputStream().write(PHOTO); }
                camera.expect(226);
                assert inbox.count == 1;
            } catch (java.net.BindException unavailable) {
                // Some platforms don't configure a second local IPv4 loopback alias.
                System.out.println("No second loopback address available");
            }
        }
    }

    private static void shutdown() throws Exception {
        Inbox inbox = new Inbox();
        CameraFtp server = new CameraFtp(InetAddress.getByName(HOST), 0, "camera", "857123", inbox);
        int port = server.port();
        try (Camera waiting = new Camera(server); Camera sending = new Camera(server)) {
            waiting.login();
            waiting.pasv();
            waiting.send("STOR waiting.jpg", 150);
            sending.login();
            try (Socket data = new Socket(HOST, sending.pasv())) {
                sending.send("STOR pending.jpg", 150);
                assert inbox.reading.await(2, TimeUnit.SECONDS);
                server.close();
                expectClosed(data);
                expectClosed(waiting.control);
                expectClosed(sending.control);
            }
        } finally {
            server.close();
        }
        assert inbox.count == 0;
        try (CameraFtp restart = new CameraFtp(InetAddress.getByName(HOST), port, "camera", "new", inbox)) {
            assert restart.port() == port;
        }
    }

    public static void main(String[] args) throws Exception {
        logins();
        transfers();
        nikonZ50II();
        peerBinding();
        shutdown();
        System.out.println("Camera FTP login limits, Sony/Nikon passive transfers, rejection and shutdown passed");
    }
}

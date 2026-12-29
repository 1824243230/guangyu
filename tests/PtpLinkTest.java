package com.guangyu.gallery;

import java.io.DataInputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.concurrent.FutureTask;
import java.util.concurrent.TimeUnit;
import javax.net.SocketFactory;

/** Real loopback sockets with an independent camera-side interpretation of the PTP/IP wire format. */
public class PtpLinkTest {
    private static final byte[] GUID = new byte[]{15,14,13,12,11,10,9,8,7,6,5,4,3,2,1,0};
    private static final int CONNECTION = 0x78563412;
    private static InetAddress local;

    private interface Camera { void run(Socket cmd, Socket event, PtpLink link) throws Exception; }
    private interface Client { void run(PtpLink link) throws Exception; }

    private static ByteBuffer header(int kind, int total) {
        return ByteBuffer.allocate(total).order(ByteOrder.LITTLE_ENDIAN).putInt(total).putInt(kind);
    }

    private static void send(Socket socket, ByteBuffer frame) throws IOException {
        socket.getOutputStream().write(frame.array());
    }

    private static void expect(Socket socket, ByteBuffer frame) throws IOException {
        byte[] bytes = new byte[frame.capacity()];
        new DataInputStream(socket.getInputStream()).readFully(bytes);
        assert Arrays.equals(bytes, frame.array()) : Arrays.toString(bytes);
    }

    private static void request(Socket cmd, int opcode, int id, int... params) throws IOException {
        ByteBuffer req = header(6, 18 + params.length * 4).putInt(1).putShort((short)opcode).putInt(id);
        for (int param : params) req.putInt(param);
        expect(cmd, req);
    }

    private static void response(Socket cmd, int code, int id, int... params) throws IOException {
        ByteBuffer frame = header(7, 14 + params.length * 4).putShort((short)code).putInt(id);
        for (int param : params) frame.putInt(param);
        send(cmd, frame);
    }

    private static void hello(Socket socket) throws IOException {
        socket.setSoTimeout(3500);
        assert socket.getInetAddress().equals(local);
        expect(socket, header(1, 44).put(GUID).put("Guangyu\0".getBytes(StandardCharsets.UTF_16LE)).putInt(65536));
    }

    private static void roundTrip(Camera camera, Client client) throws Exception {
        try (ServerSocket server = new ServerSocket(0, 2, local);
             PtpLink link = new PtpLink(SocketFactory.getDefault())) {
            server.setSoTimeout(3500);
            FutureTask<Void> fixture = new FutureTask<>(() -> {
                try (Socket command = server.accept()) {
                    hello(command);
                    byte[] name = "Nikon Z50II\0".getBytes(StandardCharsets.UTF_16LE);
                    send(command, header(2, 32 + name.length).putInt(CONNECTION)
                            .put(new byte[16]).put(name).putInt(65536));
                    try (Socket event = server.accept()) {
                        event.setSoTimeout(3500);
                        expect(event, header(3, 12).putInt(CONNECTION));
                        send(event, header(4, 8));
                        camera.run(command, event, link);
                    }
                }
                return null;
            });
            Thread worker = new Thread(fixture);
            worker.setDaemon(true);
            worker.start();
            try {
                link.connect(local, local, server.getLocalPort(), GUID);
                client.run(link);
            } finally {
                fixture.get(5, TimeUnit.SECONDS);
            }
        }
    }

    private static void valid() throws Exception {
        byte[] original = new byte[220731];
        for (int i = 0; i < original.length; i++) original[i] = (byte)(i * 31);
        roundTrip((cmd, event, link) -> {
            request(cmd, 0x1001, 0);
            send(cmd, header(9,20).putInt(0).putLong(-1));
            send(cmd, header(10,15).putInt(0).put(new byte[]{1,2,3}));
            send(cmd, header(12,13).putInt(0).put((byte)4));
            response(cmd, 0x2001, 0);
            request(cmd, 0x1002, 0, 1);
            response(cmd, 0x2001, 0);
            request(cmd, 0x9203, 1);
            // The camera pauses its command response until the event channel answers.
            send(event, header(8,18).putShort((short)0x4006).putInt(-1).putInt(0x500d));
            send(event, header(13,8));
            expect(event, header(14,8));
            response(cmd, 0x2019, 1);
            request(cmd, 0x9203, 2);
            send(cmd, header(9,20).putInt(2).putLong(original.length));
            send(cmd, header(10,112).putInt(2).put(original,0,100));
            send(cmd, header(10,50012).putInt(2).put(original,100,50000));
            byte[] tail = header(12,12 + original.length - 50100).putInt(2)
                    .put(original,50100,original.length - 50100).array();
            OutputStream out = cmd.getOutputStream();
            out.write(tail,0,3);
            out.write(tail,3,tail.length - 3);
            response(cmd, 0x2001, 2, 0x76543210, -1);
            request(cmd, 0x100e, 3, 0, 0);
            response(cmd, 0x2001, 3);
            request(cmd, 0x1003, 4);
            response(cmd, 0x2001, 4);
            assert cmd.getInputStream().read() == -1;
        }, link -> {
            assert Arrays.equals(link.command(0x1001, true).data, new byte[]{1,2,3,4});
            assert link.command(0x1002, false, 1).code == 0x2001;
            PtpLink.Result busy = link.command(0x9203, true);
            assert busy.code == 0x2019 && busy.data.length == 0 && busy.params.length == 0;
            PtpLink.Result result = link.command(0x9203, true);
            assert result.code == 0x2001 && Arrays.equals(original, result.data);
            assert Arrays.equals(result.params, new int[]{0x76543210,-1});
            assert link.command(0x100e, false, 0, 0).code == 0x2001;
            assert link.command(0x1003, false).code == 0x2001;
            link.close();
        });
    }

    private static void reject(Camera action) throws Exception {
        roundTrip((cmd, event, link) -> {
            request(cmd, 0x1001, 0);
            action.run(cmd,event,link);
            assert cmd.getInputStream().read() == -1;
        }, link -> {
            try {
                link.command(0x1001,true);
                throw new AssertionError("Bad response accepted");
            } catch (IOException expected) {
                try {
                    link.command(0x1001,true);
                    throw new AssertionError("Broken connection reused");
                } catch (IOException closed) { /* must reconnect */ }
            }
        });
    }

    private static void setup(boolean reject) throws Exception {
        try (ServerSocket server = new ServerSocket(0, 2, local); PtpLink link = new PtpLink()) {
            server.setSoTimeout(3500);
            FutureTask<Void> attempt = new FutureTask<>(() -> {
                try {
                    link.connect(local, local, server.getLocalPort(), GUID);
                    throw new AssertionError("Handshake accepted");
                } catch (IOException expected) {
                    if (reject) assert expected.getMessage().contains("正忙");
                }
                return null;
            });
            new Thread(attempt).start();
            try (Socket cmd = server.accept()) {
                hello(cmd);
                if (reject) send(cmd, header(5,12).putInt(2));
                else stop(link);
                attempt.get(2, TimeUnit.SECONDS);
                assert cmd.getInputStream().read() == -1;
            }
        }
    }

    private static void stop(PtpLink link) { link.close(); }

    public static void main(String[] args) throws Exception {
        local = InetAddress.getByName("127.0.0.1");
        valid();
        setup(true);
        setup(false);
        reject((cmd, event, link) -> response(cmd,0x2001,7));
        reject((cmd, event, link) -> send(cmd,header(9,20).putInt(0).putLong(12L*1024*1024+1)));
        reject((cmd, event, link) -> send(cmd,header(9,8).putInt(0,7)));
        reject((cmd, event, link) -> {
            send(cmd,header(9,20).putInt(0).putLong(8));
            send(cmd,header(12,13).putInt(0).put((byte)7));
        });
        reject((cmd, event, link) -> cmd.shutdownOutput());
        reject((cmd, event, link) -> event.shutdownOutput());
        reject((cmd, event, link) -> link.close());
        System.out.println("PTP/IP dual sockets, transactions, frame assembly, event probes and cancellation passed");
    }
}

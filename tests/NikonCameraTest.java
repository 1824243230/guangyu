package com.guangyu.gallery;

import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.DataInputStream;
import java.io.IOException;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayDeque;
import java.util.Arrays;
import java.util.concurrent.FutureTask;
import java.util.concurrent.TimeUnit;
import javax.imageio.ImageIO;

/** A scripted Z50II with two loopback sockets. No physical shutter or external network. */
public final class NikonCameraTest {
    private static final int OK = 0x2001;
    private static final int[] LIVE = {0x1001,0x1002,0x1003,0x9201,0x9202,0x9203,0x9207};
    private static byte[] image;

    private static ByteBuffer le(int n) { return ByteBuffer.allocate(n).order(ByteOrder.LITTLE_ENDIAN); }
    private static void string(ByteBuffer info, String value) {
        info.put((byte)(value.length()+1)).put(value.getBytes(StandardCharsets.UTF_16LE)).putShort((short)0);
    }

    private static byte[] info(String name, int... ops) {
        ByteBuffer b = le(1024);
        b.putShort((short)100).putInt(10).putShort((short)100);
        string(b,"Nikon");
        b.putShort((short)0).putInt(ops.length);
        for (int op : ops) b.putShort((short)op);
        b.putInt(0).putInt(1).putShort((short)0x5013).putInt(0).putInt(0);
        string(b,"NIKON CORPORATION");
        string(b,name);
        string(b,"1.00");
        string(b,"000001");
        return Arrays.copyOf(b.array(), b.position());
    }

    private static ByteBuffer packet(int kind, int bytes) {
        return le(bytes+8).putInt(bytes+8).putInt(kind);
    }

    private static ByteBuffer read(Socket cmd, int kind) throws IOException {
        DataInputStream in = new DataInputStream(cmd.getInputStream());
        int n = Integer.reverseBytes(in.readInt())-8;
        assert n >= 0 && n < 2048;
        assert Integer.reverseBytes(in.readInt()) == kind;
        ByteBuffer request = le(n);
        in.readFully(request.array());
        return request;
    }

    private static void answer(Socket cmd, int id, int opcode, int code, byte[] data, int... params)
            throws IOException {
        ByteBuffer request = read(cmd,6);
        assert request.getInt() == 1;
        int actual = request.getShort() & 0xffff;
        assert actual == opcode : Integer.toHexString(actual) + " expected " + Integer.toHexString(opcode);
        assert request.getInt() == id;
        for (int param : params) assert request.getInt() == param;
        assert !request.hasRemaining();
        if (data != null) {
            cmd.getOutputStream().write(packet(9,12).putInt(id).putLong(data.length).array());
            cmd.getOutputStream().write(packet(12,4+data.length).putInt(id).put(data).array());
        }
        cmd.getOutputStream().write(packet(7,6).putShort((short)code).putInt(id).array());
    }

    private static void serve(ServerSocket server) throws IOException {
        try (Socket cmd = server.accept()) {
            cmd.setSoTimeout(3500);
            cmd.setTcpNoDelay(true);
            read(cmd,1);
            byte[] body = "Nikon Z50II\0".getBytes(StandardCharsets.UTF_16LE);
            cmd.getOutputStream().write(packet(2,24+body.length).putInt(712).put(new byte[16])
                    .put(body).putInt(65536).array());
            try (Socket event = server.accept()) {
                event.setSoTimeout(3500);
                assert read(event,3).getInt() == 712;
                event.getOutputStream().write(packet(4,0).array());
                answer(cmd,0,0x1002,OK,null,1);
                answer(cmd,1,0x1001,OK,info("Nikon Z50_2",0x952b,0x935a));
                answer(cmd,2,0x952b,OK,"0067".getBytes(StandardCharsets.US_ASCII));
                answer(cmd,3,0x935a,OK,null,OK);
                answer(cmd,4,0x1001,OK,info("Z50II",0x9435));
                answer(cmd,5,0x9435,OK,null,1);
                answer(cmd,6,0x1001,OK,info("Z50 II",0x9201,0x9202,0x9428,0x9203,0x90c8,0x9207,0x1015));
                answer(cmd,7,0x9201,OK,null);
                answer(cmd,8,0x90c8,0x2019,null);
                answer(cmd,9,0x90c8,OK,null);
                answer(cmd,10,0x9428,0x2005,null);
                byte[] frame = new byte[512+image.length+8];
                System.arraycopy(image,0,frame,512,image.length);
                answer(cmd,11,0x9203,OK,frame);
                answer(cmd,12,0x1015,OK,new byte[]{1,0},0x5013);
                answer(cmd,13,0x9207,OK,null,-2,0);
                answer(cmd,14,0x9203,0xa00b,null);
                answer(cmd,15,0x9201,OK,null);
                answer(cmd,16,0x90c8,OK,null);
                answer(cmd,17,0x9203,OK,frame);
                answer(cmd,18,0x9202,OK,null);
                answer(cmd,19,0x9435,OK,null,0);
                answer(cmd,20,0x1003,OK,null);
                assert cmd.getInputStream().read() == -1;
            }
        }
    }

    private interface Action { void run() throws IOException; }
    private static void refused(Action action) {
        try { action.run(); throw new AssertionError("Expected refusal"); }
        catch (IOException expected) { /* expected */ }
    }

    private static void paired() throws Exception {
        InetAddress address = InetAddress.getByName("127.0.0.1");
        try (ServerSocket server = new ServerSocket(0,2,address)) {
            server.setSoTimeout(3500);
            FutureTask<Void> worker = new FutureTask<>(() -> { serve(server); return null; });
            new Thread(worker).start();
            try (PtpLink link = new PtpLink()) {
                link.connect(address,address,server.getLocalPort(),new byte[16]);
                int[] commands = {0};
                NikonCamera camera = new NikonCamera((op,input,params) -> {
                    commands[0]++;
                    return link.command(op,input,params);
                });
                assert camera.open(true).equals("0067");
                assert !camera.canShoot();
                refused(camera::frame);
                refused(() -> camera.release(true));
                assert commands[0] == 3;
                camera.confirm();
                refused(camera::confirm);
                assert camera.canShoot();
                refused(() -> camera.release(true));
                assert Arrays.equals(camera.frame(),image);
                camera.release(true);
                refused(() -> camera.release(true));
                assert Arrays.equals(camera.frame(),image);
                camera.end();
                assert !camera.canShoot();
                assert commands[0] == 21;
            } finally { worker.get(5,TimeUnit.SECONDS); }
        }
    }

    private static class Wire implements NikonCamera.Wire {
        int count, starts, driveCode = OK, controlCode = OK, openCode = OK;
        final ArrayDeque<Integer> frameCodes = new ArrayDeque<>();
        byte[] description = info("Nikon Z50II",LIVE), drive = {1,0};
        boolean lost;
        @Override public PtpLink.Result command(int op, boolean input, int... params) throws IOException {
            int code = OK;
            byte[] data = new byte[0];
            switch (op) {
                case 0x1002: code = openCode; break;
                case 0x1001: data = description; break;
                case 0x9435: code = controlCode; break;
                case 0x1015: data = drive; code = driveCode; break;
                case 0x9201: starts++; break;
                case 0x9203:
                    if (!frameCodes.isEmpty()) code = frameCodes.remove();
                    if (code == OK) data = image;
                    break;
                case 0x9207: case 0x100e:
                    count++;
                    if (lost) throw new IOException("No acknowledgement");
                    break;
                default: break;
            }
            return new PtpLink.Result(code,data,new int[0]);
        }
    }

    private static void postCaptureRecovery() throws IOException {
        Wire wire = new Wire();
        NikonCamera camera = new NikonCamera(wire);
        camera.open(false);
        camera.frame();
        camera.release(true);
        // A body can be busy before it reports that capture stopped live view.
        wire.frameCodes.addAll(Arrays.asList(0x2019,0xa00b,0x2019,OK));
        assert Arrays.equals(camera.frame(),image);
        assert wire.frameCodes.isEmpty() && wire.starts == 2 && wire.count == 1;
        wire.frameCodes.add(0xa00b);
        refused(camera::frame);
        assert wire.starts == 2 && wire.count == 1;
        camera.end();

        wire = new Wire();
        camera = new NikonCamera(wire);
        camera.open(false);
        camera.frame();
        camera.release(false);
        wire.frameCodes.addAll(Arrays.asList(0xa00b,0xa00b));
        refused(camera::frame);
        assert wire.frameCodes.isEmpty() && wire.starts == 2 && wire.count == 1;
        camera.end();

        wire = new Wire();
        camera = new NikonCamera(wire);
        camera.open(false);
        camera.frame();
        camera.release(false);
        camera.frame();
        // An old capture must not authorize a restart after preview has resumed.
        wire.frameCodes.add(0xa00b);
        refused(camera::frame);
        assert wire.starts == 1 && wire.count == 1;
        camera.end();
    }

    private static void guardrails() throws IOException {
        for (byte[] bad : new byte[][]{info("Z50",LIVE),info("Z50II",0x9201,0x9202),
                info("Z50II",0x9435),new byte[]{1,2,3}}) {
            Wire wire = new Wire();
            wire.description = bad;
            wire.controlCode = 0x200f;
            NikonCamera camera = new NikonCamera(wire);
            refused(() -> camera.open(false));
            refused(() -> camera.release(true));
            camera.end();
            assert wire.count == 0;
        }
        Wire wire = new Wire();
        wire.openCode = 0x201e;
        wire.description = info("Z50II",0x9201,0x9202,0x9203);
        NikonCamera camera = new NikonCamera(wire);
        camera.open(false);
        assert Arrays.equals(camera.frame(),image) && !camera.canShoot();
        refused(() -> camera.release(true));
        camera.end();
        wire.description = info("Z50II",0x9201,0x9202,0x9203,0x1015,0x9207,0x100e);
        camera.open(false);
        refused(() -> camera.release(true));
        camera.frame();
        wire.drive = new byte[]{2,0};
        refused(() -> camera.release(true));
        wire.drive = new byte[]{1};
        refused(() -> camera.release(true));
        wire.drive = new byte[]{1,0};
        wire.driveCode = 0x200f;
        refused(() -> camera.release(true));
        assert wire.count == 0;
        wire.driveCode = OK;
        wire.lost = true;
        camera.frame();
        refused(() -> camera.release(false));
        refused(() -> camera.release(false));
        camera.end();
        assert wire.count == 1;
        refused(() -> NikonCamera.jpeg(Arrays.copyOf(image,image.length-2)));
        refused(() -> NikonCamera.pairingCode(new byte[]{0}));
        refused(() -> NikonCamera.pairingCode("1234 4321".getBytes(StandardCharsets.US_ASCII)));
        assert "0007".equals(NikonCamera.pairingCode("0007".getBytes(StandardCharsets.UTF_16LE)));
        // A leading zero belongs to the four raw digits, even with a one-byte count.
        assert "0582".equals(NikonCamera.pairingCode(new byte[]{4,0,5,8,2}));
        assert "0000".equals(NikonCamera.pairingCode(new byte[]{4,0,0,0,0}));
        assert "0582".equals(NikonCamera.pairingCode(new byte[]{4,0,0,5,8,2}));
        assert "0582".equals(NikonCamera.pairingCode(new byte[]{4,0,0,0,0,5,8,2}));
        refused(() -> NikonCamera.pairingCode(new byte[]{4,1,0,5,8,2}));
    }

    public static void main(String[] args) throws Exception {
        ByteArrayOutputStream encoded = new ByteArrayOutputStream();
        ImageIO.write(new BufferedImage(64,48,BufferedImage.TYPE_INT_RGB),"jpeg",encoded);
        image = encoded.toByteArray();
        paired();
        postCaptureRecovery();
        guardrails();
        System.out.println("Z50II simulated pairing, live view, post-capture recovery, one shutter, fallback, refusals and disconnect passed");
    }
}

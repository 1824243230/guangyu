package com.guangyu.gallery;

import java.io.BufferedInputStream;
import java.io.Closeable;
import java.io.DataInputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.ScheduledThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import javax.net.SocketFactory;

/** One direct Wi-Fi PTP/IP session (CIPA DC-005). No discovery or background reconnect. */
final class PtpLink implements Closeable {
    private static final int INIT_COMMAND = 1, COMMAND_ACK = 2, INIT_EVENT = 3, EVENT_ACK = 4, FAIL = 5;
    private static final int REQUEST = 6, RESPONSE = 7, EVENT = 8, START = 9, DATA = 10, END = 12;
    private static final int PING = 13, PONG = 14, MAX = 12 * 1024 * 1024;
    private static final int SETUP_MS = 15000, TRANSACTION_MS = 12000;
    private static final byte[] EMPTY = new byte[0];
    private static final ScheduledThreadPoolExecutor TIMER = new ScheduledThreadPoolExecutor(1, task -> {
        Thread thread = new Thread(task, "GuangyuPtpTimeout");
        thread.setDaemon(true);
        return thread;
    });
    static { TIMER.setRemoveOnCancelPolicy(true); }

    static final class Result {
        final int code;
        final byte[] data;
        final int[] params;

        Result(int code, byte[] data, int[] params) {
            this.code = code;
            this.data = data;
            this.params = params;
        }
    }

    private final SocketFactory factory;
    private final Object state = new Object();
    private Socket control, events;
    private volatile boolean closed;
    private DataInputStream input;
    private OutputStream output;
    private int nextId;

    PtpLink() { this(SocketFactory.getDefault()); }

    PtpLink(SocketFactory factory) { this.factory = factory; }

    private static boolean isLocal(InetAddress ip) {
        return ip instanceof Inet4Address && (ip.isSiteLocalAddress() || ip.isLoopbackAddress());
    }

    private static DataInputStream dial(Socket socket, InetAddress local, InetAddress camera, int port)
            throws IOException {
        socket.setTcpNoDelay(true);
        socket.bind(new InetSocketAddress(local, 0));
        socket.connect(new InetSocketAddress(camera, port), 6000);
        return new DataInputStream(new BufferedInputStream(socket.getInputStream(), 16384));
    }

    // One total timeout per exchange, including writes and slow partial reads.
    private ScheduledFuture<?> deadline(int millis) {
        return TIMER.schedule(this::close, millis, TimeUnit.MILLISECONDS);
    }

    synchronized void connect(InetAddress local, InetAddress camera, int port, byte[] guid) throws IOException {
        if (!isLocal(local) || !isLocal(camera) || port < 1 || port > 65535 || guid == null || guid.length != 16)
            throw new IOException("请核对相机地址和本机局域网");
        if (closed || control != null) throw new IOException("请重新创建相机连接");
        ScheduledFuture<?> timeout = deadline(SETUP_MS);
        try {
            synchronized (state) {
                if (closed) throw new IOException("已停止连接相机");
                control = factory.createSocket();
                events = factory.createSocket();
            }
            input = dial(control, local, camera, port);
            output = control.getOutputStream();
            byte[] name = "Guangyu\0".getBytes(StandardCharsets.UTF_16LE);
            output.write(packet(INIT_COMMAND, 20 + name.length).put(guid).put(name).putInt(0x10000).array());
            ByteBuffer ack = handshake(input, COMMAND_ACK);
            // Connection number, responder GUID, UTF-16 name including NUL, version.
            int end = ack.limit();
            check(end >= 26 && (end & 1) == 0 && ack.getShort(end - 6) == 0);
            if ((ack.getInt(end - 4) >>> 16) != 1) throw new IOException("相机的 PTP/IP 版本不兼容");
            DataInputStream eventInput = dial(events, local, camera, port);
            OutputStream eventOutput = events.getOutputStream();
            eventOutput.write(packet(INIT_EVENT, 4).putInt(ack.getInt()).array());
            check(!handshake(eventInput, EVENT_ACK).hasRemaining());
            Thread reader = new Thread(() -> listen(eventInput, eventOutput), "GuangyuPtpEvents");
            reader.setDaemon(true);
            reader.start();
        } catch (IOException | RuntimeException error) {
            close();
            throw error;
        } finally {
            timeout.cancel(false);
        }
    }

    private static ByteBuffer handshake(DataInputStream source, int wanted) throws IOException {
        int size = length(source, 1024);
        int kind = integer(source);
        if (kind == FAIL) {
            check(size == 4);
            int reason = integer(source);
            if (reason == 2) throw new IOException("相机正忙，请先断开其他连接");
            throw new IOException("相机未接受连接，请在机身上确认配对和连接模式");
        }
        check(kind == wanted);
        byte[] payload = new byte[size];
        source.readFully(payload);
        return ByteBuffer.wrap(payload).order(ByteOrder.LITTLE_ENDIAN);
    }

    private void listen(DataInputStream source, OutputStream sink) {
        byte[] event = new byte[1024];
        try {
            while (!closed) {
                int size = length(source, event.length);
                int kind = integer(source);
                if (kind == EVENT) {
                    check(size >= 6);
                    source.readFully(event, 0, size);
                } else {
                    probe(sink, kind, size);
                }
            }
        } catch (IOException ignored) {
            // A session can't continue with a dead event channel.
        } finally {
            close();
        }
    }

    private static void probe(OutputStream sink, int kind, int size) throws IOException {
        check(size == 0 && (kind == PING || kind == PONG));
        if (kind == PING) sink.write(packet(PONG, 0).array());
    }

    synchronized Result command(int opcode, boolean dataIn, int... params) throws IOException {
        if (input == null || closed) throw new IOException("相机已断开，请重新连接");
        if (opcode <= 0 || opcode > 0xffff || params == null || params.length > 5)
            throw new IOException("相机命令参数无效");
        boolean opening = opcode == 0x1002;
        // Only OpenSession and pre-session GetDeviceInfo use transaction zero.
        int id = opening || (opcode == 0x1001 && nextId == 0) ? 0 : nextId;
        if (id == 0 && !opening && opcode != 0x1001) id = 1;
        // DC-005 §2.3.6 uses the same phase value for data-in and no-data.
        ByteBuffer request = packet(REQUEST, 10 + 4 * params.length).putInt(1).putShort((short)opcode).putInt(id);
        for (int param : params) request.putInt(param);
        ScheduledFuture<?> timeout = deadline(TRANSACTION_MS);
        try {
            output.write(request.array());
            Result result = readResult(id, dataIn);
            if (id != 0) nextId = id == -2 ? 1 : id + 1;
            if (opening && (result.code == 0x2001 || result.code == 0x201e)) nextId = 1;
            if (opcode == 0x1003 && result.code == 0x2001) nextId = 0;
            return result;
        } catch (IOException | RuntimeException error) {
            close();
            throw error;
        } finally {
            timeout.cancel(false);
        }
    }

    private Result readResult(int id, boolean dataIn) throws IOException {
        byte[] data = null;
        int count = 0;
        boolean unknown = false, ended = false;
        while (true) {
            int size = length(input, MAX + 4);
            int kind = integer(input);
            if (kind == RESPONSE) {
                check(size >= 6 && size <= 26 && (size - 6) % 4 == 0);
                int code = Short.reverseBytes(input.readShort()) & 0xffff;
                check(integer(input) == id && (data == null || ended));
                int[] params = new int[(size - 6) / 4];
                for (int i = 0; i < params.length; i++) params[i] = integer(input);
                return new Result(code, data == null ? EMPTY : data, params);
            } else if (kind == START) {
                check(dataIn && data == null && size == 12 && integer(input) == id);
                long total = Long.reverseBytes(input.readLong());
                unknown = total == -1;
                check(unknown || total >= 0 && total <= MAX);
                data = unknown ? EMPTY : new byte[(int) total];
            } else if (kind == DATA || kind == END) {
                check(data != null && !ended && size >= 4 && integer(input) == id);
                int next = count + size - 4;
                check(next <= MAX && (unknown || next <= data.length));
                if (unknown && next > data.length)
                    data = Arrays.copyOf(data, Math.min(MAX, Math.max(next, data.length * 2)));
                input.readFully(data, count, size - 4);
                count = next;
                if (kind == END) {
                    check(unknown || count == data.length);
                    if (count < data.length) data = Arrays.copyOf(data, count);
                    ended = true;
                }
            } else {
                probe(output, kind, size);
            }
        }
    }

    private static ByteBuffer packet(int type, int size) {
        return ByteBuffer.allocate(8 + size).order(ByteOrder.LITTLE_ENDIAN).putInt(8 + size).putInt(type);
    }

    private static int integer(DataInputStream input) throws IOException {
        return Integer.reverseBytes(input.readInt());
    }

    private static int length(DataInputStream input, int max) throws IOException {
        int length = integer(input);
        check(length >= 8 && length <= max + 8);
        return length - 8;
    }

    private static void check(boolean ok) throws IOException {
        if (!ok) throw new IOException("相机传输格式异常或数据不完整，请重新连接");
    }

    // Independent of the command lock so leaving the screen cancels a blocked read or connect.
    @Override public void close() {
        synchronized (state) {
            if (closed) return;
            closed = true;
            if (control != null) try { control.close(); } catch (IOException ignored) {}
            if (events != null) try { events.close(); } catch (IOException ignored) {}
        }
    }
}

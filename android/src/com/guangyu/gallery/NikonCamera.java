package com.guangyu.gallery;

import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Nikon Z50II in still-photo mode. All transactions are serialized by Wireless. */
final class NikonCamera {
    interface Wire {
        PtpLink.Result command(int opcode, boolean dataIn, int... params) throws IOException;
    }
    private static final int OK = 0x2001, BUSY = 0x2019;
    private static final int PAIR = 0x952B, CONFIRM = 0x935A, APPLICATION = 0x9435;
    private static final int START = 0x9201, END = 0x9202, IMAGE_EX = 0x9428, IMAGE = 0x9203;
    private static final int READY = 0x90C8, RELEASE = 0x9207;
    private final Wire wire;
    private final Set<Integer> ops = new HashSet<>(), properties = new HashSet<>();
    private boolean session, waiting, control, live, restartAfterCapture;
    private int frameCommand;
    private long lastFrame, lastRelease;

    NikonCamera(Wire wire) { this.wire = wire; }

    Set<Integer> operations() { return new HashSet<>(ops); }
    boolean canShoot() { return live && (ops.contains(RELEASE) || ops.contains(0x100E)); }

    private static IOException error(String action, int code) {
        String reason;
        switch (code) {
            case 0x2005: reason = "机身不支持此操作"; break;
            case 0x200F: reason = "机身拒绝，请核对配对并退出其他连接"; break;
            case 0x2019: reason = "相机正忙"; break;
            case 0x200C: reason = "存储卡已满"; break;
            case 0x2013: reason = "存储卡不可用"; break;
            case 0xA002: reason = "无法合焦，请调整对焦方式"; break;
            default: reason = "请检查相机屏幕"; break;
        }
        return new IOException(action + "失败，" + reason + String.format(Locale.ROOT, "（%04X）", code));
    }

    private PtpLink.Result checked(String action, int op, boolean input, int... args) throws IOException {
        PtpLink.Result result = wire.command(op, input, args);
        if (result.code != OK) throw error(action, result.code);
        return result;
    }

    private static String string(ByteBuffer data) {
        int size = data.get() & 255;
        if (size == 0) return "";
        byte[] text = new byte[size * 2];
        data.get(text);
        return new String(text, StandardCharsets.UTF_16LE).replace("\0", "").trim();
    }

    private static void codes(ByteBuffer data, Set<Integer> target) throws IOException {
        int count = data.getInt();
        if (count < 0 || count > 65536 || count > data.remaining() / 2) throw new IOException("相机能力列表无效");
        for (int i = 0; i < count; i++) {
            int code = data.getShort() & 65535;
            if (target != null) target.add(code);
        }
    }

    private void inspect() throws IOException {
        byte[] info = checked("读取机身信息", 0x1001, true).data;
        ByteBuffer data = ByteBuffer.wrap(info).order(ByteOrder.LITTLE_ENDIAN);
        ops.clear();
        properties.clear();
        try {
            data.position(8);
            string(data);
            data.getShort();
            codes(data, ops);
            codes(data, null);
            codes(data, properties);
            codes(data, null);
            codes(data, null);
            String make = string(data).toUpperCase(Locale.ROOT);
            String model = string(data).toUpperCase(Locale.ROOT).replaceAll("[ _-]", "");
            if (!make.contains("NIKON") || !model.matches("(NIKON)?Z50(II|2|Ⅱ)"))
                throw new IOException("未识别为尼康 Z50II，已停止连接");
        } catch (IllegalArgumentException | java.nio.BufferUnderflowException e) {
            throw new IOException("相机信息不完整，请确认使用照相机控制模式");
        }
    }

    // Returns a code for a new pairing, never confirms it without a second user action.
    String open(boolean requestPairing) throws IOException {
        if (session) throw new IOException("相机已连接");
        int response = wire.command(0x1002, false, 1).code;
        if (response != OK && response != 0x201e) throw error("建立会话", response);
        session = true;
        inspect();
        if (ops.contains(PAIR) && ops.contains(CONFIRM) && requestPairing) {
            for (int i = 0; i < 10; i++) {
                PtpLink.Result result = wire.command(PAIR, true);
                if (result.code == OK && result.data.length > 0) {
                    String pin = pairingCode(result.data);
                    waiting = true;
                    return pin;
                }
                if (result.code != BUSY && result.code != OK) throw error("请求配对", result.code);
                pause(250);
            }
            throw new IOException("未收到配对码，请确认相机处于等待配对状态");
        }
        if (ops.contains(PAIR) && !requestPairing && !ops.contains(APPLICATION))
            throw new IOException("请先在相机和光屿上完成新配对");
        enterLive();
        return "";
    }

    static String pairingCode(byte[] bytes) throws IOException {
        if (bytes.length < 2 || bytes.length > 1024) throw new IOException("无效的配对信息");
        Pattern token = Pattern.compile("(?<![0-9])[0-9]{4}(?![0-9])");
        for (java.nio.charset.Charset charset : new java.nio.charset.Charset[]{
                StandardCharsets.US_ASCII, StandardCharsets.UTF_16LE, StandardCharsets.UTF_16BE}) {
            Matcher digits = token.matcher(new String(bytes, charset));
            if (digits.find()) {
                String found = digits.group();
                if (!digits.find()) return found;
            }
        }
        // A raw four-digit code can have a 1-, 2- or 4-byte little-endian count.
        // Infer its width from the packet length so leading zero digits survive.
        int offset = 0;
        if (bytes[0] == 4) {
            if (bytes.length == 5) offset = 1;
            else if (bytes.length == 6 && bytes[1] == 0) offset = 2;
            else if (bytes.length == 8 && bytes[1] == 0 && bytes[2] == 0 && bytes[3] == 0) offset = 4;
        }
        int n = bytes.length - offset;
        if (n == 4) {
            StringBuilder out = new StringBuilder();
            for (int i = offset; i < bytes.length; i++) if ((bytes[i] & 255) <= 9) out.append(bytes[i]);
            if (out.length() == 4) return out.toString();
        }
        if (n == 2 || n == 4) {
            ByteBuffer b = ByteBuffer.wrap(bytes, offset, n).order(ByteOrder.LITTLE_ENDIAN);
            int value = n == 2 ? b.getShort() & 65535 : b.getInt();
            if (value >= 0 && value <= 9999) return String.format(Locale.ROOT,"%04d",value);
        }
        throw new IOException("无法读取机身配对码，已取消。可改用尼享 SnapBridge");
    }

    void confirm() throws IOException {
        if (!waiting) throw new IOException("没有待确认的配对");
        waiting = false;
        checked("确认配对", CONFIRM, false, OK);
        inspect();
        enterLive();
    }

    private void enterLive() throws IOException {
        if (ops.contains(APPLICATION)) {
            checked("进入相机控制", APPLICATION, false, 1);
            control = true;
            inspect();
        }
        if (!ops.contains(START) || !ops.contains(END) || !(ops.contains(IMAGE_EX) || ops.contains(IMAGE)))
            throw new IOException("机身未提供实时取景能力，请切到照相机控制或使用尼享");
        frameCommand = ops.contains(IMAGE_EX) ? IMAGE_EX : IMAGE;
        startLive();
    }

    private void startLive() throws IOException {
        checked("开始取景", START, false);
        live = true;
        ready();
    }

    private static void pause(int millis) throws IOException {
        try { Thread.sleep(millis); }
        catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new IOException("相机连接已取消");
        }
    }

    private void ready() throws IOException {
        if (!ops.contains(READY)) return;
        for (int i = 0; i < 45; i++) {
            int code = wire.command(READY, false).code;
            if (code == OK) return;
            if (code != BUSY) throw error("等待相机", code);
            pause(60);
        }
        throw new IOException("机身持续忙碌，请稍后重连");
    }

    byte[] frame() throws IOException {
        if (!live) throw new IOException("取景未开启");
        for (int busy = 0; busy < 24;) {
            PtpLink.Result result = wire.command(frameCommand, true);
            if (result.code == BUSY) { busy++; pause(70); continue; }
            if (result.code == 0x2005 && frameCommand == IMAGE_EX && ops.contains(IMAGE)) {
                frameCommand = IMAGE;
                continue;
            }
            // Busy responses can precede a stopped preview. Only the first post-capture
            // frame may restart live view, once, without ever repeating the release.
            if (result.code == 0xA00B && restartAfterCapture) {
                restartAfterCapture = false;
                startLive();
                continue;
            }
            restartAfterCapture = false;
            if (result.code != OK) throw error("读取取景画面", result.code);
            byte[] frame = jpeg(result.data);
            lastFrame = System.nanoTime();
            return frame;
        }
        throw new IOException("取景暂时中断，请检查机身再连接");
    }

    static byte[] jpeg(byte[] data) throws IOException {
        int end = data.length - 1;
        while (end > 1 && !(data[end] == -39 && data[end-1] == -1)) end--;
        for (int i = 0; i < Math.min(65536, end - 5); i++) {
            if (data[i] == -1 && data[i+1] == -40 && data[i+2] == -1) {
                if (end-i+1 > 6*1024*1024) break;
                return Arrays.copyOfRange(data, i, end+1);
            }
        }
        throw new IOException("机身返回的取景帧不完整");
    }

    void release(boolean autofocus) throws IOException {
        long now = System.nanoTime();
        if (!canShoot() || lastFrame == 0 || now-lastFrame > 4_000_000_000L)
            throw new IOException("请等待实时画面恢复后再拍摄");
        if (lastRelease != 0 && now-lastRelease < 800_000_000L) throw new IOException("请稍等上一张拍摄完成");
        if (ops.contains(0x1015) && properties.contains(0x5013)) {
            PtpLink.Result drive = wire.command(0x1015, true, 0x5013);
            if (drive.code != OK || drive.data.length < 2 ||
                    ByteBuffer.wrap(drive.data).order(ByteOrder.LITTLE_ENDIAN).getShort() != 1)
                throw new IOException("请先把相机释放模式调为单张拍摄");
        }
        now = System.nanoTime();
        if (now-lastFrame > 4_000_000_000L) throw new IOException("画面已过期，本次未触发快门");
        lastRelease = now;
        lastFrame = 0;
        // A missing or late acknowledgement must never cause a second exposure.
        if (ops.contains(RELEASE)) checked("快门", RELEASE, false, autofocus ? -2 : -1, 0);
        else checked("快门", 0x100E, false, 0, 0);
        restartAfterCapture = true;
    }

    void end() {
        if (live) attempt(END);
        if (control) attempt(APPLICATION, 0);
        if (session) attempt(0x1003);
        live = session = control = waiting = restartAfterCapture = false;
        lastFrame = lastRelease = 0;
    }

    private void attempt(int op, int... args) {
        try { wire.command(op, false, args); }
        catch (IOException ignored) { /* The transport may already have closed. */ }
    }
}

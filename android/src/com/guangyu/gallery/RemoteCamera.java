package com.guangyu.gallery;

import android.content.Context;
import android.content.SharedPreferences;
import android.graphics.BitmapFactory;
import org.json.JSONObject;
import java.io.IOException;
import java.util.Base64;
import java.security.SecureRandom;

/** A single foreground camera connection. Runs on the same serial worker as photo transfers. */
final class RemoteCamera {
    private final PtpLink link;
    private final CameraNetwork network;
    private final TransferInbox inbox;
    private final NikonCamera body;
    private NikonPhoto photo;
    private volatile boolean cancelled;
    private volatile Frame latest;
    private int sequence;

    private static final class Frame {
        final String path;
        final byte[] bytes;
        Frame(int number, byte[] bytes) {
            path = "_live/" + number + ".jpg";
            this.bytes = bytes;
        }
    }

    RemoteCamera(CameraNetwork network, TransferInbox inbox) {
        this.network = network;
        this.inbox = inbox;
        link = new PtpLink(network.sockets);
        body = new NikonCamera(this::command);
    }

    // Store an application identifier only. No camera password, challenge or network name.
    private static byte[] guid(Context context) throws IOException {
        SharedPreferences prefs = context.getSharedPreferences("ptp", Context.MODE_PRIVATE);
        String saved = prefs.getString("guid", null);
        if (saved != null) return Base64.getDecoder().decode(saved);
        byte[] guid = new byte[16];
        new SecureRandom().nextBytes(guid);
        if (!prefs.edit().putString("guid",Base64.getEncoder().encodeToString(guid)).commit())
            throw new IOException("无法保存光屿的连接标识，请检查存储空间");
        return guid;
    }

    private PtpLink.Result command(int op, boolean input, int... args) throws IOException {
        if (cancelled && op != 0x9202 && op != 0x1003 && !(op == 0x9435 && args[0] == 0))
            throw new IOException("已停止遥控");
        return link.command(op, input, args);
    }

    JSONObject connect(Context context, boolean pair) throws Exception {
        try {
            link.connect(network.local, network.camera, 15740, guid(context));
        } catch (IOException error) {
            throw new IOException("无法建立相机连接，请核对相机 IP、Wi-Fi 和照相机控制模式",error);
        }
        String code = body.open(pair);
        return code.isEmpty() ? features() : new JSONObject().put("code",code);
    }

    JSONObject confirm() throws Exception {
        body.confirm();
        return features();
    }

    private JSONObject features() throws Exception {
        photo = new NikonPhoto(this::command, body.operations(), inbox);
        return new JSONObject().put("shutter",body.canShoot()).put("download",photo.supported())
                .put("autofocus",body.operations().contains(0x9207));
    }

    String nextFrame() throws IOException {
        byte[] bytes = body.frame();
        BitmapFactory.Options bounds = new BitmapFactory.Options();
        bounds.inJustDecodeBounds = true;
        BitmapFactory.decodeByteArray(bytes, 0, bytes.length, bounds);
        if (bounds.outWidth <= 0 || bounds.outHeight <= 0 ||
                (long)bounds.outWidth * bounds.outHeight > 12_000_000L || !"image/jpeg".equals(bounds.outMimeType))
            throw new IOException("取景图像格式或尺寸不受支持");
        if (cancelled) throw new IOException("遥控已结束");
        Frame frame = new Frame(++sequence, bytes);
        latest = frame;
        return frame.path;
    }

    byte[] frame(String path) {
        Frame frame = latest;
        return cancelled || frame == null || !frame.path.equals(path) ? null : frame.bytes;
    }

    JSONObject shoot(boolean autofocus, boolean download) throws Exception {
        if (latest == null || cancelled || photo == null || !body.canShoot()) throw new IOException("请先连接实时取景");
        if (download) photo.prepare();
        body.release(autofocus);
        JSONObject result = new JSONObject().put("accepted",true);
        if (download) {
            try { result.put("id",photo.download()); }
            catch (IOException error) {
                result.put("warning","相机已接受快门指令，未完成回传。请检查存储卡及 JPEG 设置");
            }
        }
        return result;
    }

    void cancel() { cancelled = true; latest = null; }
    void forceClose() { link.close(); }
    void end() {
        try { body.end(); } finally { link.close(); }
    }
}

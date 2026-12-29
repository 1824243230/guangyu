package com.guangyu.gallery;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.net.ConnectivityManager;
import android.net.LinkAddress;
import android.net.LinkProperties;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.RouteInfo;
import android.net.Uri;
import android.provider.Settings;

import java.io.IOException;
import java.net.InetAddress;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import javax.net.SocketFactory;

/** One-shot lookups of connected networks. No SSID, Wi-Fi scan or process-wide network change. */
final class CameraNetwork {
    private static final String NIKON = "com.nikon.snapbridge.cmru";
    private static final String SONY = "jp.co.sony.ips.portalapp";
    private static final String STORE = "https://play.google.com/store/apps/details?id=";
    final InetAddress local, camera;
    final SocketFactory sockets;

    private CameraNetwork(InetAddress local, InetAddress camera, SocketFactory sockets) {
        this.local = local;
        this.camera = camera;
        this.sockets = sockets;
    }

    static String gateway(Context host) {
        try {
            CameraNetwork link = find(host, null);
            return link == null ? "" : link.camera.getHostAddress();
        } catch (IOException | RuntimeException unavailable) {
            // A network can disappear during a snapshot. Manual entry is always available.
            return "";
        }
    }

    static CameraNetwork route(Context host, String ip) throws IOException {
        if (ip == null) throw new IOException("请输入相机的局域网 IP 地址");
        InetAddress camera = LanAddress.peer(ip.trim());
        try {
            CameraNetwork link = find(host, camera);
            if (link != null) return link;
        } catch (RuntimeException e) {
            throw new IOException("无法读取当前网络，请检查 Wi-Fi 连接", e);
        }
        throw new IOException("请连接相机的 Wi-Fi 或同一私人热点，并核对相机 IP");
    }

    // A camera AP often has no Internet service. The default network may be cellular,
    // so use the Wi-Fi Network's own sockets for both PTP/IP channels.
    @SuppressWarnings("deprecation")
    private static CameraNetwork find(Context host, InetAddress target) throws IOException {
        InetAddress direct = target == null ? null : LanAddress.route(target);
        List<LanAddress> locals = LanAddress.list();
        ConnectivityManager manager = host.getSystemService(ConnectivityManager.class);
        if (manager == null) return null;
        Network active = manager.getActiveNetwork();
        Set<Network> networks = new LinkedHashSet<>();
        if (active != null) networks.add(active);
        for (Network network : manager.getAllNetworks()) networks.add(network);
        boolean defaultVpn = false;
        for (Network network : networks) {
            NetworkCapabilities caps = manager.getNetworkCapabilities(network);
            if (caps == null) continue;
            if (caps.hasTransport(NetworkCapabilities.TRANSPORT_VPN)
                    || !caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_VPN)) {
                if (network.equals(active)) defaultVpn = true;
                continue;
            }
            if (!caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)) continue;
            LinkProperties properties = manager.getLinkProperties(network);
            if (properties == null) continue;
            for (LinkAddress address : properties.getLinkAddresses()) {
                for (LanAddress lan : locals) {
                    if (!address.getAddress().equals(lan.ip) || !lan.name.equals(properties.getInterfaceName())) continue;
                    if (target != null) {
                        if (lan.contains(target)) return new CameraNetwork(lan.ip, target, network.getSocketFactory());
                        continue;
                    }
                    for (RouteInfo route : properties.getRoutes()) {
                        InetAddress gateway = route.getGateway();
                        if (route.isDefaultRoute() && lan.contains(gateway)) {
                            return new CameraNetwork(lan.ip, gateway, network.getSocketFactory());
                        }
                    }
                }
            }
        }
        // The phone's own tethering interface may have no Android Network handle.
        // The caller binds the socket to this local IP before connecting.
        if (direct != null && !defaultVpn) {
            for (LanAddress lan : locals) {
                if (lan.ip.equals(direct) && lan.contains(target)
                        && lan.name.matches("(wlan|swlan|ap|softap|wifi|br).*")) {
                    return new CameraNetwork(lan.ip, target, SocketFactory.getDefault());
                }
            }
        }
        return null;
    }

    static void launch(Activity host, String destination) throws IOException {
        if (destination == null) throw new IOException("未知的相机操作");
        Intent intent;
        try {
            switch (destination) {
                case "wifi": intent = new Intent(Settings.ACTION_WIFI_SETTINGS); break;
                case "bluetooth": intent = new Intent(Settings.ACTION_BLUETOOTH_SETTINGS); break;
                case "nikon": case "sony":
                    boolean nikon = destination.equals("nikon");
                    intent = host.getPackageManager().getLaunchIntentForPackage(nikon ? NIKON : SONY);
                    if (intent == null) {
                        throw new IOException("未找到" + (nikon ? "尼享 SnapBridge" : "索尼 Creators’ App")
                                + "，请先安装或启用该应用");
                    }
                    break;
                case "nikon-store": case "sony-store":
                    intent = new Intent(Intent.ACTION_VIEW,
                            Uri.parse(STORE + (destination.equals("nikon-store") ? NIKON : SONY)));
                    break;
                default: throw new IOException("未知的相机操作");
            }
            host.startActivity(intent);
        } catch (ActivityNotFoundException | SecurityException e) {
            throw new IOException("无法打开该页面，请检查系统设置或手动打开对应应用", e);
        }
    }
}

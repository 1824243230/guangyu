package com.guangyu.gallery;

import java.io.IOException;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.InterfaceAddress;
import java.net.NetworkInterface;
import java.net.SocketException;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Locale;

/** Only private IPv4 on a directly connected Wi-Fi, hotspot or Ethernet subnet. */
final class LanAddress {
    final InetAddress ip;
    final int prefix;
    final String name;

    LanAddress(InetAddress ip, int prefix, String name) {
        this.ip = ip;
        this.prefix = prefix;
        this.name = name;
    }

    static List<LanAddress> list() throws IOException {
        List<LanAddress> result = new ArrayList<>();
        for (NetworkInterface device : Collections.list(NetworkInterface.getNetworkInterfaces())) {
            String name = device.getName().toLowerCase(Locale.ROOT);
            if (!name.matches("(wlan|swlan|ap|softap|wifi|eth|en|br|bridge)[a-z0-9_\\-]*")) continue;
            try {
                if (!device.isUp() || device.isLoopback()) continue;
                for (InterfaceAddress entry : device.getInterfaceAddresses()) {
                    InetAddress ip = entry.getAddress();
                    int prefix = entry.getNetworkPrefixLength();
                    if (ip instanceof Inet4Address && ip.isSiteLocalAddress() && prefix >= 8 && prefix <= 30) {
                        result.add(new LanAddress(ip, prefix, name));
                    }
                }
            } catch (SocketException ignored) {
                // A network can disappear while enumerating interfaces.
            }
        }
        return result;
    }

    static LanAddress findLocal(String host) throws IOException {
        for (LanAddress item : list()) if (item.ip.getHostAddress().equals(host)) return item;
        throw new IOException("局域网地址已变更，请刷新后重新开启");
    }

    static InetAddress peer(String host) throws IOException {
        if (!host.matches("[0-9]{1,3}(\\.[0-9]{1,3}){3}")) throw new IOException("请输入完整的局域网 IPv4 地址");
        String[] parts = host.split("\\.");
        byte[] bytes = new byte[4];
        for (int i = 0; i < 4; i++) {
            int part = Integer.parseInt(parts[i]);
            if (part > 255) throw new IOException("IP 地址有误");
            bytes[i] = (byte) part;
        }
        InetAddress address = InetAddress.getByAddress(bytes);
        if (!address.isSiteLocalAddress()) throw new IOException("只支持局域网私有地址");
        return address;
    }

    boolean contains(InetAddress other) {
        if (!(other instanceof Inet4Address) || !other.isSiteLocalAddress() || ip.equals(other)) return false;
        int local = 0, remote = 0;
        byte[] a = ip.getAddress(), b = other.getAddress();
        for (int i = 0; i < 4; i++) {
            local = (local << 8) | (a[i] & 255);
            remote = (remote << 8) | (b[i] & 255);
        }
        int mask = -1 << (32 - prefix);
        return (local & mask) == (remote & mask) && (remote & ~mask) != 0 && (remote & ~mask) != ~mask;
    }

    static InetAddress route(InetAddress target) throws IOException {
        LanAddress best = null;
        for (LanAddress item : list()) {
            if (item.ip.equals(target)) throw new IOException("请输入另一台设备的 IP");
            if (item.contains(target) && (best == null || item.prefix > best.prefix)) best = item;
        }
        if (best == null) throw new IOException("请连接同一 Wi-Fi 或热点，并核对补光端 IP");
        return best.ip;
    }
}

package com.guangyu.gallery;
import java.io.IOException;
public class LanAddressTest {
    public static void main(String[] args) throws Exception {
        LanAddress lan = new LanAddress(LanAddress.peer("192.168.42.1"), 24, "wlan0");
        assert lan.contains(LanAddress.peer("192.168.42.132"));
        for (String host : new String[]{"192.168.42.1","192.168.42.255","192.168.42.0","192.168.43.2","10.0.0.1"}) {
            assert !lan.contains(LanAddress.peer(host));
        }
        for (String host : new String[]{"127.0.0.1","169.254.1.2","172.32.0.1","172.16.256.1","8.8.8.8","example.com","10.1"}) {
            try { LanAddress.peer(host); throw new AssertionError(host); } catch (IOException expected) {}
        }
        System.out.println("LAN address checks passed");
    }
}

# 光屿 1.7.6 相机连接指南

> 此页仅供 1.7.6 及更早版本参考。1.8.0 已移除相机遥控和无线传图，升级前请先将接收箱中的照片入库。参见[升级说明](../README.md#从上一版升级)。

[相机页面](../dist/preview/tablet-remote.png) · [尼康接收设置](../dist/preview/tablet-nikon.png) · [平板模拟取景](../dist/preview/tablet-viewfinder.png) · [手机模拟取景](../dist/preview/phone-viewfinder.png)

适用于尼康 Z50II（Z50 二代）和索尼 α7 V（ILCE-7M5）。可从首页点「遥控拍摄」，或从「无线传图」选择「相机传图」「遥控拍摄」。设置里也有「相机与无线传图」。请先选对相机型号。**光屿直连尼康的功能仍在实验阶段，尚未在实体 Z50II 上确认。**

| 拍摄需求 | 建议操作 | 画面和文件位置 |
|---|---|---|
| 用蓝牙协助建立 Wi-Fi，再用手机取景和拍摄 | 「遥控拍摄」打开对应官方应用 | 蓝牙配对、实时画面、快门都在官方应用中 |
| 在光屿内操控尼康 | Z50II 使用 Wi-Fi 直连，见下文 | 光屿显示相机取景帧，照片写入相机卡，可勾选 JPEG 回传 |
| 用相机按快门，在三星平板看成片 | 平板开启「相机传图」，相机配置 FTP | 光屿入库后点缩略图，可全屏跟随最新照片 |
| 把照片传到另一台光屿 | 「发送照片」或「接收照片」 | [手机、平板之间的加密增量同步](wireless.md#红米与三星之间增量同步) |

## 蓝牙辅助连接

光屿提供系统设置和厂商应用的入口。**蓝牙配对、连接 Wi-Fi、实时取景和遥控快门需要在厂商应用里完成**。按键会启动该应用，仍需在其中选择机身和遥控功能。光屿自身不扫描蓝牙设备，不读取厂商应用的配对资料。若设备无 Google Play，请从 [尼康中国的尼享下载页](https://www.nikon.com.cn/sc_CN/service/app.page?Category=service-and-support&ID=templatedata%2Fsc_CN%2Ftaggable_content%2Fdata%2Fapp%2Fsnap_bridge&Section=downloads%2Fapp%2Fsnapbridge) 或 [索尼 Creators’ App 官网](https://creatorscloud.sony.net/catalog/creatorsapp/) 获取应用。

**尼康 Z50II**

1. 插卡，切至照片模式，建议 P、S、A、M。退出其他网络连接，打开手机蓝牙和 Wi-Fi。
2. 相机进入「网络 → 连接至智能设备 → 配对 (Bluetooth) → 开始配对」。
3. 在光屿「遥控拍摄」选尼康，点「打开尼享 SnapBridge」。在尼享内添加照相机，核对两端显示的验证码并确认。
4. 在尼享选择带即时取景的「遥控拍摄」，同意 Wi-Fi 连接。等待看到镜头画面后按快门。纯蓝牙遥控器模式不提供这个画面。

详见[尼康 Z50II 无线连接](https://onlinemanual.nikonimglib.com/z50II/zh-cn/24-02.html)和[使用即时取景进行遥控拍摄](https://nikonimglib.com/snbr/onlinehelp/cn/remote_photography_with_live_view_17.html)。

**索尼 A7M5**

1. 机身选择「MENU → 网络 → 连接/遥控拍摄 → 智能手机连接」，按提示开启 Bluetooth。
2. 光屿选索尼，点「打开 Creators’ App」。首次按提示添加相机并核对配对信息。
3. 在 Creators’ App 的「相机」页点「遥控拍摄」，同意建立 Wi-Fi 连接。光屿本版未提供索尼的内置取景流。若需要边拍边传，另用[索尼 FTP 配置](wireless.md)。

详见[索尼智能手机连接](https://helpguide.sony.net/ilc/2540/v1/zh-cn/contents/202h_register_smartphone.html)和[将智能手机用作遥控器](https://helpguide.sony.net/ilc/2540/v1/zh-cn/contents/201h_use_smartphone_as_remote.html)。

## 光屿内直接取景与按快门（Z50II 实验功能）

这条路径使用局域网 PTP/IP，**无需蓝牙**。机身一次只能保持一类连接，先断开 FTP、尼享和其他遥控软件。PTP/IP 本身为明文，限自己的加密热点或可信私人局域网。请使用单张拍摄和普通快门速度，避免连拍、B 门、T 门和录像。

1. 在机身「网络 → 连接到计算机 → 连接类型」选择「照相机控制」。进入「网络设定 → 创建配置文件 → 直接连接到计算机」，按相机屏幕显示的 SSID 和密码连接手机或平板，保留无互联网的 Wi-Fi。若使用自己的无线路由器，把机身和光屿接入同一可互访的私有 IPv4 网段。
2. 光屿「遥控拍摄」选择「尼康 Z50II」，在「光屿直连取景」里填写机身 IP。只有相机自己开热点时才可尝试「填入热点网关」。不要把红米热点网关当作机身 IP。使用路由器时可从机身网络信息或路由器客户端列表确认。
3. 首次保留「请求机身配对」，点「连接实时取景」。若机身返回配对码，核对机身和光屿显示的四位数字。仅在一致时确认，按机身提示完成。若已有同一台光屿的配置，可取消勾选尝试重连。系统重新安装或清除数据后可能需要重新配对。
4. 等第一帧出现再拍摄。可开关构图网格，设置立即、2 秒或 10 秒快门。倒计时中再次点快门即可取消。机身能力允许时可以勾选「拍前自动对焦」。画面过期时快门禁用，收到新帧后恢复。
5. 如机身支持新照片事件和原图读取，可勾选「拍后回传 JPEG」。光屿在本次快门前清理旧事件，按新照片事件读取 JPEG，保存至私密相册，不遍历整张卡。分段读取上限 64 MiB，仅支持整张读取时上限 8 MiB。RAW+JPEG 时保留机内 RAW。传图期间取景短暂停顿。若机身在确认本次快门后先报告忙碌，再报告取景已停止，光屿会尝试重启一次取景。若取景仍未恢复，请检查机身并重新连接。
6. 「已接收指令」只表示机身响应。若信号不稳、无法合焦或未回传，请先检查卡上是否有成片，再决定是否重拍。光屿不会自动补发快门。点「结束遥控」、退到后台、关闭页面或满 30 分钟会断开。
7. 如机身只接受 Wireless Transmitter Utility、未公布所需指令、取景帧格式不兼容或配对失败，可改用上述官方流程。不要向陌生设备确认配对。

机身设置参见[连接到计算机](https://onlinemanual.nikonimglib.com/z50II/zh-cn/09-09-06.html)和[尼康无线局域网连接步骤](https://onlinemanual.nikonimglib.com/z50II/zh-cn/25-03.html)。厂商说明针对其电脑软件。光屿的互操作实现参考 [CIPA PTP/IP 规范](https://www.cipa.jp/std/documents/e/DC-X005.pdf)和 OpenZCine 的[机型能力](https://opencapture.org/openzcine/docs/devices/)、[连接顺序](https://opencapture.org/openzcine/docs/protocol/connection/)、[取景帧格式](https://opencapture.org/openzcine/docs/protocol/live-view/)及[指令表](https://opencapture.org/openzcine/docs/protocol/commands/)。这些资料不能替代具体机身和固件验证。

## Z50II 拍摄后无线传图（FTP 实验兼容）

[尼康 FTP 指南](https://onlinemanual.nikonimglib.com/z50II/zh-cn/25-04.html)明确说明不支持运行第三方软件的 FTP 服务器。请先试传一张。**务必在机身关闭「上传后删除」**。普通 FTP 为明文，请勿在展馆公共 Wi-Fi 使用。

1. 红米开带密码的私人热点，三星平板和相机连接它。若热点禁止客户端互访，可换私人路由器。请先结束遥控。
2. 平板「无线传图 → 相机传图 → 尼康 Z50II」，选择本机地址和私密相册，阅读明文风险并点「开启相机接收」。
3. 机身「网络 → 连接到 FTP 服务器 → 网络设定 → 创建配置文件」，搜索同一热点，自动取得 IP。服务器类型选 FTP，主机名填光屿显示的地址，端口填 2121。选择输入用户名，用户填 gy，密码填当次 10 位临时密码（保留开头的 0），目标选主文件夹。
4. 编辑网络配置文件的 FTP 设定，开启 PASV 模式，关闭匿名登录与代理。传输使用 TCP 2121 和 32768 至 61000 范围内的被动数据端口，无需公网端口转发。
5. 机身「选项」关闭「上传后删除」，将「上传 RAW+JPEG 为」设为仅 JPEG。配置文件名变绿后，从播放画面选择一张 JPEG 上传，确认光屿入库后再开「自动上传」。请参阅[尼康 FTP 选项](https://onlinemanual.nikonimglib.com/z50II/zh-cn/09-09-07.html)。
6. 保持光屿在前台，结束时先断开机身 FTP，再关闭光屿接收。密码每次开启时变化。若机身拒绝第三方 FTP，可改用尼享下载到手机后从光屿「导入」，或试用光屿直连遥控的单张 JPEG 回传。

## 验证范围

原生协议通过本机 TCP 双通道模拟机身及 Java 测试验证，覆盖配对确认、拒绝不匹配的机型、取景帧拆包、按一次快门、未收到确认时不重发、结束连接、取回新 JPEG 和被动 FTP 连传。界面通过模拟 Android 桥、真实浏览器存储和 APK 内置资源验证。预览图中的相机画面是本地测试素材，应用不会在连接失败时播放模拟画面。

尚未验证实体 Z50II、A7M5、红米、三星平板以及不同地区厂商应用的系统跳转、Wi-Fi 切换、配对、取景帧率和快门响应。建议正式拍摄前先在自己的环境试用并检查存储卡。

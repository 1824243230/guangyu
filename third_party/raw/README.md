# 光屿 RAW 解码和 JPEG 编码

本目录保存离线模块的完整构建输入。首次导入 RAW 时，应用会在独立 Worker 中运行本地解码器。没有照片上传或引擎下载。此模块使用相机白平衡，解码传感器数据，按拍摄方向生成 sRGB 像素。预览与全分辨率导出各自从原片读取。滤镜按 8 位通道处理。JPEG 按行编码，输出分块交给浏览器 Blob 存储。

## 构建

在 Emscripten 3.1.74 环境中从项目根目录运行 `bash scripts/build-raw.sh`。脚本用 `inputs.sha256` 验证压缩包，临时解压到独立目录并生成 `web/vendor/raw/decoder.js` 和 `web/vendor/raw/jpeg.js`。两份模块都内嵌 Wasm。常规 APK 构建直接使用这两份文件。项目源码包包含以下各上游源码和构建脚本。

- [LibRaw](https://github.com/LibRaw/LibRaw/tree/b2065d21f2fa40c732d7b2eccb04ddf097366659) 使用 0.23.0 Snapshot 202611，源码归档 `libraw-b2065d2.tar.gz`。本项目使用 [CDDL 1.0](../../web/vendor/raw/LICENSE.CDDL) 分发 LibRaw 及 `decoder.cpp`。版权说明见 [COPYRIGHT](../../web/vendor/raw/COPYRIGHT)。解码器的构建选项包括 USE_JPEG 和 USE_ZLIB，不包含 Adobe DNG SDK 或厂商专用 SDK。
- [Independent JPEG Group 9f](https://www.ijg.org/files/jpegsrc.v9f.tar.gz) 使用未修改的源码和自带的 jconfig.txt，附 [IJG 原始声明](../../web/vendor/raw/IJG-README.txt)。This software is based in part on the work of the Independent JPEG Group.
- [zlib 1.3.1](https://zlib.net/fossils/zlib-1.3.1.tar.gz) 使用未修改的源码，附 [许可文本](../../web/vendor/raw/zlib-LICENSE.txt)。
- `encode.c` 是光屿的 JPEG 分块写入接口。上游源码包不含光屿的改动，新增接口单独提供。

## 检查

运行 `node scripts/verify-raw.mjs`，使用没有内嵌预览的合成 DNG 检查 APK 资源。可在命令后追加本地 ARW、NEF 等文件路径。脚本比对原片字节、解码尺寸、调色后的像素变化和 JPEG 写入字节数，退出时移除临时文件。仓库不包含相机评测原片或用户照片。

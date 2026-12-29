# 光屿的 G’MIC 离线引擎

本目录是 `web/vendor/gmic/engine.js` 的对应源码。G’MIC 和 CImg 的版权归 David Tschumperlé 及贡献者所有。本模块采用 [CeCILL-C 1.0](../../web/vendor/gmic/CeCILL-C.txt)，授权和有限担保说明见 [NOTICE](../../web/vendor/gmic/NOTICE.txt)。授权适用范围包括此处的集成代码。

- `greyc-4.1.1.tar.gz` 保存 [GreycLab/gmic v.4.1.1](https://github.com/GreycLab/gmic/tree/v.4.1.1/src) 的 gmic.cpp、gmic.h 和 gmic_stdlib.gmic，以及 [GreycLab/CImg v.4.1.1](https://github.com/GreycLab/CImg/blob/v.4.1.1/CImg.h) 的 CImg.h。原文件保持不变，解包后通过 inputs.sha256 核对。
- `extract.py` 选出所需的标准库命令，例如 unsharp、luminance、sepia 和 pixelate。脚本在临时目录裁剪 gmic.cpp 中的桌面命令分发代码，避免编译无关的摄像头、网络和文件输出命令。解释器关闭默认命令包，使用固定调用。构建占位头文件替代未使用的社区脚本数据。
- `creative.cpp` 将 RGBA 转换成平面图像，调用 libgmic，再对描边、网点、色彩和颗粒进行合成。接口只接受像素缓冲区、尺寸、坐标和编号。预设和备份只记录滤镜标识和强度，无法传入命令文本。
- 采用 Emscripten 3.1.74 和 Python 3。激活 emsdk 后，从项目根目录运行 `bash scripts/build-gmic.sh`。再运行 `node scripts/gmic-previews.mjs`，用同一张随包示例图重新生成缩略图。使用仓库自带引擎时，构建 Android 安装包不需要安装 Emscripten。

# @local/image-format-fix

Repairs image uploads whose declared MIME type contradicts their bytes.

- Supported image with a wrong declaration (JPEG named `.png`): relabel only, bytes unchanged.
- Unsupported but browser-decodable image (BMP, AVIF): re-encode to PNG.
- Anything else: passed through unchanged.

Client-only plugin; it decorates the browser `fileUpload` service and restores it on disposal.

## 安装与使用

1. 下载或克隆本仓库：`git clone https://github.com/hucw999/dsh-image-format-fix.git`。
2. 在 DeepSeek Harness 中安装本地插件包，目标填写克隆目录的绝对路径；如果使用助手的 `plugin_manager` 工具，操作为 `install_bundle`，`target` 为该路径。
3. 安装后若未立即生效，刷新窗口，再用 `Cmd+V`（Windows/Linux 上为 `Ctrl+V`）粘贴图片，或将图片拖入输入框。发送时仍需选择支持图片输入的模型。

插件只处理已被输入框识别为图片、且走 `uploadImage` 的附件。更多说明见[使用细节与限制](docs/DETAIL.md)。

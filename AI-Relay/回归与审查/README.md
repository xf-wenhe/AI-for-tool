# AI-Relay · 回归与审查 R6.7

在本机查看 Git 变更，选择文件交给一个或多个模型审查，或独立运行 Flutter 回归测试。

## 打开应用

- macOS 本机已有构建时，打开 `Release/AI-Relay.app`。它依赖构建时的 Python 和 Qt 环境。换机可先用通用包。
- Windows 在本目录运行 `py -3 .\Release\AI-Relay-Review.pyz`。
- macOS / Linux 在本目录运行 `python3 ./Release/AI-Relay-Review.pyz`。

通用包需要 Python 3.11+、PySide6 和 Git。初次安装、桌面图标和平台依赖见[完整使用指南](源码/README.md)。

## 第一次审查

1. 选择 Git 仓库。模型审查优先使用本机 `ocr delegate`；未安装 OCR 时自动改用当前线路模型审查所选文件。
2. 使用已登录的 Codex、Claude Code，或点「API Key 直连」选择 CC Switch 供应商或手动填写。
3. 选模型和推理强度，点「测试连接」。测试会发一条短消息，可能计费。通过后确认目标线路已启用。
4. 在「变更清单」勾选文件，点「本地预览」，逐批核对「发送内容」和启用线路。
5. 点「派发审查」。在「审查结果」检查各线路的失败、排除和未覆盖项。

只跑 Flutter 时，直接进入「回归测试」选择测试范围，无需配置模型。

应用左侧「使用说明」可搜索全文。只有发行包时，也可用启动命令追加 `--guide` 查看指南。

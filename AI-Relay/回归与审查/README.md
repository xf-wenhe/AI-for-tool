# AI Relay · 回归与审查

日常使用只打开 `Release/AI-Relay-Review.pyz`。这是同一份可校验的 Python 应用包，不是免安装 Python 的独立 EXE。Windows、macOS、Linux 使用相同的 Release 文件，不需要复制源码。

- **Windows：** 已安装兼容 Python 和 Qt 且关联了 `.pyz` 时，双击即可。在 PowerShell 从本目录运行：`py -3 .\Release\AI-Relay-Review.pyz`。
- **macOS / Linux：** 在有桌面的系统上运行 `python3 ./Release/AI-Relay-Review.pyz`。若依赖安装在虚拟环境，请用该环境的 Python。
- **指定仓库：** 在命令末尾追加 Git 工作区路径并加引号。只查看包是否完整：追加 `--check`（不会导入 Qt，不等于界面验收）。
- **依赖与使用：** 见 [源码/README.md](源码/README.md)。单独携带 Release 时也可用 `--guide` 读取同一指南。

`源码/` 是唯一维护的源码树。Release 内包含运行所需内容，不展开成第二份可修改的项目；构建命令见指南。

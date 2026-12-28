# AI Relay · 回归与审查 R6.2

AI Relay 是本机 Git 变更核对、模型审查与 Flutter 回归工具。平时启动单一文件 `Release/AI-Relay-Review.pyz`，开发时修改 `源码/`。双击、选择项目并不等于授权向模型发送代码；执行“派发审查”才会按所选文件和启用线路发送。

## 启动

需要 Python 3.11 或更新的兼容解释器、PySide6 Essentials 6.10.3、系统图形会话和 Git。没有 Python/Qt 的机器不能直接运行此包。只有 Flutter 回归需要 Flutter；只有相应 CLI 线路需要供应商 CLI、账号及其运行环境。

Windows 已为 .pyz 建立 Python 文件关联且该解释器能导入 Qt 时可直接双击。否则从命令行选定解释器。macOS / Linux 从终端启动，不假定 Finder 或 Linux 文件管理器配置过 Python 文件关联。如在虚拟环境安装依赖，后续始终用该环境的解释器；系统文件关联不一定使用它。

从项目根目录开始，以下命令可在用户目录创建独立虚拟环境，不需管理员权限：

Windows PowerShell：

```powershell
py -3 -m venv "$env:USERPROFILE\.venvs\ai-relay"
$python = "$env:USERPROFILE\.venvs\ai-relay\Scripts\python.exe"
& $python -m pip install -r ".\源码\tools\standalone\requirements.txt"
& $python ".\Release\AI-Relay-Review.pyz"
```

macOS / Linux：

```sh
python3 -m venv "$HOME/.venvs/ai-relay"
"$HOME/.venvs/ai-relay/bin/python" -m pip install -r "./源码/tools/standalone/requirements.txt"
"$HOME/.venvs/ai-relay/bin/python" "./Release/AI-Relay-Review.pyz"
```

只有发行文件时，使用同一个 Python 运行 `AI-Relay-Review.pyz --requirements` 查看精确依赖。按自己的平台安装；Windows 私有依赖不适用于 macOS/Linux。不要下载“通用 DLL”或直接改动系统 Python。Linux 若系统缺少 venv、Qt 的图形后端或桌面会话，请按发行版补齐。无桌面服务器不是交互式 GUI 环境。

可把带空格的 Git 工作区路径作为第一个参数（用引号包住）。终端从自己的 Git 工作区启动时会使用该工作区；从发行包所在目录双击或没有可用项目时会请你选择，不会默认打开开发者电脑上的工程。可在主窗口切换项目。其他命令：`--check` 仅核对包内文件完整性，不认证发布者、不装依赖、不联网；`--guide` 显示本指南；`--requirements` 打印依赖列表。为运行已有助手和打开本地帮助，程序每次会把经过校验的运行文件释放到当前用户临时目录，正常退出后清理。这不是第二份需要维护的源码。

## 复核 Git 变更

1. 打开正确的 Git 工作区，选择未提交变更或最近提交。选中文件，先查看“变更清单”“本地预览”和“发送内容”。这些操作不会派发模型审查。
2. 双击文件打开左右对比：左侧是提交基线，不是暂存区。可编辑的普通 UTF-8 工作区文件在右侧修改；可按选中差异采用左侧/右侧，撤销后再保存。保存修改工作区，不替你暂存、提交或推送；只读快照或不安全的文件不可编辑。 在 macOS/Linux 上，若属主、权限、ACL 或扩展属性等不能确保无损保留，编辑器将保持只读或拒绝保存，不会移除这些信息。
3. 检查所有启用的线路和要分享的范围，再点“派发审查”。选择不同供应商会分别发送、可能分别计费。请求一旦交给服务，取消不能撤回。敏感文件名、部分疑似凭证或过大补丁会跳过；这不代替人工核对。
4. 读“审查结果”时区分已审文件、失败和未覆盖项。不可把部分成功当作全部通过。结果是模型意见，不会自动修复代码；运行记录可查看各线路实际回报、详细原因及历史复验。

## 线路和登录

启动时检查 PATH 和常见安装位置中的 Codex CLI，按审查所需参数和功能筛选，再选择版本号最高的可用项。线路提示显示版本与路径。升级后请重启。登录、检测和派发共用同一入口。启动只检查本机 CLI 授权状态。Codex、Claude Code 或直连线路需要点击「测试连接」才能验证，测试会发送固定短句，可能计费。切换模型、推理强度或重启后需重新测试。获取模型只查目录，目录失败时仍可手填模型测试。授权按钮调用官方 CLI 登录流程，授权后仍需测试。

- **API 直连**：可选择 OpenAI Responses / Chat Completions、Anthropic Messages 或 Gemini 原生协议。基础地址与密钥由用户提供；连接第三方会将获准发送的内容交给该第三方。手填密钥存入 macOS 钥匙串、Windows 凭据管理器（依赖 pywin32）或 Linux Secret Service（需安装 libsecret 的 secret-tool 并解锁桌面密钥环）。凭据库不可用时停止保存并保留表单，配置文件不写入密钥。移除线路不删除系统凭据。CC Switch 供应商以只读方式引用，修改供应商后重新打开应用。Anthropic 官方地址默认使用 x-api-key，其他地址默认 Bearer，也可手动指定。额度/模型能力以服务实际返回为准。
- **CLI**：选择已安装并支持当前平台的命令行工具，并在该工具内完成登录。Qoder、WorkBuddy、CodeBuddy 等相互独立；桌面登录不代表 CLI 已登录。某个厂商在当前系统没有发布对应 CLI、未安装、未登录或未返回模型，不会冒充可用，也不能以其他厂商替代。没有可用的自动登录入口时，根据提示在终端完成后重试。不要把令牌写进项目。
- **桌面客户端**：Windows 的自动交接还取决于可识别的客户端界面、可用桌面和 Windows 组件。自动派发期间不要切换焦点，停在未识别/状态不明时不要重复发送。macOS/Linux 不使用 Windows 桌面自动粘贴/点击，可用手动交接或独立的可用 CLI/API；手动交接按界面给出的批号导入对应回复。不同系统不保证相同的供应商覆盖。
- 新增、启用线路与真正派发是不同动作。需要查看本批费用、原文和模型时，以实际线路状态为准；未知型号或失败都不是成功。“查额度”仅在选定的线路间请求额度，并不发送 Git 补丁。

## Flutter 回归和运行记录

“回归测试”对可信项目运行测试代码。可选择自动匹配、全量或上次失败；匹配不到、没有测试事件、执行失败或内容变更都不应作为通过证据。需要 Git、Flutter 和已经初始化依赖的 Flutter 项目；不会替你安装项目依赖。监听开启后，在当前窗口存续期间可能反复执行测试。模型审查与回归分别触发。

程序、报告和工程分开。Windows 使用 `%LOCALAPPDATA%\AI-Relay`；macOS 使用 `~/Library/Application Support/AI-Relay`；Linux 使用 `$XDG_DATA_HOME/AI-Relay`（默认 `~/.local/share/AI-Relay`）。报告可能含私有路径、诊断、审查意见。更新发行文件无须删除历史和配置；打包时不会收集它们。

## 重新构建

在 `源码` 目录执行以下命令。输出路径必须是尚不存在的文件。

```sh
python3 -B tools/standalone/build_standalone.py --output ../Release/AI-Relay-Review-new.pyz
python3 -B ../Release/AI-Relay-Review-new.pyz --check
```

Windows 可将 `python3` 换成 `py -3`。验证通过后，用新包替换 `Release/AI-Relay-Review.pyz`。省略 `--output` 只执行内置自检。相邻“会话接力”仍可调用 `源码/studio.py`。

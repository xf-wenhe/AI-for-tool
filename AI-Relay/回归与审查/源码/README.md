# AI-Relay · 回归与审查 R6.7

## 快速开始

已有安装时，在 macOS 打开 AI-Relay.app，Windows 或 Linux 使用 AI-Relay 快捷入口。打开后选择 Git 工作区。点顶部项目名称可切换仓库。

第一次审查建议只启用一条线路，先勾选一个不含敏感信息的小文件。

1. 在「模型审查」选择 Codex 或 Claude Code，或从左侧「API Key 直连」添加供应商。
2. 选模型和推理强度，点「测试连接」。看到绿色「已连接」或「连接成功」后，确认主界面开关已打开。
3. 在「变更清单」勾选文件，点「本地预览」，再看「发送内容」。
4. 核对每条启用线路的目标及补丁，点「派发审查」。完成后查看「审查结果」里的覆盖率和失败原因。
5. 需要保留模型与线路选择时点「保存配置」。测试通过的线路会自动保存，再次启动保持启用，无需重复测试。

只运行 Flutter 测试可直接看第 5 节。左侧「使用说明」支持 Ctrl+F 或 ⌘F 查找，Enter 下一处，Shift+Enter 上一处。遇到问题可搜索「401」「待验证」「密钥」「未覆盖」。

## 哪些操作会发送内容

- 选择仓库、查看差异、本地预览不会把补丁发给模型。启动时会读取本机配置并检查 CLI 状态。
- 「获取模型」向目标服务查询目录，需要凭据。「查额度」会先保存线路配置，再查询已启用线路可提供的账号或额度信息。两者都不发送项目补丁。
- 「测试连接」发送固定短句 Reply only with OK.，可能计费。程序检查响应是否符合预期，不带项目代码。仅切换供应商、输入地址或完成登录不会触发模型实测。
- 「派发审查」把选定的补丁和审查规则交给每条启用线路。多条线路、多批次可能产生多次费用。取消只能停止后续工作，已发出的内容无法撤回。
- 本地预览只计算勾选文件的内容指纹，仍检查 Git 分支、提交、冲突、变更清单和子模块。点「取消任务」可中止准备。
- 审查进度按线路统计成功、失败、超时和等待。最多同时执行两路，排队计入等待。每路从启动起独立计时，全部批次共用 480 秒上限，接口可能更早超时。全部批次返回有效回复才算成功，文件覆盖另行核对。点「合并已返回结果并取消其余任务」可保留已返回批次，停止未完成的本地请求和本次启动的审查子进程。提前合并的报告会标记覆盖不完整。已发送的远程请求仍可能计费。
- 「运行测试」会在本机执行项目代码。仅在可信仓库使用，测试本身也可能访问网络。

## 1. 安装与启动

需要 Python 3.11 或更新的兼容解释器、PySide6 Essentials 6.10.3、系统图形会话和 Git。没有 Python/Qt 的机器不能直接运行此包。只有 Flutter 回归需要 Flutter；只有相应 CLI 线路需要供应商 CLI、账号及其运行环境。

Windows 已为 .pyz 建立 Python 文件关联且该解释器能导入 Qt 时可直接双击。否则从命令行选定解释器。macOS / Linux 从终端启动，不假定 Finder 或 Linux 文件管理器配置过 Python 文件关联。如在虚拟环境安装依赖，后续始终用该环境的解释器；系统文件关联不一定使用它。

从含有 Release 和 源码 两个目录的「回归与审查」目录开始，以下命令可在用户目录创建独立虚拟环境，不需管理员权限：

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

### 模型审查的额外依赖

本地预览与审查使用 Open Code Review（OCR）选取文件、读取规则。可在终端检查：

```sh
git --version
ocr delegate --help
```

缺少 OCR 时不会中断：程序跳过本地文件筛选与规则提取，把 Git 变更清单直接交给当前启用的线路模型判断。需要 OCR 的筛选与规则时，使用已安装的 npm 执行 `npm install -g @alibaba-group/open-code-review`，再检查帮助里是否包含 preview 和 rule。重启 AI-Relay 让新路径生效。模型由选定线路调用，OCR 无需单独配置模型密钥。

### 桌面图标和快捷方式

以下命令仍从「回归与审查」目录执行。使用前面安装 Qt 的解释器。

Windows PowerShell，创建桌面和开始菜单快捷方式：

```powershell
& "$env:USERPROFILE\.venvs\ai-relay\Scripts\python.exe" ".\Release\AI-Relay-Review.pyz" --install-desktop
```

Linux，注册当前用户应用菜单：

```sh
"$HOME/.venvs/ai-relay/bin/python" ./Release/AI-Relay-Review.pyz --install-desktop
```

移动通用包或更换虚拟环境后重新执行。直接双击 .pyz 时，文件管理器可能显示 Python 图标。macOS 想在 Finder 和 Dock 显示 AI-Relay 名称与图标，请打开 .app。只有通用包也可以正常使用，构建 .app 见第 8 节。

## 2. 选择和验证线路

### 使用本机 Codex 或 Claude Code

1. 安装对应官方 CLI。在终端可用 `codex login status` 或 `claude auth status --json` 核对账号状态。无需把输出粘贴到报告或聊天中。
2. 在「模型审查」选择工具。没有空行时点「添加审查」。AI-Relay 检查 PATH 和常见安装位置，按必需参数与功能筛选 Codex CLI，再选择兼容候选中版本号最高的一项。悬停线路提示可查看完整路径。更新 CLI 后重启。
3. 已有有效登录时直接选模型。提示「需要授权」时点「授权」，按官方流程登录。若浏览器没有打开，在终端运行对应的 `codex login` 或 `claude auth login`，重启后核对。Claude Code 提示其他凭据时，先确认是否使用了中转配置。
4. 例如，账号有权访问时，选择 Codex、`gpt-6-luna`、`low`。点「测试连接」，通过后自动启用。模型目录显示某个名称，并不保证当前账号有使用权限。

### 开关与状态

- 「已授权 · 待验证」表示本机能识别账号，尚未验证该模型。点击关闭的开关，选择「测试连接并启用」。点「取消」不会测试。
- 「已连接」表示当前配置通过实测。已验证的线路可直接开关；通过测试后自动保存，重启后保持已验证和启用状态。切换模型、推理强度或线路后需要重新测试。
- 「连接失败」时先查看提示，核对地址、凭据和模型。主界面文字过长可悬停查看，直连弹窗可选中错误文字复制。排查见第 7 节。
- 直连弹窗测试通过后仍需点「添加线路」。也可先添加，再在主界面测试。点行尾「…」可复制或移除线路。修改后点「保存配置」。

### 其他接入方式

- **CLI**：选择已安装并支持当前平台的命令行工具，并在该工具内完成登录。Qoder、WorkBuddy、CodeBuddy 等相互独立；桌面登录不代表 CLI 已登录。某个厂商在当前系统没有发布对应 CLI、未安装、未登录或未返回模型，不会冒充可用，也不能以其他厂商替代。没有可用的自动登录入口时，根据提示在终端完成后重试。不要把令牌写进项目。
- **桌面客户端**：Windows 的自动交接还取决于可识别的客户端界面、可用桌面和 Windows 组件。自动派发期间不要切换焦点，停在未识别/状态不明时不要重复发送。macOS/Linux 不使用 Windows 桌面自动粘贴/点击，可用手动交接或独立的可用 CLI/API；手动交接按界面给出的批号导入对应回复。不同系统不保证相同的供应商覆盖。
- 新增、启用线路与真正派发是不同动作。需要查看本批费用、原文和模型时，以实际线路状态为准；未知型号或失败都不是成功。“查额度”仅在选定的线路间请求额度，并不发送 Git 补丁。

## 3. API Key 直连

### 从 CC Switch 引用 Oray

1. 点「API Key 直连」，在「配置来源」选择 CC Switch 中的 Oray。供应商必须已在本机配置并具备可直连凭据。
2. 核对自动填入的地址、协议、认证方式和模型。引用的地址与密钥不可直接修改。AI-Relay 只读使用原配置，不切换 CC Switch 当前供应商，也不把密钥复制到手填线路。
3. 以 Claude Code 的 Oray 配置为例，若原配置使用 ANTHROPIC_AUTH_TOKEN，核对 Anthropic Messages、Bearer 和 `deepseek/deepseek-flash`。使用其他接口时以该供应商给出的协议为准。
4. 点「测试连接」，确认绿色成功提示和耗时，再点「添加线路」。CC Switch 配置变更后重启 AI-Relay，重新选择并验证。

### Claude Code 能用，直连提示 unauthorized client detected

来自 CC Switch 的 Claude Code 供应商提供三种接入方式。更换接入方式后需重新测试，各线路独立保存。

- 「独立 Claude Code（不切换供应商）」在独立临时目录启动 Claude Code CLI。每次请求分配本机回环端口和临时凭据，由 AI-Relay 只读核对选定的 CC Switch 配置，转换消息并向该供应商发送。无需 CC Switch 当前选中此项，也不要求启用其代理。仅支持单轮文本审查，禁用工具，不转发 CLI 的系统上下文。需要支持 --bare 的 Claude Code 和可用的本机回环网络。
- 「API 直连」由 AI-Relay 直接按上游协议请求供应商，不需要 Claude Code。部分供应商限制客户端。
- 「Claude Code → CC Switch 本机代理」使用现有 CC Switch 本机代理。仅此模式要求活动供应商一致且关闭自动故障转移。请求中请勿切换配置，CC Switch 自身可能重试。

使用 AgentRouter 时，点「API Key 直连」，选择「CC Switch · agent router · CC」，确认「独立 Claude Code（不切换供应商）」、OpenAI Responses 和 deepseek-v4.1-flash，点击「测试连接」。通过后添加线路。旧的直连或本机代理线路不会自动迁移，请停用不需要的重复线路。程序不会自动改用其他供应商或切换 CC Switch。若供应商仍拒绝客户端，请核对服务端的接入权限。

### 手动添加官方、中转或自建服务

1. 配置来源选「手动填写」。先确定上游协议。相同的模型名可能由不同协议提供，不能只看名称判断。
2. 填基础地址。官方 OpenAI 示例为 `https://api.openai.com/v1`，Anthropic 示例为 `https://api.anthropic.com/v1`。中转站请换成供应商自己的地址。支持 HTTPS，本机回环可用 HTTP。不要在 URL 填密钥、查询参数或完整请求接口。
3. 输入 API Key。「显示密钥」可临时查看，分享屏幕前点「隐藏密钥」。修改地址会保留手填密钥。点「获取模型」或「测试连接」前再次核对域名，避免把密钥发往错误服务。
4. 点「获取模型」后展开模型下拉框，或直接输入完整模型 ID。目录请求失败时仍可手填并测试实际调用。
5. 推理强度选「默认」时不传强度。供应商明确支持时才勾选「按供应商说明手动指定强度」。若被拒绝，改回默认后手动重新测试。
6. 点「测试连接」。成功后点「添加线路」，密钥保存位置见第 6 节。

### 协议与鉴权速查

以下路径按基础地址以 /v1 结尾举例。不要把接口后缀再填入基础地址。

- OpenAI Responses 使用 /responses，鉴权为 Bearer。
- OpenAI Chat Completions 使用 /chat/completions，鉴权为 Bearer。
- Anthropic Messages 使用 /messages。自动匹配时官方域名使用 x-api-key，第三方地址使用 Bearer。可在「鉴权方式」手动切换。ANTHROPIC_API_KEY 通常对应 x-api-key，ANTHROPIC_AUTH_TOKEN 对应 Bearer。
- Gemini 原生使用 x-goog-api-key。按供应商要求填写版本路径，例如 /v1beta。模型可输入不带 models/ 的 ID。

## 4. 复核 Git 变更

1. 打开正确的 Git 工作区，选择「未提交改动」或「最近提交」。选中文件，先查看“变更清单”“本地预览”和“发送内容”。这些操作不会派发模型审查。
2. 双击文件打开左右对比：左侧是提交基线，不是暂存区。可编辑的普通 UTF-8 工作区文件在右侧修改；可按选中差异采用左侧/右侧，撤销后再保存。保存修改工作区，不替你暂存、提交或推送；只读快照或不安全的文件不可编辑。 在 macOS/Linux 上，若属主、权限、ACL 或扩展属性等不能确保无损保留，编辑器将保持只读或拒绝保存，不会移除这些信息。
3. 检查所有启用的线路和要分享的范围，再点“派发审查”。选择不同供应商会分别发送、可能分别计费。请求一旦交给服务，取消不能撤回。敏感文件名、部分疑似凭证或过大补丁会跳过；这不代替人工核对。
4. 读“审查结果”时区分已审文件、失败和未覆盖项。不可把部分成功当作全部通过。结果是模型意见，不会自动修复代码；运行记录可查看各线路实际回报、详细原因及历史复验。

### 如何核对审查规则和技能

「本地预览」后打开「发送内容」，选择线路和批次。将鼠标停在线路选择框上查看匹配说明，勾选「查看原文」核对实际发送的检查项、rules 和 patches。不同批次是否含 Dart 文件会影响匹配结果。

- OCR 规则。程序通过 ocr delegate preview 和 rule 取得文件范围与规则。系统规则、项目规则均保留正文。未检测到 OCR 时改用 Git 变更清单和内置默认规则，由当前模型判断。
- 所有线路共享同一批次的技能快照，包括 CLI、桌面交接、CC Switch 和手动 API。派发时会将匹配到的 SKILL.md 全文连同审查请求送给启用的供应商。技能可能包含内部规范，发送前请在「查看原文」中核对。测试连接不发送技能。
- 从项目根目录开始，再查用户主目录。每级检查 .agents、.codex、.claude、.qoder、.workbuddy、.codebuddy、.orayui2 中的 skills/技能名/SKILL.md。用户级尊重 CODEX_HOME、CLAUDE_CONFIG_DIR 和 QODER_CONFIG_DIR。
- 匹配 open-code-review-delegate、code-review、review、second-review、review-recheck、open-code-review。含 Dart 文件的批次也加载 flutter-code-review。例如项目级 .agents/skills/code-review/SKILL.md。内容相同只发一次，内容不同则全部附上，并要求模型以项目规范优先。
- 只读取普通 UTF-8 文本，不跟随符号链接，不执行技能脚本。单文件超过 256 KiB、合计超过 512 KiB 或发现疑似凭据时阻止发送，不截断。修改规范后重新生成本地预览。

### 客户端手动交接

按当前批次复制消息，切换到对应客户端发送。收到回复后复制完整结果，回到 AI-Relay 点「从剪贴板导入回复」。保留批次编号，不混用不同线路或批次的回复。无法完成时可「跳过本批」或「取消整次审查」，随后核对未覆盖项。

## 5. Flutter 回归

在可信的 Flutter 项目根目录运行。需要 flutter 命令、pubspec.yaml、已初始化的 .dart_tool/package_config.json 和 test 目录中的测试文件。应用使用 flutter test --no-pub --machine --concurrency=4，不会自动安装依赖。

进入「回归测试」，选「测试范围」，点「运行测试」。范围按文件选择，与模型审查勾选的文件独立。

- 自动匹配优先看未提交改动，干净工作区改看最近提交。根据文件名及引用匹配测试。没有匹配时请手动选范围。
- 全部 Flutter 测试运行 test 目录。适合改动跨模块或自动匹配不足的情况。
- 上次失败重跑当前仓库和分支最近一次有效记录中失败用例所在的测试文件。找不到文件时改选原测试集。
- Phone Mode、信号与裁剪恢复按项目特定的测试文件名前缀筛选，其他项目可能没有匹配项。

勾选「监听变化，自动回归」会在当前窗口内随改动重复运行。取消勾选可停止监听。没有测试事件、执行失败、测试集为空或报告已过期都不能算通过。

## 6. 配置、凭据和报告

「运行记录」按仓库路径和分支区分。点「打开报告」查看内容。「报告目录」打开当前报告所在目录，尚未选中报告时打开报告根目录。报告可能含私有路径、诊断和审查意见，外发前请检查。

应用数据位置：

- macOS 使用 ~/Library/Application Support/AI-Relay
- Windows 使用 %LOCALAPPDATA%\AI-Relay
- Linux 使用 $XDG_DATA_HOME/AI-Relay，未指定时使用 ~/.local/share/AI-Relay

reviewers.json 保存线路设置和凭据引用。reports 下保存审查与回归记录。更新应用无需清空这些文件。手动密钥按平台存入 macOS 钥匙串、Windows 凭据管理器（依赖 pywin32）或 Linux Secret Service（需要 secret-tool 和已解锁的密钥环）。CC Switch 的凭据继续由原配置管理。

需要重置时，先退出所有窗口并备份。只重置线路可将 reviewers.json 移出数据目录；只重置历史可将 reports 移出。移除线路不会清除系统凭据。若需彻底清除手填密钥，在系统凭据管理工具中核对 AI-Relay.Review 和对应编号。保留其他应用的凭据。重置后自动发现的本机工具仍可能显示。

## 7. 常见问题

- 线路开关关闭。点开关并确认「测试连接并启用」。直连弹窗未关闭时，先添加线路或取消，才能操作主界面。
- HTTP 401 或 403。核对密钥所属服务、目标域名、Bearer 或 x-api-key，以及模型访问权限。不要把中转密钥发到官方默认地址。
- HTTP 404。核对协议、路径前缀、版本和模型 ID。目录接口不可用时仍可手填模型。
- HTTP 429。检查供应商额度或速率限制。不要反复点击测试。
- unauthorized client detected 表示供应商拒绝当前客户端。请向供应商核对账号是否允许 AI-Relay 直连。程序不会伪装客户端或更换供应商。
- 测试连接的 HTTP 输出上限为 512 个 token。Anthropic 兼容接口返回 max_tokens 时，已有符合要求的 OK 文本仍可通过。只有推理内容或没有可验证答案时，请查看结束原因并尝试降低推理强度。正式审查首次输出达到上限时，会以更大的输出上限自动重试一次；仍被截断则拒绝该结果。
- Chat Completions 的根地址自动补 /v1，测试和正式派发使用同一接口。自定义路径按供应商要求填写。
- 「模型响应与测试指令不符」。程序收到文本，但内容未符合简短 OK 回复要求。测试失败不一定表示密钥失效。
- Codex 显示已授权但调用失败。悬停查看实际 CLI 路径与版本，核对账号可用模型。更新 CLI 后重启。测试使用当前选定模型和推理强度。若提示「额度或速率受限」，说明账号额度已用尽，请等待重置或更换账号或线路。
- 预览失败或没有可审文件。确认当前仓库和范围正确，检查排除原因。未安装 OCR 时程序会自动改用当前模型审查所选文件，无需中断。文件已变化时刷新并重新勾选。
- 密钥无法保存。检查系统凭据库权限和依赖。Linux 可用 command -v secret-tool 检查工具是否安装。写入失败时表单保留输入，不会改用明文保存。
- 帮助仍显示旧内容。关闭旧窗口，重新打开更新后的应用。用启动命令追加 --check 可核对发行包版本和完整性。

## 8. 维护者重新构建

在 `源码` 目录执行以下命令。输出路径必须是尚不存在的文件。

```sh
python3 -B tools/standalone/build_standalone.py --output ../Release/AI-Relay-Review-new.pyz
python3 -B ../Release/AI-Relay-Review-new.pyz --check
```

Windows 可将 `python3` 换成 `py -3`。验证通过后，用新包替换 `Release/AI-Relay-Review.pyz`。省略 `--output` 只执行内置自检。相邻“会话接力”仍可调用 `源码/studio.py`。

macOS 在确认正式通用包已更新后，从源码目录使用装有 Qt 的 framework Python 运行以下命令。需要 Xcode 命令行工具。构建会更新 Release/AI-Relay.app，并自动使用本机钥匙串中的 `Developer ID Application` 证书签名（加固运行时、时间戳、允许加载 Homebrew Python）；可用环境变量 `RELAY_SIGN_IDENTITY` 指定其他证书，找不到证书时退回 ad-hoc 签名。先关闭旧应用。

```sh
python3 -B tools/standalone/build_macos.py ../Release/AI-Relay-Review.pyz
```

应用内「使用说明」和 --guide 均取自源码目录的 README.md。修改指南后须先重新构建通用包，再构建 macOS 应用。
